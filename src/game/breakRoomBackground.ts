import { GRID_H, LEFT_DECOR_COLS, TILE } from './constants';
import { PALETTE, paletteAlpha } from './palette';
import {
  HOME_AMENITY_URL,
  HOME_AMENITY_X0,
  HOME_AMENITY_X1,
  HOME_BLOCK_X0,
  HOME_BLOCK_X1,
  HOME_BORDER_X,
  HOME_COUNTER_URL,
  HOME_COUNTER_Y0,
  HOME_COUNTER_Y1,
  HOME_RECEIVE_Y0,
  HOME_RECEIVE_Y1,
} from './home';

let amenityImage: HTMLImageElement | null = null;
let counterImage: HTMLImageElement | null = null;
let loadStarted = false;

function loadImage(url: string, assign: (img: HTMLImageElement) => void): void {
  if (typeof Image === 'undefined') return;
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  img.onload = () => assign(img);
}

/** Load home amenity + counter PNGs (and legacy break-room placeholder if present). */
export function loadBreakRoomBackground(): void {
  if (loadStarted) return;
  loadStarted = true;
  loadImage(HOME_AMENITY_URL, (img) => {
    amenityImage = img;
  });
  loadImage(HOME_COUNTER_URL, (img) => {
    counterImage = img;
  });
}

export function isBreakRoomBackgroundReady(): boolean {
  return (
    (amenityImage != null && amenityImage.complete && amenityImage.naturalWidth > 0) ||
    (counterImage != null && counterImage.complete && counterImage.naturalWidth > 0)
  );
}

/** Match warehouse wall concrete (`renderer` WALL_PIXEL) so home seams less. */
function drawWallTile(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.fillStyle = '#5a6070';
  ctx.fillRect(x, y, TILE, TILE);
  ctx.fillStyle = '#4a5058';
  ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
}

/**
 * Receiving floor — warehouse grey base with a faint warm tint so the home
 * stays readable but no longer jumps to beige against aisle concrete.
 */
function drawReceiveFloorTile(ctx: CanvasRenderingContext2D, x: number, y: number, gx: number, gy: number) {
  const light = (gx + gy) % 2 === 0;
  ctx.fillStyle = light ? '#8e969c' : '#828a90';
  ctx.fillRect(x, y, TILE, TILE);

  ctx.fillStyle = paletteAlpha(PALETTE.shelfWood, 0.07);
  ctx.fillRect(x, y, TILE, TILE);

  ctx.fillStyle = '#727a82';
  ctx.fillRect(x, y + TILE - 1, TILE, 1);
  ctx.fillRect(x + TILE - 1, y, 1, TILE);

  const seed = gx * 17 + gy * 31;
  for (let i = 0; i < 3; i++) {
    if ((seed + i * 5) % 4 !== 0) continue;
    const px0 = x + ((seed + i * 11) % (TILE - 2)) + 1;
    const py0 = y + ((seed + i * 17) % (TILE - 2)) + 1;
    ctx.fillStyle = i % 2 === 0 ? '#7a828a' : '#6a727a';
    ctx.fillRect(px0, py0, 1, 1);
  }
}

/**
 * Draw home zone inside grid-local coordinates (ox/oy usually 0 after decor translate).
 * Amenity + counter are PNGs; walls/floors/opening are code-drawn.
 */
