import { useCallback, useEffect, useState } from 'react';
import {
  Book,
  Target,
  DoorOpen,
  Cpu,
  Hand,
  Swords,
  ArrowRight,
  X,
} from 'lucide-react';
import { Difficulty, DIFFICULTY_PRESETS } from '../game/difficulty';
import {
  MAX_CPU_COUNT,
  MIN_CPU_COUNT,
  PICK_COUNT_OPTIONS,
  LAP_ATTACK_TIME_LIMIT_MS,
  type GameMode,
} from '../game/constants';

interface Props {
  difficulty: Difficulty;
  cpuCount: number;
  pickCount: number;
  mode: GameMode;
  onDifficultyChange: (d: Difficulty) => void;
  onCpuCountChange: (count: number) => void;
  onPickCountChange: (count: number) => void;
  onModeChange: (m: GameMode) => void;
  onStart: () => void;
  onTutorial: () => void;
  onOpenAudioSettings?: () => void;
}

const DIFFICULTIES: Difficulty[] = ['easy', 'normal', 'hard'];
const CPU_COUNTS = Array.from(
  { length: MAX_CPU_COUNT - MIN_CPU_COUNT + 1 },
  (_, i) => MIN_CPU_COUNT + i,
);

const MODES: { id: GameMode; label: string; blurb: string; tip: string }[] = [
  {
    id: 'raceToGoal',
    label: 'クラシック',
    blurb: '全冊集めてゴール先着',
    tip: 'リスト完了後は右端シャッターへ。CPUより先にゴールすれば勝ち。',
  },
  {
    id: 'lapAttack',
    label: 'タイムアタック',
    blurb: `制限${Math.round(LAP_ATTACK_TIME_LIMIT_MS / 1000)}秒で周回勝負`,
    tip: 'リスト完了→左ホームで↑長押し受け取り→またピック。時間切れでスコア集計。',
  },
];

