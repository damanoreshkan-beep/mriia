import { html } from "htm/preact";
import { Fragment } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { atom } from "nanostores";
import { persistentAtom } from "@nanostores/persistent";
import { useStore } from "@nanostores/preact";
import { $displayMode, liteDisplay } from "/_rt/perf.js";
import { T } from "/_rt/i18n.js";
import { useBackLayer } from "/_rt/overlay.js";
import { haptic, wakeLock } from "/_rt/sensors.js";
import { holdAudio } from "/_rt/mediasession.js";
import { gate } from "/_rt/gate.js";
import { VPS_PROXY } from "/_rt/feed.js";
import { Panel, Segmented, Slider, Transport } from "/_rt/ui.js";
import { GlStage } from "/_rt/glstage.js";
import { retryDelay, progressCheck } from "/_rt/tide.js";
import { bassEnergy, stepPulse, idleGroove } from "/_rt/afterdark.js";
import { spectralFlux, stepBeat } from "/_rt/afterbeat.js";
import {
  createScore, stepScore, clampStations, stationIn, GATE_STATIONS, GRADE, GRADE_RANGE, clampGrade, packGrade, VISUALS, EVERY, setRules, visualIndex,
  hueWidth, ringAngle, hueSpan, setHueSpan, dragHueEnd, rotateHue, tintGains, tintOf, toUnit, fromUnit, PALETTES, applyPalette, paletteOf,
  DASH, DIVS, MAX_VIS, MAX_IMG, clampDash, listedLayers, picks, togglePick, addImage, removeLayer, setLayer, raise, moveRect, resizeRect, stageRect, packLayers, shownLayers,
} from "/_rt/takt.js";
import { DANCE_CAST, DANCE_LOOKS, MAX_DANCERS, addDancer, setDancer, removeDancer, turnToward, avatarUrl, castUrl, isCast } from "/_rt/dance.js";
import { MOVES, DEFAULT_MOVES, createMoves } from "/_rt/moves.js";
import { makeGenerator, fetchMyChars, nameFrom } from "/_rt/genchar.js";
import { adminPanel, session } from "/_rt/auth.js";
import { logBands } from "/_rt/shyp.js";
import { CLIP_FPS, CLIP_MAX, CLIP_SIZES, clipName, cropNineSixteen, recordClip, saveClip, shareClip, tiktokClip } from "/_rt/clip.js";
import { mp4Stats } from "/_rt/mp4.js";
import { PIC_MAX_BYTES, createAtlas, delPic, getPic, openPic, putPic } from "./pics.js";

const AC = typeof AudioContext !== "undefined" ? AudioContext : (typeof globalThis !== "undefined" && globalThis.webkitAudioContext) || null;
const IDLE_BPM = 126, IDLE_AFTER = 4000;
const frac = (x) => x - Math.floor(x);
const decodeGrade = (s) => { try { return clampGrade(JSON.parse(s)); } catch { return { ...GRADE }; } };
const decodeDash = (s) => { try { return clampDash(JSON.parse(s)); } catch { return clampDash(DASH); } };
const W = 256;

const $playing = atom(false);
const $state = atom("idle");
const $bpm = atom(0);
const $hidden = atom(false);
const $station = persistentAtom("takt:station", "techno");
const $stations = persistentAtom("takt:stations", gate ? GATE_STATIONS : [], { encode: JSON.stringify, decode: (s) => { try { return clampStations(JSON.parse(s)); } catch { return []; } } });
if (gate) $stations.set(GATE_STATIONS);
else if (typeof fetch !== "undefined") {
  fetch(`${VPS_PROXY}/stations?app=takt`).then((r) => (r.ok ? r.json() : null)).then((j) => {
    const list = clampStations(j?.stations);
    if (list.length) $stations.set(list);
  }).catch(() => {});
}
const curStation = () => stationIn($stations.get(), $station.get());
const $grade = persistentAtom("takt:grade", { ...GRADE }, { encode: JSON.stringify, decode: decodeGrade });
const $rec = atom({ state: "", left: CLIP_MAX });
const CLIP_DEFAULT = { size: "2160", fps: 120 };
const decodeClipQ = (s) => { try { const x = JSON.parse(s); return { size: CLIP_SIZES.some((c) => c.id === x.size) ? x.size : CLIP_DEFAULT.size, fps: CLIP_FPS.includes(x.fps) ? x.fps : CLIP_DEFAULT.fps }; } catch { return { ...CLIP_DEFAULT }; } };
const $clipQ = persistentAtom("takt:clip", { ...CLIP_DEFAULT }, { encode: JSON.stringify, decode: decodeClipQ });
const $dash = persistentAtom("takt:dash", clampDash(DASH), { encode: JSON.stringify, decode: decodeDash });
const $focus = atom(-1);
const $sel = atom("");
const $edit = atom(false);

let el = null, ctx = null, src = null, analyser = null, freq = null, beatAn = null, fdb = null, mag = null, magPrev = null, tap = null;
let np = null, wl = null, attempt = 0, retryTimer = null, connectTimer = null, liveTimer = null, mark = null, idleTimer = null;
let rec = null, clip = null, wave = null;
const pix = new Uint8Array(W * 3).fill(128, W, 2 * W), bands = new Uint8Array(W);
let gen = 0;
const atlas = createAtlas(MAX_IMG);
const pics = new Map();

const rules = (d) => ({ mode: "mix", pool: d.pool, every: d.every });
const env = {
  last: 0, tick: 0, pulseState: { pulse: 0, baseline: 0 }, beatState: null, lead: 0.08,
  bpm: IDLE_BPM, beatPhase: 0, barPhase: 0, beatIndex: 0, confidence: 0,
  score: createScore(gate ? 0.42 : Math.random(), rules($dash.get())), ink: [0, 0, 0, 0], points: packGrade(new Float32Array(32), $grade.get()),
};
$dash.subscribe((d) => { setRules(env.score, rules(d)); syncPics(d); });

const slotOf = (id) => { const p = pics.get(id); return p && p.ready ? p.slot : -1; };
function syncPics(d) {
  if (typeof indexedDB === "undefined" || typeof document === "undefined") return;
  const ids = new Set(d.layers.filter((l) => l.kind === "img").map((l) => l.id));
  for (const [id, p] of pics) if (!ids.has(id)) { p.pic?.close(); pics.delete(id); }
  for (const id of ids) {
    if (pics.has(id)) continue;
    const used = new Set([...pics.values()].map((p) => p.slot));
    const slot = [0, 1, 2].find((s) => !used.has(s));
    if (slot === undefined) continue;
    const entry = { slot, pic: null, ready: false };
    pics.set(id, entry);
    getPic(id).then((blob) => (blob ? openPic(blob) : null)).then((pic) => {
      if (pics.get(id) !== entry) { pic?.close(); return; }
      if (!pic) { pics.delete(id); $dash.set(removeLayer($dash.get(), id)); return; }
      entry.pic = pic;
      atlas.draw(slot, pic.first);
      if (pic.animated) pic.first.close?.();
      entry.ready = true;
    }).catch(() => { if (pics.get(id) === entry) pics.delete(id); });
  }
}
function tickPics(now) {
  for (const p of pics.values()) if (p.ready && p.pic.animated) p.pic.tick(now, (img) => atlas.draw(p.slot, img));
}
function frameRect() {
  const w = typeof innerWidth === "number" ? innerWidth : 360, h = typeof innerHeight === "number" ? innerHeight : 640;
  const c = cropNineSixteen(w, h);
  return { x: c.sx / w, y: c.sy / h, w: c.sw / w, h: c.sh / h };
}

const $danceSheet = atom(null);
const $admin = atom(false);
const $mine = atom([]);
const $genLoading = atom(""), $genPct = atom(0), $genError = atom("");
let danceStage = null, charGen = null;
const glbOf = (cast) => (isCast(cast) ? castUrl(cast) : $mine.get().find((c) => c.id === cast)?.glb || null);
function syncDance(d) {
  if (danceStage || !d.dancers.length || typeof document === "undefined") return;
  danceStage = import("/_rt/dancestage.js").then(({ createDanceStage }) => createDanceStage({
    getEnv: () => env,
    getBoard: () => { const x = $dash.get(); return { dancers: x.dancers, look: x.look, moves: x.moves, frame: frameRect() }; },
    glbOf,
    onSheet: (s) => $danceSheet.set(s),
  })).catch(() => { danceStage = null; });
}
const maker = () => (charGen ??= makeGenerator({
  app: "takt", jobKey: "takt:genJob", $loading: $genLoading, $pct: $genPct, $error: $genError,
  onDone: (c) => { $mine.set([c, ...$mine.get().filter((x) => x.id !== c.id)]); addDancerOf(c.id); },
}));
function checkAdmin() {
  if (gate || typeof document === "undefined") return;
  adminPanel().then((p) => {
    $admin.set(!!p);
    if (!p) return;
    fetchMyChars().then((l) => { if (Array.isArray(l)) $mine.set(l); });
    maker().resumeGeneration();
  });
}
session.subscribe(checkAdmin);
$dash.subscribe(syncDance);
const frameAspect = () => { const f = frameRect(), w = typeof innerWidth === "number" ? innerWidth : 360, h = typeof innerHeight === "number" ? innerHeight : 640; return (f.w * w) / (f.h * h); };
let nextCast = 0;
function addDancerOf(cast) {
  const id = cast || DANCE_CAST[nextCast++ % DANCE_CAST.length].id;
  dash((x) => clampDash({ ...x, dancers: addDancer(x.dancers, id, frameAspect()) }));
}

function attach(a) {
  if (src) { try { src.disconnect(); } catch { } src = null; }
  if (!AC) return;
  try {
    if (!ctx) { try { ctx = new AC({ latencyHint: "playback" }); } catch { ctx = new AC(); } }
    ctx.resume();
    src = ctx.createMediaElementSource(a);
    if (!analyser) { analyser = ctx.createAnalyser(); analyser.fftSize = 1024; analyser.smoothingTimeConstant = 0.4; freq = new Uint8Array(analyser.frequencyBinCount); analyser.connect(ctx.destination); }
    if (!beatAn) { beatAn = ctx.createAnalyser(); beatAn.fftSize = 1024; beatAn.smoothingTimeConstant = 0; fdb = new Float32Array(beatAn.frequencyBinCount); mag = new Float32Array(beatAn.frequencyBinCount); magPrev = new Float32Array(beatAn.frequencyBinCount); }
    if (!tap && ctx.createMediaStreamDestination) tap = ctx.createMediaStreamDestination();
    src.connect(analyser);
    src.connect(beatAn);
    if (tap) src.connect(tap);
  } catch { src = null; }
}

