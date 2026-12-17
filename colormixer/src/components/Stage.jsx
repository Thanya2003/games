import { useGame } from '../hooks/useGame.js';
import { inkOn } from '../engine/color.js';

/** The space the bowl is drawn in. The canvas itself fills the page behind it. */
export default function Stage({ ref }) {
  const [{ tip, bigScore, yours, has3d }] = useGame();
  return (
    <main className="stage" ref={ref}>
      {bigScore !== null && yours && (
        <div className="bigscore" style={{ color: inkOn(yours) }} aria-hidden="true"><b>{bigScore}</b><span>out of 100</span></div>
      )}
      {!has3d && <p className="nogl">This browser can’t show the 3D bowl, but pouring, mixing and scoring all still work.</p>}
      <p className={`tip ${tip ? 'on' : ''}`} role="status">{tip}</p>
    </main>
  );
}
