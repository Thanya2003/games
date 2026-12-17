import { useGame } from '../hooks/useGame.js';
import { ROUNDS, roundsOf } from '../engine/progress.js';

const MODES = [['daily', 'Daily'], ['practice', 'Practice']];

export default function ModeBar() {
  const [{ mode, save, day }, game] = useGame();
  return (
    <div className="moderow">
      <div className="modes" role="group" aria-label="Game mode">
        {MODES.map(([id, label]) => (
          <button key={id} aria-pressed={mode === id} onClick={() => game.setMode(id)}>{label}</button>
        ))}
      </div>
      {mode === 'daily' ? <DailyProgress rounds={roundsOf(save, day)} /> : <PracticeProgress {...save.practice} />}
    </div>
  );
}

function DailyProgress({ rounds }) {
  return (
    <div className="progress" role="img" aria-label={`${rounds.length} of ${ROUNDS} colors mixed`}>
      Colors
      {Array.from({ length: ROUNDS }, (_, i) => (rounds[i]
        ? <i key={i} className="done" style={{ background: rounds[i].hex }} />
        : <i key={i} className={i === rounds.length ? 'now' : ''} />))}
    </div>
  );
}

function PracticeProgress({ mixes, sum, best }) {
  return <div className="progress">{mixes > 0 && `Average ${Math.round(sum / mixes)}, best ${best}`}</div>;
}