function hold() {
  const st = curStation();
  if (!np) np = holdAudio({ title: "Takt", artist: st?.credit || "Takt", onPlay: () => { if (!$playing.get()) start(); }, onPause: () => stop(), resumeCtx: () => ctx?.resume() });
  np.setPlaying("Takt");
}

function play({ reconnect = false } = {}) {
  if (gate || typeof Audio === "undefined") { $playing.set(true); $state.set("live"); hold(); return; }
  if (!reconnect) attempt = 0;
  clearTimeout(retryTimer); clearTimeout(connectTimer);
  const st = curStation();
  if (!st) {
    $playing.set(true); $state.set("connecting");
    const off = $stations.listen((l) => { if (!l.length) return; off(); if ($playing.get() && !el) play({}); });
    return;
  }
  const old = el;
  if (old) { try { old.pause(); old.removeAttribute("src"); old.load(); } catch { } }
  const a = document.createElement("audio");
  a.preload = "none";
  a.crossOrigin = "anonymous";
  el = a;
  $state.set(reconnect ? "reconnecting" : "connecting");
  let hadAudio = false, seen = 0;
  a.onplaying = () => { if (el !== a) return; attempt = 0; hadAudio = true; seen = a.currentTime; clearTimeout(connectTimer); $state.set("live"); };
  a.onwaiting = a.onstalled = () => { if (el === a && hadAudio && $state.get() === "live") $state.set("reconnecting"); };
  a.ontimeupdate = () => { if (el !== a || !hadAudio) return; if (a.currentTime > seen && $state.get() !== "live") $state.set("live"); seen = a.currentTime; };
  a.onended = () => { if (el === a) lost(a); };
  a.onerror = () => { if (el === a) lost(a); };
  connectTimer = setTimeout(() => { if (el === a && !hadAudio) lost(a); }, 12000);
  attach(a);
  a.src = st.url;
  const p = a.play();
  if (p && p.catch) p.catch((err) => { if (el !== a) return; if (err && err.name === "NotAllowedError") { stop(); return; } lost(a); });
  $playing.set(true);
  if (!wl) wl = wakeLock.acquire();
  hold();
  mark = null;
  if (!liveTimer) liveTimer = setInterval(probe, 2000);
}

function lost(a) {
  if (el !== a || !$playing.get()) return;
  const online = typeof navigator === "undefined" || navigator.onLine !== false;
  $state.set(online ? "reconnecting" : "offline");
  el = null; try { a.pause(); a.removeAttribute("src"); a.load(); } catch { }
  clearTimeout(connectTimer); clearTimeout(retryTimer);
  const wait = retryDelay(attempt); attempt += 1;
  retryTimer = setTimeout(() => { retryTimer = null; if ($playing.get()) play({ reconnect: true }); }, wait);
}
function probe() {
  if (gate || !$playing.get() || !el || $state.get() === "connecting") return;
  const r = progressCheck({ time: el.currentTime, mark, now: performance.now(), budget: 8000 });
  mark = r.mark;
  if (r.dead) lost(el);
}
function relink() {
  if (!$playing.get() || gate) return;
  if (!el) { clearTimeout(retryTimer); retryTimer = null; play({ reconnect: true }); return; }
  probe();
}
if (typeof addEventListener !== "undefined") {
  addEventListener("online", relink);
  try { navigator.connection?.addEventListener?.("change", relink); } catch { }
}

function stop() {
  stopRec();
  $playing.set(false); $state.set("idle"); $bpm.set(0);
  clearTimeout(connectTimer); clearTimeout(retryTimer);
  attempt = 0;
  if (el) { const o = el; el = null; try { o.pause(); o.removeAttribute("src"); o.load(); } catch { } }
  if (liveTimer) { clearInterval(liveTimer); liveTimer = null; }
  mark = null;
  if (wl) { wl.release(); wl = null; }
  if (np) { np.release(); np = null; }
  wake();
}
const start = () => { ctx?.resume?.(); play({}); };
const toggle = () => { $playing.get() ? stop() : start(); };

function pick(id) {
  if (id === $station.get()) return;
  haptic.tick();
  $station.set(id);
  if (np) { np.release(); np = null; }
  if ($playing.get()) { stopRec(); play({}); }
}

function wake() {
  clearTimeout(idleTimer); idleTimer = null;
  if ($hidden.get()) $hidden.set(false);
  if ($playing.get() && !gate && $rec.get().state !== "rec") idleTimer = setTimeout(() => { if ($playing.get() && $rec.get().state !== "rec") $hidden.set(true); }, IDLE_AFTER);
}

async function deliver(blob, ui, gesture, width) {
  const when = new Date();
  const name = clipName("takt", when, blob.type);
  saveClip(blob, name);
  clip = { blob, name };
  $rec.set({ state: "ready", left: CLIP_MAX });
  haptic.ok();
  let note = T(ui.t, "clipSaved");
  if (/mp4/.test(blob.type)) {
    const s = mp4Stats(new Uint8Array(await blob.arrayBuffer()));
    const tk = s.fps ? await tiktokClip(blob, s.fps) : null;
    if (tk) { clip.tk = tk; $rec.set({ state: "ready", left: CLIP_MAX, tk: true }); }
    note = T(ui.t, tk ? "clipSavedTk" : "clipSavedQ", { p: width, fps: Math.round(s.fps) });
  }
  if (!gesture) { ui.toast?.(note); return; }
  const r = await shareClip(blob, name);
  if (r === "none") ui.toast?.(note);
}

function startRec(ui) {
  const stage = document.querySelector("canvas[data-stage]");
  ctx?.resume?.();
  const q = $clipQ.get(), size = CLIP_SIZES.find((c) => c.id === q.size) || CLIP_SIZES[0];
  const opts = { stage, audio: tap?.stream || null, onTick: (left) => $rec.set({ state: "rec", left }), fps: q.fps };
  const r = recordClip({ ...opts, w: size.w, h: size.h, bps: size.bps }) || recordClip({ ...opts, ...CLIP_SIZES[0], bps: CLIP_SIZES[0].bps });
  if (!r) { $rec.set({ state: "fail", left: CLIP_MAX }); ui.toast?.(T(ui.t, "recFail")); return; }
  let tapped = false;
  rec = { ...r, stopByTap: () => { tapped = true; r.stop(); } };
  clip = null;
  r.done.then((blob) => {
    rec = null;
    if (!blob) { $rec.set({ state: "fail", left: CLIP_MAX }); ui.toast?.(T(ui.t, "recFail")); return; }
    deliver(blob, ui, tapped, r.canvas.width);
  });
  $rec.set({ state: "rec", left: CLIP_MAX });
  wake();
  haptic.bump();
}
function stopRec() { rec?.stop(); }
async function shareAgain(ui) {
  if (!clip) return;
  const r = await shareClip(clip.blob, clip.name);
  if (r === "none") ui.toast?.(T(ui.t, "shareFail"));
}

function vary() {
  const now = performance.now();
  const dt = env.last ? Math.min(0.1, (now - env.last) / 1000) : 0; env.last = now;
  let pulse, energy;
  const live = analyser && src && $playing.get() && $state.get() === "live";
  if (live) {
    analyser.getByteFrequencyData(freq);
    pix.set(logBands(freq, ctx.sampleRate, bands), 0);
    if (!wave) wave = new Uint8Array(analyser.fftSize);
    analyser.getByteTimeDomainData(wave);
    for (let i = 0; i < W; i++) pix[W + i] = wave[i * 4];
    energy = bassEnergy(freq);
    env.pulseState = stepPulse(env.pulseState, energy);
    pulse = env.pulseState.pulse;
    beatAn.getFloatFrequencyData(fdb);
    for (let i = 0; i < fdb.length; i++) { const v = (fdb[i] + 100) / 70; mag[i] = v > 0 ? (v < 1 ? v : 1) : 0; }
    const b = stepBeat(env.beatState, spectralFlux(mag, magPrev), now / 1000);
    const t = mag; mag = magPrev; magPrev = t;
    env.beatState = b.state; env.bpm = b.bpm; env.beatPhase = b.beatPhase; env.barPhase = b.barPhase; env.beatIndex = b.beatIndex; env.confidence = b.confidence;
    env.lead = (ctx ? (ctx.outputLatency || 0) + (ctx.baseLatency || 0) : 0.06) + 1 / 60;
  } else {
    env.tick += dt; pulse = idleGroove(env.tick); energy = pulse;
    const t = env.tick;
    for (let i = 0; i < W; i++) {
      const v = 60 + 140 * Math.exp(-i / 150) + 60 * pulse * Math.exp(-i / 60) + 30 * Math.sin(t * 1.3 + i * 0.21) * Math.sin(t * 0.7 + i * 0.05);
      pix[i] = Math.max(0, Math.min(255, pix[i] * 0.7 + v * 0.3));
      pix[W + i] = 128 + Math.round(40 * pulse * Math.sin(i * 0.35 + t * 6) * Math.sin(i * 0.05 + t));
    }
    env.bpm = IDLE_BPM; env.confidence = 0; env.lead = 0;
    const beats = env.tick * IDLE_BPM / 60;
    env.beatPhase = frac(beats); env.beatIndex = Math.floor(beats); env.barPhase = frac(beats / 4);
  }
  const leadBeats = env.lead * env.bpm / 60;
  const beatA = frac(env.beatPhase + leadBeats), barA = frac(env.barPhase + leadBeats / 4);
  const shown = live && env.confidence > 0.35 ? Math.round(env.bpm) : 0;
  if (shown !== $bpm.get()) $bpm.set(shown);
  const out = stepScore(env.score, { beatIndex: env.beatIndex, beatPhase: beatA, bpm: env.bpm, energy, pulse, dt });
  env.ink = out.ink; env.points.set(out.points); packGrade(env.points, $grade.get());
  tickPics(now);
  packLayers(pix.subarray(2 * W), $dash.get(), frameRect(), slotOf);
  gen++;
  const f = $focus.get();
  if (f >= 0) { env.ink = [f, f, out.ink[2], out.ink[3]]; return [pulse, beatA, barA, 0]; }
  return [pulse, beatA, barA, out.mix];
}
const ink = () => env.ink;
const points = () => env.points;
const bufFn = () => ({ data: pix, w: W, h: 3, ch: 1, gen });
if (typeof globalThis !== "undefined") globalThis.__takt = env;

