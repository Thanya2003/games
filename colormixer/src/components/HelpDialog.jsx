import { useEffect } from 'react';
import { useGame } from '../hooks/useGame.js';
import Dialog from './Dialog.jsx';

export default function HelpDialog({ onClose }) {
  const [, game] = useGame();
  useEffect(() => game.markHelpSeen(), [game]);
  return (
    <Dialog title="How to play" onClose={onClose}>
      <ol className="steps">
        <li><b>Look at the target.</b> There are three new colors every day, and everyone gets the same three.</li>
        <li><b>Pour.</b> Hold a paint to pour it. The longer you hold, the faster it flows. Tap for a single drop. Blue and black are strong, so go easy.</li>
        <li><b>Mix.</b> You get one mix per color. You can empty the bowl and start over any time before that.</li>
        <li><b>Score.</b> Each color is worth up to 100, so a perfect day is 300.</li>
      </ol>
      <p className="fine">Paint here mixes like real pigment: blue and yellow make green. Every target was made from these five paints, so a perfect match is always possible. A color difference under 1 can’t be seen, and under 3 is hard to spot.</p>
      <p className="fine">On a keyboard, hold <kbd>1</kbd> to <kbd>5</kbd> to pour and press <kbd>M</kbd> to mix.</p>
      <button className="btn main wide" onClick={onClose}>Start mixing</button>
    </Dialog>
  );
}
