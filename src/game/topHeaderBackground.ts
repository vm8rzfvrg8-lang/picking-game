import { GRID_W, LEFT_DECOR_COLS, TOP_DECOR_ROWS, TILE } from './constants';
import { PALETTE, paletteAlpha } from './palette';

/** Optional PNG at `public/top-header-bg.png` replaces the procedural band. */
export const TOP_HEADER_BG_URL = '/top-header-bg.png';

let bgImage: HTMLImageElement | null = null;
let loadStarted = false;

export function loadTopHeaderBackground(): void {
  if (loadStarted || typeof Image === 'undefined') return;
  loadStarted = true;
  const img = new Image();
  img.decoding = 'async';
  img.src = TOP_HEADER_BG_URL;
  img.onload = () => {
    bgImage = img;
  };
}

export function isTopHeaderBackgroundReady(): boolean {
  return bgImage != null && bgImage.complete && bgImage.naturalWidth > 0;
}

/**
 * Draw the full-width top header strip.
 * Prefer PNG when present; otherwise a warehouse-style procedural band
 * (no placeholder labels). Unused while `TOP_DECOR_ROWS === 0`.
 */
export function drawTopHeaderBackground(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  width: number,
  height: number,
) {
  if (width <= 0 || height <= 0) return;

  if (isTopHeaderBackgroundReady() && bgImage) {
    ctx.drawImage(bgImage, ox, oy, width, height);
    return;
  }

  // Concrete beam
  ctx.fillStyle = '#4a5058';
  ctx.fillRect(ox, oy, width, height);

  // Upper metal rail
  ctx.fillStyle = '#6a7080';
  ctx.fillRect(ox, oy, width, Math.max(2, Math.floor(height * 0.28)));

  // Caution stripe along the bottom edge
  const stripeH = Math.max(2, Math.min(4, Math.floor(height * 0.22)));
  const stripeY = oy + height - stripeH;
  const stripeW = TILE;
  for (let x = 0; x < width; x += stripeW) {
    const dark = Math.floor(x / stripeW) % 2 === 0;
    ctx.fillStyle = dark ? PALETTE.pixelBlack : PALETTE.cautionYellow;
    ctx.fillRect(ox + x, stripeY, Math.min(stripeW, width - x), stripeH);
  }

  // Rivets
  ctx.fillStyle = paletteAlpha(PALETTE.floorGrey, 0.55);
  for (let tx = 0; tx < LEFT_DECOR_COLS + GRID_W; tx += 2) {
    const cx = ox + tx * TILE + TILE / 2;
    const cy = oy + Math.max(3, height * 0.4);
    ctx.fillRect(cx - 1, cy - 1, 2, 2);
  }
}

export function topHeaderWorldWidth(): number {
  return (LEFT_DECOR_COLS + GRID_W) * TILE;
}

export function topHeaderWorldHeight(): number {
  return TOP_DECOR_ROWS * TILE;
}
