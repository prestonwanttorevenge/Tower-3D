import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  MapPin,
  Search,
  EyeOff,
  RotateCcw,
  Award,
  X,
  Map,
  HelpCircle,
  Trophy,
  Maximize2,
  Pause,
  Play,
  Gift,
  Lock,
  Sparkles,
} from 'lucide-react';
import {
  DaNangLandmark,
  GameMode,
  GameState,
  LandmarkArtId,
  Language,
} from './types/game';
import { DANANG_LANDMARKS, formatAltitude, getAltitudeAtFloor } from './data/landmarks';
import {
  ActiveEventState,
  DEVFEST_WORD,
  createInitialEventState,
} from './data/gameEvents';
import {
  DEFAULT_EVENT_CONFIG,
  DeviceRecord,
  PublicEventConfig,
  RunTelemetry,
  isDevicePrizeEligible,
  toPublicConfig,
} from './services/boothRules';
import { getDeviceFingerprintHash, getOrCreateDeviceId } from './services/deviceIdentity';
import { BoothApiError, boothApi } from './services/boothApi';
import { soundFx } from './audio/soundFx';
import { TowerCanvas, DropOutcome } from './components/TowerCanvas';
import { LandmarkAtlasModal } from './components/LandmarkAtlasModal';
import { LandmarkDetailModal } from './components/LandmarkDetailModal';
import { MascotDetailModal } from './components/MascotDetailModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { ClaimTicketCard } from './components/ClaimTicketCard';
import { AdminPanel } from './components/AdminPanel';
import { LeaderboardDisplayPage } from './components/LeaderboardDisplayPage';
import { OrganizerLogos } from './components/OrganizerLogos';
import {
  DaNangLandmarkModel,
  GdgocMascotSticker,
  loadCleanLandmarkCutout,
} from './components/DaNangLandmarkModel';

const STORAGE_BEST_SCORE = 'stacklab_danang_best_score_v1';
const STORAGE_UNLOCKED_LANDMARKS = 'stacklab_danang_unlocked_v1';
const STORAGE_NICKNAME = 'stacklab_nickname_v1';
const DEVFEST_GOOGLE_COLORS = ['#4285F4', '#EA4335', '#FBBC04', '#34A853'];

type AppRoute = 'GAME' | 'ADMIN' | 'LEADERBOARD';

function getAppRoute(): AppRoute {
  if (typeof window === 'undefined') return 'GAME';
  const path = window.location.pathname.replace(/\/+$/, '');
  const hash = window.location.hash.toLowerCase();
  if (path === '/admin' || hash === '#admin') return 'ADMIN';
  if (path === '/leaderboard' || hash === '#leaderboard') return 'LEADERBOARD';
  return 'GAME';
}

