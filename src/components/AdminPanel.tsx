import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Unlock,
} from 'lucide-react';
import { AdminOverviewResponse, DeviceRecord, EventMode } from '../services/boothRules';
import { DEMO_ADMIN_PIN, boothApi, isLocalDemoMode } from '../services/boothApi';
import { OrganizerLogos } from './OrganizerLogos';

interface AdminPanelProps {
  onBackToGame: () => void;
}

type FilterTab = 'ALL' | 'UNCLAIMED' | 'CLAIMED' | 'SUSPECT';
const ADMIN_PIN_SESSION_KEY = 'stacklab_admin_pin_session_v1';

export const AdminPanel: React.FC<AdminPanelProps> = ({ onBackToGame }) => {
  const [pin, setPin] = useState<string>(() => {
    try {
      return sessionStorage.getItem(ADMIN_PIN_SESSION_KEY) || '';
    } catch {
      return '';
    }
  });
  const [pinInput, setPinInput] = useState<string>('');
  const [authed, setAuthed] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);

  // Editable config state
  const [modeDraft, setModeDraft] = useState<EventMode>('BOOTH');
  const [maxAttemptsDraft, setMaxAttemptsDraft] = useState<number>(3);
  const [prizeMinDraft, setPrizeMinDraft] = useState<number>(0);
  const [freePlayCodeDraft, setFreePlayCodeDraft] = useState<string>('');
  const [savingConfig, setSavingConfig] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>('');

  // Filters
  const [query, setQuery] = useState<string>('');
  const [filterTab, setFilterTab] = useState<FilterTab>('ALL');
  const [confirmReset, setConfirmReset] = useState<boolean>(false);

  const loadOverview = useCallback(async (activePin: string) => {
    setLoading(true);
    try {
      const data = await boothApi.adminGetOverview(activePin);
      setOverview(data);
      setModeDraft(data.config.mode);
      setMaxAttemptsDraft(data.config.maxAttempts);
      setPrizeMinDraft(data.config.prizeMinScore);
      setFreePlayCodeDraft(data.config.freePlayCode);
      setAuthed(true);
      setAuthError('');
    } catch (err) {
      setAuthed(false);
      setAuthError((err as Error).message || 'Không thể tải dữ liệu');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (pin) {
      void loadOverview(pin);
    }
  }, [pin, loadOverview]);

  useEffect(() => {
    if (!authed || !pin) return;
    const onStorage = () => void loadOverview(pin);
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [authed, loadOverview, pin]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const candidate = pinInput.trim();
    if (!candidate) return;
    setLoading(true);
    setAuthError('');
    try {
      await boothApi.adminLogin(candidate);
      try {
        sessionStorage.setItem(ADMIN_PIN_SESSION_KEY, candidate);
      } catch {
        // ignore
      }
      setPin(candidate);
      await loadOverview(candidate);
    } catch (err) {
      setAuthError((err as Error).message || 'Sai mã PIN');
      setLoading(false);
    }
  };

  const showTempStatus = (msg: string) => {
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg(''), 2500);
  };

  const handleToggleMode = async (nextMode: EventMode) => {
    if (!pin) return;
    setSavingConfig(true);
    try {
      const updated = await boothApi.adminUpdateConfig(pin, { mode: nextMode });
      setModeDraft(updated.mode);
      await loadOverview(pin);
      showTempStatus(
        nextMode === 'BOOTH'
          ? 'Đã chuyển sang BOOTH (Giới hạn lượt · Nhận quà)'
          : 'Đã mở khóa FREE PLAY (Chơi tự do · Không quà)'
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin) return;
    setSavingConfig(true);
    try {
      await boothApi.adminUpdateConfig(pin, {
        mode: modeDraft,
        maxAttempts: maxAttemptsDraft,
        prizeMinScore: prizeMinDraft,
        freePlayCode: freePlayCodeDraft,
      });
      await loadOverview(pin);
      showTempStatus('Đã lưu cấu hình máy chủ.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleMarkClaimed = async (dev: DeviceRecord, nextClaimed: boolean) => {
    if (!pin) return;
    await boothApi.adminMarkClaimed(pin, dev.deviceId, nextClaimed);
    await loadOverview(pin);
    showTempStatus(
      nextClaimed
        ? `Đã xác nhận phát quà cho ${dev.nickname} (${dev.claimCode})`
        : `Đã hoàn tác trạng thái phát quà của ${dev.claimCode}`
    );
  };

  const handleGrantAttempt = async (dev: DeviceRecord) => {
    if (!pin) return;
    await boothApi.adminGrantExtraAttempt(pin, dev.deviceId);
    await loadOverview(pin);
    showTempStatus(`Đã cấp thêm +1 lượt cho ${dev.nickname} (${dev.claimCode})`);
  };

  const handleResetAll = async () => {
    if (!pin) return;
    if (!confirmReset) {
      setConfirmReset(true);
      window.setTimeout(() => setConfirmReset(false), 4000);
      return;
    }
    await boothApi.adminResetAll(pin);
    setConfirmReset(false);
    await loadOverview(pin);
    showTempStatus('Đã xóa toàn bộ danh sách thiết bị.');
  };

  const handleExportCsv = () => {
    if (!overview) return;
    const headers = [
      'claimCode',
      'nickname',
      'bestScore',
      'bestFloor',
      'bestAltitudeMeters',
      'attemptsUsed',
      'bonusAttempts',
      'claimed',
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
        d.attemptsUsed,
        d.bonusAttempts,
        d.claimed,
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
    a.download = `devfest-tower3d-booth-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredDevices = useMemo(() => {
    if (!overview) return [];
    const q = query.trim().toLowerCase();
    return overview.devices.filter((d) => {
      if (filterTab === 'UNCLAIMED' && d.claimed) return false;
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
            BTC Console · DevFest 2026
          </span>
          <h1 className="mt-3 font-display text-2xl font-bold tracking-tight">
            Kiểm soát Booth Game
          </h1>
          <p className="mt-1 text-xs text-[#5F6368]">
            {isLocalDemoMode
              ? `Đang chạy Local Demo mode (PIN mặc định: ${DEMO_ADMIN_PIN})`
              : 'Nhập mã PIN quản trị máy chủ để kiểm tra mã đổi quà và bật/tắt giới hạn lượt.'}
          </p>

          <form onSubmit={handleLogin} className="mt-4 space-y-3">
            <input
              type="password"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Nhập PIN quản trị..."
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
                  Booth Control · DevFest 2026
                </h1>
                <p className="font-mono-tabular text-[10px] text-[#5F6368]">
                  {isLocalDemoMode ? 'LOCAL DEMO STORAGE' : 'CLOUD RUN + FIRESTORE API'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadOverview(pin)}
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
            </div>
          </div>
        </header>

        {statusMsg && (
          <div className="devfest-card rounded-2xl bg-[#34A853] px-4 py-2.5 text-xs font-bold text-white">
            {statusMsg}
          </div>
        )}

        {/* Mode Switch & Settings */}
        <section className="devfest-card rounded-3xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <p className="font-mono-tabular text-[10px] font-bold uppercase tracking-wider text-[#4285F4]">
                Chế độ sự kiện hiện tại
              </p>
              <h2 className="font-display text-base font-bold">
                {modeDraft === 'BOOTH'
                  ? '13h30 – 15h00: BOOTH (Giới hạn lượt · Nhận quà)'
                  : 'Sau 15h00: FREE PLAY (Mở khóa tự do · Không quà)'}
              </h2>
            </div>

            <div className="inline-flex rounded-full border-2 border-[#202124] bg-[#F1F3F4] p-1 self-start">
              <button
                type="button"
                disabled={savingConfig}
                onClick={() => void handleToggleMode('BOOTH')}
                className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-full px-3.5 text-xs font-bold cursor-pointer transition-colors ${
                  modeDraft === 'BOOTH' ? 'bg-[#4285F4] text-white' : 'text-[#5F6368]'
                }`}
              >
                <Lock className="h-3.5 w-3.5" />
                <span>BOOTH (3 lượt)</span>
              </button>
              <button
                type="button"
                disabled={savingConfig}
                onClick={() => void handleToggleMode('FREE_PLAY')}
                className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-full px-3.5 text-xs font-bold cursor-pointer transition-colors ${
                  modeDraft === 'FREE_PLAY' ? 'bg-[#34A853] text-white' : 'text-[#5F6368]'
                }`}
              >
                <Unlock className="h-3.5 w-3.5" />
                <span>FREE PLAY (Mở tự do)</span>
              </button>
            </div>
          </div>

          <form
            onSubmit={handleSaveSettings}
            className="grid grid-cols-1 sm:grid-cols-4 gap-3 border-t-2 border-[#E8EAED] pt-3.5 items-end"
          >
            <label className="block">
              <span className="font-mono-tabular text-[10px] font-bold uppercase text-[#5F6368]">
                Số lượt Booth / máy
              </span>
              <input
                type="number"
                min={1}
                max={20}
                value={maxAttemptsDraft}
                onChange={(e) => setMaxAttemptsDraft(Number(e.target.value) || 3)}
                className="mt-1 w-full min-h-[40px] rounded-xl border-2 border-[#202124] bg-[#F8F9FA] px-3 text-sm font-bold"
              />
            </label>

            <label className="block">
              <span className="font-mono-tabular text-[10px] font-bold uppercase text-[#5F6368]">
                Mốc điểm quà (0 = tùy chọn)
              </span>
              <input
                type="number"
                min={0}
                value={prizeMinDraft}
                onChange={(e) => setPrizeMinDraft(Math.max(0, Number(e.target.value) || 0))}
                className="mt-1 w-full min-h-[40px] rounded-xl border-2 border-[#202124] bg-[#F8F9FA] px-3 text-sm font-bold"
              />
            </label>

            <label className="block">
              <span className="font-mono-tabular text-[10px] font-bold uppercase text-[#5F6368]">
                Mã vào Free Play (trống = mở)
              </span>
              <input
                type="text"
                value={freePlayCodeDraft}
                onChange={(e) => setFreePlayCodeDraft(e.target.value)}
                placeholder="VD: DEVFEST26"
                className="mt-1 w-full min-h-[40px] rounded-xl border-2 border-[#202124] bg-[#F8F9FA] px-3 text-sm font-bold uppercase"
              />
            </label>

            <button
              type="submit"
              disabled={savingConfig}
              className="devfest-btn-blue min-h-[40px] rounded-xl px-4 text-xs font-bold cursor-pointer"
            >
              Lưu cấu hình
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
              <p className="font-mono-tabular text-[10px] text-[#34A853]">ĐÃ PHÁT QUÀ</p>
              <p className="font-display text-2xl font-bold text-[#34A853]">
                {overview.stats.claimedCount}
              </p>
            </div>
            <div className="devfest-card rounded-2xl p-3">
              <p className="font-mono-tabular text-[10px] text-[#FBBC04]">NGHI TRÙNG MÁY</p>
              <p className="font-display text-2xl font-bold text-[#D97706]">
                {overview.stats.duplicateFpCount}
              </p>
            </div>
            <div className="devfest-card rounded-2xl p-3">
              <p className="font-mono-tabular text-[10px] text-[#EA4335]">CỜ BẤT THƯỜNG</p>
              <p className="font-display text-2xl font-bold text-[#EA4335]">
                {overview.stats.flaggedCount}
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
                  { id: 'UNCLAIMED', label: 'Chưa phát' },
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
                const maxAllowed = (overview?.config.maxAttempts ?? 3) + dev.bonusAttempts;
                return (
                  <div
                    key={dev.deviceId}
                    className={`rounded-2xl border-2 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      dev.claimed
                        ? 'border-[#34A853] bg-[#34A853]/8'
                        : dev.flagged || dev.duplicateFp
                          ? 'border-[#FBBC04] bg-[#FBBC04]/10'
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
                        Best (Quà): <strong className="text-[#202124]">{dev.bestScore} pts</strong> ({dev.bestFloor}F · {dev.bestAltitudeMeters}m)
                        {(dev.leaderboardScore ?? 0) > dev.bestScore && (
                          <> · Rank: <strong className="text-[#1A73E8]">{dev.leaderboardScore} pts</strong></>
                        )} · Lượt: {dev.attemptsUsed}/{maxAllowed}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleGrantAttempt(dev)}
                        className="devfest-pill min-h-[36px] inline-flex items-center gap-1 rounded-full px-3 text-xs font-bold cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>+1 lượt</span>
                      </button>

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
