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

export const LOOPS = new Set(["beat", "tone", "vox", "pad"]);

export const SOUNDS = [
  { id: "gabber", kind: "beat", group: 0, bars: 1, base: 30, gain: 1 },
  { id: "tok", kind: "beat", group: 0, bars: 1, gain: 0.62 },
  { id: "screech", kind: "tone", group: 1, bars: 1, base: 82.4, gain: 0.5 },
  { id: "clap", kind: "beat", group: 2, bars: 2, gain: 0.55 },
  { id: "raw", kind: "beat", group: 0, bars: 2, base: 23.5, gain: 0.85 },
  { id: "hat", kind: "beat", group: 2, bars: 1, gain: 0.32 },
  { id: "boom", kind: "beat", group: 0, bars: 4, base: 22.1, gain: 0.7 },
  { id: "hoover", kind: "tone", group: 1, bars: 4, base: 76.3, gain: 0.42 },
  { id: "shout", kind: "vox", group: 3, bars: 2, gain: 0.55 },
  { id: "riser", kind: "rise", group: 3, gain: 0.45 },
  { id: "impact", kind: "hit", group: 3, gain: 0.8 },
  { id: "acid", kind: "tone", group: 1, bars: 1, base: 42.4, gain: 0.45 },
  { id: "screech2", kind: "tone", group: 1, bars: 2, base: 86.4, gain: 0.4 },
  { id: "growl", kind: "vox", group: 3, bars: 4, gain: 0.5 },
  { id: "metal", kind: "beat", group: 2, bars: 2, gain: 0.35 },
  { id: "saw", kind: "tone", group: 1, bars: 2, base: 52, gain: 0.3 },
  { id: "laser", kind: "beat", group: 2, bars: 2, gain: 0.4 },
  { id: "choir", kind: "pad", group: 3, bars: 4, base: 55, gain: 0.4 },
  { id: "siren", kind: "hit", group: 3, gain: 0.4 },
  { id: "drone", kind: "pad", group: 3, bars: 4, gain: 0.45 },
  { id: "robot", kind: "vox", group: 3, bars: 2, gain: 0.5 },
  { id: "vox", kind: "pad", group: 3, bars: 4, base: 65.1, gain: 0.42 },
  { id: "crash", kind: "hit", group: 2, gain: 0.45 },
  { id: "horn", kind: "hit", group: 3, gain: 0.45 },
  { id: "ufo", kind: "hit", group: 3, gain: 0.4 },
  { id: "scratch", kind: "hit", group: 2, gain: 0.5 },
  { id: "glitch", kind: "hit", group: 3, gain: 0.45 },
  { id: "reverse", kind: "rise", group: 2, gain: 0.45 },
];

export const soundIndex = (id) => SOUNDS.findIndex((s) => s.id === id);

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

export function near(pc, base) {
  const k = Math.round((base - pc) / 12);
  return pc + 12 * k;
}

export function rate(midi, base) {
  return base == null || midi == null ? 1 : 2 ** ((midi - base) / 12);
}

const ev = (step, midi = null, len = 1, vel = 1) => ({ step, midi, len, vel });

const RIFFS = [
  [0, 2, 3, 6, 8, 10, 11, 14],
  [0, 1, 3, 4, 6, 8, 9, 11, 12, 14],
  [2, 3, 6, 7, 10, 11, 14, 15],
  [0, 3, 6, 8, 11, 14],
  [0, 2, 4, 5, 8, 10, 12, 13],
];
const SHOUTS = [[0, 24], [0, 6, 16, 22], [8, 24, 28], [0, 12, 16, 28]];
const STABS = [[0, 3, 6, 10, 16, 19, 22], [0, 6, 12, 16, 22, 28], [2, 6, 10, 14, 18, 22, 26, 30], [0, 3, 8, 11, 16, 19, 24, 27]];

