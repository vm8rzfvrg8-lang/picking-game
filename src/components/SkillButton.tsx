import type { CSSProperties } from 'react';
import { Shield, WifiOff, Zap } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { GameState } from '../game/constants';
import {
  getActiveSkillDuration,
  getSkillDefinition,
  getSkillGaugeRatio,
  isSkillEffectActive,
  isSkillEffectActiveFor,
  isSkillReady,
  SkillType,
  type PlayerSkillsState,
} from '../game/skills';

interface Props {
  skill: SkillType;
  skills: PlayerSkillsState;
  game?: GameState;
  onUse: () => void;
  /** Canvas外・右下ドック配置（コンパクト） */
  docked?: boolean;
}

const SKILL_ICONS: Record<SkillType, LucideIcon> = {
  [SkillType.SuperSpeed]: Zap,
  [SkillType.PushThrough]: Shield,
  [SkillType.JamSignal]: WifiOff,
};

const SKILL_RGB: Record<SkillType, string> = {
  [SkillType.SuperSpeed]: '59,212,255',
  [SkillType.PushThrough]: '255,90,90',
  [SkillType.JamSignal]: '160,106,255',
};

/** 文字の色（薄い同系色＝視認性）と縁取りの色（濃い同系色＝ボタンの世界観に馴染ませる）。黒縁取りだとデザインと合わないため同系色でまとめる。 */
const SKILL_TEXT: Record<SkillType, { light: string; dark: string }> = {
  [SkillType.SuperSpeed]: { light: '214,248,255', dark: '6,55,72' },
  [SkillType.PushThrough]: { light: '255,214,210', dark: '95,10,10' },
  [SkillType.JamSignal]: { light: '230,214,255', dark: '42,14,92' },
};

/**
 * ボタンの見た目状態。
 * - charging: 自分のゲージが溜まっている最中
 * - ready: 自分のゲージが満タンで、今すぐ発動できる
 * - active: 自分自身が今まさに発動中（最も派手に光らせる）
 * - waiting: 他のスキルが発動中のため、ゲージが満タンでも使えない
 */
type ButtonVisual = 'charging' | 'ready' | 'active' | 'waiting';

const ACTION_LABEL: Record<SkillType, string> = {
  [SkillType.SuperSpeed]: '爆走中!',
  [SkillType.PushThrough]: '威圧中!',
  [SkillType.JamSignal]: '電波中!',
};

// 丸ボタンに立体感を出すためのベベル（内側ハイライト＋内側シャドウ）＋外側の浮き上がり影。
const BEVEL = 'inset 0 1.5px 2px rgba(255,255,255,0.3), inset 0 -3px 5px rgba(0,0,0,0.45), 0 3px 6px rgba(0,0,0,0.5)';

