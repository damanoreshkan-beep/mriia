export const BPM = 161.5;
export const STEPS = 16;
export const BEAT = 60 / BPM;
export const STEP = BEAT / 4;
export const BAR = BEAT * 4;
export const CYCLE = 4;
export const CLIP_MAX = 60;

const MINOR = [0, 2, 3, 5, 7, 8, 10];
const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const ROOTS = [7, 9, 6, 2, 4, 0, 5];
const PROGS = [[0, 5, 2, 6], [0, 5, 6, 4], [0, 3, 5, 4], [0, 6, 5, 6], [5, 6, 0, 0], [0, 3, 6, 4], [0, 5, 3, 4]];

export const PARTS = [
  { id: "kick", q: 0, r: 0, bars: 1, group: 0, gain: 0.95 },
  { id: "bass", q: 1, r: -1, bars: 4, group: 0, gain: 0.62 },
  { id: "screech", q: 1, r: 0, bars: 1, group: 1, gain: 0.42 },
  { id: "clap", q: 0, r: 1, bars: 2, group: 2, gain: 0.5 },
  { id: "roll", q: -1, r: 1, bars: 2, group: 0, gain: 0.8 },
  { id: "hats", q: -1, r: 0, bars: 1, group: 2, gain: 0.34 },
  { id: "perc", q: 0, r: -1, bars: 2, group: 2, gain: 0.36 },
  { id: "lead", q: 1, r: -2, bars: 4, group: 1, gain: 0.4 },
  { id: "stab", q: 2, r: -1, bars: 2, group: 1, gain: 0.36 },
  { id: "arp", q: 1, r: 1, bars: 4, group: 1, gain: 0.3 },
  { id: "chant", q: -1, r: 2, bars: 2, group: 3, gain: 0.42 },
  { id: "riser", q: -2, r: 1, bars: 4, group: 3, gain: 0.3 },
  { id: "pad", q: -1, r: -1, bars: 4, group: 3, gain: 0.3 },
];

export const partIndex = (id) => PARTS.findIndex((p) => p.id === id);

