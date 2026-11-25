import type { LandmarkArtId } from '../types/game';

export const DEVFEST_WORD = 'DEVFEST';
export const BEAT_INTERVAL_MS = 600;
export const BEAT_WINDOW_MS = 105;
export const STORM_WARNING_SEC = 2.0;
export const STORM_DURATION_BLOCKS = 3;

export type StormPhase = 'idle' | 'warning' | 'active';

export interface ActiveEventState {
  devfestProgress: number;
  devfestCycles: number;
  feverBlocksLeft: number;
  anchorBlocksLeft: number;
  stoneShieldCharges: number;
  stormPhase: StormPhase;
  stormWarningRemaining: number;
  stormBlocksLeft: number;
}

export interface BlockEventTraits {
  isGolden: boolean;
  letter: string | null;
}

export interface DropEventSummary {
  nextState: ActiveEventState;
  bonusPoints: number;
  scoreMultiplier: number;
  extraSizeGain: number;
  usedStoneShield: boolean;
  collectedLetter: string | null;
  completedDevfest: boolean;
  hitGoldenBlock: boolean;
  triggeredFever: boolean;
  triggeredAnchor: boolean;
  completedStorm: boolean;
  startedStormWarning: boolean;
  beatBonus: number;
  landmarkBuff: 'fever' | 'shield' | 'bonus' | null;
}

export function createInitialEventState(): ActiveEventState {
  return {
    devfestProgress: 0,
    devfestCycles: 0,
    feverBlocksLeft: 0,
    anchorBlocksLeft: 0,
    stoneShieldCharges: 0,
    stormPhase: 'idle',
    stormWarningRemaining: 0,
    stormBlocksLeft: 0,
  };
}

export function getNextBlockTraits(nextFloor: number, devfestProgress: number): BlockEventTraits {
  const isGolden = nextFloor > 0 && nextFloor % 12 === 0;
  const shiftedFromGolden =
    nextFloor > 3 && (nextFloor - 1) % 12 === 0 && (nextFloor - 4) % 4 === 0;
  const shouldSpawnLetter =
    !isGolden && ((nextFloor >= 3 && (nextFloor - 3) % 4 === 0) || shiftedFromGolden);

  return {
    isGolden,
    letter: shouldSpawnLetter ? DEVFEST_WORD[devfestProgress % DEVFEST_WORD.length] : null,
  };
}

export function getBeatPhase(timeMs: number): number {
  const mod = ((timeMs % BEAT_INTERVAL_MS) + BEAT_INTERVAL_MS) % BEAT_INTERVAL_MS;
  return mod / BEAT_INTERVAL_MS;
}

export function isOnBeat(timeMs: number): boolean {
  const mod = ((timeMs % BEAT_INTERVAL_MS) + BEAT_INTERVAL_MS) % BEAT_INTERVAL_MS;
  const dist = Math.min(mod, BEAT_INTERVAL_MS - mod);
  return dist <= BEAT_WINDOW_MS;
}

export function getWindModifiers(state: ActiveEventState): {
  windStrengthBoost: number;
  swayMultiplier: number;
} {
  const windStrengthBoost =
    state.stormPhase === 'active' ? 0.45 : state.stormPhase === 'warning' ? 0.15 : 0;
  const swayMultiplier = state.anchorBlocksLeft > 0 ? 0.5 : 1;
  return { windStrengthBoost, swayMultiplier };
}

export function advanceStormWarning(state: ActiveEventState, dt: number): ActiveEventState {
  if (state.stormPhase !== 'warning') return state;
  const remaining = state.stormWarningRemaining - dt;
  if (remaining > 0) {
    return { ...state, stormWarningRemaining: remaining };
  }
  return {
    ...state,
    stormPhase: 'active',
    stormWarningRemaining: 0,
    stormBlocksLeft: STORM_DURATION_BLOCKS,
  };
}

