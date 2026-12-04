export const VISUALS = [
  { id: "flow", kind: 0, label: "vFlow" },
  { id: "cells", kind: 1, label: "vCells" },
  { id: "grid", kind: 1, label: "vGrid" },
  { id: "kaleido", kind: 0, label: "vKaleido" },
  { id: "tunnel", kind: 2, label: "vTunnel" },
  { id: "burst", kind: 2, label: "vBurst" },
  { id: "scope", kind: 3, label: "vScope" },
  { id: "bars", kind: 3, label: "vBars" },
  { id: "lasers", kind: 3, label: "vLasers" },
  { id: "comb", kind: 1, label: "vComb" },
];
export const FAMILIES = VISUALS.length;
export const PHRASE = 16, PALETTE_EVERY = 8, FADE_BEATS = 2;
export const EVERY = [8, 16, 32];
export const ZOOM_PER_BEAT = 0.3;
export const lunge = (phase) => 1 - Math.pow(1 - Math.max(0, Math.min(1, phase)), 3);
const A3 = [0.8191725134, 0.6710436067, 0.5497004779];
const frac = (x) => x - Math.floor(x);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ALL = VISUALS.map((_, i) => i);

export function r3(n, seed = 0) {
  return A3.map((a, i) => frac(0.5 + seed * (i + 1) * 0.618 + n * a));
}

export function nextFamily(cur, prev, u, pool = ALL) {
  const cand = pool.filter((i) => i !== cur);
  if (!cand.length) return cur;
  const w = cand.map((i) => (VISUALS[i].kind !== VISUALS[cur]?.kind ? 3 : 1) * (i === prev ? 0.5 : 1));
  const sum = w.reduce((s, x) => s + x, 0);
  let acc = 0;
  for (let i = 0; i < cand.length; i++) { acc += w[i] / sum; if (u < acc) return cand[i]; }
  return cand[cand.length - 1];
}

export const RULES = { mode: "mix", pool: VISUALS.map((v) => v.id), one: VISUALS[0].id, every: PHRASE };

export function clampRules(r = {}) {
  const ids = new Set(VISUALS.map((v) => v.id));
  const pool = Array.isArray(r.pool) ? VISUALS.map((v) => v.id).filter((id) => r.pool.includes(id)) : [];
  return {
    mode: r.mode === "one" ? "one" : "mix",
    pool: pool.length >= 2 ? pool : [...RULES.pool],
    one: ids.has(r.one) ? r.one : RULES.one,
    every: EVERY.includes(r.every) ? r.every : PHRASE,
  };
}

export const visualIndex = (id) => VISUALS.findIndex((v) => v.id === id);

export function poolOf(r) {
  const c = clampRules(r);
  return c.mode === "one" ? [visualIndex(c.one)] : c.pool.map(visualIndex);
}

export function setRules(s, r) {
  const c = clampRules(r);
  s.pool = poolOf(c); s.every = c.every;
  return s;
}

export function look(n, seed, family) {
  const [a, b, c] = r3(n, seed);
  return {
    family,
    scale: 1 + 3 * a,
    warp: 0.3 + 1.2 * b,
    sym: 3 + Math.floor(c * 6),
    quant: 2 + Math.floor(frac(a + b) * 6),
    hue: frac(seed + a * 0.7 + b * 0.3),
    spread: 0.1 + 0.25 * c,
    sat: 0.7 + 0.3 * b,
    contrast: 0.8 + 0.8 * a,
    spin: c < 0.5 ? -1 : 1,
  };
}

const EASED = ["scale", "warp", "hue", "spread", "sat", "contrast"];
const copy = (l) => ({ ...l });

export function createScore(seed = 0, rules = RULES) {
  const pool = poolOf(rules);
  const a = look(0, seed, pool[Math.floor(frac(seed * 7.31) * pool.length)]);
  return { seed, n: 1, a, cur: copy(a), b: null, fadeAt: -1, mix: 0, prev: -1, phraseAt: 0, beat: -1, bar: -1, flash: 0, fast: 0, slow: 0, lull: 0, zoom: 0, rot: 0, flick: 0, cuts: 0, phrases: 0, pool, every: clampRules(rules).every };
}

function fresh(s) {
  const [u] = r3(s.n, s.seed + 0.37);
  const fam = nextFamily(s.a.family, s.prev, u, s.pool);
  return look(s.n++, s.seed, fam);
}