function riff(r, root, base, steps, bars) {
  const gate = pick(r, RIFFS), out = [];
  const home = near(root % 12, base);
  const ivs = [0, 0, 12, 7, 3, 8, 0, -2, 12, 5, -12, -5].filter((iv) => Math.abs(home + iv - base) <= 12);
  for (let b = 0; b < bars; b++) {
    gate.forEach((s, i) => {
      const iv = i === 0 ? 0 : pick(r, ivs);
      const m = inKey(root, home + iv) ? home + iv : home;
      out.push(ev(b * 16 + s, m, s + 2 === gate[i + 1] ? 2 : 1, i === 0 ? 1 : 0.8 + 0.2 * r()));
    });
  }
  return out.filter((e) => e.step < steps);
}

export function compose(seed) {
  const r = rng(seed);
  const pc = pick(r, ROOTS);
  const root = 24 + pc;
  const prog = pick(r, PROGS);
  const chordRoot = (b, base) => near(triad(root, prog[b % 4])[0] % 12, base);
  const parts = {};
  const S = (id) => SOUNDS[soundIndex(id)];

  parts.gabber = [0, 4, 8, 12].map((s) => ev(s, near(pc, S("gabber").base), 4));
  parts.tok = [0, 4, 8, 12].map((s) => ev(s, null, 2, 0.9));
  if (r() < 0.6) parts.tok.push(ev(pick(r, [7, 14, 15]), null, 1, 0.55));

  parts.raw = [];
  for (let s = 0; s < 32; s += s < 16 ? 4 : s < 24 ? 2 : 1) {
    const next = s < 16 ? 4 : s < 24 ? 2 : 1;
    parts.raw.push(ev(s, near(pc, S("raw").base) + Math.round(7 * s / 31), next, 0.55 + 0.45 * s / 31));
  }

  parts.boom = [];
  for (let b = 0; b < 4; b++) {
    const m = chordRoot(b, S("boom").base);
    parts.boom.push(ev(b * 16, m, 6), ev(b * 16 + 10, m, 4, 0.8));
  }

  parts.clap = [ev(4), ev(12), ev(20), ev(28)];
  if (r() < 0.5) parts.clap.push(ev(31, null, 1, 0.45));

  const dense = r();
  parts.hat = [];
  for (let s = 0; s < 16; s++) {
    if (s % 4 === 2) parts.hat.push(ev(s, null, 2, 1));
    else if (s % 4 !== 0 && r() < dense * 0.5) parts.hat.push(ev(s, null, 1, 0.4 + 0.2 * r()));
  }

  const k = pick(r, [5, 7, 9]), rot = Math.floor(r() * 16);
  parts.metal = euclid(k, 16, rot).flatMap((s) => [ev(s, null, 1, 0.85), ev(16 + s, null, 1, 0.7)]);
  parts.laser = pick(r, [[11, 27], [6, 22, 30], [14, 30], [3, 19]]).map((s) => ev(s, null, 4, 1));

  parts.screech = riff(r, root, S("screech").base, 16, 1);
  parts.screech2 = riff(r, root, S("screech2").base, 32, 2);
  parts.acid = Array.from({ length: 16 }, (_, s) => s).filter((s) => s % 4 !== 0 || r() < 0.8).map((s) => {
    const m = near(pc, S("acid").base) + pick(r, [0, 0, 0, 12, 7, 3, -2]);
    return ev(s, inKey(root, m) ? m : near(pc, S("acid").base), 1, s % 4 === 2 ? 1 : 0.7);
  });
  parts.hoover = [];
  for (let b = 0; b < 4; b++) {
    const m = chordRoot(b, S("hoover").base);
    parts.hoover.push(ev(b * 16, m, 6), ev(b * 16 + 8, m + (r() < 0.5 ? 0 : 12), 6, 0.85));
  }
  parts.saw = pick(r, STABS).flatMap((s) => triad(near(pc, S("saw").base), prog[(Math.floor(s / 16) * 2) % 4]).map((m) => ev(s, m, 2, 0.8)));

  parts.shout = pick(r, SHOUTS).map((s) => ev(s, null, 8));
  parts.growl = [ev(pick(r, [0, 16, 32]), null, 16), ev(48 + pick(r, [0, 8]), null, 12, 0.85)];
  parts.robot = [ev(pick(r, [24, 28, 12]), null, 6)];

  parts.choir = [0, 1, 2, 3].map((b) => ev(b * 16, chordRoot(b, S("choir").base), 16, 0.9));
  parts.vox = [0, 1, 2, 3].map((b) => {
    const m = chordRoot(b, S("vox").base) + pick(r, [0, 7]);
    return ev(b * 16, inKey(root, m) ? m : chordRoot(b, S("vox").base), 16, 0.85);
  });
  parts.drone = [ev(0, null, 64)];

  for (const s of SOUNDS) {
    if (s.base == null || !parts[s.id]) continue;
    const reach = s.id === "raw" ? 14 : 12;
    for (const e of parts[s.id]) {
      if (e.midi == null) continue;
      while (e.midi - s.base > reach) e.midi -= 12;
      while (s.base - e.midi > reach) e.midi += 12;
    }
  }

  return { seed: seed >>> 0, root, pc, key: keyName(pc), prog, parts };
}

