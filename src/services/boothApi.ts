import {
  AdminOverviewResponse,
  DEFAULT_EVENT_CONFIG,
  DeviceRecord,
  EventConfig,
  FinishRunResponse,
  LeaderboardResponse,
  RunRecord,
  RunTelemetry,
  SessionResponse,
  StartRunResponse,
  buildLeaderboard,
  generateClaimCode,
  isDevicePrizeEligible,
  toPublicConfig,
  validateRunTelemetry,
} from './boothRules';
import { getAltitudeAtFloor, DANANG_LANDMARKS } from '../data/landmarks';

const API_BASE = ((import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_URL || '').replace(
  /\/$/,
  ''
);

export const isLocalDemoMode = !API_BASE;

const DEMO_DB_KEY = 'stacklab_booth_demo_db_v2';

interface DemoDb {
  config: EventConfig;
  devices: Record<string, DeviceRecord>;
  runs: Record<string, RunRecord>;
}

const LOCAL_DEMO_TOKEN = 'local-demo-admin-token';

export interface AdminLoginResponse {
  ok: boolean;
  token: string;
  expiresIn?: number;
}

function getLocalDemoAdminPin(): string {
  return ((import.meta as unknown as { env?: Record<string, string> }).env?.VITE_LOCAL_ADMIN_PIN || '').trim();
}

function assertLocalAdminPin(pin: string): void {
  const expected = getLocalDemoAdminPin();
  if (!expected) {
    throw new BoothApiError(
      'Chưa cấu hình VITE_LOCAL_ADMIN_PIN trong môi trường dev.',
      'ADMIN_PIN_NOT_CONFIGURED',
      503
    );
  }
  if (pin !== expected) {
    throw new BoothApiError('Sai mã PIN quản trị.', 'UNAUTHORIZED', 401);
  }
}

function assertLocalAdminToken(token: string): void {
  const expected = getLocalDemoAdminPin();
  if (!expected) {
    throw new BoothApiError(
      'Chưa cấu hình VITE_LOCAL_ADMIN_PIN trong môi trường dev.',
      'ADMIN_PIN_NOT_CONFIGURED',
      503
    );
  }
  if (token !== LOCAL_DEMO_TOKEN) {
    throw new BoothApiError('Phiên quản trị đã hết hạn, vui lòng đăng nhập lại.', 'UNAUTHORIZED', 401);
  }
}

function readDemoDb(): DemoDb {
  try {
    const raw = localStorage.getItem(DEMO_DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoDb;
      return {
        config: toPublicConfig({ ...DEFAULT_EVENT_CONFIG, ...parsed.config }),
        devices: parsed.devices || {},
        runs: parsed.runs || {},
      };
    }
  } catch {
    // ignore
  }
  return {
    config: { ...DEFAULT_EVENT_CONFIG },
    devices: {},
    runs: {},
  };
}

function writeDemoDb(db: DemoDb): void {
  try {
    localStorage.setItem(DEMO_DB_KEY, JSON.stringify(db));
  } catch {
    // ignore
  }
}

export class BoothApiError extends Error {
  code: string;
  status: number;
  constructor(message: string, code: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function httpJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new BoothApiError(
      data.error || `HTTP ${res.status}`,
      data.code || 'REQUEST_FAILED',
      res.status
    );
  }
  return data as T;
}

function getBestLandmarkId(floor: number): string | null {
  let reached: string | null = null;
  for (const lm of DANANG_LANDMARKS) {
    if (floor >= lm.floor) reached = lm.id;
  }
  return reached;
}

function uniqueClaimCode(existingDevices: Record<string, DeviceRecord>): string {
  const used = new Set(Object.values(existingDevices).map((d) => d.claimCode));
  for (let i = 0; i < 20; i++) {
    const candidate = generateClaimCode();
    if (!used.has(candidate)) return candidate;
  }
  return generateClaimCode();
}

export const boothApi = {
  async getSession(deviceId: string, fpHash: string): Promise<SessionResponse> {
    if (!isLocalDemoMode) {
      return httpJson<SessionResponse>(
        `/api/session?deviceId=${encodeURIComponent(deviceId)}&fpHash=${encodeURIComponent(fpHash)}`
      );
    }
    const db = readDemoDb();
    return {
      config: toPublicConfig(db.config),
      device: db.devices[deviceId] ?? null,
    };
  },

  async startRun(deviceId: string, fpHash: string, nickname: string): Promise<StartRunResponse> {
    if (!isLocalDemoMode) {
      return httpJson<StartRunResponse>('/api/runs/start', {
        method: 'POST',
        body: JSON.stringify({ deviceId, fpHash, nickname }),
      });
    }

    const db = readDemoDb();
    if (db.config.status !== 'OPEN') {
      throw new BoothApiError(
        'Game đang tạm khóa — mời bạn lắng nghe diễn giả!',
        'GAME_LOCKED',
        423
      );
    }

    const cleanName = nickname.trim().slice(0, 28);
    if (!cleanName) {
      throw new BoothApiError('Vui lòng nhập tên trước khi chơi.', 'NICKNAME_REQUIRED', 400);
    }

    const now = Date.now();
    let device = db.devices[deviceId];
    const hasDuplicateFp = Boolean(
      fpHash && Object.values(db.devices).some((d) => d.deviceId !== deviceId && d.fpHash === fpHash)
    );

    if (!device) {
      device = {
        deviceId,
        fpHash,
        nickname: cleanName,
        claimCode: uniqueClaimCode(db.devices),
        runsPlayed: 1,
        bestScore: 0,
        bestFloor: 0,
        bestAltitudeMeters: 0,
        bestLandmarkId: null,
        claimed: false,
        claimedAt: null,
        duplicateFp: hasDuplicateFp,
        flagged: false,
        flagReason: null,
        createdAt: now,
        updatedAt: now,
      };
    } else {
      device.nickname = cleanName;
      if (fpHash) device.fpHash = fpHash;
      device.runsPlayed = (device.runsPlayed ?? 0) + 1;
      device.duplicateFp = device.duplicateFp || hasDuplicateFp;
      device.updatedAt = now;
    }

    const runId = `run_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    db.devices[deviceId] = device;
    db.runs[runId] = {
      runId,
      deviceId,
      fpHash,
      nickname: cleanName,
      startedAt: now,
      finishedAt: null,
      telemetry: null,
      valid: true,
      flagReason: null,
    };
    writeDemoDb(db);

    return {
      runId,
      device,
      config: toPublicConfig(db.config),
    };
  },

  async finishRun(
    runId: string,
    deviceId: string,
    telemetry: RunTelemetry
  ): Promise<FinishRunResponse> {
    if (!isLocalDemoMode) {
      return httpJson<FinishRunResponse>('/api/runs/finish', {
        method: 'POST',
        body: JSON.stringify({ runId, deviceId, telemetry }),
      });
    }

    const db = readDemoDb();
    const run = db.runs[runId];
    const device = db.devices[deviceId];
    if (!run || !device || run.deviceId !== deviceId) {
      throw new BoothApiError('Không tìm thấy phiên chơi.', 'RUN_NOT_FOUND', 404);
    }

    if (run.finishedAt !== null) {
      return {
        valid: run.valid,
        flagReason: run.flagReason,
        device,
        config: toPublicConfig(db.config),
      };
    }

    const now = Date.now();
    const serverDurationMs = now - run.startedAt;
    const validation = validateRunTelemetry(telemetry, serverDurationMs);

    run.finishedAt = now;
    run.telemetry = telemetry;
    run.valid = validation.valid;
    run.flagReason = validation.flagReason;

    if (!validation.valid) {
      device.flagged = true;
      device.flagReason = validation.flagReason;
    } else if (
      telemetry.score > device.bestScore ||
      (telemetry.score === device.bestScore && telemetry.floor > device.bestFloor)
    ) {
      device.bestScore = telemetry.score;
      device.bestFloor = telemetry.floor;
      device.bestAltitudeMeters = getAltitudeAtFloor(telemetry.floor);
      device.bestLandmarkId = getBestLandmarkId(telemetry.floor);
    }

    device.updatedAt = now;
    db.runs[runId] = run;
    db.devices[deviceId] = device;
    writeDemoDb(db);

    return {
      valid: validation.valid,
      flagReason: validation.flagReason,
      device,
      config: toPublicConfig(db.config),
    };
  },

  async getLeaderboard(deviceId?: string): Promise<LeaderboardResponse> {
    if (!isLocalDemoMode) {
      const q = deviceId ? `?deviceId=${encodeURIComponent(deviceId)}` : '';
      return httpJson<LeaderboardResponse>(`/api/leaderboard${q}`);
    }
    const db = readDemoDb();
    return buildLeaderboard(Object.values(db.devices), deviceId, 10);
  },

  async adminLogin(pin: string): Promise<AdminLoginResponse> {
    if (!isLocalDemoMode) {
      const res = await httpJson<AdminLoginResponse>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ pin }),
      });
      if (!res?.token) {
        throw new BoothApiError(
          'Máy chủ không trả về token quản trị.',
          'INVALID_AUTH_RESPONSE',
          502
        );
      }
      return res;
    }
    assertLocalAdminPin(pin);
    return { ok: true, token: LOCAL_DEMO_TOKEN, expiresIn: 28800 };
  },

  async adminGetOverview(token: string): Promise<AdminOverviewResponse> {
    if (!isLocalDemoMode) {
      return httpJson<AdminOverviewResponse>('/api/admin/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
    }
    assertLocalAdminToken(token);
    const db = readDemoDb();
    const devices = Object.values(db.devices).sort((a, b) => b.bestScore - a.bestScore);
    return {
      config: db.config,
      devices,
      runsCount: Object.keys(db.runs).length,
      stats: {
        totalDevices: devices.length,
        eligibleUnclaimedCount: devices.filter(
          (d) => isDevicePrizeEligible(d, db.config) && !d.claimed
        ).length,
        claimedCount: devices.filter((d) => d.claimed).length,
        duplicateFpCount: devices.filter((d) => d.duplicateFp).length,
        flaggedCount: devices.filter((d) => d.flagged).length,
      },
    };
  },

  async adminUpdateConfig(token: string, patch: Partial<EventConfig>): Promise<EventConfig> {
    if (!isLocalDemoMode) {
      return httpJson<EventConfig>('/api/admin/config', {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(patch),
      });
    }
    assertLocalAdminToken(token);
    const db = readDemoDb();
    db.config = toPublicConfig({
      status: patch.status === 'LOCKED' || patch.status === 'OPEN' ? patch.status : db.config.status,
      prizeMinScore:
        patch.prizeMinScore !== undefined ? patch.prizeMinScore : db.config.prizeMinScore,
    });
    writeDemoDb(db);
    return db.config;
  },

  async adminMarkClaimed(token: string, deviceId: string, claimed: boolean): Promise<DeviceRecord> {
    if (!isLocalDemoMode) {
      return httpJson<DeviceRecord>(`/api/admin/devices/${encodeURIComponent(deviceId)}/claim`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ claimed }),
      });
    }
    assertLocalAdminToken(token);
    const db = readDemoDb();
    const device = db.devices[deviceId];
    if (!device) {
      throw new BoothApiError('Không tìm thấy thiết bị.', 'NOT_FOUND', 404);
    }
    device.claimed = claimed;
    device.claimedAt = claimed ? Date.now() : null;
    device.updatedAt = Date.now();
    db.devices[deviceId] = device;
    writeDemoDb(db);
    return device;
  },

  async adminResetAll(token: string): Promise<{ ok: boolean }> {
    if (!isLocalDemoMode) {
      return httpJson<{ ok: boolean }>('/api/admin/reset', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
    }
    assertLocalAdminToken(token);
    const db = readDemoDb();
    writeDemoDb({
      config: db.config,
      devices: {},
      runs: {},
    });
    return { ok: true };
  },
};
