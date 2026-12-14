import {
  Direction,
  Facing,
  GameState,
  GRID_H,
  GRID_W,
  TILE,
  TrapEntity,
  TrapKind,
} from './constants';
import type { KnockbackDirection } from './knockback';
import { normalizeKnockbackDirection } from './knockback';
import { getBananaPeelImage } from './bananaPeelSprite';
import { PALETTE, paletteAlpha } from './palette';
import {
  GOAL_CELLS,
  isStartCorridorX,
  isSubAisleX,
  isWalkable,
  MAIN_AISLE_Y_BOTTOM,
  MAIN_AISLE_Y_TOP,
  START_ZONE_X_MIN,
  type Rng,
} from './levelgen';

export const BANANA_PEEL_COUNT = 10;
export const WET_FLOOR_COUNT = 8;
/** ~4× previous force — long low slide across multiple tiles. */
export const BANANA_SLIP_FORCE = 7.5;
export const BANANA_SLIP_DURATION_MS = 520;
export const BANANA_PEAK_SCALE = 1.2;
export const BANANA_LIFT_PX = 10;

/** Milder puddle slip. */
export const WET_SLIP_FORCE = 3.2;
export const WET_SLIP_DURATION_MS = 300;
export const WET_PEAK_SCALE = 1.08;
export const WET_LIFT_PX = 4;

/** Peel fade-out after stepped on (~0.18s). */
export const BANANA_PEEL_FADE_MS = 180;
/** How far the peel sprite slides (px) along slip direction during fade. */
export const BANANA_PEEL_SLIDE_PX = 18;
export const WET_FLOOR_FADE_MS = 220;
export const WET_FLOOR_SLIDE_PX = 10;

const SLIP_DELTA: Record<Direction, { x: number; y: number }> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

function createIdleTrap(
  cell: { x: number; y: number },
  id: number,
  kind: TrapKind,
): TrapEntity {
  return {
    id,
    kind,
    x: cell.x,
    y: cell.y,
    active: true,
    fadeMs: 0,
    fadeDirX: 0,
    fadeDirY: 0,
    fadeSlideX: 0,
    fadeSlideY: 0,
  };
}

function isTrapCandidateCell(grid: GameState['grid'], x: number, y: number): boolean {
  if (grid[y]?.[x] !== 'F') return false;
  if (!isWalkable(grid, x, y)) return false;
  if (isStartCorridorX(x)) return false;
  if (x < START_ZONE_X_MIN + 7 || x >= GRID_W - 4) return false;
  if (GOAL_CELLS.some((g) => g.x === x && g.y === y)) return false;
  return y === MAIN_AISLE_Y_TOP || y === MAIN_AISLE_Y_BOTTOM || isSubAisleX(x);
}

function cellKey(x: number, y: number): string {
  return `${x},${y}`;
}

