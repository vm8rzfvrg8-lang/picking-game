import type { CSSProperties } from 'react';
import { Shield, WifiOff, Zap } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { GameState } from '../game/constants';
import {
  getActiveSkillDuration,
  getSkillDefinition,
  getSkillGaugeRatio,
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

const SKILL_THEME: Record<
  SkillType,
  { rgb: string; ready: string; fill: string; glow: string }
> = {
  [SkillType.SuperSpeed]: {
    rgb: '59,212,255',
    ready: 'border-[#3bd4ff] text-[#3bd4ff]',
    fill: 'bg-[#3bd4ff]',
    glow: 'bg-[#3bd4ff]/25',
  },
  [SkillType.PushThrough]: {
    rgb: '255,90,90',
    ready: 'border-[#ff5a5a] text-[#ff8a80]',
    fill: 'bg-[#ff5a5a]',
    glow: 'bg-[#ff5a5a]/25',
  },
  [SkillType.JamSignal]: {
    rgb: '160,106,255',
    ready: 'border-[#a06aff] text-[#c89bff]',
    fill: 'bg-[#a06aff]',
    glow: 'bg-[#a06aff]/25',
  },
};

export function SkillButton({ skill, skills, game, onUse, docked = false }: Props) {
  const def = getSkillDefinition(skill);
  const theme = SKILL_THEME[skill];
  const Icon = SKILL_ICONS[skill];
  const active = isSkillEffectActiveFor(skill, skills, game);
  const ready = isSkillReady(skill, skills, game);
  const gaugeRatio = getSkillGaugeRatio(skill, skills);
  const disabled = !ready;
  const activeDuration = getActiveSkillDuration(skills);
  const activeProgress =
    active && activeDuration > 0 ? 1 - skills.activeRemainingMs / activeDuration : 0;

  const statusText = active
    ? skill === SkillType.SuperSpeed
      ? '疾走中!'
      : skill === SkillType.PushThrough
        ? '威圧中!'
        : '発動!'
    : ready
      ? 'READY!'
      : '';

  const btnSize = docked ? 'h-14 w-14 sm:h-16 sm:w-16' : 'h-[4.5rem] w-[4.5rem] sm:h-20 sm:w-20';
  const iconSize = docked ? 'h-5 w-5 sm:h-5 sm:w-5' : 'h-7 w-7 sm:h-8 sm:w-8';
  const labelSize = docked ? 'text-[6px] sm:text-[7px]' : 'text-[8px] sm:text-[9px]';

  // 円の中に常時ほんのり色を乗せ、READY時はふちの発光を強くして「使えるボタン」として目立たせる。
  const restGlow = `0 0 8px rgba(${theme.rgb},0.25), inset 0 0 10px rgba(${theme.rgb},0.12)`;
  const readyGlow = `0 0 18px rgba(${theme.rgb},0.65), inset 0 0 14px rgba(${theme.rgb},0.28)`;
  const buttonStyle: CSSProperties = {
    touchAction: 'manipulation',
    background: `rgba(${theme.rgb},${ready ? 0.16 : 0.08})`,
    boxShadow: ready ? readyGlow : restGlow,
  };

  return (
    <div className={`skill-button flex flex-col items-center ${docked ? 'skill-button--docked gap-0.5' : 'gap-1.5'}`}>
      <button
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          if (disabled) return;
          onUse();
        }}
        disabled={disabled}
        aria-label={`スキル：${def.label}（ゲージ ${Math.round(gaugeRatio * 100)}%）`}
        className={`relative flex ${btnSize} flex-col items-center justify-center overflow-hidden rounded-full border-2 select-none transition ${
          ready
            ? `${theme.ready} active:scale-95`
            : 'cursor-not-allowed border-white/15 text-white/45'
        } ${active ? 'animate-pulse' : ''}`}
        style={buttonStyle}
        onClick={(e) => {
          e.preventDefault();
          if (disabled) return;
          onUse();
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {!active && (
          <svg
            className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
            viewBox="0 0 80 80"
            aria-hidden
          >
            <circle
              cx="40"
              cy="40"
              r="36"
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="3"
            />
            <circle
              cx="40"
              cy="40"
              r="36"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray={`${2 * Math.PI * 36}`}
              strokeDashoffset={`${2 * Math.PI * 36 * (1 - gaugeRatio)}`}
              opacity={ready ? 1 : 0.7}
            />
          </svg>
        )}

        {active && activeDuration > 0 && (
          <svg
            className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
            viewBox="0 0 80 80"
            aria-hidden
          >
            <circle
              cx="40"
              cy="40"
              r="36"
              fill="none"
              stroke="rgba(255,228,107,0.2)"
              strokeWidth="3"
            />
            <circle
              cx="40"
              cy="40"
              r="36"
              fill="none"
              stroke="#ffe46b"
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray={`${2 * Math.PI * 36}`}
              strokeDashoffset={`${2 * Math.PI * 36 * (1 - activeProgress)}`}
            />
          </svg>
        )}

        <Icon className={`relative z-10 ${iconSize} ${ready ? '' : 'opacity-60'}`} />
        <span
          className={`relative z-10 mt-0.5 max-w-[3.5rem] truncate font-black ${labelSize}`}
          style={{ fontFamily: '"Press Start 2P", monospace' }}
        >
          {def.label}
        </span>
      </button>

      {!docked && (
        <div className="w-[4.5rem] sm:w-20">
          <div className="h-1.5 overflow-hidden rounded-full bg-[#1a2a4d]">
            <div
              className={`h-full rounded-full transition-[width] duration-100 ${
                ready ? theme.fill : active ? 'bg-[#ffe46b]' : theme.fill
              }`}
              style={{ width: `${active && activeDuration > 0 ? activeProgress * 100 : gaugeRatio * 100}%` }}
            />
          </div>
          <p className="mt-1 text-center text-[10px] font-bold text-[#9fb0d8]">{statusText}</p>
        </div>
      )}
      {docked && (ready || active) && (
        <p className="max-w-[3.5rem] truncate text-center text-[7px] font-bold text-[#9fb0d8]">
          {ready ? 'READY' : 'ON'}
        </p>
      )}
    </div>
  );
}
