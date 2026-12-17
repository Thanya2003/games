import { ROUNDS } from '../engine/progress.js';

/** Target and mix side by side for each of the day's colors. */
export default function RoundPairs({ rounds }) {
  return (
    <div className="rounds">
      {Array.from({ length: ROUNDS }, (_, i) => {
        const r = rounds[i];
        if (!r) return <div key={i} className="pair" />;
        return (
          <div key={i} className="pair" role="img" aria-label={`Color ${i + 1}: ${r.score} out of 100`}>
            <i style={{ background: r.target }} /><i style={{ background: r.hex }} /><b>{r.score}</b>
          </div>
        );
      })}
    </div>
  );
}
