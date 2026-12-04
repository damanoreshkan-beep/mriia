import { html } from "htm/preact";
import { Fragment } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { atom } from "nanostores";
import { persistentAtom } from "@nanostores/persistent";
import { useStore } from "@nanostores/preact";
import { T } from "/_rt/i18n.js";
import { haptic, wakeLock } from "/_rt/sensors.js";
import { holdAudio } from "/_rt/mediasession.js";
import { gate } from "/_rt/gate.js";
import { Panel, Segmented, Slider, Transport } from "/_rt/ui.js";
import { GlStage } from "/_rt/glstage.js";
import { retryDelay, progressCheck } from "/_rt/tide.js";
import { bassEnergy, stepPulse, idleGroove } from "/_rt/afterdark.js";
import { spectralFlux, stepBeat } from "/_rt/afterbeat.js";
import {
  createScore, stepScore, STATIONS, stationById, GRADE, GRADE_RANGE, clampGrade, packGrade, VISUALS, EVERY, setRules, visualIndex,
  DASH, DIVS, MAX_VIS, MAX_IMG, clampDash, listedLayers, picks, togglePick, addImage, removeLayer, setLayer, raise, moveRect, resizeRect, stageRect, packLayers, shownLayers,
} from "/_rt/takt.js";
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
const $station = persistentAtom("takt:station", STATIONS[0].id);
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
  const st = stationById($station.get());
  if (!np) np = holdAudio({ title: "Takt", artist: st.credit, onPlay: () => { if (!$playing.get()) start(); }, onPause: () => stop(), resumeCtx: () => ctx?.resume() });
  np.setPlaying("Takt");
}

function play({ reconnect = false } = {}) {
  if (gate || typeof Audio === "undefined") { $playing.set(true); $state.set("live"); hold(); return; }
  if (!reconnect) attempt = 0;
  clearTimeout(retryTimer); clearTimeout(connectTimer);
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
  a.src = stationById($station.get()).url;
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

const Field = () => html`<${GlStage} shader=${new URL("takt.frag", import.meta.url)} seed=${0.37} vary=${vary} ink=${ink} points=${points} buf=${bufFn} cam=${atlas.sheet} zClass="z-0" />`;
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
    <${Field} />
    <div data-takt data-state=${state} data-bpm=${bpm || ""} data-immersive=${hidden ? "yes" : "no"} data-rec=${recS.state || "none"}
      class="relative z-10 h-full min-h-0 flex flex-col items-center justify-center gap-3 p-[var(--ms-pad)]">
      <${Transport} form className="w-full" locale=${loc} playing=${playing} onToggle=${toggle} stopIcon />
      ${playing ? html`<div data-rec-corner class="absolute bottom-[var(--ms-pad)] right-[var(--ms-pad)] flex items-center gap-2">
        ${recording ? html`<div data-rec-left role="timer" aria-label=${T(t, "recLeft")} class="takt-rec font-mono tabular-nums">${mmss(recS.left)}</div>` : null}
        ${recS.state === "ready" && !recording ? html`<button id="share" data-share type="button" aria-label=${T(t, "share")} title=${T(t, "share")} onClick=${() => shareAgain(ui)} class=${`${corner} sf-raised sf-e2 text-primary`}>
          <iconify-icon icon="lucide:share-2" class="text-2xl"></iconify-icon></button>` : null}
        ${recS.state === "ready" && recS.tk && !recording ? html`<button data-tiktok type="button" aria-label=${T(t, "saveTk")} title=${T(t, "saveTk")}
          onClick=${() => { if (clip?.tk) { haptic.tick(); saveClip(clip.tk, clip.name.replace(/\.mp4$/, "-tiktok.mp4")); } }}
          class=${`${corner} sf-raised sf-e2 text-primary`}><iconify-icon icon="lucide:music-2" class="text-2xl"></iconify-icon></button>` : null}
        <button id="rec" data-rec=${recording ? "on" : "off"} type="button" aria-pressed=${String(recording)} aria-label=${T(t, recording ? "recStop" : "rec")} title=${T(t, recording ? "recStop" : "rec")}
          onClick=${() => (recording ? rec?.stopByTap() : startRec(ui))}
          class=${`${corner} ${recording ? "bg-error text-error-content" : "sf-raised sf-e2 text-error"}`}>
          <iconify-icon icon=${recording ? "lucide:square" : "lucide:circle-dot"} class="text-2xl"></iconify-icon>
        </button>
      </div>` : null}
    </div>
    ${recording && rec?.canvas && wide() ? html`<${Phone} canvas=${rec.canvas} label=${T(t, "recPreview")} />` : null}
  <//>`;
}