export function rng(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = (r, a) => a[Math.floor(r() * a.length) % a.length];

export const midiHz = (m) => 440 * 2 ** ((m - 69) / 12);

export const keyName = (pc) => NAMES[((pc % 12) + 12) % 12];

export function degree(root, d, leading = false) {
  const o = Math.floor(d / 7), i = ((d % 7) + 7) % 7;
  return root + o * 12 + MINOR[i] + (leading && i === 6 ? 1 : 0);
}

export function triad(root, d) {
  const lead = ((d % 7) + 7) % 7 === 4;
  return [degree(root, d), degree(root, d + 2, lead), degree(root, d + 4)];
}

export function inKey(root, m) {
  const pc = (((m - root) % 12) + 12) % 12;
  return MINOR.includes(pc) || pc === 11;
}

export function euclid(k, n, rot = 0) {
  const out = [];
  for (let i = 0; i < n; i++) if (((i + rot) * k) % n < k) out.push(i);
  return out;
}

const ev = (step, midi = 0, len = 1, vel = 1, x = 0) => ({ step, midi, len, vel, x });

const SCREECH_GATES = [
  [0, 2, 3, 6, 8, 10, 11, 14],
  [0, 1, 3, 4, 6, 8, 9, 11, 12, 14],
  [2, 3, 6, 7, 10, 11, 14, 15],
  [0, 3, 6, 8, 11, 14],
  [0, 2, 4, 5, 8, 10, 12, 13],
];
const LEAD_RHYTHMS = [
  [[0, 3], [3, 3], [6, 2], [8, 4], [12, 4]],
  [[0, 2], [2, 2], [4, 4], [8, 2], [10, 2], [12, 4]],
  [[0, 4], [4, 2], [6, 2], [8, 3], [11, 3], [14, 2]],
  [[0, 3], [3, 3], [6, 4], [10, 2], [12, 2], [14, 2]],
];
const CHANTS = [[[0, 0], [24, 1]], [[0, 0], [6, 1], [16, 0], [22, 2]], [[8, 2], [24, 0], [28, 1]], [[0, 1], [12, 1], [16, 0], [28, 2]]];
const STABS = [[0, 3, 6, 10, 16, 19, 22], [0, 6, 12, 16, 22, 28], [2, 6, 10, 14, 18, 22, 26, 30], [0, 3, 8, 11, 16, 19, 24, 27]];

export function compose(seed) {
  const r = rng(seed);
  const pc = pick(r, ROOTS);
  const root = 24 + pc;
  const prog = pick(r, PROGS);
  const parts = {};

  parts.kick = [0, 4, 8, 12].map((s) => ev(s, root));

  parts.roll = [];
  for (let s = 0; s < 32; s += s < 16 ? 4 : s < 24 ? 2 : 1) parts.roll.push(ev(s, root, 1, 0.55 + 0.45 * s / 31, s / 31));

  parts.bass = [];
  for (let b = 0; b < 4; b++) {
    const m = triad(root + 12, prog[b])[0];
    for (const s of [2, 6, 10, 14]) parts.bass.push(ev(b * 16 + s, m > root + 19 ? m - 12 : m, 2));
  }

  parts.clap = [ev(4), ev(12), ev(20), ev(28)];
  if (r() < 0.5) parts.clap.push(ev(31, 0, 1, 0.45));

  const hatDense = r();
  parts.hats = [];
  for (let s = 0; s < 16; s++) {
    if (s % 4 === 2) parts.hats.push(ev(s, 0, 2, 1, 1));
    else if (s % 4 !== 0 && r() < hatDense * 0.7) parts.hats.push(ev(s, 0, 1, 0.35 + 0.25 * r(), 0));
  }

  const k = pick(r, [5, 7, 9]), rot = Math.floor(r() * 16);
  parts.perc = euclid(k, 16, rot).flatMap((s) => [ev(s, 0, 1, 0.8, 0), ev(16 + s, 0, 1, 0.7, (s + 1) % 3 === 0 ? 1 : 0)]);

  const gate = pick(r, SCREECH_GATES);
  const riff = [0, 0, 12, 7, 3, 8, 0, -2, 12, 5];
  parts.screech = gate.map((s, i) => {
    const iv = i === 0 ? 0 : pick(r, riff);
    const m = root + 24 + iv;
    return ev(s, inKey(root, m) ? m : root + 24, s + 2 === gate[i + 1] ? 2 : 1, i === 0 ? 1 : 0.8 + 0.2 * r(), i % 3 === 0 ? 1 : 0);
  });

  const rhythm = pick(r, LEAD_RHYTHMS);
  parts.lead = [];
  let prev = degree(root + 36, 0);
  for (let b = 0; b < 4; b++) {
    const chord = triad(root + 36, prog[b]);
    rhythm.forEach(([s, len], i) => {
      let m;
      if (b === 3 && i === rhythm.length - 1) m = degree(root + 36, 0);
      else if (s % 4 === 0) {
        const cand = chord.flatMap((c) => [c, c + 12]);
        m = cand.reduce((a, c) => Math.abs(c - prev) < Math.abs(a - prev) ? c : a);
        if (r() < 0.3) m = pick(r, cand);
      } else {
        const dir = r() < 0.5 ? -1 : 1;
        let d = 0;
        while (degree(root + 36, d) < prev) d++;
        m = degree(root + 36, d + dir, prog[b] % 7 === 4);
      }
      m = Math.max(root + 36, Math.min(root + 55, m));
      parts.lead.push(ev(b * 16 + s, m, len, s % 4 === 0 ? 1 : 0.82));
      prev = m;
    });
  }

  const shape = pick(r, [[0, 1, 2, 3, 2, 1], [0, 1, 2, 1], [0, 2, 1, 3], [3, 2, 1, 0, 1, 2]]);
  parts.arp = [];
  for (let b = 0; b < 4; b++) {
    const ch = triad(root + 48, prog[b]);
    const tones = [ch[0], ch[1], ch[2], ch[0] + 12];
    for (let s = 0; s < 16; s++) parts.arp.push(ev(b * 16 + s, tones[shape[s % shape.length]], 1, s % 4 === 0 ? 1 : 0.62));
  }

  parts.pad = [];
  for (let b = 0; b < 4; b++) for (const m of triad(root + 36, prog[b])) parts.pad.push(ev(b * 16, m - 12, 16, 0.7));

  parts.chant = pick(r, CHANTS).map(([s, vowel]) => ev(s, root + 24 + pick(r, [0, 0, 3, 7]), 3, 1, vowel));

  const st = pick(r, STABS);
  parts.stab = st.flatMap((s) => triad(root + 48, prog[(Math.floor(s / 16) * 2) % 4]).map((m) => ev(s, m, 2, 0.9)));

  parts.riser = [ev(0, root + 36, 64)];

  return { seed: seed >>> 0, root, key: keyName(pc), prog, parts };
}

export function loopOffset(when, t0, loop) {
  const k = (when - t0) / loop;
  return Math.max(0, (k - Math.floor(k + 1e-9)) * loop);
}

const nextOn = (unit) => (now, t0, lead = 0.03) => t0 + Math.max(0, Math.ceil((now + lead - t0) / unit - 1e-9)) * unit;
export const nextBeat = nextOn(BEAT);
export const nextStep = nextOn(STEP);
export const nextBar = nextOn(BAR);

export function hitLevel(events, bars, t, decay = 9) {
  if (!events.length || t < 0) return 0;
  const loop = bars * BAR, x = t % loop, s = x / STEP;
  let last = -Infinity;
  for (const e of events) if (e.step <= s + 1e-9 && e.step > last) last = e.step;
  if (last === -Infinity) last = Math.max(...events.map((e) => e.step)) - bars * STEPS;
  return Math.exp(-decay * (x - last * STEP));
}

export function combLayout(w, h, { top = 0.36, bottom = 0.86, wide = 0.94 } = {}) {
  const spanX = 2 * (Math.sqrt(3) * 1.5 + Math.sqrt(3) / 2), spanY = 8;
  const s = Math.max(8, Math.min(w * wide / spanX, h * (bottom - top) / spanY));
  const cx = w / 2, cy = h * (top + bottom) / 2;
  const cells = PARTS.map((p) => ({ id: p.id, x: cx + s * Math.sqrt(3) * (p.q + p.r / 2), y: cy + s * 1.5 * p.r }));
  return { cx, cy, s, cells };
}

export function signature(data, n = 256) {
  const out = new Uint8Array(n);
  if (!data || !data.length) return out;
  const per = data.length / n;
  let max = 1e-9;
  const peaks = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let p = 0;
    const a = Math.floor(i * per), b = Math.min(data.length, Math.floor((i + 1) * per));
    for (let j = a; j < b; j++) { const v = Math.abs(data[j]); if (v > p) p = v; }
    peaks[i] = p; if (p > max) max = p;
  }
  for (let i = 0; i < n; i++) out[i] = Math.round(255 * Math.sqrt(peaks[i] / max));
  return out;
}

