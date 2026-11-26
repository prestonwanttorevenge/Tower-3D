import {
  AdminOverviewResponse,
  DEFAULT_EVENT_CONFIG,
  DeviceRecord,
  EventConfig,
  EventMode,
  FinishRunResponse,
  LeaderboardResponse,
  RunRecord,
  RunTelemetry,
  SessionResponse,
  StartRunResponse,
  buildLeaderboard,
  generateClaimCode,
  getDeviceRankFloor,
  getDeviceRankScore,
  toPublicConfig,
  validateRunTelemetry,
} from './boothRules';
import { getAltitudeAtFloor, DANANG_LANDMARKS } from '../data/landmarks';

const API_BASE = ((import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_URL || '').replace(
  /\/$/,
  ''
);

export const isLocalDemoMode = !API_BASE;
export const DEMO_ADMIN_PIN = '2026';

const DEMO_DB_KEY = 'stacklab_booth_demo_db_v1';

interface DemoDb {
  config: EventConfig;
  devices: Record<string, DeviceRecord>;
  runs: Record<string, RunRecord>;
}

function readDemoDb(): DemoDb {
  try {
    const raw = localStorage.getItem(DEMO_DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoDb;
      return {
        config: { ...DEFAULT_EVENT_CONFIG, ...parsed.config },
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

  async startRun(
    deviceId: string,
    fpHash: string,
    nickname: string,
    accessCode?: string
  ): Promise<StartRunResponse> {
    if (!isLocalDemoMode) {
      return httpJson<StartRunResponse>('/api/runs/start', {
        method: 'POST',
        body: JSON.stringify({ deviceId, fpHash, nickname, accessCode }),
      });
    }

    const db = readDemoDb();
    const cleanName = nickname.trim().slice(0, 28);
    if (!cleanName) {
      throw new BoothApiError('Vui lòng nhập tên trước khi chơi.', 'NICKNAME_REQUIRED', 400);
    }

    if (
      db.config.mode === 'FREE_PLAY' &&
      db.config.freePlayCode.trim() &&
      (accessCode || '').trim().toUpperCase() !== db.config.freePlayCode.trim().toUpperCase()
    ) {
      throw new BoothApiError('Mã vào chơi không đúng.', 'INVALID_ACCESS_CODE', 403);
    }

    const now = Date.now();
    let device = db.devices[deviceId];
    const hasDuplicateFp = Object.values(db.devices).some(
      (d) => d.deviceId !== deviceId && d.fpHash === fpHash
    );

    if (!device) {
      device = {
        deviceId,
        fpHash,
        nickname: cleanName,
        claimCode: uniqueClaimCode(db.devices),
        attemptsUsed: 0,
        bonusAttempts: 0,
        bestScore: 0,
        bestFloor: 0,
        bestAltitudeMeters: 0,
        bestLandmarkId: null,
        leaderboardScore: 0,
        leaderboardFloor: 0,
        leaderboardAltitudeMeters: 0,
        leaderboardLandmarkId: null,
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
      device.fpHash = fpHash;
      device.duplicateFp = device.duplicateFp || hasDuplicateFp;
      device.updatedAt = now;
    }

    let effectiveMode: EventMode = db.config.mode;
    if (db.config.mode === 'BOOTH') {
      const allowed = db.config.maxAttempts + device.bonusAttempts;
      const isOfficialBoothRun = !device.claimed && device.attemptsUsed < allowed;
      effectiveMode = isOfficialBoothRun ? 'BOOTH' : 'FREE_PLAY';
      if (isOfficialBoothRun) {
        device.attemptsUsed += 1;
      }
    }

    const runId = `run_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    db.devices[deviceId] = device;
    db.runs[runId] = {
      runId,
      deviceId,
      fpHash,
      nickname: cleanName,
      mode: effectiveMode,
      startedAt: now,
      finishedAt: null,
      telemetry: null,
      valid: true,
      flagReason: null,
    };
    writeDemoDb(db);

    return {
      runId,
      attemptNumber: device.attemptsUsed,
      maxAttempts: db.config.maxAttempts + device.bonusAttempts,
      mode: effectiveMode,
      device,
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
    } else {
      if (
        run.mode === 'BOOTH' &&
        !device.claimed &&
        (telemetry.score > device.bestScore ||
          (telemetry.score === device.bestScore && telemetry.floor > device.bestFloor))
      ) {
        device.bestScore = telemetry.score;
        device.bestFloor = telemetry.floor;
        device.bestAltitudeMeters = getAltitudeAtFloor(telemetry.floor);
        device.bestLandmarkId = getBestLandmarkId(telemetry.floor);
      }

      const curRankScore = getDeviceRankScore(device);
      const curRankFloor = getDeviceRankFloor(device);
      if (
        telemetry.score > curRankScore ||
        (telemetry.score === curRankScore && telemetry.floor > curRankFloor)
      ) {
        device.leaderboardScore = telemetry.score;
        device.leaderboardFloor = telemetry.floor;
        device.leaderboardAltitudeMeters = getAltitudeAtFloor(telemetry.floor);
        device.leaderboardLandmarkId = getBestLandmarkId(telemetry.floor);
      }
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
    return buildLeaderboard(Object.values(db.devices), deviceId);
  },

  async adminLogin(pin: string): Promise<{ ok: boolean }> {
    if (!isLocalDemoMode) {
      return httpJson<{ ok: boolean }>('/api/admin/login', {
        method: 'POST',
        headers: { 'x-admin-pin': pin },
      });
    }
    if (pin !== DEMO_ADMIN_PIN) {
      throw new BoothApiError('Sai mã PIN quản trị.', 'UNAUTHORIZED', 401);
    }
    return { ok: true };
  },

  async adminGetOverview(pin: string): Promise<AdminOverviewResponse> {
    if (!isLocalDemoMode) {
      return httpJson<AdminOverviewResponse>('/api/admin/overview', {
        headers: { 'x-admin-pin': pin },
      });
    }
    if (pin !== DEMO_ADMIN_PIN) {
      throw new BoothApiError('Sai mã PIN quản trị.', 'UNAUTHORIZED', 401);
    }
    const db = readDemoDb();
    const devices = Object.values(db.devices).sort((a, b) => b.bestScore - a.bestScore);
    return {
      config: db.config,
      devices,
      runsCount: Object.keys(db.runs).length,
      stats: {
        totalDevices: devices.length,
        claimedCount: devices.filter((d) => d.claimed).length,
        duplicateFpCount: devices.filter((d) => d.duplicateFp).length,
        flaggedCount: devices.filter((d) => d.flagged).length,
      },
    };
  },

  async adminUpdateConfig(pin: string, patch: Partial<EventConfig>): Promise<EventConfig> {
    if (!isLocalDemoMode) {
      return httpJson<EventConfig>('/api/admin/config', {
        method: 'PATCH',
        headers: { 'x-admin-pin': pin },
        body: JSON.stringify(patch),
      });
    }
    if (pin !== DEMO_ADMIN_PIN) {
      throw new BoothApiError('Sai mã PIN quản trị.', 'UNAUTHORIZED', 401);
    }
    const db = readDemoDb();
    db.config = {
      ...db.config,
      ...patch,
      maxAttempts: Math.max(1, Math.min(20, Number(patch.maxAttempts ?? db.config.maxAttempts) || 3)),
      prizeMinScore: Math.max(0, Number(patch.prizeMinScore ?? db.config.prizeMinScore) || 0),
    };
    writeDemoDb(db);
    return db.config;
  },

  async adminMarkClaimed(pin: string, deviceId: string, claimed: boolean): Promise<DeviceRecord> {
    if (!isLocalDemoMode) {
      return httpJson<DeviceRecord>(`/api/admin/devices/${encodeURIComponent(deviceId)}/claim`, {
        method: 'POST',
        headers: { 'x-admin-pin': pin },
        body: JSON.stringify({ claimed }),
      });
    }
    if (pin !== DEMO_ADMIN_PIN) {
      throw new BoothApiError('Sai mã PIN quản trị.', 'UNAUTHORIZED', 401);
    }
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

  async adminGrantExtraAttempt(pin: string, deviceId: string): Promise<DeviceRecord> {
    if (!isLocalDemoMode) {
      return httpJson<DeviceRecord>(
        `/api/admin/devices/${encodeURIComponent(deviceId)}/grant-attempt`,
        {
          method: 'POST',
          headers: { 'x-admin-pin': pin },
        }
      );
    }
    if (pin !== DEMO_ADMIN_PIN) {
      throw new BoothApiError('Sai mã PIN quản trị.', 'UNAUTHORIZED', 401);
    }
    const db = readDemoDb();
    const device = db.devices[deviceId];
    if (!device) {
      throw new BoothApiError('Không tìm thấy thiết bị.', 'NOT_FOUND', 404);
    }
    device.bonusAttempts += 1;
    device.updatedAt = Date.now();
    db.devices[deviceId] = device;
    writeDemoDb(db);
    return device;
  },

  async adminResetAll(pin: string): Promise<{ ok: boolean }> {
    if (!isLocalDemoMode) {
      return httpJson<{ ok: boolean }>('/api/admin/reset', {
        method: 'POST',
        headers: { 'x-admin-pin': pin },
      });
    }
    if (pin !== DEMO_ADMIN_PIN) {
      throw new BoothApiError('Sai mã PIN quản trị.', 'UNAUTHORIZED', 401);
    }
    const db = readDemoDb();
    writeDemoDb({
      config: db.config,
      devices: {},
      runs: {},
    });
    return { ok: true };
  },
};
