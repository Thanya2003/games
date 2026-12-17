import { BarsIcon, HelpIcon, Logo, SlidersIcon } from './Icons.jsx';

export default function Header({ onOpen }) {
  return (
    <header className="top">
      <h1 className="brand"><Logo />ColorMixer</h1>
      <nav className="icons">
        <button className="icon" aria-label="How to play" onClick={() => onOpen('help')}><HelpIcon /></button>
        <button className="icon" aria-label="Statistics" onClick={() => onOpen('stats')}><BarsIcon /></button>
        <button className="icon" aria-label="Settings" onClick={() => onOpen('settings')}><SlidersIcon /></button>
      </nav>
    </header>
  );
}
