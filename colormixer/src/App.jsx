import { useEffect, useRef, useState } from 'react';
import { useGame } from './hooks/useGame.js';
import Header from './components/Header.jsx';
import ModeBar from './components/ModeBar.jsx';
import TargetCard from './components/TargetCard.jsx';
import Stage from './components/Stage.jsx';
import Controls from './components/Controls.jsx';
import ResultPanel from './components/ResultPanel.jsx';
import DonePanel from './components/DonePanel.jsx';
import HelpDialog from './components/HelpDialog.jsx';
import StatsDialog from './components/StatsDialog.jsx';
import SettingsDialog from './components/SettingsDialog.jsx';
import ShareDialog from './components/ShareDialog.jsx';

const DIALOGS = { help: HelpDialog, stats: StatsDialog, settings: SettingsDialog, share: ShareDialog };

export default function App() {
  const [state, game] = useGame();
  const canvas = useRef(null), stage = useRef(null);
  const [dialog, setDialog] = useState(state.save.seenHelp ? null : 'help');
  const Dialog = DIALOGS[dialog];

  useEffect(() => game.attach(canvas.current, stage.current), [game]);

  const open = (name) => { game.releaseAll(); setDialog(name); };

  return (
    <>
      <canvas id="bowl" ref={canvas} aria-hidden="true" />
      <div id="app">
        <Header onOpen={open} />
        <ModeBar />
        <TargetCard />
        <Stage ref={stage} />
        <footer className="dock">
          {state.phase === 'result' && <ResultPanel />}
          {state.phase === 'done' && <DonePanel onShare={() => open('share')} />}
          {state.phase !== 'result' && state.phase !== 'done' && <Controls />}
        </footer>
      </div>
      {Dialog && <Dialog key={dialog} onClose={() => setDialog(null)} onOpen={open} />}
      <div className={`toast ${state.toast ? 'on' : ''}`} role="status">{state.toast}</div>
    </>
  );
}
