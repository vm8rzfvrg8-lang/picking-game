import type { GameState } from './constants';
import { bfsPath, isWalkable } from './levelgen';

/** Equipped skill types (extend here when adding skills). */
export enum SkillType {
  SuperSpeed = 'superSpeed',
  PushThrough = 'pushThrough',
  JamSignal = 'jamSignal',
}

export const SKILL_TYPES: SkillType[] = [
  SkillType.SuperSpeed,
  SkillType.PushThrough,
  SkillType.JamSignal,
];

export interface SkillDefinition {
  type: SkillType;
  label: string;
  shortLabel: string;
  description: string;
  /** Effect duration on player; 0 = instant. */
  durationMs: number;
}

export const SKILL_DEFINITIONS: Record<SkillType, SkillDefinition> = {
  [SkillType.SuperSpeed]: {
    type: SkillType.SuperSpeed,
    label: '爆走',
    shortLabel: '爆走',
    description: '次の棚まで自動疾走（3倍速・無敵）',
    durationMs: 0,
  },
  [SkillType.PushThrough]: {
    type: SkillType.PushThrough,
    label: '威圧',
    shortLabel: '威圧',
    description: '5秒間、前方半円で相手を吹き飛ばし',
    durationMs: 5000,
  },
  [SkillType.JamSignal]: {
    type: SkillType.JamSignal,
    label: '電波',
    shortLabel: '電波',
    description: '周囲のガイド遮断（進行中ピックは維持）',
    durationMs: 0,
  },
};

export interface SkillState {
  gaugeMs: number;
  activeId: SkillType | null;
  activeRemainingMs: number;
}

/**
 * プレイヤー用のスキル状態。3種のゲージは並行して独立に溜まるが、
 * 「発動中（activeId/activeRemainingMs）」はプレイヤー全体で1つだけ（案A）。
 */
export interface PlayerSkillsState {
  gauges: Record<SkillType, number>;
  activeId: SkillType | null;
  activeRemainingMs: number;
}

/** isXxxActive系の判定に必要な最小限のフィールドのみを要求する構造的インターフェース。
 * SkillState（CPU用）・PlayerSkillsState（プレイヤー用）のどちらでも渡せる。 */
interface ActiveSkillHolder {
  activeId: SkillType | null;
  activeRemainingMs: number;
}

export const SKILL_GAUGE_FILL_MS = 10000;
export const SKILL_MUSOU_SPEED_MULT = 3;
export const SKILL_HADOU_SPEED_MULT = 1.3;
export const SKILL_JAM_GUIDE_HIDDEN_MS = 5000;
/** 電波狂乱中、1歩ごとに停止する確率。 */
export const SKILL_JAM_CONFUSED_STOP_CHANCE = 0.38;
export const SKILL_JAM_RADIUS = 7;
export const SKILL_HADOU_ARC_RADIUS = 2;
export const SKILL_MUSOU_FADE_MS = 600;

const NEIGHBOR_DELTAS: ReadonlyArray<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export function createInitialSkills(): SkillState {
  return { gaugeMs: 0, activeId: null, activeRemainingMs: 0 };
}

/** プレイヤー用: 3種のゲージがすべて0の初期状態。 */
export function createInitialPlayerSkills(): PlayerSkillsState {
  return {
    gauges: {
      [SkillType.SuperSpeed]: 0,
      [SkillType.PushThrough]: 0,
      [SkillType.JamSignal]: 0,
    },
    activeId: null,
    activeRemainingMs: 0,
  };
}

export function getSkillDefinition(type: SkillType): SkillDefinition {
  return SKILL_DEFINITIONS[type];
}

export function getActiveSkillDuration(skills: ActiveSkillHolder): number {
  if (!skills.activeId) return 0;
  return SKILL_DEFINITIONS[skills.activeId].durationMs;
}

export function isMusouRunning(state: GameState): boolean {
  return state.musouRunPath != null && state.musouRunIndex < state.musouRunPath.length;
}