export function taktStations({ t }) {
  const cur = useStore($station);
  const playing = useStore($playing);
  return html`<div class="h-full min-h-0 flex flex-col gap-[var(--ms-gap)]">
    <div role="radiogroup" aria-label=${T(t, "tabStations")} class="grid grid-cols-2 gap-[var(--ms-gap)]">
      ${STATIONS.map((s) => {
        const on = s.id === cur;
        return html`<button key=${s.id} role="radio" aria-checked=${String(on)} data-station=${s.id} onClick=${() => pick(s.id)}
          class=${`ms-press relative rounded-[var(--ms-r)] p-3 flex flex-col items-start gap-2 text-left min-w-0 ${on ? "bg-primary text-primary-content" : "sf-raised sf-e2"}`}>
          ${s.logo
            ? html`<img src=${new URL(`assets/st-${s.logo}`, import.meta.url).href} alt="" width="56" height="56" decoding="async" class="size-14 rounded-xl object-contain bg-[#0b0b0d] p-1" />`
            : html`<span aria-hidden="true" class=${`size-14 rounded-xl grid place-items-center font-mono font-bold text-lg ${on ? "bg-primary-content/15" : "bg-base-content/10"}`}>${s.name.slice(0, 2).toUpperCase()}</span>`}
          ${on && playing ? html`<iconify-icon icon="lucide:audio-waveform" class="absolute top-3 right-3 text-xl"></iconify-icon>` : null}
          <span class="flex flex-col min-w-0 w-full">
            <span class="font-semibold leading-tight line-clamp-2">${s.name}</span>
            <span class=${`text-sm truncate ${on ? "" : "text-muted"}`}>${T(t, s.genre)}</span>
          </span>
        </button>`;
      })}
    </div>
    <div class="flex-1 min-h-0"></div>
  </div>`;
}

const SLIDERS = [
  ["hueFrom", "cHueFrom"], ["hueTo", "cHueTo"], ["sat", "cSat"], ["bright", "cBright"], ["contrast", "cContrast"],
  ["gamma", "cGamma"], ["r", "cR"], ["g", "cG"], ["b", "cB"],
];

function Colors({ t }) {
  const g = useStore($grade);
  const set = (k) => (v) => $grade.set(clampGrade({ ...$grade.get(), [k]: v }));
  const neutral = SLIDERS.every(([k]) => g[k] === GRADE[k]);
  return html`<div data-colors class="flex flex-col gap-[var(--ms-gap)]">
    <div class="ms-cols flex flex-col gap-[var(--ms-gap)]" style="--ms-cols:2">
      ${SLIDERS.map(([k, label]) => { const [min, max, step] = GRADE_RANGE[k]; return html`<${Slider} key=${k} id=${k} attr="data-grade" label=${T(t, label)} value=${g[k]} min=${min} max=${max} step=${step} onInput=${set(k)} />`; })}
    </div>
    <button data-grade-reset disabled=${neutral} onClick=${() => { haptic.tick(); $grade.set({ ...GRADE }); }} class="btn btn-ghost btn-sm self-start rounded-2xl">${T(t, "cReset")}</button>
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
      <${Segmented} size="sm" label=${T(t, "clipSize")} attr="data-clip-size" value=${q.size} onChange=${(id) => set({ size: id })}
        items=${CLIP_SIZES.map((c) => ({ id: c.id, label: label(c) }))} />
    </div>
    <div class="flex flex-col gap-1">
      <span class="font-mono uppercase tracking-wide font-semibold text-[length:var(--ms-label)] text-muted">${T(t, "clipFps")}</span>
      <${Segmented} size="sm" label=${T(t, "clipFps")} attr="data-clip-fps" value=${String(q.fps)} onChange=${(id) => set({ fps: Number(id) })}
        items=${CLIP_FPS.map((f) => ({ id: String(f), label: T(t, "fpsN", { n: f }) }))} />
    </div>
    <p class="text-sm text-muted">${T(t, "clipTkHint")}</p>
  </div>`;
}

