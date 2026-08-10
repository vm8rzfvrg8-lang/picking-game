import type { Facing, Tile } from './constants';
import { isWalkable } from './levelgen';

/** Active knockback motion + stun timing for a character. */
export interface KnockbackState {
  dirX: number;
  dirY: number;
  /** Travel speed in tiles per second. */
  speed: number;
  /** Remaining travel distance in tiles. */
  distanceLeft: number;
  /** Initial travel distance (for motion progress). */
  totalDistance: number;
  /** Sub-cell slide offset from integer grid anchor (x, y). */
  slideX: number;
  slideY: number;
  /** Remaining stun from this knockback (ms). */
  stunMs: number;
  /** Total stun duration when launched (ms). */
  durationMs: number;
  /** Visual FX phase accumulator. */
  fxPhase: number;
  /** Seed for SFX / VFX variation. */
  seed: number;
  /** True = flashy airborne roll + scale arc (traps / bombs). */
  isAirborne: boolean;
  /** Override peak scale for low airborne slips (e.g. banana = 1.2). */
  peakScale?: number;
  /** Override parabolic lift height in px (visual only). */
  liftPx?: number;
  /** Snap to this cell when motion completes (random knockback landing). */
  snapTargetX?: number;
  snapTargetY?: number;
  /** Override the post-landing stun duration (ms); defaults to AIRBORNE_LANDING_STUN_MS. */
  landingStunMs?: number;
  /** True = trigger the big landing FX (dust + shake + squash) when this knockback lands. */
  bigImpactLanding?: boolean;
}

export interface KnockbackVisualOpts {
  peakScale?: number;
  liftPx?: number;
}

export type KnockbackDirection = { x: number; y: number } | { angle: number };

export type KnockbackTarget = { kind: 'player' } | { kind: 'rival'; id: number };

const MIN_FORCE = 0.25;
const MAX_FORCE = 12;
const MIN_DURATION_MS = 120;

/** Post-landing stun after airborne knockback completes (1s @ 60fps). */
export const AIRBORNE_LANDING_STUN_MS = 1000;

export function normalizeKnockbackDirection(dir: KnockbackDirection): { x: number; y: number } {
  if ('angle' in dir) {
    return { x: Math.cos(dir.angle), y: Math.sin(dir.angle) };
  }
  const len = Math.hypot(dir.x, dir.y);
  if (len < 1e-6) return { x: 0, y: 0 };
  return { x: dir.x / len, y: dir.y / len };
}

export function facingFromKnockback(dir: KnockbackDirection): Facing {
  const { x, y } = normalizeKnockbackDirection(dir);
  if (Math.abs(x) >= Math.abs(y)) return x >= 0 ? 'right' : 'left';
  return y >= 0 ? 'down' : 'up';
}

export function createKnockbackState(
  dir: KnockbackDirection,
  force: number,
  durationMs: number,
  seed: number,
  isAirborne = false,
  visualOpts?: KnockbackVisualOpts,
): KnockbackState {
  const { x: dirX, y: dirY } = normalizeKnockbackDirection(dir);
  const distance = Math.max(MIN_FORCE, Math.min(MAX_FORCE, force));
  const duration = Math.max(MIN_DURATION_MS, durationMs);
  return {
    dirX,
    dirY,
    speed: distance / (duration / 1000),
    distanceLeft: distance,
    totalDistance: distance,
    slideX: 0,
    slideY: 0,
    stunMs: duration,
    durationMs: duration,
    fxPhase: 0,
    seed,
    isAirborne,
    peakScale: visualOpts?.peakScale,
    liftPx: visualOpts?.liftPx,
  };
}

export function getKnockbackMotionProgress(kb: KnockbackState): number {
  if (kb.totalDistance <= 0) return 1;
  return Math.max(0, Math.min(1, 1 - kb.distanceLeft / kb.totalDistance));
}

function airbornePeakScale(seed: number): number {
  return 1.5 + (seed % 4) * 0.1;
}

