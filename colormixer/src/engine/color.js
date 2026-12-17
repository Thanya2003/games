/* Paint colour maths: pigment mixing, colour difference, daily targets. No DOM access here. */
// ---- Pigments -------------------------------------------------------------
// Each paint is a reflectance curve sampled at 16 wavelengths (400-700 nm).
const BANDS = 16;
const WAVE = Array.from({ length: BANDS }, (_, i) => 400 + i * 20);
const step = (x, mid, width) => 1 / (1 + Math.exp(-(x - mid) / width));
const bell = (x, mid, left, right) => Math.exp(-0.5 * ((x - mid) / (x < mid ? left : right)) ** 2);

const PAINTS = [
  { id: 'red', name: 'Red', strength: 0.9, curve: (x) => 0.035 + 0.8 * step(x, 602, 9) + 0.03 * bell(x, 430, 30, 30) },
  { id: 'yellow', name: 'Yellow', strength: 0.8, curve: (x) => 0.035 + 0.86 * step(x, 508, 10) },
  { id: 'blue', name: 'Blue', strength: 0.55, curve: (x) => 0.025 + 0.62 * bell(x, 456, 62, 42) + 0.03 * step(x, 690, 8) },
  { id: 'white', name: 'White', strength: 1, curve: () => 0.94 },
  { id: 'black', name: 'Black', strength: 0.45, curve: () => 0.035 },
];

// Kubelka-Munk absorption/scattering ratio per paint per band.
const KS = PAINTS.map((p) => WAVE.map((w) => { const r = p.curve(w); return (1 - r) ** 2 / (2 * r); }));

// Contribution of each band to linear sRGB, under D65 daylight.
const D65 = [82.75, 93.43, 104.86, 117.81, 115.92, 109.35, 104.79, 104.41, 100, 95.79, 90.01, 87.7, 83.7, 80.21, 78.28, 71.61];
const BAND_RGB = (() => {
  const rows = WAVE.map((w, i) => {
    const X = 1.056 * bell(w, 599.8, 37.9, 31) + 0.362 * bell(w, 442, 16, 26.7) - 0.065 * bell(w, 501.1, 20.4, 26.2);
    const Y = 0.821 * bell(w, 568.8, 46.9, 40.5) + 0.286 * bell(w, 530.9, 16.3, 31.1);
    const Z = 1.217 * bell(w, 437, 11.8, 36) + 0.681 * bell(w, 459, 26, 13.8);
    return [
      3.2406 * X - 1.5372 * Y - 0.4986 * Z,
      -0.9689 * X + 1.8758 * Y + 0.0415 * Z,
      0.0557 * X - 0.204 * Y + 1.057 * Z,
    ].map((v) => v * D65[i]);
  });
  const sum = [0, 1, 2].map((c) => rows.reduce((a, r) => a + r[c], 0));
  return rows.map((r) => r.map((v, c) => v / sum[c]));
})();

/** Mix five paint amounts; returns linear sRGB. */
function mix(amounts) {
  const weights = amounts.map((a, i) => a * PAINTS[i].strength);
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return [1, 1, 1];
  const rgb = [0, 0, 0];
  for (let b = 0; b < BANDS; b++) {
    let ks = 0;
    for (let i = 0; i < 5; i++) ks += weights[i] * KS[i][b];
    ks /= total;
    const r = 1 + ks - Math.sqrt(ks * ks + 2 * ks);
    for (let c = 0; c < 3; c++) rgb[c] += r * BAND_RGB[b][c];
  }
  return rgb.map((v) => Math.min(1, Math.max(0, v)));
}

