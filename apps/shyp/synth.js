import { BAR, BEAT, PARTS, STEP, compose, driveCurve, foldCurve, foldTail, hallImpulse, loopOffset, midiHz, nextBar, nextBeat, nextStep, pump, signature } from "/_rt/shyp.js";

const OAC = typeof OfflineAudioContext !== "undefined" ? OfflineAudioContext : null;
const LAC = typeof AudioContext !== "undefined" ? AudioContext : (typeof globalThis !== "undefined" && globalThis.webkitAudioContext) || null;
export const canPlay = !!(OAC && LAC);

const RATE = 44100;
const TAIL = { lead: 2.4, arp: 2.4, pad: 2.6, chant: 2.2, stab: 2.4, riser: 2.4, clap: 0.9, screech: 1.2 };
const WET = { lead: 0.32, arp: 0.36, pad: 0.55, chant: 0.38, stab: 0.45, riser: 0.3, clap: 0.22, screech: 0.16 };
const PUMPED = new Set(["lead", "arp", "pad", "stab", "chant", "riser", "screech"]);
const VOWELS = [[[530, 1, 9], [1840, 0.55, 12], [2480, 0.3, 14]], [[570, 1, 9], [840, 0.6, 10], [2410, 0.22, 14]], [[730, 1, 8], [1090, 0.6, 10], [2440, 0.28, 14]]];

