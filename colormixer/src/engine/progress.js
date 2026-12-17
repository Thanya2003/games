/* Saved progress, calendar days and statistics. Everything stays in this browser. */

export const ROUNDS = 3;
const FIRST_DAY = Date.UTC(2026, 11, 17); // puzzle #1 (months count from 0)
const STORE = 'colormixer:v1';

export const blankSave = () => ({
  days: {},
  practice: { mixes: 0, sum: 0, best: 0, perfect: 0 },
  ml: 0,
  seenHelp: false,
  settings: { sound: true, haptics: true, still: null }, // still: null follows the system setting
});

export function loadSave() {
  const fresh = blankSave();
  try {
    const old = JSON.parse(localStorage.getItem(STORE));
    if (old && old.days) {
      return { ...fresh, ...old, practice: { ...fresh.practice, ...old.practice }, settings: { ...fresh.settings, ...old.settings } };
    }
  } catch { /* private browsing or damaged data: start fresh */ }
  return fresh;
}

export function writeSave(save) {
  try { localStorage.setItem(STORE, JSON.stringify(save)); } catch { /* play on without saving */ }
}

const keyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const partsOf = (key) => key.split('-').map(Number);
const shift = (key, days) => { const [y, m, d] = partsOf(key); return keyOf(new Date(y, m - 1, d + days)); };

export const today = () => keyOf(new Date());
export const puzzleNumber = (key) => { const [y, m, d] = partsOf(key); return Math.max(1, Math.round((Date.UTC(y, m - 1, d) - FIRST_DAY) / 864e5) + 1); };
export const roundsOf = (save, key) => save.days[key] || [];
export const totalOf = (rounds) => rounds.reduce((a, r) => a + r.score, 0);
export const isFinished = (save, key) => roundsOf(save, key).length >= ROUNDS;

export function untilMidnight() {
  const now = new Date(), next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const s = Math.max(0, Math.floor((next - now) / 1000));
  return [s / 3600, (s / 60) % 60, s % 60].map((v) => String(Math.floor(v)).padStart(2, '0')).join(':');
}

export function statsOf(save) {
  const done = (key) => isFinished(save, key);
  const days = Object.keys(save.days).filter(done).sort();
  const totals = days.map((k) => totalOf(save.days[k]));
  let streak = 0, best = 0, run = 0, previous = null;
  for (let k = done(today()) ? today() : shift(today(), -1); done(k); k = shift(k, -1)) streak++;
  for (const k of days) { run = previous && shift(previous, 1) === k ? run + 1 : 1; best = Math.max(best, run); previous = k; }
  const all = Object.values(save.days).flat();
  return {
    days: days.length, streak, best, totals,
    average: days.length ? Math.round(totals.reduce((a, b) => a + b, 0) / days.length) : 0,
    mixes: all.length + save.practice.mixes,
    perfect: all.filter((r) => r.score === 100).length + save.practice.perfect,
  };
}

export function shareText(save, key) {
  const rounds = roundsOf(save, key);
  const mark = (s) => (s >= 95 ? '🎯' : s >= 80 ? '🟢' : s >= 60 ? '🟡' : s >= 35 ? '🟠' : '🔴');
  const link = window.location.protocol.startsWith('http') ? `\n${window.location.origin}${window.location.pathname}` : '';
  return `ColorMixer #${puzzleNumber(key)}: ${totalOf(rounds)}/${ROUNDS * 100}\n${rounds.map((r) => `${mark(r.score)} ${r.score}`).join('  ')}${link}`;
}
