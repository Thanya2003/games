/* The rules of the game. React reads its state through useGame() and calls its methods;
   the bowl animation runs on its own loop and only notifies React when something visible changes. */
import { PAINTS, mix, toHex, toLab, deltaE, score, makeTarget, dailyTargets } from './color.js';
import Scene from './Scene.js';
import Sound from './Sound.js';
import { ROUNDS, blankSave, loadSave, writeSave, today, roundsOf, isFinished } from './progress.js';

const KEYS = { 1: 0, 2: 1, 3: 2, 4: 3, 5: 4, r: 0, y: 1, b: 2, w: 3, k: 4 };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export default class Game {
  // phase: pour -> mixing -> result -> swap -> pour ... or done, once the daily is finished
  state = {
    mode: 'daily', phase: 'pour', day: today(), target: null,
    yours: null, result: null, bigScore: null,
    amounts: PAINTS.map(() => 0), held: PAINTS.map(() => false), fill: 0, canMix: false, canEmpty: false,
    tip: '', toast: '', has3d: true, save: loadSave(),
  };
  listeners = new Set();
  scene = null;
  sound = new Sound();
  seen = [];       // recent practice targets, so they don't repeat
  tipsShown = 0;

  subscribe = (fn) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
  getState = () => this.state;
  set(patch) { this.state = { ...this.state, ...patch }; this.listeners.forEach((fn) => fn()); }
  store(save) { writeSave(save); this.set({ save }); }

  get still() {
    const s = this.state.save.settings.still;
    return s === null ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : s;
  }

  /** Connect to the page. Returns a function that disconnects again. */
  attach(canvas, stage) {
    const scene = this.scene = new Scene(canvas);
    scene.events = {
      land: (i) => { this.sound.land(i); this.buzz(6); },
      full: () => { this.releaseAll(); this.toast('The bowl is full'); },
      stir: (speed) => this.sound.stir(speed),
    };
    this.set({ has3d: !!scene.gl });
    this.applySettings();

    const layout = () => scene.layout(stage.getBoundingClientRect());
    const observer = new ResizeObserver(layout);
    observer.observe(stage); layout();

    let last = performance.now(), frame = 0;
    const loop = (now) => {
      const dt = Math.max(0, (now - last) / 1000); last = now;
      scene.frame(Math.min(dt, 0.25), dt); this.sync();
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    const listen = [
      [window, 'resize', layout], [window, 'blur', this.releaseAll],
      [window, 'keydown', this.onKeyDown], [window, 'keyup', this.onKeyUp],
    ];
    listen.forEach(([el, name, fn]) => el.addEventListener(name, fn));
    const clock = setInterval(this.checkNewDay, 1000);
    this.begin();

    return () => {
      cancelAnimationFrame(frame); clearInterval(clock); observer.disconnect();
      listen.forEach(([el, name, fn]) => el.removeEventListener(name, fn));
      this.sound.setEnabled(false); scene.dispose();
    };
  }

  /** Copy what the bowl is doing into React state, but only when the displayed values change. */
  sync() {
    const { state, scene } = this, pouring = state.phase === 'pour' && scene.settled;
    const next = {
      amounts: scene.amounts.map((a) => +a.toFixed(1)), fill: Math.round(scene.fill * 100),
      canMix: pouring && scene.total > 0.05, canEmpty: pouring && scene.total > 0,
    };
    if (next.fill !== state.fill || next.canMix !== state.canMix || next.canEmpty !== state.canEmpty
      || next.amounts.some((a, i) => a !== state.amounts[i])) this.set(next);
  }

  // ---- messages ----
  tip(text, ms = 4500) { clearTimeout(this.tipTimer); this.set({ tip: text }); if (text) this.tipTimer = setTimeout(() => this.set({ tip: '' }), ms); }
  toast(text) { clearTimeout(this.toastTimer); this.set({ toast: text }); this.toastTimer = setTimeout(() => this.set({ toast: '' }), 2200); }
  buzz(pattern) { if (this.state.save.settings.haptics && navigator.vibrate) navigator.vibrate(pattern); }

  // ---- pouring ----
  press = (i) => {
    this.sound.ready();
    if (this.state.phase !== 'pour' || this.state.held[i] || !this.scene.press(i)) return;
    this.set({ held: this.state.held.map((h, j) => h || j === i) });
    this.sound.click(); this.sound.pourStart(i); this.buzz(10);
    if (this.tipsShown === 0) { this.tipsShown = 1; this.tip('Keep holding to pour faster'); }
  };

  release = (i) => {
    if (!this.state.held[i]) return;
    this.set({ held: this.state.held.map((h, j) => h && j !== i) });
    this.scene.release(i); this.sound.pourStop(i);
    if (this.tipsShown === 1) { this.tipsShown = 2; this.tip('Add other paints, then press Mix'); }
  };

  releaseAll = () => this.state.held.forEach((h, i) => { if (h) this.release(i); });

  keyToPaint(e) {
    const button = e.target.closest?.('[data-paint]');
    if (button && (e.key === ' ' || e.key === 'Enter')) return +button.dataset.paint;
    return KEYS[e.key.toLowerCase()] ?? -1;
  }
  onKeyDown = (e) => {
    if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
    const i = this.keyToPaint(e);
    if (i >= 0) { e.preventDefault(); if (!e.repeat) this.press(i); } else if (e.key.toLowerCase() === 'm' && !e.repeat) this.mix();
  };
  onKeyUp = (e) => { const i = this.keyToPaint(e); if (i >= 0) { if (e.key === ' ') e.preventDefault(); this.release(i); } };

  // ---- rounds ----
  mix = async () => {
    this.sync();
    if (!this.state.canMix) return;
    const { scene, sound } = this, { mode, day, target, save } = this.state, daily = mode === 'daily';
    sound.ready(); sound.click(); this.buzz(14); this.tip('');

    // The result is fixed and saved the moment Mix is pressed, so reloading can't buy a second try.
    const amounts = scene.amounts, lin = mix(amounts), diff = deltaE(toLab(lin), target.lab);
    const result = { score: score(diff), diff: +diff.toFixed(2), hex: toHex(lin), target: target.hex, amounts: amounts.map((a) => +a.toFixed(3)) };
    const next = { ...save, ml: save.ml + scene.total };
    if (daily) next.days = { ...save.days, [day]: [...roundsOf(save, day), result] };
    else {
      const p = save.practice;
      next.practice = { mixes: p.mixes + 1, sum: p.sum + result.score, best: Math.max(p.best, result.score), perfect: p.perfect + (result.score === 100 ? 1 : 0) };
    }
    writeSave(next);
    this.set({ phase: 'mixing' });

    await scene.startMix();
    sound.stirStop();
    // shown only now, so the progress dots and averages don't give the result away early
    this.set({ yours: result.hex, save: { ...next, settings: this.state.save.settings, seenHelp: this.state.save.seenHelp } });
    writeSave(this.state.save);
    await wait(this.still ? 50 : 500);
    await this.countUp(result.score);
    this.set({ phase: daily && isFinished(next, day) ? 'done' : 'result', result });
  };

  async countUp(value) {
    this.sound.result(value); this.buzz(value >= 90 ? [20, 50, 20] : 20);
    const start = performance.now(), length = this.still ? 1 : 900;
    for (let t = 0; t < 1;) {
      t = Math.min(1, (performance.now() - start) / length);
      this.set({ bigScore: Math.round(value * (1 - (1 - t) ** 3)) });
      await wait(16);
    }
    await wait(this.still ? 300 : 900);
  }

  async swapBowl() {
    this.releaseAll();
    this.set({ phase: 'swap', bigScore: null, result: null });
    this.sound.slide(); await this.scene.freshBowl(); this.sound.clink();
  }

  next = async () => { if (this.state.phase === 'result') { await this.swapBowl(); this.begin(); } };
  empty = async () => { if (this.state.canEmpty) { await this.swapBowl(); this.set({ phase: 'pour' }); } };

  setMode = async (mode) => {
    this.sound.ready();
    if (mode === this.state.mode || this.state.phase === 'mixing' || this.state.phase === 'swap') return;
    this.set({ mode }); await this.swapBowl(); this.begin();
  };

  /** Load the current target for the chosen mode. The bowl must already be empty. */
  begin() {
    const { mode, save } = this.state;
    if (mode === 'daily') {
      const day = today(), rounds = roundsOf(save, day), targets = dailyTargets(day);
      const target = targets[Math.min(rounds.length, ROUNDS - 1)];
      if (rounds.length >= ROUNDS) {
        const last = rounds[ROUNDS - 1];
        this.scene.restore(last.amounts);
        this.set({ day, target, yours: last.hex, result: last, bigScore: null, phase: 'done' });
        return;
      }
      this.set({ day, target, yours: null, result: null, bigScore: null, phase: 'pour' });
    } else {
      const target = makeTarget(`practice/${Math.random()}`, this.seen);
      this.seen = [...this.seen, target].slice(-4);
      this.set({ target, yours: null, result: null, bigScore: null, phase: 'pour' });
    }
    if (this.tipsShown === 0) this.tip('Hold a paint to pour, tap for a drop', 9000);
  }

  checkNewDay = async () => {
    const { mode, phase, day } = this.state;
    if (mode !== 'daily' || day === today()) return;
    if (phase === 'done') { await this.swapBowl(); this.begin(); } else if (phase === 'pour' && this.scene.total === 0) this.begin();
  };

  // ---- settings ----
  applySettings() {
    this.sound.setEnabled(this.state.save.settings.sound);
    this.scene.reduced = this.still;
    document.documentElement.classList.toggle('still', this.still);
  }
  changeSetting = (name, value) => {
    const { save } = this.state;
    this.store({ ...save, settings: { ...save.settings, [name]: value } });
    this.applySettings();
    if (name === 'sound') { this.sound.ready(); this.sound.click(); }
    if (name === 'haptics') this.buzz(12);
  };
  markHelpSeen = () => { if (!this.state.save.seenHelp) this.store({ ...this.state.save, seenHelp: true }); };

  eraseProgress = async () => {
    if (this.state.phase === 'mixing' || this.state.phase === 'swap') return;
    this.store({ ...blankSave(), settings: this.state.save.settings, seenHelp: true });
    this.toast('Progress erased');
    await this.swapBowl(); this.begin();
  };
}