function RulesModal({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="start-rules-backdrop fixed inset-0 z-[60] flex items-center justify-center bg-[#0c1020]/85 p-3 backdrop-blur-sm"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="start-rules-dialog max-h-[min(85vh,520px)] w-[min(520px,96vw)] overflow-y-auto rounded-xl border-2 border-[#3bd4ff]/40 bg-[#121a33] p-4 text-xs text-[#cfe0ff] shadow-[0_0_40px_rgba(59,212,255,0.25)] sm:p-5 sm:text-sm"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="rules-title"
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <p id="rules-title" className="font-bold text-[#ffe46b]">
            ルール
          </p>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[#2a3a5d] bg-[#0c1530] p-1.5 text-[#9fb0d8] transition hover:bg-[#1a2a4d]"
            aria-label="閉じる"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-start gap-2">
            <Target className="mt-0.5 h-4 w-4 shrink-0 text-[#ffe46b]" />
            <p>
              光る<span className="font-bold text-[#ffe46b]">本棚</span>を棚番号の若い順にピック。
              <span className="font-bold">クラシック</span>は全部取ったら右端シャッターへ。
              <span className="font-bold">タイムアタック</span>はホームで受け取り周回。
            </p>
          </div>
          <div className="flex items-start gap-2">
            <Hand className="mt-0.5 h-4 w-4 shrink-0 text-[#3bd4ff]" />
            <p>
              本棚の<strong className="text-[#3bd4ff]">隣</strong>で、
              <span className="font-bold text-[#3bd4ff]">その棚の方向キーを長押し</span>。
              ゲージ満タン（約2秒）で1冊。離すとキャンセル。ホーム受け取りも↑長押し。
            </p>
          </div>
          <div className="flex items-start gap-2">
            <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-[#9fb0d8]" />
            <p>
              床の矢印が<span className="font-bold">順路</span>。スキルは常時3種（PC: 1爆走 / 2威圧 / 3電波）。
              バナナの皮・濡れ床に注意。試合中に<strong className="text-[#ffe46b]">フィーバー</strong>でピック加速あり。
            </p>
          </div>
          <div className="flex items-start gap-2">
            <Swords className="mt-0.5 h-4 w-4 shrink-0 text-[#ff5a5a]" />
            <p>
              ぶつかると<span className="font-bold text-[#ff5a5a]">逆走側はバック</span>、
              順方向からは<span className="font-bold">押された側が1マス押し出される</span>。
            </p>
          </div>
          <div className="flex items-start gap-2">
            <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-[#ff8c42]" />
            <p>
              CPUも同じルールで競争（スキルも使う）。次の本は<span className="font-bold">表示されない</span>
              （進捗バーだけ見える）。
            </p>
          </div>
          <div className="flex items-start gap-2">
            <DoorOpen className="mt-0.5 h-4 w-4 shrink-0 text-[#ffe46b]" />
            <p>
              クラシックは先ゴールで<span className="font-bold text-[#ffe46b]">クリア</span>。
              タイムアタックは時間切れでスコア勝負。
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function StartScreen({
  difficulty,
  cpuCount,
  pickCount,
  mode,
  onDifficultyChange,
  onCpuCountChange,
  onPickCountChange,
  onModeChange,
  onStart,
  onTutorial,
  onOpenAudioSettings,
}: Props) {
  const [rulesOpen, setRulesOpen] = useState(false);
  const closeRules = useCallback(() => setRulesOpen(false), []);
  const preset = DIFFICULTY_PRESETS[difficulty];
  const activeMode = MODES.find((m) => m.id === mode) ?? MODES[0];

  return (
    <>
      <div className="start-screen fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#0c1020]/92 backdrop-blur-sm">
        <div className="start-screen-inner mx-auto flex h-full w-full max-w-[920px] flex-col px-3 py-2 sm:px-4 sm:py-3">
          {/* Header */}
          <div className="start-screen-header flex shrink-0 items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <Book className="start-screen-logo h-7 w-7 shrink-0 text-[#3bd4ff] sm:h-10 sm:w-10" />
                <h1 className="start-screen-title font-black leading-none tracking-tight">
                  <span className="text-[#ffe46b]">LIBRARY</span>{' '}
                  <span className="text-[#e8ecff]">PICKER</span>
                </h1>
              </div>
              <p className="start-screen-sub mt-0.5 truncate text-[9px] text-[#9fb0d8] sm:text-xs">
                図書館倉庫ピッキング・レース / 1人 vs CPU（最大{MAX_CPU_COUNT}人）
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              className="shrink-0 rounded-lg border border-[#2a3a5d] bg-[#0c1530] px-2 py-1 text-[9px] font-bold text-[#9fb0d8] transition hover:border-[#3bd4ff]/50 hover:text-[#e8ecff] sm:px-3 sm:py-1.5 sm:text-xs"
            >
              ルール
            </button>
          </div>

          {/* Scrollable options — prevents overlap on short landscape phones */}
          <div className="start-screen-body mt-2 min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <div className="start-screen-options grid grid-cols-1 gap-2 sm:gap-3 lg:grid-cols-2">
              {/* Mode */}
              <div className="start-panel rounded-xl border border-[#2a3a5d] bg-[#0c1530] p-2 sm:p-3">
                <p className="mb-1.5 text-[10px] font-bold text-[#cfe0ff] sm:text-xs">モード</p>
                <div className="grid grid-cols-2 gap-1 sm:gap-1.5">
                  {MODES.map((m) => {
                    const active = m.id === mode;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onModeChange(m.id)}
                        className={`rounded-md border px-1.5 py-1.5 text-left transition sm:py-2 ${
                          active
                            ? 'border-[#ffd93d] bg-[#ffd93d]/15 text-[#ffd93d]'
                            : 'border-[#2a3a5d] bg-[#121a33] text-[#9fb0d8] hover:border-[#3a4a6d]'
                        }`}
                      >
                        <span className="block text-[9px] font-black leading-tight sm:text-[11px]">
                          {m.label}
                        </span>
                        <span className="mt-0.5 block text-[8px] leading-snug text-[#9fb0d8] sm:text-[9px]">
                          {m.blurb}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="start-panel-hint mt-1.5 text-[9px] leading-snug text-[#ffe46b]/90 sm:text-[10px]">
                  {activeMode.tip}
                </p>
              </div>

              {/* Difficulty */}
              <div className="start-panel rounded-xl border border-[#2a3a5d] bg-[#0c1530] p-2 sm:p-3">
                <p className="mb-1.5 text-[10px] font-bold text-[#cfe0ff] sm:text-xs">CPU難易度</p>
                <div className="grid grid-cols-3 gap-1 sm:gap-1.5">
                  {DIFFICULTIES.map((d) => {
                    const p = DIFFICULTY_PRESETS[d];
                    const active = d === difficulty;
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => onDifficultyChange(d)}
                        className={`rounded-md border px-1 py-1.5 text-center transition sm:py-2 ${
                          active
                            ? 'border-[#3bd4ff] bg-[#3bd4ff]/15 text-[#3bd4ff]'
                            : 'border-[#2a3a5d] bg-[#121a33] text-[#9fb0d8] hover:border-[#3a4a6d]'
                        }`}
                      >
                        <span
                          className="block text-[7px] font-black leading-tight sm:text-[10px]"
                          style={{ fontFamily: '"Press Start 2P", monospace' }}
                        >
                          {p.label}
                        </span>
                        <span className="mt-0.5 block text-[9px] font-bold sm:text-[10px]">
                          {p.shortLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="start-panel-hint mt-1.5 text-[9px] leading-snug text-[#9fb0d8] sm:text-[10px]">
                  {preset.description}
                </p>
              </div>

              {/* CPU count */}
              <div className="start-panel rounded-xl border border-[#2a3a5d] bg-[#0c1530] p-2 sm:p-3">
                <p className="mb-1.5 text-[10px] font-bold text-[#cfe0ff] sm:text-xs">CPU人数</p>
                <div className="grid grid-cols-7 gap-1">
                  {CPU_COUNTS.map((n) => {
                    const active = n === cpuCount;
                    return (
                      <button
                        key={n}
                        type="button"
                        onClick={() => onCpuCountChange(n)}
                        className={`rounded-md border px-0.5 py-1.5 text-center transition sm:px-1 sm:py-2 ${
                          active
                            ? 'border-[#ff8c42] bg-[#ff8c42]/15 text-[#ff8c42]'
                            : 'border-[#2a3a5d] bg-[#121a33] text-[#9fb0d8] hover:border-[#3a4a6d]'
                        }`}
                      >
                        <span
                          className="block text-[9px] font-black leading-tight sm:text-[10px]"
                          style={{ fontFamily: '"Press Start 2P", monospace' }}
                        >
                          {n}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="start-panel-hint mt-1.5 text-[9px] leading-snug text-[#9fb0d8] sm:text-[10px]">
                  プレイヤー1体 + CPU{cpuCount}体
                </p>
              </div>

              {/* Pick count */}
              <div className="start-panel rounded-xl border border-[#2a3a5d] bg-[#0c1530] p-2 sm:p-3">
                <p className="mb-1.5 text-[10px] font-bold text-[#cfe0ff] sm:text-xs">
                  ピッキング点数
                </p>
                <div className="grid grid-cols-6 gap-1">
                  {PICK_COUNT_OPTIONS.map((n) => {
                    const active = n === pickCount;
                    return (
                      <button
                        key={n}
                        type="button"
                        onClick={() => onPickCountChange(n)}
                        className={`rounded-md border px-0.5 py-1.5 text-center transition sm:px-1 sm:py-2 ${
                          active
                            ? 'border-[#3bd4ff] bg-[#3bd4ff]/15 text-[#3bd4ff]'
                            : 'border-[#2a3a5d] bg-[#121a33] text-[#9fb0d8] hover:border-[#3a4a6d]'
                        }`}
                      >
                        <span
                          className="block text-[9px] font-black leading-tight sm:text-[10px]"
                          style={{ fontFamily: '"Press Start 2P", monospace' }}
                        >
                          {n}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="start-panel-hint mt-1.5 text-[9px] leading-snug text-[#9fb0d8] sm:text-[10px]">
                  {mode === 'lapAttack'
                    ? `1周あたり${pickCount}点 → ホームで受け取り`
                    : `${pickCount}点ピックでゴール解放`}
                </p>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="start-screen-footer mt-2 flex w-full shrink-0 flex-col items-stretch gap-1.5 sm:items-center sm:gap-2">
            <p className="start-screen-controls text-center text-[8px] leading-snug text-[#5a6a8d] sm:text-[10px]">
              移動: 矢印/WASD or Dパッド · スキル: 1/2/3 or 右ボタン · ピックは棚方向を長押し
              {mode === 'lapAttack' ? ' · ホーム受け取りは↑長押し' : ''}
            </p>
            <div className="start-screen-actions grid w-full grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] gap-2 sm:max-w-[480px]">
              {onOpenAudioSettings && (
                <button
                  type="button"
                  onClick={onOpenAudioSettings}
                  className="rounded-lg border border-[#2a3a5d] bg-[#121a33] px-2.5 py-2 text-[9px] text-[#9fb0d8] transition hover:border-[#3bd4ff]/40 hover:text-[#3bd4ff] sm:px-3 sm:text-[10px]"
                >
                  <span className="start-action-short">音</span>
                  <span className="start-action-long">サウンド</span>
                </button>
              )}
              <button
                type="button"
                onClick={onTutorial}
                className="start-screen-action-btn rounded-lg border border-[#ffe46b]/50 bg-[#ffe46b]/10 px-2 py-2 font-black text-[#ffe46b] transition hover:bg-[#ffe46b]/20"
              >
                <span className="start-action-short">練習</span>
                <span className="start-action-long">チュートリアル</span>
              </button>
              <button
                type="button"
                onClick={onStart}
                className="start-screen-action-btn rounded-lg bg-[#3bd4ff] px-2 py-2 font-black text-[#0c1020] shadow-[0_0_20px_rgba(59,212,255,0.5)] transition hover:bg-[#5fdfff]"
              >
                スタート
              </button>
            </div>
          </div>
        </div>
      </div>

      {rulesOpen && <RulesModal onClose={closeRules} />}
    </>
  );
}
