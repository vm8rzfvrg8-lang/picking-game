import type { Direction } from './constants';
import type { SkillType } from './skills';
import type { HitType } from './combat';

export type GameEvent =
  | { type: 'move'; who: 'player' | 'rival'; fromX: number; fromY: number; dir: Direction }
  | { type: 'bump'; who: 'player' | 'rival' }
  | { type: 'pickStart'; who: 'player' | 'rival' }
  | { type: 'pickProgress'; who: 'player' | 'rival'; progress: number }
  | { type: 'pickDone'; who: 'player' | 'rival'; index: number; entityId?: number }
  | { type: 'pickCombo'; combo: number; tier: number }
  | { type: 'pickCancel'; who: 'player' | 'rival' }
  | {
      type: 'collision';
      involvesPlayer: boolean;
      playerKnockedBack: boolean;
      rivalKnockedBack: boolean;
      playerWrongWay: boolean;
      rivalWrongWay: boolean;
      playerPushed: boolean;
      rivalPushed: boolean;
      knockbackSeedA: number;
      knockbackSeedB: number;
      /** 攻撃属性の分類（未設定 = 通常のBUMP扱い）。 */
      hitType?: HitType;
      /** 両者SKILL_ACTIVE同士の相打ちクラッシュ（大演出トリガー）。 */
      crash?: boolean;
    }
  | { type: 'skillUsed'; skill: SkillType; who?: 'player' | 'rival'; rivalId?: number }
  /** 両者SKILL_ACTIVE同士の相打ちクラッシュ発生位置。カメラシェイク/ヒットストップ/スパークのトリガー用。 */
  | { type: 'skillClash'; x: number; y: number }
  | { type: 'yield'; who: 'player' | 'rival' }
  | { type: 'win' }
  | { type: 'lose' }
  | {
      type: 'knockback';
      who: 'player' | 'rival';
      rivalId?: number;
      x: number;
      y: number;
      dirX: number;
      dirY: number;
      force: number;
      durationMs: number;
      seed: number;
      isAirborne: boolean;
      /** Random outer-ring launch (大悲鳴 SE). */
      randomLaunch?: boolean;
    }
  | {
      type: 'knockbackWallHit';
      who: 'player' | 'rival';
      rivalId?: number;
      x: number;
      y: number;
    }
  | {
      type: 'trapTriggered';
      kind: 'bananaPeel' | 'wetFloor';
      x: number;
      y: number;
      who: 'player' | 'rival';
      rivalId?: number;
      seed: number;
    }
  | { type: 'feverStart' }
  | { type: 'feverEnd' }
  | { type: 'musouStep'; x: number; y: number }
  | { type: 'musouComplete'; x: number; y: number }
  | { type: 'jamSignal'; x: number; y: number; radius: number }
  /** 「大きい」空中ノックバック（波動威圧/無双着地衝撃波/相打ちクラッシュ）が着地した瞬間。 */
  | { type: 'airborneLanding'; who: 'player' | 'rival'; rivalId?: number; x: number; y: number }
  /** モードA（周回制）: 制限時間が0になった瞬間。 */
  | { type: 'timeUp' }
  /** モードA（周回制）: 受付で納品書を更新し、次の周回へ進んだ瞬間。演出/SEフックのプレースホルダー。 */
  | { type: 'lapComplete'; lap: number };

export interface StepResult {
  state: import('./constants').GameState;
  events: GameEvent[];
}