export function SkillButton({ skill, skills, game, onUse, docked = false }: Props) {
  const def = getSkillDefinition(skill);
  const rgb = SKILL_RGB[skill];
  const Icon = SKILL_ICONS[skill];

  const activeSelf = isSkillEffectActiveFor(skill, skills, game);
  const blockedByOther = !activeSelf && isSkillEffectActive(skills, game);
  const ready = isSkillReady(skill, skills, game);
  const visual: ButtonVisual = activeSelf ? 'active' : blockedByOther ? 'waiting' : ready ? 'ready' : 'charging';

  const gaugeRatio = getSkillGaugeRatio(skill, skills);
  const disabled = !ready;
  const activeDuration = getActiveSkillDuration(skills);
  const activeProgress =
    activeSelf && activeDuration > 0 ? 1 - skills.activeRemainingMs / activeDuration : 0;

  const labelText =
    visual === 'waiting'
      ? 'WAIT'
      : visual === 'active'
        ? ACTION_LABEL[skill]
        : visual === 'ready'
          ? 'READY!'
          : def.shortLabel;

  const btnSize = docked ? 'h-14 w-14 sm:h-16 sm:w-16' : 'h-[4.5rem] w-[4.5rem] sm:h-20 sm:w-20';
  const iconSize = docked ? 'h-5 w-5 sm:h-5 sm:w-5' : 'h-7 w-7 sm:h-8 sm:w-8';
  const labelSize = docked ? 'text-[7px] sm:text-[8px]' : 'text-[9px] sm:text-[10px]';

  let background: string;
  let borderColor: string;
  let boxShadow: string;
  let iconClass: string;

  switch (visual) {
    case 'active':
      // 発動中は最も派手に光らせる（充電中より明るく・グローも一番強い）。
      background = `rgba(${rgb},0.7)`;
      borderColor = `rgba(${rgb},1)`;
      boxShadow = `${BEVEL}, 0 0 22px rgba(${rgb},0.9), 0 0 40px rgba(${rgb},0.5)`;
      iconClass = 'opacity-100';
      break;
    case 'ready':
      background = `rgba(${rgb},0.55)`;
      borderColor = `rgba(${rgb},0.95)`;
      boxShadow = `${BEVEL}, 0 0 16px rgba(${rgb},0.75)`;
      iconClass = 'opacity-100';
      break;
    case 'waiting':
      // 他のスキルが発動中で使えない状態。充電中と混同しないよう明確にグレーアウト＋WAIT表示。
      background = 'rgba(70,75,90,0.7)';
      borderColor = 'rgba(255,255,255,0.25)';
      boxShadow = BEVEL;
      iconClass = 'opacity-40';
      break;
    default:
      // charging: 以前より濃いめの色を乗せ、立体的なベベルで「押せそうなボタン」感を出す。
      background = `rgba(${rgb},0.5)`;
      borderColor = `rgba(${rgb},0.7)`;
      boxShadow = `${BEVEL}, 0 0 8px rgba(${rgb},0.35)`;
      iconClass = 'opacity-95';
  }

  const buttonStyle: CSSProperties = {
    touchAction: 'manipulation',
    background,
    borderColor,
    boxShadow,
  };

  // 文字は薄い同系色で塗り、縁取り・影は濃い同系色にすることで、視認性を保ちつつボタンの色味に馴染ませる（黒縁取りだと浮いて見えるため）。
  const textTint = visual === 'waiting' ? { light: '235,236,242', dark: '30,32,40' } : SKILL_TEXT[skill];
  const labelStyle: CSSProperties = {
    fontFamily: '"Press Start 2P", monospace',
    color: `rgb(${textTint.light})`,
    textShadow: `0 1px 0 rgba(${textTint.dark},0.95), 0.5px 0 0 rgba(${textTint.dark},0.9), -0.5px 0 0 rgba(${textTint.dark},0.9), 0 0 3px rgba(${textTint.dark},0.6)`,
  };

  return (
    <div className={`skill-button flex flex-col items-center ${docked ? 'skill-button--docked' : 'gap-1.5'}`}>
      <button
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          if (disabled) return;
          onUse();
        }}
        disabled={disabled}
        aria-label={`スキル：${def.label}（ゲージ ${Math.round(gaugeRatio * 100)}%）`}
        className={`relative flex ${btnSize} flex-col items-center justify-center overflow-hidden rounded-full border-2 select-none transition-colors duration-150 ${
          disabled ? 'cursor-not-allowed' : 'active:scale-95'
        } ${visual === 'active' ? 'animate-pulse' : ''}`}
        style={buttonStyle}
        onClick={(e) => {
          e.preventDefault();
          if (disabled) return;
          onUse();
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {(visual === 'charging' || visual === 'ready') && (
          <svg
            className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
            viewBox="0 0 80 80"
            aria-hidden
          >
            {/* トラックはボタン背景に馴染む暗い溝、ゲージ本体は黄色でボタンの色味に関わらずくっきり見えるようにする。 */}
            <circle cx="40" cy="40" r="36" fill="none" stroke="rgba(0,0,0,0.4)" strokeWidth="4" />
            <circle
              cx="40"
              cy="40"
              r="36"
              fill="none"
              stroke="#ffd93d"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeDasharray={`${2 * Math.PI * 36}`}
              strokeDashoffset={`${2 * Math.PI * 36 * (1 - gaugeRatio)}`}
              style={{ filter: 'drop-shadow(0 0 3px rgba(255,200,60,0.85))' }}
            />
          </svg>
        )}

        {visual === 'active' && activeDuration > 0 && (
          <svg
            className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
            viewBox="0 0 80 80"
            aria-hidden
          >
            <circle cx="40" cy="40" r="36" fill="none" stroke="rgba(255,228,107,0.25)" strokeWidth="3" />
            <circle
              cx="40"
              cy="40"
              r="36"
              fill="none"
              stroke="#ffe46b"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeDasharray={`${2 * Math.PI * 36}`}
              strokeDashoffset={`${2 * Math.PI * 36 * (1 - activeProgress)}`}
            />
          </svg>
        )}

        <Icon className={`relative z-10 ${iconSize} ${iconClass} text-white`} />
        <span
          className={`relative z-10 mt-0.5 max-w-[3.5rem] truncate font-black ${labelSize}`}
          style={labelStyle}
        >
          {labelText}
        </span>
      </button>
    </div>
  );
}
