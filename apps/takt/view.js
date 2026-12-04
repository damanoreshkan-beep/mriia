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
import { createScore, stepScore, STATIONS, stationById, GRADE, GRADE_RANGE, clampGrade, packGrade, VISUALS, EVERY, RULES, clampRules, setRules, visualIndex } from "/_rt/takt.js";
import { logBands } from "/_rt/shyp.js";
import { CLIP_MAX, clipName, recordClip, saveClip, shareClip } from "/_rt/clip.js";

const AC = typeof AudioContext !== "undefined" ? AudioContext : (typeof globalThis !== "undefined" && globalThis.webkitAudioContext) || null;
const IDLE_BPM = 126, IDLE_AFTER = 4000;
const frac = (x) => x - Math.floor(x);
const decodeGrade = (s) => { try { return clampGrade(JSON.parse(s)); } catch { return { ...GRADE }; } };
const decodeRules = (s) => { try { return clampRules(JSON.parse(s)); } catch { return clampRules(RULES); } };
const W = 256;

const $playing = atom(false);
const $state = atom("idle");
const $bpm = atom(0);
const $hidden = atom(false);
const $station = persistentAtom("takt:station", STATIONS[0].id);
const $grade = persistentAtom("takt:grade", { ...GRADE }, { encode: JSON.stringify, decode: decodeGrade });
const $rec = atom({ state: "", left: CLIP_MAX });
const $vis = persistentAtom("takt:visuals", clampRules(RULES), { encode: JSON.stringify, decode: decodeRules });
const $focus = atom(-1);

let el = null, ctx = null, src = null, analyser = null, freq = null, beatAn = null, fdb = null, mag = null, magPrev = null, tap = null;
let np = null, wl = null, attempt = 0, retryTimer = null, connectTimer = null, liveTimer = null, mark = null, idleTimer = null;
let rec = null, clip = null, wave = null;
const pix = new Uint8Array(W * 2).fill(128, W), bands = new Uint8Array(W);
let gen = 0;

const env = {
  last: 0, tick: 0, pulseState: { pulse: 0, baseline: 0 }, beatState: null, lead: 0.08,
  bpm: IDLE_BPM, beatPhase: 0, barPhase: 0, beatIndex: 0, confidence: 0,
  score: createScore(gate ? 0.42 : Math.random(), $vis.get()), ink: [0, 0, 0, 0], points: packGrade(new Float32Array(32), $grade.get()),
};
$vis.subscribe((r) => setRules(env.score, r));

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

async function deliver(blob, ui, gesture) {
  const name = clipName("takt", new Date(), blob.type);
  saveClip(blob, name);
  clip = { blob, name };
  $rec.set({ state: "ready", left: CLIP_MAX });
  haptic.ok();
  if (!gesture) { ui.toast?.(T(ui.t, "clipSaved")); return; }
  const r = await shareClip(blob, name);
  if (r === "none") ui.toast?.(T(ui.t, "clipSaved"));
}

