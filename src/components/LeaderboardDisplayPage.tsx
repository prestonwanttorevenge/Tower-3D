import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Maximize2, Minimize2, RefreshCw, Trophy, WifiOff } from 'lucide-react';
import { DANANG_LANDMARKS, formatAltitude } from '../data/landmarks';
import { boothApi, isLocalDemoMode } from '../services/boothApi';
import { LeaderboardEntry, LeaderboardResponse } from '../services/boothRules';
import { OrganizerLogos } from './OrganizerLogos';

interface LeaderboardDisplayPageProps {
  onBackToGame: () => void;
}

const POLL_INTERVAL_MS = 2500;

const PODIUM_STYLE: Record<number, { badge: string; cardAccent: string; label: string }> = {
  1: {
    badge: 'bg-[#FBBC04] text-[#202124]',
    cardAccent: 'border-[#202124] bg-[#FFFBEB]',
    label: 'TOP 1',
  },
  2: {
    badge: 'bg-[#E2E8F0] text-[#202124]',
    cardAccent: 'border-[#202124] bg-[#FFFFFF]',
    label: 'TOP 2',
  },
  3: {
    badge: 'bg-[#FDBA74] text-[#202124]',
    cardAccent: 'border-[#202124] bg-[#FFFFFF]',
    label: 'TOP 3',
  },
};

function getLandmarkName(landmarkId: string | null): string | null {
  if (!landmarkId) return null;
  return DANANG_LANDMARKS.find((l) => l.id === landmarkId)?.nameVi ?? null;
}

