import { clampDancers, DANCE_LOOKS } from "./dance.js";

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
  { id: "techno", name: "RauteMusik Techno", genre: "gTechno", credit: "RauteMusik.FM · Techno", logo: "techno.svg", url: "https://streams.rautemusik.fm/techno/mp3-192" },
  { id: "hardtekk", name: "HardTEKK Radio", genre: "gHardtekk", credit: "laut.fm · HardTEKK Radio", logo: "hardtekk.jpg", url: "https://hardtekk-radio.stream.laut.fm/hardtekk-radio" },
  { id: "hardtechno", name: "Loca FM Hard Techno", genre: "gHardTechno", credit: "Loca FM · Hard Techno", logo: "loca-hard-techno.png", url: "https://s2.we4stream.com/listen/loca_hard_techno/live" },
  { id: "schranz", name: "Schranz", genre: "gSchranz", credit: "laut.fm · Schranz", logo: "schranz.png", url: "https://schranz.stream.laut.fm/schranz" },
  { id: "acid", name: "Dark Singularity", genre: "gAcid", credit: "laut.fm · Dark Singularity Radio", logo: null, url: "https://darksingularityradio.stream.laut.fm/dark_singularity_radio" },
  { id: "darkmind", name: "Darkmind Radio", genre: "gDark", credit: "laut.fm · Darkmind Radio", logo: "darkmind.png", url: "https://darkmindradio.stream.laut.fm/darkmindradio" },
  { id: "tekknosucht", name: "Tekknosucht", genre: "gHardtekk", credit: "laut.fm · Tekknosucht", logo: "tekknosucht.webp", url: "https://tekknosucht.stream.laut.fm/tekknosucht" },
  { id: "minimal", name: "Technolovers Minimal", genre: "gMinimal", credit: "Technolovers.fm · Minimal", logo: "technolovers-minimal.webp", url: "https://stream.technolovers.fm/minimal" },
  { id: "psy", name: "Bluffphonica", genre: "gPsy", credit: "laut.fm · Bluffphonica", logo: "bluffphonica.webp", url: "https://bluffphonica.stream.laut.fm/bluffphonica" },
  { id: "dnb", name: "DnBzone", genre: "gDnb", credit: "laut.fm · DnBzone", logo: "dnbzone.webp", url: "https://dnbzone.stream.laut.fm/dnbzone" },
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

const wrap360 = (d) => ((d % 360) + 360) % 360;
export const ringAngle = (dx, dy) => wrap360(Math.atan2(dx, -dy) * 180 / Math.PI);

export function hueSpan(g) {
  const c = clampGrade(g);
  return { from: wrap360(c.hueFrom), width: hueWidth(c.hueFrom, c.hueTo) * 360 };
}

export function setHueSpan(g, from, width) {
  const w = clamp(width, 0, 360);
  if (w >= 359.5) return clampGrade({ ...g, hueFrom: 0, hueTo: 360 });
  const f = Math.round(wrap360(from));
  return clampGrade({ ...g, hueFrom: f, hueTo: Math.round(wrap360(f + w)) });
}

export function dragHueEnd(g, end, angle) {
  const { from, width } = hueSpan(g), to = from + width;
  return end === "from" ? setHueSpan(g, angle, wrap360(to - angle)) : setHueSpan(g, from, wrap360(angle - from));
}

export const rotateHue = (g, delta) => { const { from, width } = hueSpan(g); return width >= 359.5 ? clampGrade(g) : setHueSpan(g, from + delta, width); };

const PHASE = [0, 120, 240];
export const TINT_K = 0.6;

export function tintGains(angle, amount) {
  const a = clamp(amount, 0, 1);
  const [r, g, b] = PHASE.map((p) => clamp(1 + TINT_K * a * Math.cos((angle - p) * Math.PI / 180), 0, 2));
  return { r, g, b };
}

export function tintOf({ r = 1, g = 1, b = 1 } = {}) {
  let x = 0, y = 0;
  [r, g, b].forEach((v, i) => { const p = PHASE[i] * Math.PI / 180; x += (v - 1) * Math.cos(p); y += (v - 1) * Math.sin(p); });
  x *= 2 / (3 * TINT_K); y *= 2 / (3 * TINT_K);
  return { angle: wrap360(Math.atan2(y, x) * 180 / Math.PI), amount: clamp(Math.hypot(x, y), 0, 1) };
}

export const toUnit = (v, [lo, hi], log = false) => clamp(log ? Math.log(v / lo) / Math.log(hi / lo) : (v - lo) / (hi - lo), 0, 1);
export const fromUnit = (t, [lo, hi], log = false) => { const u = clamp(t, 0, 1); return log ? lo * Math.pow(hi / lo, u) : lo + u * (hi - lo); };

