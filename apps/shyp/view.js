import { html } from "htm/preact";
import { Fragment } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { atom } from "nanostores";
import { persistentAtom } from "@nanostores/persistent";
import { useStore } from "@nanostores/preact";
import { T } from "/_rt/i18n.js";
import { gate } from "/_rt/gate.js";
import { GlStage } from "/_rt/glstage.js";
import { Island, Stage } from "/_rt/ui.js";
import { haptic, wakeLock } from "/_rt/sensors.js";
import { BAR, CLIP_MAX, LOOPS, SOUNDS, clipMime, clipName, combLayout, cropNineSixteen, hasFile, hitLevel, logBands, signature } from "/_rt/shyp.js";
import { canPlay, createEngine, latency, loadSounds, makeBank } from "./synth.js";

const Icon = (icon, cls) => html`<iconify-icon icon=${icon} class=${cls || ""} aria-hidden="true"></iconify-icon>`;
const newSeed = () => (Math.random() * 4294967296) >>> 0;
const N = SOUNDS.length;

const $seed = gate ? atom(7) : persistentAtom("shyp:seed", newSeed(), { encode: String, decode: (v) => (Number(v) >>> 0) || 7 });
const $ready = atom(0);
const $on = atom([]);
const $busy = atom(false);
const $rec = atom({ state: "", left: CLIP_MAX });
const $key = atom("");

const W = 256, ROWS = 3 + N;
const pix = new Uint8Array(W * ROWS);
const bins = new Uint8Array(1024), wave = new Uint8Array(2048), bands = new Uint8Array(W);
const level = new Float32Array(N), lane = new Map();
let gen = 0, bank = null, samples = null, engine = null, lastFrame = -1, pulse = 0;
const vary = [0, 0, 0, 0], inkv = [0.5, 0.62, 0.05, 0], pts = [];

SOUNDS.forEach((s, i) => { pix[2 * W + i * 4 + 3] = Math.round(s.group * 85); if (!hasFile(s)) pix[2 * W + i * 4 + 2] = 255; });
for (let i = 0; i < W; i++) pix[W + i] = 128;

const setSig = (i, sig) => { pix.set(sig, (3 + i) * W); pix[2 * W + i * 4 + 2] = 255; gen++; };
const sigOf = (id) => bank?.parts[id]?.sig || bank?.shots[id]?.sig;

function frame() {
  const now = performance.now();
  if (now - lastFrame < 4) return;
  const dt = lastFrame < 0 ? 0.016 : Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  const act = engine ? engine.active() : [];
  const live = engine && engine.t0 != null && act.length > 0;
  if (live) {
    engine.analyser.getByteFrequencyData(bins);
    logBands(bins, engine.ctx.sampleRate, bands);
    pix.set(bands, 0);
    engine.analyser.getByteTimeDomainData(wave);
    for (let i = 0; i < W; i++) pix[W + i] = wave[i * 8];
  } else {
    const t = now / 1000;
    for (let i = 0; i < W; i++) {
      const v = pix[i] * 0.9 + 0.1 * (26 + 22 * Math.sin(t * 1.3 + i * 0.21) * Math.sin(t * 0.7 + i * 0.05));
      pix[i] = Math.max(0, Math.min(255, v));
      pix[W + i] = 128 + Math.round(3 * Math.sin(t * 5 + i * 0.3));
    }
  }
  const tg = live ? engine.ctx.currentTime - latency(engine.ctx) - engine.t0 : 0;
  pulse = 0;
  SOUNDS.forEach((s, i) => {
    const on = engine?.isOn(s.id) ? 1 : 0;
    level[i] += (on - level[i]) * Math.min(1, dt * (on ? 14 : 7));
    let hit = 0;
    if (on && bank) {
      if (LOOPS.has(s.kind)) hit = hitLevel(bank.plan.parts[s.id], s.bars, tg);
      else { const ph = engine.shotPhase(s.id); hit = ph == null ? 0 : Math.max(0, 1 - ph * 1.4); }
    }
    pix[2 * W + i * 4] = Math.round(level[i] * 255);
    pix[2 * W + i * 4 + 1] = Math.round(hit * 255);
    if (on && s.group === 0 && s.kind === "beat") pulse = Math.max(pulse, hit);
  });
  let lo = 0, mi = 0, hi = 0;
  for (let i = 0; i < 64; i++) lo += pix[i];
  for (let i = 64; i < 170; i++) mi += pix[i];
  for (let i = 170; i < 256; i++) hi += pix[i];
  vary[0] = lo / 64 / 255; vary[1] = mi / 106 / 255; vary[2] = hi / 86 / 255; vary[3] = pulse;
  for (const id of act) if (id !== "drive" && !lane.has(id)) lane.set(id, { a: 0 });
  for (const [id, l] of lane) {
    const on = act.includes(id);
    l.a += ((on ? 1 : 0) - l.a) * Math.min(1, dt * (on ? 10 : 5));
    if (!on && l.a < 0.02) lane.delete(id);
  }
  pts.length = 0;
  let slot = 0;
  for (const [id, l] of lane) {
    if (slot >= 8) break;
    const i = SOUNDS.findIndex((s) => s.id === id), s = SOUNDS[i];
    let ph = 0;
    if (LOOPS.has(s.kind)) { const loop = s.bars * BAR; ph = live ? (((tg % loop) + loop) % loop) / loop : 0; }
    else ph = engine?.shotPhase(id) ?? 1;
    pts.push(i, slot, ph, l.a);
    slot++;
  }
  gen++;
}

