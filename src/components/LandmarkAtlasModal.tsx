import React from 'react';
import { X, MapPin, CheckCircle2, Lock, ChevronRight } from 'lucide-react';
import { DANANG_LANDMARKS, formatAltitude } from '../data/landmarks';
import { DaNangLandmark, Language } from '../types/game';
import { DaNangLandmarkModel } from './DaNangLandmarkModel';

interface LandmarkAtlasModalProps {
  isOpen: boolean;
  onClose: () => void;
  unlockedIds: string[];
  highestFloor: number;
  language: Language;
  isIncognito: boolean;
  onSelectLandmark: (landmark: DaNangLandmark) => void;
}

export const LandmarkAtlasModal: React.FC<LandmarkAtlasModalProps> = ({
  isOpen,
  onClose,
  unlockedIds,
  highestFloor,
  language,
  isIncognito,
  onSelectLandmark,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#202124]/60 p-0 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="atlas-modal-title"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full sm:max-w-xl max-h-[88vh] overflow-hidden rounded-t-3xl sm:rounded-3xl flex flex-col ${
          isIncognito ? 'devfest-card-dark' : 'devfest-card'
        }`}
      >
        <div
          className={`flex items-center justify-between border-b-2 px-5 py-4 sm:px-6 ${
            isIncognito ? 'border-[#3C4043]' : 'border-[#202124]'
          }`}
        >
          <div>
            <p className="font-mono-tabular text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#4285F4]">
              {language === 'vi' ? 'Độ cao so với mực nước biển' : 'Sea-level elevation'} ·{' '}
              {unlockedIds.length}/{DANANG_LANDMARKS.length}
            </p>
            <h2 id="atlas-modal-title" className="mt-0.5 font-display text-lg font-bold tracking-tight">
              {language === 'vi' ? '7 Biểu tượng Đà Nẵng' : '7 Da Nang Landmarks'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full border-2 transition-colors cursor-pointer ${
              isIncognito
                ? 'border-[#9AA0A6] text-[#E8EAED] hover:bg-[#3C4043]'
                : 'border-[#202124] text-[#202124] hover:bg-[#F1F3F4]'
            }`}
            aria-label={language === 'vi' ? 'Đóng bản đồ' : 'Close atlas'}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 sm:p-6 space-y-2.5">
          {DANANG_LANDMARKS.map((landmark) => {
            const isUnlocked = unlockedIds.includes(landmark.id);
            return (
              <button
                key={landmark.id}
                type="button"
                onClick={() => onSelectLandmark(landmark)}
                className={`w-full text-left rounded-2xl border-2 p-3 transition-colors flex items-center gap-3.5 min-h-[72px] cursor-pointer ${
                  isUnlocked
                    ? isIncognito
                      ? 'border-[#9AA0A6] bg-[#0D1322] hover:bg-[#172238]'
                      : 'border-[#202124] bg-[#EEF4FE] hover:bg-[#E1EDFE]'
                    : isIncognito
                      ? 'border-[#3C4043] bg-[#0D1322]/55 hover:bg-[#172238]'
                      : 'border-[#DADCE0] bg-[#F8F9FA] hover:bg-white'
                }`}
              >
                <div className="flex h-14 w-18 shrink-0 items-center justify-center">
                  <DaNangLandmarkModel
                    id={landmark.id}
                    className="h-14 w-18"
                    dimmed={!isUnlocked}
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-1.5 min-w-0">
                      <MapPin
                        className="mt-0.5 h-3.5 w-3.5 shrink-0"
                        style={{ color: isUnlocked ? landmark.accentHex : '#9AA0A6' }}
                      />
                      <h3 className="font-display text-sm font-bold leading-snug tracking-tight">
                        {language === 'vi' ? landmark.nameVi : landmark.nameEn}
                      </h3>
                    </div>

                    {isUnlocked ? (
                      <span className="inline-flex items-center gap-1 font-mono-tabular text-[11px] font-bold text-[#34A853] shrink-0">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">
                          {language === 'vi' ? 'Đã đạt' : 'Reached'}
                        </span>
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-1 font-mono-tabular text-[11px] font-semibold shrink-0 ${
                          isIncognito ? 'text-[#9AA0A6]' : 'text-[#5F6368]'
                        }`}
                      >
                        <Lock className="h-3 w-3" />
                        <span>F{landmark.floor}</span>
                      </span>
                    )}
                  </div>

                  <div
                    className={`mt-1 font-mono-tabular text-[11px] ${
                      isIncognito ? 'text-[#9AA0A6]' : 'text-[#5F6368]'
                    }`}
                  >
                    F{landmark.floor} · {formatAltitude(landmark.altitudeMeters, language, true)}
                  </div>
                </div>

                <ChevronRight
                  className={`h-4 w-4 shrink-0 ${
                    isIncognito ? 'text-[#9AA0A6]' : 'text-[#5F6368]'
                  }`}
                />
              </button>
            );
          })}
          <p
            className={`pt-2 text-center font-mono-tabular text-[11px] font-semibold ${
              isIncognito ? 'text-[#9AA0A6]' : 'text-[#5F6368]'
            }`}
          >
            {language === 'vi' ? `Kỷ lục cao nhất: ${highestFloor} điểm` : `Best score: ${highestFloor}`}
          </p>
        </div>
      </div>
    </div>
  );
};