export function drawHomeSpace(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  cull?: { minX: number; minY: number; maxX: number; maxY: number },
) {
  const amenityW = (HOME_AMENITY_X1 - HOME_AMENITY_X0 + 1) * TILE;
  const amenityH = GRID_H * TILE;
  const amenityX = ox + HOME_AMENITY_X0 * TILE;
  const amenityY = oy;

  // Amenity strip
  if (
    !cull ||
    (cull.maxX > amenityX &&
      cull.minX < amenityX + amenityW &&
      cull.maxY > amenityY &&
      cull.minY < amenityY + amenityH)
  ) {
    if (amenityImage && amenityImage.complete && amenityImage.naturalWidth > 0) {
      ctx.drawImage(amenityImage, amenityX, amenityY, amenityW, amenityH);
    } else {
      for (let ty = 0; ty < GRID_H; ty++) {
        for (let tx = HOME_AMENITY_X0; tx <= HOME_AMENITY_X1; tx++) {
          drawWallTile(ctx, ox + tx * TILE, oy + ty * TILE);
        }
      }
      ctx.fillStyle = paletteAlpha(PALETTE.pixelWhite, 0.35);
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('amenity', amenityX + amenityW / 2, amenityY + amenityH / 2);
    }
  }

  // Home block walls / receiving floor / counter art
  for (let ty = 0; ty < GRID_H; ty++) {
    for (let tx = HOME_BLOCK_X0; tx <= HOME_BORDER_X; tx++) {
      const px = ox + tx * TILE;
      const py = oy + ty * TILE;
      if (cull && (px + TILE <= cull.minX || px >= cull.maxX || py + TILE <= cull.minY || py >= cull.maxY)) {
        continue;
      }

      if (tx >= HOME_BLOCK_X0 && tx <= HOME_BLOCK_X1) {
        if (ty >= HOME_RECEIVE_Y0 && ty <= HOME_RECEIVE_Y1) {
          drawReceiveFloorTile(ctx, px, py, tx, ty);
        } else if (ty < HOME_COUNTER_Y0 || ty > HOME_COUNTER_Y1) {
          drawWallTile(ctx, px, py);
        }
        // Counter art rows: filled by the PNG below
        continue;
      }

      // Border column
      if (ty >= HOME_RECEIVE_Y0 && ty <= HOME_RECEIVE_Y1) {
        drawReceiveFloorTile(ctx, px, py, tx, ty);
      } else {
        drawWallTile(ctx, px, py);
      }
    }
  }

  const counterW = (HOME_BLOCK_X1 - HOME_BLOCK_X0 + 1) * TILE;
  const counterH = (HOME_COUNTER_Y1 - HOME_COUNTER_Y0 + 1) * TILE;
  const counterX = ox + HOME_BLOCK_X0 * TILE;
  const counterY = oy + HOME_COUNTER_Y0 * TILE;
  if (
    !cull ||
    (cull.maxX > counterX &&
      cull.minX < counterX + counterW &&
      cull.maxY > counterY &&
      cull.minY < counterY + counterH)
  ) {
    if (counterImage && counterImage.complete && counterImage.naturalWidth > 0) {
      ctx.drawImage(counterImage, counterX, counterY, counterW, counterH);
    } else {
      ctx.fillStyle = '#6e472d';
      ctx.fillRect(counterX, counterY, counterW, counterH);
      ctx.fillStyle = paletteAlpha(PALETTE.pixelWhite, 0.4);
      ctx.font = 'bold 8px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('counter', counterX + counterW / 2, counterY + counterH / 2);
    }
  }
}

/** Redraw a single walkable home floor tile (for entity erase). Never redraws the full home art. */
export function drawHomeFloorCell(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  ox = 0,
  oy = 0,
): boolean {
  if (gx < HOME_BLOCK_X0 || gx > HOME_BORDER_X) return false;
  if (gy < HOME_RECEIVE_Y0 || gy > HOME_RECEIVE_Y1) return false;
  drawReceiveFloorTile(ctx, ox + gx * TILE, oy + gy * TILE, gx, gy);
  return true;
}

/** @deprecated Home is in-grid; left decor strip is unused when LEFT_DECOR_COLS=0. */
export function drawBreakRoomBackground(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  width: number,
  height: number,
) {
  if (LEFT_DECOR_COLS <= 0 || width <= 0 || height <= 0) return;
  ctx.fillStyle = PALETTE.floorGrey;
  ctx.fillRect(ox, oy, width, height);
}

export function decorWorldWidth(): number {
  return LEFT_DECOR_COLS * TILE;
}

export function decorWorldHeight(): number {
  return GRID_H * TILE;
}
