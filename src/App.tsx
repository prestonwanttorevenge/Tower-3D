import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  MapPin,
  Search,
  EyeOff,
  RotateCcw,
  Award,
  X,
  Volume2,
  VolumeX,
  Map,
  HelpCircle,
} from 'lucide-react';
import {
  AudioScale,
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
  getAttemptsRemaining,
  toPublicConfig,
} from './services/boothRules';
import { getDeviceFingerprintHash, getOrCreateDeviceId } from './services/deviceIdentity';
import { BoothApiError, boothApi } from './services/boothApi';
import { soundFx } from './audio/soundFx';
import { TowerCanvas, DropOutcome } from './components/TowerCanvas';
import { MusicLabPanel } from './components/MusicLabPanel';
import { LandmarkAtlasModal } from './components/LandmarkAtlasModal';
import { LandmarkDetailModal } from './components/LandmarkDetailModal';
import { MascotDetailModal } from './components/MascotDetailModal';
import { ClaimTicketCard } from './components/ClaimTicketCard';
import { AdminPanel } from './components/AdminPanel';
import {
  DaNangLandmarkModel,
  GdgocMascotSticker,
  loadCleanLandmarkCutout,
} from './components/DaNangLandmarkModel';

const STORAGE_BEST_SCORE = 'stacklab_danang_best_score_v1';
const STORAGE_UNLOCKED_LANDMARKS = 'stacklab_danang_unlocked_v1';
const STORAGE_NICKNAME = 'stacklab_nickname_v1';
const DEVFEST_GOOGLE_COLORS = ['#4285F4', '#EA4335', '#FBBC04', '#34A853'];

function checkIsAdminRoute(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.pathname === '/admin' || window.location.hash === '#admin';
}

