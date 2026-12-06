/**
 * # dance — dancers on a beat: who dances, where they stand, which frame of which move they show
 *
 * Pure model and timing for a board of dancers (takt): a dancer is a rigged character placed in the clip frame
 * with a size and a turn; every dancer of one character shows the same pose, so a frame poses each character once.
 * The pose is read off the beat clock — the clip time is the beat count inside the move's loop — so the dancers
 * never drift from the track and never need a correction.
 * @module
 */

import { DEFAULT_MOVES, isServedMove } from "./moves.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const frac = (x) => x - Math.floor(x);

/** The most moves a board chooses from. */
export const MAX_MOVES = 400;
/** The chosen moves: moves with a clip only, once each, at most MAX_MOVES; nothing chosen is the starred set. Pure. */
export function clampMoves(raw) {
  const ids = [...new Set((Array.isArray(raw) ? raw : []).filter((id) => typeof id === "string" && isServedMove(id)))].slice(0, MAX_MOVES);
  return ids.length ? ids : DEFAULT_MOVES.slice();
}
const num = (v, lo, hi, d) => { const n = Number(v); return v !== null && v !== "" && v !== undefined && Number.isFinite(n) ? clamp(n, lo, hi) : d; };

/** The most dancers a board holds. */
export const MAX_DANCERS = 100;
/** The tempo the bundled Mixamo moves were cut at; a clip spans `round(duration · CLIP_BPM / 60)` beats. */
export const CLIP_BPM = 125;
/** Beats between two moves. */
export const PHRASE_BEATS = 16;
/** How the dancers are drawn: cut white paper, or soft shadows. */
export const DANCE_LOOKS = ["paper", "shadow"];
/** Width ÷ height of one posed character tile. */
export const TILE_ASPECT = 0.75;
/** Above this tempo the dancers move at half time, as people do on hardstyle. */
export const HALF_TIME_BPM = 150;
/** Smallest dancer height, as a share of the frame. */
export const MIN_DANCER = 0.06;

/** The bundled characters: `{ id, name }`; the body is `castUrl(id)`, the face `avatarUrl(id)`. */
export const DANCE_CAST = [
  { id: "kaya", name: "Kaya" }, { id: "michelle", name: "Michelle" }, { id: "arissa", name: "Arissa" },
  { id: "eve", name: "Eve" }, { id: "sophie", name: "Sophie" }, { id: "nightshade", name: "Nightshade" },
  { id: "louise", name: "Louise" }, { id: "kachujin", name: "Kachujin" }, { id: "jolleen", name: "Jolleen" },
  { id: "pirate", name: "Pirate" }, { id: "akai", name: "Akai" },
];
const ASSETS = "/afterdark/assets/";
/** The GLB of a bundled character. */
export const castUrl = (id) => `${ASSETS}${id}.glb`;
/** The face of a bundled character. */
export const avatarUrl = (id) => `${ASSETS}av-${id}.png`;
/** True for a bundled character id. */
export const isCast = (id) => DANCE_CAST.some((c) => c.id === id);

/** How many beats a clip of `duration` seconds spans at `CLIP_BPM`, at least 1. Pure. */
export const clipBeats = (duration, bpm = CLIP_BPM) => Math.max(1, Math.round((Number(duration) || 0) * bpm / 60));

/**
 * The time inside a looping clip that matches the beat clock: beat `beatIndex` plus `beatPhase` of the next, taken
 * modulo the clip's `beats`. At `beatPhase` 0 the clip sits on a beat boundary. Pure.
 */
export function clipTime(duration, beats, beatIndex, beatPhase) {
  const n = Math.max(1, Math.round(beats) || 1), d = Math.max(0, Number(duration) || 0);
  const b = (((Math.floor(beatIndex) || 0) % n) + n) % n + frac(Number(beatPhase) || 0);
  return (b / n) * d;
}

/** The dancers' beat clock: the track's, or half of it above `HALF_TIME_BPM`. Returns `{ index, phase }`. Pure. */
export function danceBeat(beatIndex, beatPhase, bpm) {
  const i = Math.floor(beatIndex) || 0, p = frac(Number(beatPhase) || 0);
  if (!(bpm > HALF_TIME_BPM)) return { index: i, phase: p };
  const odd = ((i % 2) + 2) % 2;
  return { index: Math.floor(i / 2), phase: (odd + p) / 2 };
}

const mix = (n) => { let h = (n | 0) ^ 0x9e3779b9; h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return (h ^ (h >>> 16)) >>> 0; };

/**
 * The move for a phrase: changes every `PHRASE_BEATS` beats, differs between characters through `salt`, and never
 * repeats the previous phrase's move when there are two or more. Pure.
 */
export function phraseMove(moves, beatIndex, salt = 0) {
  const list = Array.isArray(moves) ? moves : [];
  if (!list.length) return null;
  if (list.length === 1) return list[0];
  const at = (p) => mix(p * 7919 + salt * 104729) % list.length;
  const p = Math.floor((Math.floor(beatIndex) || 0) / PHRASE_BEATS);
  const i = at(p), j = at(p - 1);
  return list[i === j ? (i + 1) % list.length : i];
}