const inkFn = () => { frame(); return inkv; };
const varyFn = () => { frame(); return vary; };
const pointsFn = () => { frame(); return pts; };
const bufFn = () => { frame(); return { data: pix, w: W, h: ROWS, ch: 1, gen }; };

async function warm(b) {
  for (const [i, s] of SOUNDS.entries()) {
    if (!LOOPS.has(s.kind)) continue;
    await b.ensure(s.id);
    if (bank === b) setSig(i, sigOf(s.id));
  }
}

async function build(seed) {
  if (!canPlay) return;
  $busy.set(true);
  try {
    if (!samples) {
      samples = await loadSounds((id, buf) => {
        setSig(SOUNDS.findIndex((s) => s.id === id), signature(buf.getChannelData(0), 256));
        $ready.set($ready.get() + 1);
      });
    }
    const next = makeBank(seed, samples);
    const playing = engine ? engine.active().filter((id) => LOOPS.has(SOUNDS.find((s) => s.id === id).kind)) : [];
    await Promise.all(playing.map((id) => next.ensure(id)));
    bank = next;
    SOUNDS.forEach((s, i) => { const sig = sigOf(s.id); if (sig) setSig(i, sig); });
    $key.set(next.plan.key);
    engine?.setBank(next);
    $busy.set(false);
    await warm(next);
  } finally { $busy.set(false); }
}

let lock = null;
function ensureEngine() {
  if (engine || !canPlay) return engine;
  engine = createEngine();
  if (bank) engine.setBank(bank);
  lock = wakeLock.acquire();
  return engine;
}

const sync = () => $on.set(engine ? engine.active() : []);

async function toggle(id) {
  if (!bank) return;
  const e = ensureEngine();
  if (!e) return;
  e.resume();
  haptic.tick();
  const s = SOUNDS.find((x) => x.id === id);
  if (s.kind === "drive") e.setDrive(!e.isOn(id));
  else if (!LOOPS.has(s.kind)) e.fire(id, sync);
  else if (e.isOn(id)) e.off(id);
  else {
    const b = bank;
    await b.ensure(id);
    if (b === bank) e.on(id);
  }
  sync();
}

let rec = null;
function startRec(ui) {
  const e = ensureEngine();
  const stage = document.querySelector("canvas[data-stage]");
  const MR = globalThis.MediaRecorder, MS = globalThis.MediaStream;
  if (!e || !stage || !MR || !MS || !stage.captureStream) { $rec.set({ state: "fail", left: CLIP_MAX }); return; }
  e.resume();
  const mime = clipMime((m) => MR.isTypeSupported(m));
  const comp = document.createElement("canvas");
  comp.width = 720; comp.height = 1280;
  const g = comp.getContext("2d", { alpha: false });
  const video = comp.captureStream(30);
  const tracks = [...video.getVideoTracks(), ...(e.stream ? e.stream.getAudioTracks() : [])];
  const r = new MR(new MS(tracks), { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 192_000 });
  const chunks = [];
  r.ondataavailable = (ev) => { if (ev.data?.size) chunks.push(ev.data); };
  const t0 = performance.now();
  let raf = 0;
  const draw = () => {
    const c = cropNineSixteen(stage.width, stage.height);
    g.drawImage(stage, c.sx, c.sy, c.sw, c.sh, 0, 0, 720, 1280);
    const left = Math.max(0, CLIP_MAX - (performance.now() - t0) / 1000);
    if (Math.ceil(left) !== $rec.get().left) $rec.set({ state: "rec", left: Math.ceil(left) });
    if (left <= 0) { stopRec(); return; }
    raf = requestAnimationFrame(draw);
  };
  r.onstop = () => {
    cancelAnimationFrame(raf);
    video.getTracks().forEach((k) => k.stop());
    const type = r.mimeType || mime || "video/webm";
    const blob = new Blob(chunks, { type });
    rec = null;
    if (!blob.size) { $rec.set({ state: "fail", left: CLIP_MAX }); return; }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = clipName(new Date(), type);
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    $rec.set({ state: "saved", left: CLIP_MAX });
    ui.toast?.(T(ui.t, "saved"));
    haptic.ok();
  };
  rec = { r, stop: () => { if (r.state !== "inactive") r.stop(); } };
  draw();
  r.start(1000);
  $rec.set({ state: "rec", left: CLIP_MAX });
  haptic.bump();
}
function stopRec() { rec?.stop(); }

