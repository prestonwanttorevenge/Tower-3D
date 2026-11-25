import React, { useEffect, useState } from 'react';
import { X, MapPin, CheckCircle2, Lock, Box, Layers } from 'lucide-react';
import { DaNangLandmark, Language } from '../types/game';
import { formatAltitude } from '../data/landmarks';
import { DaNangLandmarkModel } from './DaNangLandmarkModel';
import { DaNangLandmark3DViewer } from './DaNangLandmark3DViewer';

interface LandmarkDetailModalProps {
  landmark: DaNangLandmark | null;
  onClose: () => void;
  onOpenAtlas?: () => void;
  isUnlocked: boolean;
  language: Language;
  isIncognito: boolean;
}

export const LandmarkDetailModal: React.FC<LandmarkDetailModalProps> = ({
  landmark,
  onClose,
  onOpenAtlas,
  isUnlocked,
  language,
  isIncognito,
}) => {
  const [viewMode, setViewMode] = useState<'2D' | '3D'>('3D');

  useEffect(() => {
    if (landmark) {
      setViewMode('3D');
    }
  }, [landmark?.id]);

  if (!landmark) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#202124]/60 p-0 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="landmark-detail-title"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-3xl p-4 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] ${
          isIncognito ? 'devfest-card-dark' : 'devfest-card'
        }`}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-current opacity-25 sm:hidden" />

        <div className="flex items-start justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono-tabular text-xs font-bold min-w-0">
            <MapPin className="h-4 w-4 shrink-0" style={{ color: landmark.accentHex }} />
            <span style={{ color: landmark.accentHex }}>
              F{landmark.floor} · {formatAltitude(landmark.altitudeMeters, language, true)}
            </span>
            <span aria-hidden="true" className="opacity-35">
              ·
            </span>
            {isUnlocked ? (
              <span className="inline-flex items-center gap-1 font-sans text-[11px] font-bold text-[#34A853]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{language === 'vi' ? 'Đã mở' : 'Unlocked'}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 font-sans text-[11px] opacity-60">
                <Lock className="h-3.5 w-3.5" />
                <span>{language === 'vi' ? 'Chưa đạt' : 'Locked'}</span>
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className={`min-h-[38px] min-w-[38px] -mr-1 -mt-1 flex items-center justify-center rounded-full border-2 transition-colors cursor-pointer ${
              isIncognito
                ? 'border-[#9AA0A6] text-[#E8EAED] hover:bg-[#3C4043]'
                : 'border-[#202124] text-[#202124] hover:bg-[#F1F3F4]'
            }`}
            aria-label={language === 'vi' ? 'Đóng' : 'Close'}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2">
          <span
            className={`font-mono-tabular text-[11px] font-bold uppercase tracking-[0.08em] ${
              isIncognito ? 'text-[#9AA0A6]' : 'text-[#5F6368]'
            }`}
          >
            {language === 'vi' ? 'Chế độ xem' : 'View mode'}
          </span>
          <div
            role="tablist"
            aria-label={language === 'vi' ? 'Chọn chế độ xem 2D hoặc 3D' : 'Choose 2D or 3D view'}
            className={`inline-flex items-center gap-1 rounded-full p-1 ${
              isIncognito ? 'devfest-pill-dark' : 'devfest-pill'
            }`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === '3D'}
              onClick={() => setViewMode('3D')}
              className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-full px-3 text-xs font-bold transition-colors cursor-pointer ${
                viewMode === '3D'
                  ? 'bg-[#4285F4] text-white border border-[#202124]'
                  : isIncognito
                    ? 'text-[#BDC1C6] hover:text-white'
                    : 'text-[#5F6368] hover:text-[#202124]'
              }`}
            >
              <Box className="h-3.5 w-3.5" />
              <span>3D · 360°</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === '2D'}
              onClick={() => setViewMode('2D')}
              className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-full px-3 text-xs font-bold transition-colors cursor-pointer ${
                viewMode === '2D'
                  ? 'bg-[#4285F4] text-white border border-[#202124]'
                  : isIncognito
                    ? 'text-[#BDC1C6] hover:text-white'
                    : 'text-[#5F6368] hover:text-[#202124]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>2D Sticker</span>
            </button>
          </div>
        </div>

        <div className="mt-2.5">
          {viewMode === '3D' ? (
            <DaNangLandmark3DViewer
              landmarkId={landmark.id}
              accentHex={landmark.accentHex}
              language={language}
              isIncognito={isIncognito}
            />
          ) : (
            <div
              className={`flex items-center justify-center rounded-2xl border-2 py-4 px-4 h-48 sm:h-60 ${
                isIncognito ? 'border-[#3C4043] bg-[#0D1322]' : 'border-[#202124] bg-[#EAF4FF]'
              }`}
            >
              <DaNangLandmarkModel id={landmark.id} className="h-36 sm:h-44 w-48 sm:w-56" />
            </div>
          )}
        </div>

        <div className="mt-4">
          <h3 id="landmark-detail-title" className="font-display text-xl font-bold tracking-tight">
            {language === 'vi' ? landmark.nameVi : landmark.nameEn}
          </h3>
          <p
            className={`mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs ${
              isIncognito ? 'text-[#9AA0A6]' : 'text-[#5F6368]'
            }`}
          >
            <span>{language === 'vi' ? landmark.districtVi : landmark.districtEn}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular whitespace-nowrap">{landmark.coordinates}</span>
          </p>
          <p
            className={`mt-3 text-sm leading-relaxed ${
              isIncognito ? 'text-[#BDC1C6]' : 'text-[#3C4043]'
            }`}
          >
            {language === 'vi' ? landmark.factVi : landmark.factEn}
          </p>
        </div>

        <div className="mt-5 flex items-center gap-2.5">
          {onOpenAtlas && (
            <button
              type="button"
              onClick={onOpenAtlas}
              className={`min-h-[44px] flex-1 rounded-full px-4 py-2.5 text-sm font-bold cursor-pointer ${
                isIncognito ? 'devfest-pill-dark' : 'devfest-pill'
              }`}
            >
              {language === 'vi' ? '7 địa danh' : 'All 7 landmarks'}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="devfest-btn-blue min-h-[44px] flex-1 rounded-full px-4 py-2.5 text-sm font-bold cursor-pointer"
          >
            {language === 'vi' ? 'Quay lại tháp' : 'Back to tower'}
          </button>
        </div>
      </div>
    </div>
  );
};