export function isMusouActive(state: GameState): boolean {
  return (
    isMusouRunning(state) ||
    (state.skills.activeId === SkillType.SuperSpeed && state.musouFadeMs > 0)
  );
}

export function isSuperSpeedActive(skills: ActiveSkillHolder, state?: GameState): boolean {
  if (state && isMusouActive(state)) return true;
  return skills.activeId === SkillType.SuperSpeed && skills.activeRemainingMs > 0;
}

export function isPushThroughActive(skills: ActiveSkillHolder): boolean {
  return skills.activeId === SkillType.PushThrough && skills.activeRemainingMs > 0;
}

/** @deprecated Use isSuperSpeedActive */
export function isSpeedBoostActive(skills: ActiveSkillHolder): boolean {
  return isSuperSpeedActive(skills);
}

/** プレイヤー用: 指定したスキルタイプ自身のゲージ比率（0〜1）。 */
export function getSkillGaugeRatio(type: SkillType, skills: PlayerSkillsState): number {
  return Math.min(1, skills.gauges[type] / SKILL_GAUGE_FILL_MS);
}

export function isSkillEffectActive(skills: ActiveSkillHolder, state?: GameState): boolean {
  if (state && isMusouActive(state)) return true;
  return skills.activeRemainingMs > 0;
}

/**
 * プレイヤー用: 指定したスキル自身が今まさに発動中かどうか（他のスキルが発動中でも false）。
 * 表示用（ボタンの見た目）に使う。発動可否の判定には isSkillReady / isSkillEffectActive を使う。
 */
export function isSkillEffectActiveFor(
  type: SkillType,
  skills: ActiveSkillHolder,
  state?: GameState,
): boolean {
  if (type === SkillType.SuperSpeed && state && isMusouActive(state)) return true;
  return skills.activeId === type && skills.activeRemainingMs > 0;
}

/**
 * プレイヤー用: 指定したスキルが発動可能か。
 * 案A: ゲージ独立・発動は同時に1つだけ（他のスキルが発動中なら不可）。
 */
export function isSkillReady(type: SkillType, skills: PlayerSkillsState, state?: GameState): boolean {
  if (state && isMusouRunning(state)) return false;
  if (isSkillEffectActive(skills, state)) return false;
  return skills.gauges[type] >= SKILL_GAUGE_FILL_MS;
}

export function getPlayerMoveCooldown(baseCooldownMs: number, skills: ActiveSkillHolder, state: GameState): number {
  if (isMusouRunning(state)) return baseCooldownMs / SKILL_MUSOU_SPEED_MULT;
  if (isPushThroughActive(skills)) return baseCooldownMs / SKILL_HADOU_SPEED_MULT;
  return baseCooldownMs;
}

/** CPU用: 威圧／簡易爆走中は移動間隔を短縮する。 */
export function getRivalMoveCooldown(baseCooldownMs: number, skills: ActiveSkillHolder): number {
  if (isSuperSpeedActive(skills)) return baseCooldownMs / SKILL_MUSOU_SPEED_MULT;
  if (isPushThroughActive(skills)) return baseCooldownMs / SKILL_HADOU_SPEED_MULT;
  return baseCooldownMs;
}

/** CPUの簡易爆走（経路自動追従なし・一時的な加速のみ）の持続時間。 */
export const RIVAL_SUPER_SPEED_MS = 2800;

/** ゲージ満タン時、移動1歩ごとにスキル発動を試みる確率。 */
export const RIVAL_SKILL_USE_CHANCE = 0.22;

export function isRivalSkillReady(skills: SkillState): boolean {
  return skills.gaugeMs >= SKILL_GAUGE_FILL_MS && skills.activeRemainingMs <= 0;
}

/** @deprecated Use getPlayerMoveCooldown */
export function getSuperSpeedMoveCooldown(baseCooldownMs: number, skills: SkillState): number {
  return isSuperSpeedActive(skills) ? baseCooldownMs / SKILL_MUSOU_SPEED_MULT : baseCooldownMs;
}