export const PALETTES = [
  { id: "acid", key: "pAcid", hueFrom: 70, hueTo: 110, sat: 1.2 },
  { id: "ice", key: "pIce", hueFrom: 170, hueTo: 230, sat: 1 },
  { id: "hell", key: "pHell", hueFrom: 345, hueTo: 40, sat: 1.2 },
  { id: "neon", key: "pNeon", hueFrom: 180, hueTo: 300, sat: 1.3 },
  { id: "dusk", key: "pDusk", hueFrom: 280, hueTo: 40, sat: 1 },
  { id: "full", key: "pFull", hueFrom: 0, hueTo: 360, sat: 1 },
];
export const applyPalette = (g, p) => clampGrade({ ...g, hueFrom: p.hueFrom, hueTo: p.hueTo, sat: p.sat });
export const paletteOf = (g) => { const c = clampGrade(g); return PALETTES.find((p) => p.hueFrom === c.hueFrom && p.hueTo === c.hueTo && p.sat === c.sat)?.id || ""; };

export const MAX_VIS = 4, MAX_IMG = 3;
export const DIVS = [0.5, 1, 2, 4];
export const MIN_SIDE = 0.12;
export const LAYER_BYTES = 16;
const num = (v, lo, hi, d) => { const n = Number(v); return v !== null && v !== "" && Number.isFinite(n) ? clamp(n, lo, hi) : d; };

export const AUTO_LAYER = { id: "auto", kind: "vis", fam: "auto", full: true, x: 0, y: 0, w: 1, h: 1, op: 1, div: 1, react: 1, pulse: 0, aspect: 1, hidden: false };
export const DASH = { mode: "mix", pool: [...RULES.pool], every: PHRASE, layers: [AUTO_LAYER], dancers: [], look: "paper" };

export const DANCE_LAYER = { id: "dance", kind: "dance", fam: null, full: true, x: 0, y: 0, w: 1, h: 1, op: 1, div: 1, react: 1, pulse: 0, aspect: 1, hidden: false };

export function clampLayer(l = {}) {
  if (l.kind === "dance") return { ...DANCE_LAYER, op: num(l.op, 0, 1, 1), hidden: !!l.hidden };
  const kind = l.kind === "img" ? "img" : "vis";
  const auto = kind === "vis" && (l.fam === "auto" || l.id === "auto");
  const fam = kind === "img" ? null : auto ? "auto" : visualIndex(l.fam) >= 0 ? l.fam : VISUALS[0].id;
  const w = num(l.w, MIN_SIDE, 1, 1), h = num(l.h, MIN_SIDE, 1, 1);
  return {
    id: auto ? "auto" : kind === "vis" ? `vis-${fam}` : String(l.id || "").slice(0, 40) || "img",
    kind, fam, full: l.full === undefined ? kind === "vis" : !!l.full,
    x: num(l.x, 0, 1 - w, (1 - w) / 2), y: num(l.y, 0, 1 - h, (1 - h) / 2), w, h,
    op: num(l.op, 0, 1, 1), div: DIVS.includes(Number(l.div)) ? Number(l.div) : 1,
    react: num(l.react, 0, 1, 1), pulse: num(l.pulse, 0, 1, kind === "img" ? 0.5 : 0),
    aspect: num(l.aspect, 0.1, 10, 1), hidden: !!l.hidden,
  };
}

export function clampDash(d = {}) {
  const r = clampRules({ mode: "mix", pool: d.pool, every: d.every });
  const seen = new Set(), layers = [];
  let vis = 0, img = 0;
  for (const raw of Array.isArray(d.layers) ? d.layers : []) {
    const l = clampLayer(raw);
    if (seen.has(l.id)) continue;
    if (l.kind === "img" && (l.id === "img" || ++img > MAX_IMG)) continue;
    if (l.kind === "vis" && l.fam !== "auto" && ++vis > MAX_VIS) continue;
    seen.add(l.id); layers.push(l);
  }
  if (!seen.has("auto")) layers.unshift({ ...AUTO_LAYER });
  const dancers = clampDancers(d.dancers);
  const kept = dancers.length ? layers : layers.filter((l) => l.kind !== "dance");
  if (dancers.length && !seen.has("dance")) kept.push({ ...DANCE_LAYER });
  return { mode: d.mode === "pick" ? "pick" : "mix", pool: r.pool, every: r.every, layers: kept, dancers, look: DANCE_LOOKS.includes(d.look) ? d.look : DANCE_LOOKS[0] };
}

