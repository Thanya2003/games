import { useRef, useState } from 'react';
import { useGame } from '../hooks/useGame.js';
import { shareText, today } from '../engine/progress.js';
import Dialog from './Dialog.jsx';

export default function ShareDialog({ onClose }) {
  const [{ save }] = useGame();
  const box = useRef(null);
  const [label, setLabel] = useState('Copy text');
  const text = shareText(save, today());

  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setLabel('Copied'); } catch {
      window.getSelection().selectAllChildren(box.current); setLabel('Selected, press Ctrl+C');
    }
  };
  return (
    <Dialog title="Share result" onClose={onClose}>
      <div className="sharebox" ref={box}>{text}</div>
      <div className="buttons">
        {navigator.share && <button className="btn" onClick={() => navigator.share({ text }).catch(() => {})}>Share…</button>}
        <button className="btn main" onClick={copy}>{label}</button>
      </div>
    </Dialog>
  );
}
