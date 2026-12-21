import { workerDevice } from "/_rt/usb-port.js";
import { createTuner, playBlocks } from "./playback.js";
import { FmReceiver, pilotRatioDb, rssiFromBytes, IN_RATE, IF_RATE, OFFSET_HZ } from "/_rt/fmradio.js";
import { Rds } from "/_rt/rds.js";
import { HackRF } from "/_rt/hackrf.js";

const IN_FLIGHT = 8;
const BAND_LO = 87_500_000, BAND_HI = 108_000_000, STEP = 100_000;
const PILOT_ON = 4, PILOT_VALID = 6, RSSI_DELTA = 10, MIN_SPACING = 200_000;
let device = null;
const post = (m, transfer) => self.postMessage(m, transfer || []);

let rx = null, recv = null, rds = null, cfg = null;

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
const tune = (hz) => rx.setFreq(hz - OFFSET_HZ);
const tuner = createTuner({
  tune, stream: streamOnce, scan: runScan, seek: runSeek, post,
  reset(freq) {
    rds = new Rds(IF_RATE);
    post({ type: "rds", freq, ...rds.parser.snapshot() });
  },
});

async function run(c) {
  cfg = c;
  rx = device ? new HackRF(device) : await HackRF.fromGranted();
  if (!rx) { post({ type: "error", message: "device-gone" }); return; }
  try {
    await rx.open();
    await rx.setSampleRate(IN_RATE);
    await rx.setBasebandFilter(1_750_000);
    await rx.setAmp(cfg.amp); await rx.setLnaGain(cfg.lna); await rx.setVgaGain(cfg.vga);
    await tune(cfg.freq);
    await rx.startRx();
  } catch (e) { post({ type: "error", message: String(e && e.message || e) }); return; }
  recv = new FmReceiver({ tcUs: cfg.tcUs }); rds = new Rds(IF_RATE);
  post({ type: "started" });
  let message = { type: "stopped" };
  try { await tuner.run(cfg.freq); }
  catch (err) { message = { type: "error", message: err?.code || "playback" }; }
  await rx.stop();
  post(message);
}

async function streamOnce(freq, active) {
  let block = 0;
  await playBlocks(() => rx.read(), device ? 3 : IN_FLIGHT, active, (bytes) => {
    const { audio, mpx } = recv.process(bytes);
    if (audio.length) post({ type: "audio", buf: audio.buffer }, [audio.buffer]);
    rds.process(mpx);
    if (block % 12 === 0) post({ type: "signal", freq, rssi: rssiFromBytes(bytes), stereo: pilotRatioDb(mpx) > PILOT_ON });
    if (block % 24 === 0) post({ type: "rds", freq, ...rds.parser.snapshot() });
    block++;
  });
}

async function measure(f, sr, active) {
  await tune(f);
  for (let i = 0; i < 2 && active(); i++) {
    try { await rx.read(); } catch { break; }
  }
  if (!active()) return;
  const bytes = await rx.read();
  if (!active()) return;
  if (!bytes.length) return { freq: f, rssi: -120, pilot: -20 };
  const { mpx } = sr.process(bytes);
  return { freq: f, rssi: rssiFromBytes(bytes), pilot: pilotRatioDb(mpx) };
}

async function runScan(active) {
  post({ type: "scanStart" });
  const sr = new FmReceiver({ tcUs: cfg.tcUs }), results = [];
  for (let f = BAND_LO; f <= BAND_HI; f += STEP) {
    const result = await measure(f, sr, active);
    if (!active()) return;
    results.push(result);
    post({ type: "scanProgress", frac: (f - BAND_LO) / (BAND_HI - BAND_LO) });
  }
  const floor = median(results.map((r) => r.rssi));
  const cand = results.filter((r) => r.pilot > PILOT_VALID || r.rssi > floor + RSSI_DELTA);
  const stations = [];
  const score = (x) => x.pilot * 2 + x.rssi;
  for (const c of cand) {
    const last = stations[stations.length - 1];
    if (last && c.freq - last.freq < MIN_SPACING) { if (score(c) > score(last)) stations[stations.length - 1] = c; }
    else stations.push(c);
  }
  return { type: "scanDone", stations: stations.map((s) => ({ freq: s.freq, pilot: Math.round(s.pilot), rssi: Math.round(s.rssi), stereo: s.pilot > PILOT_ON })) };
}

async function runSeek(freq, dir, active) {
  post({ type: "scanStart" });
  const sr = new FmReceiver({ tcUs: cfg.tcUs });
  let f = freq, found = null;
  for (let i = 0; i < 210; i++) {
    f += dir * STEP; if (f > BAND_HI) f = BAND_LO; if (f < BAND_LO) f = BAND_HI;
    const m = await measure(f, sr, active);
    if (!active()) return;
    post({ type: "scanProgress", freq: f });
    if (m.pilot > PILOT_VALID) { found = f; break; }
  }
  return { type: "seekDone", freq: found ?? freq, found: found != null };
}

self.onmessage = async (e) => {
  if (e.data?.type === "usb-port") { device = workerDevice(e.data.port); return; }
  const m = e.data;
  if (m.type === "start") { if (!cfg) run(m).catch(() => post({ type: "error" })); }
  else if (m.type === "gain") { if (rx) try { await rx.setAmp(m.amp); await rx.setLnaGain(m.lna); await rx.setVgaGain(m.vga); } catch { return; } }
  else if (m.type === "deemph") { if (recv) recv.setDeemphasis(m.tcUs); }
  else tuner.request(m);
};
