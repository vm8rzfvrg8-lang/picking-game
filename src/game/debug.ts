/**
 * デバッグ専用ユーティリティ。
 * 相打ちクラッシュ（SKILL_ACTIVE同士の衝突）演出をテストするための一時的な機能。
 * 本番リリース時にはこのファイルおよび呼び出し箇所を削除してよい。
 */
import type { GameState } from './constants';
import { SKILL_DEFINITIONS, SkillType } from './skills';

export interface DebugForceRivalSkillResult {
  state: GameState;
  /** 強制発動させたCPUのID（rivalSkillBurstsのキー等、演出の紐付けに使用）。 */
  rivalId: number;
  /** 強制発動させたCPUの座標（デバッグ演出の表示位置に使用）。 */
  rivalX: number;
  rivalY: number;
}

/**
 * プレイヤーに最も近いCPU（ライバル）の覇道威圧（PushThrough）スキルを強制発動する。
 * CPUは通常自発的にスキルを使わないため、テスト目的でSKILL_ACTIVE状態を作り出す。
 */
export function debugForceNearestRivalSkill(state: GameState): DebugForceRivalSkillResult | null {
  if (state.rivals.length === 0) return null;

  let nearestIndex = 0;
  let nearestDistSq = Infinity;
  state.rivals.forEach((rival, i) => {
    const dx = rival.x - state.player.x;
    const dy = rival.y - state.player.y;
    const distSq = dx * dx + dy * dy;
    if (distSq < nearestDistSq) {
      nearestDistSq = distSq;
      nearestIndex = i;
    }
  });

  const def = SKILL_DEFINITIONS[SkillType.PushThrough];
  const rivalSkills = [...state.rivalSkills];
  rivalSkills[nearestIndex] = {
    gaugeMs: 0,
    activeId: SkillType.PushThrough,
    activeRemainingMs: def.durationMs,
  };

  const rival = state.rivals[nearestIndex];
  return {
    state: { ...state, rivalSkills, version: state.version + 1 },
    rivalId: rival.id,
    rivalX: rival.x,
    rivalY: rival.y,
  };
}
