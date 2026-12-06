const CONTAINERS = new Set(["moov", "trak", "mdia", "minf", "stbl", "mvex", "moof", "traf", "edts", "dinf"]);

const u32 = (b, p) => ((b[p] << 24) >>> 0) + (b[p + 1] << 16) + (b[p + 2] << 8) + b[p + 3];
const u64 = (b, p) => u32(b, p) * 2 ** 32 + u32(b, p + 4);
const put32 = (b, p, v) => { v = Math.max(0, Math.min(0xffffffff, Math.round(v))); b[p] = v >>> 24; b[p + 1] = (v >>> 16) & 255; b[p + 2] = (v >>> 8) & 255; b[p + 3] = v & 255; };
const put64 = (b, p, v) => { v = Math.max(0, Math.round(v)); put32(b, p, Math.floor(v / 2 ** 32)); put32(b, p + 4, v % 2 ** 32); };
const typeAt = (b, p) => String.fromCharCode(b[p], b[p + 1], b[p + 2], b[p + 3]);

/**
 * Walks the ISO BMFF box tree of an MP4 file.
 * @param {Uint8Array} b file bytes
 * @returns {{type: string, at: number, body: number, end: number, path: string}[]} every box, parents before children
 */
export function mp4Boxes(b, s = 0, e = b.length, path = "", out = []) {
  let p = s;
  while (p + 8 <= e) {
    let size = u32(b, p), body = p + 8;
    if (size === 1) { if (p + 16 > e) break; size = u64(b, p + 8); body = p + 16; }
    else if (size === 0) size = e - p;
    if (size < body - p || p + size > e) break;
    const type = typeAt(b, p + 4), here = path ? `${path}/${type}` : type;
    out.push({ type, at: p, body, end: p + size, path: here });
    if (CONTAINERS.has(type)) mp4Boxes(b, body, p + size, here, out);
    p += size;
  }
  return out;
}

const inside = (box, outer) => box.at >= outer.at && box.end <= outer.end;

function headerTimes(b, box) {
  const v = b[box.body];
  if (box.type === "tkhd") return v ? { v, dur: box.body + 28 } : { v, dur: box.body + 20 };
  if (box.type === "mehd") return { v, dur: box.body + 4 };
  return v ? { v, ts: box.body + 20, dur: box.body + 24 } : { v, ts: box.body + 12, dur: box.body + 16 };
}
const readDur = (b, h) => (h.v ? u64(b, h.dur) : u32(b, h.dur));
const writeDur = (b, h, x) => (h.v ? put64(b, h.dur, x) : put32(b, h.dur, x));

function tracks(b, all) {
  const trex = new Map();
  for (const x of all.filter((x) => x.type === "trex")) trex.set(u32(b, x.body + 4), u32(b, x.body + 12));
  return all.filter((x) => x.type === "trak").map((trak) => {
    const kids = all.filter((x) => x !== trak && inside(x, trak));
    const tkhd = kids.find((x) => x.type === "tkhd"), mdhd = kids.find((x) => x.type === "mdhd"), hdlr = kids.find((x) => x.type === "hdlr");
    const stts = kids.find((x) => x.type === "stts");
    const id = tkhd ? u32(b, headerTimes(b, tkhd).dur - 8) : 0;
    const ts = mdhd ? u32(b, headerTimes(b, mdhd).ts) : 0;
    let ticks = 0, samples = 0;
    if (stts) {
      const n = u32(b, stts.body + 4);
      for (let i = 0; i < n; i++) { const c = u32(b, stts.body + 8 + i * 8), d = u32(b, stts.body + 12 + i * 8); samples += c; ticks += c * d; }
    }
    return { id, ts, tkhd, mdhd, kind: hdlr ? typeAt(b, hdlr.body + 8) : "", ticks, samples, defDur: trex.get(id) || 0 };
  });
}

