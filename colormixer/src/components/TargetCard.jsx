import { useGame } from '../hooks/useGame.js';
import { inkOn } from '../engine/color.js';
import { ROUNDS, puzzleNumber, roundsOf } from '../engine/progress.js';

export default function TargetCard() {
  const [{ target, yours, mode, day, save }] = useGame();
  if (!target) return <section className="chip" />;

  // the round just mixed is already saved, so it only counts as "next" once pouring starts again
  const mixed = roundsOf(save, day).length, number = yours ? Math.max(1, mixed) : Math.min(ROUNDS, mixed + 1);
  return (
    <section className={`chip ${yours ? 'split' : ''}`} aria-label="Target color">
      <div className="swatch">
        <div className="half" style={{ background: target.hex, color: inkOn(target.hex) }}><span>Target</span></div>
        <div className="half yours" style={yours ? { background: yours, color: inkOn(yours) } : undefined}><span>Yours</span></div>
      </div>
      <div className="chiptext">
        <div>
          <div className="name">{target.name}</div>
          <div className="sub">{mode === 'daily' ? `Daily #${puzzleNumber(day)}, color ${number} of ${ROUNDS}` : 'Practice color'}</div>
        </div>
        <div className="hex">{target.hex}</div>
      </div>
    </section>
  );
}
