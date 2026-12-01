import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Download,
  Lock,
  LogOut,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  AdminOverviewResponse,
  DeviceRecord,
  GameStatus,
  isDevicePrizeEligible,
} from '../services/boothRules';
import { BoothApiError, boothApi, isLocalDemoMode } from '../services/boothApi';
import { OrganizerLogos } from './OrganizerLogos';

interface AdminPanelProps {
  onBackToGame: () => void;
}

type FilterTab = 'ALL' | 'ELIGIBLE' | 'CLAIMED' | 'SUSPECT';
const ADMIN_TOKEN_SESSION_KEY = 'stacklab_admin_token_v1';
const ADMIN_POLL_MS = 5000;

export const AdminPanel: React.FC<AdminPanelProps> = ({ onBackToGame }) => {
  const [token, setToken] = useState<string>(() => {
    try {
      return sessionStorage.getItem(ADMIN_TOKEN_SESSION_KEY) || '';
    } catch {
      return '';
    }
  });
  const [pinInput, setPinInput] = useState<string>('');
  const [authed, setAuthed] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);

  const [statusDraft, setStatusDraft] = useState<GameStatus>('OPEN');
  const [prizeMinDraft, setPrizeMinDraft] = useState<number>(30);
  const [savingConfig, setSavingConfig] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>('');

  const [query, setQuery] = useState<string>('');
  const [filterTab, setFilterTab] = useState<FilterTab>('ALL');
  const [confirmReset, setConfirmReset] = useState<boolean>(false);
  const pollInFlightRef = useRef<boolean>(false);
  const dirtyPrizeMinRef = useRef<boolean>(false);

  const clearAdminSession = useCallback((message = '') => {
    try {
      sessionStorage.removeItem(ADMIN_TOKEN_SESSION_KEY);
    } catch {
      // ignore
    }
    setToken('');
    setAuthed(false);
    setOverview(null);
    setAuthError(message);
  }, []);

  const handleAuthFailure = useCallback(
    (err: unknown): boolean => {
      if (err instanceof BoothApiError && err.status === 401) {
        clearAdminSession('Phiên quản trị đã hết hạn, vui lòng đăng nhập lại.');
        return true;
      }
      return false;
    },
    [clearAdminSession]
  );

  const loadOverview = useCallback(
    async (activeToken: string, silent = false) => {
      if (silent && pollInFlightRef.current) return;
      pollInFlightRef.current = true;
      if (!silent) setLoading(true);
      try {
        const data = await boothApi.adminGetOverview(activeToken);
        setOverview(data);
        setStatusDraft(data.config.status);
        if (!dirtyPrizeMinRef.current) {
          setPrizeMinDraft(data.config.prizeMinScore);
        }
        setAuthed(true);
        setAuthError('');
      } catch (err) {
        if (!handleAuthFailure(err) && !silent) {
          setAuthed(false);
          setAuthError((err as Error).message || 'Không thể tải dữ liệu');
        }
      } finally {
        pollInFlightRef.current = false;
        if (!silent) setLoading(false);
      }
    },
    [handleAuthFailure]
  );

  useEffect(() => {
    if (token) {
      void loadOverview(token, false);
    }
  }, [token, loadOverview]);

  useEffect(() => {
    if (!authed || !token) return;
    const onStorage = () => void loadOverview(token, true);
    const intervalId = window.setInterval(() => {
      if (!document.hidden) {
        void loadOverview(token, true);
      }
    }, ADMIN_POLL_MS);
    window.addEventListener('storage', onStorage);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('storage', onStorage);
    };
  }, [authed, loadOverview, token]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const candidate = pinInput.trim();
    if (!candidate) return;
    setLoading(true);
    setAuthError('');
    try {
      const res = await boothApi.adminLogin(candidate);
      try {
        sessionStorage.setItem(ADMIN_TOKEN_SESSION_KEY, res.token);
      } catch {
        // ignore
      }
      setPinInput('');
      setToken(res.token);
      await loadOverview(res.token, false);
    } catch (err) {
      setAuthError((err as Error).message || 'Sai mã PIN quản trị.');
      setLoading(false);
    }
  };

  const handleLogout = () => {
    clearAdminSession('');
  };

  const showTempStatus = (msg: string) => {
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg(''), 2800);
  };

  const handleToggleStatus = async (nextStatus: GameStatus) => {
    if (!token) return;
    setSavingConfig(true);
    try {
      const updated = await boothApi.adminUpdateConfig(token, { status: nextStatus });
      setStatusDraft(updated.status);
      await loadOverview(token, false);
      showTempStatus(
        nextStatus === 'OPEN'
          ? 'Đã MỞ GAME — mọi người chơi có thể vào chơi & đua Top 10.'
          : 'Đã KHÓA GAME — tất cả ván đang chơi đã dừng và tự động lưu điểm.'
      );
    } catch (err) {
      if (!handleAuthFailure(err)) {
        showTempStatus((err as Error).message || 'Không thể cập nhật trạng thái.');
      }
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSavePrizeMin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSavingConfig(true);
    try {
      const cleanScore = Math.max(0, Math.floor(Number(prizeMinDraft) || 0));
      await boothApi.adminUpdateConfig(token, { prizeMinScore: cleanScore });
      dirtyPrizeMinRef.current = false;
      await loadOverview(token, false);
      showTempStatus(
        cleanScore > 0
          ? `Đã cập nhật mốc nhận quà: ${cleanScore} điểm.`
          : 'Đã tắt mốc điểm nhận quà (0 điểm).'
      );
    } catch (err) {
      if (!handleAuthFailure(err)) {
        showTempStatus((err as Error).message || 'Không thể lưu mốc điểm.');
      }
    } finally {
      setSavingConfig(false);
    }
  };

  const handleMarkClaimed = async (dev: DeviceRecord, nextClaimed: boolean) => {
    if (!token) return;
    try {
      await boothApi.adminMarkClaimed(token, dev.deviceId, nextClaimed);
      await loadOverview(token, false);
      showTempStatus(
        nextClaimed
          ? `Đã xác nhận phát quà cho ${dev.nickname} (${dev.claimCode})`
          : `Đã hoàn tác trạng thái phát quà của ${dev.claimCode}`
      );
    } catch (err) {
      if (!handleAuthFailure(err)) {
        showTempStatus((err as Error).message || 'Không thể cập nhật phát quà.');
      }
    }
  };

  const handleResetAll = async () => {
    if (!token) return;
    if (!confirmReset) {
      setConfirmReset(true);
      window.setTimeout(() => setConfirmReset(false), 4000);
      return;
    }
    try {
      await boothApi.adminResetAll(token);
      setConfirmReset(false);
      await loadOverview(token, false);
      showTempStatus('Đã xóa toàn bộ danh sách thiết bị.');
    } catch (err) {
      if (!handleAuthFailure(err)) {
        showTempStatus((err as Error).message || 'Không thể reset dữ liệu.');
      }
    }
  };

  const handleExportCsv = () => {
    if (!overview) return;
    const headers = [
      'claimCode',
      'nickname',
      'bestScore',
      'bestFloor',
      'bestAltitudeMeters',
      'runsPlayed',
      'eligibleForPrize',
      'claimed',
      'claimedAt',
      'duplicateFp',
      'flagged',
      'flagReason',
      'deviceId',
    ];
    const rows = overview.devices.map((d) =>
      [
        d.claimCode,
        `"${d.nickname.replace(/"/g, '""')}"`,
        d.bestScore,
        d.bestFloor,
        d.bestAltitudeMeters,
        d.runsPlayed,
        isDevicePrizeEligible(d, overview.config),
        d.claimed,
        d.claimedAt ? new Date(d.claimedAt).toISOString() : '',
        d.duplicateFp,
        d.flagged,
        d.flagReason || '',
        d.deviceId,
      ].join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `devfest-tower3d-admin-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredDevices = useMemo(() => {
    if (!overview) return [];
    const q = query.trim().toLowerCase();
    return overview.devices.filter((d) => {
      const eligible = isDevicePrizeEligible(d, overview.config);
      if (filterTab === 'ELIGIBLE' && (!eligible || d.claimed)) return false;
      if (filterTab === 'CLAIMED' && !d.claimed) return false;
      if (filterTab === 'SUSPECT' && !d.duplicateFp && !d.flagged) return false;
      if (!q) return true;
      return (
        d.claimCode.toLowerCase().includes(q) ||
        d.nickname.toLowerCase().includes(q) ||
        d.deviceId.toLowerCase().includes(q)
      );
    });
  }, [filterTab, overview, query]);

  if (!authed) {
    return (
      <div className="min-h-[100dvh] bg-[#CFE6FF] px-4 py-10 flex items-center justify-center text-[#202124]">
        <div className="devfest-card w-full max-w-sm rounded-3xl p-6">
          <OrganizerLogos size="sm" align="start" className="mb-3" />
          <span className="devfest-btn-yellow inline-flex rounded-full px-3 py-1 font-mono-tabular text-[10px] font-bold uppercase tracking-wider">
            Admin Console · DevFest 2026
          </span>
          <h1 className="mt-3 font-display text-2xl font-bold tracking-tight">
            Quản Trị Sự Kiện
          </h1>
          <p className="mt-1 text-xs text-[#5F6368]">
            Đăng nhập bằng mã PIN quản trị để điều khiển Mở/Khóa game, đặt mốc quà và duyệt trao quà.
          </p>

          <form onSubmit={handleLogin} className="mt-4 space-y-3">
            <input
              type="password"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Nhập mã PIN quản trị..."
              className="w-full min-h-[44px] rounded-xl border-2 border-[#202124] bg-[#F8F9FA] px-3.5 text-sm font-semibold focus:outline-none focus:bg-white"
              autoFocus
            />
            {authError && (
              <p className="text-xs font-semibold text-[#EA4335]">{authError}</p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onBackToGame}
                className="devfest-pill min-h-[44px] rounded-full px-4 text-sm font-bold cursor-pointer"
              >
                Quay lại
              </button>
              <button
                type="submit"
                disabled={loading}
                className="devfest-btn-blue min-h-[44px] flex-1 rounded-full px-4 text-sm font-bold cursor-pointer"
              >
                {loading ? 'Đang kiểm tra...' : 'Mở bảng quản trị'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#EAF4FF] text-[#202124] px-3 py-4 sm:px-6 sm:py-6">
      <div className="mx-auto max-w-5xl space-y-4">
        {/* Top Bar */}
        <header className="flex flex-col gap-3">
          <OrganizerLogos size="md" align="start" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onBackToGame}
                className="devfest-pill min-h-[40px] inline-flex items-center gap-1.5 rounded-full px-3.5 text-xs font-bold cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Về Game</span>
              </button>
              <div>
                <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight">
                  Admin Control · DevFest 2026
                </h1>
                <p className="font-mono-tabular text-[10px] text-[#5F6368]">
                  {isLocalDemoMode ? 'LOCAL DEMO STORAGE' : 'LIVE BACKEND API'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void loadOverview(token, false)}
                className="devfest-pill min-h-[38px] inline-flex items-center gap-1.5 rounded-full px-3 text-xs font-bold cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Làm mới</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="devfest-pill min-h-[38px] inline-flex items-center gap-1.5 rounded-full px-3 text-xs font-bold cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={handleResetAll}
                className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-full border-2 border-[#202124] px-3 text-xs font-bold cursor-pointer ${
                  confirmReset ? 'bg-[#EA4335] text-white' : 'bg-white text-[#EA4335]'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{confirmReset ? 'Bấm lần nữa để xóa' : 'Reset'}</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="devfest-pill min-h-[38px] inline-flex items-center gap-1.5 rounded-full px-3 text-xs font-bold cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Đăng xuất</span>
              </button>
            </div>
          </div>
        </header>

        {statusMsg && (
          <div className="devfest-card rounded-2xl bg-[#34A853] px-4 py-2.5 text-xs font-bold text-white">
            {statusMsg}
          </div>
        )}

        {/* Game Lock / Open Switch & Prize Threshold */}
        <section className="devfest-card rounded-3xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <p className="font-mono-tabular text-[10px] font-bold uppercase tracking-wider text-[#4285F4]">
                Trạng thái Game toàn hệ thống
              </p>
              <h2 className="font-display text-base sm:text-lg font-bold">
                {statusDraft === 'OPEN'
                  ? 'Đang MỞ GAME — Người chơi tự do thi đấu & đua Top 10'
                  : 'Đang KHÓA GAME — Tạm dừng toàn bộ để nghe diễn giả'}
              </h2>
              <p className="mt-0.5 text-xs text-[#5F6368]">
                Khi bấm Khóa game, mọi ván đang chơi dở sẽ dừng ngay lập tức và tự động lưu điểm hiện tại.
              </p>
            </div>

            <div className="inline-flex rounded-full border-2 border-[#202124] bg-[#F1F3F4] p-1 self-start shrink-0">
              <button
                type="button"
                disabled={savingConfig}
                onClick={() => void handleToggleStatus('OPEN')}
                className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-full px-4 text-xs font-bold cursor-pointer transition-colors ${
                  statusDraft === 'OPEN' ? 'bg-[#34A853] text-white' : 'text-[#5F6368]'
                }`}
              >
                <Unlock className="h-3.5 w-3.5" />
                <span>Mở game</span>
              </button>
              <button
                type="button"
                disabled={savingConfig}
                onClick={() => void handleToggleStatus('LOCKED')}
                className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-full px-4 text-xs font-bold cursor-pointer transition-colors ${
                  statusDraft === 'LOCKED' ? 'bg-[#EA4335] text-white' : 'text-[#5F6368]'
                }`}
              >
                <Lock className="h-3.5 w-3.5" />
                <span>Khóa game</span>
              </button>
            </div>
          </div>

          <form
            onSubmit={handleSavePrizeMin}
            className="flex flex-col sm:flex-row sm:items-end gap-3 border-t-2 border-[#E8EAED] pt-3.5"
          >
            <label className="block flex-1 max-w-xs">
              <span className="font-mono-tabular text-[10px] font-bold uppercase text-[#5F6368]">
                Mốc điểm nhận quà (0 = tắt nhận quà)
              </span>
              <input
                type="number"
                min={0}
                value={prizeMinDraft}
                onChange={(e) => {
                  dirtyPrizeMinRef.current = true;
                  setPrizeMinDraft(Math.max(0, Number(e.target.value) || 0));
                }}
                className="mt-1 w-full min-h-[40px] rounded-xl border-2 border-[#202124] bg-[#F8F9FA] px-3 text-sm font-bold"
              />
            </label>

            <button
              type="submit"
              disabled={savingConfig}
              className="devfest-btn-blue min-h-[40px] rounded-xl px-5 text-xs font-bold cursor-pointer"
            >
              Lưu mốc điểm
            </button>
          </form>
        </section>

        {/* Stats Row */}
        {overview && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="devfest-card rounded-2xl p-3">
              <p className="font-mono-tabular text-[10px] text-[#5F6368]">THIẾT BỊ</p>
              <p className="font-display text-2xl font-bold">{overview.stats.totalDevices}</p>
            </div>
            <div className="devfest-card rounded-2xl p-3">
              <p className="font-mono-tabular text-[10px] text-[#D97706]">CHỜ DUYỆT QUÀ</p>
              <p className="font-display text-2xl font-bold text-[#D97706]">
                {overview.stats.eligibleUnclaimedCount}
              </p>
            </div>
            <div className="devfest-card rounded-2xl p-3">
              <p className="font-mono-tabular text-[10px] text-[#34A853]">ĐÃ PHÁT QUÀ</p>
              <p className="font-display text-2xl font-bold text-[#34A853]">
                {overview.stats.claimedCount}
              </p>
            </div>
            <div className="devfest-card rounded-2xl p-3">
              <p className="font-mono-tabular text-[10px] text-[#EA4335]">NGHI VẤN</p>
              <p className="font-display text-2xl font-bold text-[#EA4335]">
                {overview.stats.duplicateFpCount + overview.stats.flaggedCount}
              </p>
            </div>
          </div>
        )}

        {/* Claim Code Search & Devices List */}
        <section className="devfest-card rounded-3xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5 sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#5F6368]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm mã DF-XXXX hoặc tên người chơi..."
                className="w-full min-h-[42px] rounded-xl border-2 border-[#202124] bg-[#F8F9FA] pl-9 pr-3 text-sm font-semibold"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'ALL', label: 'Tất cả' },
                  { id: 'ELIGIBLE', label: 'Chờ duyệt quà' },
                  { id: 'CLAIMED', label: 'Đã phát' },
                  { id: 'SUSPECT', label: 'Nghi vấn' },
                ] as { id: FilterTab; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`min-h-[36px] rounded-full px-3 text-xs font-bold cursor-pointer border-2 border-[#202124] ${
                    filterTab === tab.id ? 'bg-[#202124] text-white' : 'bg-white text-[#202124]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredDevices.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#5F6368]">
              Chưa có thiết bị nào khớp bộ lọc.
            </p>
          ) : (
            <div className="space-y-2">
              {filteredDevices.map((dev) => {
                const eligible = overview ? isDevicePrizeEligible(dev, overview.config) : false;
                return (
                  <div
                    key={dev.deviceId}
                    className={`rounded-2xl border-2 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      dev.claimed
                        ? 'border-[#34A853] bg-[#34A853]/8'
                        : dev.flagged || dev.duplicateFp
                          ? 'border-[#EA4335] bg-[#EA4335]/8'
                          : eligible
                            ? 'border-[#FBBC04] bg-[#FBBC04]/12'
                            : 'border-[#202124] bg-[#F8F9FA]'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-[#202124] px-2 py-0.5 font-mono-tabular text-xs font-bold text-white">
                          {dev.claimCode}
                        </span>
                        <span className="font-display text-sm font-bold truncate">
                          {dev.nickname}
                        </span>
                        {eligible && !dev.claimed && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#FBBC04] px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-[#202124]">
                            <Award className="h-3 w-3" />
                            Đủ mốc quà
                          </span>
                        )}
                        {dev.claimed && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#34A853] px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-white">
                            <CheckCircle2 className="h-3 w-3" />
                            Đã phát quà
                          </span>
                        )}
                        {dev.duplicateFp && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#FBBC04] px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-[#202124]">
                            <ShieldAlert className="h-3 w-3" />
                            Trùng thiết bị
                          </span>
                        )}
                        {dev.flagged && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#EA4335] px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-white">
                            Bất thường ({dev.flagReason})
                          </span>
                        )}
                      </div>
                      <p className="font-mono-tabular text-xs text-[#5F6368]">
                        Cao nhất: <strong className="text-[#202124]">{dev.bestScore} pts</strong> ({dev.bestFloor}F · {dev.bestAltitudeMeters}m) · Số ván: {dev.runsPlayed}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleMarkClaimed(dev, !dev.claimed)}
                        className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-full border-2 border-[#202124] px-3.5 text-xs font-bold cursor-pointer ${
                          dev.claimed
                            ? 'bg-white text-[#202124]'
                            : 'bg-[#34A853] text-white'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{dev.claimed ? 'Hoàn tác' : 'Xác nhận phát quà'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