const ownLayer = (l) => l.kind === "img" || l.kind === "dance";
export const shownLayers = (d) => d.layers.filter((l) => !l.hidden && (ownLayer(l) || (d.mode === "mix" ? l.fam === "auto" : l.fam !== "auto")));
export const listedLayers = (d) => d.layers.filter((l) => ownLayer(l) || (d.mode === "mix" ? l.fam === "auto" : l.fam !== "auto"));
export const picks = (d) => d.layers.filter((l) => l.kind === "vis" && l.fam !== "auto").map((l) => l.fam);

export function togglePick(d, fam) {
  const id = `vis-${fam}`;
  if (d.layers.some((l) => l.id === id)) return clampDash({ ...d, layers: d.layers.filter((l) => l.id !== id) });
  if (picks(d).length >= MAX_VIS || visualIndex(fam) < 0) return d;
  const layers = [...d.layers];
  let at = 0;
  layers.forEach((l, i) => { if (l.kind === "vis") at = i + 1; });
  layers.splice(at, 0, clampLayer({ kind: "vis", fam, full: true }));
  return clampDash({ ...d, layers });
}

export function addImage(d, id, aspect, frameAspect = 9 / 16) {
  if (d.layers.filter((l) => l.kind === "img").length >= MAX_IMG) return d;
  const a = clamp(Number(aspect) || 1, 0.1, 10);
  let w = 0.7, h = (w * frameAspect) / a;
  if (h > 0.7) { w *= 0.7 / h; h = 0.7; }
  w = Math.max(MIN_SIDE, w); h = Math.max(MIN_SIDE, h);
  return clampDash({ ...d, layers: [...d.layers, { id, kind: "img", full: false, x: (1 - w) / 2, y: (1 - h) / 2, w, h, aspect: a, op: 1, div: 1, pulse: 0.5 }] });
}

export const removeLayer = (d, id) => (id === "auto" ? d : clampDash({ ...d, layers: d.layers.filter((l) => l.id !== id) }));

export const setLayer = (d, id, patch) => clampDash({ ...d, layers: d.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)) });

export function raise(d, id, dir) {
  const shown = new Set(listedLayers(d).map((l) => l.id));
  const layers = [...d.layers];
  const i = layers.findIndex((l) => l.id === id);
  if (i < 0) return d;
  let j = i + dir;
  while (j >= 0 && j < layers.length && !shown.has(layers[j].id)) j += dir;
  if (j < 0 || j >= layers.length) return d;
  [layers[i], layers[j]] = [layers[j], layers[i]];
  return { ...d, layers };
}

export function moveRect(l, dx, dy) {
  return { x: clamp(l.x + dx, 0, 1 - l.w), y: clamp(l.y + dy, 0, 1 - l.h) };
}

export function resizeRect(l, corner, dx, dy) {
  let x0 = l.x, y0 = l.y, x1 = l.x + l.w, y1 = l.y + l.h;
  if (corner.includes("l")) x0 = clamp(x0 + dx, 0, x1 - MIN_SIDE); else x1 = clamp(x1 + dx, x0 + MIN_SIDE, 1);
  if (corner.includes("t")) y0 = clamp(y0 + dy, 0, y1 - MIN_SIDE); else y1 = clamp(y1 + dy, y0 + MIN_SIDE, 1);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function stageRect(l, frame) {
  if (l.full) return [0, 0, 1, 1];
  return [frame.x + l.x * frame.w, frame.y + l.y * frame.h, frame.x + (l.x + l.w) * frame.w, frame.y + (l.y + l.h) * frame.h];
}

const u16 = (out, i, v) => { const n = Math.round(clamp(v, 0, 1) * 65535); out[i] = n & 255; out[i + 1] = n >> 8; };

export function packLayers(out, d, frame, slotOf = () => -1) {
  out.fill(0);
  let n = 0;
  for (const l of shownLayers(d)) {
    if (n * LAYER_BYTES >= 255 - LAYER_BYTES) break;
    const slot = l.kind === "img" ? slotOf(l.id) : -1;
    if (l.kind === "img" && slot < 0) continue;
    const o = n * LAYER_BYTES, [x0, y0, x1, y1] = stageRect(l, frame);
    out[o] = l.kind === "dance" ? 3 : l.kind === "img" ? 2 : 1;
    out[o + 1] = l.kind === "img" ? slot : l.fam === "auto" ? 255 : visualIndex(l.fam);
    u16(out, o + 2, x0); u16(out, o + 4, y0); u16(out, o + 6, x1); u16(out, o + 8, y1);
    out[o + 10] = Math.round(l.op * 255);
    out[o + 11] = DIVS.indexOf(l.div);
    out[o + 12] = Math.round(l.react * 255);
    out[o + 13] = Math.round(l.pulse * 255);
    u16(out, o + 14, l.aspect / 10);
    n++;
  }
  out[255] = n;
  return n;
}