export function logBands(bins, rate, out, lo = 30, hi = 14000) {
  const n = out.length, nyq = rate / 2, per = bins.length / nyq;
  for (let i = 0; i < n; i++) {
    const f0 = lo * (hi / lo) ** (i / n), f1 = lo * (hi / lo) ** ((i + 1) / n);
    const a = Math.min(bins.length - 1, Math.floor(f0 * per)), b = Math.min(bins.length, Math.max(a + 1, Math.ceil(f1 * per)));
    let m = 0;
    for (let j = a; j < b; j++) if (bins[j] > m) m = bins[j];
    out[i] = m;
  }
  return out;
}

export function driveCurve(drive, n = 2048) {
  const c = new Float32Array(n), k = Math.tanh(drive);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(drive * x) / k; }
  return c;
}

export function foldCurve(amount, n = 2048) {
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.sin(amount * Math.tanh(1.6 * x)); }
  return c;
}

export function hallImpulse(rate, seconds = 2.4, seed = 7) {
  const n = Math.floor(rate * seconds), r = rng(seed), out = [new Float32Array(n), new Float32Array(n)];
  for (const ch of out) {
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate, k = 0.25 + 0.7 * Math.min(1, t / seconds);
      lp += (1 - k) * ((r() * 2 - 1) - lp);
      ch[i] = lp * Math.exp(-4.2 * t / seconds) * (t < 0.012 ? t / 0.012 : 1);
    }
  }
  return out;
}

export function foldTail(ch, loopLen) {
  const out = ch.slice(0, loopLen);
  for (let i = loopLen; i < ch.length; i++) out[(i - loopLen) % loopLen] += ch[i];
  return out;
}

export function pump(t, depth = 0.7) {
  const b = t / BEAT;
  const x = Math.max(0, b - Math.floor(b + 1e-9));
  return 1 - depth * Math.exp(-x * 7);
}

const CLIP_MIMES = ["video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];

export function clipMime(supported) {
  for (const m of CLIP_MIMES) {
    let ok = false;
    try { ok = !!supported(m); } catch { ok = false; }
    if (ok) return m;
  }
  return "";
}

export const clipExt = (mime) => /mp4/.test(mime || "") ? "mp4" : "webm";

export function clipName(date, mime) {
  const p = (n) => String(n).padStart(2, "0");
  return `shyp-${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}.${clipExt(mime)}`;
}

export function cropNineSixteen(w, h) {
  if (w / h > 9 / 16) { const sw = Math.round(h * 9 / 16); return { sx: Math.round((w - sw) / 2), sy: 0, sw, sh: h }; }
  const sh = Math.round(w * 16 / 9);
  return { sx: 0, sy: Math.round((h - sh) / 2), sw: w, sh };
}
