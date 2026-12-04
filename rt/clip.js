import { fixMp4Duration, mp4Stats, tiktokFps } from "./mp4.js";

export const CLIP_MAX = 60;
export const CLIP_W = 720, CLIP_H = 1280;

/** Clip sizes a recorder may ask for: 9:16 frame and video bit rate. */
export const CLIP_SIZES = [
  { id: "1080", w: 1080, h: 1920, bps: 20_000_000 },
  { id: "1440", w: 1440, h: 2560, bps: 35_000_000 },
  { id: "2160", w: 2160, h: 3840, bps: 60_000_000 },
];
/** Frame rates a recorder may ask for. */
export const CLIP_FPS = [60, 120];

const CLIP_MIMES = ["video/mp4;codecs=avc1.640034,mp4a.40.2", "video/mp4;codecs=avc1.640033,mp4a.40.2", "video/mp4;codecs=avc1.42E01F,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];

export function clipMime(supported) {
  for (const m of CLIP_MIMES) {
    let ok = false;
    try { ok = !!supported(m); } catch { ok = false; }
    if (ok) return m;
  }
  return "";
}

export const clipExt = (mime) => /mp4/.test(mime || "") ? "mp4" : "webm";

export function clipName(prefix, date, mime) {
  const p = (n) => String(n).padStart(2, "0");
  return `${prefix}-${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}.${clipExt(mime)}`;
}

export function cropNineSixteen(w, h) {
  if (w / h > 9 / 16) { const sw = Math.round(h * 9 / 16); return { sx: Math.round((w - sw) / 2), sy: 0, sw, sh: h }; }
  const sh = Math.round(w * 16 / 9);
  return { sx: 0, sy: Math.round((h - sh) / 2), sw: w, sh };
}

export const clipLeft = (elapsedMs, max = CLIP_MAX) => Math.max(0, Math.ceil(max - elapsedMs / 1000));

export async function finishClip(blob) {
  if (!blob?.size || !/mp4/.test(blob.type)) return { blob, stats: null };
  const b = fixMp4Duration(new Uint8Array(await blob.arrayBuffer()));
  return { blob: new Blob([b], { type: blob.type }), stats: mp4Stats(b) };
}

export async function tiktokClip(blob, fps) {
  const b = new Uint8Array(await blob.arrayBuffer());
  const div = tiktokFps(b, fps);
  return div > 1 ? new Blob([b], { type: blob.type }) : null;
}

export function recordClip({ stage, audio = null, max = CLIP_MAX, onTick = null, w = CLIP_W, h = CLIP_H, fps = 30, bps = 8_000_000 }) {
  const MR = globalThis.MediaRecorder, MS = globalThis.MediaStream;
  if (!stage || !MR || !MS || typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  if (!canvas.captureStream) return null;
  const g = canvas.getContext("2d", { alpha: false });
  const mime = clipMime((m) => MR.isTypeSupported(m));
  const video = canvas.captureStream(fps);
  const tracks = [...video.getVideoTracks(), ...(audio ? audio.getAudioTracks() : [])];
  let r;
  try { r = new MR(new MS(tracks), { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: bps, audioBitsPerSecond: 192_000 }); } catch { video.getTracks().forEach((k) => k.stop()); return null; }
  const chunks = [];
  const t0 = performance.now();
  let raf = 0, left = max;
  const stop = () => { if (r.state !== "inactive") r.stop(); };
  const draw = () => {
    const c = cropNineSixteen(stage.width, stage.height);
    g.drawImage(stage, c.sx, c.sy, c.sw, c.sh, 0, 0, w, h);
    const now = clipLeft(performance.now() - t0, max);
    if (now !== left) { left = now; onTick?.(left); }
    if (left <= 0) { stop(); return; }
    raf = requestAnimationFrame(draw);
  };
  const done = new Promise((resolve) => {
    r.ondataavailable = (ev) => { if (ev.data?.size) chunks.push(ev.data); };
    r.onstop = () => {
      cancelAnimationFrame(raf);
      video.getTracks().forEach((k) => k.stop());
      const type = r.mimeType || mime || "video/webm";
      const blob = new Blob(chunks, { type });
      if (!blob.size) { resolve(null); return; }
      finishClip(blob).then((x) => resolve(x.blob), () => resolve(blob));
    };
  });
  draw();
  r.start(1000);
  return { stop, canvas, done, mime: () => r.mimeType || mime || "video/webm" };
}

export function saveClip(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

export async function shareClip(blob, name) {
  if (typeof File === "undefined" || typeof navigator === "undefined" || !navigator.share) return "none";
  const file = new File([blob], name, { type: blob.type });
  if (!navigator.canShare?.({ files: [file] })) return "none";
  try { await navigator.share({ files: [file] }); return "shared"; } catch (e) { return e?.name === "AbortError" ? "cancelled" : "none"; }
}
