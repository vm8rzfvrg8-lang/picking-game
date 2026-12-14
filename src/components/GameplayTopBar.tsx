import { Clock, RotateCcw, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import type { GameMode } from '../game/constants';

interface Props {
  elapsedMs: number;
  mode?: GameMode;
  raceTimeRemainingMs?: number;
  lapCount?: number;
  feverRemainingMs?: number;
  muted: boolean;
  onToggleMute: () => void;
  onOpenAudioSettings: () => void;
  onReset: () => void;
}

export function GameplayTopBar({
  elapsedMs,
  mode,
  raceTimeRemainingMs,
  lapCount,
  feverRemainingMs = 0,
  muted,
  onToggleMute,
  onOpenAudioSettings,
  onReset,
}: Props) {
  const isLapAttack = mode === 'lapAttack';
  const remainingSeconds = Math.max(0, (raceTimeRemainingMs ?? 0) / 1000);
  const seconds = isLapAttack ? remainingSeconds.toFixed(1) : (elapsedMs / 1000).toFixed(1);
  const timeLow = isLapAttack && remainingSeconds <= 10;
  const feverOn = feverRemainingMs > 0;

  return (
    <div className="game-system-bar">
      <div
        className={`flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] backdrop-blur-sm ${
          timeLow
            ? 'border-[#ff5a5a]/70 bg-[#3a0f0f]/90 text-[#ff8a8a]'
            : 'border-[#2a3a5d]/60 bg-[#0c1530]/90 text-[#9fb0d8]'
        }`}
      >
        <Clock className="h-3 w-3 shrink-0" />
        <span className="font-mono font-bold tabular-nums">{seconds}s</span>
      </div>
      {isLapAttack && (
        <div className="flex items-center gap-1 rounded-md border border-[#ffd93d]/50 bg-[#3a2f0c]/90 px-1.5 py-0.5 text-[10px] font-bold text-[#ffd93d] backdrop-blur-sm">
          周回 {(lapCount ?? 0) + 1}
        </div>
      )}
      {feverOn && (
        <div className="flex items-center gap-1 rounded-md border border-[#ff8c00]/70 bg-[#3a2008]/95 px-1.5 py-0.5 text-[10px] font-black text-[#ffb040] backdrop-blur-sm animate-pulse">
          FEVER
        </div>
      )}
      <button
        type="button"
        onClick={onOpenAudioSettings}
        className="rounded-md border border-[#2a3a5d]/80 bg-[#0c1530]/90 p-1 text-[#9fb0d8] backdrop-blur-sm transition hover:bg-[#1a2a4d]"
        aria-label="サウンド設定"
      >
        <SlidersHorizontal className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={onToggleMute}
        className="rounded-md border border-[#2a3a5d]/80 bg-[#0c1530]/90 p-1 text-[#9fb0d8] backdrop-blur-sm transition hover:bg-[#1a2a4d]"
        aria-label="mute"
      >
        {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
      </button>
      <button
        type="button"
        onClick={onReset}
        className="rounded-md border border-[#2a3a5d]/80 bg-[#0c1530]/90 p-1 text-[#9fb0d8] backdrop-blur-sm transition hover:bg-[#1a2a4d]"
        aria-label="リセット"
      >
        <RotateCcw className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
