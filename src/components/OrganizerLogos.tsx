import React from 'react';
import devfestLockupLogo from '../assets/images/logo_devfest_lockup.png';

interface OrganizerLogosProps {
  size?: 'sm' | 'md';
  align?: 'center' | 'start';
  isIncognito?: boolean;
  onClick?: () => void;
  className?: string;
}

export const OrganizerLogos: React.FC<OrganizerLogosProps> = ({
  size = 'md',
  align = 'center',
  isIncognito = false,
  onClick,
  className = '',
}) => {
  const sizeClass =
    size === 'md'
      ? 'h-auto w-auto max-w-full max-h-[38px] sm:max-h-[50px] object-contain select-none'
      : 'h-auto w-auto max-w-full max-h-[32px] sm:max-h-[36px] object-contain select-none';

  const img = (
    <img
      src={devfestLockupLogo}
      alt="GDG Cloud Da Nang · DevFest Agentic Era 2026 · GDGoC DUT"
      draggable={false}
      className={
        isIncognito
          ? sizeClass
          : `${sizeClass} [filter:drop-shadow(0_1px_0_rgba(255,255,255,0.85))]`
      }
    />
  );

  // Light backing pill keeps the center black "Devfest" lettering legible on dark Incognito surfaces.
  const content = isIncognito ? (
    <span className="inline-flex max-w-full rounded-full bg-white/95 px-2.5 py-1 border border-[#E8EAED] shadow-[2px_2px_0_#0B0E17]">
      {img}
    </span>
  ) : (
    img
  );

  const layoutClass = `flex items-center max-w-full ${
    align === 'center' ? 'justify-center' : 'justify-start'
  } ${className}`;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label="GDG Cloud Da Nang × GDGoC DUT — Xem linh vật 3D"
        className={`pointer-events-auto cursor-pointer transition-transform hover:-translate-y-0.5 active:translate-y-0 ${layoutClass}`}
      >
        {content}
      </button>
    );
  }

  return <div className={layoutClass}>{content}</div>;
};