function Spectrum({ live }) {
  const box = useRef();
  useEffect(() => {
    if (!live || !analyser || !freq) return;
    const bars = Array.from(box.current.children);
    const levels = new Uint8Array(bars.length);
    const tick = () => {
      if (document.hidden || !analyser || !src) return;
      analyser.getByteFrequencyData(freq);
      const values = logBands(freq, ctx.sampleRate, levels);
      bars.forEach((bar, i) => { bar.style.transform = `scaleY(${Math.max(.035, values[i] / 255)})`; });
    };
    tick();
    const id = setInterval(tick, 125);
    return () => clearInterval(id);
  }, [live]);
  return html`<div ref=${box} class="tk-spectrum" data-live=${live} aria-hidden="true">
    ${Array.from({ length: 28 }, (_, i) => html`<i key=${i}></i>`)}
  </div>`;
}

function Field({ air = false, capture = false }) {
  const sheet = useStore($danceSheet);
  const lite = liteDisplay(useStore($displayMode));
  const live = useStore($state) === "live";
  const stamp = useRef(0);
  const draw = () => {
    if (capture) return true;
    if (air && !live) return false;
    if (!lite) return true;
    const now = performance.now();
    if (now - stamp.current < 80) return false;
    stamp.current = now;
    return true;
  };
  if (lite && air && !capture) return html`<${Spectrum} live=${live} />`;
  return html`<${GlStage} live=${draw} dprMax=${lite && !capture ? 0.8 : undefined} shader=${new URL("takt.frag", import.meta.url)} seed=${0.37} vary=${vary} ink=${ink} points=${points} buf=${bufFn} cam=${atlas.sheet} tex2=${sheet} zClass="z-0" />`;
}
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function Phone({ canvas, label }) {
  const box = useRef(), slot = useRef();
  const [pos, setPos] = useState(null);
  useEffect(() => {
    if (!slot.current || !canvas) return () => {};
    canvas.setAttribute("aria-hidden", "true");
    slot.current.appendChild(canvas);
    return () => { if (canvas.parentNode) canvas.parentNode.removeChild(canvas); };
  }, [canvas]);
  const clampPos = (x, y) => {
    const b = box.current?.getBoundingClientRect();
    const w = b?.width || 0, h = b?.height || 0;
    return { x: Math.max(8, Math.min(innerWidth - w - 8, x)), y: Math.max(8, Math.min(innerHeight - h - 8, y)) };
  };
  const down = (e) => {
    const b = box.current.getBoundingClientRect();
    const dx = e.clientX - b.left, dy = e.clientY - b.top;
    box.current.setPointerCapture(e.pointerId);
    const move = (ev) => setPos(clampPos(ev.clientX - dx, ev.clientY - dy));
    const up = () => { box.current?.removeEventListener("pointermove", move); box.current?.removeEventListener("pointerup", up); box.current?.removeEventListener("pointercancel", up); };
    box.current.addEventListener("pointermove", move);
    box.current.addEventListener("pointerup", up);
    box.current.addEventListener("pointercancel", up);
  };
  const style = pos ? `left:${pos.x}px;top:${pos.y}px` : "right:2rem;top:50%;transform:translateY(-50%)";
  return html`<div ref=${box} data-phone role="img" aria-label=${label} onPointerDown=${down} class="takt-phone" style=${style}>
    <div ref=${slot} class="takt-phone-screen"></div>
    <i class="takt-phone-cam" aria-hidden="true"></i>
  </div>`;
}

const wide = () => typeof matchMedia !== "undefined" && matchMedia("(pointer: fine)").matches && innerWidth > innerHeight;

export function takt({ S, t, toast }) {
  const loc = useStore(S.locale);
  const playing = useStore($playing);
  const state = useStore($state);
  const bpm = useStore($bpm);
  const hidden = useStore($hidden);
  const recS = useStore($rec);
  const ui = { t, toast };
  const lite = liteDisplay(useStore($displayMode));
  const station = stationIn(useStore($stations), useStore($station));
  const [arming, setArming] = useState(false);
  useEffect(() => {
    if (!arming) return;
    if (!playing) { setArming(false); return; }
    const canvas = document.querySelector("canvas[data-stage]");
    const ready = () => {
      if (canvas?.dataset.render !== "webgl") return;
      observer.disconnect();
      setArming(false);
      if ($playing.get()) startRec(ui);
    };
    const observer = new MutationObserver(ready);
    if (canvas) observer.observe(canvas, { attributes: true, attributeFilter: ["data-render"] });
    const timer = setTimeout(() => { setArming(false); toast?.(T(t, "recFail")); }, 8000);
    ready();
    return () => { observer.disconnect(); clearTimeout(timer); };
  }, [arming, playing]);

  useEffect(() => {
    if (gate) { start(); return () => stopRec(); }
    const onAny = () => wake();
    addEventListener("pointerdown", onAny, { passive: true });
    addEventListener("pointermove", onAny, { passive: true });
    addEventListener("keydown", onAny);
    return () => { removeEventListener("pointerdown", onAny); removeEventListener("pointermove", onAny); removeEventListener("keydown", onAny); clearTimeout(idleTimer); stopRec(); };
  }, []);
  useEffect(() => {
    if (typeof document === "undefined") return () => {};
    if (hidden) document.documentElement.dataset.immersive = ""; else delete document.documentElement.dataset.immersive;
    return () => { delete document.documentElement.dataset.immersive; };
  }, [hidden]);
  useEffect(() => { wake(); }, [playing]);

  const recording = recS.state === "rec";
  const corner = "ms-press size-14 rounded-full grid place-items-center shrink-0";

  return html`<${Fragment}>
    <${Field} air capture=${recording || arming} />
    <div data-takt data-state=${state} data-bpm=${bpm || ""} data-immersive=${hidden ? "yes" : "no"} data-rec=${recS.state || "none"}
      class="relative z-10 h-full min-h-0 flex flex-col items-center justify-center gap-3 p-[var(--ms-pad)]">
      <${Transport} form className="w-full" locale=${loc} playing=${playing} onToggle=${toggle} stopIcon />
      <div class="tk-now">
        <strong>${station?.name || T(t, "title")}</strong>
        <span role="status">${arming ? T(t, "arming") : state === "live" ? T(t, "live") : state === "offline" ? T(t, "offline")
          : state === "connecting" || state === "reconnecting" ? T(t, "connecting") : station ? T(t, station.genre) : T(t, "tabAir")}</span>
        ${bpm && playing && !lite ? html`<span>${bpm} BPM</span>` : null}
      </div>
      ${playing ? html`<div data-rec-corner class="absolute bottom-[var(--ms-pad)] right-[var(--ms-pad)] flex items-center gap-2">
        ${recording ? html`<div data-rec-left role="timer" aria-label=${T(t, "recLeft")} class="takt-rec font-mono tabular-nums">${mmss(recS.left)}</div>` : null}
        ${recS.state === "ready" && !recording ? html`<button id="share" data-share type="button" aria-label=${T(t, "share")} title=${T(t, "share")} onClick=${() => shareAgain(ui)} class=${`${corner} sf-raised sf-e2 text-primary`}>
          <iconify-icon icon="lucide:share-2" class="text-2xl"></iconify-icon></button>` : null}
        ${recS.state === "ready" && recS.tk && !recording ? html`<button data-tiktok type="button" aria-label=${T(t, "saveTk")} title=${T(t, "saveTk")}
          onClick=${() => { if (clip?.tk) { haptic.tick(); saveClip(clip.tk, clip.name.replace(/\.mp4$/, "-tiktok.mp4")); } }}
          class=${`${corner} sf-raised sf-e2 text-primary`}><iconify-icon icon="lucide:music-2" class="text-2xl"></iconify-icon></button>` : null}
        <button id="rec" data-rec=${recording ? "on" : "off"} type="button" aria-pressed=${String(recording)} aria-label=${T(t, recording ? "recStop" : "rec")} title=${T(t, recording ? "recStop" : "rec")}
          disabled=${arming} onClick=${() => {
            if (recording) return rec?.stopByTap();
            if (!lite) return startRec(ui);
            ctx?.resume?.();
            setArming(true);
          }}
          class=${`${corner} ${recording ? "bg-error text-error-content" : "sf-raised sf-e2 text-error"}`}>
          <iconify-icon icon=${recording ? "lucide:square" : "lucide:circle-dot"} class="text-2xl"></iconify-icon>
        </button>
      </div>` : null}
    </div>
    ${recording && rec?.canvas && wide() ? html`<${Phone} canvas=${rec.canvas} label=${T(t, "recPreview")} />` : null}
  <//>`;
}

function Logo({ station }) {
  const [failed, setFailed] = useState(false);
  return station.logo && !failed
    ? html`<img src=${new URL(station.logo, import.meta.url).href} alt="" width="56" height="56" decoding="async" class="tk-logo" onError=${() => setFailed(true)} />`
    : html`<span aria-hidden="true" class="tk-logo">${station.name.slice(0, 2).toUpperCase()}</span>`;
}

export function taktStations({ t }) {
  const list = useStore($stations);
  const cur = stationIn(list, useStore($station))?.id;
  const state = useStore($state);
  return html`<div class="tk-stations flex flex-col gap-[var(--ms-gap)]">
    <h2>${T(t, "tabStations")}</h2>
    <div role="radiogroup" aria-label=${T(t, "tabStations")} class="grid grid-cols-2 gap-[var(--ms-gap)]">
      ${list.map((s) => {
        const on = s.id === cur;
        return html`<button key=${s.id} role="radio" aria-checked=${String(on)} data-station=${s.id} onClick=${() => pick(s.id)}
          class="tk-row ms-press">
          <${Logo} key=${s.logo} station=${s} />
          <span class="tk-copy"><strong>${s.name}</strong><small>${T(t, s.genre)}</small></span>
          ${on ? html`<span class="tk-flag" data-broadcast=${state}>
            <iconify-icon icon=${state === "live" ? "lucide:audio-waveform" : "lucide:check"}></iconify-icon>
            ${T(t, state === "live" ? "live" : state === "connecting" || state === "reconnecting" ? "connecting" : "selected")}
          </span>` : null}
        </button>`;
      })}
    </div>
    <div class="flex-1 min-h-0"></div>
  </div>`;
}

