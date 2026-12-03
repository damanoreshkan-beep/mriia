import { BAR, DRIVE_HARD, DRIVE_SOFT, LOOPS, SOUNDS, STEP, compose, driveCurve, foldTail, hasFile, loopOffset, nextBar, nextBeat, nextStep, pump, rate, riseStart, signature } from "/_rt/shyp.js";

const OAC = typeof OfflineAudioContext !== "undefined" ? OfflineAudioContext : null;
const LAC = typeof AudioContext !== "undefined" ? AudioContext : (typeof globalThis !== "undefined" && globalThis.webkitAudioContext) || null;
export const canPlay = !!(OAC && LAC && typeof fetch !== "undefined");

const RATE = 44100;
const PUMPED = new Set(["tone", "pad", "vox"]);
const chain = (...n) => { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[n.length - 1]; };

export async function loadSounds(onOne) {
  const dec = new OAC(1, 1, RATE);
  const out = {};
  await Promise.all(SOUNDS.filter(hasFile).map(async (s) => {
    const res = await fetch(new URL(`assets/${s.id}.mp3`, import.meta.url));
    const buf = await dec.decodeAudioData(await res.arrayBuffer());
    const ch = buf.getChannelData(0);
    let pk = 1e-9;
    for (let i = 0; i < ch.length; i++) pk = Math.max(pk, Math.abs(ch[i]));
    for (let i = 0; i < ch.length; i++) ch[i] /= pk;
    out[s.id] = buf;
    onOne?.(s.id, buf);
  }));
  return out;
}

async function renderLoop(s, events, sample) {
  const loop = s.bars * BAR, tail = Math.min(2, sample.duration);
  const oc = new OAC(1, Math.ceil(RATE * (loop + tail)), RATE);
  const bus = oc.createGain();
  for (const e of events) {
    const k = rate(e.midi, s.base);
    const t = e.step * STEP, dur = Math.min(e.len * STEP, sample.duration / k);
    const src = oc.createBufferSource();
    src.buffer = sample;
    src.playbackRate.value = k;
    const g = oc.createGain();
    g.gain.setValueAtTime(e.vel, t);
    g.gain.setValueAtTime(e.vel, Math.max(t, t + dur - 0.012));
    g.gain.linearRampToValueAtTime(0, t + dur);
    src.start(t);
    src.stop(t + dur + 0.01);
    chain(src, g, bus);
  }
  let out = bus;
  if (PUMPED.has(s.kind)) {
    const pg = oc.createGain(), n = Math.ceil((loop + tail) * 200), c = new Float32Array(n);
    for (let i = 0; i < n; i++) c[i] = pump(i / 200, s.kind === "pad" ? 0.75 : 0.55);
    pg.gain.setValueCurveAtTime(c, 0, (n - 1) / 200);
    out = chain(bus, pg);
  }
  out.connect(oc.destination);
  const buf = await oc.startRendering();
  const ch = foldTail(buf.getChannelData(0), Math.round(loop * RATE));
  let pk = 1e-9;
  for (let i = 0; i < ch.length; i++) pk = Math.max(pk, Math.abs(ch[i]));
  for (let i = 0; i < ch.length; i++) ch[i] /= pk;
  return { ch, loop, sig: signature(ch, 256) };
}

export function makeBank(seed, samples) {
  const plan = compose(seed);
  const parts = {}, shots = {}, pending = {};
  for (const s of SOUNDS) if (!LOOPS.has(s.kind) && hasFile(s)) shots[s.id] = { buf: samples[s.id], sig: signature(samples[s.id].getChannelData(0), 256) };
  const ensure = (id) => {
    if (parts[id]) return Promise.resolve(parts[id]);
    const s = SOUNDS.find((x) => x.id === id);
    pending[id] ||= renderLoop(s, plan.parts[id], samples[id]).then((p) => (parts[id] = p));
    return pending[id];
  };
  return { plan, parts, shots, ensure };
}

export async function renderAll(seed, samples) {
  const bank = makeBank(seed, samples);
  for (const s of SOUNDS) if (LOOPS.has(s.kind)) await bank.ensure(s.id);
  return bank;
}