export default function App() {
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(checkIsAdminRoute);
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
  const [accessCode, setAccessCode] = useState<string>('');
  const [startError, setStartError] = useState<string>('');
  const [isStarting, setIsStarting] = useState<boolean>(false);
  const isStartingRef = useRef<boolean>(false);
  const nicknameInputRef = useRef<HTMLInputElement | null>(null);

  const runTrackerRef = useRef<{
    runId: string | null;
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

  // Google Easter Egg Power-ups
  const [didYouMeanCharges, setDidYouMeanCharges] = useState<number>(1);
  const [didYouMeanArmed, setDidYouMeanArmed] = useState<boolean>(false);
  const [deathRescueCharges, setDeathRescueCharges] = useState<number>(1);
  const [incognitoCharges, setIncognitoCharges] = useState<number>(1);
  const [incognitoBlocksLeft, setIncognitoBlocksLeft] = useState<number>(0);

  // Sound FX state (no background music)
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [scale, setScale] = useState<AudioScale>('major');
  const [lastNoteName, setLastNoteName] = useState<string>('');

  // Signals, Popovers & Modals
  const [dropSignal, setDropSignal] = useState<number>(0);
  const [resetSignal, setResetSignal] = useState<number>(0);
  const [rescueSignal, setRescueSignal] = useState<number>(0);
  const [atlasOpen, setAtlasOpen] = useState<boolean>(false);
  const [guideOpen, setGuideOpen] = useState<boolean>(false);
  const [mascotOpen, setMascotOpen] = useState<boolean>(false);
  const [soundOpen, setSoundOpen] = useState<boolean>(false);

  const isIncognito = incognitoBlocksLeft > 0;
  const isCanvasPaused = Boolean(
    inspectedLandmark || atlasOpen || guideOpen || mascotOpen || soundOpen
  );

  // Listen to /admin or #admin route changes
  useEffect(() => {
    const syncRoute = () => setIsAdminRoute(checkIsAdminRoute());
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  const refreshBoothSession = useCallback(async (id: string, fp: string) => {
    if (!id) return;
    try {
      const session = await boothApi.getSession(id, fp);
      setEventConfig(session.config);
      setDeviceRecord(session.device);
      if (session.device?.nickname) {
        setNickname((prev) => prev || session.device?.nickname || '');
      }
    } catch {
      // keep existing state if offline
    }
  }, []);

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

  // Live-sync config/device when Admin toggles BOOTH <-> FREE_PLAY
  useEffect(() => {
    if (!deviceId || isAdminRoute || gameState === 'PLAYING') return;
    const sync = () => void refreshBoothSession(deviceId, fpHash);
    window.addEventListener('focus', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('focus', sync);
      window.removeEventListener('storage', sync);
    };
  }, [deviceId, fpHash, gameState, isAdminRoute, refreshBoothSession]);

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
    setSoundOpen(false);
    setInspectedLandmark(landmark);
  }, []);

  const handleOpenMascotPopup = useCallback(() => {
    soundFx.playMascotTap();
    setSoundOpen(false);
    setMascotOpen(true);
  }, []);

  const startNewGame = useCallback(async () => {
    if (isStartingRef.current) return;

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

      const res = await boothApi.startRun(activeId, activeFp, cleanName, accessCode);
      setDeviceRecord(res.device);

      runTrackerRef.current = {
        runId: res.runId,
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
      setDeathRescueCharges(res.mode === 'FREE_PLAY' ? 1 : 0);
      setIncognitoCharges(1);
      setIncognitoBlocksLeft(0);
      setEventState(createInitialEventState());
      setLastNoteName('');
      setActiveToast(null);
      setInspectedLandmark(null);
      setSoundOpen(false);
      setResetSignal((n) => n + 1);
      setGameState('PLAYING');
    } catch (err) {
      const apiErr = err as BoothApiError;
      if (apiErr?.code === 'ATTEMPTS_EXHAUSTED' || apiErr?.code === 'ALREADY_CLAIMED') {
        void refreshBoothSession(deviceId, fpHash);
        setGameState('TITLE_MENU');
      }
      setStartError(apiErr?.message || 'Không thể bắt đầu lượt chơi.');
    } finally {
      isStartingRef.current = false;
      setIsStarting(false);
    }
  }, [accessCode, deviceId, fpHash, language, nickname, refreshBoothSession]);

  const rescueWithAutoCorrect = useCallback(() => {
    if (eventConfig.mode === 'BOOTH') return;
    if (gameState !== 'GAME_OVER' || deathRescueCharges <= 0) return;
    soundFx.unlock();
    soundFx.playAutoCorrectChime();
    setDeathRescueCharges(0);
    setDidYouMeanArmed(false);
    setInspectedLandmark(null);
    setSoundOpen(false);
    setGameState('PLAYING');
    setRescueSignal((n) => n + 1);
  }, [deathRescueCharges, eventConfig.mode, gameState]);

  const armDidYouMean = useCallback(() => {
    if (gameState !== 'PLAYING') return;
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
          ? 'Lượt thả kế tiếp tự căn thẳng Perfect.'
          : 'Next drop snaps to Perfect.',
      accent: '#4285F4',
    });
  }, [didYouMeanArmed, didYouMeanCharges, gameState, language, showToast]);

  const consumeDidYouMean = useCallback(() => {
    setDidYouMeanArmed(false);
    setDidYouMeanCharges(0);
    soundFx.playAutoCorrectChime();
  }, []);

  const activateIncognito = useCallback(() => {
    if (gameState !== 'PLAYING') return;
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
  }, [gameState, incognitoBlocksLeft, incognitoCharges, language, showToast]);

  const handleToggleMute = useCallback(() => {
    const next = !isMuted;
    setIsMuted(next);
    soundFx.setMuted(next);
  }, [isMuted]);

  const handleChangeScale = useCallback((nextScale: AudioScale) => {
    setScale(nextScale);
    soundFx.setScale(nextScale);
    soundFx.playScalePreview();
  }, []);

  const handleDropOutcome = useCallback(
    (outcome: DropOutcome) => {
      setEventState(outcome.eventState);

      if (outcome.gameOver) {
        soundFx.playGameOver();
        setIncognitoBlocksLeft(0);
        setDidYouMeanArmed(false);
        setGameState('GAME_OVER');

        const t = runTrackerRef.current;
        if (t.runId && deviceId) {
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
            .finishRun(t.runId, deviceId, telemetry)
            .then((res) => {
              setDeviceRecord(res.device);
              setEventConfig(res.config);
            })
            .catch(() => {
              // ignore transient network errors
            });
          runTrackerRef.current.runId = null;
        }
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
      setComboStreak(outcome.comboStreak);
      setMaxComboRun((m) => Math.max(m, outcome.comboStreak));
      if (outcome.isPerfect) {
        setPerfectCountRun((c) => c + 1);
      }

      const noteName = soundFx.playBlockDrop(outcome.comboStreak, outcome.isPerfect);
      setLastNoteName(noteName);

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
          title: 'Auto-Correct',
          subtitle:
            language === 'vi'
              ? 'Đã căn thẳng Perfect & hồi rộng khối.'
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
    [bestScore, deviceId, incognitoBlocksLeft, language, showToast]
  );

  useEffect(() => {
    if (isAdminRoute) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
        if (e.key === 'Enter' && gameState === 'TITLE_MENU') {
          e.preventDefault();
          void startNewGame();
        }
        return;
      }

      if (inspectedLandmark || atlasOpen || guideOpen || mascotOpen || soundOpen) {
        if (e.key === 'Escape') {
          setInspectedLandmark(null);
          setAtlasOpen(false);
          setGuideOpen(false);
          setMascotOpen(false);
          setSoundOpen(false);
        }
        return;
      }

      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        if (gameState === 'TITLE_MENU' || gameState === 'GAME_OVER') {
          void startNewGame();
        } else if (gameState === 'PLAYING') {
          setDropSignal((s) => s + 1);
        }
      } else if (e.key === 'q' || e.key === 'Q') {
        if (gameState === 'GAME_OVER' && deathRescueCharges > 0 && eventConfig.mode === 'FREE_PLAY') {
          rescueWithAutoCorrect();
        } else {
          armDidYouMean();
        }
      } else if (e.key === 'e' || e.key === 'E') {
        activateIncognito();
      } else if (e.key === 'm' || e.key === 'M') {
        handleToggleMute();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activateIncognito,
    armDidYouMean,
    atlasOpen,
    deathRescueCharges,
    eventConfig.mode,
    gameState,
    guideOpen,
    handleToggleMute,
    inspectedLandmark,
    isAdminRoute,
    mascotOpen,
    rescueWithAutoCorrect,
    soundOpen,
    startNewGame,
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

  if (isAdminRoute) {
    return (
      <AdminPanel
        onBackToGame={() => {
          window.history.pushState(null, '', '/');
          setIsAdminRoute(false);
          if (deviceId) void refreshBoothSession(deviceId, fpHash);
        }}
      />
    );
  }

  const attemptsRemaining = getAttemptsRemaining(deviceRecord, eventConfig);
  const totalBoothAllowed = eventConfig.maxAttempts + (deviceRecord?.bonusAttempts ?? 0);
  const isBoothLocked =
    eventConfig.mode === 'BOOTH' &&
    Boolean(deviceRecord && (attemptsRemaining <= 0 || deviceRecord.claimed));

  const approxMeters = getAltitudeAtFloor(floor);
  const pillClass = isIncognito ? 'devfest-pill-dark' : 'devfest-pill';
  const cardClass = isIncognito ? 'devfest-card-dark' : 'devfest-card';
  const scales: { id: AudioScale; short: string }[] = [
    { id: 'pentatonic', short: 'Penta' },
    { id: 'major', short: 'Major' },
    { id: 'lydian', short: 'Lydian' },
  ];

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
        onConsumeDidYouMean={consumeDidYouMean}
        onDropOutcome={handleDropOutcome}
        onEventStateChange={setEventState}
        onSelectLandmark={handleOpenLandmarkPopup}
        onSelectMascot={handleOpenMascotPopup}
        onStartGame={() => {
          if (!isBoothLocked) void startNewGame();
        }}
        dropSignal={dropSignal}
        resetSignal={resetSignal}
        rescueSignal={rescueSignal}
      />

      {/* Compact Single-Row Top Bar */}
      <header className="pointer-events-none absolute top-3 inset-x-3 sm:top-4 sm:inset-x-6 z-20 flex items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
          <div className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 ${pillClass}`}>
            <svg width="16" height="11" viewBox="0 0 24 16" fill="none" aria-hidden="true">
              <path d="M9.5 2L3 8" stroke="#4285F4" strokeWidth="3.2" strokeLinecap="round" />
              <path d="M3 8L9.5 14" stroke="#EA4335" strokeWidth="3.2" strokeLinecap="round" />
              <path d="M14.5 2L21 8" stroke="#FBBC04" strokeWidth="3.2" strokeLinecap="round" />
              <path d="M21 8L14.5 14" stroke="#34A853" strokeWidth="3.2" strokeLinecap="round" />
            </svg>
            <span className="font-display text-xs sm:text-sm font-bold tracking-tight whitespace-nowrap">
              StackLab<span className="hidden sm:inline text-[#4285F4]"> Đà Nẵng</span>
            </span>
          </div>

          {gameState === 'PLAYING' && (
            <span
              className={`hidden sm:inline-flex items-center rounded-full px-2.5 py-1 font-mono-tabular text-[11px] font-bold ${
                eventConfig.mode === 'BOOTH' ? 'devfest-btn-yellow' : pillClass
              }`}
            >
              {eventConfig.mode === 'BOOTH'
                ? `${deviceRecord?.attemptsUsed ?? 1}/${totalBoothAllowed}`
                : 'Free Play'}
            </span>
          )}
        </div>

        <div className="pointer-events-auto relative flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setSoundOpen(false);
              setAtlasOpen(true);
            }}
            className={`min-h-[36px] sm:min-h-[38px] inline-flex items-center gap-1 rounded-full px-2.5 sm:px-3 font-mono-tabular text-[11px] font-bold cursor-pointer ${pillClass}`}
            aria-label={language === 'vi' ? '7 biểu tượng Đà Nẵng' : 'Da Nang Landmarks Atlas'}
          >
            <Map className="h-3.5 w-3.5 text-[#4285F4]" />
            <span>{unlockedLandmarkIds.length}/7</span>
          </button>

          <button
            type="button"
            onClick={() => setSoundOpen((o) => !o)}
            className={`lg:hidden min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full cursor-pointer ${
              soundOpen ? 'devfest-btn-blue' : pillClass
            }`}
            aria-label={language === 'vi' ? 'Âm thanh & âm giai' : 'Sound & scale settings'}
          >
            {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setSoundOpen(false);
              setGuideOpen(true);
            }}
            className={`min-h-[36px] sm:min-h-[38px] min-w-[36px] sm:min-w-[38px] flex items-center justify-center rounded-full cursor-pointer ${pillClass}`}
            aria-label={language === 'vi' ? 'Luật chơi & phím tắt' : 'Rules & shortcuts'}
          >
            <HelpCircle className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setLanguage((l) => (l === 'vi' ? 'en' : 'vi'))}
            className={`min-h-[36px] sm:min-h-[38px] rounded-full px-2.5 font-mono-tabular text-[11px] font-bold cursor-pointer ${pillClass}`}
          >
            {language === 'vi' ? 'VI' : 'EN'}
          </button>

          {gameState !== 'TITLE_MENU' && (
            <button
              type="button"
              onClick={() => {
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

          {soundOpen && (
            <div className="lg:hidden absolute right-0 top-12 z-40 w-[268px] animate-fade-up">
              <MusicLabPanel
                language={language}
                isMuted={isMuted}
                onToggleMute={handleToggleMute}
                scale={scale}
                onChangeScale={handleChangeScale}
                comboStreak={comboStreak}
                lastNoteName={lastNoteName}
                isIncognito={isIncognito}
              />
            </div>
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
          className={`pointer-events-none absolute bottom-[86px] left-1/2 -translate-x-1/2 lg:bottom-auto lg:left-auto lg:translate-x-0 lg:top-18 lg:right-6 z-20 w-[calc(100%-1.5rem)] max-w-[290px] rounded-2xl p-2.5 sm:p-3 text-left animate-fade-up ${cardClass}`}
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
              <p className="font-display text-xs font-bold leading-snug truncate">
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
        <div className="pointer-events-none absolute inset-x-0 top-14 sm:top-16 z-10 flex flex-col items-center px-4 text-center animate-fade-up">
          <button
            type="button"
            onClick={handleOpenMascotPopup}
            className="devfest-btn-yellow pointer-events-auto inline-flex items-center gap-2 rounded-full pl-1.5 pr-3.5 py-1 max-w-full cursor-pointer"
          >
            <GdgocMascotSticker className="h-6 w-6 sm:h-7 sm:w-7 shrink-0" />
            <span className="hidden sm:inline font-mono-tabular text-[10.5px] font-bold tracking-wide">
              DEVFEST GDG CLOUD DA NANG × GDGoC DUT 2026
            </span>
            <span className="sm:hidden font-mono-tabular text-[10px] font-bold tracking-wide truncate">
              GDG CLOUD ĐN × GDGoC DUT 2026
            </span>
          </button>

          <h1
            className={`mt-3 font-display text-3xl min-[400px]:text-4xl sm:text-6xl font-bold tracking-tight leading-[1.02] ${
              isIncognito ? 'devfest-title-shadow-dark text-white' : 'devfest-title-shadow text-[#202124]'
            }`}
          >
            STACKLAB{' '}
            <span className={isIncognito ? 'text-[#8AB4F8]' : 'text-[#4285F4]'}>ĐÀ NẴNG</span>
          </h1>

          {/* Event Session Status Badge */}
          <div
            className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 font-mono-tabular text-[10.5px] font-bold ${
              eventConfig.mode === 'BOOTH'
                ? 'bg-[#202124] text-[#FBBC04]'
                : 'bg-[#34A853] text-white'
            }`}
          >
            <span>
              {eventConfig.mode === 'BOOTH'
                ? language === 'vi'
                  ? `Booth nhận quà · Còn ${attemptsRemaining}/${totalBoothAllowed} lượt`
                  : `Booth Gift Mode · ${attemptsRemaining}/${totalBoothAllowed} runs left`
                : language === 'vi'
                  ? 'Chế độ tự do (Sau 15h) · Không giới hạn · Không quà'
                  : 'Free Play · Unlimited · No Prizes'}
            </span>
          </div>

          {/* If device exhausted 3/3 Booth runs or already claimed, show live verification ticket */}
          {isBoothLocked && deviceRecord ? (
            <div className="pointer-events-auto mt-3.5 w-full max-w-[330px] space-y-2.5">
              <div className={`rounded-3xl p-4 ${cardClass}`}>
                <ClaimTicketCard
                  device={deviceRecord}
                  config={eventConfig}
                  language={language}
                  isIncognito={isIncognito}
                />
                <p className="mt-2.5 text-xs font-medium text-[#5F6368] dark:text-[#9AA0A6]">
                  {deviceRecord.claimed
                    ? language === 'vi'
                      ? 'Thiết bị đã xác nhận nhận quà tại booth.'
                      : 'Prize claimed for this device.'
                    : language === 'vi'
                      ? 'Đã dùng hết lượt trên thiết bị — đưa mã trên cho BTC kiểm tra nhé!'
                      : 'All runs used — show this live code to organizers!'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAtlasOpen(true)}
                className={`${pillClass} min-h-[42px] rounded-full px-5 py-2 text-xs font-bold cursor-pointer`}
              >
                {language === 'vi' ? '7 Địa danh Đà Nẵng' : '7 Da Nang Landmarks'}
              </button>
            </div>
          ) : (
            <div className="pointer-events-auto mt-3 w-full max-w-[330px] flex flex-col items-center gap-2.5">
              {/* Kahoot-style Nickname Input (+ optional Free Play Access Code) */}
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

                {eventConfig.mode === 'FREE_PLAY' && eventConfig.requiresAccessCode && (
                  <input
                    type="text"
                    maxLength={24}
                    value={accessCode}
                    onChange={(e) => {
                      setAccessCode(e.target.value);
                      if (startError) setStartError('');
                    }}
                    placeholder={
                      language === 'vi' ? 'Nhập mã vào chơi...' : 'Enter Free Play code...'
                    }
                    className={`w-full min-h-[40px] rounded-full border-2 px-4 text-center font-mono-tabular text-xs font-bold uppercase focus:outline-none ${
                      isIncognito
                        ? 'border-[#9AA0A6] bg-[#1B2232] text-white placeholder:text-[#9AA0A6]'
                        : 'border-[#202124] bg-white text-[#202124] placeholder:text-[#5F6368]'
                    }`}
                  />
                )}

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

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  disabled={isStarting}
                  onClick={() => void startNewGame()}
                  className="devfest-btn-blue min-h-[44px] rounded-full px-6 py-2.5 text-sm font-bold cursor-pointer disabled:opacity-60"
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
                  className={`${pillClass} min-h-[44px] rounded-full px-4 py-2.5 text-sm font-bold cursor-pointer`}
                >
                  {language === 'vi' ? '7 Địa danh' : '7 Landmarks'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Game Over Overlay */}
      {gameState === 'GAME_OVER' && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-start pt-14 sm:pt-20 px-4 pb-8 text-center overflow-y-auto animate-fade-up">
          <div className={`pointer-events-auto max-w-sm w-full rounded-3xl p-5 sm:p-6 ${cardClass}`}>
            <p
              className={`font-mono-tabular text-[10.5px] font-bold uppercase tracking-[0.14em] ${
                isIncognito ? 'text-[#9AA0A6]' : 'text-[#5F6368]'
              }`}
            >
              Game Over · {language === 'vi' ? `Kỷ lục máy ${bestScore}` : `Local Best ${bestScore}`}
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

            {/* Booth Mode Verification Ticket */}
            {eventConfig.mode === 'BOOTH' && deviceRecord && (
              <div className="mt-3.5">
                <ClaimTicketCard
                  device={deviceRecord}
                  config={eventConfig}
                  language={language}
                  isIncognito={isIncognito}
                />
              </div>
            )}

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
                  <div className="flex items-center gap-1.5 font-display text-xs font-bold">
                    <Award
                      className="h-3.5 w-3.5 shrink-0"
                      style={{ color: currentLandmark.accentHex }}
                    />
                    <span className="truncate">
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

            {/* Death Rescue ONLY allowed in FREE_PLAY mode */}
            {eventConfig.mode === 'FREE_PLAY' && deathRescueCharges > 0 && (
              <button
                type="button"
                onClick={rescueWithAutoCorrect}
                className="devfest-btn-blue mt-3.5 w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold cursor-pointer"
              >
                <Search className="h-4 w-4 shrink-0" />
                <span>
                  {language === 'vi'
                    ? 'Cứu tháp Auto-Correct (1/1)'
                    : 'Auto-Correct Rescue (1/1)'}
                </span>
              </button>
            )}

            <div className="mt-3.5 flex items-center gap-2">
              {!isBoothLocked ? (
                <button
                  type="button"
                  disabled={isStarting}
                  onClick={() => void startNewGame()}
                  className={`${
                    eventConfig.mode === 'FREE_PLAY' && deathRescueCharges > 0
                      ? pillClass
                      : 'devfest-btn-blue'
                  } min-h-[44px] flex-1 rounded-full px-4 py-2.5 text-sm font-bold cursor-pointer`}
                >
                  {eventConfig.mode === 'BOOTH'
                    ? language === 'vi'
                      ? `Chơi lượt tiếp (còn ${attemptsRemaining})`
                      : `Next run (${attemptsRemaining} left)`
                    : language === 'vi'
                      ? 'Chơi lại'
                      : 'Play again'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setGameState('TITLE_MENU')}
                  className="devfest-btn-blue min-h-[44px] flex-1 rounded-full px-4 py-2.5 text-sm font-bold cursor-pointer"
                >
                  {language === 'vi' ? 'Giữ mã đổi quà' : 'Keep Claim Code'}
                </button>
              )}

              <button
                type="button"
                onClick={() => setAtlasOpen(true)}
                className={`${pillClass} min-h-[44px] rounded-full px-4 py-2.5 text-sm font-bold cursor-pointer`}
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
                {didYouMeanArmed ? 'Perfect!' : didYouMeanCharges > 0 ? 'Auto 1x' : language === 'vi' ? 'Đã dùng' : 'Used'}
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
                {isIncognito ? `2x (${incognitoBlocksLeft})` : `${language === 'vi' ? 'Ẩn danh' : 'Incognito'} ×${incognitoCharges}`}
              </span>
            </button>

            <div
              className={`min-h-[48px] min-w-0 flex items-center justify-center gap-1 rounded-2xl px-2 font-mono-tabular text-[11px] font-bold ${pillClass}`}
            >
              <Map className="h-3.5 w-3.5 shrink-0 text-[#4285F4]" />
              <span className="truncate">
                {nextLandmark
                  ? `F${nextLandmark.floor}·${formatAltitude(nextLandmark.altitudeMeters, language)}`
                  : '7/7'}
              </span>
            </div>
          </div>

          {/* Laptop 3-Zone Floating Wings (>= 1024px) */}
          <div className="hidden lg:flex items-end justify-between gap-4">
            <div className="pointer-events-auto flex flex-col items-start gap-1.5 min-w-[220px]">
              {gameMode === 'DANANG' &&
                (nextLandmark ? (
                  <div className={`flex items-center gap-3 rounded-2xl p-2 pr-3.5 ${cardClass}`}>
                    <DaNangLandmarkModel id={nextLandmark.id} className="h-11 w-14 shrink-0" />
                    <div className="min-w-[140px] max-w-[190px]">
                      <div className="flex items-center justify-between gap-2 font-mono-tabular text-[10px] opacity-70">
                        <span>F{nextLandmark.floor}</span>
                        <span>{formatAltitude(nextLandmark.altitudeMeters, language)}</span>
                      </div>
                      <p className="mt-0.5 font-display text-xs font-bold truncate">
                        {language === 'vi' ? nextLandmark.nameVi : nextLandmark.nameEn}
                      </p>
                      <div
                        className={`mt-1.5 h-1.5 w-full overflow-hidden rounded-full ${
                          isIncognito ? 'bg-[#0D1322]' : 'bg-[#E8EAED]'
                        }`}
                      >
                        <div
                          className="h-full transition-all duration-200"
                          style={{
                            width: `${altitudeProgress}%`,
                            backgroundColor: nextLandmark.accentHex,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className={`rounded-full px-3.5 py-2 font-mono-tabular text-[11px] font-bold ${pillClass}`}>
                    {language === 'vi' ? '7/7 Đỉnh Bà Nà 1.414m+' : '7/7 Ba Na Peak 1,414m+'}
                  </div>
                ))}
              <span
                className={`px-1 font-mono-tabular text-[10px] font-bold tracking-wide ${
                  isIncognito ? 'text-[#9AA0A6]' : 'text-[#3C4043]'
                }`}
              >
                DEVFEST GDG CLOUD DA NANG × GDGoC DUT 2026
              </span>
            </div>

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
            </div>

            <div className="pointer-events-auto flex flex-col items-end gap-1.5 min-w-[220px]">
              <div className={`inline-flex items-center gap-1 rounded-full p-1 ${pillClass}`}>
                <button
                  type="button"
                  onClick={handleToggleMute}
                  className={`min-h-[32px] min-w-[32px] flex items-center justify-center rounded-full transition-colors cursor-pointer ${
                    isIncognito ? 'hover:bg-[#3C4043]' : 'hover:bg-[#F1F3F4]'
                  }`}
                  aria-label={isMuted ? 'Unmute SFX' : 'Mute SFX'}
                  title={language === 'vi' ? 'Tắt/bật âm thanh [M]' : 'Toggle sound [M]'}
                >
                  {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                </button>

                {scales.map((item) => {
                  const active = scale === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleChangeScale(item.id)}
                      className={`min-h-[30px] rounded-full px-2.5 text-[11px] font-bold transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#4285F4] text-white'
                          : isIncognito
                            ? 'text-[#9AA0A6] hover:text-white'
                            : 'text-[#5F6368] hover:text-[#202124]'
                      }`}
                    >
                      {item.short}
                    </button>
                  );
                })}

                {lastNoteName && (
                  <span className="px-2 font-mono-tabular text-[10px] font-bold opacity-75">
                    {lastNoteName}
                  </span>
                )}
              </div>
              <span
                className={`px-1 font-mono-tabular text-[10px] font-bold tracking-wide ${
                  isIncognito ? 'text-[#9AA0A6]' : 'text-[#3C4043]'
                }`}
              >
                Space · Q Auto · E Incognito · M Mute
              </span>
            </div>
          </div>
        </footer>
      )}

      {/* Modals */}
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
            className={`w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-6 ${cardClass}`}
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="font-mono-tabular text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#4285F4]">
                  DevFest GDG Cloud Da Nang × GDGoC DUT 2026
                </p>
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
                  01 / Booth & Free Play
                </h3>
                <p className="mt-1 text-[13px] opacity-90">
                  {language === 'vi'
                    ? 'Trong khung giờ Booth nhận quà, mỗi thiết bị có tối đa 3 lượt chơi (không Cứu tháp) và nhận mã DF-XXXX kèm điểm cao nhất để đối chiếu BTC. Sau 15h00 BTC mở Free Play không giới hạn lượt.'
                    : 'During Booth Prize Hours, each device gets 3 runs (no Death Rescue) and a live DF-XXXX code with its best score. After 15:00, Free Play unlocks unlimited runs.'}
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
                  <span className="opacity-75">Auto-Correct (1x)</span>
                </div>
                <div className="flex items-center justify-between font-semibold">
                  <span>E</span>
                  <span className="opacity-75">Incognito 2x</span>
                </div>
                <div className="flex items-center justify-between font-semibold">
                  <span>M</span>
                  <span className="opacity-75">{language === 'vi' ? 'Tắt / bật âm' : 'Mute SFX'}</span>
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