const dash = (fn) => { haptic.tick(); $dash.set(fn($dash.get())); };
const RAIL = "flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-1 -m-1";
const TILE = "relative w-24 shrink-0 rounded-[var(--ms-r)]";

function Tiles({ t, d }) {
  const focus = useStore($focus);
  if (d.mode === "mix") {
    return html`<div class=${RAIL} role="group" aria-label=${T(t, "secVisuals")}>
      ${VISUALS.map((v, i) => {
        const name = T(t, v.label), inPool = d.pool.includes(v.id), seen = focus === i;
        return html`<div key=${v.id} data-visual=${v.id} data-seen=${seen ? "yes" : "no"}
          class=${`${TILE} sf-raised sf-e2 ${seen ? "outline outline-2 outline-[var(--app-accent)]" : ""}`}>
          <button type="button" data-preview=${v.id} aria-pressed=${String(seen)} onClick=${() => { haptic.tick(); $focus.set(seen ? -1 : i); }}
            class="ms-press w-full flex flex-col items-center gap-1 px-2 pt-4 pb-2">
            <iconify-icon icon=${VISUAL_ICON[v.id]} class=${`text-2xl ${seen ? "" : "text-muted"}`}></iconify-icon>
            <span class="text-xs font-semibold max-w-full truncate">${name}</span>
          </button>
          <button type="button" data-pool=${v.id} aria-pressed=${String(inPool)} aria-label=${T(t, "vInMix", { name })} title=${T(t, "vInMix", { name })}
            disabled=${inPool && d.pool.length <= 2} onClick=${() => dash((x) => clampDash({ ...x, pool: inPool ? x.pool.filter((p) => p !== v.id) : [...x.pool, v.id] }))}
            class="ms-press absolute top-0 right-0 size-8 grid place-items-center disabled:opacity-60">
            <iconify-icon icon=${inPool ? "lucide:circle-check" : "lucide:circle"} class=${`text-base ${inPool ? "text-primary" : "text-muted"}`}></iconify-icon>
          </button>
        </div>`;
      })}
    </div>`;
  }
  const chosen = picks(d), full = chosen.length >= MAX_VIS;
  return html`<div class=${RAIL} role="group" aria-label=${T(t, "vPick")}>
    ${VISUALS.map((v) => {
      const on = chosen.includes(v.id);
      return html`<button key=${v.id} type="button" data-visual=${v.id} data-pick=${v.id} aria-pressed=${String(on)} disabled=${!on && full}
        onClick=${() => dash((x) => togglePick(x, v.id))}
        class=${`ms-press ${TILE} flex flex-col items-center gap-1 px-2 pt-4 pb-2 disabled:opacity-50 ${on ? "bg-primary text-primary-content" : "sf-raised sf-e2"}`}>
        <iconify-icon icon=${VISUAL_ICON[v.id]} class=${`text-2xl ${on ? "" : "text-muted"}`}></iconify-icon>
        <span class="text-xs font-semibold max-w-full truncate">${T(t, v.label)}</span>
        ${on ? html`<iconify-icon icon="lucide:check" class="absolute top-1.5 right-1.5 text-base"></iconify-icon>` : null}
      </button>`;
    })}
  </div>`;
}

