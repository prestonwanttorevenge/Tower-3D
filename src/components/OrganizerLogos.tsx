import React from 'react';
import gdgCloudDaNangLogo from '../assets/images/logo_gdg_cloud_danang.png';
import gdgocDutLogo from '../assets/images/logo_gdgoc_dut.png';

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
  const heightClass =
    size === 'md'
      ? 'h-[25px] min-[400px]:h-[28px] sm:h-[34px]'
      : 'h-[21px] sm:h-[25px]';

  // Transparent outer corners around the black-bordered white pills let drop-shadow follow the pill contour cleanly.
  const shadowClass = isIncognito
    ? '[filter:drop-shadow(0_0_1px_rgba(255,255,255,0.65))_drop-shadow(2px_2px_0_#0B0E17)]'
    : '[filter:drop-shadow(1.5px_1.5px_0_#202124)]';

  const imgClass = `${heightClass} w-auto max-w-[48%] object-contain select-none ${shadowClass}`;

  const content = (
    <>
      <img
        src={gdgCloudDaNangLogo}
        alt="Google Developer Group Cloud Da Nang"
        draggable={false}
        className={imgClass}
      />
      <img
        src={gdgocDutLogo}
        alt="Google Developer Group on Campus - DUT"
        draggable={false}
        className={imgClass}
      />
    </>
  );

  const layoutClass = `flex items-center flex-nowrap gap-1.5 sm:gap-2 max-w-full ${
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