let noiseBuf = null, hall = null;
const noise = (oc) => {
  if (!noiseBuf || noiseBuf.sampleRate !== oc.sampleRate) {
    noiseBuf = oc.createBuffer(1, oc.sampleRate * 2, oc.sampleRate);
    const d = noiseBuf.getChannelData(0);
    let s = 12345;
    for (let i = 0; i < d.length; i++) { s = (s * 1103515245 + 12345) >>> 0; d[i] = s / 2147483648 - 1; }
  }
  const n = oc.createBufferSource();
  n.buffer = noiseBuf; n.loop = true;
  return n;
};
const shaper = (oc, curve) => { const w = oc.createWaveShaper(); w.curve = curve; w.oversample = "2x"; return w; };
const biquad = (oc, type, f, q = 0.7) => { const b = oc.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
const gain = (oc, v = 1) => { const g = oc.createGain(); g.gain.value = v; return g; };
const osc = (oc, type, f, t, end, detune = 0) => { const o = oc.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune; o.start(t); o.stop(end); return o; };
const chain = (...n) => { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[n.length - 1]; };
const adsr = (g, t, a, peak, hold, rel) => {
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.setValueAtTime(peak, t + a + hold);
  g.gain.linearRampToValueAtTime(0, t + a + hold + rel);
  return t + a + hold + rel + 0.01;
};

const CURVES = {};
const curve = (k, make) => CURVES[k] || (CURVES[k] = make());

function kickVoice(oc, dest, t, f0, len = BEAT, rate = 1) {
  const end = t + len;
  const o = osc(oc, "sine", 3200, t, end + 0.02);
  o.frequency.setValueAtTime(3200 * rate, t);
  o.frequency.exponentialRampToValueAtTime(260 * rate, t + 0.008);
  o.frequency.exponentialRampToValueAtTime(f0 * 2.4 * rate, t + 0.034);
  o.frequency.exponentialRampToValueAtTime(f0 * rate, t + 0.095);
  const pre = gain(oc, 1.8);
  const amp = gain(oc, 0);
  amp.gain.setValueAtTime(0, t);
  amp.gain.linearRampToValueAtTime(1, t + 0.0015);
  amp.gain.setValueAtTime(1, t + len * 0.72);
  amp.gain.linearRampToValueAtTime(0, end);
  chain(o, pre, shaper(oc, curve("k1", () => driveCurve(9))), biquad(oc, "lowpass", 7200), shaper(oc, curve("k2", () => driveCurve(2.6))), amp);
  const tail = osc(oc, "triangle", f0 * rate, t + 0.05, end + 0.02);
  const tg = gain(oc, 0);
  tg.gain.setValueAtTime(0, t + 0.05);
  tg.gain.linearRampToValueAtTime(0.5, t + 0.09);
  tg.gain.setValueAtTime(0.5, t + len * 0.7);
  tg.gain.linearRampToValueAtTime(0, end);
  chain(tail, shaper(oc, curve("k3", () => driveCurve(14))), biquad(oc, "bandpass", 420 * rate, 1.4), tg);
  const click = noise(oc); click.start(t); click.stop(t + 0.006);
  const cg = gain(oc, 0.55);
  chain(click, biquad(oc, "highpass", 2500), cg);
  const sum = gain(oc, 0.9);
  amp.connect(sum); tg.connect(sum); cg.connect(sum);
  chain(sum, biquad(oc, "highpass", 26, 0.7), dest);
}

function bassVoice(oc, dest, t, e) {
  const f = midiHz(e.midi), len = e.len * STEP;
  const a = osc(oc, "sawtooth", f, t, t + len + 0.05), b = osc(oc, "sine", f / 2, t, t + len + 0.05);
  const lp = biquad(oc, "lowpass", 1400, 4);
  lp.frequency.setValueAtTime(1600, t);
  lp.frequency.exponentialRampToValueAtTime(240, t + len * 0.9);
  const g = gain(oc, 0); adsr(g, t, 0.004, 0.9 * e.vel, len * 0.55, len * 0.4);
  const mix = gain(oc, 1);
  chain(a, lp, mix); chain(b, gain(oc, 0.8), mix);
  chain(mix, shaper(oc, curve("b", () => driveCurve(3))), g, dest);
}

function screechVoice(oc, dest, t, e) {
  const f = midiHz(e.midi), len = e.len * STEP * 0.92;
  const mix = gain(oc, 0.35);
  for (const d of [-14, 0, 14]) {
    const o = osc(oc, "sawtooth", f, t, t + len + 0.05, d);
    o.detune.setValueAtTime(d - 140, t);
    o.detune.linearRampToValueAtTime(d, t + 0.035);
    o.connect(mix);
  }
  const sq = osc(oc, "square", f / 2, t, t + len + 0.05); chain(sq, gain(oc, 0.5), mix);
  const bp = biquad(oc, "bandpass", f * 7, 7);
  bp.frequency.setValueAtTime(f * (e.x ? 9 : 6), t);
  bp.frequency.exponentialRampToValueAtTime(f * (e.x ? 2.5 : 3.2), t + len);
  const g = gain(oc, 0); adsr(g, t, 0.003, 0.85 * e.vel, len * 0.75, len * 0.2);
  chain(mix, shaper(oc, curve("s" + e.x, () => foldCurve(e.x ? 5 : 3.4))), bp, biquad(oc, "highpass", 180), shaper(oc, curve("s2", () => driveCurve(2.2))), g, dest);
}

function leadVoice(oc, dest, t, e) {
  const f = midiHz(e.midi), len = e.len * STEP;
  const lp = biquad(oc, "lowpass", 5200, 0.9);
  const g = gain(oc, 0); adsr(g, t, 0.012, 0.16 * e.vel, Math.max(0.02, len - 0.04), 0.18);
  for (const d of [-28, -17, -8, 0, 8, 17, 28]) osc(oc, "sawtooth", f, t, t + len + 0.3, d).connect(lp);
  osc(oc, "sawtooth", f * 2, t, t + len + 0.3, 5).connect(gain(oc, 0.3)).connect(lp);
  chain(lp, g, dest);
}

function arpVoice(oc, dest, t, e) {
  const f = midiHz(e.midi);
  const lp = biquad(oc, "lowpass", 4200, 3);
  lp.frequency.setValueAtTime(4800, t);
  lp.frequency.exponentialRampToValueAtTime(700, t + 0.14);
  const g = gain(oc, 0); adsr(g, t, 0.002, 0.3 * e.vel, 0.02, 0.13);
  osc(oc, "sawtooth", f, t, t + 0.2, -6).connect(lp);
  osc(oc, "square", f, t, t + 0.2, 6).connect(gain(oc, 0.5)).connect(lp);
  chain(lp, g, dest);
}

function padVoice(oc, dest, t, e) {
  const f = midiHz(e.midi), len = e.len * STEP;
  const lp = biquad(oc, "lowpass", 1300, 0.8);
  const g = gain(oc, 0); adsr(g, t, 0.28, 0.13 * e.vel, Math.max(0.05, len - 0.5), 0.55);
  for (const d of [-16, -5, 5, 16]) osc(oc, "sawtooth", f, t, t + len + 0.7, d).connect(lp);
  chain(lp, g, dest);
}

function chantVoice(oc, dest, t, e) {
  const f = midiHz(e.midi), len = 0.34;
  const src = osc(oc, "sawtooth", f, t, t + len + 0.25);
  src.frequency.setValueAtTime(f * 0.94, t);
  src.frequency.linearRampToValueAtTime(f, t + 0.05);
  src.frequency.linearRampToValueAtTime(f * 0.97, t + len);
  const n = noise(oc); n.start(t); n.stop(t + len + 0.25);
  const ng = gain(oc, 0.08);
  const sum = gain(oc, 1);
  for (const [ff, a, q] of VOWELS[e.x % 3]) {
    const bp = biquad(oc, "bandpass", ff, q);
    if (e.x === 0) { bp.frequency.setValueAtTime(ff * 1.25, t); bp.frequency.linearRampToValueAtTime(ff, t + 0.09); }
    src.connect(bp); chain(n, ng, bp); chain(bp, gain(oc, a * 3), sum);
  }
  const g = gain(oc, 0); adsr(g, t, 0.018, 0.75, len, 0.16);
  chain(sum, shaper(oc, curve("c", () => driveCurve(5))), biquad(oc, "highpass", 160), g, dest);
}

function clapVoice(oc, dest, t, e) {
  const n = noise(oc); n.start(t); n.stop(t + 0.3);
  const bp = biquad(oc, "bandpass", 1500, 1.1);
  const g = gain(oc, 0);
  g.gain.setValueAtTime(0, t);
  for (const k of [0, 0.011, 0.022]) { g.gain.setValueAtTime(0.9 * e.vel, t + k); g.gain.linearRampToValueAtTime(0.15 * e.vel, t + k + 0.009); }
  g.gain.setValueAtTime(0.7 * e.vel, t + 0.033);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
  chain(n, bp, g, dest);
}

function hatVoice(oc, dest, t, e) {
  const n = noise(oc); n.start(t); n.stop(t + 0.2);
  const g = gain(oc, 0);
  g.gain.setValueAtTime(0.6 * e.vel, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + (e.x ? 0.13 : 0.035));
  chain(n, biquad(oc, "highpass", e.x ? 7600 : 9500), g, dest);
}

function percVoice(oc, dest, t, e) {
  const f = e.x ? 230 : 880;
  const o = osc(oc, "sine", f * 1.6, t, t + 0.16);
  o.frequency.exponentialRampToValueAtTime(f, t + 0.02);
  const g = gain(oc, 0);
  g.gain.setValueAtTime(0.7 * e.vel, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + (e.x ? 0.13 : 0.05));
  const n = noise(oc); n.start(t); n.stop(t + 0.02);
  const ng = gain(oc, 0.25);
  chain(n, biquad(oc, "bandpass", 3000, 2), ng, g);
  chain(o, shaper(oc, curve("p", () => driveCurve(2))), g, dest);
}

function stabVoice(oc, dest, t, e) {
  const f = midiHz(e.midi);
  const lp = biquad(oc, "lowpass", 3400, 2);
  lp.frequency.setValueAtTime(4200, t);
  lp.frequency.exponentialRampToValueAtTime(900, t + 0.22);
  const g = gain(oc, 0); adsr(g, t, 0.003, 0.18 * e.vel, 0.05, 0.2);
  for (const d of [-12, 12]) osc(oc, "sawtooth", f, t, t + 0.35, d).connect(lp);
  osc(oc, "square", f / 2, t, t + 0.35).connect(gain(oc, 0.4)).connect(lp);
  chain(lp, shaper(oc, curve("st", () => driveCurve(2.4))), g, dest);
}

function riserVoice(oc, dest, t, e) {
  const len = e.len * STEP;
  const n = noise(oc); n.start(t); n.stop(t + len);
  const bp = biquad(oc, "bandpass", 300, 2.5);
  bp.frequency.setValueAtTime(260, t);
  bp.frequency.exponentialRampToValueAtTime(9500, t + len);
  const g = gain(oc, 0);
  g.gain.setValueAtTime(0.02, t);
  g.gain.exponentialRampToValueAtTime(0.9, t + len * 0.98);
  g.gain.linearRampToValueAtTime(0, t + len);
  chain(n, bp, g);
  const o = osc(oc, "sawtooth", midiHz(e.midi), t, t + len);
  o.frequency.exponentialRampToValueAtTime(midiHz(e.midi + 24), t + len);
  chain(o, biquad(oc, "highpass", 400), gain(oc, 0.25), g);
  g.connect(dest);
}

const VOICES = { bass: bassVoice, screech: screechVoice, lead: leadVoice, arp: arpVoice, pad: padVoice, chant: chantVoice, clap: clapVoice, hats: hatVoice, perc: percVoice, stab: stabVoice, riser: riserVoice };

async function renderKick(f0) {
  const oc = new OAC(1, Math.ceil(RATE * BEAT), RATE);
  kickVoice(oc, oc.destination, 0, f0);
  return (await oc.startRendering()).getChannelData(0);
}

async function renderPart(id, plan, kick) {
  const p = PARTS.find((x) => x.id === id);
  const loop = p.bars * BAR, tail = TAIL[id] ?? 0.4;
  const len = Math.ceil(RATE * (loop + tail));
  const oc = new OAC(2, len, RATE);
  const bus = gain(oc, 1);
  const evs = plan.parts[id];
  if (id === "kick" || id === "roll") {
    const kb = oc.createBuffer(1, kick.length, RATE);
    kb.copyToChannel(kick, 0);
    for (const e of evs) {
      const s = oc.createBufferSource(); s.buffer = kb;
      const rate = id === "roll" ? 1 + e.x * 0.6 : 1;
      s.playbackRate.value = rate;
      const g = gain(oc, e.vel);
      const dur = id === "roll" ? Math.min(BEAT, 4 * STEP, (evs[evs.indexOf(e) + 1]?.step ?? 32) * STEP - e.step * STEP) : BEAT;
      g.gain.setValueAtTime(e.vel, e.step * STEP + dur - 0.012);
      g.gain.linearRampToValueAtTime(0, e.step * STEP + dur);
      s.start(e.step * STEP); s.stop(e.step * STEP + dur + 0.01);
      chain(s, g, bus);
    }
  } else {
    const v = VOICES[id];
    for (const e of evs) v(oc, bus, e.step * STEP, e);
  }
  let out = bus;
  if (PUMPED.has(id)) {
    const pg = gain(oc, 1);
    const n = Math.ceil((loop + tail) * 200);
    const c = new Float32Array(n);
    for (let i = 0; i < n; i++) c[i] = pump(i / 200, id === "pad" ? 0.8 : 0.62);
    pg.gain.setValueCurveAtTime(c, 0, (n - 1) / 200);
    out = chain(bus, pg);
  }
  const master = gain(oc, 1);
  out.connect(master);
  if (WET[id]) {
    const conv = oc.createConvolver();
    if (!hall) {
      const [l, r] = hallImpulse(RATE, 2.2, 11);
      hall = oc.createBuffer(2, l.length, RATE);
      hall.copyToChannel(l, 0); hall.copyToChannel(r, 1);
    }
    conv.buffer = hall;
    chain(out, gain(oc, WET[id]), conv, master);
  }
  master.connect(oc.destination);
  const buf = await oc.startRendering();
  const loopLen = Math.round(loop * RATE);
  const chans = [foldTail(buf.getChannelData(0), loopLen), foldTail(buf.getChannelData(1), loopLen)];
  let peak = 1e-9;
  for (const ch of chans) for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]); if (a > peak) peak = a; }
  for (const ch of chans) for (let i = 0; i < ch.length; i++) ch[i] /= peak;
  return { chans, loop, sig: signature(chans[0], 256) };
}