function placeKind(
  candidates: { x: number; y: number }[],
  count: number,
  kind: TrapKind,
  startId: number,
  usedKeys: Set<string>,
  spacing: number,
): TrapEntity[] {
  const placed: TrapEntity[] = [];
  for (const cell of candidates) {
    if (placed.length >= count) break;
    const key = cellKey(cell.x, cell.y);
    if (usedKeys.has(key)) continue;

    let tooClose = false;
    for (const p of placed) {
      if (Math.abs(p.x - cell.x) + Math.abs(p.y - cell.y) < spacing) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    // Also keep distance from already-used keys of other kinds
    for (const used of usedKeys) {
      const [ux, uy] = used.split(',').map(Number);
      if (Math.abs(ux - cell.x) + Math.abs(uy - cell.y) < spacing) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    placed.push(createIdleTrap(cell, startId + placed.length, kind));
    usedKeys.add(key);
  }
  return placed;
}

/** Seed-driven banana peel placement on walkable aisle tiles. */
export function placeBananaPeels(
  grid: GameState['grid'],
  rng: Rng,
  count = BANANA_PEEL_COUNT,
  reserved: ReadonlyArray<{ x: number; y: number }> = [],
): TrapEntity[] {
  return placeAllTraps(grid, rng, { banana: count, wet: 0 }, reserved).filter(
    (t) => t.kind === 'bananaPeel',
  );
}

/** Place banana peels + wet floor puddles with shared spacing. */
export function placeAllTraps(
  grid: GameState['grid'],
  rng: Rng,
  counts: { banana?: number; wet?: number } = {},
  reserved: ReadonlyArray<{ x: number; y: number }> = [],
): TrapEntity[] {
  const bananaCount = counts.banana ?? BANANA_PEEL_COUNT;
  const wetCount = counts.wet ?? WET_FLOOR_COUNT;
  const reservedKeys = new Set(reserved.map((c) => cellKey(c.x, c.y)));
  const candidates: { x: number; y: number }[] = [];
  for (let y = 1; y < GRID_H - 1; y++) {
    for (let x = 1; x < GRID_W - 1; x++) {
      if (reservedKeys.has(cellKey(x, y))) continue;
      if (isTrapCandidateCell(grid, x, y)) candidates.push({ x, y });
    }
  }

  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }

  const usedKeys = new Set<string>();
  const spacing = 3;
  const bananas = placeKind(candidates, bananaCount, 'bananaPeel', 0, usedKeys, spacing);
  const wet = placeKind(candidates, wetCount, 'wetFloor', bananas.length, usedKeys, spacing);
  return [...bananas, ...wet];
}

export function slipDirectionFromFacing(
  facing: Facing,
  lastMoveDir: Direction | null,
): KnockbackDirection {
  const dir = lastMoveDir ?? facing;
  return SLIP_DELTA[dir];
}

export function findActiveTrapIndex(
  state: GameState,
  x: number,
  y: number,
  kind?: TrapKind,
): number {
  return state.traps.findIndex(
    (t) =>
      t.active &&
      t.fadeMs === 0 &&
      t.x === x &&
      t.y === y &&
      (kind == null || t.kind === kind),
  );
}

export function findActiveBananaPeelIndex(state: GameState, x: number, y: number): number {
  return findActiveTrapIndex(state, x, y, 'bananaPeel');
}

export function isBananaPeelVisible(trap: TrapEntity): boolean {
  return trap.kind === 'bananaPeel' && (trap.active || trap.fadeMs > 0);
}

export function isWetFloorVisible(trap: TrapEntity): boolean {
  return trap.kind === 'wetFloor' && (trap.active || trap.fadeMs > 0);
}

function fadeMsFor(kind: TrapKind): number {
  return kind === 'wetFloor' ? WET_FLOOR_FADE_MS : BANANA_PEEL_FADE_MS;
}

function slidePxFor(kind: TrapKind): number {
  return kind === 'wetFloor' ? WET_FLOOR_SLIDE_PX : BANANA_PEEL_SLIDE_PX;
}

/** Start trap fade/slide after a character steps on it. */
export function beginBananaPeelFade(trap: TrapEntity, slipDir: KnockbackDirection): TrapEntity {
  return beginTrapFade(trap, slipDir);
}

export function beginTrapFade(trap: TrapEntity, slipDir: KnockbackDirection): TrapEntity {
  const { x: fadeDirX, y: fadeDirY } = normalizeKnockbackDirection(slipDir);
  return {
    ...trap,
    active: false,
    fadeMs: fadeMsFor(trap.kind),
    fadeDirX,
    fadeDirY,
    fadeSlideX: 0,
    fadeSlideY: 0,
  };
}

/** Advance fade-out animations; removes fully faded traps. */
export function tickTrapAnimations(traps: TrapEntity[], dtMs: number): TrapEntity[] {
  const next: TrapEntity[] = [];
  for (const trap of traps) {
    if (trap.fadeMs > 0) {
      const maxFade = fadeMsFor(trap.kind);
      const fadeMs = Math.max(0, trap.fadeMs - dtMs);
      if (fadeMs <= 0) continue;
      const t = 1 - fadeMs / maxFade;
      const slide = slidePxFor(trap.kind);
      next.push({
        ...trap,
        fadeMs,
        fadeSlideX: trap.fadeDirX * slide * t,
        fadeSlideY: trap.fadeDirY * slide * t,
      });
    } else if (trap.active) {
      next.push(trap);
    }
  }
  return next;
}

export interface BananaPeelDrawOpts {
  slideX?: number;
  slideY?: number;
  opacity?: number;
}

/** Draw banana peel sprite — no rotation; image orientation as authored. */
export function drawBananaPeelAt(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  opts: BananaPeelDrawOpts = {},
) {
  const img = getBananaPeelImage();
  if (!img) return;

  const slideX = opts.slideX ?? 0;
  const slideY = opts.slideY ?? 0;
  const opacity = opts.opacity ?? 1;

  const ox = gx * TILE + TILE / 2 + slideX;
  const oy = gy * TILE + TILE / 2 + slideY;
  const maxSize = TILE * 0.96;
  const scale = Math.min(maxSize / img.naturalWidth, maxSize / img.naturalHeight);
  const w = img.naturalWidth * scale;
  const h = img.naturalHeight * scale;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = opacity;
  ctx.drawImage(img, Math.round(ox - w / 2), Math.round(oy - h / 2), w, h);
  ctx.restore();
}

/** Procedural wet-floor puddle (no PNG required). */
export function drawWetFloorAt(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  opts: BananaPeelDrawOpts & { blink?: number } = {},
) {
  const slideX = opts.slideX ?? 0;
  const slideY = opts.slideY ?? 0;
  const opacity = opts.opacity ?? 1;
  const blink = opts.blink ?? 0;
  const ox = gx * TILE + TILE / 2 + slideX;
  const oy = gy * TILE + TILE / 2 + 2 + slideY;
  const pulse = 0.85 + Math.sin(blink * Math.PI * 2) * 0.08;

  ctx.save();
  ctx.globalAlpha = opacity * 0.92;
  ctx.fillStyle = paletteAlpha('#3a8ec8', 0.55 * pulse);
  ctx.beginPath();
  ctx.ellipse(ox, oy, TILE * 0.38, TILE * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = paletteAlpha('#8fd4ff', 0.35);
  ctx.beginPath();
  ctx.ellipse(ox - 3, oy - 2, TILE * 0.14, TILE * 0.08, -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = paletteAlpha(PALETTE.uiBlue, 0.45);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(ox, oy, TILE * 0.38, TILE * 0.22, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function drawTraps(
  ctx: CanvasRenderingContext2D,
  traps: TrapEntity[],
  blink: number,
  cull?: { minGX: number; maxGX: number; minGY: number; maxGY: number },
) {
  for (const trap of traps) {
    if (cull && (trap.x < cull.minGX || trap.x > cull.maxGX || trap.y < cull.minGY || trap.y > cull.maxGY)) {
      continue;
    }
    if (isBananaPeelVisible(trap)) {
      const opacity =
        trap.fadeMs > 0 ? Math.max(0, trap.fadeMs / BANANA_PEEL_FADE_MS) : 1;
      drawBananaPeelAt(ctx, trap.x, trap.y, {
        slideX: trap.fadeSlideX,
        slideY: trap.fadeSlideY,
        opacity,
      });
    } else if (isWetFloorVisible(trap)) {
      const opacity =
        trap.fadeMs > 0 ? Math.max(0, trap.fadeMs / WET_FLOOR_FADE_MS) : 1;
      drawWetFloorAt(ctx, trap.x, trap.y, {
        slideX: trap.fadeSlideX,
        slideY: trap.fadeSlideY,
        opacity,
        blink,
      });
    }
  }
}