/** @deprecated Use getSuperSpeedMoveCooldown */
export function getSpeedBoostMoveCooldown(baseCooldownMs: number, skills: SkillState): number {
  return getSuperSpeedMoveCooldown(baseCooldownMs, skills);
}

export function tickOneSkillState(
  skills: SkillState,
  dtMs: number,
  opts?: { freezeSuperSpeedTimer?: boolean },
): { skills: SkillState; changed: boolean } {
  const next = { ...skills };
  let changed = false;

  if (next.activeRemainingMs > 0) {
    if (opts?.freezeSuperSpeedTimer && next.activeId === SkillType.SuperSpeed) {
      // 無双疾走は到着までタイマーを止める
    } else {
      const remaining = Math.max(0, next.activeRemainingMs - dtMs);
      if (remaining !== next.activeRemainingMs) {
        next.activeRemainingMs = remaining;
        next.activeId = remaining > 0 ? next.activeId : null;
        changed = true;
      }
    }
  } else if (next.gaugeMs < SKILL_GAUGE_FILL_MS) {
    next.gaugeMs = Math.min(SKILL_GAUGE_FILL_MS, next.gaugeMs + dtMs);
    changed = true;
  }

  return { skills: next, changed };
}

/**
 * プレイヤー用のtick。3種のゲージは発動中かどうかに関わらず並行して溜まる（案A）。
 * 発動中（activeId/activeRemainingMs）はプレイヤー全体で1つの共有タイマー。
 */
export function tickPlayerSkills(
  skills: PlayerSkillsState,
  dtMs: number,
  opts?: { freezeSuperSpeedTimer?: boolean },
): { skills: PlayerSkillsState; changed: boolean } {
  let changed = false;
  let activeId = skills.activeId;
  let activeRemainingMs = skills.activeRemainingMs;

  if (activeRemainingMs > 0) {
    if (opts?.freezeSuperSpeedTimer && activeId === SkillType.SuperSpeed) {
      // 無双疾走は到着までタイマーを止める
    } else {
      const remaining = Math.max(0, activeRemainingMs - dtMs);
      if (remaining !== activeRemainingMs) {
        activeRemainingMs = remaining;
        activeId = remaining > 0 ? activeId : null;
        changed = true;
      }
    }
  }

  const gauges = { ...skills.gauges };
  for (const type of SKILL_TYPES) {
    if (gauges[type] < SKILL_GAUGE_FILL_MS) {
      gauges[type] = Math.min(SKILL_GAUGE_FILL_MS, gauges[type] + dtMs);
      changed = true;
    }
  }

  if (!changed) return { skills, changed: false };
  return { skills: { gauges, activeId, activeRemainingMs }, changed: true };
}

export function tickSkills(state: GameState, dtMs: number): GameState {
  const freezeSuperSpeed = isMusouRunning(state);
  const player = tickPlayerSkills(state.skills, dtMs, { freezeSuperSpeedTimer: freezeSuperSpeed });
  let rivalsChanged = false;
  const rivalSkills = state.rivalSkills.map((rs) => {
    const rival = tickOneSkillState(rs, dtMs);
    if (rival.changed) rivalsChanged = true;
    return rival.skills;
  });

  let musouFadeMs = state.musouFadeMs;
  if (musouFadeMs > 0) {
    musouFadeMs = Math.max(0, musouFadeMs - dtMs);
  }

  if (!player.changed && !rivalsChanged && musouFadeMs === state.musouFadeMs) return state;
  return {
    ...state,
    skills: player.skills,
    rivalSkills,
    musouFadeMs,
    version: state.version + 1,
  };
}

export interface SkillUseResult {
  state: GameState;
  used: boolean;
  skillId?: SkillType;
}

export function fillSkillGauge(skills: SkillState): SkillState {
  return {
    ...skills,
    gaugeMs: SKILL_GAUGE_FILL_MS,
    activeId: null,
    activeRemainingMs: 0,
  };
}

