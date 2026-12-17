/* All sound is synthesised, so there are no audio files to load. */
export default class Sound {
  constructor() { this.enabled = true; this.ctx = null; this.pours = new Map(); this.stirring = null; }

  /** Call from a tap or key press; browsers block audio before that. */
  ready() {
    if (!this.enabled) return false;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      const c = this.ctx = new AC();
      this.out = c.createGain(); this.out.gain.value = 0.5; this.out.connect(c.destination);
      this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0, b = 0; i < d.length; i++) { b = b * 0.94 + (Math.random() * 2 - 1) * 0.06; d[i] = b * 4; }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  }

  hiss(freq, q, level) {
    const c = this.ctx, src = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain();
    src.buffer = this.noise; src.loop = true;
    filter.type = 'bandpass'; filter.frequency.value = freq; filter.Q.value = q;
    gain.gain.value = 0; gain.gain.setTargetAtTime(level, c.currentTime, 0.08);
    src.connect(filter).connect(gain).connect(this.out); src.start(0, Math.random());
    return { filter, gain, stop: () => { gain.gain.setTargetAtTime(0, c.currentTime, 0.06); src.stop(c.currentTime + 0.5); } };
  }

  tone(freq, { to = freq, length = 0.15, level = 0.2, type = 'sine', delay = 0 } = {}) {
    if (!this.ready()) return;
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + length);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + length + 0.02);
  }

  click() { this.tone(320, { to: 180, length: 0.06, level: 0.14 }); }
  land(i) { this.tone(210 + i * 24, { to: 420 + i * 30, length: 0.09, level: 0.16 }); }
  slide() { if (!this.ready()) return; const h = this.hiss(700, 0.8, 0.22); setTimeout(() => h.stop(), 320); }
  clink() { this.tone(1150, { length: 0.3, level: 0.07 }); this.tone(2310, { length: 0.2, level: 0.04 }); }

  pourStart(i) { if (this.ready() && !this.pours.has(i)) this.pours.set(i, this.hiss(460 + i * 40, 1.4, 0.4)); }
  pourStop(i) { const h = this.pours.get(i); if (h) { h.stop(); this.pours.delete(i); } }

  stir(speed) {
    if (!this.enabled || !this.ctx) return;
    if (!this.stirring) this.stirring = this.hiss(300, 1.1, 0);
    const t = this.ctx.currentTime;
    this.stirring.gain.gain.setTargetAtTime(speed * 0.5, t, 0.08);
    this.stirring.filter.frequency.setTargetAtTime(260 + speed * 420, t, 0.08);
  }
  stirStop() { if (this.stirring) { this.stirring.stop(); this.stirring = null; } }

  result(score) {
    const notes = score >= 95 ? [523, 659, 784, 1047] : score >= 75 ? [523, 659, 784] : score >= 50 ? [440, 523] : [330, 294];
    notes.forEach((n, i) => this.tone(n, { length: 0.6, level: 0.15, type: 'triangle', delay: i * 0.1 }));
  }

  setEnabled(on) {
    this.enabled = on;
    if (!on) { [...this.pours.keys()].forEach((i) => this.pourStop(i)); this.stirStop(); }
  }
}
