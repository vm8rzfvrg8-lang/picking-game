import { Cpu, User } from 'lucide-react';
import { GameState, PALETTE, RIVAL_PALETTE } from '../game/constants';
import { courseProgressAt } from '../game/courseProgress';
import { isGoalCell } from '../game/levelgen';

interface RacerMarker {
  id: string;
  progress: number;
  score: number;
  isPlayer: boolean;
  color: string;
  rivalIndex?: number;
  /** モードA（周回制）: 完了した周回数。raceToGoalモードでは常に0（未使用）。 */
  lapCount: number;
}

function buildMarkers(game: GameState): RacerMarker[] {
  const goalCount = game.pickCount;
  const lapAttack = game.mode === 'lapAttack';

  // Lap attack: bar tracks pick progress within the current lap (0→1),
  // not physical X position — position-based progress would run backwards
  // while walking back to the start hall between laps, which reads as
  // "losing ground" even though the player is doing great.
  const lapProgress = (score: number) => (goalCount > 0 ? Math.min(1, score / goalCount) : 0);

  const playerAtGoal =
    game.currentTarget >= goalCount &&
    isGoalCell(game.grid, game.player.x, game.player.y);

  const markers: RacerMarker[] = [
    {
      id: 'player',
      progress: lapAttack
        ? lapProgress(game.currentTarget)
        : courseProgressAt(game.grid, game.player.x, game.player.y, playerAtGoal),
      score: game.currentTarget,
      isPlayer: true,
      color: PALETTE.uiBlue,
      lapCount: lapAttack ? game.lapCount : 0,
    },
    ...game.rivals.map((rival) => {
      const atGoal =
        rival.reachedGoal ||
        (rival.currentTarget >= goalCount &&
          isGoalCell(game.grid, rival.x, rival.y));
      const palette = RIVAL_PALETTE[rival.id % RIVAL_PALETTE.length];
      return {
        id: `cpu-${rival.id}`,
        progress: lapAttack
          ? lapProgress(rival.currentTarget)
          : courseProgressAt(game.grid, rival.x, rival.y, atGoal),
        score: rival.currentTarget,
        isPlayer: false,
        color: palette.body,
        rivalIndex: rival.id,
        lapCount: lapAttack ? rival.lapCount : 0,
      };
    }),
  ];

  return markers.sort((a, b) => {
    // Lap attack: overall standing is (laps completed, progress within lap),
    // so whoever is truly ahead renders on top when icons overlap.
    if (lapAttack && a.lapCount !== b.lapCount) return a.lapCount - b.lapCount;
    if (Math.abs(a.progress - b.progress) > 0.001) return a.progress - b.progress;
    return a.isPlayer ? 1 : -1;
  });
}

function progressLeft(progress: number): { left: string } {
  return { left: `${progress * 100}%` };
}

/** Back layer — trapezoid tab only (follows player X). */
function PlayerProgressTab({ progress }: { progress: number }) {
  return (
    <div className="race-marker-anchor race-player-tab-anchor" style={progressLeft(progress)}>
      <div className="race-marker-player-tab">
        <svg
          className="race-marker-player-tab-svg"
          viewBox="0 0 100 44"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <polygon points="0,0 100,0 76,44 24,44" fill="#000000" />
        </svg>
      </div>
    </div>
  );
}

/** Front layer — player score (follows player X). */
function PlayerProgressScore({
  progress,
  score,
  goalCount,
}: {
  progress: number;
  score: number;
  goalCount: number;
}) {
  return (
    <div className="race-marker-anchor race-player-score-anchor" style={progressLeft(progress)}>
      <span className="race-marker-score--player">
        {score}/{goalCount}
      </span>
    </div>
  );
}

/**
 * Small corner badge showing the lap currently in progress (lap-attack mode only).
 * `lapCount` is completed laps (0-indexed); display as 1-indexed "current lap".
 */
function LapBadge({ lapCount }: { lapCount: number }) {
  return <span className="race-marker-lap-badge">{lapCount + 1}</span>;
}

/** Frontmost layer — player icon center on bar axis. */
function PlayerProgressIcon({ progress, lapCount, showLap }: { progress: number; lapCount: number; showLap: boolean }) {
  return (
    <div className="race-marker-anchor race-player-icon-anchor" style={progressLeft(progress)}>
      <div className="race-marker-icon-wrap race-marker-icon-wrap--player">
        <User className="race-marker-icon race-marker-icon--player" />
        {showLap && <LapBadge lapCount={lapCount} />}
      </div>
    </div>
  );
}

/** Rival icon center on bar axis; score hangs below. */
function RivalProgressMarker({
  marker,
  stackOrder,
  showLap,
}: {
  marker: RacerMarker;
  stackOrder: number;
  showLap: boolean;
}) {
  return (
    <div
      className="race-marker-anchor race-marker-group--rival"
      style={{ ...progressLeft(marker.progress), zIndex: stackOrder }}
    >
      <div className="race-marker-icon-wrap" style={{ borderColor: marker.color }}>
        <Cpu className="race-marker-icon" style={{ color: marker.color }} />
        {showLap && <LapBadge lapCount={marker.lapCount} />}
      </div>
      <span className="race-marker-score">{marker.score}</span>
    </div>
  );
}

interface Props {
  game: GameState;
}

export function RaceProgressHud({ game }: Props) {
  const markers = buildMarkers(game);
  const goalCount = game.pickCount;
  const showLap = game.mode === 'lapAttack';
  const rivals = markers.filter((m) => !m.isPlayer);
  const player = markers.find((m) => m.isPlayer);

  return (
    <div className="game-race-hud" aria-label="コース進行状況">
      <div className="game-race-hud-track">
        <div className="game-race-hud-endcap game-race-hud-endcap--start" aria-hidden="true">
          S
        </div>
        <div className="game-race-hud-bar-wrap">
          <div className="game-race-hud-layer game-race-hud-layer--back">
            <div className="game-race-hud-bar" />
            {player && <PlayerProgressTab progress={player.progress} />}
          </div>
          <div className="game-race-hud-layer game-race-hud-layer--front">
            <div className="game-race-hud-marker-layer game-race-hud-marker-layer--rivals">
              {rivals.map((m, i) => (
                <RivalProgressMarker key={m.id} marker={m} stackOrder={i + 1} showLap={showLap} />
              ))}
            </div>
            {player && (
              <>
                <div className="game-race-hud-marker-layer game-race-hud-marker-layer--player-score">
                  <PlayerProgressScore
                    progress={player.progress}
                    score={player.score}
                    goalCount={goalCount}
                  />
                </div>
                <div className="game-race-hud-marker-layer game-race-hud-marker-layer--player-icon">
                  <PlayerProgressIcon
                    progress={player.progress}
                    lapCount={player.lapCount}
                    showLap={showLap}
                  />
                </div>
              </>
            )}
          </div>
        </div>
        <div className="game-race-hud-endcap game-race-hud-endcap--goal" aria-hidden="true">
          G
        </div>
      </div>
    </div>
  );
}