export const LeaderboardDisplayPage: React.FC<LeaderboardDisplayPageProps> = ({
  onBackToGame,
}) => {
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<boolean>(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => {
    try {
      return Boolean(document.fullscreenElement);
    } catch {
      return false;
    }
  });

  const inFlightRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);

  const loadLeaderboard = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setLoading(true);
    try {
      const res = await boothApi.getLeaderboard();
      if (!mountedRef.current) return;
      setData(res);
      setSyncError(false);
      setLastUpdatedAt(Date.now());
    } catch {
      if (!mountedRef.current) return;
      setSyncError(true);
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void loadLeaderboard();

    const intervalId = window.setInterval(() => {
      if (!document.hidden) {
        void loadLeaderboard();
      }
    }, POLL_INTERVAL_MS);

    const onVisibilityChange = () => {
      if (!document.hidden) {
        void loadLeaderboard();
      }
    };

    const onStorage = () => {
      void loadLeaderboard();
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('storage', onStorage);

    return () => {
      mountedRef.current = false;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('storage', onStorage);
    };
  }, [loadLeaderboard]);

  useEffect(() => {
    const onFullscreenChange = () => {
      try {
        setIsFullscreen(Boolean(document.fullscreenElement));
      } catch {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen blocks by browser/kiosk policy
    }
  };

  const entries = (data?.entries ?? []).slice(0, 10);
  const podiumEntries = entries.slice(0, 3);
  const restEntries = entries.slice(3, 10);
  const totalPlayers = data?.totalPlayers ?? 0;

  const formattedTime = lastUpdatedAt
    ? new Date(lastUpdatedAt).toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : '--:--:--';

  const getPodiumOrderClass = (entry: LeaderboardEntry) => {
    if (podiumEntries.length < 2) return '';
    if (entry.rank === 1) return 'md:order-2 md:-translate-y-2';
    if (entry.rank === 2) return 'md:order-1';
    return 'md:order-3';
  };

  return (
    <div className="min-h-[100dvh] bg-[#CFE6FF] text-[#202124] px-4 py-4 sm:px-6 sm:py-5 lg:px-8">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
        <header className="devfest-card rounded-3xl px-4 py-3.5 sm:px-6 sm:py-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <OrganizerLogos size="md" align="start" />
              <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#202124] bg-[#E6F4EA] px-2.5 py-0.5 font-mono-tabular text-[11px] font-bold uppercase tracking-wider text-[#137333]">
                <span className="h-2 w-2 rounded-full bg-[#34A853] animate-pulse" />
                {isLocalDemoMode ? 'Local Demo · Live' : 'LIVE · Top 10'}
              </span>
              {syncError && (
                <span className="inline-flex items-center gap-1 rounded-full border-2 border-[#202124] bg-[#FCE8E6] px-2.5 py-0.5 font-mono-tabular text-[11px] font-bold text-[#C5221F]">
                  <WifiOff className="h-3.5 w-3.5" />
                  Mất kết nối · đang thử lại
                </span>
              )}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2.5">
              <Trophy className="h-6 w-6 sm:h-7 sm:w-7 text-[#FBBC04] shrink-0" />
              <span>Top 10 Bảng Xếp Hạng Trực Tiếp</span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="devfest-btn-yellow rounded-full px-3.5 py-1.5 font-mono-tabular text-xs font-bold">
              {totalPlayers} người chơi
            </span>
            <span className="rounded-full border-2 border-[#202124] bg-[#F8F9FA] px-3 py-1.5 font-mono-tabular text-xs font-bold text-[#5F6368]">
              Cập nhật {formattedTime}
            </span>
            <button
              type="button"
              onClick={() => void loadLeaderboard()}
              className="devfest-pill rounded-full px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              aria-label="Làm mới bảng xếp hạng"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Làm mới</span>
            </button>
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="devfest-pill rounded-full px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              aria-label={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {isFullscreen ? 'Thu gọn' : 'Toàn màn hình'}
              </span>
            </button>
            <button
              type="button"
              onClick={onBackToGame}
              className="devfest-pill rounded-full px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Về game</span>
            </button>
          </div>
        </header>

        {entries.length === 0 ? (
          <div className="devfest-card rounded-3xl px-6 py-16 text-center">
            <Trophy className="mx-auto h-12 w-12 text-[#FBBC04]" />
            <p className="mt-4 font-display text-xl sm:text-2xl font-bold">
              {loading
                ? 'Đang tải bảng xếp hạng...'
                : 'Chưa có kỷ lục nào. Quét QR để mở màn leo tháp!'}
            </p>
          </div>
        ) : (
          <>
            <section
              aria-label="Top 3 dẫn đầu"
              className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1"
            >
              {podiumEntries.map((entry) => {
                const style = PODIUM_STYLE[entry.rank] ?? PODIUM_STYLE[3];
                const landmarkName = getLandmarkName(entry.landmarkId);

                return (
                  <article
                    key={entry.deviceId}
                    className={`devfest-card rounded-3xl p-5 flex flex-col justify-between gap-3 ${style.cardAccent} ${getPodiumOrderClass(entry)}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center justify-center rounded-full border-2 border-[#202124] px-3 py-1 font-mono-tabular text-xs font-bold ${style.badge}`}
                      >
                        #{entry.rank} · {style.label}
                      </span>
                      <span className="font-mono-tabular text-xs font-bold text-[#5F6368]">
                        {entry.floor}F · {formatAltitude(entry.altitudeMeters, 'vi')}
                      </span>
                    </div>

                    <div className="min-w-0">
                      <p className="font-display text-xl sm:text-2xl font-bold truncate">
                        {entry.nickname}
                      </p>
                      <p className="mt-0.5 font-mono-tabular text-xs text-[#5F6368] truncate">
                        {landmarkName ?? 'Tháp Đà Nẵng'}
                      </p>
                    </div>

                    <div className="flex items-baseline gap-1.5 border-t-2 border-[#202124]/15 pt-2.5 font-mono-tabular">
                      <span className="text-3xl sm:text-4xl font-bold text-[#1A73E8]">
                        {entry.score}
                      </span>
                      <span className="text-sm font-bold text-[#5F6368]">pts</span>
                    </div>
                  </article>
                );
              })}
            </section>

            {restEntries.length > 0 && (
              <section aria-label="Hạng 4 đến 10" className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {restEntries.map((entry) => {
                  const landmarkName = getLandmarkName(entry.landmarkId);
                  return (
                    <div
                      key={entry.deviceId}
                      className="devfest-card rounded-2xl px-4 py-3 flex items-center gap-3.5"
                    >
                      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-[#202124] bg-[#F1F3F4] font-mono-tabular text-sm font-bold">
                        {entry.rank}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-display text-base sm:text-lg font-bold truncate">
                          {entry.nickname}
                        </p>
                        <p className="font-mono-tabular text-xs text-[#5F6368] truncate">
                          {entry.floor}F · {formatAltitude(entry.altitudeMeters, 'vi')}
                          {landmarkName ? ` · ${landmarkName}` : ''}
                        </p>
                      </div>
                      <div className="text-right shrink-0 font-mono-tabular">
                        <span className="text-lg sm:text-xl font-bold">{entry.score}</span>
                        <span className="ml-1 text-xs font-bold text-[#5F6368]">pts</span>
                      </div>
                    </div>
                  );
                })}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
};
