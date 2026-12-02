import {
  AdminOverviewResponse,
  DeviceRecord,
  EventConfig,
  FinishRunResponse,
  LeaderboardResponse,
  RunTelemetry,
  SessionResponse,
  StartRunResponse,
} from './boothRules';

const API_BASE = ((import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_URL || '').replace(
  /\/$/,
  ''
);

export interface AdminLoginResponse {
  ok: boolean;
  token: string;
  expiresIn?: number;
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

export const boothApi = {
  async getSession(deviceId: string, fpHash: string): Promise<SessionResponse> {
    return httpJson<SessionResponse>(
      `/api/session?deviceId=${encodeURIComponent(deviceId)}&fpHash=${encodeURIComponent(fpHash)}`
    );
  },

  async startRun(deviceId: string, fpHash: string, nickname: string): Promise<StartRunResponse> {
    return httpJson<StartRunResponse>('/api/runs/start', {
      method: 'POST',
      body: JSON.stringify({ deviceId, fpHash, nickname }),
    });
  },

  async finishRun(
    runId: string,
    deviceId: string,
    telemetry: RunTelemetry
  ): Promise<FinishRunResponse> {
    return httpJson<FinishRunResponse>('/api/runs/finish', {
      method: 'POST',
      body: JSON.stringify({ runId, deviceId, telemetry }),
    });
  },

  async getLeaderboard(deviceId?: string): Promise<LeaderboardResponse> {
    const q = deviceId ? `?deviceId=${encodeURIComponent(deviceId)}` : '';
    return httpJson<LeaderboardResponse>(`/api/leaderboard${q}`);
  },

  async adminLogin(pin: string): Promise<AdminLoginResponse> {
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
  },

  async adminGetOverview(token: string): Promise<AdminOverviewResponse> {
    return httpJson<AdminOverviewResponse>('/api/admin/overview', {
      headers: { Authorization: `Bearer ${token}` },
    });
  },

  async adminUpdateConfig(token: string, patch: Partial<EventConfig>): Promise<EventConfig> {
    return httpJson<EventConfig>('/api/admin/config', {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(patch),
    });
  },

  async adminMarkClaimed(token: string, deviceId: string, claimed: boolean): Promise<DeviceRecord> {
    return httpJson<DeviceRecord>(`/api/admin/devices/${encodeURIComponent(deviceId)}/claim`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ claimed }),
    });
  },

  async adminResetAll(token: string): Promise<{ ok: boolean }> {
    return httpJson<{ ok: boolean }>('/api/admin/reset', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  },
};