/** プレイヤー用: 指定したスキルのゲージのみを満タンにする（チュートリアル用）。 */
export function fillPlayerSkillGauge(skills: PlayerSkillsState, type: SkillType): PlayerSkillsState {
  return {
    gauges: { ...skills.gauges, [type]: SKILL_GAUGE_FILL_MS },
    activeId: null,
    activeRemainingMs: 0,
  };
}

/** Shortest path from player to a walkable cell adjacent to the current pick target. */
export function buildPathToCurrentTarget(state: GameState): { x: number; y: number }[] | null {
  const target = state.targets[state.currentTarget];
  if (!target || target.done) return null;

  let bestPath: { x: number; y: number }[] | null = null;
  let bestLen = Infinity;

  for (const [adx, ady] of NEIGHBOR_DELTAS) {
    const ax = target.x + adx;
    const ay = target.y + ady;
    if (!isWalkable(state.grid, ax, ay)) continue;
    const path = bfsPath(state.grid, state.player.x, state.player.y, ax, ay);
    if (!path) continue;
    if (path.length < bestLen) {
      bestLen = path.length;
      bestPath = path;
    }
  }

  return bestPath;
}

/** Skill entry point — 呼び出し側（ボタン/キー）が指定したスキルタイプを使用する。 */
export function useSkill(state: GameState, skillId: SkillType): SkillUseResult {
  const tutorialSkill = state.phase === 'tutorial' && state.tutorialSubStep > 0;
  if (state.phase !== 'playing' && !tutorialSkill) return { state, used: false };
  if (!isSkillReady(skillId, state.skills, state)) return { state, used: false };
  if (
    tutorialSkill &&
    state.tutorialLockedSkill &&
    skillId !== state.tutorialLockedSkill
  ) {
    return { state, used: false };
  }
  return applySkill(state, skillId);
}

function applySkill(state: GameState, skillId: SkillType): SkillUseResult {
  switch (skillId) {
    case SkillType.SuperSpeed:
      return applySuperSpeedSkill(state);
    case SkillType.PushThrough:
      return applyPushThroughSkill(state);
    case SkillType.JamSignal:
      return applyJamSignalSkill(state);
    default:
      return { state, used: false };
  }
}

/** 使用したスキル自身のゲージのみ0にリセットし、他2つのゲージは維持する。 */
function resetOnePlayerGauge(skills: PlayerSkillsState, type: SkillType): PlayerSkillsState {
  return { gauges: { ...skills.gauges, [type]: 0 }, activeId: null, activeRemainingMs: 0 };
}

function applySuperSpeedSkill(state: GameState): SkillUseResult {
  const path = buildPathToCurrentTarget(state);
  if (!path || path.length === 0) return { state, used: false };

  return {
    state: {
      ...state,
      musouRunPath: path,
      musouRunIndex: 0,
      musouStepAccum: 0,
      musouFadeMs: 0,
      skills: {
        gauges: { ...state.skills.gauges, [SkillType.SuperSpeed]: 0 },
        activeId: SkillType.SuperSpeed,
        activeRemainingMs: 999999,
      },
      version: state.version + 1,
    },
    used: true,
    skillId: SkillType.SuperSpeed,
  };
}

function applyPushThroughSkill(state: GameState): SkillUseResult {
  const def = SKILL_DEFINITIONS[SkillType.PushThrough];
  return {
    state: {
      ...state,
      skills: {
        gauges: { ...state.skills.gauges, [SkillType.PushThrough]: 0 },
        activeId: SkillType.PushThrough,
        activeRemainingMs: def.durationMs,
      },
      version: state.version + 1,
    },
    used: true,
    skillId: SkillType.PushThrough,
  };
}

