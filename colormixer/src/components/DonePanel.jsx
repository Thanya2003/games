import { useGame } from '../hooks/useGame.js';
import { advice, recipe } from '../engine/color.js';
import { ROUNDS, roundsOf, statsOf, totalOf } from '../engine/progress.js';
import RoundPairs from './RoundPairs.jsx';
import Countdown from './Countdown.jsx';

export default function DonePanel({ onShare }) {
  const [{ result, target, save, day }, game] = useGame();
  const rounds = roundsOf(save, day), { streak } = statsOf(save);
  return (
    <section className="result" aria-live="polite">
      <div className="headline">
        <div className="points">{totalOf(rounds)}<small>/{ROUNDS * 100}</small></div>
        <div className="notes">{streak} day{streak === 1 ? '' : 's'} in a row<span>New colors in <Countdown /></span></div>
      </div>
      <RoundPairs rounds={rounds} />
      <p className="recipe">
        Color {ROUNDS}: {result.score === 100 ? 'a perfect match' : advice(result.amounts, target).toLowerCase()}. One way to make it: <b>{recipe(target)}</b>
      </p>
      <div className="buttons">
        <button className="btn" onClick={() => game.setMode('practice')}>Practice</button>
        <button className="btn main" onClick={onShare}>Share result</button>
      </div>
    </section>
  );
}
