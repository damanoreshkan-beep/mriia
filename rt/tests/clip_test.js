import { assertEquals } from "jsr:@std/assert@1";
import { CLIP_H, CLIP_MAX, CLIP_W, captionBox, clipExt, clipLeft, clipMime, clipName, cropNineSixteen, recordClip } from "../clip.js";

Deno.test("clip: a minute of 720x1280", () => {
  assertEquals(CLIP_MAX, 60);
  assertEquals([CLIP_W, CLIP_H], [720, 1280]);
});

Deno.test("clip: prefers MP4, falls back to WebM, names itself after the app", () => {
  assertEquals(clipMime((m) => m.startsWith("video/mp4")), "video/mp4;codecs=avc1.42E01F,mp4a.40.2");
  assertEquals(clipMime((m) => m === "video/webm"), "video/webm");
  assertEquals(clipMime(() => { throw new Error("x"); }), "");
  assertEquals(clipExt("video/webm"), "webm");
  assertEquals(clipExt(""), "webm");
  assertEquals(clipName("shyp", new Date(2026, 11, 2, 9, 5, 7), "video/mp4"), "shyp-20261202-090507.mp4");
  assertEquals(clipName("takt", new Date(2026, 0, 9, 23, 59, 0), "video/webm"), "takt-20260109-235900.webm");
});

Deno.test("clip: the 9:16 crop is centred on either axis", () => {
  assertEquals(cropNineSixteen(1440, 3120), { sx: 0, sy: 280, sw: 1440, sh: 2560 });
  assertEquals(cropNineSixteen(1920, 1080), { sx: 656, sy: 0, sw: 608, sh: 1080 });
  assertEquals(cropNineSixteen(720, 1280), { sx: 0, sy: 0, sw: 720, sh: 1280 });
});

Deno.test("clip: the countdown is whole seconds and stops at zero", () => {
  assertEquals(clipLeft(0), 60);
  assertEquals(clipLeft(400), 60);
  assertEquals(clipLeft(1000), 59);
  assertEquals(clipLeft(59_500), 1);
  assertEquals(clipLeft(60_000), 0);
  assertEquals(clipLeft(90_000), 0);
  assertEquals(clipLeft(5000, 10), 5);
});

Deno.test("clip: the caption sits above the lower fifth, small", () => {
  const b = captionBox(720, 1280);
  assertEquals(b, { size: 22, x: 360, y: 1024 });
  assertEquals(b.y < 1280 * 0.82, true);
});

Deno.test("clip: no recorder, no clip", () => {
  assertEquals(recordClip({ stage: null }), null);
});
