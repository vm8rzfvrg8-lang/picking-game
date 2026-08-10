import type { GameState, RivalEntity } from './constants';
import { isMusouRunning, isPushThroughActive, type SkillState } from './skills';

/**
 * 高レベルの戦闘ステート。GameState には直接持たせず、既存のフラグ
 * （isPicking / musouRunPath / skills.activeId など）から都度導出する。
 *
 * 優先順位: SkillActive > Picking > Normal
 * （無双疾走・覇道威圧の発動中はピッキング操作自体が起きない設計のため、
 *   実際には SkillActive と Picking が同時に真になることはない）
 */
export enum PlayerState {
  Normal = 'normal',
  Picking = 'picking',
  SkillActive = 'skillActive',
}

/** 衝突（ヒット）の攻撃属性。既存の GameEvent 'collision' に任意で付与する分類タグ。 */
export enum HitType {
  Bump = 'bump',
  Skill = 'skill',
  Trap = 'trap',
}

function combatStateFrom(isPicking: boolean, skillActive: boolean): PlayerState {
  if (skillActive) return PlayerState.SkillActive;
  if (isPicking) return PlayerState.Picking;
  return PlayerState.Normal;
}

/** プレイヤーの現在の戦闘ステート（無双疾走・覇道威圧の発動中は SkillActive）。 */
export function getPlayerCombatState(state: GameState): PlayerState {
  return combatStateFrom(
    state.isPicking,
    isMusouRunning(state) || isPushThroughActive(state.skills),
  );
}

/**
 * CPUの現在の戦闘ステート。
 * 現状CPUは自発的にスキルを使用しない（AIがuseSkillを呼ばない）ため
 * SkillActive になることは実質無いが、将来CPUがスキルを使う拡張に
 * 備えて汎用的に判定できるようにしておく。
 */
export function getRivalCombatState(rival: RivalEntity, skills: SkillState): PlayerState {
  return combatStateFrom(rival.isPicking, isPushThroughActive(skills));
}