function relayout(box) {
  if (!box) return null;
  const b = box.getBoundingClientRect();
  const vw = globalThis.innerWidth || b.width || 1, vh = globalThis.innerHeight || b.height || 1;
  const top = Math.min(0.5, Math.max(0.02, (0.37 * vh - b.top) / Math.max(1, b.height)));
  const L = combLayout(b.width, b.height, N, { top, bottom: 0.98 });
  inkv[0] = (b.left + L.cx) / vw;
  inkv[1] = (b.top + L.cy) / vh;
  inkv[2] = L.s / vh;
  L.cells.forEach((c, i) => { pix[2 * W + 128 + i * 2] = c.q + 8; pix[2 * W + 129 + i * 2] = c.r + 8; });
  gen++;
  return L;
}

export function shyp({ t, toast }) {
  const ready = useStore($ready);
  const on = useStore($on);
  const busy = useStore($busy);
  const recS = useStore($rec);
  const key = useStore($key);
  const seed = useStore($seed);
  const box = useRef();
  const [L, setL] = useState(null);

  useEffect(() => {
    const go = () => setL(relayout(box.current));
    go();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(go) : null;
    ro?.observe(box.current);
    globalThis.addEventListener?.("resize", go);
    return () => { ro?.disconnect(); globalThis.removeEventListener?.("resize", go); };
  }, []);

  useEffect(() => { if (!bank) build($seed.get()); }, []);
  useEffect(() => () => stopRec(), []);

  const reroll = () => {
    if (busy) return;
    const s = newSeed();
    $seed.set(s);
    haptic.tick();
    build(s);
  };
  const recording = recS.state === "rec";
  const clock = `0:${String(recS.left).padStart(2, "0")}`;
  const fs = L ? Math.max(8, Math.min(12, L.s * 0.24)) : 10;

  return html`<${Fragment}>
    <${GlStage} shader=${new URL("shyp.frag", import.meta.url)} seed=${(seed % 997) / 997} zClass="z-0" preserve=${true}
      ink=${inkFn} vary=${varyFn} points=${pointsFn} buf=${bufFn} />
    <div data-shyp data-ready=${bank ? "yes" : String(ready)} data-on=${on.join(",")} data-rec=${recS.state} data-key=${key}
      class="relative h-full min-h-0 flex flex-col gap-[var(--ms-gap)]">
      <${Stage} className="sh-field">
        <div ref=${box} class="absolute inset-0">
          ${L && SOUNDS.map((s, i) => {
            const c = L.cells[i], w = L.s * Math.sqrt(3) * 0.9, h = L.s * 2 * 0.9, isOn = on.includes(s.id);
            return html`<button type="button" class="sh-cell" data-cell=${s.id} data-kind=${s.kind} aria-pressed=${isOn ? "true" : "false"}
              disabled=${!bank} onClick=${() => toggle(s.id)}
              style=${`left:${c.x - w / 2}px;top:${c.y - h / 2}px;width:${w}px;height:${h}px;font-size:${fs}px`}>
              <span>${T(t, "p_" + s.id)}</span></button>`;
          })}
        </div>
      </${Stage}>
      <${Island} className="relative z-10 shrink-0">
        <div class="flex items-center justify-between gap-[var(--ms-gap)]">
          <button type="button" class="btn btn-ghost rounded-full gap-2" data-new disabled=${busy || !canPlay} onClick=${reroll} aria-label=${T(t, "aNew")}>
            ${Icon("lucide:dices", "text-xl")}<span class="sh-key">${key ? `${key}m` : "—"}</span></button>
          <button type="button" class=${`sh-rec ${recording ? "is-on" : ""}`} data-recbtn aria-pressed=${recording ? "true" : "false"}
            aria-label=${recording ? T(t, "aStop") : T(t, "aRec")} disabled=${!canPlay}
            onClick=${() => (recording ? stopRec() : startRec({ toast, t }))}>
            <span class="sh-dot"></span><span class="sh-clock">${recording ? clock : T(t, "rec")}</span></button>
          <button type="button" class="btn btn-ghost rounded-full gap-2" data-stopall disabled=${!on.length}
            onClick=${() => { engine?.allOff(); sync(); haptic.tick(); }} aria-label=${T(t, "aSilence")}>
            ${Icon("lucide:square", "text-xl")}</button>
        </div>
      </${Island}>
      ${recS.state === "fail" ? html`<p class="sr-only" role="status" data-recfail>${T(t, "recFail")}</p>` : null}
    </div>
  </${Fragment}>`;
}