export function loopOffset(when, t0, loop) {
  const k = (when - t0) / loop;
  return Math.max(0, (k - Math.floor(k + 1e-9)) * loop);
}

const nextOn = (unit) => (now, t0, lead = 0.03) => t0 + Math.max(0, Math.ceil((now + lead - t0) / unit - 1e-9)) * unit;
export const nextBeat = nextOn(BEAT);
export const nextStep = nextOn(STEP);
export const nextBar = nextOn(BAR);

export function riseStart(now, t0, dur, lead = 0.03) {
  let b = nextBar(now + dur, t0, lead);
  while (b - dur < now + lead) b += BAR;
  return b - dur;
}

export function hitLevel(events, bars, t, decay = 9) {
  if (!events.length || t < 0) return 0;
  const loop = bars * BAR, x = t % loop, s = x / STEP;
  let last = -Infinity;
  for (const e of events) if (e.step <= s + 1e-9 && e.step > last) last = e.step;
  if (last === -Infinity) last = Math.max(...events.map((e) => e.step)) - bars * STEPS;
  return Math.exp(-decay * (x - last * STEP));
}

const SQ3 = Math.sqrt(3);
const hexXY = (q, r) => [SQ3 * (q + r / 2), 1.5 * r];

export function combCells(n) {
  const all = [];
  for (let q = -5; q <= 5; q++) for (let r = -5; r <= 5; r++) {
    if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) > 5) continue;
    const [x, y] = hexXY(q, r);
    const a = Math.atan2(x, -y);
    all.push({ q, r, d: x * x + (y / 1.35) ** 2, a: a < 0 ? a + 2 * Math.PI : a });
  }
  all.sort((u, v) => u.d - v.d || u.a - v.a);
  return all.slice(0, n).map(({ q, r }) => ({ q, r }));
}

export function combLayout(w, h, n = SOUNDS.length, { top = 0.36, bottom = 0.86, wide = 0.94 } = {}) {
  const ax = combCells(n);
  const pts = ax.map(({ q, r }) => hexXY(q, r));
  const minX = Math.min(...pts.map((p) => p[0])) - SQ3 / 2, maxX = Math.max(...pts.map((p) => p[0])) + SQ3 / 2;
  const minY = Math.min(...pts.map((p) => p[1])) - 1, maxY = Math.max(...pts.map((p) => p[1])) + 1;
  const s = Math.max(6, Math.min(w * wide / (maxX - minX), h * (bottom - top) / (maxY - minY)));
  const cx = w / 2 - s * (minX + maxX) / 2, cy = h * (top + bottom) / 2 - s * (minY + maxY) / 2;
  const cells = ax.map(({ q, r }, i) => ({ q, r, x: cx + s * pts[i][0], y: cy + s * pts[i][1] }));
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