function startRec(ui) {
  const stage = document.querySelector("canvas[data-stage]");
  ctx?.resume?.();
  const r = recordClip({ stage, audio: tap?.stream || null, onTick: (left) => $rec.set({ state: "rec", left }) });
  if (!r) { $rec.set({ state: "fail", left: CLIP_MAX }); ui.toast?.(T(ui.t, "recFail")); return; }
  let tapped = false;
  rec = { ...r, stopByTap: () => { tapped = true; r.stop(); } };
  clip = null;
  r.done.then((blob) => {
    rec = null;
    if (!blob) { $rec.set({ state: "fail", left: CLIP_MAX }); ui.toast?.(T(ui.t, "recFail")); return; }
    deliver(blob, ui, tapped);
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
  gen++;
  const f = $focus.get();
  if (f >= 0) { env.ink = [f, f, out.ink[2], out.ink[3]]; return [pulse, beatA, barA, 0]; }
  return [pulse, beatA, barA, out.mix];
}
const ink = () => env.ink;
const points = () => env.points;
const bufFn = () => ({ data: pix, w: W, h: 2, ch: 1, gen });
if (typeof globalThis !== "undefined") globalThis.__takt = env;

const Field = () => html`<${GlStage} shader=${new URL("takt.frag", import.meta.url)} seed=${0.37} vary=${vary} ink=${ink} points=${points} buf=${bufFn} zClass="z-0" />`;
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
    <div role="radiogroup" aria-label=${T(t, "tabStations")} class="flex flex-col gap-[var(--ms-gap)]">
      ${STATIONS.map((s) => {
        const on = s.id === cur;
        return html`<button key=${s.id} role="radio" aria-checked=${String(on)} data-station=${s.id} onClick=${() => pick(s.id)}
          class=${`ms-press rounded-[var(--ms-r)] p-[var(--ms-pad)] flex items-center gap-3 text-left min-w-0 ${on ? "bg-primary text-primary-content" : "sf-raised sf-e2"}`}>
          <iconify-icon icon=${on && playing ? "lucide:audio-waveform" : "lucide:radio"} class=${`text-2xl shrink-0 ${on ? "" : "text-muted"}`}></iconify-icon>
          <span class="flex flex-col min-w-0">
            <span class="font-semibold truncate">${s.name}</span>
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

export function taktColors({ t }) {
  const g = useStore($grade);
  const set = (k) => (v) => $grade.set(clampGrade({ ...$grade.get(), [k]: v }));
  const neutral = SLIDERS.every(([k]) => g[k] === GRADE[k]);
  return html`<${Fragment}>
    <${Field} />
    <div data-colors class="relative z-10 h-full min-h-0 flex flex-col justify-end gap-[var(--ms-gap)]">
      <${Panel} title=${T(t, "secColors")} className="shrink-0 max-h-[60%] overflow-y-auto">
        <div class="ms-cols flex flex-col gap-[var(--ms-gap)]" style="--ms-cols:2">
          ${SLIDERS.map(([k, label]) => { const [min, max, step] = GRADE_RANGE[k]; return html`<${Slider} key=${k} id=${k} attr="data-grade" label=${T(t, label)} value=${g[k]} min=${min} max=${max} step=${step} onInput=${set(k)} />`; })}
        </div>
        <button data-grade-reset disabled=${neutral} onClick=${() => { haptic.tick(); $grade.set({ ...GRADE }); }} class="btn btn-ghost btn-sm self-start rounded-2xl">${T(t, "cReset")}</button>
      </${Panel}>
    </div>
  <//>`;
}

const VISUAL_ICON = {
  flow: "lucide:waves", cells: "lucide:shapes", grid: "lucide:grid-3x3", kaleido: "lucide:flower-2", tunnel: "lucide:disc-3",
  burst: "lucide:sun", scope: "lucide:activity", bars: "lucide:chart-no-axes-column", lasers: "lucide:zap", comb: "lucide:hexagon",
};

export function taktVisuals({ t }) {
  const r = useStore($vis);
  const focus = useStore($focus);
  useEffect(() => {
    const cur = $vis.get();
    $focus.set(cur.mode === "one" ? visualIndex(cur.one) : env.score.a.family);
    return () => $focus.set(-1);
  }, []);
  const set = (patch) => { haptic.tick(); $vis.set(clampRules({ ...$vis.get(), ...patch })); };
  const mix = r.mode === "mix";
  const preview = (v, i) => { haptic.tick(); $focus.set(i); if (!mix) set({ one: v.id }); };
  const togglePool = (v) => { const on = r.pool.includes(v.id); set({ pool: on ? r.pool.filter((x) => x !== v.id) : [...r.pool, v.id] }); };
  const setMode = (mode) => { set({ mode }); if (mode === "one") $focus.set(visualIndex($vis.get().one)); };
  return html`<${Fragment}>
    <${Field} />
    <div data-visuals data-mode=${r.mode} class="relative z-10 h-full min-h-0 flex flex-col justify-end gap-[var(--ms-gap)]">
      <${Panel} title=${T(t, "secVisuals")} className="shrink-0">
        <div class="flex gap-2">
          <div class="flex-1 min-w-0"><${Segmented} size="sm" label=${T(t, "secVisuals")} attr="data-vmode" value=${r.mode} onChange=${setMode}
            items=${[{ id: "mix", label: T(t, "vMix"), icon: "lucide:shuffle" }, { id: "one", label: T(t, "vOne"), icon: "lucide:pin" }]} /></div>
          ${mix ? html`<div class="flex-1 min-w-0"><${Segmented} size="sm" label=${T(t, "vEvery")} attr="data-every" value=${String(r.every)} onChange=${(id) => set({ every: Number(id) })}
            items=${EVERY.map((e) => ({ id: String(e), label: T(t, "vBeats", { n: e }) }))} /></div>` : null}
        </div>
        <div class="flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden p-1 -m-1" role=${mix ? "group" : "radiogroup"} aria-label=${T(t, "secVisuals")}>
          ${VISUALS.map((v, i) => {
            const name = T(t, v.label), inPool = r.pool.includes(v.id), chosen = !mix && r.one === v.id, seen = focus === i;
            return html`<div key=${v.id} data-visual=${v.id} data-seen=${seen ? "yes" : "no"}
              class=${`relative w-24 shrink-0 rounded-[var(--ms-r)] ${chosen ? "bg-primary text-primary-content" : "sf-raised sf-e2"} ${seen ? "outline outline-2 outline-[var(--app-accent)]" : ""}`}>
              <button type="button" data-preview=${v.id} role=${mix ? null : "radio"} aria-checked=${mix ? null : String(chosen)} aria-pressed=${mix ? String(seen) : null}
                onClick=${() => preview(v, i)} class="ms-press w-full flex flex-col items-center gap-1 px-2 pt-4 pb-2">
                <iconify-icon icon=${VISUAL_ICON[v.id]} class=${`text-2xl ${chosen || seen ? "" : "text-muted"}`}></iconify-icon>
                <span class="text-xs font-semibold max-w-full truncate">${name}</span>
              </button>
              ${mix ? html`<button type="button" data-pool=${v.id} aria-pressed=${String(inPool)} aria-label=${T(t, "vInMix", { name })} title=${T(t, "vInMix", { name })}
                disabled=${inPool && r.pool.length <= 2} onClick=${() => togglePool(v)} class="ms-press absolute top-0 right-0 size-8 grid place-items-center disabled:opacity-60">
                <iconify-icon icon=${inPool ? "lucide:circle-check" : "lucide:circle"} class=${`text-base ${inPool ? "text-primary" : "text-muted"}`}></iconify-icon>
              </button>` : null}
            </div>`;
          })}
        </div>
      </${Panel}>
    </div>
  <//>`;
}
