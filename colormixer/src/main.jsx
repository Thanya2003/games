import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import Game from './engine/Game.js';
import { GameContext } from './hooks/useGame.js';
import './styles.css';

const game = new Game();

createRoot(document.getElementById('root')).render(
  <GameContext value={game}>
    <App />
  </GameContext>,
);