export function createEngine() {
  const ctx = new LAC({ latencyHint: "interactive" });
  const bus = ctx.createGain(); bus.gain.value = 0.85;
  const sat = ctx.createWaveShaper(); sat.curve = driveCurve(DRIVE_SOFT); sat.oversample = "4x";
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 4; comp.ratio.value = 12; comp.attack.value = 0.002; comp.release.value = 0.09;
  const out = ctx.createGain(); out.gain.value = 1.25;
  const lim = ctx.createDynamicsCompressor();
  lim.threshold.value = -1.2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.05;
  const analyser = ctx.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0.6;
  const rec = ctx.createMediaStreamDestination ? ctx.createMediaStreamDestination() : null;
  chain(bus, sat, comp, out, lim, ctx.destination);
  lim.connect(analyser);
  if (rec) lim.connect(rec);

  let t0 = null, bank = null, hard = false;
  const live = new Map(), firing = new Map(), bufs = new Map();

  const loopBuffer = (id) => {
    const p = bank?.parts[id];
    if (!p) return null;
    if (bufs.get(id)?.src === p) return bufs.get(id).buf;
    const b = ctx.createBuffer(1, p.ch.length, RATE);
    b.copyToChannel(p.ch, 0);
    bufs.set(id, { src: p, buf: b });
    return b;
  };

  const startLoop = (id, when) => {
    const s = SOUNDS.find((x) => x.id === id), b = loopBuffer(id);
    if (!b) return null;
    const src = ctx.createBufferSource();
    src.buffer = b; src.loop = true; src.loopStart = 0; src.loopEnd = bank.parts[id].loop;
    const g = ctx.createGain(); g.gain.value = s.gain;
    chain(src, g, bus);
    src.start(when, loopOffset(when, t0, bank.parts[id].loop));
    return { src, g, at: when };
  };

  const stopAt = (v, when) => {
    v.g.gain.setTargetAtTime(0, when, 0.006);
    try { v.src.stop(when + 0.08); } catch { v.src.disconnect(); }
  };

  const grid = () => { if (t0 == null) t0 = ctx.currentTime + 0.06; return t0; };

  return {
    ctx, analyser, stream: rec?.stream || null,
    get t0() { return t0; },
    setBank(b) {
      const old = bank;
      bank = b;
      if (!old || t0 == null) return;
      const when = nextBar(ctx.currentTime, t0);
      for (const [id, v] of live) { stopAt(v, when); const n = startLoop(id, when); if (n) live.set(id, n); }
    },
    isOn: (id) => live.has(id) || firing.has(id) || (id === "drive" && hard),
    setDrive(on) { hard = !!on; sat.curve = driveCurve(hard ? DRIVE_HARD : DRIVE_SOFT); },
    on(id) {
      if (live.has(id) || !bank?.parts[id]) return false;
      const when = Math.max(ctx.currentTime + 0.02, nextBeat(ctx.currentTime, grid()));
      const v = startLoop(id, when);
      if (v) live.set(id, v);
      return !!v;
    },
    off(id) {
      const v = live.get(id);
      if (!v) return false;
      stopAt(v, Math.max(ctx.currentTime + 0.005, nextStep(ctx.currentTime, t0)));
      live.delete(id);
      return true;
    },
    fire(id, onEnd) {
      const shot = bank?.shots[id], s = SOUNDS.find((x) => x.id === id);
      if (!shot) return false;
      const now = ctx.currentTime, g0 = grid();
      const when = s.kind === "rise" ? riseStart(now, g0, shot.buf.duration) : Math.max(now + 0.02, nextBeat(now, g0));
      const prev = firing.get(id);
      if (prev) stopAt(prev, when);
      const src = ctx.createBufferSource();
      src.buffer = shot.buf;
      const g = ctx.createGain(); g.gain.value = s.gain;
      chain(src, g, bus);
      src.start(when);
      const v = { src, g, at: when, dur: shot.buf.duration };
      firing.set(id, v);
      src.onended = () => { if (firing.get(id) === v) { firing.delete(id); onEnd?.(id); } };
      return true;
    },
    shotPhase(id) {
      const v = firing.get(id);
      if (!v) return null;
      return Math.min(1, Math.max(0, (ctx.currentTime - v.at) / v.dur));
    },
    allOff() {
      for (const id of [...live.keys()]) this.off(id);
      for (const [id, v] of firing) { stopAt(v, ctx.currentTime + 0.005); firing.delete(id); }
    },
    active: () => [...live.keys(), ...firing.keys(), ...(hard ? ["drive"] : [])],
    async resume() {
      if (ctx.state === "suspended") await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
    },
  };
}

export const latency = (ctx) => (ctx.baseLatency || 0) + (ctx.outputLatency || 0);