function resolvePeakScale(kb: KnockbackState): number {
  return kb.peakScale ?? airbornePeakScale(kb.seed);
}

/** Flight progress (0→1) at which the initial "pop" zoom-in finishes. */
const AIRBORNE_POP_END = 0.18;
/** Flight progress (0→1) at which the peak hold ends and the landing drop begins. */
const AIRBORNE_HOLD_END = 0.72;

/**
 * 滞空アーチの進行度を 0→1→(hold)→0 で返す（スケール・浮き上がりの両方で共有）。
 * 打ち上げ直後は素早く（easeOutCubic）ピークまで到達し、中盤はピーク付近をホールドして
 * 「滞空している」印象を強め、着地直前は加速しながら（easeInQuad）落ちる。
 */
function airborneArcT(t: number): number {
  if (t <= AIRBORNE_POP_END) {
    const p = t / AIRBORNE_POP_END;
    return 1 - Math.pow(1 - p, 3);
  }
  if (t <= AIRBORNE_HOLD_END) return 1;
  const p = (t - AIRBORNE_HOLD_END) / (1 - AIRBORNE_HOLD_END);
  return 1 - p * p;
}

/** Scale arc: 1.0 → 素早くpeakへ → peak付近をホールド → 加速しながら1.0で着地。Visual only. */
export function getAirborneVisualScale(kb: KnockbackState): number {
  if (!isKnockbackMoving(kb)) return 1;
  const arc = airborneArcT(getKnockbackMotionProgress(kb));
  const peak = resolvePeakScale(kb);
  return 1 + (peak - 1) * arc;
}

/** Lift in pixels — スケールと同じ滞空アーチを共有し、浮き上がりと拡大が同期する。Visual only. */
export function getAirborneVisualLiftPx(kb: KnockbackState): number {
  if (!isKnockbackMoving(kb)) return 0;
  const arc = airborneArcT(getKnockbackMotionProgress(kb));
  const maxLift = kb.liftPx ?? 20;
  return maxLift * arc;
}

/** Fast roll rotation in radians — visual only. */
export function getAirborneSpinRad(kb: KnockbackState): number {
  return kb.fxPhase;
}

/** Draw-time FX bundle; undefined when no airborne visuals apply. */
export interface KnockbackDrawFx {
  isAirborne: true;
  scale: number;
  liftPx: number;
  spinRad: number;
  phase: number;
}

export function getKnockbackDrawFx(kb: KnockbackState | null | undefined): KnockbackDrawFx | undefined {
  if (!kb?.isAirborne) return undefined;
  const moving = isKnockbackMoving(kb);
  return {
    isAirborne: true,
    scale: moving ? getAirborneVisualScale(kb) : 1,
    liftPx: moving ? getAirborneVisualLiftPx(kb) : 0,
    spinRad: moving ? getAirborneSpinRad(kb) : 0,
    phase: kb.fxPhase,
  };
}

export function isKnockbackMoving(kb: KnockbackState | null | undefined): boolean {
  return kb != null && kb.distanceLeft > 0.001;
}

export function getKnockbackVisualOffset(entity: {
  x: number;
  y: number;
  knockback?: KnockbackState | null;
}): { x: number; y: number } {
  if (!entity.knockback) return { x: entity.x, y: entity.y };
  return {
    x: entity.x + entity.knockback.slideX,
    y: entity.y + entity.knockback.slideY,
  };
}

export interface KnockbackTickResult {
  x: number;
  y: number;
  knockback: KnockbackState | null;
  stun: number;
  hitWall: boolean;
  /** True only on the frame an airborne knockback finishes (landed on the ground). */
  landedAirborne: boolean;
  /** True when `landedAirborne` should also trigger the big landing FX (dust/shake/squash). */
  bigImpactLanding: boolean;
}

