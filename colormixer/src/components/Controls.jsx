import { useGame } from '../hooks/useGame.js';
import { PAINTS } from '../engine/color.js';
import PaintButton from './PaintButton.jsx';
import { RestartIcon } from './Icons.jsx';

export default function Controls() {
  const [{ amounts, held, fill, canMix, canEmpty, phase }, game] = useGame();
  return (
    <div className="controls">
      <div className="paints">
        {PAINTS.map((paint, i) => (
          <PaintButton key={paint.id} index={i} paint={paint} amount={amounts[i]} pouring={held[i]} onPress={game.press} onRelease={game.release} />
        ))}
      </div>
      <div className="actions">
        <button className="round" aria-label="Empty the bowl" title="Empty the bowl" disabled={!canEmpty} onClick={game.empty}><RestartIcon /></button>
        <button className="mix" disabled={!canMix} onClick={game.mix}>{phase === 'mixing' ? 'Mixing' : 'Mix'}</button>
        <div className="gauge" role="img" aria-label={`Bowl ${fill}% full`} style={{ '--fill': fill / 100 }}><span>{fill}%</span></div>
      </div>
    </div>
  );
}