export function stepScore(s, { beatIndex = 0, beatPhase = 0, bpm = 126, energy = 0, pulse = 0, dt = 0 }) {
  const spb = 60 / Math.max(60, bpm);
  const kf = 1 - Math.exp(-dt / (2 * spb)), ks = 1 - Math.exp(-dt / (32 * spb));
  if (!s.primed) { s.fast = s.slow = energy; s.primed = true; }
  s.fast += (energy - s.fast) * kf;
  s.slow += (energy - s.slow) * ks;
  const newBeat = beatIndex !== s.beat, bar = Math.floor(beatIndex / 4), newBar = bar !== s.bar;
  s.beat = beatIndex;
  if (newBeat) s.flick = beatIndex;
  if (newBeat && !s.b && !s.pool.includes(s.a.family)) { s.b = fresh(s); s.fadeAt = beatIndex; }
  if (newBar) {
    s.bar = bar;
    const quiet = s.fast < 0.7 * s.slow, lull = s.lull;
    s.lull = quiet ? lull + 1 : 0;
    const drop = !quiet && lull >= 2 && s.fast > 1.4 * s.slow && s.fast > 0.12;
    const since = beatIndex - s.phraseAt;
    if (drop) {
      s.prev = s.a.family; s.a = fresh(s); s.cur = copy(s.a); s.b = null; s.mix = 0; s.fadeAt = -1;
      s.flash = 1; s.phraseAt = beatIndex; s.cuts++;
    } else if (since > 0 && since % s.every === 0 && !s.b) {
      s.b = fresh(s); s.fadeAt = beatIndex; s.phrases++;
    } else if (since > 0 && since % PALETTE_EVERY === 0) {
      const [, b2, c2] = r3(s.n++, s.seed + 0.11);
      s.a.hue = frac(s.a.hue + 0.18 + 0.5 * b2); s.a.spread = 0.1 + 0.25 * c2; s.a.sat = 0.7 + 0.3 * b2;
    } else {
      const [m] = r3(s.n++, s.seed + 0.71);
      s.a.hue = frac(s.a.hue + 0.02 * s.a.spin); s.a.warp = clamp(s.a.warp + (m - 0.5) * 0.3, 0.3, 1.5);
    }
  }
  if (s.b) {
    const x = clamp((beatIndex + beatPhase - s.fadeAt) / FADE_BEATS, 0, 1);
    s.mix = x * x * (3 - 2 * x);
    if (x >= 1) { s.prev = s.a.family; s.a = s.b; s.cur = copy(s.b); s.b = null; s.mix = 0; s.fadeAt = -1; }
  }
  const k = clamp(dt * 2.5, 0, 1);
  for (const key of EASED) {
    const t = s.a[key], c = s.cur[key];
    s.cur[key] = key === "hue" ? frac(c + (frac(t - c + 0.5) - 0.5) * k) : c + (t - c) * k;
  }
  s.flash *= Math.exp(-dt * 4);
  s.zoom = (beatIndex + lunge(beatPhase)) * ZOOM_PER_BEAT;
  s.rot = (Math.floor(beatIndex / 4) + lunge(frac(beatIndex / 4 + beatPhase / 4))) * 0.12 * s.a.spin;
  const drive = clamp((s.slow - 0.06) / 0.3, 0, 1);
  const since = beatIndex - s.phraseAt;
  const B = s.b || s.a;
  return {
    ink: [s.a.family, B.family, drive, s.flash],
    mix: s.mix,
    points: [
      s.cur.scale, s.cur.warp, s.a.sym, s.a.quant,
      s.cur.hue, s.cur.spread, s.cur.sat, s.cur.contrast,
      B.scale, B.warp, B.sym, B.quant,
      B.hue, B.spread, B.sat, B.contrast,
      s.zoom, s.rot, frac(since / s.every), bar % 8,
      s.flick, pulse, lunge(beatPhase), 0,
      0, 0, 0, 0,
      0, 0, 0, 0,
    ],
  };
}

export const STATIONS = [
  { id: "techno", name: "RauteMusik Techno", genre: "gTechno", credit: "RauteMusik.FM · Techno", url: "https://streams.rautemusik.fm/techno/mp3-192" },
  { id: "hardtekk", name: "HardTEKK Radio", genre: "gHardtekk", credit: "laut.fm · HardTEKK Radio", url: "https://hardtekk-radio.stream.laut.fm/hardtekk-radio" },
];
export const stationById = (id) => STATIONS.find((s) => s.id === id) || STATIONS[0];

export const GRADE = { hueFrom: 0, hueTo: 360, sat: 1, bright: 1, contrast: 1, gamma: 1, r: 1, g: 1, b: 1 };
export const GRADE_RANGE = {
  hueFrom: [0, 360, 1], hueTo: [0, 360, 1], sat: [0, 2, 0.01], bright: [0, 2, 0.01], contrast: [0, 2, 0.01],
  gamma: [0.2, 3, 0.01], r: [0, 2, 0.01], g: [0, 2, 0.01], b: [0, 2, 0.01],
};

export function clampGrade(g = {}) {
  const out = {};
  for (const [k, [lo, hi]] of Object.entries(GRADE_RANGE)) {
    const v = Number(g[k]);
    out[k] = Number.isFinite(v) ? clamp(v, lo, hi) : GRADE[k];
  }
  return out;
}

export const hueWidth = (from, to) => (to >= from ? to - from : to + 360 - from) / 360;

export function gradeVec(g) {
  const c = clampGrade(g);
  return [c.hueFrom / 360, hueWidth(c.hueFrom, c.hueTo), c.sat, c.bright, c.contrast, c.gamma, c.r, c.g, c.b];
}

export function packGrade(points, g) {
  const [hf, hw, sat, bright, contrast, gamma, r, gr, b] = gradeVec(g);
  points[23] = contrast;
  [hf, hw, sat, bright, gamma, r, gr, b].forEach((x, i) => { points[24 + i] = x; });
  return points;
}
