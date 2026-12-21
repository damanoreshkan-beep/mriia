import { assertAlmostEquals, assertEquals } from "jsr:@std/assert@1.0.19";
import { fixMp4Duration, mp4Boxes, mp4Stats, tiktokFps } from "../mp4.js";

const be = (n, bytes = 4) => { const o = []; for (let i = bytes - 1; i >= 0; i--) o.push(Math.floor(n / 2 ** (8 * i)) & 255); return o; };
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
const box = (type, ...parts) => { const body = parts.flat(); return [...be(8 + body.length), ...ascii(type), ...body]; };
const full = (v, flags, ...rest) => [v, ...be(flags, 3), ...rest.flat()];

const mvhd = (ts, dur) => box("mvhd", full(0, 0, be(0), be(0), be(ts), be(dur), new Array(80).fill(0)));
const tkhd = (id, dur) => box("tkhd", full(0, 3, be(0), be(0), be(id), be(0), be(dur), new Array(60).fill(0)));
const mdhd = (ts, dur) => box("mdhd", full(0, 0, be(0), be(0), be(ts), be(dur), be(0)));
const hdlr = (kind) => box("hdlr", full(0, 0, be(0), ascii(kind), new Array(12).fill(0), [0]));
const trak = (id, kind, ts) => box("trak", tkhd(id, 0), box("mdia", mdhd(ts, 0), hdlr(kind)));
const trex = (id, def) => box("trex", full(0, 0, be(id), be(1), be(def), be(0), be(0)));
const frag = (id, n, dur, perSample) => box("moof", box("traf",
  box("tfhd", full(0, perSample ? 0 : 8, be(id), perSample ? [] : be(dur))),
  box("tfdt", full(0, 0, be(0))),
  box("trun", full(0, perSample ? 0x100 : 0, be(n), perSample ? Array.from({ length: n }, () => be(dur)).flat() : []))));

function clip({ seconds, fps }) {
  const vts = 90000, ats = 48000, perFrag = fps;
  const parts = [box("ftyp", ascii("isom"), be(0)), box("moov", mvhd(1000, 1000), trak(1, "vide", vts), trak(2, "soun", ats),
    box("mvex", box("mehd", full(0, 0, be(1000))), trex(1, vts / fps), trex(2, 1024)))];
  for (let s = 0; s < seconds; s++) { parts.push(frag(1, perFrag, vts / fps, false)); parts.push(frag(2, 47, 1024, true)); parts.push(box("mdat", [])); }
  return new Uint8Array(parts.flat());
}
const durOf = (b, type) => { const x = mp4Boxes(b).find((x) => x.type === type); return type === "tkhd" ? new DataView(b.buffer).getUint32(x.body + 20) : new DataView(b.buffer).getUint32(x.body + (type === "mehd" ? 4 : 16)); };
const tsOf = (b, type) => new DataView(b.buffer).getUint32(mp4Boxes(b).find((x) => x.type === type).body + 12);

Deno.test("mp4: the box walk finds the fragments and the headers inside moov", () => {
  const b = clip({ seconds: 3, fps: 120 });
  const types = mp4Boxes(b).map((x) => x.type);
  assertEquals(types.filter((t) => t === "moof").length, 6);
  assertEquals(types.filter((t) => t === "mdhd").length, 2);
});

Deno.test("mp4: stats count frames and seconds from the fragments, not the header", () => {
  const s = mp4Stats(clip({ seconds: 60, fps: 120 }));
  assertEquals(s.frames, 7200);
  assertAlmostEquals(s.seconds, 60, 0.5);
  assertAlmostEquals(s.fps, 120, 0.01);
});

Deno.test("mp4: a header that says one second is rewritten to the real minute", () => {
  const b = fixMp4Duration(clip({ seconds: 60, fps: 60 }));
  assertAlmostEquals(durOf(b, "mvhd") / 1000, 60, 0.5);
  assertAlmostEquals(durOf(b, "mehd") / 1000, 60, 0.5);
  assertEquals(durOf(b, "mdhd"), 60 * 90000);
  assertAlmostEquals(durOf(b, "tkhd") / 1000, 60, 0.01);
});

Deno.test("mp4: the TikTok patch divides time scales by 4 at 120 fps and by 2 from 40 to 60, frames untouched", () => {
  const b = fixMp4Duration(clip({ seconds: 2, fps: 120 }));
  const before = mp4Boxes(b).filter((x) => x.type === "mdat").length;
  assertEquals(tiktokFps(b, 119.6), 4);
  assertEquals(tsOf(b, "mvhd"), 250);
  assertEquals(tsOf(b, "mdhd"), 22500);
  assertEquals(mp4Boxes(b).filter((x) => x.type === "mdat").length, before);
  assertEquals(tiktokFps(fixMp4Duration(clip({ seconds: 1, fps: 60 })), 60), 2);
  assertEquals(tiktokFps(fixMp4Duration(clip({ seconds: 1, fps: 60 })), 46.1), 2);
  assertEquals(tiktokFps(fixMp4Duration(clip({ seconds: 1, fps: 40 })), 40), 2);
  assertEquals(tiktokFps(fixMp4Duration(clip({ seconds: 1, fps: 30 })), 30), 1);
});

Deno.test("mp4: a file that is not MP4 passes through unchanged", () => {
  const junk = new Uint8Array([26, 69, 223, 163, 1, 2, 3, 4, 5]);
  assertEquals([...fixMp4Duration(junk.slice())], [...junk]);
  assertEquals(mp4Stats(junk).frames, 0);
});