// ---- Conversions ----------------------------------------------------------
const encode = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const toHex = (lin) => '#' + lin.map((v) => Math.round(encode(v) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();

function toLab([r, g, b]) {
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** CIEDE2000 colour difference. */
function deltaE([L1, a1, b1], [L2, a2, b2]) {
  const rad = Math.PI / 180, p25 = 25 ** 7;
  const cBar = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const G = 0.5 * (1 - Math.sqrt(cBar ** 7 / (cBar ** 7 + p25)));
  const A1 = a1 * (1 + G), A2 = a2 * (1 + G);
  const C1 = Math.hypot(A1, b1), C2 = Math.hypot(A2, b2);
  const hue = (a, b) => (a === 0 && b === 0 ? 0 : (Math.atan2(b, a) / rad + 360) % 360);
  const h1 = hue(A1, b1), h2 = hue(A2, b2);
  const dL = L2 - L1, dC = C2 - C1;
  let dh = 0, hm = h1 + h2;
  if (C1 * C2 !== 0) {
    dh = h2 - h1;
    if (dh > 180) dh -= 360; else if (dh < -180) dh += 360;
    hm = Math.abs(h1 - h2) <= 180 ? (h1 + h2) / 2 : (h1 + h2 < 360 ? (h1 + h2 + 360) / 2 : (h1 + h2 - 360) / 2);
  }
  const dH = 2 * Math.sqrt(C1 * C2) * Math.sin(dh * rad / 2);
  const Lm = (L1 + L2) / 2, Cm = (C1 + C2) / 2;
  const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad)
    + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad);
  const SL = 1 + 0.015 * (Lm - 50) ** 2 / Math.sqrt(20 + (Lm - 50) ** 2);
  const SC = 1 + 0.045 * Cm, SH = 1 + 0.015 * Cm * T;
  const RT = -Math.sin(60 * Math.exp(-(((hm - 275) / 25) ** 2)) * rad) * 2 * Math.sqrt(Cm ** 7 / (Cm ** 7 + p25));
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
}

/** 0-100. Anything under dE 1 can't be told apart by eye, so it counts as perfect. */
function score(dE) {
  if (dE <= 1) return 100;
  return Math.max(0, Math.min(99, Math.round(100 * Math.exp(-(((dE - 1) / 25) ** 1.35)))));
}

// ---- Targets --------------------------------------------------------------
function seeded(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PURE = PAINTS.map((_, i) => toLab(mix(PAINTS.map((__, j) => +(i === j)))));

const NOUNS = {
  pink: ['Peony', 'Sorbet', 'Rosewater', 'Flamingo', 'Guava'],
  red: ['Brick', 'Paprika', 'Cherry', 'Ember', 'Terracotta'],
  orange: ['Apricot', 'Clay', 'Marmalade', 'Persimmon', 'Saffron'],
  yellow: ['Honey', 'Butter', 'Mustard', 'Straw', 'Lemon'],
  olive: ['Moss', 'Olive', 'Pear', 'Fern', 'Lichen'],
  green: ['Sage', 'Basil', 'Clover', 'Ivy', 'Juniper'],
  teal: ['Lagoon', 'Eucalyptus', 'Kingfisher', 'Spruce', 'Seaglass'],
  blue: ['Harbor', 'Denim', 'Rain', 'Cornflower', 'Midwinter'],
  purple: ['Plum', 'Heather', 'Thistle', 'Fig', 'Lavender'],
  grey: ['Pebble', 'Slate', 'Driftwood', 'Fog', 'Flint'],
};
function nameFor([L, a, b], rnd) {
  const C = Math.hypot(a, b), h = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;
  const family = C < 8 ? 'grey' : h < 18 || h >= 340 ? (L > 50 ? 'pink' : 'red') : h < 45 ? (L > 68 ? 'pink' : 'red')
    : h < 75 ? 'orange' : h < 98 ? 'yellow' : h < 125 ? 'olive' : h < 170 ? 'green' : h < 235 ? 'teal' : h < 290 ? 'blue' : 'purple';
  const tone = L > 76 ? ['Pale', 'Morning', 'Soft', 'Milky'] : L < 38 ? ['Deep', 'Midnight', 'Dark', 'Old']
    : C > 45 ? ['Bright', 'Wild', 'Summer', 'Ripe'] : ['Dusty', 'Quiet', 'Faded', 'Garden'];
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  return `${pick(tone)} ${pick(NOUNS[family])}`;
}

/** A target is always made from a real recipe, so a perfect match is always possible. */
function makeTarget(seed, avoid = []) {
  const rnd = seeded('colormixer/' + seed);
  const part = (max) => 1 + Math.floor(rnd() * max);
  let last;
  for (let n = 0; n < 400; n++) {
    const parts = [0, 0, 0, 0, 0];
    const first = Math.floor(rnd() * 3), second = (first + 1 + Math.floor(rnd() * 2)) % 3;
    parts[first] = part(4);
    if (rnd() < 0.72) parts[second] = part(3);
    if (rnd() < 0.8) parts[3] = part(8);
    if (rnd() < 0.25) parts[4] = 0.5;
    const lin = mix(parts), lab = toLab(lin);
    last = { parts, lin, lab, hex: toHex(lin) };
    const chroma = Math.hypot(lab[1], lab[2]);
    if (lab[0] < 24 || chroma < 9) continue;
    if (PURE.some((p) => deltaE(p, lab) < 9)) continue;
    if (n < 300 && avoid.some((t) => deltaE(t.lab, lab) < 22)) continue;
    break;
  }
  last.name = nameFor(last.lab, rnd);
  return last;
}

function dailyTargets(dayKey) {
  const out = [];
  for (let i = 0; i < 3; i++) out.push(makeTarget(`${dayKey}/${i}`, out));
  return out;
}

// ---- Feedback -------------------------------------------------------------
/** The single change that would have brought the mix closest to the target. */
function advice(amounts, target) {
  const total = amounts.reduce((a, b) => a + b, 0);
  const base = deltaE(toLab(mix(amounts)), target.lab);
  let best = null;
  for (let i = 0; i < 5; i++) {
    for (const change of [-0.5, -0.3, -0.15, -0.06, 0.04, 0.1, 0.25, 0.6]) {
      if (change < 0 && amounts[i] <= 0) continue;
      const trial = amounts.slice();
      trial[i] = Math.max(0, trial[i] + change * total);
      if (trial.every((v) => v <= 0)) continue;
      const d = deltaE(toLab(mix(trial)), target.lab);
      if (d < base - 0.2 && (!best || d < best.d)) best = { d, i, more: change > 0, size: Math.abs(change) };
    }
  }
  if (!best) return 'As close as it gets';
  const amount = best.size <= 0.1 ? 'a touch ' : best.size >= 0.5 ? 'a lot ' : '';
  return `Needed ${amount}${best.more ? 'more' : 'less'} ${PAINTS[best.i].name.toLowerCase()}`;
}

/** Readable text colour for a background colour. */
const inkOn = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return (n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11 > 140 ? '#16213a' : '#ffffff';
};

// the colour each paint has on its own, for buttons
PAINTS.forEach((p, i) => { p.hex = toHex(mix(PAINTS.map((_, j) => +(i === j)))); });

const recipe = (target) => target.parts
  .map((p, i) => ({ p, name: PAINTS[i].name.toLowerCase() })).filter((o) => o.p > 0).sort((a, b) => b.p - a.p)
  .map((o) => `${o.p === 0.5 ? '½' : o.p} ${o.name}`).join(' + ');

export { PAINTS, KS, BAND_RGB, BANDS, mix, toHex, toLab, deltaE, score, makeTarget, dailyTargets, advice, recipe, inkOn };
