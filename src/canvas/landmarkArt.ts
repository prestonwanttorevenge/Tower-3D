import { DaNangLandmark, Language } from '../types/game';
import { formatAltitude } from '../data/landmarks';
import { getCleanLandmarkCanvas } from '../components/DaNangLandmarkModel';

export interface StickerHitBox {
  landmark: DaNangLandmark;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Draws the die-cut illustrated Da Nang sticker and elevation label directly on
 * the blueprint skyline, adapting cleanly to mobile phone widths and returning
 * the sticker bounding box for tap-to-inspect popups.
 */
export function drawDaNangLandmarkOnCanvas(
  ctx: CanvasRenderingContext2D,
  landmark: DaNangLandmark,
  screenY: number,
  canvasWidth: number,
  isReached: boolean,
  isIncognito: boolean,
  lang: Language,
  timeMs: number,
  isPlaying = true,
  unlockPulse = 0
): StickerHitBox | null {
  ctx.save();

  const isCompact = canvasWidth < 520;
  let overlayFade = isPlaying ? 1 : 0.72;
  if (isPlaying) {
    const canvasHeight = ctx.canvas.clientHeight || 800;
    const topSafeY = isCompact ? 245 : 215;
    const bottomSafeY = canvasHeight - (isCompact ? 110 : 104);
    if (screenY < topSafeY) {
      overlayFade *= Math.max(0, (screenY - (topSafeY - 35)) / 35);
    } else if (screenY > bottomSafeY) {
      overlayFade *= Math.max(0, (bottomSafeY + 30 - screenY) / 30);
    }
    if (overlayFade <= 0.02) {
      ctx.restore();
      return null;
    }
  }
  const lineAlpha =
    (isReached ? (isIncognito ? 0.34 : 0.38) : isIncognito ? 0.16 : 0.22) * overlayFade;
  ctx.strokeStyle = isReached ? landmark.accentHex : isIncognito ? '#9AA0A6' : '#64748B';
  ctx.globalAlpha = lineAlpha;
  ctx.lineWidth = 1.2;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(14, screenY);
  ctx.lineTo(canvasWidth - 14, screenY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Left elevation tag & pin dot
  ctx.globalAlpha = (isReached ? 0.98 : 0.78) * overlayFade;
  const pinX = isCompact ? 14 : 24;
  ctx.fillStyle = isReached ? landmark.accentHex : isIncognito ? '#9AA0A6' : '#475569';
  ctx.beginPath();
  ctx.arc(pinX, screenY, isReached ? 4.5 : 3.2, 0, Math.PI * 2);
  ctx.fill();

  if (isReached) {
    ctx.strokeStyle = hexToRgba(landmark.accentHex, 0.32);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(pinX, screenY, 8, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (unlockPulse > 0 && unlockPulse < 1) {
    ctx.save();
    ctx.strokeStyle = hexToRgba(landmark.accentHex, (1 - unlockPulse) * 0.75);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pinX, screenY, 8 + unlockPulse * 14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  const name = lang === 'vi' ? landmark.nameVi : landmark.nameEn;
  const maxLabelWidth = Math.max(120, canvasWidth - (pinX + 10) - (isCompact ? 92 : 148));
  ctx.font = `${isReached ? '700' : '600'} ${isCompact ? '10.5px' : '12px'} "Space Grotesk", "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3;
  ctx.strokeStyle = isIncognito ? 'rgba(13, 19, 34, 0.92)' : 'rgba(255, 255, 255, 0.96)';
  ctx.strokeText(name, pinX + 10, screenY - 3, maxLabelWidth);
  ctx.fillStyle = isReached
    ? isIncognito
      ? '#F8FAFC'
      : '#202124'
    : isIncognito
      ? '#CBD5E1'
      : '#334155';
  ctx.fillText(name, pinX + 10, screenY - 3, maxLabelWidth);

  const elevationLabel = `F${landmark.floor} · ${formatAltitude(landmark.altitudeMeters, lang)} ASL`;
  ctx.font = `600 ${isCompact ? '9.5px' : '10.5px'} "JetBrains Mono", monospace`;
  ctx.strokeText(elevationLabel, pinX + 10, screenY + 3);
  ctx.fillStyle = isReached ? landmark.accentHex : isIncognito ? '#94A3B8' : '#475569';
  ctx.textBaseline = 'top';
  ctx.fillText(elevationLabel, pinX + 10, screenY + 3);

  // Right die-cut illustrated sticker
  const cutout = getCleanLandmarkCanvas(landmark.id);
  let hitBox: StickerHitBox | null = null;

  if (cutout && cutout.width > 0 && cutout.height > 0) {
    const popScale = unlockPulse > 0 && unlockPulse < 1 ? 1 + Math.sin(unlockPulse * Math.PI) * 0.16 : 1;
    const maxBox = (isCompact ? (isReached ? 74 : 52) : isReached ? 120 : 86) * popScale;
    const scale = Math.min(maxBox / cutout.width, maxBox / cutout.height);
    const drawW = cutout.width * scale;
    const drawH = cutout.height * scale;

    const floatOffset = isReached ? Math.sin(timeMs * 0.0024 + landmark.floor) * 2.0 : 0;
    const drawX = canvasWidth - drawW - (isCompact ? 10 : 20);
    const drawY = screenY - drawH + (isCompact ? 8 : 10) + floatOffset;

    ctx.globalAlpha = (isReached ? 1 : isIncognito ? 0.65 : 0.76) * overlayFade;
    if (isReached && isPlaying) {
      ctx.shadowColor =
        unlockPulse > 0 && unlockPulse < 1
          ? hexToRgba(landmark.accentHex, 0.55)
          : isIncognito
            ? 'rgba(0, 0, 0, 0.55)'
            : 'rgba(15, 23, 42, 0.2)';
      ctx.shadowBlur = unlockPulse > 0 && unlockPulse < 1 ? 18 : 12;
      ctx.shadowOffsetY = 5;
    }
    ctx.drawImage(cutout, drawX, drawY, drawW, drawH);

    hitBox = {
      landmark,
      x: drawX,
      y: drawY,
      width: drawW,
      height: drawH,
    };
  }

  ctx.restore();
  return hitBox;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.substring(0, 2), 16);
  const g = parseInt(clean.substring(2, 4), 16);
  const b = parseInt(clean.substring(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