function applyJamSignalSkill(state: GameState): SkillUseResult {
  const px = state.player.x;
  const py = state.player.y;
  const rivals = state.rivals.map((rival) => {
    const dx = rival.x - px;
    const dy = rival.y - py;
    const dist = Math.hypot(dx, dy);
    if (dist > SKILL_JAM_RADIUS) return rival;
    return {
      ...rival,
      jamGuideHiddenMs: SKILL_JAM_GUIDE_HIDDEN_MS,
      jamStun: true,
      // 進行中のピックはキャンセルしない（ガイド遮断・移動混乱のみ）
      pickWaitTimer: 0,
      unstickMovesLeft: 0,
    };
  });

  return {
    state: {
      ...state,
      skills: resetOnePlayerGauge(state.skills, SkillType.JamSignal),
      rivals,
      version: state.version + 1,
    },
    used: true,
    skillId: SkillType.JamSignal,
  };
}

export function facingToVector(facing: 'up' | 'down' | 'left' | 'right'): { x: number; y: number } {
  switch (facing) {
    case 'up':
      return { x: 0, y: -1 };
    case 'down':
      return { x: 0, y: 1 };
    case 'left':
      return { x: -1, y: 0 };
    case 'right':
      return { x: 1, y: 0 };
  }
}

/** Front semicircle (forward + left/right) within radius tiles. */
export function isInHadouArc(
  px: number,
  py: number,
  facing: 'up' | 'down' | 'left' | 'right',
  tx: number,
  ty: number,
  radius = SKILL_HADOU_ARC_RADIUS,
): boolean {
  const dx = tx - px;
  const dy = ty - py;
  if (dx * dx + dy * dy > radius * radius) return false;
  const fwd = facingToVector(facing);
  return dx * fwd.x + dy * fwd.y >= -0.25;
}

/** Circular area for 電波狂乱 (radius 7 tiles). */
export function isInJamRadius(
  cx: number,
  cy: number,
  tx: number,
  ty: number,
  radius = SKILL_JAM_RADIUS,
): boolean {
  const dx = tx - cx;
  const dy = ty - cy;
  return dx * dx + dy * dy <= radius * radius;
}

export function isRivalJamActive(rival: { jamGuideHiddenMs: number }): boolean {
  return rival.jamGuideHiddenMs > 0;
}

export function completeMusouRun(state: GameState): GameState {
  return {
    ...state,
    musouRunPath: null,
    musouRunIndex: 0,
    musouStepAccum: 0,
    musouFadeMs: SKILL_MUSOU_FADE_MS,
    skills: {
      ...state.skills,
      activeId: null,
      activeRemainingMs: 0,
    },
    version: state.version + 1,
  };
}

export interface RivalSkillUseResult {
  state: GameState;
  used: boolean;
  skillId?: SkillType;
}

/**
 * CPUのスキル選択。近距離は威圧、中距離は電波、それ以外は簡易爆走。
 * プレイヤーのピック中は電波を優先しない（作業中の理不尽な妨害を抑える）。
 */
export function chooseRivalSkill(
  state: GameState,
  rivalIndex: number,
): SkillType {
  const rival = state.rivals[rivalIndex];
  const dx = state.player.x - rival.x;
  const dy = state.player.y - rival.y;
  const dist = Math.hypot(dx, dy);

  if (dist <= 3) return SkillType.PushThrough;
  // ピック中は電波より加速で距離を詰める／逃げる側に寄せる
  if (state.isPicking && dist <= SKILL_JAM_RADIUS) {
    return Math.random() < 0.35 ? SkillType.JamSignal : SkillType.SuperSpeed;
  }
  if (dist <= 5 || (dist <= SKILL_JAM_RADIUS && Math.random() < 0.4)) {
    return SkillType.JamSignal;
  }
  return SkillType.SuperSpeed;
}

function resetRivalGauge(skills: SkillState, activeId: SkillType | null, activeRemainingMs: number): SkillState {
  return { gaugeMs: 0, activeId, activeRemainingMs };
}