const layerIcon = (l) => (l.kind === "img" ? "lucide:image" : l.fam === "auto" ? "lucide:shuffle" : VISUAL_ICON[l.fam]);
function layerName(t, l, d) {
  if (l.kind === "img") return T(t, "lPic", { n: d.layers.filter((x) => x.kind === "img").findIndex((x) => x.id === l.id) + 1 });
  return l.fam === "auto" ? T(t, "lAuto") : T(t, VISUALS[visualIndex(l.fam)].label);
}
function dropLayer(l) {
  if (l.kind === "img") delPic(l.id).catch(() => {});
  if ($sel.get() === l.id) $sel.set("");
  dash((x) => removeLayer(x, l.id));
}
const IB = "ms-press size-10 grid place-items-center shrink-0 disabled:opacity-40";

function LayerRow({ t, l, d, open, top, bottom }) {
  const name = layerName(t, l, d);
  const set = (patch) => $dash.set(setLayer($dash.get(), l.id, patch));
  return html`<li data-layer=${l.id} data-open=${open ? "yes" : "no"} class=${`rounded-[var(--ms-r)] ${open ? "sf-raised sf-e2" : ""}`}>
    <div class="flex items-center min-w-0">
      <button type="button" data-layer-open=${l.id} aria-expanded=${String(open)} onClick=${() => { haptic.tick(); $sel.set(open ? "" : l.id); }}
        class="ms-press flex-1 min-w-0 flex items-center gap-2 p-2 text-left">
        <iconify-icon icon=${layerIcon(l)} class=${`text-xl shrink-0 ${l.hidden ? "text-muted" : ""}`}></iconify-icon>
        <span class=${`font-semibold truncate ${l.hidden ? "text-muted line-through" : ""}`}>${name}</span>
        <span class="text-xs text-muted shrink-0">${T(t, l.full ? "lFull" : "lWindow")}</span>
      </button>
      <button type="button" data-layer-eye=${l.id} aria-pressed=${String(!l.hidden)} aria-label=${T(t, l.hidden ? "lShow" : "lHide", { name })} title=${T(t, l.hidden ? "lShow" : "lHide", { name })}
        onClick=${() => { haptic.tick(); set({ hidden: !l.hidden }); }} class=${IB}><iconify-icon icon=${l.hidden ? "lucide:eye-off" : "lucide:eye"} class="text-lg"></iconify-icon></button>
      <button type="button" data-layer-up=${l.id} disabled=${top} aria-label=${T(t, "lUp", { name })} title=${T(t, "lUp", { name })}
        onClick=${() => dash((x) => raise(x, l.id, 1))} class=${IB}><iconify-icon icon="lucide:arrow-up" class="text-lg"></iconify-icon></button>
      <button type="button" data-layer-down=${l.id} disabled=${bottom} aria-label=${T(t, "lDown", { name })} title=${T(t, "lDown", { name })}
        onClick=${() => dash((x) => raise(x, l.id, -1))} class=${IB}><iconify-icon icon="lucide:arrow-down" class="text-lg"></iconify-icon></button>
    </div>
    ${open ? html`<div data-layer-cfg class="flex flex-col gap-[var(--ms-gap)] px-2 pb-2">
      <${Slider} id=${`op-${l.id}`} attr="data-lop" label=${T(t, "lOpacity")} value=${l.op} min=${0} max=${1} step=${0.01} onInput=${(v) => set({ op: v })} />
      <div class="flex flex-col gap-1">
        <span class="font-mono uppercase tracking-wide font-semibold text-[length:var(--ms-label)] text-muted">${T(t, "lBeat")}</span>
        <${Segmented} size="sm" label=${T(t, "lBeat")} attr="data-ldiv" value=${String(l.div)} onChange=${(id) => { haptic.tick(); set({ div: Number(id) }); }}
          items=${DIVS.map((x) => ({ id: String(x), label: T(t, "lDiv", { n: x === 0.5 ? "½" : x }) }))} />
      </div>
      ${l.kind === "img"
        ? html`<${Slider} id=${`pu-${l.id}`} attr="data-lpulse" label=${T(t, "lPulse")} value=${l.pulse} min=${0} max=${1} step=${0.01} onInput=${(v) => set({ pulse: v })} />`
        : html`<${Slider} id=${`re-${l.id}`} attr="data-lreact" label=${T(t, "lReact")} value=${l.react} min=${0} max=${1} step=${0.01} onInput=${(v) => set({ react: v })} />`}
      <div class="flex gap-2 flex-wrap">
        <button type="button" data-lfull=${l.id} onClick=${() => { haptic.tick(); set({ full: !l.full }); }} class="btn btn-sm rounded-2xl">
          <iconify-icon icon=${l.full ? "lucide:minimize-2" : "lucide:maximize-2"} class="text-base"></iconify-icon>${T(t, l.full ? "lToWindow" : "lToFull")}</button>
        ${l.id !== "auto" ? html`<button type="button" data-lremove=${l.id} onClick=${() => dropLayer(l)} class="btn btn-sm btn-ghost rounded-2xl text-error">
          <iconify-icon icon="lucide:trash-2" class="text-base"></iconify-icon>${T(t, "lRemove")}</button>` : null}
      </div>
    </div>` : null}
  </li>`;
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
  const pct = ([x0, y0, x1, y1]) => `left:${x0 * 100}%;top:${y0 * 100}%;width:${(x1 - x0) * 100}%;height:${(y1 - y0) * 100}%`;
  const down = (e) => {
    const handle = e.target.closest?.("[data-handle]")?.dataset.handle || "";
    const ux = e.clientX / vw, uy = e.clientY / vh;
    const hits = [...shown].reverse().filter((l) => { const [x0, y0, x1, y1] = stageRect(l, fr); return ux >= x0 && ux <= x1 && uy >= y0 && uy <= y1; });
    const id = handle ? $sel.get() : hits.some((l) => l.id === $sel.get()) ? $sel.get() : hits[0]?.id || "";
    drag.current = { x: e.clientX, y: e.clientY, handle, id, hits, moved: false, start: $dash.get().layers.find((l) => l.id === id) };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { }
  };
  const move = (e) => {
    const g = drag.current;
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
    if (!g || g.moved) return;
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
  return html`<div data-layout class="takt-layout fixed inset-0 z-[70] touch-none select-none" onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${() => { drag.current = null; }}>
    <div data-frame class="takt-frame" style=${pct([fr.x, fr.y, fr.x + fr.w, fr.y + fr.h])} aria-hidden="true"></div>
    ${shown.map((l) => {
      const on = l.id === sel;
      return html`<div key=${l.id} data-lrect=${l.id} data-sel=${on ? "yes" : "no"} class=${`takt-lrect ${on ? "is-sel" : ""}`} style=${pct(stageRect(l, fr))}>
        ${on ? html`<span class="takt-ltag">${layerName(t, l, d)}</span>` : null}
        ${on && !l.full ? ["tl", "tr", "bl", "br"].map((c) => html`<i key=${c} data-handle=${c} class=${`takt-handle takt-${c}`}></i>`) : null}
      </div>`;
    })}
    <div data-layout-bar class="takt-bar" onPointerDown=${stop} onPointerUp=${stop}>
      <button type="button" data-bar-up disabled=${!cur} aria-label=${T(t, "barUp")} title=${T(t, "barUp")} onClick=${() => cur && dash((x) => raise(x, cur.id, 1))} class=${IB}><iconify-icon icon="lucide:arrow-up" class="text-xl"></iconify-icon></button>
      <button type="button" data-bar-down disabled=${!cur} aria-label=${T(t, "barDown")} title=${T(t, "barDown")} onClick=${() => cur && dash((x) => raise(x, cur.id, -1))} class=${IB}><iconify-icon icon="lucide:arrow-down" class="text-xl"></iconify-icon></button>
      <button type="button" data-bar-full disabled=${!cur} aria-label=${T(t, cur?.full ? "lToWindow" : "lToFull")} title=${T(t, cur?.full ? "lToWindow" : "lToFull")} onClick=${() => cur && dash((x) => setLayer(x, cur.id, { full: !cur.full }))} class=${IB}>
        <iconify-icon icon=${cur?.full ? "lucide:minimize-2" : "lucide:maximize-2"} class="text-xl"></iconify-icon></button>
      <button type="button" data-bar-add disabled=${d.layers.filter((l) => l.kind === "img").length >= MAX_IMG} aria-label=${T(t, "picAdd")} title=${T(t, "picAdd")} onClick=${add.open} class=${IB}><iconify-icon icon="lucide:image-plus" class="text-xl"></iconify-icon></button>
      <button type="button" data-layout-done onClick=${() => { haptic.tick(); $edit.set(false); }} class="btn btn-sm btn-primary rounded-2xl">${T(t, "done")}</button>
      ${add.input}
    </div>
  </div>`;
}

export function taktDash({ t, toast }) {
  const d = useStore($dash);
  const editing = useStore($edit);
  const [sec, setSec] = useState("layers");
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
  if (editing) return html`<${Fragment}><${Field} /><${Editor} t=${t} d=${d} toast=${toast} /><//>`;
  return html`<${Fragment}>
    <${Field} />
    <div data-dash data-mode=${d.mode} class="relative z-10 h-full min-h-0 flex flex-col justify-end gap-[var(--ms-gap)]">
      <${Panel} className="shrink-0 max-h-[58%] overflow-y-auto">
        <div class="flex items-center gap-2">
          <div class="flex-1 min-w-0"><${Segmented} size="sm" label=${T(t, "tabDash")} attr="data-dsec" value=${sec} onChange=${(id) => { haptic.tick(); setSec(id); }}
            items=${[{ id: "layers", label: T(t, "secLayers"), icon: "lucide:layers" }, { id: "colors", label: T(t, "secColors"), icon: "lucide:palette" }, { id: "clip", label: T(t, "secClip"), icon: "lucide:clapperboard" }]} /></div>
          <button type="button" data-layout-open onClick=${() => { haptic.tick(); $edit.set(true); }} class="btn btn-sm rounded-2xl shrink-0">
            <iconify-icon icon="lucide:move" class="text-base"></iconify-icon>${T(t, "layout")}</button>
        </div>
        ${sec === "clip" ? html`<${ClipQuality} t=${t} />` : sec === "colors" ? html`<${Colors} t=${t} />` : html`<div data-dash-layers class="flex flex-col gap-[var(--ms-gap)]">
          <${Segmented} size="sm" label=${T(t, "secVisuals")} attr="data-vmode" value=${d.mode} onChange=${setMode}
            items=${[{ id: "mix", label: T(t, "vMix"), icon: "lucide:shuffle" }, { id: "pick", label: T(t, "vPick"), icon: "lucide:list-checks" }]} />
          ${d.mode === "mix"
            ? html`<${Segmented} size="sm" label=${T(t, "vEvery")} attr="data-every" value=${String(d.every)} onChange=${(id) => dash((x) => clampDash({ ...x, every: Number(id) }))}
                items=${EVERY.map((e) => ({ id: String(e), label: T(t, "vBeats", { n: e }) }))} />`
            : html`<p class="text-xs text-muted">${T(t, "vPickHint", { n: MAX_VIS })}</p>`}
          <${Tiles} t=${t} d=${d} />
          <${Layers} t=${t} d=${d} />
          <button type="button" data-add-pic disabled=${imgs >= MAX_IMG} onClick=${add.open} class="btn btn-sm rounded-2xl self-start">
            <iconify-icon icon="lucide:image-plus" class="text-base"></iconify-icon>${T(t, imgs >= MAX_IMG ? "picFull" : "picAdd")}</button>
          ${add.input}
        </div>`}
      </${Panel}>
    </div>
  <//>`;
}