function tryStepCell(
  grid: Tile[][],
  x: number,
  y: number,
  stepX: number,
  stepY: number,
  isBlocked?: (nx: number, ny: number) => boolean,
): { x: number; y: number; blocked: boolean } {
  const nx = x + stepX;
  const ny = y + stepY;
  if (!isWalkable(grid, nx, ny) || isBlocked?.(nx, ny)) {
    return { x, y, blocked: true };
  }
  return { x: nx, y: ny, blocked: false };
}

/** Advance knockback motion for one entity; decrements stun each tick. */
export function tickKnockbackEntity(
  entity: {
    x: number;
    y: number;
    stun: number;
    knockback: KnockbackState | null;
  },
  grid: Tile[][],
  dtMs: number,
  isBlocked?: (nx: number, ny: number) => boolean,
): KnockbackTickResult {
  let { x, y, stun, knockback } = entity;
  let hitWall = false;

  if (!knockback) {
    stun = Math.max(0, stun - dtMs);
    return { x, y, knockback: null, stun, hitWall, landedAirborne: false, bigImpactLanding: false };
  }

  knockback = { ...knockback };
  const isAirborne = knockback.isAirborne;
  // 空中回転速度: 滞空時間を伸ばした分（旧540ms比で約1.7倍）、総回転数が増えすぎないよう
  // レートを比例して下げ、以前と同程度の回転数に収める（旧: 0.048）。
  knockback.fxPhase += dtMs * (isAirborne ? 0.029 : 0.008);
  knockback.stunMs = Math.max(0, knockback.stunMs - dtMs);

  if (isAirborne) {
    // Airborne: no foot-stun until landing (applied below).
    stun = 0;
  } else {
    stun = Math.max(0, stun - dtMs);
    stun = Math.max(stun, knockback.stunMs);
  }

  if (knockback.distanceLeft > 0.001) {
    const dtSec = dtMs / 1000;
    let move = Math.min(knockback.speed * dtSec, knockback.distanceLeft);
    knockback.distanceLeft -= move;
    knockback.slideX += knockback.dirX * move;
    knockback.slideY += knockback.dirY * move;

    let guard = 0;
    while (
      (Math.abs(knockback.slideX) >= 1 || Math.abs(knockback.slideY) >= 1) &&
      guard < 8
    ) {
      guard++;
      const absX = Math.abs(knockback.slideX);
      const absY = Math.abs(knockback.slideY);
      let stepX = 0;
      let stepY = 0;

      if (absX >= absY && absX >= 1) {
        stepX = Math.sign(knockback.slideX);
      } else if (absY >= 1) {
        stepY = Math.sign(knockback.slideY);
      } else {
        break;
      }

      const stepped = tryStepCell(grid, x, y, stepX, stepY, isBlocked);
      if (stepped.blocked) {
        hitWall = true;
        knockback.slideX = 0;
        knockback.slideY = 0;
        knockback.distanceLeft = 0;
        break;
      }

      x = stepped.x;
      y = stepped.y;
      if (stepX !== 0) knockback.slideX -= stepX;
      if (stepY !== 0) knockback.slideY -= stepY;
    }
  }

  if (knockback.distanceLeft <= 0.001) {
    knockback.slideX = 0;
    knockback.slideY = 0;
    knockback.distanceLeft = 0;
    if (knockback.snapTargetX != null && knockback.snapTargetY != null) {
      x = knockback.snapTargetX;
      y = knockback.snapTargetY;
    }
  }

  let landedAirborne = false;
  let bigImpactLanding = false;
  if (!isKnockbackMoving(knockback)) {
    landedAirborne = isAirborne;
    bigImpactLanding = isAirborne && knockback.bigImpactLanding === true;
    const customLandingStun = knockback.landingStunMs;
    knockback = null;
    if (landedAirborne) {
      stun = customLandingStun ?? AIRBORNE_LANDING_STUN_MS;
    }
  }

  return { x, y, knockback, stun, hitWall, landedAirborne, bigImpactLanding };
}