function applyRivalSuperSpeedSkill(state: GameState, rivalIndex: number): RivalSkillUseResult {
  const rivalSkills = [...state.rivalSkills];
  rivalSkills[rivalIndex] = resetRivalGauge(
    rivalSkills[rivalIndex] ?? createInitialSkills(),
    SkillType.SuperSpeed,
    RIVAL_SUPER_SPEED_MS,
  );
  return {
    state: { ...state, rivalSkills, version: state.version + 1 },
    used: true,
    skillId: SkillType.SuperSpeed,
  };
}

function applyRivalPushThroughSkill(state: GameState, rivalIndex: number): RivalSkillUseResult {
  const def = SKILL_DEFINITIONS[SkillType.PushThrough];
  const rivalSkills = [...state.rivalSkills];
  rivalSkills[rivalIndex] = resetRivalGauge(
    rivalSkills[rivalIndex] ?? createInitialSkills(),
    SkillType.PushThrough,
    def.durationMs,
  );
  return {
    state: { ...state, rivalSkills, version: state.version + 1 },
    used: true,
    skillId: SkillType.PushThrough,
  };
}

function applyRivalJamSignalSkill(state: GameState, rivalIndex: number): RivalSkillUseResult {
  const rival = state.rivals[rivalIndex];
  const cx = rival.x;
  const cy = rival.y;

  let player = state.player;
  if (isInJamRadius(cx, cy, player.x, player.y)) {
    player = {
      ...player,
      jamGuideHiddenMs: SKILL_JAM_GUIDE_HIDDEN_MS,
    };
    // 進行中のピックは維持（ガイド消失のみ）
  }

  const rivals = state.rivals.map((other, i) => {
    if (i === rivalIndex) return other;
    if (!isInJamRadius(cx, cy, other.x, other.y)) return other;
    return {
      ...other,
      jamGuideHiddenMs: SKILL_JAM_GUIDE_HIDDEN_MS,
      jamStun: true,
      pickWaitTimer: 0,
      unstickMovesLeft: 0,
    };
  });

  const rivalSkills = [...state.rivalSkills];
  rivalSkills[rivalIndex] = resetRivalGauge(
    rivalSkills[rivalIndex] ?? createInitialSkills(),
    null,
    0,
  );

  return {
    state: {
      ...state,
      player,
      rivals,
      rivalSkills,
      version: state.version + 1,
    },
    used: true,
    skillId: SkillType.JamSignal,
  };
}

function applyRivalSkill(
  state: GameState,
  rivalIndex: number,
  skillId: SkillType,
): RivalSkillUseResult {
  switch (skillId) {
    case SkillType.SuperSpeed:
      return applyRivalSuperSpeedSkill(state, rivalIndex);
    case SkillType.PushThrough:
      return applyRivalPushThroughSkill(state, rivalIndex);
    case SkillType.JamSignal:
      return applyRivalJamSignalSkill(state, rivalIndex);
    default:
      return { state, used: false };
  }
}

/**
 * CPUがゲージ満タン時に確率でスキルを1つ発動する。
 * チュートリアル・スタン・ノックバック・ピック中は発動しない。
 */
export function tryUseRivalSkill(
  state: GameState,
  rivalIndex: number,
  opts?: { force?: boolean; skillId?: SkillType },
): RivalSkillUseResult {
  if (state.phase !== 'playing') return { state, used: false };
  const rival = state.rivals[rivalIndex];
  if (!rival) return { state, used: false };
  if (rival.stun > 0 || rival.knockback || rival.isPicking) return { state, used: false };

  const skills = state.rivalSkills[rivalIndex] ?? createInitialSkills();
  if (!opts?.force && !isRivalSkillReady(skills)) return { state, used: false };
  if (!opts?.force && Math.random() >= RIVAL_SKILL_USE_CHANCE) return { state, used: false };

  const skillId = opts?.skillId ?? chooseRivalSkill(state, rivalIndex);
  return applyRivalSkill(state, rivalIndex, skillId);
}
