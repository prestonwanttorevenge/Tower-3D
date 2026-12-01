export type GameStatus = 'OPEN' | 'LOCKED';

export interface EventConfig {
  status: GameStatus;
  prizeMinScore: number;
}

export type PublicEventConfig = EventConfig;

export interface RunTelemetry {
  floor: number;
  score: number;
  perfectCount: number;
  maxCombo: number;
  dropsCount: number;
  durationMs: number;
  devfestCycles: number;
  goldenHits: number;
  stormCleared: number;
  beatHits: number;
}

export interface DeviceRecord {
  deviceId: string;
  fpHash: string;
  nickname: string;
  claimCode: string;
  runsPlayed: number;
  bestScore: number;
  bestFloor: number;
  bestAltitudeMeters: number;
  bestLandmarkId: string | null;
  claimed: boolean;
  claimedAt: number | null;
  duplicateFp: boolean;
  flagged: boolean;
  flagReason: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface LeaderboardEntry {
  rank: number;
  deviceId: string;
  nickname: string;
  score: number;
  floor: number;
  altitudeMeters: number;
  landmarkId: string | null;
  claimed: boolean;
  updatedAt: number;
}

export interface LeaderboardResponse {
  entries: LeaderboardEntry[];
  myEntry: LeaderboardEntry | null;
  totalPlayers: number;
}

export interface RunRecord {
  runId: string;
  deviceId: string;
  fpHash: string;
  nickname: string;
  startedAt: number;
  finishedAt: number | null;
  telemetry: RunTelemetry | null;
  valid: boolean;
  flagReason: string | null;
}

export interface SessionResponse {
  config: PublicEventConfig;
  device: DeviceRecord | null;
}

export interface StartRunResponse {
  runId: string;
  device: DeviceRecord;
  config: PublicEventConfig;
}

export interface FinishRunResponse {
  valid: boolean;
  flagReason: string | null;
  device: DeviceRecord;
  config: PublicEventConfig;
}

export interface AdminOverviewResponse {
  config: EventConfig;
  devices: DeviceRecord[];
  runsCount: number;
  stats: {
    totalDevices: number;
    eligibleUnclaimedCount: number;
    claimedCount: number;
    duplicateFpCount: number;
    flaggedCount: number;
  };
}

export const DEFAULT_EVENT_CONFIG: EventConfig = {
  status: 'OPEN',
  prizeMinScore: 30,
};

export function toPublicConfig(config: EventConfig): PublicEventConfig {
  return {
    status: config.status === 'LOCKED' ? 'LOCKED' : 'OPEN',
    prizeMinScore: Math.max(0, Math.floor(Number(config.prizeMinScore) || 0)),
  };
}

export function isDevicePrizeEligible(
  device: Pick<DeviceRecord, 'bestScore' | 'flagged'> | null,
  config: Pick<EventConfig, 'prizeMinScore'>
): boolean {
  return Boolean(
    device && !device.flagged && config.prizeMinScore > 0 && device.bestScore >= config.prizeMinScore
  );
}

export function buildLeaderboard(
  devices: DeviceRecord[],
  myDeviceId?: string,
  limit = 10
): LeaderboardResponse {
  const ranked = devices
    .filter((d) => !d.flagged && d.bestScore > 0)
    .map((d) => ({
      deviceId: d.deviceId,
      nickname: d.nickname,
      score: d.bestScore,
      floor: d.bestFloor,
      altitudeMeters: d.bestAltitudeMeters,
      landmarkId: d.bestLandmarkId,
      claimed: d.claimed,
      updatedAt: d.updatedAt,
    }))
    .sort((a, b) => b.score - a.score || b.floor - a.floor || a.updatedAt - b.updatedAt)
    .map((entry, idx): LeaderboardEntry => ({ rank: idx + 1, ...entry }));

  const myEntry = myDeviceId ? (ranked.find((e) => e.deviceId === myDeviceId) ?? null) : null;
  return {
    entries: ranked.slice(0, limit),
    myEntry,
    totalPlayers: ranked.length,
  };
}

const CLAIM_CHARS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export function generateClaimCode(): string {
  let code = 'DF-';
  for (let i = 0; i < 4; i++) {
    code += CLAIM_CHARS[Math.floor(Math.random() * CLAIM_CHARS.length)];
  }
  return code;
}

export function validateRunTelemetry(
  telemetry: RunTelemetry,
  serverDurationMs?: number
): { valid: boolean; flagReason: string | null } {
  const { floor, score, perfectCount, dropsCount, durationMs } = telemetry;

  if (
    !Number.isFinite(floor) ||
    !Number.isFinite(score) ||
    !Number.isFinite(perfectCount) ||
    !Number.isFinite(dropsCount) ||
    floor < 0 ||
    score < 0 ||
    perfectCount < 0 ||
    dropsCount < 0
  ) {
    return { valid: false, flagReason: 'INVALID_NUMBERS' };
  }

  if (floor > 300) {
    return { valid: false, flagReason: 'FLOOR_LIMIT_EXCEEDED' };
  }

  if (perfectCount > floor || dropsCount !== floor) {
    return { valid: false, flagReason: 'DROP_COUNT_MISMATCH' };
  }

  const elapsed = typeof serverDurationMs === 'number' ? serverDurationMs : durationMs;
  if (floor >= 4 && elapsed < floor * 220) {
    return { valid: false, flagReason: 'IMPOSSIBLE_SPEED' };
  }

  const maxPlausibleScore = floor * 15 + 35;
  if (score > maxPlausibleScore) {
    return { valid: false, flagReason: 'IMPOSSIBLE_SCORE' };
  }

  return { valid: true, flagReason: null };
}