export function resolveDropEvents(params: {
  state: ActiveEventState;
  floor: number;
  isPerfect: boolean;
  wasOffCenter: boolean;
  comboStreak: number;
  blockTraits: BlockEventTraits;
  reachedLandmarkId: LandmarkArtId | null;
  onBeat: boolean;
}): DropEventSummary {
  const { state, floor, isPerfect, wasOffCenter, comboStreak, blockTraits, reachedLandmarkId, onBeat } =
    params;

  let bonusPoints = 0;
  let extraSizeGain = 0;
  const scoreMultiplier = state.feverBlocksLeft > 0 ? 2 : 1;

  let feverBlocksLeft = Math.max(0, state.feverBlocksLeft - 1);
  let anchorBlocksLeft = Math.max(0, state.anchorBlocksLeft - 1);
  let stoneShieldCharges = state.stoneShieldCharges;
  let devfestProgress = state.devfestProgress;
  let devfestCycles = state.devfestCycles;
  let stormPhase = state.stormPhase;
  let stormWarningRemaining = state.stormWarningRemaining;
  let stormBlocksLeft = state.stormBlocksLeft;

  let usedStoneShield = false;
  if (wasOffCenter && stoneShieldCharges > 0) {
    usedStoneShield = true;
    stoneShieldCharges -= 1;
  }

  let triggeredAnchor = false;
  if (isPerfect && comboStreak >= 5 && comboStreak % 5 === 0) {
    anchorBlocksLeft = 4;
    triggeredAnchor = true;
  }

  let collectedLetter: string | null = null;
  let completedDevfest = false;
  if (blockTraits.letter) {
    collectedLetter = blockTraits.letter;
    devfestProgress += 1;
    if (devfestProgress >= DEVFEST_WORD.length) {
      devfestProgress = 0;
      devfestCycles += 1;
      bonusPoints += 10;
      extraSizeGain += 8;
      completedDevfest = true;
    }
  }

  let hitGoldenBlock = false;
  let triggeredFever = false;
  if (blockTraits.isGolden) {
    hitGoldenBlock = true;
    bonusPoints += 5;
    if (isPerfect) {
      feverBlocksLeft = Math.max(feverBlocksLeft, 4);
      triggeredFever = true;
    }
  }

  let completedStorm = false;
  let startedStormWarning = false;
  if (stormPhase === 'active') {
    stormBlocksLeft -= 1;
    if (stormBlocksLeft <= 0) {
      stormPhase = 'idle';
      stormBlocksLeft = 0;
      bonusPoints += 8;
      completedStorm = true;
    }
  } else if (stormPhase === 'idle' && floor >= 34 && (floor - 34) % 14 === 0) {
    stormPhase = 'warning';
    stormWarningRemaining = STORM_WARNING_SEC;
    startedStormWarning = true;
  }

  let landmarkBuff: 'fever' | 'shield' | 'bonus' | null = null;
  if (reachedLandmarkId === 'dragon_bridge' || reachedLandmarkId === 'ban_co_peak') {
    feverBlocksLeft = Math.max(feverBlocksLeft, 3);
    landmarkBuff = 'fever';
  } else if (reachedLandmarkId === 'linh_ung' || reachedLandmarkId === 'golden_bridge') {
    stoneShieldCharges = 1;
    landmarkBuff = 'shield';
  } else if (
    reachedLandmarkId === 'han_bridge' ||
    reachedLandmarkId === 'carp_dragon' ||
    reachedLandmarkId === 'admin_center'
  ) {
    bonusPoints += 5;
    extraSizeGain += 6;
    landmarkBuff = 'bonus';
  }

  const beatBonus = onBeat ? (isPerfect ? 3 : 2) : 0;
  bonusPoints += beatBonus;

  return {
    nextState: {
      devfestProgress,
      devfestCycles,
      feverBlocksLeft,
      anchorBlocksLeft,
      stoneShieldCharges,
      stormPhase,
      stormWarningRemaining,
      stormBlocksLeft,
    },
    bonusPoints,
    scoreMultiplier,
    extraSizeGain,
    usedStoneShield,
    collectedLetter,
    completedDevfest,
    hitGoldenBlock,
    triggeredFever,
    triggeredAnchor,
    completedStorm,
    startedStormWarning,
    beatBonus,
    landmarkBuff,
  };
}
