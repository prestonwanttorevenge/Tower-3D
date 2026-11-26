import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Award, AlertTriangle } from 'lucide-react';
import { DeviceRecord, PublicEventConfig } from '../services/boothRules';
import { Language } from '../types/game';
import { formatAltitude } from '../data/landmarks';

interface ClaimTicketCardProps {
  device: DeviceRecord;
  config: PublicEventConfig;
  language: Language;
  isIncognito: boolean;
}

export const ClaimTicketCard: React.FC<ClaimTicketCardProps> = ({
  device,
  config,
  language,
  isIncognito,
}) => {
  const [clock, setClock] = useState<string>(() => new Date().toLocaleTimeString('en-GB'));

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClock(new Date().toLocaleTimeString('en-GB'));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const totalAllowed = config.maxAttempts + device.bonusAttempts;
  const reachedMinScore = config.prizeMinScore > 0 && device.bestScore >= config.prizeMinScore;

  return (
    <div
      className={`w-full rounded-2xl border-2 p-3.5 text-left ${
        isIncognito
          ? 'border-[#9AA0A6] bg-[#0D1322] text-[#F8FAFC]'
          : 'border-[#202124] bg-[#EEF4FE] text-[#202124]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[10px] font-bold uppercase tracking-wider">
          <span className="h-2 w-2 rounded-full bg-[#34A853] animate-pulse" />
          <span>LIVE · {clock}</span>
        </span>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono-tabular text-[10px] font-bold ${
            device.claimed
              ? 'bg-[#34A853] text-white'
              : reachedMinScore
                ? 'bg-[#FBBC04] text-[#202124]'
                : isIncognito
                  ? 'bg-[#1B2232] text-[#8AB4F8]'
                  : 'bg-white text-[#1A73E8] border border-[#202124]'
          }`}
        >
          {device.claimed ? (
            <>
              <CheckCircle2 className="h-3 w-3" />
              <span>{language === 'vi' ? 'Đã nhận quà' : 'Claimed'}</span>
            </>
          ) : reachedMinScore ? (
            <>
              <Award className="h-3 w-3" />
              <span>{language === 'vi' ? 'Đủ mốc quà' : 'Prize ready'}</span>
            </>
          ) : (
            <>
              <Clock className="h-3 w-3" />
              <span>
                {device.attemptsUsed}/{totalAllowed} {language === 'vi' ? 'lượt' : 'runs'}
              </span>
            </>
          )}
        </span>
      </div>

      <div className="mt-2.5 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono-tabular text-[10px] uppercase opacity-65">
            {language === 'vi' ? 'Mã đổi quà' : 'Claim Code'} · {device.nickname}
          </p>
          <div className="mt-0.5 font-mono-tabular text-2xl font-bold tracking-wider text-[#1A73E8] dark:text-[#8AB4F8]">
            {device.claimCode}
          </div>
        </div>

        <div className="text-right shrink-0">
          <p className="font-mono-tabular text-[10px] uppercase opacity-65">
            {device.attemptsUsed >= totalAllowed && !device.claimed
              ? language === 'vi'
                ? 'Điểm quà (3 lượt đầu)'
                : 'Prize Best (3 runs)'
              : language === 'vi'
                ? 'Cao nhất'
                : 'Best'}
          </p>
          <p className="font-display text-2xl font-bold leading-none tabular-nums">
            {device.bestScore}
          </p>
          <p className="mt-0.5 font-mono-tabular text-[10px] opacity-75">
            {device.bestFloor}F · {formatAltitude(device.bestAltitudeMeters, language)}
          </p>
        </div>
      </div>

      {device.flagged && (
        <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-[#EA4335]/15 px-2 py-1 text-[11px] font-semibold text-[#EA4335]">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>
            {language === 'vi'
              ? 'Ván chơi có dấu hiệu bất thường — BTC sẽ kiểm tra lại.'
              : 'Flagged run telemetry — requires organizer review.'}
          </span>
        </div>
      )}
    </div>
  );
};