/** A dancer as stored: `{ id, cast, x, y, w, h, rot, flip }` — x, y, w, h in the clip frame (0..1), rot in degrees. Pure. */
export function clampDancer(d = {}) {
  const h = num(d.h, MIN_DANCER, 1, 0.3), w = num(d.w, MIN_DANCER * TILE_ASPECT, 1, h * TILE_ASPECT * 16 / 9);
  return {
    id: String(d.id || "").slice(0, 24) || "d",
    cast: String(d.cast || DANCE_CAST[0].id).slice(0, 60),
    x: num(d.x, -w / 2, 1 - w / 2, (1 - w) / 2), y: num(d.y, -h / 2, 1 - h / 2, (1 - h) / 2), w, h,
    rot: ((num(d.rot, -1e6, 1e6, 0) % 360) + 540) % 360 - 180,
    flip: !!d.flip,
  };
}

/** A stored list made safe: at most `MAX_DANCERS`, unique ids. Pure. */
export function clampDancers(list) {
  const seen = new Set(), out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    if (out.length >= MAX_DANCERS) break;
    const d = clampDancer(raw);
    if (seen.has(d.id)) continue;
    seen.add(d.id); out.push(d);
  }
  return out;
}

/** The next free id for a dancer in `list`. Pure. */
export const nextDancerId = (list) => { let n = list.length + 1; const ids = new Set(list.map((d) => d.id)); while (ids.has(`d${n}`)) n++; return `d${n}`; };

/**
 * The place of the `i`-th dancer in a fresh line-up: rows of up to five, each row back a little higher and smaller,
 * odd rows shifted half a step so they stand in the gaps. Returns `{ x, y, w, h }` in the frame for a frame of `frameAspect` (w ÷ h). Pure.
 */
export function formation(i, frameAspect = 9 / 16) {
  const row = Math.floor(i / 5) % 6, col = i % 5;
  const h = 0.22 * Math.pow(0.86, row), w = (h * TILE_ASPECT) / clamp(frameAspect, 0.2, 5);
  const step = 0.17, cx = clamp(0.5 + (col - 2 - (row % 2) / 2) * step, w / 2, 1 - w / 2);
  const base = 0.9 - row * 0.09;
  return { x: cx - w / 2, y: base - h, w, h };
}

/** `list` with one more dancer of `cast` in the next line-up place; unchanged when full. Pure. */
export function addDancer(list, cast, frameAspect = 9 / 16) {
  if (list.length >= MAX_DANCERS) return list;
  const id = nextDancerId(list);
  return clampDancers([...list, { id, cast, flip: list.length % 2 === 1, ...formation(list.length, frameAspect) }]);
}

/** `list` with dancer `id` changed by `patch`. Pure. */
export const setDancer = (list, id, patch) => clampDancers(list.map((d) => (d.id === id ? { ...d, ...patch } : d)));
/** `list` without dancer `id`. Pure. */
export const removeDancer = (list, id) => list.filter((d) => d.id !== id);
/** The distinct characters on the board, in first-seen order. Pure. */
export const castOf = (list) => [...new Set(list.map((d) => d.cast))];

/**
 * The turn, in degrees, from the dancer's centre `(cx, cy)` toward a pointer at `(px, py)`, both in the same
 * pixel space; 0 when the pointer is straight above. Pure.
 */
export const turnToward = (cx, cy, px, py) => Math.atan2(px - cx, cy - py) * 180 / Math.PI;

/** Floats per dancer in `packDancers`. */
export const DANCER_FLOATS = 8;

/**
 * Writes each dancer's sprite into `out` (a Float32Array of `MAX_DANCERS × DANCER_FLOATS`): centre x, centre y,
 * width, height (all in stage units, y down), turn in radians, mirror (±1), tile index, 0. `frame` is the clip
 * frame on the stage `{ x, y, w, h }`; `tileOf(cast)` gives a character's tile, or −1 to skip a character not
 * posed yet. Returns how many were written. Pure.
 */
export function packDancers(out, list, frame, tileOf) {
  let n = 0;
  for (const d of list) {
    if (n >= MAX_DANCERS) break;
    const tile = tileOf(d.cast);
    if (tile < 0) continue;
    const o = n * DANCER_FLOATS;
    out[o] = frame.x + (d.x + d.w / 2) * frame.w;
    out[o + 1] = frame.y + (d.y + d.h / 2) * frame.h;
    out[o + 2] = d.w * frame.w;
    out[o + 3] = d.h * frame.h;
    out[o + 4] = (d.rot * Math.PI) / 180;
    out[o + 5] = d.flip ? -1 : 1;
    out[o + 6] = tile;
    out[o + 7] = 0;
    n++;
  }
  return n;
}
