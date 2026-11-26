export type EventMode = 'BOOTH' | 'FREE_PLAY';

export interface EventConfig {
  mode: EventMode;
  maxAttempts: number;
  prizeMinScore: number;
  freePlayCode: string;
}

export interface PublicEventConfig {
  mode: EventMode;
  maxAttempts: number;
  prizeMinScore: number;
  requiresAccessCode: boolean;
}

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
  attemptsUsed: number;
  bonusAttempts: number;
  bestScore: number;
  bestFloor: number;
  bestAltitudeMeters: number;
  bestLandmarkId: string | null;
  leaderboardScore?: number;
  leaderboardFloor?: number;
  leaderboardAltitudeMeters?: number;
  leaderboardLandmarkId?: string | null;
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
  mode: EventMode;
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
  attemptNumber: number;
  maxAttempts: number;
  mode: EventMode;
  device: DeviceRecord;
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
    claimedCount: number;
    duplicateFpCount: number;
    flaggedCount: number;
  };
}

export const DEFAULT_EVENT_CONFIG: EventConfig = {
  mode: 'BOOTH',
  maxAttempts: 3,
  prizeMinScore: 0,
  freePlayCode: '',
};

export function toPublicConfig(config: EventConfig): PublicEventConfig {
  return {
    mode: config.mode,
    maxAttempts: config.maxAttempts,
    prizeMinScore: config.prizeMinScore,
    requiresAccessCode: Boolean(config.freePlayCode.trim()),
  };
}

export function getAttemptsRemaining(device: DeviceRecord | null, config: PublicEventConfig): number {
  if (config.mode === 'FREE_PLAY') return Infinity;
  const totalAllowed = config.maxAttempts + (device?.bonusAttempts ?? 0);
  const used = device?.attemptsUsed ?? 0;
  return Math.max(0, totalAllowed - used);
}

export function getDeviceEffectiveMode(
  device: DeviceRecord | null,
  config: PublicEventConfig
): EventMode {
  if (config.mode === 'FREE_PLAY') return 'FREE_PLAY';
  if (device && (device.claimed || getAttemptsRemaining(device, config) <= 0)) {
    return 'FREE_PLAY';
  }
  return 'BOOTH';
}

export function getDeviceRankScore(d: DeviceRecord): number {
  return Math.max(d.bestScore, d.leaderboardScore ?? 0);
}

export function getDeviceRankFloor(d: DeviceRecord): number {
  return (d.leaderboardScore ?? 0) > d.bestScore
    ? (d.leaderboardFloor ?? d.bestFloor)
    : Math.max(d.bestFloor, d.leaderboardFloor ?? 0);
}

export function getDeviceRankAltitude(d: DeviceRecord): number {
  return (d.leaderboardScore ?? 0) > d.bestScore
    ? (d.leaderboardAltitudeMeters ?? d.bestAltitudeMeters)
    : Math.max(d.bestAltitudeMeters, d.leaderboardAltitudeMeters ?? 0);
}

export function getDeviceRankLandmarkId(d: DeviceRecord): string | null {
  return (d.leaderboardScore ?? 0) > d.bestScore
    ? (d.leaderboardLandmarkId ?? d.bestLandmarkId)
    : d.bestLandmarkId;
}

export function buildLeaderboard(
  devices: DeviceRecord[],
  myDeviceId?: string,
  limit = 50
): LeaderboardResponse {
  const ranked = devices
    .filter((d) => !d.flagged && getDeviceRankScore(d) > 0)
    .map((d) => ({
      deviceId: d.deviceId,
      nickname: d.nickname,
      score: getDeviceRankScore(d),
      floor: getDeviceRankFloor(d),
      altitudeMeters: getDeviceRankAltitude(d),
      landmarkId: getDeviceRankLandmarkId(d),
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
