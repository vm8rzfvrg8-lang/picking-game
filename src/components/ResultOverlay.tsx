import { RotateCcw } from 'lucide-react';
import type { GameState } from '../game/constants';
import { computeLapAttackScore } from '../game/engine';
import {
  computePlayerRank,
  computeTotalCoins,
  formatRankLabel,
} from '../game/result';
import { useCountUp } from '../hooks/useCountUp';

interface Props {
  game: GameState;
  onRestart: () => void;
}

const CELEBRATION_SPARKS = 24;

function raceFlavor(won: boolean, rank: number, nearMiss: number, maxCombo: number): string {
  if (won && rank === 1) {
    if (maxCombo >= 5) return 'コンボが決まった一日でした。倉庫の神。';
    return '本日の最速ワーカー認定です。お疲れさまです。';
  }
  if (won) return 'ゴール到達。着順は伸びしろ、ということで。';
  if (nearMiss >= 8) return 'ヒヤリハット多めの激闘でした。明日は足元注意。';
  if (rank <= 3) return '惜しい着順。もう一周、気合でどうでしょう。';
  return '本日の作業はここまで。再挑戦は自由です。';
}

function lapFlavor(laps: number, picks: number, nearMiss: number): string {
  if (laps >= 3) return '周回マシン認定。納品書のインクが乾く暇がありません。';
  if (laps >= 2) return '2周以上は立派です。足腰、大丈夫ですか。';
  if (picks >= 15) return 'ピック数は上出来。次はもう一周伸ばしましょう。';
  if (nearMiss >= 6) return '転びつつも頑張った記録です。濡れ床に注意を。';
  return 'タイムアップ。短いシフトでしたが、またどうぞ。';
}

export function ResultOverlay({ game, onRestart }: Props) {
  if (game.phase === 'timeUp') {
    return <LapAttackResult game={game} onRestart={onRestart} />;
  }
  return <RaceResult game={game} onRestart={onRestart} />;
}

function RaceResult({ game, onRestart }: Props) {
  const won = game.phase === 'won';
  const rank = computePlayerRank(game);
  const isFirst = rank === 1;
  const maxCombo = game.maxPickCombo;
  const totalCoins = computeTotalCoins(rank, maxCombo);

  const active = game.phase === 'won' || game.phase === 'lost';

  const comboDisplay = useCountUp(maxCombo, active, 680, 320);
  const coinsDisplay = useCountUp(totalCoins, active, 900, 820);

  const rankColor = isFirst
    ? 'var(--color-caution-yellow)'
    : won
      ? 'var(--color-ui-blue)'
      : 'var(--color-glow-red)';

  const flavor = raceFlavor(won, rank, game.playerNearMissCount, maxCombo);

  return (
    <div className="result-overlay" role="dialog" aria-modal="true" aria-labelledby="result-title">
      {isFirst && won && (
        <div className="result-celebration" aria-hidden>
          {Array.from({ length: CELEBRATION_SPARKS }, (_, i) => (
            <span key={i} className="result-celebration-particle" style={{ ['--p-i' as string]: i }} />
          ))}
        </div>
      )}

      <div className="result-dialog">
        <header className="result-header">
          <p className="result-report-label">本日の作業実績報告書</p>
          <p id="result-title" className="result-title" style={{ color: rankColor }}>
            {won ? 'GOAL!' : 'RACE OVER'}
          </p>
          <p className="result-flavor">{flavor}</p>
        </header>

        <dl className="result-stats">
          <div className="result-stat">
            <dt>本日の着順</dt>
            <dd>
              <span className="result-stat-value result-stat-value--rank" style={{ color: rankColor }}>
                {formatRankLabel(rank)}
              </span>
            </dd>
          </div>
          <div className="result-stat">
            <dt>最大連続ピック</dt>
            <dd>
              <span className="result-stat-value result-stat-value--combo">{comboDisplay}</span>
              <span className="result-stat-unit">COMBO</span>
            </dd>
          </div>
          <div className="result-stat">
            <dt>ヒヤリハット</dt>
            <dd>
              <span className="result-stat-value result-stat-value--nearmiss">
                {game.playerNearMissCount}
              </span>
              <span className="result-stat-unit">件</span>
            </dd>
          </div>
          <div className="result-stat result-stat--coins">
            <dt>日当ボーナス</dt>
            <dd>
              <span className="result-coin-icon" aria-hidden>
                ◎
              </span>
              <span className="result-stat-value result-stat-value--coins">{coinsDisplay}</span>
            </dd>
          </div>
        </dl>

        <div className="result-actions">
          <button type="button" className="result-replay-btn" onClick={onRestart}>
            <RotateCcw className="result-replay-icon" aria-hidden />
            もう一度遊ぶ
          </button>
          <p className="result-replay-hint">Enter / Space / R でも再戦</p>
        </div>
      </div>
    </div>
  );
}

function LapAttackResult({ game, onRestart }: Props) {
  const score = computeLapAttackScore(game);
  const active = game.phase === 'timeUp';

  const picksDisplay = useCountUp(score.picks, active, 680, 320);
  const lapsDisplay = useCountUp(score.laps, active, 680, 500);
  const totalDisplay = useCountUp(score.total, active, 900, 820);
  const flavor = lapFlavor(score.laps, score.picks, game.playerNearMissCount);

  return (
    <div className="result-overlay" role="dialog" aria-modal="true" aria-labelledby="result-title">
      <div className="result-dialog">
        <header className="result-header">
          <p className="result-report-label">本日の作業実績報告書（タイムアタック）</p>
          <p id="result-title" className="result-title" style={{ color: 'var(--color-caution-yellow)' }}>
            TIME UP!
          </p>
          <p className="result-flavor">{flavor}</p>
        </header>

        <dl className="result-stats">
          <div className="result-stat">
            <dt>総ピック数</dt>
            <dd>
              <span className="result-stat-value result-stat-value--combo">{picksDisplay}</span>
              <span className="result-stat-unit">点</span>
            </dd>
          </div>
          <div className="result-stat">
            <dt>周回数</dt>
            <dd>
              <span className="result-stat-value result-stat-value--rank" style={{ color: 'var(--color-ui-blue)' }}>
                {lapsDisplay}
              </span>
              <span className="result-stat-unit">周</span>
            </dd>
          </div>
          <div className="result-stat">
            <dt>ヒヤリハット</dt>
            <dd>
              <span className="result-stat-value result-stat-value--nearmiss">
                {game.playerNearMissCount}
              </span>
              <span className="result-stat-unit">件</span>
            </dd>
          </div>
          <div className="result-stat result-stat--coins">
            <dt>合計スコア</dt>
            <dd>
              <span className="result-coin-icon" aria-hidden>
                ◎
              </span>
              <span className="result-stat-value result-stat-value--coins">{totalDisplay}</span>
            </dd>
          </div>
        </dl>

        <div className="result-actions">
          <button type="button" className="result-replay-btn" onClick={onRestart}>
            <RotateCcw className="result-replay-icon" aria-hidden />
            もう一度遊ぶ
          </button>
          <p className="result-replay-hint">Enter / Space / R でも再戦</p>
        </div>
      </div>
    </div>
  );
}