const grade = (patch) => $grade.set(clampGrade({ ...$grade.get(), ...patch }));
const HUES = [0, 60, 120, 180, 240, 300, 360].map((h) => `hsl(${h} 100% 55%)`);
const SPECTRUM = `conic-gradient(${HUES.join(",")})`, SPECTRUM_LINE = `linear-gradient(90deg,${HUES.join(",")})`;
const CTL_WIDE = "size-[min(23vh,17vw)] min-w-40 min-h-40", CTL_PHONE = "size-[min(10rem,40vw)]";
const PUCK = "absolute rounded-full bg-base-content shadow-[0_0_0_4px_var(--color-base-100)] pointer-events-none";

function useDrag(onDown, onMove, onReset) {
  const last = useRef(0), live = useRef(null);
  const at = (e) => { const r = e.currentTarget.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height }; };
  return {
    onPointerDown: (e) => {
      const now = performance.now();
      if (onReset && now - last.current < 320) { last.current = 0; haptic.tick(); onReset(); return; }
      last.current = now;
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { }
      haptic.tick();
      live.current = onDown(at(e)) ?? true;
      onMove(at(e), live.current);
    },
    onPointerMove: (e) => { if (live.current) onMove(at(e), live.current); },
    onPointerUp: () => { live.current = null; },
    onPointerCancel: () => { live.current = null; },
  };
}

function HueRing({ t, g, ctl }) {
  const { from, width } = hueSpan(g), to = from + width, full = width >= 359.5;
  const S = 100, R = 43, C = 2 * Math.PI * R;
  const angle = (p) => ringAngle(p.x - p.w / 2, p.y - p.h / 2);
  const gap = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  const drag = useDrag((p) => {
    const a = angle(p);
    if (!full && gap(a, from) < 14) return { end: "from" };
    if (!full && gap(a, to) < 14) return { end: "to" };
    return { rot: a };
  }, (p, s) => {
    const a = angle(p);
    if (s.end) { $grade.set(dragHueEnd($grade.get(), s.end, a)); return; }
    if (full) { $grade.set(setHueSpan($grade.get(), a - 60, 120)); s.end = "to"; return; }
    $grade.set(rotateHue($grade.get(), a - s.rot)); s.rot = a;
  }, () => grade({ hueFrom: GRADE.hueFrom, hueTo: GRADE.hueTo }));
  const pos = (deg) => { const r = (deg - 90) * Math.PI / 180; return `left:${50 + R * Math.cos(r)}%;top:${50 + R * Math.sin(r)}%`; };
  const open = (width / 360) * C;
  return html`<div class="flex flex-col items-center gap-2">
    <div data-hue-ring role="slider" tabindex="0" aria-label=${T(t, "cHues")} aria-valuetext=${full ? T(t, "pFull") : `${Math.round(from)}°–${Math.round(to % 360)}°`}
      ...${drag} class=${`${ctl} relative rounded-full touch-none select-none`} style=${`background:${SPECTRUM}`}>
      <div class="absolute inset-[14%] rounded-full bg-base-100 grid place-items-center pointer-events-none" style=${full ? "" : `background:linear-gradient(135deg,hsl(${from} 100% 55%),hsl(${to} 100% 55%))`}>
        <span class=${`font-mono font-semibold text-sm tabular-nums ${full ? "text-base-content" : "text-black/80"}`}>${full ? "360°" : `${Math.round(from)}–${Math.round(to % 360)}°`}</span></div>
      ${full ? null : html`<svg aria-hidden="true" viewBox=${`0 0 ${S} ${S}`} class="absolute inset-0 size-full pointer-events-none -rotate-90">
        <circle cx="50" cy="50" r=${R} fill="none" stroke="black" stroke-opacity=".62" stroke-width="14" stroke-dasharray=${`0 ${open} ${C - open} 0`} stroke-dashoffset=${-(from / 360) * C} /></svg>
        <span class=${`${PUCK} size-[16%] -translate-x-1/2 -translate-y-1/2`} style=${pos(from)}></span>
        <span class=${`${PUCK} size-[16%] -translate-x-1/2 -translate-y-1/2`} style=${pos(to)}></span>`}
    </div>
    <span class="font-mono uppercase tracking-wide font-semibold text-[length:var(--ms-label)] text-muted">${T(t, "cHues")}</span>
  </div>`;
}

function LightPad({ t, g, ctl }) {
  const set = (p) => grade({ contrast: fromUnit(p.x / p.w, GRADE_RANGE.contrast), bright: fromUnit(1 - p.y / p.h, GRADE_RANGE.bright) });
  const drag = useDrag(() => true, set, () => grade({ contrast: 1, bright: 1 }));
  const x = toUnit(g.contrast, GRADE_RANGE.contrast) * 100, y = (1 - toUnit(g.bright, GRADE_RANGE.bright)) * 100;
  return html`<div class="flex flex-col items-center gap-2">
    <div data-light-pad role="slider" tabindex="0" aria-label=${T(t, "cLight")} aria-valuetext=${`${T(t, "cContrast")} ${g.contrast.toFixed(2)}, ${T(t, "cBright")} ${g.bright.toFixed(2)}`}
      ...${drag} class=${`${ctl} relative rounded-[var(--ms-r)] overflow-hidden touch-none select-none sf-inset`}>
      <div class="absolute inset-0 pointer-events-none" style="background:linear-gradient(to top,rgba(0,0,0,.85),transparent 60%),linear-gradient(to right,rgba(128,128,128,.35),rgba(255,255,255,.35))"></div>
      <span class="absolute inset-x-0 top-1/2 border-t border-dashed border-base-content/25 pointer-events-none"></span>
      <span class="absolute inset-y-0 left-1/2 border-l border-dashed border-base-content/25 pointer-events-none"></span>
      <span class=${`${PUCK} size-[17%] -translate-x-1/2 -translate-y-1/2`} style=${`left:${x}%;top:${y}%`}></span>
    </div>
    <span class="font-mono uppercase tracking-wide font-semibold text-[length:var(--ms-label)] text-muted">${T(t, "cLight")}</span>
  </div>`;
}

function Fader({ t, id, label, value, range, log, track, onSet, rest, ctl }) {
  const drag = useDrag(() => true, (p) => onSet(fromUnit(1 - p.y / p.h, range, log)), () => onSet(rest));
  const y = (1 - toUnit(value, range, log)) * 100;
  return html`<div class="flex flex-col items-center gap-2">
    <div data-fader=${id} role="slider" tabindex="0" aria-label=${T(t, label)} aria-valuenow=${value.toFixed(2)} ...${drag}
      class=${`${ctl} !w-16 !min-w-16 relative rounded-[var(--ms-r)] touch-none select-none sf-inset`} style=${`background:${track}`}>
      <span class="absolute inset-x-1 h-11 -translate-y-1/2 rounded-xl bg-base-content shadow-[0_0_0_3px_var(--color-base-100)] pointer-events-none" style=${`top:${y}%`}></span>
    </div>
    <span class="font-mono uppercase tracking-wide font-semibold text-[length:var(--ms-label)] text-muted">${T(t, label)}</span>
  </div>`;
}

