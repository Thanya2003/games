import { useGame } from '../hooks/useGame.js';
import { isFinished, statsOf, today } from '../engine/progress.js';
import Dialog from './Dialog.jsx';
import Countdown from './Countdown.jsx';

const BANDS = [[285, 300, '285 to 300'], [270, 284, '270 to 284'], [240, 269, '240 to 269'], [200, 239, '200 to 239'], [0, 199, 'Under 200']];

export default function StatsDialog({ onClose, onOpen }) {
  const [{ save }] = useGame();
  const s = statsOf(save), p = save.practice;
  const counts = BANDS.map(([low, high]) => s.totals.filter((t) => t >= low && t <= high).length);
  const most = Math.max(1, ...counts);
  const paint = save.ml >= 1000 ? `${(save.ml / 1000).toFixed(2)} L` : `${Math.round(save.ml)} ml`;

  return (
    <Dialog title="Statistics" onClose={onClose}>
      <div className="figures">
        {[[s.days, 'Days played'], [s.streak, 'Day streak'], [s.best, 'Best streak'], [s.average, 'Average of 300']].map(([n, label]) => (
          <div key={label}><b>{n}</b><span>{label}</span></div>
        ))}
      </div>
      <h3>Daily totals</h3>
      <div className="bars">
        {BANDS.map(([, , label], i) => (
          <div key={label}><span>{label}</span><i className={counts[i] ? '' : 'none'} style={{ '--w': `${(counts[i] / most) * 100}%` }}>{counts[i]}</i></div>
        ))}
      </div>
      <h3>All mixes</h3>
      <div className="lines">
        {[['Colors mixed', s.mixes], ['Perfect matches', s.perfect], ['Paint used', paint], ['Practice average', p.mixes ? Math.round(p.sum / p.mixes) : 0]].map(([label, value]) => (
          <div key={label}>{label}<b>{value}</b></div>
        ))}
      </div>
      <p className="fine">New colors in <Countdown /></p>
      {isFinished(save, today()) && <button className="btn main wide" onClick={() => onOpen('share')}>Share today’s result</button>}
    </Dialog>
  );
}
