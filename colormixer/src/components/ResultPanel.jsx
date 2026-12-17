import { useGame } from '../hooks/useGame.js';
import { advice, recipe } from '../engine/color.js';
import { roundsOf } from '../engine/progress.js';
import RoundPairs from './RoundPairs.jsx';

export default function ResultPanel() {
  const [{ result, target, mode, save, day }, game] = useGame();
  return (
    <section className="result" aria-live="polite">
      <div className="headline">
        <div className="points">{result.score}<small>/100</small></div>
        <div className="notes">
          {result.score === 100 ? 'A perfect match' : advice(result.amounts, target)}
          <span>Color difference {result.diff.toFixed(1)}</span>
        </div>
      </div>
      <p className="recipe">One way to make it: <b>{recipe(target)}</b></p>
      {mode === 'daily' && <RoundPairs rounds={roundsOf(save, day)} />}
      <div className="buttons"><button className="btn main" onClick={game.next}>Next color</button></div>
    </section>
  );
}