export default function App() {
  const [appRoute, setAppRoute] = useState<AppRoute>(getAppRoute);
  const isSubRoute = appRoute !== 'GAME';
  const [language, setLanguage] = useState<Language>('vi');
  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [gameMode, setGameMode] = useState<GameMode>('DANANG');

  // Booth & Device Verification State
  const [deviceId, setDeviceId] = useState<string>('');
  const [fpHash, setFpHash] = useState<string>('');
  const [eventConfig, setEventConfig] = useState<PublicEventConfig>(() =>
    toPublicConfig(DEFAULT_EVENT_CONFIG)
  );
  const [deviceRecord, setDeviceRecord] = useState<DeviceRecord | null>(null);
  const [nickname, setNickname] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_NICKNAME) || '';
    } catch {
      return '';
    }
  });
  const [startError, setStartError] = useState<string>('');
  const [isStarting, setIsStarting] = useState<boolean>(false);
  const [lockNotice, setLockNotice] = useState<{ score: number; floor: number } | null>(null);
  const isStartingRef = useRef<boolean>(false);
  const sessionEpochRef = useRef<number>(0);
  const sessionPollInFlightRef = useRef<boolean>(false);
  const gameStateRef = useRef<GameState>(gameState);
  gameStateRef.current = gameState;
  const nicknameInputRef = useRef<HTMLInputElement | null>(null);

  const runTrackerRef = useRef<{
    runId: string | null;
    deviceId: string;
    startedAtMs: number;
    score: number;
    floor: number;
    perfectCount: number;
    maxCombo: number;
    dropsCount: number;
    devfestCycles: number;
    goldenHits: number;
    stormCleared: number;
    beatHits: number;
  }>({
    runId: null,
    deviceId: '',
    startedAtMs: 0,
    score: 0,
    floor: 0,
    perfectCount: 0,
    maxCombo: 0,
    dropsCount: 0,
    devfestCycles: 0,
    goldenHits: 0,
    stormCleared: 0,
    beatHits: 0,
  });

  // Score & progression
  const [score, setScore] = useState<number>(0);
  const [floor, setFloor] = useState<number>(0);
  const [bestScore, setBestScore] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_BEST_SCORE);
      return saved ? parseInt(saved, 10) || 0 : 0;
    } catch {
      return 0;
    }
  });
  const [comboStreak, setComboStreak] = useState<number>(0);
  const [maxComboRun, setMaxComboRun] = useState<number>(0);
  const [perfectCountRun, setPerfectCountRun] = useState<number>(0);

  // Landmarks
  const [unlockedLandmarkIds, setUnlockedLandmarkIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_UNLOCKED_LANDMARKS);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [inspectedLandmark, setInspectedLandmark] = useState<DaNangLandmark | null>(null);
  const [activeToast, setActiveToast] = useState<{
    kind: 'landmark' | 'did_you_mean' | 'incognito' | 'event';
    title: string;
    subtitle: string;
    accent?: string;
    landmarkId?: LandmarkArtId;
    landmarkObj?: DaNangLandmark;
  } | null>(null);
  const [eventState, setEventState] = useState<ActiveEventState>(createInitialEventState);

  // Google Easter Egg & In-Game Power-ups
  const [didYouMeanCharges, setDidYouMeanCharges] = useState<number>(1);
  const [didYouMeanArmed, setDidYouMeanArmed] = useState<boolean>(false);
  const [incognitoCharges, setIncognitoCharges] = useState<number>(1);
  const [incognitoBlocksLeft, setIncognitoBlocksLeft] = useState<number>(0);
  const [expandCharges, setExpandCharges] = useState<number>(1);
  const [canExpandBlock, setCanExpandBlock] = useState<boolean>(false);

  // Signals & Modals
  const [dropSignal, setDropSignal] = useState<number>(0);
  const [resetSignal, setResetSignal] = useState<number>(0);
  const [expandSignal, setExpandSignal] = useState<number>(0);
  const [atlasOpen, setAtlasOpen] = useState<boolean>(false);
  const [guideOpen, setGuideOpen] = useState<boolean>(false);
  const [mascotOpen, setMascotOpen] = useState<boolean>(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState<boolean>(false);
  const [isManualPaused, setIsManualPaused] = useState<boolean>(false);

  const isIncognito = incognitoBlocksLeft > 0;
  const isCanvasPaused = Boolean(
    inspectedLandmark || atlasOpen || guideOpen || mascotOpen || leaderboardOpen || isManualPaused
  );

  // Listen to /admin, #admin, /leaderboard, or #leaderboard route changes
  useEffect(() => {
    const syncRoute = () => setAppRoute(getAppRoute());
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  const submitFinishRun = useCallback(() => {
    const t = runTrackerRef.current;
    const runId = t.runId;
    const finishDeviceId = t.deviceId || deviceId;
    if (!runId || !finishDeviceId) return;

    // Clear runId synchronously before async call to prevent duplicate finishes
    t.runId = null;

    const telemetry: RunTelemetry = {
      floor: t.floor,
      score: t.score,
      perfectCount: t.perfectCount,
      maxCombo: t.maxCombo,
      dropsCount: t.dropsCount,
      durationMs: Math.max(0, Date.now() - t.startedAtMs),
      devfestCycles: t.devfestCycles,
      goldenHits: t.goldenHits,
      stormCleared: t.stormCleared,
      beatHits: t.beatHits,
    };

    void boothApi
      .finishRun(runId, finishDeviceId, telemetry)
      .then((res) => {
        sessionEpochRef.current += 1;
        setDeviceRecord(res.device);
        setEventConfig(res.config);
      })
      .catch(() => {
        // ignore transient network errors
      });
  }, [deviceId]);

  const refreshBoothSession = useCallback(
    async (id: string, fp: string) => {
      if (!id || sessionPollInFlightRef.current) return;
      sessionPollInFlightRef.current = true;
      const epoch = sessionEpochRef.current;
      try {
        const session = await boothApi.getSession(id, fp);
        if (epoch !== sessionEpochRef.current) return;
        setEventConfig(session.config);
        setDeviceRecord(session.device);
        if (session.device?.nickname) {
          setNickname((prev) => prev || session.device?.nickname || '');
        }
        if (session.config.status === 'LOCKED' && gameStateRef.current === 'PLAYING') {
          const savedScore = runTrackerRef.current.score;
          const savedFloor = runTrackerRef.current.floor;
          submitFinishRun();
          setIncognitoBlocksLeft(0);
          setDidYouMeanArmed(false);
          setIsManualPaused(false);
          setActiveToast(null);
          setInspectedLandmark(null);
          setLockNotice({ score: savedScore, floor: savedFloor });
          setGameState('TITLE_MENU');
        } else if (session.config.status === 'OPEN') {
          setLockNotice(null);
        }
      } catch {
        // keep existing state if offline
      } finally {
        sessionPollInFlightRef.current = false;
      }
    },
    [submitFinishRun]
  );

  useEffect(() => {
    let active = true;
    void Promise.all([getOrCreateDeviceId(), getDeviceFingerprintHash()]).then(([id, fp]) => {
      if (!active) return;
      setDeviceId(id);
      setFpHash(fp);
      void refreshBoothSession(id, fp);
    });
    return () => {
      active = false;
    };
  }, [refreshBoothSession]);

  // Continuous live-sync for Admin OPEN/LOCKED toggle, prize threshold, and claim approval
  useEffect(() => {
    if (!deviceId || isSubRoute) return;
    const sync = () => void refreshBoothSession(deviceId, fpHash);
    window.addEventListener('focus', sync);
    window.addEventListener('storage', sync);

    const pollTimer = window.setInterval(() => {
      if (!document.hidden) {
        sync();
      }
    }, 2500);

    return () => {
      window.removeEventListener('focus', sync);
      window.removeEventListener('storage', sync);
      window.clearInterval(pollTimer);
    };
  }, [deviceId, fpHash, isSubRoute, refreshBoothSession]);

  useEffect(() => {
    soundFx.setIncognitoFilter(isIncognito);
  }, [isIncognito]);

  useEffect(() => {
    DANANG_LANDMARKS.forEach((lm) => {
      void loadCleanLandmarkCutout(lm.id);
    });
  }, []);

  useEffect(() => {
    if (!activeToast) return;
    const timer = window.setTimeout(() => setActiveToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [activeToast]);

  const showToast = useCallback(
    (toast: {
      kind: 'landmark' | 'did_you_mean' | 'incognito' | 'event';
      title: string;
      subtitle: string;
      accent?: string;
      landmarkId?: LandmarkArtId;
      landmarkObj?: DaNangLandmark;
    }) => {
      setActiveToast(toast);
    },
    []
  );

  const handleOpenLandmarkPopup = useCallback((landmark: DaNangLandmark) => {
    soundFx.playPopupTap();
    setInspectedLandmark(landmark);
  }, []);

  const handleOpenMascotPopup = useCallback(() => {
    soundFx.playMascotTap();
    setMascotOpen(true);
  }, []);

  const startNewGame = useCallback(async () => {
    if (isStartingRef.current || eventConfig.status === 'LOCKED') return;

    const cleanName = nickname.trim();
    if (!cleanName) {
      setStartError(
        language === 'vi'
          ? 'Nhập tên của bạn trước khi bắt đầu.'
          : 'Enter your nickname to start.'
      );
      nicknameInputRef.current?.focus();
      return;
    }

    isStartingRef.current = true;
    setIsStarting(true);
    setStartError('');

    try {
      const activeId = deviceId || (await getOrCreateDeviceId());
      const activeFp = fpHash || (await getDeviceFingerprintHash());
      if (!deviceId) setDeviceId(activeId);
      if (!fpHash) setFpHash(activeFp);

      try {
        localStorage.setItem(STORAGE_NICKNAME, cleanName);
      } catch {
        // ignore
      }

      const res = await boothApi.startRun(activeId, activeFp, cleanName);
      sessionEpochRef.current += 1;
      setDeviceRecord(res.device);
      setEventConfig(res.config);
      setLockNotice(null);

      runTrackerRef.current = {
        runId: res.runId,
        deviceId: activeId,
        startedAtMs: Date.now(),
        score: 0,
        floor: 0,
        perfectCount: 0,
        maxCombo: 0,
        dropsCount: 0,
        devfestCycles: 0,
        goldenHits: 0,
        stormCleared: 0,
        beatHits: 0,
      };

      soundFx.unlock();
      soundFx.playStart();

      setScore(0);
      setFloor(0);
      setComboStreak(0);
      setMaxComboRun(0);
      setPerfectCountRun(0);
      setDidYouMeanCharges(1);
      setDidYouMeanArmed(false);
      setIncognitoCharges(1);
      setIncognitoBlocksLeft(0);
      setExpandCharges(1);
      setCanExpandBlock(false);
      setIsManualPaused(false);
      setEventState(createInitialEventState());
      setActiveToast(null);
      setInspectedLandmark(null);
      setResetSignal((n) => n + 1);
      setGameState('PLAYING');
    } catch (err) {
      const apiErr = err as BoothApiError;
      if (apiErr?.code === 'GAME_LOCKED') {
        setEventConfig((prev) => ({ ...prev, status: 'LOCKED' }));
        setGameState('TITLE_MENU');
      }
      setStartError(apiErr?.message || 'Không thể bắt đầu lượt chơi.');
    } finally {
      isStartingRef.current = false;
      setIsStarting(false);
    }
  }, [deviceId, eventConfig.status, fpHash, language, nickname]);

  const armDidYouMean = useCallback(() => {
    if (gameState !== 'PLAYING' || isManualPaused) return;
    if (didYouMeanArmed) {
      setDidYouMeanArmed(false);
      return;
    }
    if (didYouMeanCharges <= 0) return;
    setDidYouMeanArmed(true);
    soundFx.playAutoCorrectChime();
    showToast({
      kind: 'did_you_mean',
      title: 'Auto-Correct',
      subtitle:
        language === 'vi'
          ? 'Lượt thả kế tiếp tự căn thẳng Perfect (hoặc tự cứu nếu trượt).'
          : 'Next drop snaps to Perfect (or auto-saves a miss).',
      accent: '#4285F4',
    });
  }, [didYouMeanArmed, didYouMeanCharges, gameState, isManualPaused, language, showToast]);

  const consumeDidYouMean = useCallback(() => {
    setDidYouMeanArmed(false);
    setDidYouMeanCharges(0);
    soundFx.playAutoCorrectChime();
  }, []);

  const activateIncognito = useCallback(() => {
    if (gameState !== 'PLAYING' || isManualPaused) return;
    if (incognitoBlocksLeft > 0 || incognitoCharges <= 0) return;
    setIncognitoCharges((c) => Math.max(0, c - 1));
    setIncognitoBlocksLeft(6);
    soundFx.playIncognitoToggle(true);
    showToast({
      kind: 'incognito',
      title: 'Incognito · 2x',
      subtitle:
        language === 'vi'
          ? '6 tầng kế: chậm -35%, vùng Perfect +55%, x2 điểm.'
          : '6 blocks: -35% speed, +55% Perfect zone, 2x score.',
      accent: '#8AB4F8',
    });
  }, [gameState, incognitoBlocksLeft, incognitoCharges, isManualPaused, language, showToast]);

  const triggerExpandBlock = useCallback(() => {
    if (gameState !== 'PLAYING' || isManualPaused) return;
    if (expandCharges <= 0 || !canExpandBlock) return;
    setExpandCharges((c) => Math.max(0, c - 1));
    setExpandSignal((n) => n + 1);
    soundFx.playEventReward();
    showToast({
      kind: 'event',
      title: language === 'vi' ? 'Nới rộng khối +SIZE' : 'Block Expanded +SIZE',
      subtitle:
        language === 'vi'
          ? 'Khối đỉnh tháp được nới rộng thêm.'
          : 'Top block widened for safer stacking.',
      accent: '#34A853',
    });
  }, [canExpandBlock, expandCharges, gameState, isManualPaused, language, showToast]);

  const toggleManualPause = useCallback(() => {
    if (gameState !== 'PLAYING') return;
    setIsManualPaused((p) => !p);
  }, [gameState]);

  const handleDropOutcome = useCallback(
    (outcome: DropOutcome) => {
      setEventState(outcome.eventState);

      if (outcome.gameOver) {
        soundFx.playGameOver();
        setIncognitoBlocksLeft(0);
        setDidYouMeanArmed(false);
        setIsManualPaused(false);
        setGameState('GAME_OVER');
        submitFinishRun();
        return;
      }

      const ev = outcome.eventSummary;
      const tracker = runTrackerRef.current;
      tracker.score += outcome.pointsEarned;
      tracker.floor = outcome.floor;
      tracker.dropsCount += 1;
      if (outcome.isPerfect) tracker.perfectCount += 1;
      tracker.maxCombo = Math.max(tracker.maxCombo, outcome.comboStreak);
      if (ev) {
        tracker.devfestCycles = outcome.eventState.devfestCycles;
        if (ev.hitGoldenBlock) tracker.goldenHits += 1;
        if (ev.completedStorm) tracker.stormCleared += 1;
        if (ev.beatBonus > 0) tracker.beatHits += 1;
      }

      setScore((prev) => {
        const nextScore = prev + outcome.pointsEarned;
        if (nextScore > bestScore) {
          setBestScore(nextScore);
          try {
            localStorage.setItem(STORAGE_BEST_SCORE, String(nextScore));
          } catch {
            // ignore
          }
        }
        return nextScore;
      });

      setFloor(outcome.floor);
      setCanExpandBlock(outcome.blockWidthRatio < 0.98);
      setComboStreak(outcome.comboStreak);
      setMaxComboRun((m) => Math.max(m, outcome.comboStreak));
      if (outcome.isPerfect) {
        setPerfectCountRun((c) => c + 1);
      }

      soundFx.playBlockDrop(outcome.comboStreak, outcome.isPerfect);

      if (ev?.completedDevfest || ev?.completedStorm || ev?.triggeredFever) {
        soundFx.playEventReward();
      } else if (ev?.collectedLetter) {
        soundFx.playLetterCollect();
      }
      if (ev?.beatBonus) {
        soundFx.playBeatAccent();
      }

      if ((outcome.floor > 0 && outcome.floor % 15 === 0) || outcome.comboStreak === 5) {
        setIncognitoCharges((c) => Math.min(3, c + 1));
      }

      if (incognitoBlocksLeft > 0) {
        const nextLeft = incognitoBlocksLeft - 1;
        setIncognitoBlocksLeft(nextLeft);
        if (nextLeft === 0) {
          soundFx.playIncognitoToggle(false);
        }
      }

      if (outcome.wasAutoCorrected) {
        showToast({
          kind: 'did_you_mean',
          title: outcome.wasAutoRescued
            ? language === 'vi'
              ? 'Auto-Correct đã tự cứu!'
              : 'Auto-Correct saved you!'
            : 'Auto-Correct',
          subtitle:
            language === 'vi'
              ? 'Tự căn thẳng Perfect & hồi rộng khối.'
              : 'Snapped to Perfect & restored block width.',
          accent: '#4285F4',
        });
      }

      if (!outcome.reachedLandmark && outcome.floor > 0 && outcome.floor % 10 === 0) {
        soundFx.playLandmarkFanfare();
      }

      if (outcome.reachedLandmark) {
        const lm = outcome.reachedLandmark;
        soundFx.playLandmarkFanfare();
        setUnlockedLandmarkIds((prev) => {
          if (prev.includes(lm.id)) return prev;
          const updated = [...prev, lm.id];
          try {
            localStorage.setItem(STORAGE_UNLOCKED_LANDMARKS, JSON.stringify(updated));
          } catch {
            // ignore
          }
          return updated;
        });

        const buffText =
          ev?.landmarkBuff === 'fever'
            ? language === 'vi'
              ? 'Fever 1.5x (2 tầng)'
              : 'Fever 1.5x (2 blocks)'
            : ev?.landmarkBuff === 'shield'
              ? language === 'vi'
                ? 'Khiên giảm 50% cắt (1x)'
                : 'Stone Guard -50% cut (1x)'
              : ev?.landmarkBuff === 'bonus'
                ? '+3 pts'
                : '';

        showToast({
          kind: 'landmark',
          title: `${language === 'vi' ? lm.nameVi : lm.nameEn} · ${formatAltitude(lm.altitudeMeters, language)} ASL`,
          subtitle: buffText || (language === 'vi' ? 'Mở khóa địa danh mới' : 'Landmark unlocked'),
          accent: lm.accentHex,
          landmarkId: lm.id,
          landmarkObj: lm,
        });
      } else if (!outcome.wasAutoCorrected && ev) {
        if (ev.completedDevfest) {
          showToast({
            kind: 'event',
            title: 'DEVFEST +6',
            subtitle:
              language === 'vi'
                ? 'Đủ 7 chữ DEVFEST · +6 điểm & nới khối.'
                : '7 letters complete · +6 pts & +SIZE.',
            accent: '#34A853',
          });
        } else if (ev.startedStormWarning) {
          showToast({
            kind: 'event',
            title: language === 'vi' ? 'Gió lốc Sơn Trà' : 'Son Tra Storm',
            subtitle:
              language === 'vi'
                ? 'Gió mạnh trong 3 tầng tới (+4 điểm nếu qua).'
                : 'Strong gust for 3 floors (+4 pts if cleared).',
            accent: '#4285F4',
          });
        } else if (ev.completedStorm) {
          showToast({
            kind: 'event',
            title: language === 'vi' ? 'Qua bão +4' : 'Storm Cleared +4',
            subtitle:
              language === 'vi' ? 'Vượt qua 3 tầng gió mạnh.' : 'Cleared 3 storm blocks.',
            accent: '#4285F4',
          });
        } else if (ev.triggeredFever) {
          showToast({
            kind: 'event',
            title: 'Golden Fever · 1.5x',
            subtitle:
              language === 'vi'
                ? '+3 điểm & nhân 1.5x điểm trong 3 tầng.'
                : '+3 pts & 1.5x score for 3 blocks.',
            accent: '#FBBC04',
          });
        } else if (ev.triggeredAnchor) {
          showToast({
            kind: 'event',
            title: language === 'vi' ? 'Khối Neo -35% gió' : 'Anchor -35% sway',
            subtitle:
              language === 'vi'
                ? 'Chuỗi 6 Perfect · giảm rung trong 3 tầng.'
                : '6-Perfect streak · calmer sway for 3 blocks.',
            accent: '#34A853',
          });
        } else if (ev.usedStoneShield) {
          showToast({
            kind: 'event',
            title: language === 'vi' ? 'Khiên Bàn Tay Đá' : 'Stone Guard',
            subtitle:
              language === 'vi'
                ? 'Giảm một nửa phần bị cắt lệch.'
                : 'Halved the off-center slice.',
            accent: '#EA4335',
          });
        }
      }
    },
    [bestScore, incognitoBlocksLeft, language, showToast, submitFinishRun]
  );

  useEffect(() => {
    if (isSubRoute) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
        if (e.key === 'Enter' && gameState === 'TITLE_MENU' && eventConfig.status === 'OPEN') {
          e.preventDefault();
          void startNewGame();
        }
        return;
      }

      if (inspectedLandmark || atlasOpen || guideOpen || mascotOpen || leaderboardOpen) {
        if (e.key === 'Escape') {
          setInspectedLandmark(null);
          setAtlasOpen(false);
          setGuideOpen(false);
          setMascotOpen(false);
          setLeaderboardOpen(false);
        }
        return;
      }

      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        if (gameState === 'TITLE_MENU' || gameState === 'GAME_OVER') {
          if (eventConfig.status === 'OPEN') {
            void startNewGame();
          }
        } else if (gameState === 'PLAYING' && !isManualPaused) {
          setDropSignal((s) => s + 1);
        }
      } else if (e.key === 'q' || e.key === 'Q') {
        armDidYouMean();
      } else if (e.key === 'e' || e.key === 'E') {
        activateIncognito();
      } else if (e.key === 'r' || e.key === 'R') {
        triggerExpandBlock();
      } else if (e.key === 'p' || e.key === 'P') {
        toggleManualPause();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activateIncognito,
    armDidYouMean,
    atlasOpen,
    eventConfig.status,
    gameState,
    guideOpen,
    inspectedLandmark,
    isSubRoute,
    isManualPaused,
    leaderboardOpen,
    mascotOpen,
    startNewGame,
    toggleManualPause,
    triggerExpandBlock,
  ]);

  const { currentLandmark, nextLandmark, altitudeProgress } = useMemo(() => {
    let current: DaNangLandmark | null = null;
    let next: DaNangLandmark | null = null;
    for (const lm of DANANG_LANDMARKS) {
      if (floor >= lm.floor) {
        current = lm;
      } else if (!next) {
        next = lm;
      }
    }
    const prevFloor = current ? current.floor : 0;
    const targetFloor = next ? next.floor : prevFloor + 10;
    const pct = next
      ? Math.min(100, Math.max(0, ((floor - prevFloor) / (targetFloor - prevFloor)) * 100))
      : 100;
    return { currentLandmark: current, nextLandmark: next, altitudeProgress: pct };
  }, [floor]);

  if (appRoute === 'ADMIN') {
    return (
      <AdminPanel
        onBackToGame={() => {
          const nextPath = window.location.pathname.replace(/\/admin\/?$/, '') || '/';
          window.history.pushState(null, '', nextPath);
          setAppRoute('GAME');
          if (deviceId) void refreshBoothSession(deviceId, fpHash);
        }}
      />
    );
  }

  if (appRoute === 'LEADERBOARD') {
    return (
      <LeaderboardDisplayPage
        onBackToGame={() => {
          const nextPath = window.location.pathname.replace(/\/leaderboard\/?$/, '') || '/';
          window.history.pushState(null, '', nextPath);
          setAppRoute('GAME');
          if (deviceId) void refreshBoothSession(deviceId, fpHash);
        }}
      />
    );
  }

  const isLocked = eventConfig.status === 'LOCKED';
  const isPrizeEligibleNow = isDevicePrizeEligible(deviceRecord, eventConfig);
  const rankBestScore = deviceRecord ? Math.max(bestScore, deviceRecord.bestScore) : bestScore;

  const approxMeters = getAltitudeAtFloor(floor);
  const pillClass = isIncognito ? 'devfest-pill-dark' : 'devfest-pill';
  const cardClass = isIncognito ? 'devfest-card-dark' : 'devfest-card';

  return (
    <div
      className={`relative h-[100dvh] w-full max-w-full overflow-hidden select-none transition-colors duration-300 ${
        isIncognito ? 'bg-[#0D1322] text-[#F8FAFC]' : 'bg-[#CFE6FF] text-[#202124]'
      }`}
    >
      {/* Full-Bleed Interactive Stage */}
      <TowerCanvas
        gameState={gameState}
        gameMode={gameMode}
        language={language}
        isIncognito={isIncognito}
        isPaused={isCanvasPaused}
        didYouMeanArmed={didYouMeanArmed}
        didYouMeanCharges={didYouMeanCharges}
        onConsumeDidYouMean={consumeDidYouMean}
        onDropOutcome={handleDropOutcome}
        onExpandApplied={(ratio) => setCanExpandBlock(ratio < 0.98)}
        onEventStateChange={setEventState}
        onSelectLandmark={handleOpenLandmarkPopup}
        onSelectMascot={handleOpenMascotPopup}
        onStartGame={() => {
          if (eventConfig.status === 'OPEN') {
            void startNewGame();
          }
        }}
        dropSignal={dropSignal}
        resetSignal={resetSignal}
        expandSignal={expandSignal}
      />

      {/* Compact Single-Row Top Bar */}
      <header className="pointer-events-none absolute top-3 inset-x-3 sm:top-4 sm:inset-x-6 z-20 flex items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
          <div className={`inline-flex items-center gap-1.5 rounded-full px-2.5 sm:px-3 py-1.5 ${pillClass}`}>
            <svg width="16" height="11" viewBox="0 0 24 16" fill="none" aria-hidden="true">
              <path d="M9.5 2L3 8" stroke="#4285F4" strokeWidth="3.2" strokeLinecap="round" />
              <path d="M3 8L9.5 14" stroke="#EA4335" strokeWidth="3.2" strokeLinecap="round" />
              <path d="M14.5 2L21 8" stroke="#FBBC04" strokeWidth="3.2" strokeLinecap="round" />
              <path d="M21 8L14.5 14" stroke="#34A853" strokeWidth="3.2" strokeLinecap="round" />
            </svg>
            <span
              className={`font-display text-xs sm:text-sm font-bold tracking-tight whitespace-nowrap ${
                gameState === 'PLAYING' ? 'hidden sm:inline' : ''
              }`}
            >
              <span className="hidden min-[430px]:inline">DevFest - </span>
              <span className={isIncognito ? 'text-[#8AB4F8]' : 'text-[#4285F4]'}>Tower 3D</span>
            </span>
          </div>
        </div>

        <div className="pointer-events-auto relative flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setAtlasOpen(true)}
            className={`min-h-[36px] sm:min-h-[38px] inline-flex items-center gap-1 rounded-full px-2.5 sm:px-3 font-mono-tabular text-[11px] font-bold cursor-pointer ${pillClass}`}
            aria-label={language === 'vi' ? '7 biểu tượng Đà Nẵng' : 'Da Nang Landmarks Atlas'}
          >
            <Map className="h-3.5 w-3.5 text-[#4285F4]" />
            <span>{unlockedLandmarkIds.length}/7</span>
          </button>

          <button
            type="button"
            onClick={() => setLeaderboardOpen(true)}
            className={`min-h-[36px] sm:min-h-[38px] inline-flex items-center gap-1 rounded-full px-2.5 sm:px-3 font-mono-tabular text-[11px] font-bold cursor-pointer ${pillClass}`}
            aria-label={language === 'vi' ? 'Bảng xếp hạng' : 'Leaderboard'}
          >
            <Trophy className="h-3.5 w-3.5 text-[#FBBC04]" />
            <span className="hidden sm:inline">BXH</span>
          </button>

          {gameState === 'PLAYING' && (
            <button
              type="button"
              onClick={toggleManualPause}
              className={`min-h-[36px] sm:min-h-[38px] min-w-[36px] sm:min-w-[38px] flex items-center justify-center rounded-full cursor-pointer ${
                isManualPaused ? 'devfest-btn-yellow' : pillClass
              }`}
              aria-label={
                isManualPaused
                  ? language === 'vi'
                    ? 'Tiếp tục'
                    : 'Resume'
                  : language === 'vi'
                    ? 'Tạm dừng'
                    : 'Pause'
              }
              title={language === 'vi' ? 'Tạm dừng [P]' : 'Pause [P]'}
            >
              {isManualPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            className={`${gameState === 'PLAYING' ? 'hidden sm:flex' : 'flex'} min-h-[36px] sm:min-h-[38px] min-w-[36px] sm:min-w-[38px] items-center justify-center rounded-full cursor-pointer ${pillClass}`}
            aria-label={language === 'vi' ? 'Luật chơi & phím tắt' : 'Rules & shortcuts'}
          >
            <HelpCircle className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setLanguage((l) => (l === 'vi' ? 'en' : 'vi'))}
            className={`${gameState === 'PLAYING' ? 'hidden sm:inline-flex' : 'inline-flex'} items-center justify-center min-h-[36px] sm:min-h-[38px] rounded-full px-2.5 font-mono-tabular text-[11px] font-bold cursor-pointer ${pillClass}`}
          >
            {language === 'vi' ? 'VI' : 'EN'}
          </button>

          {gameState !== 'TITLE_MENU' && (
            <button
              type="button"
              onClick={() => {
                setIsManualPaused(false);
                setGameState('TITLE_MENU');
                if (deviceId) void refreshBoothSession(deviceId, fpHash);
              }}
              className={`min-h-[36px] sm:min-h-[38px] min-w-[36px] sm:min-w-[38px] flex items-center justify-center rounded-full cursor-pointer ${pillClass}`}
              aria-label={language === 'vi' ? 'Về màn hình chính' : 'Back to menu'}
              title={language === 'vi' ? 'Về menu' : 'Menu'}
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </header>

      {/* Active Gameplay Top-Center HUD */}
      {gameState === 'PLAYING' && (
        <div className="pointer-events-none absolute inset-x-0 top-14 sm:top-16 z-10 flex flex-col items-center text-center px-3">
          <div
            className={`font-display tabular-nums text-5xl sm:text-6xl font-bold tracking-tight leading-none ${
              isIncognito ? 'devfest-title-shadow-dark text-white' : 'devfest-title-shadow text-[#202124]'
            }`}
          >
            {score}
          </div>

          <div
            className={`mt-1.5 inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-full px-3 py-0.5 font-mono-tabular text-[11px] font-bold ${
              isIncognito ? 'bg-[#0D1322]/60 text-[#E8EAED]' : 'bg-white/75 text-[#202124]'
            }`}
          >
            <span>{language === 'vi' ? `Tầng ${floor}` : `Floor ${floor}`}</span>
            <span aria-hidden="true" className="opacity-40">·</span>
            <span>{formatAltitude(approxMeters, language)} ASL</span>
            {comboStreak > 0 && (
              <>
                <span aria-hidden="true" className="opacity-40">·</span>
                <span className="text-[#4285F4]">Perfect {comboStreak}x</span>
              </>
            )}
          </div>

          {/* Compact Landmark Progress Pill Moved Up (Non-Intrusive) */}
          {gameMode === 'DANANG' && (
            <div
              className={`mt-1.5 inline-flex items-center gap-2 rounded-full px-2.5 py-1 font-mono-tabular text-[10.5px] font-bold max-w-[90vw] ${
                isIncognito ? 'bg-[#0D1322]/70 text-[#E8EAED]' : 'bg-white/80 text-[#202124]'
              }`}
            >
              {nextLandmark ? (
                <>
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: nextLandmark.accentHex }}
                  />
                  <span className="truncate max-w-[165px] sm:max-w-[240px]">
                    {language === 'vi' ? nextLandmark.nameVi : nextLandmark.nameEn}
                  </span>
                  <span className="opacity-70 shrink-0">
                    F{nextLandmark.floor}·{formatAltitude(nextLandmark.altitudeMeters, language)}
                  </span>
                  <span
                    className={`h-1.5 w-8 sm:w-14 overflow-hidden rounded-full shrink-0 ${
                      isIncognito ? 'bg-[#1B2232]' : 'bg-[#DADCE0]'
                    }`}
                  >
                    <span
                      className="block h-full transition-all duration-200"
                      style={{
                        width: `${altitudeProgress}%`,
                        backgroundColor: nextLandmark.accentHex,
                      }}
                    />
                  </span>
                </>
              ) : (
                <span className="text-[#34A853]">
                  {language === 'vi' ? '7/7 Đỉnh Bà Nà 1.414m+' : '7/7 Ba Na Peak 1,414m+'}
                </span>
              )}
            </div>
          )}

          {/* Tactile 7-Tile Google DEVFEST Progress Bar */}
          <div className={`mt-2 inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${pillClass}`}>
            {DEVFEST_WORD.split('').map((ch, idx) => {
              const collected = idx < eventState.devfestProgress;
              const googleColor = DEVFEST_GOOGLE_COLORS[idx % DEVFEST_GOOGLE_COLORS.length];
              return (
                <span
                  key={`${ch}-${idx}`}
                  style={collected ? { backgroundColor: googleColor, color: '#FFFFFF' } : undefined}
                  className={`inline-flex h-4 w-4 items-center justify-center rounded-sm font-mono-tabular text-[9.5px] font-bold transition-colors ${
                    collected
                      ? 'border border-[#202124]'
                      : isIncognito
                        ? 'bg-[#0D1322] text-[#9AA0A6]'
                        : 'bg-[#F1F3F4] text-[#5F6368]'
                  }`}
                >
                  {ch}
                </span>
              );
            })}
            {eventState.devfestCycles > 0 && (
              <span className="ml-0.5 font-mono-tabular text-[10px] font-bold text-[#34A853]">
                ×{eventState.devfestCycles}
              </span>
            )}
          </div>

          {/* Active Event Status Chips */}
          {(isIncognito ||
            eventState.feverBlocksLeft > 0 ||
            eventState.anchorBlocksLeft > 0 ||
            eventState.stoneShieldCharges > 0 ||
            eventState.stormPhase !== 'idle') && (
            <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1.5">
              {isIncognito && (
                <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono-tabular text-[10px] font-bold ${pillClass}`}>
                  <span className="h-2 w-2 rounded-full bg-[#4285F4]" />
                  Incognito 2x ({incognitoBlocksLeft})
                </span>
              )}
              {eventState.feverBlocksLeft > 0 && (
                <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono-tabular text-[10px] font-bold ${pillClass}`}>
                  <span className="h-2 w-2 rounded-full bg-[#FBBC04]" />
                  Fever 1.5x ({eventState.feverBlocksLeft})
                </span>
              )}
              {eventState.anchorBlocksLeft > 0 && (
                <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono-tabular text-[10px] font-bold ${pillClass}`}>
                  <span className="h-2 w-2 rounded-full bg-[#34A853]" />
                  Anchor ({eventState.anchorBlocksLeft})
                </span>
              )}
              {eventState.stoneShieldCharges > 0 && (
                <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono-tabular text-[10px] font-bold ${pillClass}`}>
                  <span className="h-2 w-2 rounded-full bg-[#EA4335]" />
                  Guard ×{eventState.stoneShieldCharges}
                </span>
              )}
              {eventState.stormPhase === 'warning' && (
                <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono-tabular text-[10px] font-bold animate-pulse ${pillClass}`}>
                  <span className="h-2 w-2 rounded-full bg-[#4285F4]" />
                  {language === 'vi' ? 'Gió lốc sắp tới' : 'Storm incoming'}
                </span>
              )}
              {eventState.stormPhase === 'active' && (
                <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono-tabular text-[10px] font-bold ${pillClass}`}>
                  <span className="h-2 w-2 rounded-full bg-[#4285F4]" />
                  Storm ({eventState.stormBlocksLeft})
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Toast Notification */}
      {activeToast && gameState === 'PLAYING' && (
        <div
          aria-live="polite"
          className={`pointer-events-none absolute bottom-[106px] left-1/2 -translate-x-1/2 lg:bottom-auto lg:left-auto lg:translate-x-0 lg:top-18 lg:right-6 z-20 w-[calc(100%-1.5rem)] max-w-[290px] rounded-2xl p-2.5 sm:p-3 text-left animate-fade-up ${cardClass}`}
        >
          <div className="flex items-center gap-2.5">
            {activeToast.landmarkId ? (
              <DaNangLandmarkModel id={activeToast.landmarkId} className="h-10 w-13 shrink-0" />
            ) : (
              <MapPin
                className="h-4 w-4 shrink-0"
                style={{ color: activeToast.accent || '#4285F4' }}
              />
            )}
            <div className="min-w-0">
              <p className="font-display text-xs font-bold leading-snug line-clamp-2">
                {activeToast.title}
              </p>
              <p
                className={`mt-0.5 text-[11px] leading-snug line-clamp-2 ${
                  isIncognito ? 'text-[#9AA0A6]' : 'text-[#5F6368]'
                }`}
              >
                {activeToast.subtitle}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Bold DevFest 2026 Title Screen with Kahoot-Style Entry */}
      {gameState === 'TITLE_MENU' && (
        <div className="pointer-events-none absolute inset-x-0 top-14 sm:top-16 bottom-0 z-10 overflow-y-auto overscroll-contain flex flex-col items-center px-4 pb-6 text-center animate-fade-up">
          <OrganizerLogos
            size="md"
            isIncognito={isIncognito}
            onClick={handleOpenMascotPopup}
          />

          <button
            type="button"
            onClick={handleOpenMascotPopup}
            className="devfest-btn-yellow pointer-events-auto mt-1.5 inline-flex items-center gap-2 rounded-full pl-1.5 pr-3.5 py-1 max-w-full cursor-pointer"
          >
            <GdgocMascotSticker className="h-5 w-5 sm:h-6 sm:w-6 shrink-0" />
            <span className="font-mono-tabular text-[10px] sm:text-[10.5px] font-bold tracking-wide truncate">
              {language === 'vi' ? 'Xem linh vật 3D · DevFest' : 'View 3D Mascot · DevFest'}
            </span>
          </button>

          <h1
            className={`mt-2 font-display text-3xl min-[400px]:text-4xl sm:text-6xl font-bold tracking-tight leading-[1.02] ${
              isIncognito ? 'devfest-title-shadow-dark text-white' : 'devfest-title-shadow text-[#202124]'
            }`}
          >
            DevFest -{' '}
            <span className={isIncognito ? 'text-[#8AB4F8]' : 'text-[#4285F4]'}>Tower 3D</span>
          </h1>

          {/* Event Session Status Badge */}
          <div
            className={`mt-1.5 inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 font-mono-tabular text-[10.5px] font-bold ${
              isLocked ? 'bg-[#EA4335] text-white' : 'bg-[#34A853] text-white'
            }`}
          >
            {isLocked && <Lock className="h-3 w-3 shrink-0" />}
            <span>
              {isLocked
                ? language === 'vi'
                  ? 'Game đang tạm khóa · Nghe diễn giả'
                  : 'Game Locked · Speaker Session'
                : eventConfig.prizeMinScore > 0
                  ? language === 'vi'
                    ? `Game đang mở · Mốc quà ${eventConfig.prizeMinScore} pts`
                    : `Game Open · Gift Goal ${eventConfig.prizeMinScore} pts`
                  : language === 'vi'
                    ? 'Game đang mở · Chơi tự do'
                    : 'Game Open · Free Play'}
            </span>
          </div>

          <div className="pointer-events-auto mt-2.5 w-full max-w-[340px] flex flex-col items-center gap-2.5">
            {isLocked ? (
              <div className={`w-full rounded-3xl p-4 space-y-3 ${cardClass}`}>
                <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-2xl border-2 border-[#202124] bg-[#FCE8E6] text-[#C5221F]">
                  <Lock className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold leading-snug">
                    {language === 'vi'
                      ? 'Game đang tạm khóa'
                      : 'Game Temporarily Locked'}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed opacity-80">
                    {language === 'vi'
                      ? 'Mời bạn tập trung lắng nghe diễn giả trên sân khấu! BTC sẽ mở lại game ngay sau phần chia sẻ.'
                      : 'Please enjoy the speaker session! Organizers will reopen the game shortly.'}
                  </p>
                </div>

                {lockNotice && (
                  <div className="rounded-2xl border-2 border-[#34A853] bg-[#34A853]/12 px-3 py-2 text-xs font-semibold text-[#137333] dark:text-[#81C995]">
                    {language === 'vi'
                      ? `Điểm ván vừa rồi (${lockNotice.score} pts · ${lockNotice.floor}F) đã được tự động lưu!`
                      : `Your in-progress run (${lockNotice.score} pts · ${lockNotice.floor}F) was automatically saved!`}
                  </div>
                )}

                {isPrizeEligibleNow && deviceRecord && !deviceRecord.claimed && (
                  <div className="space-y-2 pt-1">
                    <div className="rounded-2xl border-2 border-[#202124] bg-[#FEF7E0] px-3 py-2 text-xs font-bold text-[#202124] flex items-center justify-center gap-1.5">
                      <Gift className="h-4 w-4 text-[#EA4335] shrink-0" />
                      <span>
                        {language === 'vi'
                          ? 'Bạn đã đủ điều kiện nhận quà — tới quầy Admin chờ duyệt nhé!'
                          : 'Gift eligible — bring this code to the Admin desk!'}
                      </span>
                    </div>
                    <ClaimTicketCard
                      device={deviceRecord}
                      config={eventConfig}
                      language={language}
                      isIncognito={isIncognito}
                    />
                  </div>
                )}

                {deviceRecord?.claimed && (
                  <div
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono-tabular text-[11px] font-bold ${pillClass}`}
                  >
                    <span className="text-[#34A853]">{deviceRecord.claimCode}</span>
                    <span className="opacity-50">·</span>
                    <span>{language === 'vi' ? 'Đã duyệt nhận quà' : 'Prize Claimed'}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setLeaderboardOpen(true)}
                    className="devfest-btn-yellow min-h-[42px] inline-flex items-center gap-1.5 rounded-full px-4 text-xs font-bold cursor-pointer"
                  >
                    <Trophy className="h-3.5 w-3.5" />
                    <span>{language === 'vi' ? 'Top 10 BXH' : 'Top 10'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAtlasOpen(true)}
                    className={`${pillClass} min-h-[42px] rounded-full px-4 text-xs font-bold cursor-pointer`}
                  >
                    {language === 'vi' ? '7 Địa danh' : 'Landmarks'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {isPrizeEligibleNow && deviceRecord && !deviceRecord.claimed && (
                  <div className={`w-full rounded-3xl p-3.5 space-y-2 ${cardClass}`}>
                    <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-[#B45309] dark:text-[#FCD34D]">
                      <Gift className="h-4 w-4 shrink-0" />
                      <span>
                        {language === 'vi'
                          ? 'Đủ điều kiện nhận quà · Đưa mã tới Admin chờ duyệt!'
                          : 'Gift ready · Show code to Admin for approval!'}
                      </span>
                    </div>
                    <ClaimTicketCard
                      device={deviceRecord}
                      config={eventConfig}
                      language={language}
                      isIncognito={isIncognito}
                    />
                  </div>
                )}

                {deviceRecord?.claimed && (
                  <div
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono-tabular text-[11px] font-bold ${pillClass}`}
                  >
                    <span className="text-[#34A853]">{deviceRecord.claimCode}</span>
                    <span className="opacity-50">·</span>
                    <span>{language === 'vi' ? 'Đã duyệt nhận quà' : 'Prize Claimed'}</span>
                  </div>
                )}

                {/* Kahoot-style Nickname Input */}
                <div className="w-full space-y-2">
                  <input
                    ref={nicknameInputRef}
                    type="text"
                    maxLength={28}
                    value={nickname}
                    onChange={(e) => {
                      setNickname(e.target.value);
                      if (startError) setStartError('');
                    }}
                    placeholder={
                      language === 'vi' ? 'Nhập tên của bạn (như Kahoot)...' : 'Enter your nickname...'
                    }
                    className={`w-full min-h-[44px] rounded-full border-2 px-4 text-center text-sm font-bold transition-colors focus:outline-none ${
                      isIncognito
                        ? 'border-[#9AA0A6] bg-[#1B2232] text-white placeholder:text-[#9AA0A6]'
                        : 'border-[#202124] bg-white text-[#202124] placeholder:text-[#5F6368]'
                    }`}
                  />

                  {startError && (
                    <p className="rounded-full bg-[#EA4335] px-3 py-1 text-[11px] font-bold text-white">
                      {startError}
                    </p>
                  )}
                </div>

                {/* Mode Switch */}
                <div className={`inline-flex items-center gap-1 rounded-full p-1 ${pillClass}`}>
                  <button
                    type="button"
                    onClick={() => setGameMode('DANANG')}
                    className={`min-h-[30px] rounded-full px-3 text-[11px] font-bold transition-colors cursor-pointer ${
                      gameMode === 'DANANG' ? 'bg-[#4285F4] text-white' : 'opacity-70 hover:opacity-100'
                    }`}
                  >
                    {language === 'vi' ? 'Đà Nẵng Landmarks' : 'Da Nang Landmarks'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setGameMode('CLASSIC')}
                    className={`min-h-[30px] rounded-full px-3 text-[11px] font-bold transition-colors cursor-pointer ${
                      gameMode === 'CLASSIC' ? 'bg-[#4285F4] text-white' : 'opacity-70 hover:opacity-100'
                    }`}
                  >
                    {language === 'vi' ? 'Cổ điển' : 'Classic'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    disabled={isStarting}
                    onClick={() => void startNewGame()}
                    className="devfest-btn-blue min-h-[44px] rounded-full px-5 py-2.5 text-sm font-bold cursor-pointer disabled:opacity-60"
                  >
                    {isStarting
                      ? language === 'vi'
                        ? 'Đang vào...'
                        : 'Starting...'
                      : language === 'vi'
                        ? 'Bắt đầu xây tháp'
                        : 'Start stacking'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAtlasOpen(true)}
                    className={`${pillClass} min-h-[44px] rounded-full px-3.5 py-2.5 text-sm font-bold cursor-pointer`}
                  >
                    {language === 'vi' ? '7 Địa danh' : 'Landmarks'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Pause Overlay */}
      {gameState === 'PLAYING' && isManualPaused && !inspectedLandmark && !atlasOpen && !guideOpen && !mascotOpen && !leaderboardOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#202124]/45 px-4 backdrop-blur-xs animate-fade-up">
          <div className={`w-full max-w-xs rounded-3xl p-5 text-center ${cardClass}`}>
            <p className="font-mono-tabular text-[10px] font-bold uppercase tracking-[0.14em] text-[#4285F4]">
              DevFest - Tower 3D
            </p>
            <h2 className="mt-1 font-display text-xl font-bold">
              {language === 'vi' ? 'Đang tạm dừng' : 'Paused'}
            </h2>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={toggleManualPause}
                className="devfest-btn-blue min-h-[44px] inline-flex items-center justify-center gap-2 rounded-full px-4 text-sm font-bold cursor-pointer"
              >
                <Play className="h-4 w-4" />
                <span>{language === 'vi' ? 'Tiếp tục chơi' : 'Resume'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsManualPaused(false);
                  setGameState('TITLE_MENU');
                  if (deviceId) void refreshBoothSession(deviceId, fpHash);
                }}
                className={`${pillClass} min-h-[42px] rounded-full px-4 text-sm font-bold cursor-pointer`}
              >
                {language === 'vi' ? 'Về màn hình chính' : 'Back to menu'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Over Overlay */}
      {gameState === 'GAME_OVER' && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-start pt-14 sm:pt-20 px-4 pb-8 text-center overflow-y-auto animate-fade-up">
          <div className={`pointer-events-auto max-w-sm w-full rounded-3xl px-5 pb-5 pt-3 sm:px-6 sm:pb-6 sm:pt-3.5 ${cardClass}`}>
            <OrganizerLogos size="sm" isIncognito={isIncognito} className="mb-3" />
            <p
              className={`font-mono-tabular text-[10.5px] font-bold uppercase tracking-[0.14em] ${
                isIncognito ? 'text-[#9AA0A6]' : 'text-[#5F6368]'
              }`}
            >
              Game Over · {language === 'vi' ? `Kỷ lục Rank ${rankBestScore}` : `Rank Best ${rankBestScore}`}
            </p>
            <div className="mt-1 font-display tabular-nums text-5xl sm:text-6xl font-bold tracking-tight leading-none">
              {score}
            </div>

            <div
              className={`mt-2 flex items-center justify-center gap-2 font-mono-tabular text-[11px] font-semibold ${
                isIncognito ? 'text-[#9AA0A6]' : 'text-[#5F6368]'
              }`}
            >
              <span>
                {formatAltitude(approxMeters, language)} ASL ({floor}F)
              </span>
              <span aria-hidden="true">·</span>
              <span>Max {maxComboRun}x</span>
              <span aria-hidden="true">·</span>
              <span>{perfectCountRun} Perfect</span>
            </div>

            {/* Prize Eligibility Celebration & Claim Ticket (shown only at Game Over) */}
            {(() => {
              const bestForPrize = Math.max(score, deviceRecord?.bestScore ?? 0);
              const eligibleForPrize =
                eventConfig.prizeMinScore > 0 &&
                !deviceRecord?.flagged &&
                bestForPrize >= eventConfig.prizeMinScore;

              if (eligibleForPrize && !deviceRecord?.claimed) {
                return (
                  <div className="mt-3.5 space-y-2.5">
                    <div className="rounded-2xl border-2 border-[#202124] bg-gradient-to-br from-[#FEF7E0] via-[#FFF8E1] to-[#E6F4EA] p-3 text-left text-[#202124] shadow-[0_3px_0_#202124]">
                      <div className="flex items-start gap-2.5">
                        <div className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border-2 border-[#202124] bg-[#FBBC04] text-[#202124]">
                          <Gift className="h-4.5 w-4.5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-1 font-display text-sm font-bold leading-snug">
                            <Sparkles className="h-3.5 w-3.5 text-[#EA4335] shrink-0" />
                            <span>
                              {language === 'vi'
                                ? 'Chúc mừng! Bạn đã đủ điều kiện nhận quà'
                                : 'Congrats! You unlocked the gift goal'}
                            </span>
                          </p>
                          <p className="mt-0.5 text-[11.5px] font-medium leading-snug text-[#3C4043]">
                            {language === 'vi'
                              ? 'Hãy tới quầy Admin đưa mã thiết bị bên dưới và chờ BTC duyệt quà nhé!'
                              : 'Visit the Admin desk with your device code below and wait for BTC approval!'}
                          </p>
                        </div>
                      </div>
                    </div>

                    {deviceRecord ? (
                      <ClaimTicketCard
                        device={deviceRecord}
                        config={eventConfig}
                        language={language}
                        isIncognito={isIncognito}
                      />
                    ) : (
                      <div className="rounded-2xl border-2 border-[#202124] bg-[#EEF4FE] p-3 font-mono-tabular text-xs font-bold text-[#1A73E8]">
                        {language === 'vi' ? 'Đang tạo mã nhận quà...' : 'Generating claim ticket...'}
                      </div>
                    )}
                  </div>
                );
              }

              if (deviceRecord?.claimed) {
                return (
                  <div className="mt-3 inline-flex items-center gap-1.5 rounded-full border-2 border-[#34A853] bg-[#34A853]/12 px-3 py-1 font-mono-tabular text-[11px] font-bold text-[#137333] dark:text-[#81C995]">
                    <span>{deviceRecord.claimCode}</span>
                    <span>·</span>
                    <span>
                      {language === 'vi'
                        ? 'Đã duyệt nhận quà ✓ · Tiếp tục cày Top 10!'
                        : 'Gift Claimed ✓ · Keep climbing Top 10!'}
                    </span>
                  </div>
                );
              }

              if (eventConfig.prizeMinScore > 0 && !deviceRecord?.flagged) {
                const missing = Math.max(1, eventConfig.prizeMinScore - bestForPrize);
                return (
                  <p className="mt-3 rounded-2xl border border-[#202124]/20 bg-[#F8F9FA] dark:bg-[#0D1322] px-3 py-2 font-mono-tabular text-[11px] font-semibold">
                    {language === 'vi'
                      ? `Còn thiếu ${missing} điểm nữa để chạm mốc nhận quà (${eventConfig.prizeMinScore} pts)!`
                      : `${missing} more pts to reach the gift goal (${eventConfig.prizeMinScore} pts)!`}
                  </p>
                );
              }

              return null;
            })()}

            {currentLandmark && (
              <button
                type="button"
                onClick={() => handleOpenLandmarkPopup(currentLandmark)}
                className={`mt-3 w-full flex items-center gap-3 rounded-2xl border-2 p-2.5 text-left transition-colors cursor-pointer ${
                  isIncognito
                    ? 'border-[#3C4043] bg-[#0D1322] hover:bg-[#172238]'
                    : 'border-[#202124] bg-[#EEF4FE] hover:bg-[#E1EDFE]'
                }`}
              >
                <DaNangLandmarkModel id={currentLandmark.id} className="h-10 w-13 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-1.5 font-display text-xs font-bold leading-snug">
                    <Award
                      className="mt-0.5 h-3.5 w-3.5 shrink-0"
                      style={{ color: currentLandmark.accentHex }}
                    />
                    <span>
                      {language === 'vi' ? currentLandmark.nameVi : currentLandmark.nameEn}
                    </span>
                  </div>
                  <p
                    className={`mt-0.5 font-mono-tabular text-[10px] ${
                      isIncognito ? 'text-[#9AA0A6]' : 'text-[#5F6368]'
                    }`}
                  >
                    {language === 'vi' ? 'Chạm xem chi tiết' : 'Tap to inspect'}
                  </p>
                </div>
              </button>
            )}

            <div className="mt-3.5 flex items-center gap-2">
              {isLocked ? (
                <button
                  type="button"
                  onClick={() => setLeaderboardOpen(true)}
                  className="devfest-btn-yellow min-h-[44px] flex-1 whitespace-nowrap rounded-full px-3.5 py-2.5 text-[13px] sm:text-sm font-bold cursor-pointer inline-flex items-center justify-center gap-1.5"
                >
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>{language === 'vi' ? 'Đang khóa · Xem Top 10' : 'Locked · Top 10'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isStarting}
                  onClick={() => void startNewGame()}
                  className="devfest-btn-blue min-h-[44px] flex-1 whitespace-nowrap rounded-full px-3.5 py-2.5 text-[13px] sm:text-sm font-bold cursor-pointer disabled:opacity-60"
                >
                  {language === 'vi' ? 'Chơi lại · Cày Top 10' : 'Play Again · Top 10'}
                </button>
              )}

              <button
                type="button"
                onClick={() => setAtlasOpen(true)}
                className={`${pillClass} min-h-[44px] shrink-0 whitespace-nowrap rounded-full px-3.5 py-2.5 text-[13px] sm:text-sm font-bold cursor-pointer`}
              >
                {language === 'vi' ? '7 Địa danh' : 'Atlas'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active Gameplay Bottom Controls */}
      {gameState === 'PLAYING' && (
        <footer className="pointer-events-none absolute bottom-0 inset-x-0 z-20 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:px-6 lg:pb-5">
          {/* Mobile Ergonomic 3-Button Dock (< 1024px) */}
          <div className="lg:hidden pointer-events-auto mx-auto w-full max-w-md grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={armDidYouMean}
              disabled={didYouMeanCharges <= 0 && !didYouMeanArmed}
              className={`min-h-[48px] min-w-0 flex items-center justify-center gap-1.5 rounded-2xl px-2 text-xs font-bold tabular-nums disabled:opacity-45 ${
                didYouMeanArmed ? 'devfest-btn-blue' : pillClass
              }`}
            >
              <Search className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                {didYouMeanArmed
                  ? 'Perfect!'
                  : didYouMeanCharges > 0
                    ? 'Auto 1x'
                    : language === 'vi'
                      ? 'Đã dùng'
                      : 'Used'}
              </span>
            </button>

            <button
              type="button"
              onClick={activateIncognito}
              disabled={isIncognito || incognitoCharges <= 0}
              className={`min-h-[48px] min-w-0 flex items-center justify-center gap-1.5 rounded-2xl px-2 text-xs font-bold tabular-nums disabled:opacity-45 ${
                isIncognito ? 'devfest-btn-yellow' : pillClass
              }`}
            >
              <EyeOff className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                {isIncognito
                  ? `2x (${incognitoBlocksLeft})`
                  : `${language === 'vi' ? 'Ẩn danh' : 'Incognito'} ×${incognitoCharges}`}
              </span>
            </button>

            <button
              type="button"
              onClick={triggerExpandBlock}
              disabled={expandCharges <= 0 || !canExpandBlock}
              className={`min-h-[48px] min-w-0 flex items-center justify-center gap-1.5 rounded-2xl px-2 text-xs font-bold tabular-nums disabled:opacity-45 ${pillClass}`}
            >
              <Maximize2 className="h-3.5 w-3.5 shrink-0 text-[#34A853]" />
              <span className="truncate">
                {expandCharges <= 0
                  ? language === 'vi'
                    ? 'Đã dùng'
                    : 'Used'
                  : canExpandBlock
                    ? language === 'vi'
                      ? 'Nới +SIZE'
                      : 'Widen 1x'
                    : language === 'vi'
                      ? 'Đang đầy'
                      : 'Full'}
              </span>
            </button>
          </div>

          {/* Laptop Centered Power-Up Controls (>= 1024px) */}
          <div className="hidden lg:flex flex-col items-center gap-1.5">
            <div className="pointer-events-auto flex items-center gap-2">
              <button
                type="button"
                onClick={armDidYouMean}
                disabled={didYouMeanCharges <= 0 && !didYouMeanArmed}
                className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold tabular-nums cursor-pointer disabled:opacity-45 disabled:cursor-default ${
                  didYouMeanArmed ? 'devfest-btn-blue' : pillClass
                }`}
              >
                <Search className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {didYouMeanArmed
                    ? 'Perfect!'
                    : didYouMeanCharges > 0
                      ? 'Auto-Correct [Q]'
                      : language === 'vi'
                        ? 'Đã dùng [Q]'
                        : 'Used [Q]'}
                </span>
              </button>

              <button
                type="button"
                onClick={activateIncognito}
                disabled={isIncognito || incognitoCharges <= 0}
                className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold tabular-nums cursor-pointer disabled:opacity-45 disabled:cursor-default ${
                  isIncognito ? 'devfest-btn-yellow' : pillClass
                }`}
              >
                <EyeOff className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {isIncognito
                    ? `Incognito 2x (${incognitoBlocksLeft})`
                    : `${language === 'vi' ? 'Ẩn danh' : 'Incognito'} ×${incognitoCharges} [E]`}
                </span>
              </button>

              <button
                type="button"
                onClick={triggerExpandBlock}
                disabled={expandCharges <= 0 || !canExpandBlock}
                className={`min-h-[42px] inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold tabular-nums cursor-pointer disabled:opacity-45 disabled:cursor-default ${pillClass}`}
              >
                <Maximize2 className="h-3.5 w-3.5 shrink-0 text-[#34A853]" />
                <span>
                  {expandCharges <= 0
                    ? language === 'vi'
                      ? 'Đã dùng [R]'
                      : 'Used [R]'
                    : canExpandBlock
                      ? language === 'vi'
                        ? 'Nới khối +SIZE [R]'
                        : 'Widen +SIZE [R]'
                      : language === 'vi'
                        ? 'Khối đang đầy [R]'
                        : 'Block Full [R]'}
                </span>
              </button>
            </div>
            <span
              className={`px-1 font-mono-tabular text-[10px] font-bold tracking-wide ${
                isIncognito ? 'text-[#9AA0A6]' : 'text-[#3C4043]'
              }`}
            >
              Space · Q Auto · E Incognito · R +SIZE · P Pause
            </span>
          </div>
        </footer>
      )}

      {/* Modals */}
      <LeaderboardModal
        isOpen={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
        deviceId={deviceId}
        language={language}
        isIncognito={isIncognito}
      />

      <LandmarkAtlasModal
        isOpen={atlasOpen}
        onClose={() => setAtlasOpen(false)}
        unlockedIds={unlockedLandmarkIds}
        highestFloor={bestScore}
        language={language}
        isIncognito={isIncognito}
        onSelectLandmark={(lm) => {
          setAtlasOpen(false);
          handleOpenLandmarkPopup(lm);
        }}
      />

      <LandmarkDetailModal
        landmark={inspectedLandmark}
        onClose={() => setInspectedLandmark(null)}
        onOpenAtlas={() => {
          setInspectedLandmark(null);
          setAtlasOpen(true);
        }}
        isUnlocked={
          inspectedLandmark ? unlockedLandmarkIds.includes(inspectedLandmark.id) : false
        }
        language={language}
        isIncognito={isIncognito}
      />

      <MascotDetailModal
        isOpen={mascotOpen}
        onClose={() => setMascotOpen(false)}
        language={language}
        isIncognito={isIncognito}
      />

      {/* Guide Modal */}
      {guideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#202124]/60 p-0 sm:p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="guide-modal-title"
          onClick={() => setGuideOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full sm:max-w-lg max-h-[90dvh] overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-3xl p-6 ${cardClass}`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <OrganizerLogos size="sm" align="start" isIncognito={isIncognito} className="mb-2" />
                <h2 id="guide-modal-title" className="mt-0.5 font-display text-lg font-bold tracking-tight">
                  {language === 'vi' ? 'Luật chơi & Sự kiện' : 'Scoring & Events'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full border-2 cursor-pointer ${
                  isIncognito
                    ? 'border-[#9AA0A6] text-[#E8EAED] hover:bg-[#3C4043]'
                    : 'border-[#202124] text-[#202124] hover:bg-[#F1F3F4]'
                }`}
                aria-label="Close guide"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5 text-sm leading-relaxed">
              <div>
                <h3 className="font-mono-tabular text-xs font-bold uppercase tracking-[0.12em] opacity-65">
                  {language === 'vi' ? '01 / Mở Game, Nhận Quà & Top 10' : '01 / Open Play, Gifts & Top 10'}
                </h3>
                <p className="mt-1 text-[13px] opacity-90">
                  {language === 'vi'
                    ? 'Khi Admin Mở game, bạn chơi tự do không giới hạn lượt và cạnh tranh Top 10 thời gian thực. Đạt từ mốc điểm quà trở lên (hiện ở cuối ván), hãy mang mã DF-XXXX tới quầy Admin để BTC duyệt quà (mỗi thiết bị nhận 1 lần). Khi Admin Khóa game lúc có diễn giả, ván đang chơi sẽ tự động dừng và lưu điểm.'
                    : 'When Admin opens the game, play freely for the real-time Top 10 leaderboard. Reaching the gift score threshold unlocks a DF-XXXX ticket at Game Over — bring it to the Admin desk for approval (1 gift per device). When Admin locks the game for speaker talks, active runs stop and save automatically.'}
                </p>
              </div>

              <div>
                <h3 className="font-mono-tabular text-xs font-bold uppercase tracking-[0.12em] opacity-65">
                  02 / Events
                </h3>
                <p className="mt-1 text-[13px] opacity-90">
                  {language === 'vi'
                    ? 'Mỗi 5 tầng ăn chữ DEVFEST (khớp ≥75%) đủ 7 chữ nhận +6đ & +SIZE. Khối Vàng mỗi 14 tầng (+2đ, Perfect +3đ & Fever 1.5x 3 tầng). 6 Perfect mở Anchor (-35% gió 3 tầng). Bão F34+ qua 3 tầng +4đ. Chạm mốc địa danh nhận buff; thả đúng nhịp ♪ BEAT +1/+2đ.'
                    : 'Collect DEVFEST letters every 5 floors (≥75% overlap) for +6 pts & +SIZE. Golden Blocks every 14 floors (+2 pts, Perfect +3 pts & 1.5x Fever). 6 Perfects grant Anchor (-35% sway). Survive F34+ Storm for +4 pts. Landmarks grant themed buffs; ♪ BEAT drops add +1/+2 pts.'}
                </p>
              </div>

              <div
                className={`rounded-2xl border-2 p-3.5 font-mono-tabular text-xs space-y-2 ${
                  isIncognito ? 'border-[#3C4043] bg-[#0D1322]' : 'border-[#202124] bg-[#F8F9FA]'
                }`}
              >
                <div className="flex items-center justify-between font-semibold">
                  <span>Space / Enter / Tap</span>
                  <span className="opacity-75">{language === 'vi' ? 'Thả khối' : 'Drop'}</span>
                </div>
                <div className="flex items-center justify-between font-semibold">
                  <span>Q</span>
                  <span className="opacity-75">
                    {language === 'vi' ? 'Auto-Correct (tự cứu nếu lỡ trượt)' : 'Auto-Correct (auto-saves miss)'}
                  </span>
                </div>
                <div className="flex items-center justify-between font-semibold">
                  <span>E</span>
                  <span className="opacity-75">Incognito 2x</span>
                </div>
                <div className="flex items-center justify-between font-semibold">
                  <span>R</span>
                  <span className="opacity-75">{language === 'vi' ? 'Nới rộng khối +SIZE' : 'Widen block +SIZE'}</span>
                </div>
                <div className="flex items-center justify-between font-semibold">
                  <span>P</span>
                  <span className="opacity-75">{language === 'vi' ? 'Tạm dừng' : 'Pause'}</span>
                </div>
              </div>

              <div className="flex justify-end">
                <a
                  href="#admin"
                  onClick={() => setGuideOpen(false)}
                  className="font-mono-tabular text-[11px] font-bold text-[#4285F4] hover:underline"
                >
                  BTC / Admin Panel →
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
