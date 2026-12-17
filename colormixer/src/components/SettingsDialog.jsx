import { useState } from 'react';
import { useGame } from '../hooks/useGame.js';
import Dialog from './Dialog.jsx';

function Switch({ label, hint, checked, onChange }) {
  return (
    <label className="setting">
      <span>{label}<small>{hint}</small></span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export default function SettingsDialog({ onClose }) {
  const [{ save: { settings }, phase }, game] = useGame();
  const [sure, setSure] = useState(false);
  const busy = phase === 'mixing' || phase === 'swap';
  const erase = () => { if (!sure) { setSure(true); return; } game.eraseProgress(); onClose(); };

  return (
    <Dialog title="Settings" onClose={onClose}>
      <Switch label="Sound" hint="Pouring, stirring and results" checked={settings.sound} onChange={(v) => game.changeSetting('sound', v)} />
      {'vibrate' in navigator && <Switch label="Vibration" hint="Small taps on phones that support it" checked={settings.haptics} onChange={(v) => game.changeSetting('haptics', v)} />}
      <Switch label="Reduced motion" hint="Shorter mixing and no sliding" checked={game.still} onChange={(v) => game.changeSetting('still', v)} />
      <button className="btn wide" disabled={busy} onClick={erase}>{sure ? 'Press again to erase everything' : 'Erase all progress'}</button>
      <p className="fine">Scores and settings are stored only in this browser.</p>
    </Dialog>
  );
}