export async function renderAll(seed, onPart) {
  const plan = compose(seed);
  const kick = await renderKick(midiHz(plan.root));
  const out = {};
  const order = ["kick", "screech", "bass", "clap", "hats", "lead", "roll", "perc", "stab", "chant", "arp", "riser", "pad"];
  for (const id of order) {
    out[id] = await renderPart(id, plan, kick);
    onPart?.(id, out[id]);
  }
  return { plan, parts: out };
}

export function createEngine() {
  const ctx = new LAC({ latencyHint: "interactive" });
  const bus = ctx.createGain(); bus.gain.value = 0.9;
  const sat = ctx.createWaveShaper(); sat.curve = driveCurve(1.4); sat.oversample = "4x";
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 6; comp.ratio.value = 10; comp.attack.value = 0.002; comp.release.value = 0.1;
  const out = ctx.createGain(); out.gain.value = 1.15;
  const lim = ctx.createDynamicsCompressor();
  lim.threshold.value = -1.5; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.05;
  const analyser = ctx.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0.6;
  const rec = ctx.createMediaStreamDestination ? ctx.createMediaStreamDestination() : null;
  chain(bus, sat, comp, out, lim, ctx.destination);
  lim.connect(analyser);
  if (rec) lim.connect(rec);

  let t0 = null, bank = null;
  const live = new Map();
  const bufs = new Map();

  const bufferOf = (id) => {
    if (!bank) return null;
    if (bufs.get(id)?.src === bank.parts[id]) return bufs.get(id).buf;
    const p = bank.parts[id];
    const b = ctx.createBuffer(2, p.chans[0].length, RATE);
    b.copyToChannel(p.chans[0], 0); b.copyToChannel(p.chans[1], 1);
    bufs.set(id, { src: p, buf: b });
    return b;
  };

  const startAt = (id, when) => {
    const p = PARTS.find((x) => x.id === id), b = bufferOf(id);
    if (!b) return null;
    const s = ctx.createBufferSource();
    s.buffer = b; s.loop = true; s.loopStart = 0; s.loopEnd = bank.parts[id].loop;
    const g = ctx.createGain();
    g.gain.value = p.gain;
    chain(s, g, bus);
    s.start(when, loopOffset(when, t0, bank.parts[id].loop));
    return { s, g, at: when };
  };

  const stopAt = (v, when) => {
    v.g.gain.setTargetAtTime(0, when, 0.006);
    try { v.s.stop(when + 0.08); } catch { v.s.disconnect(); }
  };

  return {
    ctx, analyser, stream: rec?.stream || null,
    get t0() { return t0; },
    setBank(b) {
      const old = bank;
      bank = b;
      if (!old || t0 == null) return;
      const when = nextBar(ctx.currentTime, t0);
      for (const [id, v] of live) { stopAt(v, when); const n = startAt(id, when); if (n) live.set(id, n); }
    },
    isOn: (id) => live.has(id),
    on(id) {
      if (live.has(id) || !bank?.parts[id]) return false;
      const now = ctx.currentTime;
      if (t0 == null) t0 = now + 0.06;
      const when = Math.max(now + 0.02, nextBeat(now, t0));
      const v = startAt(id, when);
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
    allOff() { for (const id of [...live.keys()]) this.off(id); },
    active: () => [...live.keys()],
    startedAt: (id) => live.get(id)?.at ?? null,
    async resume() {
      if (ctx.state === "suspended") await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
    },
    close() { this.allOff(); try { ctx.close(); } catch { ctx.suspend?.(); } },
  };
}

export const latency = (ctx) => (ctx.baseLatency || 0) + (ctx.outputLatency || 0);
