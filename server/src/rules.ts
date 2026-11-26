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

export const DEFAULT_EVENT_CONFIG: EventConfig = {
  mode: 'BOOTH',
  maxAttempts: 3,
  prizeMinScore: 0,
  freePlayCode: '',
};

const LANDMARK_THRESHOLDS: { id: string; floor: number; altitudeMeters: number }[] = [
  { id: 'han_bridge', floor: 8, altitudeMeters: 4 },
  { id: 'carp_dragon', floor: 16, altitudeMeters: 10 },
  { id: 'dragon_bridge', floor: 24, altitudeMeters: 24 },
  { id: 'linh_ung', floor: 34, altitudeMeters: 140 },
  { id: 'admin_center', floor: 44, altitudeMeters: 170 },
  { id: 'ban_co_peak', floor: 56, altitudeMeters: 696 },
  { id: 'golden_bridge', floor: 70, altitudeMeters: 1414 },
];

export function getAltitudeAtFloor(floor: number): number {
  if (floor <= 0) return 0;
  let prevFloor = 0;
  let prevAlt = 0;
  for (const lm of LANDMARK_THRESHOLDS) {
    if (floor <= lm.floor) {
      const ratio = (floor - prevFloor) / (lm.floor - prevFloor);
      return Math.round(prevAlt + (lm.altitudeMeters - prevAlt) * ratio);
    }
    prevFloor = lm.floor;
    prevAlt = lm.altitudeMeters;
  }
  return prevAlt + (floor - prevFloor) * 20;
}

export function getBestLandmarkId(floor: number): string | null {
  let reached: string | null = null;
  for (const lm of LANDMARK_THRESHOLDS) {
    if (floor >= lm.floor) reached = lm.id;
  }
  return reached;
}

export function toPublicConfig(config: EventConfig): PublicEventConfig {
  return {
    mode: config.mode,
    maxAttempts: config.maxAttempts,
    prizeMinScore: config.prizeMinScore,
    requiresAccessCode: Boolean(config.freePlayCode.trim()),
  };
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
