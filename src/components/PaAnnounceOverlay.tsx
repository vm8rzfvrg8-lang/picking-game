import { PA_DISPLAY_MS } from '../game/paAnnounce';

interface Props {
  text: string | null;
  /** Bumps when a new announcement starts — retriggers ticker animation. */
  animKey: number;
}

export function PaAnnounceOverlay({ text, animKey }: Props) {
  if (!text) return null;

  return (
    <div className="pa-announce" role="status" aria-live="polite">
      <div className="pa-announce-board">
        <p
          key={animKey}
          className="pa-announce-line"
          style={{ animationDuration: `${PA_DISPLAY_MS}ms` }}
        >
          <span className="pa-announce-tag">館内放送</span>
          <span className="pa-announce-text">{text}</span>
        </p>
      </div>
    </div>
  );
}