function TintWheel({ t, g, ctl }) {
  const tint = tintOf(g);
  const drag = useDrag(() => true, (p) => {
    const dx = p.x - p.w / 2, dy = p.y - p.h / 2;
    grade(tintGains(ringAngle(dx, dy), Math.hypot(dx, dy) / (p.w / 2)));
  }, () => grade({ r: 1, g: 1, b: 1 }));
  const r = (tint.angle - 90) * Math.PI / 180, d = tint.amount * 50;
  return html`<div class="flex flex-col items-center gap-2">
    <div data-tint-wheel role="slider" tabindex="0" aria-label=${T(t, "cTone")} aria-valuetext=${`${Math.round(tint.angle)}°, ${Math.round(tint.amount * 100)}%`} ...${drag}
      class=${`${ctl} relative rounded-full touch-none select-none`} style=${`background:radial-gradient(circle,#fff 0,transparent 70%),${SPECTRUM}`}>
      <span class="absolute inset-x-0 top-1/2 border-t border-base-100/40 pointer-events-none"></span>
      <span class="absolute inset-y-0 left-1/2 border-l border-base-100/40 pointer-events-none"></span>
      <span class="absolute size-[15%] -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none shadow-[0_0_0_3px_#fff,0_0_0_6px_#000,inset_0_0_0_3px_#000]" style=${`left:${50 + d * Math.cos(r)}%;top:${50 + d * Math.sin(r)}%`}></span>
    </div>
    <span class="font-mono uppercase tracking-wide font-semibold text-[length:var(--ms-label)] text-muted">${T(t, "cTone")}</span>
  </div>`;
}

function ResetGrade({ t, className = "" }) {
  const g = useStore($grade);
  const neutral = Object.keys(GRADE).every((k) => g[k] === GRADE[k]);
  return html`<button type="button" data-grade-reset disabled=${neutral} onClick=${() => { haptic.tick(); $grade.set({ ...GRADE }); }} class=${`btn btn-ghost ${BIG} ${className}`}>${T(t, "cReset")}</button>`;
}

function Colors({ t, wide }) {
  const g = useStore($grade);
  const pal = paletteOf(g), span = hueSpan(g), ctl = wide ? CTL_WIDE : CTL_PHONE;
  const hsl = (h) => `hsl(${h} 100% 55%)`;
  const swatch = (p) => p.id === "full" ? SPECTRUM_LINE : `linear-gradient(90deg,${hsl(p.hueFrom)},${hsl(p.hueFrom + hueWidth(p.hueFrom, p.hueTo) * 360)})`;
  const ring = html`<${HueRing} t=${t} g=${g} ctl=${ctl} />`, tone = html`<${TintWheel} t=${t} g=${g} ctl=${ctl} />`;
  const light = html`<div class="flex items-start gap-3">
    <${LightPad} t=${t} g=${g} ctl=${ctl} />
    <${Fader} t=${t} ctl=${ctl} id="sat" label="cSat" value=${g.sat} range=${GRADE_RANGE.sat} track=${`linear-gradient(to top,rgba(128,128,128,.5),${hsl(span.from + span.width / 2)})`} onSet=${(v) => grade({ sat: v })} rest=${1} />
    <${Fader} t=${t} ctl=${ctl} id="gamma" label="cShadows" value=${g.gamma} range=${GRADE_RANGE.gamma} log track="linear-gradient(to top,#000,rgba(160,160,160,.6))" onSet=${(v) => grade({ gamma: v })} rest=${1} />
  </div>`;
  const palettes = html`<div role="group" aria-label=${T(t, "cPalettes")} class=${`shrink-0 ${wide ? "grid grid-cols-6 gap-2" : RAIL}`}>
    ${PALETTES.map((p) => html`<button key=${p.id} type="button" data-palette=${p.id} aria-pressed=${String(pal === p.id)} onClick=${() => { haptic.tick(); $grade.set(applyPalette($grade.get(), p)); }}
      class=${`ms-press h-[var(--takt-tap)] ${wide ? "" : "w-32 shrink-0"} rounded-2xl px-3 font-bold text-black/85 ${pal === p.id ? "outline-3 outline-offset-3 outline-base-content" : ""}`} style=${`background:${swatch(p)}`}>${T(t, p.key)}</button>`)}
  </div>`;
  return wide
    ? html`<div data-colors class="flex flex-col gap-[var(--ms-gap)] min-h-0">
        <div class="flex flex-wrap items-start justify-between gap-[calc(var(--ms-gap)*2)]">${ring}${light}${tone}</div>
        ${palettes}
      </div>`
    : html`<div data-colors class="shrink-0 flex flex-col gap-[var(--ms-gap)]">
        ${palettes}
        <div class="flex items-start justify-center gap-[calc(var(--ms-gap)*2)]">${ring}${tone}</div>
        <div class="flex justify-center">${light}</div>
        <${ResetGrade} t=${t} className="self-start" />
      </div>`;
}

const VISUAL_ICON = {
  flow: "lucide:waves", cells: "lucide:shapes", grid: "lucide:grid-3x3", kaleido: "lucide:flower-2", tunnel: "lucide:disc-3",
  burst: "lucide:sun", scope: "lucide:activity", bars: "lucide:chart-no-axes-column", lasers: "lucide:zap", comb: "lucide:hexagon",
};

function ClipQuality({ t }) {
  const q = useStore($clipQ);
  const set = (patch) => { haptic.tick(); $clipQ.set({ ...$clipQ.get(), ...patch }); };
  const label = (c) => (c.id === "2160" ? "4K" : `${c.id}p`);
  return html`<div data-clipq class="flex flex-col gap-[var(--ms-gap)]">
    <div class="flex flex-col gap-1">
      <span class="font-mono uppercase tracking-wide font-semibold text-[length:var(--ms-label)] text-muted">${T(t, "clipSize")}</span>
      <${Segmented} label=${T(t, "clipSize")} attr="data-clip-size" value=${q.size} onChange=${(id) => set({ size: id })}
        items=${CLIP_SIZES.map((c) => ({ id: c.id, label: label(c) }))} />
    </div>
    <div class="flex flex-col gap-1">
      <span class="font-mono uppercase tracking-wide font-semibold text-[length:var(--ms-label)] text-muted">${T(t, "clipFps")}</span>
      <${Segmented} label=${T(t, "clipFps")} attr="data-clip-fps" value=${String(q.fps)} onChange=${(id) => set({ fps: Number(id) })}
        items=${CLIP_FPS.map((f) => ({ id: String(f), label: T(t, "fpsN", { n: f }) }))} />
    </div>
    <p class="text-sm text-muted">${T(t, "clipTkHint")}</p>
  </div>`;
}

const dash = (fn) => { haptic.tick(); $dash.set(fn($dash.get())); };
const RAIL = "flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-1 -m-1";
const GRID = "grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2";
const BIG = "h-[var(--takt-tap)] min-h-[var(--takt-tap)] px-5 text-base rounded-2xl";
const WIDE_DASH = "(min-width: 64rem) and (orientation: landscape)";

function useWideDash() {
  const now = () => typeof matchMedia !== "undefined" && matchMedia(WIDE_DASH).matches;
  const [w, setW] = useState(now);
  useEffect(() => {
    if (typeof matchMedia === "undefined") return () => {};
    const m = matchMedia(WIDE_DASH), on = () => setW(m.matches);
    m.addEventListener("change", on); on();
    return () => m.removeEventListener("change", on);
  }, []);
  return w;
}

function Tiles({ t, d, grid }) {
  const focus = useStore($focus);
  const box = grid ? GRID : RAIL, tile = `relative rounded-[var(--ms-r)] ${grid ? "w-full" : "w-28 shrink-0"}`;
  if (d.mode === "mix") {
    return html`<div class=${box} role="group" aria-label=${T(t, "secVisuals")}>
      ${VISUALS.map((v, i) => {
        const name = T(t, v.label), inPool = d.pool.includes(v.id), seen = focus === i;
        return html`<div key=${v.id} data-visual=${v.id} data-seen=${seen ? "yes" : "no"}
          class=${`${tile} sf-raised sf-e2 ${seen ? "outline outline-2 outline-[var(--app-accent)]" : ""}`}>
          <button type="button" data-preview=${v.id} aria-pressed=${String(seen)} onClick=${() => { haptic.tick(); $focus.set(seen ? -1 : i); }}
            class="ms-press w-full flex flex-col items-center gap-1.5 px-2 pt-6 pb-3">
            <iconify-icon icon=${VISUAL_ICON[v.id]} class=${`text-3xl ${seen ? "" : "text-muted"}`}></iconify-icon>
            <span class="text-sm font-semibold max-w-full truncate">${name}</span>
          </button>
          <button type="button" data-pool=${v.id} aria-pressed=${String(inPool)} aria-label=${T(t, "vInMix", { name })} title=${T(t, "vInMix", { name })}
            disabled=${inPool && d.pool.length <= 2} onClick=${() => dash((x) => clampDash({ ...x, pool: inPool ? x.pool.filter((p) => p !== v.id) : [...x.pool, v.id] }))}
            class="ms-press absolute top-0 right-0 size-12 grid place-items-center disabled:opacity-60">
            <iconify-icon icon=${inPool ? "lucide:circle-check" : "lucide:circle"} class=${`text-xl ${inPool ? "text-primary" : "text-muted"}`}></iconify-icon>
          </button>
        </div>`;
      })}
    </div>`;
  }
  const chosen = picks(d), full = chosen.length >= MAX_VIS;
  return html`<div class=${box} role="group" aria-label=${T(t, "vPick")}>
    ${VISUALS.map((v) => {
      const on = chosen.includes(v.id);
      return html`<button key=${v.id} type="button" data-visual=${v.id} data-pick=${v.id} aria-pressed=${String(on)} disabled=${!on && full}
        onClick=${() => dash((x) => togglePick(x, v.id))}
        class=${`ms-press ${tile} flex flex-col items-center gap-1.5 px-2 pt-6 pb-3 disabled:opacity-50 ${on ? "bg-primary text-primary-content" : "sf-raised sf-e2"}`}>
        <iconify-icon icon=${VISUAL_ICON[v.id]} class=${`text-3xl ${on ? "" : "text-muted"}`}></iconify-icon>
        <span class="text-sm font-semibold max-w-full truncate">${T(t, v.label)}</span>
        ${on ? html`<iconify-icon icon="lucide:check" class="absolute top-2 right-2 text-xl"></iconify-icon>` : null}
      </button>`;
    })}
  </div>`;
}

const layerIcon = (l) => (l.kind === "dance" ? "lucide:person-standing" : l.kind === "img" ? "lucide:image" : l.fam === "auto" ? "lucide:shuffle" : VISUAL_ICON[l.fam]);
function layerName(t, l, d) {
  if (l.kind === "dance") return T(t, "lDancers", { n: d.dancers.length });
  if (l.kind === "img") return T(t, "lPic", { n: d.layers.filter((x) => x.kind === "img").findIndex((x) => x.id === l.id) + 1 });
  return l.fam === "auto" ? T(t, "lAuto") : T(t, VISUALS[visualIndex(l.fam)].label);
}
function dropLayer(l) {
  if (l.kind === "dance") { $sel.set(""); dash((x) => clampDash({ ...x, dancers: [] })); return; }
  if (l.kind === "img") delPic(l.id).catch(() => {});
  if ($sel.get() === l.id) $sel.set("");
  dash((x) => removeLayer(x, l.id));
}
const IB = "ms-press size-[var(--takt-tap)] grid place-items-center shrink-0 disabled:opacity-40";

function LayerRow({ t, l, d, open, top, bottom }) {
  const name = layerName(t, l, d);
  const set = (patch) => $dash.set(setLayer($dash.get(), l.id, patch));
  return html`<li data-layer=${l.id} data-open=${open ? "yes" : "no"} class=${`rounded-[var(--ms-r)] ${open ? "sf-raised sf-e2" : ""}`}>
    <div class="flex items-center min-w-0">
      <button type="button" data-layer-open=${l.id} aria-expanded=${String(open)} onClick=${() => { haptic.tick(); $sel.set(open ? "" : l.id); }}
        class="ms-press flex-1 min-w-0 min-h-[var(--takt-tap)] flex items-center gap-3 px-3 text-left text-base">
        <iconify-icon icon=${layerIcon(l)} class=${`text-2xl shrink-0 ${l.hidden ? "text-muted" : ""}`}></iconify-icon>
        <span class=${`font-semibold truncate ${l.hidden ? "text-muted line-through" : ""}`}>${name}</span>
        <span class="hidden @md:inline text-xs text-muted shrink-0">${T(t, l.full ? "lFull" : "lWindow")}</span>
      </button>
      <button type="button" data-layer-eye=${l.id} aria-pressed=${String(!l.hidden)} aria-label=${T(t, l.hidden ? "lShow" : "lHide", { name })} title=${T(t, l.hidden ? "lShow" : "lHide", { name })}
        onClick=${() => { haptic.tick(); set({ hidden: !l.hidden }); }} class=${IB}><iconify-icon icon=${l.hidden ? "lucide:eye-off" : "lucide:eye"} class="text-2xl"></iconify-icon></button>
      <button type="button" data-layer-up=${l.id} disabled=${top} aria-label=${T(t, "lUp", { name })} title=${T(t, "lUp", { name })}
        onClick=${() => dash((x) => raise(x, l.id, 1))} class=${IB}><iconify-icon icon="lucide:arrow-up" class="text-2xl"></iconify-icon></button>
      <button type="button" data-layer-down=${l.id} disabled=${bottom} aria-label=${T(t, "lDown", { name })} title=${T(t, "lDown", { name })}
        onClick=${() => dash((x) => raise(x, l.id, -1))} class=${IB}><iconify-icon icon="lucide:arrow-down" class="text-2xl"></iconify-icon></button>
    </div>
    ${open && l.kind === "dance" ? html`<div data-layer-cfg class="flex flex-col gap-[var(--ms-gap)] px-2 pb-2">
      <${Slider} id="op-dance" attr="data-lop" label=${T(t, "lOpacity")} value=${l.op} min=${0} max=${1} step=${0.01} onInput=${(v) => set({ op: v })} />
      <${Segmented} label=${T(t, "dLook")} attr="data-dlook" value=${d.look} onChange=${(id) => dash((x) => clampDash({ ...x, look: id }))}
        items=${DANCE_LOOKS.map((id) => ({ id, label: T(t, id === "paper" ? "dPaper" : "dShadow"), icon: id === "paper" ? "lucide:scroll" : "lucide:moon" }))} />
      <${CastPicker} t=${t} d=${d} />
      <${MovePicker} t=${t} d=${d} />
      <button type="button" data-lremove="dance" onClick=${() => dropLayer(l)} class=${`btn btn-ghost text-error self-start ${BIG}`}>
        <iconify-icon icon="lucide:trash-2" class="text-xl"></iconify-icon>${T(t, "dClear")}</button>
    </div>` : open ? html`<div data-layer-cfg class="flex flex-col gap-[var(--ms-gap)] px-2 pb-2">
      <${Slider} id=${`op-${l.id}`} attr="data-lop" label=${T(t, "lOpacity")} value=${l.op} min=${0} max=${1} step=${0.01} onInput=${(v) => set({ op: v })} />
      <div class="flex flex-col gap-1">
        <span class="font-mono uppercase tracking-wide font-semibold text-[length:var(--ms-label)] text-muted">${T(t, "lBeat")}</span>
        <${Segmented} label=${T(t, "lBeat")} attr="data-ldiv" value=${String(l.div)} onChange=${(id) => { haptic.tick(); set({ div: Number(id) }); }}
          items=${DIVS.map((x) => ({ id: String(x), label: T(t, "lDiv", { n: x === 0.5 ? "½" : x }) }))} />
      </div>
      ${l.kind === "img"
        ? html`<${Slider} id=${`pu-${l.id}`} attr="data-lpulse" label=${T(t, "lPulse")} value=${l.pulse} min=${0} max=${1} step=${0.01} onInput=${(v) => set({ pulse: v })} />`
        : html`<${Slider} id=${`re-${l.id}`} attr="data-lreact" label=${T(t, "lReact")} value=${l.react} min=${0} max=${1} step=${0.01} onInput=${(v) => set({ react: v })} />`}
      <div class="flex gap-2 flex-wrap">
        <button type="button" data-lfull=${l.id} onClick=${() => { haptic.tick(); set({ full: !l.full }); }} class=${`btn ${BIG}`}>
          <iconify-icon icon=${l.full ? "lucide:minimize-2" : "lucide:maximize-2"} class="text-xl"></iconify-icon>${T(t, l.full ? "lToWindow" : "lToFull")}</button>
        ${l.id !== "auto" ? html`<button type="button" data-lremove=${l.id} onClick=${() => dropLayer(l)} class=${`btn btn-ghost text-error ${BIG}`}>
          <iconify-icon icon="lucide:trash-2" class="text-xl"></iconify-icon>${T(t, "lRemove")}</button>` : null}
      </div>
    </div>` : null}
  </li>`;
}

const { loadCatalog, getCatalog } = createMoves("/afterdark/");
const TIER_TINT = { light: "#8B5CF6", groove: "#39FF6A", drive: "#FF3EB5" };
const SHOW_MAX = 400;
const lower = (s) => String(s || "").toLowerCase();
const setMoves = (ids) => dash((x) => clampDash({ ...x, moves: ids }));
const toggleMove = (id) => dash((x) => {
  const on = x.moves.includes(id);
  if (on && x.moves.length === 1) return x;
  return clampDash({ ...x, moves: on ? x.moves.filter((m) => m !== id) : [...x.moves, id] });
});
const moveChip = (on) => `ms-press btn rounded-full h-auto min-h-[var(--takt-tap)] py-2 pl-3 pr-4 gap-2 normal-case font-normal text-left max-w-full ${on ? "btn-primary" : "btn-ghost border border-base-content/15"}`;
function MoveChip({ m, on }) {
  const tint = TIER_TINT[m.tier] || TIER_TINT.groove;
  return html`<button type="button" data-move=${m.id} aria-pressed=${String(on)} title=${m.name} onClick=${() => { haptic.tick(); toggleMove(m.id); }} class=${moveChip(on)}>
    <span class="size-2.5 rounded-full shrink-0" style=${`background:${tint};box-shadow:${on ? `0 0 6px ${tint}` : "none"}`}></span>
    <span class="text-sm leading-tight min-w-0 [overflow-wrap:anywhere]">${m.name}</span>
  </button>`;
}
function MovePicker({ t, d }) {
  const [catalog, setCatalog] = useState(getCatalog());
  const [q, setQ] = useState("");
  const [more, setMore] = useState(false);
  useEffect(() => { if (!catalog) loadCatalog().then(setCatalog); }, []);
  const chosen = new Set(d.moves);
  const ql = lower(q.trim());
  const hit = (m) => !ql || lower(m.name).includes(ql) || lower(m.title).includes(ql);
  const libDances = (catalog || []).filter((m) => m.dance), libRest = (catalog || []).filter((m) => !m.dance);
  const curated = MOVES.filter(hit), dances = libDances.filter(hit);
  const rest = more || ql ? libRest.filter(hit) : [];
  const allDanceIds = [...MOVES.map((m) => m.id), ...libDances.map((m) => m.id)];
  const isStars = d.moves.length === DEFAULT_MOVES.length && DEFAULT_MOVES.every((id) => chosen.has(id));
  const allOn = allDanceIds.length > 0 && allDanceIds.every((id) => chosen.has(id));
  return html`<div data-move-picker class="flex flex-col gap-2 pt-2">
    <span class="font-mono uppercase tracking-wide font-semibold text-[length:var(--ms-label)] text-muted">${T(t, "dMoves", { n: d.moves.length })}</span>
    <div class="flex flex-wrap gap-2 items-center">
      <button type="button" data-stars aria-pressed=${String(isStars)} onClick=${() => { haptic.tick(); setMoves(DEFAULT_MOVES.slice()); }} class=${moveChip(isStars)}>
        <iconify-icon icon="lucide:star" class="text-lg"></iconify-icon>${T(t, "dStars")}</button>
      <button type="button" data-all-moves aria-pressed=${String(allOn)} onClick=${() => { haptic.tick(); setMoves(allOn ? DEFAULT_MOVES.slice() : allDanceIds); }} class=${moveChip(allOn)}>
        <iconify-icon icon="lucide:sparkles" class="text-lg"></iconify-icon>${T(t, "dAllDances")}</button>
      <textarea rows="1" data-line enterkeyhint="search" data-move-search value=${q} placeholder=${T(t, "dSearch")} aria-label=${T(t, "dSearch")} onInput=${(e) => setQ(e.currentTarget.value)}
        class="textarea textarea-bordered bg-base-100 flex-1 min-w-48 min-h-[var(--takt-tap)] text-base leading-snug"></textarea>
    </div>
    <div data-move-list class="flex flex-wrap gap-2">
      ${curated.map((m) => html`<${MoveChip} key=${m.id} m=${m} on=${chosen.has(m.id)} />`)}
      ${dances.map((m) => html`<${MoveChip} key=${m.id} m=${m} on=${chosen.has(m.id)} />`)}
    </div>
    ${!catalog ? html`<p class="text-sm text-muted">${T(t, "dLoadingLib")}</p>`
      : more || ql ? html`
        <span class="font-mono uppercase tracking-wide font-semibold text-[length:var(--ms-label)] text-muted pt-2">${T(t, "dMore", { n: rest.length })}</span>
        <div data-more-list class="flex flex-wrap gap-2">${rest.slice(0, SHOW_MAX).map((m) => html`<${MoveChip} key=${m.id} m=${m} on=${chosen.has(m.id)} />`)}</div>
        ${rest.length > SHOW_MAX ? html`<p class="text-sm text-muted">${T(t, "dNarrow")}</p>` : null}`
      : html`<button type="button" data-more-moves onClick=${() => setMore(true)} class=${`btn btn-ghost self-start ${BIG}`}>
          <iconify-icon icon="lucide:chevrons-down" class="text-xl"></iconify-icon>${T(t, "dMore", { n: libRest.length })}</button>`}
  </div>`;
}

function CastPicker({ t, d }) {
  const full = d.dancers.length >= MAX_DANCERS;
  const admin = useStore($admin), mine = useStore($mine);
  const faces = [...DANCE_CAST.map((c) => ({ id: c.id, name: c.name, face: avatarUrl(c.id) })), ...(admin ? mine.map((c) => ({ id: c.id, name: c.name || "—", face: c.avatar, own: true })) : [])];
  return html`<div class="flex flex-col gap-1">
    <span class="font-mono uppercase tracking-wide font-semibold text-[length:var(--ms-label)] text-muted">${T(t, full ? "danceFull" : "dCast", { n: MAX_DANCERS })}</span>
    <div role="group" aria-label=${T(t, "dCast", { n: MAX_DANCERS })} class="grid grid-cols-[repeat(auto-fill,minmax(var(--takt-tap),1fr))] gap-2">
      ${faces.map((c) => {
        const n = d.dancers.filter((x) => x.cast === c.id).length;
        return html`<button key=${c.id} type="button" data-cast=${c.id} data-own=${c.own ? "yes" : null} disabled=${full} aria-label=${T(t, "dAddOne", { name: c.name })} title=${T(t, "dAddOne", { name: c.name })}
          onClick=${() => addDancerOf(c.id)} class="ms-press relative aspect-square min-h-[var(--takt-tap)] rounded-2xl overflow-hidden sf-inset grid place-items-center disabled:opacity-40">
          ${c.face ? html`<img src=${c.face} alt="" loading="lazy" class="size-full object-cover" />` : html`<iconify-icon icon="lucide:person-standing" class="text-2xl"></iconify-icon>`}
          ${n ? html`<span class="absolute top-1 right-1 min-w-6 h-6 px-1.5 rounded-full bg-base-content text-base-100 text-xs font-bold grid place-items-center tabular-nums">${n}</span>` : null}
        </button>`;
      })}
    </div>
    ${admin ? html`<${MakeDancer} t=${t} />` : null}
  </div>`;
}

const GEN_STAGE = { look: "gLook", picture: "gPicture", queued: "gQueued", mesh: "gMesh", rig: "gRig", store: "gStore" };
function MakeDancer({ t }) {
  const stage = useStore($genLoading), pct = useStore($genPct), error = useStore($genError);
  const [prompt, setPrompt] = useState("");
  const file = useRef();
  const go = (input) => { haptic.tick(); maker().generateCharacter(input); };
  const words = () => { const p = prompt.trim(); if (p && !stage) go({ prompt: p, name: nameFrom(p), kind: "human" }); };
  const photo = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f || stage) return;
    try { const { toDataURL } = await import("/_rt/intake.js"); const url = URL.createObjectURL(f); const shot = await toDataURL(url, 1024); URL.revokeObjectURL(url); go({ photo: shot.data, name: "", kind: "human" }); }
    catch { $genError.set("eFailed"); }
  };
  return html`<div data-make-dancer class="flex flex-col gap-2 pt-2">
    <span class="font-mono uppercase tracking-wide font-semibold text-[length:var(--ms-label)] text-muted">${T(t, "gMake")}</span>
    ${stage
      ? html`<div data-gen-stage=${stage} class="flex items-center gap-3 min-h-[var(--takt-tap)]">
          <progress class="progress flex-1" value=${stage === "picture" || stage === "mesh" || stage === "rig" ? pct : null} max="100"></progress>
          <span class="text-sm text-muted shrink-0">${T(t, GEN_STAGE[stage] || "gQueued")}</span>
          <button type="button" data-gen-cancel onClick=${() => maker().cancelGenerate()} class=${`btn btn-ghost ${BIG}`}>${T(t, "gCancel")}</button>
        </div>`
      : html`<div class="flex flex-wrap gap-2">
          <textarea data-gen-prompt rows="1" maxlength="300" value=${prompt} onInput=${(e) => setPrompt(e.currentTarget.value)}
            placeholder=${T(t, "gWords")} aria-label=${T(t, "gWords")} class="textarea textarea-bordered bg-base-100 flex-1 min-w-48 min-h-[var(--takt-tap)] text-base leading-snug"></textarea>
          <button type="button" data-gen-go disabled=${!prompt.trim()} onClick=${words} class=${`btn btn-primary ${BIG}`}>
            <iconify-icon icon="lucide:sparkles" class="text-xl"></iconify-icon>${T(t, "gGo")}</button>
          <button type="button" data-gen-photo onClick=${() => file.current?.click()} class=${`btn ${BIG}`}>
            <iconify-icon icon="lucide:camera" class="text-xl"></iconify-icon>${T(t, "gPhoto")}</button>
          <input ref=${file} type="file" accept="image/*" class="hidden" tabindex="-1" aria-hidden="true" onChange=${photo} />
        </div>`}
    ${error ? html`<p data-gen-error role="alert" class="text-sm text-error">${T(t, error)}</p>` : null}
  </div>`;
}

function Layers({ t, d }) {
  const sel = useStore($sel);
  const rows = [...listedLayers(d)].reverse();
  return html`<ol data-layers aria-label=${T(t, "secLayers")} class="flex flex-col gap-1">
    ${rows.map((l, i) => html`<${LayerRow} key=${l.id} t=${t} l=${l} d=${d} open=${sel === l.id} top=${i === 0} bottom=${i === rows.length - 1} />`)}
  </ol>`;
}

function useAddPic(t, toast) {
  const ref = useRef();
  const pick = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > PIC_MAX_BYTES) { toast?.(T(t, "picBig")); return; }
    try {
      const pic = await openPic(f);
      const aspect = pic.aspect;
      pic.first?.close?.(); pic.close();
      const id = `img-${Date.now().toString(36)}`;
      await putPic(id, f);
      $dash.set(addImage($dash.get(), id, aspect));
      $sel.set(id);
      haptic.ok();
    } catch { toast?.(T(t, "picFail")); }
  };
  const input = html`<input ref=${ref} type="file" accept="image/*" class="hidden" data-pic-input tabindex="-1" aria-hidden="true" onChange=${pick} />`;
  return { open: () => ref.current?.click(), input };
}

function Editor({ t, d, toast }) {
  const sel = useStore($sel);
  const [, redraw] = useState(0);
  const drag = useRef(null), last = useRef(null);
  const add = useAddPic(t, toast);
  useEffect(() => {
    document.documentElement.dataset.immersive = "";
    const r = () => redraw((x) => x + 1);
    addEventListener("resize", r);
    return () => { delete document.documentElement.dataset.immersive; removeEventListener("resize", r); };
  }, []);
  const vw = innerWidth, vh = innerHeight, fr = frameRect();
  const shown = shownLayers(d);
  const cur = shown.find((l) => l.id === sel);
  const danceOn = shown.some((l) => l.kind === "dance");
  const dSel = sel.startsWith("d:") ? d.dancers.find((x) => x.id === sel.slice(2)) : null;
  const pct = ([x0, y0, x1, y1]) => `left:${x0 * 100}%;top:${y0 * 100}%;width:${(x1 - x0) * 100}%;height:${(y1 - y0) * 100}%`;
  const centre = (z) => ({ x: (fr.x + (z.x + z.w / 2) * fr.w) * vw, y: (fr.y + (z.y + z.h / 2) * fr.h) * vh });
  const hitDancer = (px, py) => {
    if (!danceOn) return null;
    const front = [...d.dancers].sort((p, q) => (q.y + q.h) - (p.y + p.h));
    return front.find((z) => {
      const c = centre(z), a = -z.rot * Math.PI / 180, dx = px - c.x, dy = py - c.y;
      const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
      return Math.abs(lx) <= (z.w * fr.w * vw) / 2 && Math.abs(ly) <= (z.h * fr.h * vh) / 2;
    }) || null;
  };
  const setD = (id, patch) => $dash.set(clampDash({ ...$dash.get(), dancers: setDancer($dash.get().dancers, id, patch) }));
  const dragDancer = (g, e) => {
    const z = g.dancer, dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (g.handle === "rot") { const c = centre(z); setD(z.id, { rot: turnToward(c.x, c.y, e.clientX, e.clientY) }); return; }
    if (g.handle) {
      const a = -z.rot * Math.PI / 180, lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
      const w = Math.max(0.03, z.w + (2 * (g.handle.includes("l") ? -lx : lx)) / (fr.w * vw));
      const h = Math.max(0.06, z.h + (2 * (g.handle.includes("t") ? -ly : ly)) / (fr.h * vh));
      setD(z.id, { w, h, x: z.x + z.w / 2 - w / 2, y: z.y + z.h / 2 - h / 2 });
      return;
    }
    setD(z.id, { x: z.x + dx / (fr.w * vw), y: z.y + dy / (fr.h * vh) });
  };
  const down = (e) => {
    const handle = e.target.closest?.("[data-handle]")?.dataset.handle || "";
    if (handle && dSel) {
      drag.current = { x: e.clientX, y: e.clientY, handle, dancer: dSel, moved: false };
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { }
      return;
    }
    const z = handle ? null : hitDancer(e.clientX, e.clientY);
    if (z) {
      if ($sel.get() !== `d:${z.id}`) { haptic.tick(); $sel.set(`d:${z.id}`); }
      drag.current = { x: e.clientX, y: e.clientY, handle: "", dancer: z, moved: false };
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { }
      return;
    }
    const ux = e.clientX / vw, uy = e.clientY / vh;
    const hits = [...shown].reverse().filter((l) => { const [x0, y0, x1, y1] = stageRect(l, fr); return ux >= x0 && ux <= x1 && uy >= y0 && uy <= y1; });
    const id = handle ? $sel.get() : hits.some((l) => l.id === $sel.get()) ? $sel.get() : hits[0]?.id || "";
    drag.current = { x: e.clientX, y: e.clientY, handle, id, hits, moved: false, start: $dash.get().layers.find((l) => l.id === id) };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { }
  };
  const move = (e) => {
    const g = drag.current;
    if (g?.dancer) {
      if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 6) return;
      g.moved = true;
      dragDancer(g, e);
      return;
    }
    if (!g || !g.start || g.start.full) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.moved && Math.hypot(dx, dy) < 6) return;
    g.moved = true;
    const fx = dx / (fr.w * vw), fy = dy / (fr.h * vh);
    if ($sel.get() !== g.id) $sel.set(g.id);
    $dash.set(setLayer($dash.get(), g.id, g.handle ? resizeRect(g.start, g.handle, fx, fy) : moveRect(g.start, fx, fy)));
  };
  const up = () => {
    const g = drag.current;
    drag.current = null;
    if (!g || g.moved || g.dancer) return;
    const now = performance.now(), cur = $sel.get();
    if (g.id && g.id === cur && last.current && last.current.id === cur && now - last.current.at < 320) {
      const l = $dash.get().layers.find((x) => x.id === cur);
      if (l) dash((x) => setLayer(x, cur, { full: !l.full }));
      last.current = null;
      return;
    }
    const k = g.hits.findIndex((l) => l.id === cur);
    const next = k >= 0 ? (g.hits.length > 1 ? g.hits[(k + 1) % g.hits.length].id : cur) : g.hits[0]?.id || "";
    haptic.tick();
    $sel.set(next);
    last.current = { id: next, at: now };
  };
  const stop = (e) => e.stopPropagation();
  return html`<div data-layout class="takt-layout takt-big fixed inset-0 z-[70] touch-none select-none" onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${() => { drag.current = null; }}>
    <div data-frame class="takt-frame" style=${pct([fr.x, fr.y, fr.x + fr.w, fr.y + fr.h])} aria-hidden="true"></div>
    ${shown.map((l) => {
      const on = l.id === sel;
      return html`<div key=${l.id} data-lrect=${l.id} data-sel=${on ? "yes" : "no"} class=${`takt-lrect ${on ? "is-sel" : ""}`} style=${pct(stageRect(l, fr))}>
        ${on ? html`<span class="takt-ltag">${layerName(t, l, d)}</span>` : null}
        ${on && !l.full ? ["tl", "tr", "bl", "br"].map((c) => html`<i key=${c} data-handle=${c} class=${`takt-handle takt-${c}`}></i>`) : null}
      </div>`;
    })}
    ${danceOn ? d.dancers.map((z) => {
      const on = dSel?.id === z.id;
      return html`<div key=${z.id} data-ldancer=${z.id} data-sel=${on ? "yes" : "no"} class=${`takt-lrect ${on ? "is-sel" : ""}`}
        style=${`${pct([fr.x + z.x * fr.w, fr.y + z.y * fr.h, fr.x + (z.x + z.w) * fr.w, fr.y + (z.y + z.h) * fr.h])};transform:rotate(${z.rot}deg)`}>
        ${on ? ["tl", "tr", "bl", "br"].map((c) => html`<i key=${c} data-handle=${c} class=${`takt-handle takt-${c}`}></i>`) : null}
        ${on ? html`<i data-handle="rot" aria-hidden="true" class="absolute left-1/2 -top-14 -translate-x-1/2 size-10 rounded-full bg-white shadow-[0_0_0_2px_rgba(0,0,0,.5)] grid place-items-center pointer-events-auto">
          <iconify-icon icon="lucide:rotate-cw" class="text-xl text-black"></iconify-icon></i>` : null}
      </div>`;
    }) : null}
    <div data-layout-bar class="takt-bar" onPointerDown=${stop} onPointerUp=${stop}>
      <button type="button" data-bar-up disabled=${!cur} aria-label=${T(t, "barUp")} title=${T(t, "barUp")} onClick=${() => cur && dash((x) => raise(x, cur.id, 1))} class=${IB}><iconify-icon icon="lucide:arrow-up" class="text-2xl"></iconify-icon></button>
      <button type="button" data-bar-down disabled=${!cur} aria-label=${T(t, "barDown")} title=${T(t, "barDown")} onClick=${() => cur && dash((x) => raise(x, cur.id, -1))} class=${IB}><iconify-icon icon="lucide:arrow-down" class="text-2xl"></iconify-icon></button>
      <button type="button" data-bar-full disabled=${!cur} aria-label=${T(t, cur?.full ? "lToWindow" : "lToFull")} title=${T(t, cur?.full ? "lToWindow" : "lToFull")} onClick=${() => cur && dash((x) => setLayer(x, cur.id, { full: !cur.full }))} class=${IB}>
        <iconify-icon icon=${cur?.full ? "lucide:minimize-2" : "lucide:maximize-2"} class="text-2xl"></iconify-icon></button>
      ${dSel ? html`<button type="button" data-bar-flip aria-label=${T(t, "barFlip")} title=${T(t, "barFlip")} onClick=${() => { haptic.tick(); setD(dSel.id, { flip: !dSel.flip }); }} class=${IB}><iconify-icon icon="lucide:flip-horizontal-2" class="text-2xl"></iconify-icon></button>
        <button type="button" data-bar-del aria-label=${T(t, "barDel")} title=${T(t, "barDel")} onClick=${() => { haptic.tick(); $sel.set(""); dash((x) => clampDash({ ...x, dancers: removeDancer(x.dancers, dSel.id) })); }} class=${IB}><iconify-icon icon="lucide:trash-2" class="text-2xl"></iconify-icon></button>` : null}
      <button type="button" data-bar-dancer disabled=${d.dancers.length >= MAX_DANCERS} aria-label=${T(t, "danceAdd")} title=${T(t, "danceAdd")} onClick=${() => addDancerOf()} class=${IB}><iconify-icon icon="lucide:person-standing" class="text-2xl"></iconify-icon></button>
      <button type="button" data-bar-add disabled=${d.layers.filter((l) => l.kind === "img").length >= MAX_IMG} aria-label=${T(t, "picAdd")} title=${T(t, "picAdd")} onClick=${add.open} class=${IB}><iconify-icon icon="lucide:image-plus" class="text-2xl"></iconify-icon></button>
      <button type="button" data-layout-done onClick=${() => { haptic.tick(); $edit.set(false); }} class=${`btn btn-primary ${BIG}`}>${T(t, "done")}</button>
      ${add.input}
    </div>
  </div>`;
}

export function taktDash({ t, toast }) {
  const d = useStore($dash);
  const editing = useStore($edit);
  useBackLayer(editing, () => $edit.set(false));
  const [sec, setSec] = useState("layers");
  const [expanded, setExpanded] = useState(() => globalThis.innerHeight < 600);
  const add = useAddPic(t, toast);
  useEffect(() => () => { $focus.set(-1); $edit.set(false); }, []);
  const setMode = (mode) => {
    $focus.set(-1);
    dash((x) => {
      const y = clampDash({ ...x, mode });
      return mode === "pick" && !picks(y).length ? togglePick(y, VISUALS[Math.max(0, env.score.a.family)].id) : y;
    });
  };
  const imgs = d.layers.filter((l) => l.kind === "img").length;
  const wide = useWideDash();
  if (editing) return html`<${Fragment}><${Field} /><${Editor} t=${t} d=${d} toast=${toast} /><//>`;
  const label = "font-mono uppercase tracking-wide font-semibold text-[length:var(--ms-label)] text-muted";
  const secs = html`<${Segmented} label=${T(t, "tabDash")} attr="data-dsec" value=${sec} onChange=${(id) => { haptic.tick(); setSec(id); }}
    items=${[wide ? { id: "layers", label: T(t, "secVisuals"), icon: "lucide:sparkles" } : { id: "layers", label: T(t, "secLayers"), icon: "lucide:layers" },
      { id: "colors", label: T(t, "secColors"), icon: "lucide:palette" }, { id: "clip", label: T(t, "secClip"), icon: "lucide:clapperboard" }]} />`;
  const layout = html`<button type="button" data-layout-open onClick=${() => { haptic.tick(); $edit.set(true); }} class=${`btn shrink-0 ${BIG}`}>
    <iconify-icon icon="lucide:move" class="text-xl"></iconify-icon>${T(t, "layout")}</button>`;
  const fullDance = d.dancers.length >= MAX_DANCERS;
  const layers = html`<${Layers} t=${t} d=${d} />
    <div class="flex flex-wrap gap-2">
      <button type="button" data-add-pic disabled=${imgs >= MAX_IMG} onClick=${add.open} class=${`btn ${BIG}`}>
        <iconify-icon icon="lucide:image-plus" class="text-xl"></iconify-icon>${T(t, imgs >= MAX_IMG ? "picFull" : "picAdd")}</button>
      <button type="button" data-add-dancer disabled=${fullDance} onClick=${() => { addDancerOf(); $sel.set("dance"); }} class=${`btn ${BIG}`}>
        <iconify-icon icon="lucide:person-standing" class="text-xl"></iconify-icon>${T(t, fullDance ? "danceFull" : "danceAdd", { n: MAX_DANCERS })}</button>
    </div>
    ${add.input}`;
  const main = sec === "clip" ? html`<${ClipQuality} t=${t} />` : sec === "colors" ? html`<${Colors} t=${t} />` : html`<div data-dash-layers class="flex flex-col gap-[var(--ms-gap)]">
    <${Segmented} label=${T(t, "secVisuals")} attr="data-vmode" value=${d.mode} onChange=${setMode}
      items=${[{ id: "mix", label: T(t, "vMix"), icon: "lucide:shuffle" }, { id: "pick", label: T(t, "vPick"), icon: "lucide:list-checks" }]} />
    ${d.mode === "mix"
      ? html`<${Segmented} label=${T(t, "vEvery")} attr="data-every" value=${String(d.every)} onChange=${(id) => dash((x) => clampDash({ ...x, every: Number(id) }))}
          items=${EVERY.map((e) => ({ id: String(e), label: T(t, "vBeats", { n: e }) }))} />`
      : html`<div class="tk-limit"><span>${T(t, "vPickHint", { n: MAX_VIS })}</span><strong aria-live="polite">${picks(d).length} / ${MAX_VIS}</strong></div>`}
    <${Tiles} t=${t} d=${d} grid=${wide} />
    ${wide ? null : layers}
  </div>`;
  const col = "min-h-0 overflow-y-auto flex flex-col gap-[var(--ms-gap)] p-1 -m-1";
  return html`<${Fragment}>
    <${Field} />
    <div data-dash data-expanded=${String(expanded)} data-mode=${d.mode} data-wide=${wide ? "yes" : "no"} class="takt-big relative z-10 h-full min-h-0 flex flex-col justify-end gap-[var(--ms-gap)]">
      <button class="tk-size btn" aria-expanded=${expanded} onClick=${() => setExpanded(!expanded)}>
        <iconify-icon icon=${expanded ? "lucide:chevron-down" : "lucide:chevron-up"}></iconify-icon>
        ${T(t, expanded ? "moreStage" : "moreControls")}
      </button>
      ${wide && sec === "colors"
        ? html`<${Panel} className="shrink-0 h-[64%] min-h-0">
            <div class="flex items-center gap-2"><div class="w-[min(35rem,50%)]">${secs}</div><span class="flex-1"></span><${ResetGrade} t=${t} /></div>
            <div class="flex-1 min-h-0 overflow-y-auto p-1 -m-1"><${Colors} t=${t} wide /></div>
          </${Panel}>`
        : wide
        ? html`<${Panel} className="shrink-0 h-[64%] min-h-0">
            <div class="flex-1 min-h-0 grid grid-cols-2 gap-[calc(var(--ms-gap)*2)]">
              <section class=${col}>${secs}${main}</section>
              <section data-dash-side class=${col}>
                <div class="flex items-center justify-between gap-2"><span class=${label}>${T(t, "secLayers")}</span>${layout}</div>
                ${layers}
              </section>
            </div>
          </${Panel}>`
        : html`<${Panel} className="shrink-0 max-h-[58%] overflow-y-auto">
            <div class="tk-tabs"><div class="flex-1 min-w-0">${secs}</div>${layout}</div>
            ${main}
          </${Panel}>`}
    </div>
  <//>`;
}
