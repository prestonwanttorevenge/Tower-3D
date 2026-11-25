import React from 'react';
import { X } from 'lucide-react';
import { Language } from '../types/game';
import { DragonMascot3DViewer } from './DragonMascot3DViewer';

interface MascotDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  isIncognito: boolean;
}

export const MascotDetailModal: React.FC<MascotDetailModalProps> = ({
  isOpen,
  onClose,
  language,
  isIncognito,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#202124]/60 p-0 sm:p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mascot-detail-title"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 ${
          isIncognito ? 'devfest-card-dark' : 'devfest-card'
        }`}
      >
        <div className="mx-auto mb-3.5 h-1 w-10 rounded-full bg-current opacity-25 sm:hidden" />

        <div className="flex items-start justify-between gap-3">
          <span className="devfest-btn-yellow inline-flex rounded-full px-3 py-1 font-mono-tabular text-[10px] font-bold uppercase tracking-[0.08em]">
            DEVFEST GDG CLOUD DA NANG × GDGoC DUT 2026
          </span>

          <button
            type="button"
            onClick={onClose}
            className={`min-h-[38px] min-w-[38px] shrink-0 flex items-center justify-center rounded-full border-2 transition-colors cursor-pointer ${
              isIncognito
                ? 'border-[#9AA0A6] text-[#E8EAED] hover:bg-[#3C4043]'
                : 'border-[#202124] text-[#202124] hover:bg-[#F1F3F4]'
            }`}
            aria-label={language === 'vi' ? 'Đóng' : 'Close'}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3">
          <DragonMascot3DViewer language={language} isIncognito={isIncognito} />
        </div>

        <div className="mt-4">
          <h3 id="mascot-detail-title" className="font-display text-xl font-bold tracking-tight">
            {language === 'vi' ? 'Rồng Vàng 3D · GDGoC DUT' : '3D Golden Dragon · GDGoC DUT'}
          </h3>
          <p
            className={`mt-1 text-xs font-semibold ${
              isIncognito ? 'text-[#9AA0A6]' : 'text-[#5F6368]'
            }`}
          >
            GDG Cloud Da Nang × Google Developer Group on Campus · DUT
          </p>
          <p
            className={`mt-3 text-sm leading-relaxed ${
              isIncognito ? 'text-[#BDC1C6]' : 'text-[#3C4043]'
            }`}
          >
            {language === 'vi'
              ? 'Kéo để xoay 360° linh vật rồng chibi đội mũ rồng vàng, khoác áo thun GDGoC DUT đồng hành cùng bạn leo tháp DevFest 2026.'
              : 'Drag to orbit 360° around the golden chibi dragon mascot in a GDGoC DUT tee climbing the DevFest 2026 tower.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="devfest-btn-blue mt-5 w-full min-h-[44px] rounded-full px-4 py-2.5 text-sm font-bold cursor-pointer"
        >
          {language === 'vi' ? 'Tiếp tục xếp tháp' : 'Back to stacking'}
        </button>
      </div>
    </div>
  );
};
