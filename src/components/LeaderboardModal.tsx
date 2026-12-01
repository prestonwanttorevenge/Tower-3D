import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, Trophy, X } from 'lucide-react';
import { DANANG_LANDMARKS, formatAltitude } from '../data/landmarks';
import { boothApi } from '../services/boothApi';
import { LeaderboardResponse } from '../services/boothRules';
import { Language } from '../types/game';

interface LeaderboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  deviceId: string;
  language: Language;
  isIncognito: boolean;
}

const MODAL_POLL_INTERVAL_MS = 3000;

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  isOpen,
  onClose,
  deviceId,
  language,
  isIncognito,
}) => {
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(true);

  const load = useCallback(
    async (silent = false) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      if (!silent) setLoading(true);
      try {
        const res = await boothApi.getLeaderboard(deviceId || undefined);
        if (mountedRef.current) setData(res);
      } catch {
        // keep previous snapshot
      } finally {
        inFlightRef.current = false;
        if (mountedRef.current) setLoading(false);
      }
    },
    [deviceId]
  );

  useEffect(() => {
    mountedRef.current = true;
    if (!isOpen) return () => {
      mountedRef.current = false;
    };

    void load(false);

    const intervalId = window.setInterval(() => {
      if (!document.hidden) {
        void load(true);
      }
    }, MODAL_POLL_INTERVAL_MS);

    const onVisibility = () => {
      if (!document.hidden) void load(true);
    };
    const onStorage = () => void load(true);

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('storage', onStorage);

    return () => {
      mountedRef.current = false;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('storage', onStorage);
    };
  }, [isOpen, load]);

  if (!isOpen) return null;

  const myEntry = data?.myEntry ?? null;
  const entries = (data?.entries ?? []).slice(0, 10);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#202124]/60 p-0 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="leaderboard-modal-title"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full sm:max-w-lg max-h-[88vh] overflow-hidden rounded-t-3xl sm:rounded-3xl flex flex-col ${
          isIncognito ? 'devfest-card-dark' : 'devfest-card'
        }`}
      >
        <div
          className={`flex items-center justify-between border-b-2 px-5 py-4 sm:px-6 ${
            isIncognito ? 'border-[#3C4043]' : 'border-[#202124]'
          }`}
        >
          <div>
            <p className="inline-flex items-center gap-1.5 font-mono-tabular text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#34A853]">
              <span className="h-2 w-2 rounded-full bg-[#34A853] animate-pulse" />
              <span>
                {language === 'vi' ? 'Top 10 · Thời gian thực' : 'Top 10 · Live'} ·{' '}
                {data?.totalPlayers ?? 0} {language === 'vi' ? 'người chơi' : 'players'}
              </span>
            </p>
            <h2
              id="leaderboard-modal-title"
              className="mt-0.5 flex items-center gap-2 font-display text-lg font-bold tracking-tight"
            >
              <Trophy className="h-4.5 w-4.5 text-[#FBBC04]" />
              <span>{language === 'vi' ? 'Top 10 Bảng Xếp Hạng' : 'Top 10 Leaderboard'}</span>
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void load(false)}
              className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full border-2 transition-colors cursor-pointer ${
                isIncognito
                  ? 'border-[#9AA0A6] text-[#E8EAED] hover:bg-[#3C4043]'
                  : 'border-[#202124] text-[#202124] hover:bg-[#F1F3F4]'
              }`}
              aria-label={language === 'vi' ? 'Làm mới bảng xếp hạng' : 'Refresh leaderboard'}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full border-2 transition-colors cursor-pointer ${
                isIncognito
                  ? 'border-[#9AA0A6] text-[#E8EAED] hover:bg-[#3C4043]'
                  : 'border-[#202124] text-[#202124] hover:bg-[#F1F3F4]'
              }`}
              aria-label={language === 'vi' ? 'Đóng bảng xếp hạng' : 'Close leaderboard'}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {myEntry && (
          <div
            className={`mx-4 mt-3 sm:mx-6 rounded-2xl border-2 px-3.5 py-2.5 flex items-center justify-between gap-3 ${
              isIncognito
                ? 'border-[#8AB4F8] bg-[#0D1322]'
                : 'border-[#202124] bg-[#EEF4FE]'
            }`}
          >
            <div className="min-w-0">
              <p className="font-mono-tabular text-[10px] font-bold uppercase text-[#4285F4]">
                {language === 'vi' ? 'Hạng của bạn' : 'Your rank'}
              </p>
              <p className="font-display text-sm font-bold truncate">
                #{myEntry.rank} · {myEntry.nickname}
              </p>
            </div>
            <div className="text-right shrink-0 font-mono-tabular">
              <p className="text-sm font-bold text-[#1A73E8] dark:text-[#8AB4F8]">
                {myEntry.score} pts
              </p>
              <p className="text-[10.5px] opacity-75">
                {myEntry.floor}F · {formatAltitude(myEntry.altitudeMeters, language)}
              </p>
            </div>
          </div>
        )}

        <div className="overflow-y-auto p-4 sm:p-6 space-y-2">
          {entries.length === 0 ? (
            <p
              className={`py-10 text-center text-sm ${
                isIncognito ? 'text-[#9AA0A6]' : 'text-[#5F6368]'
              }`}
            >
              {loading
                ? language === 'vi'
                  ? 'Đang tải bảng xếp hạng...'
                  : 'Loading leaderboard...'
                : language === 'vi'
                  ? 'Chưa có kỷ lục nào. Hãy là người đầu tiên leo tháp!'
                  : 'No scores yet. Be the first on the board!'}
            </p>
          ) : (
            entries.map((entry) => {
              const isMe = entry.deviceId === deviceId;
              const lm = entry.landmarkId
                ? DANANG_LANDMARKS.find((l) => l.id === entry.landmarkId)
                : null;
              const rankBadgeClass =
                entry.rank === 1
                  ? 'bg-[#FBBC04] text-[#202124]'
                  : entry.rank === 2
                    ? 'bg-[#E2E8F0] text-[#202124]'
                    : entry.rank === 3
                      ? 'bg-[#FDBA74] text-[#202124]'
                      : isIncognito
                        ? 'bg-[#0D1322] text-[#E8EAED]'
                        : 'bg-[#F1F3F4] text-[#202124]';

              return (
                <div
                  key={entry.deviceId}
                  className={`flex items-center gap-3 rounded-2xl border-2 px-3 py-2.5 ${
                    isMe
                      ? isIncognito
                        ? 'border-[#8AB4F8] bg-[#0D1322]'
                        : 'border-[#4285F4] bg-[#EEF4FE]'
                      : isIncognito
                        ? 'border-[#3C4043] bg-[#0D1322]/60'
                        : 'border-[#DADCE0] bg-[#F8F9FA]'
                  }`}
                >
                  <span
                    className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#202124] font-mono-tabular text-xs font-bold ${rankBadgeClass}`}
                  >
                    {entry.rank}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className="font-display text-sm font-bold truncate">{entry.nickname}</p>
                      {isMe && (
                        <span className="rounded-full bg-[#4285F4] px-1.5 py-0.5 font-mono-tabular text-[9px] font-bold text-white shrink-0">
                          {language === 'vi' ? 'Bạn' : 'You'}
                        </span>
                      )}
                    </div>
                    <p
                      className={`font-mono-tabular text-[10.5px] truncate ${
                        isIncognito ? 'text-[#9AA0A6]' : 'text-[#5F6368]'
                      }`}
                    >
                      {entry.floor}F · {formatAltitude(entry.altitudeMeters, language)}
                      {lm ? ` · ${language === 'vi' ? lm.nameVi : lm.nameEn}` : ''}
                    </p>
                  </div>

                  <div className="text-right shrink-0 font-mono-tabular">
                    <span className="text-sm font-bold">{entry.score}</span>
                    <span className="ml-0.5 text-[10px] opacity-70">pts</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