function fragments(b, all, byId) {
  for (const traf of all.filter((x) => x.type === "traf")) {
    const kids = all.filter((x) => inside(x, traf) && x !== traf);
    const tfhd = kids.find((x) => x.type === "tfhd");
    if (!tfhd) continue;
    const f = u32(b, tfhd.body) & 0xffffff, t = byId.get(u32(b, tfhd.body + 4));
    if (!t) continue;
    let q = tfhd.body + 8;
    if (f & 1) q += 8;
    if (f & 2) q += 4;
    const def = f & 8 ? u32(b, q) : t.defDur;
    for (const trun of kids.filter((x) => x.type === "trun")) {
      const tf = u32(b, trun.body) & 0xffffff, n = u32(b, trun.body + 4);
      let r = trun.body + 8;
      if (tf & 1) r += 4;
      if (tf & 4) r += 4;
      const step = ((tf & 0x100) ? 4 : 0) + ((tf & 0x200) ? 4 : 0) + ((tf & 0x400) ? 4 : 0) + ((tf & 0x800) ? 4 : 0);
      for (let i = 0; i < n; i++) { t.ticks += tf & 0x100 ? u32(b, r + i * step) : def; }
      t.samples += n;
    }
  }
}

/**
 * Reads the real length and frame rate of an MP4 from its samples, fragmented or not.
 * @param {Uint8Array} b file bytes
 * @returns {{seconds: number, frames: number, fps: number}}
 */
export function mp4Stats(b) {
  const all = mp4Boxes(b), ts = tracks(b, all);
  fragments(b, all, new Map(ts.map((t) => [t.id, t])));
  const v = ts.find((t) => t.kind === "vide") || ts[0];
  const seconds = Math.max(0, ...ts.map((t) => (t.ts ? t.ticks / t.ts : 0)));
  const vs = v && v.ts ? v.ticks / v.ts : 0;
  return { seconds, frames: v ? v.samples : 0, fps: vs > 0 ? v.samples / vs : 0 };
}

/**
 * Writes the real duration into mvhd, every tkhd and mdhd, and mehd, summed from the samples. A recorder that
 * writes the header before it knows the length leaves a player showing the first fragment only.
 * @param {Uint8Array} b file bytes, patched in place
 * @returns {Uint8Array} the same bytes
 */
export function fixMp4Duration(b) {
  const all = mp4Boxes(b), ts = tracks(b, all);
  fragments(b, all, new Map(ts.map((t) => [t.id, t])));
  const mvhd = all.find((x) => x.type === "mvhd");
  if (!mvhd) return b;
  const mh = headerTimes(b, mvhd), mts = u32(b, mh.ts);
  let movie = 0;
  for (const t of ts) {
    if (!t.ts || !t.ticks) continue;
    const sec = t.ticks / t.ts;
    movie = Math.max(movie, sec);
    if (t.mdhd) writeDur(b, headerTimes(b, t.mdhd), t.ticks);
    if (t.tkhd) writeDur(b, headerTimes(b, t.tkhd), sec * mts);
  }
  if (!movie) return b;
  writeDur(b, mh, movie * mts);
  for (const x of all.filter((x) => x.type === "mehd")) writeDur(b, headerTimes(b, x), movie * mts);
  return b;
}

/**
 * Divides the time scale and duration of mvhd and every mdhd by `ceil(fps / 31)` (2 from 32 to 62 fps, 4 at 120 fps),
 * leaving the samples untouched, so TikTok's transcoder reads at most 30 fps and keeps every frame.
 * @param {Uint8Array} b file bytes, patched in place
 * @param {number} fps the measured frame rate
 * @returns {number} the divider applied, 1 when nothing changed
 */
export function tiktokFps(b, fps) {
  const div = Math.max(1, Math.ceil(fps / 31));
  if (div === 1) return 1;
  for (const x of mp4Boxes(b).filter((x) => x.type === "mvhd" || x.type === "mdhd")) {
    const h = headerTimes(b, x);
    put32(b, h.ts, Math.max(1, Math.floor(u32(b, h.ts) / div)));
    writeDur(b, h, Math.floor(readDur(b, h) / div));
  }
  return div;
}
