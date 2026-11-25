import React from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { AudioScale, Language } from '../types/game';

interface MusicLabPanelProps {
  language: Language;
  isMuted: boolean;
  onToggleMute: () => void;
  scale: AudioScale;
  onChangeScale: (scale: AudioScale) => void;
  comboStreak: number;
  lastNoteName: string;
  isIncognito: boolean;
}

export const MusicLabPanel: React.FC<MusicLabPanelProps> = ({
  language,
  isMuted,
  onToggleMute,
  scale,
  onChangeScale,
  comboStreak,
  lastNoteName,
  isIncognito,
}) => {
  const scales: { id: AudioScale; label: string }[] = [
    { id: 'pentatonic', label: 'Pentatonic' },
    { id: 'major', label: 'Major' },
    { id: 'lydian', label: 'Lydian' },
  ];

  const nextPerfectPoints =
    comboStreak >= 4 ? 6 : comboStreak >= 2 ? 5 : comboStreak === 1 ? 4 : 3;

  return (
    <section
      className={`rounded-2xl p-4 transition-colors ${
        isIncognito ? 'devfest-card-dark' : 'devfest-card'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-mono-tabular text-[10px] font-semibold uppercase tracking-[0.12em] text-[#4285F4]">
            Chrome Music Lab · 100 BPM
          </p>
          <h2 className="mt-0.5 font-display text-sm font-bold tracking-tight">
            {language === 'vi' ? 'Âm giai & Nhịp điệu' : 'Scale & Rhythm'}
          </h2>
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold cursor-pointer border-2 ${
            isIncognito
              ? 'border-[#9AA0A6] bg-[#0D1322] text-[#F8FAFC]'
              : 'border-[#202124] bg-[#F8F9FA] text-[#202124]'
          }`}
          aria-label={isMuted ? 'Unmute sound effects' : 'Mute sound effects'}
        >
          {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          <span>{isMuted ? (language === 'vi' ? 'Tắt' : 'Muted') : language === 'vi' ? 'Bật' : 'On'}</span>
        </button>
      </div>

      <div
        className={`mt-3 grid grid-cols-3 gap-1 rounded-xl border-2 p-1 ${
          isIncognito ? 'border-[#9AA0A6] bg-[#0D1322]' : 'border-[#202124] bg-[#F1F3F4]'
        }`}
        role="group"
        aria-label={language === 'vi' ? 'Âm giai hiệu ứng Perfect' : 'Perfect chime scale'}
      >
        {scales.map((item) => {
          const active = scale === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeScale(item.id)}
              className={`min-h-[34px] rounded-lg px-2 text-xs font-bold transition-colors cursor-pointer ${
                active
                  ? 'bg-[#4285F4] text-white'
                  : isIncognito
                    ? 'text-[#9AA0A6] hover:text-white'
                    : 'text-[#5F6368] hover:text-[#202124]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <div
        className={`mt-3 flex items-center justify-between border-t pt-2.5 font-mono-tabular text-[11px] ${
          isIncognito
            ? 'border-[#3C4043] text-[#9AA0A6]'
            : 'border-[#E8EAED] text-[#5F6368]'
        }`}
      >
        <span>
          {language === 'vi' ? 'Nốt' : 'Note'}:{' '}
          <strong className={isIncognito ? 'text-white' : 'text-[#202124]'}>
            {lastNoteName || '—'}
          </strong>
        </span>
        <span>
          Perfect:{' '}
          <strong className="text-[#34A853]">
            +{isIncognito ? nextPerfectPoints * 2 : nextPerfectPoints}
          </strong>
        </span>
      </div>
    </section>
  );
};
