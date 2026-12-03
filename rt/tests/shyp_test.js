import { assert, assertAlmostEquals, assertEquals } from "jsr:@std/assert@1";
import {
  BAR, BEAT, BPM, CLIP_MAX, DRIVE_HARD, DRIVE_SOFT, KEY, LOOPS, SOUNDS, STEP, STEPS, clipExt, clipMime, clipName, combCells, combLayout,
  compose, cropNineSixteen, driveCurve, foldTail, hasFile, hitLevel, inKey, keyName, logBands, loopOffset, near, nextBar, nextBeat, nextStep,
  pump, rate, riseStart, rng, signature, soundIndex,
} from "../shyp.js";

Deno.test("shyp: the grid is 160 BPM in sixteenths, one bar is 1.5 s", () => {
  assertEquals(BPM, 160);
  assertAlmostEquals(BEAT, 0.375, 1e-12);
  assertAlmostEquals(BAR, 1.5, 1e-12);
  assertAlmostEquals(STEP * STEPS, BAR, 1e-12);
  assertEquals(CLIP_MAX, 60);
});

Deno.test("shyp: nine cells, unique ids, the kick in the centre, loops divide eight bars", () => {
  assertEquals(SOUNDS.map((s) => s.id), ["kick", "zaag", "lead", "hat", "clap", "screech", "roll", "crash", "drive"]);
  for (const s of SOUNDS) {
    assert(["beat", "tone", "clip", "rise", "hit", "drive"].includes(s.kind), s.id);
    assert([0, 1, 2, 3].includes(s.group), s.id);
    if (LOOPS.has(s.kind)) assert(8 % s.bars === 0, s.id);
    if (s.kind === "tone") assert(typeof s.base === "number", s.id);
    if (hasFile(s)) assert(s.gain > 0 && s.gain <= 1, s.id);
  }
  assertEquals(SOUNDS.filter((s) => !hasFile(s)).map((s) => s.id), ["drive"]);
  assertEquals(soundIndex("screech"), 5);
  assertEquals(soundIndex("nope"), -1);
});

Deno.test("shyp: the two ready loops last exactly eight bars", () => {
  for (const id of ["zaag", "lead"]) {
    const s = SOUNDS[soundIndex(id)];
    assertEquals(s.kind, "clip");
    assertAlmostEquals(s.bars * BAR, 12, 1e-12);
  }
});

Deno.test("shyp: rng is seeded and uniform enough", () => {
  const a = rng(42), b = rng(42), c = rng(43);
  const xa = Array.from({ length: 5 }, a), xb = Array.from({ length: 5 }, b), xc = Array.from({ length: 5 }, c);
  assertEquals(xa, xb);
  assert(xa.join() !== xc.join());
  const r = rng(1);
  let sum = 0;
  for (let i = 0; i < 10000; i++) { const v = r(); assert(v >= 0 && v < 1); sum += v; }
  assertAlmostEquals(sum / 10000, 0.5, 0.02);
});

Deno.test("shyp: pitch helpers", () => {
  assertEquals(keyName(KEY), "G#");
  assert(inKey(32, 39));
  assert(!inKey(32, 33));
  assertEquals(near(8, 73.37), 68);
  assertAlmostEquals(rate(85, 73), 2, 1e-12);
  assertEquals(rate(null, 30), 1);
  assertEquals(rate(40, undefined), 1);
});

Deno.test("shyp: compose fills every loop on its grid; the screech stays in key within an octave", () => {
  assertEquals(JSON.stringify(compose(7)), JSON.stringify(compose(7)));
  for (let seed = 1; seed < 80; seed++) {
    const c = compose(seed);
    assertEquals(c.key, "G#");
    for (const s of SOUNDS) {
      const evs = c.parts[s.id];
      if (!LOOPS.has(s.kind)) { assertEquals(evs, undefined, s.id); continue; }
      assert(evs.length > 0, `${seed} ${s.id}`);
      for (const e of evs) {
        assert(Number.isInteger(e.step) && e.step >= 0 && e.step < s.bars * STEPS, `${seed} ${s.id} ${e.step}`);
        assert(e.len >= 1 && e.vel > 0 && e.vel <= 1);
      }
    }
    assertEquals(c.parts.kick.map((e) => e.step), [0, 4, 8, 12]);
    assertEquals(c.parts.zaag, [{ step: 0, midi: null, len: 128, vel: 1 }]);
    for (const e of c.parts.screech) {
      assert(inKey(c.root, e.midi), `${seed} screech ${e.midi}`);
      assert(Math.abs(e.midi - SOUNDS[soundIndex("screech")].base) <= 12);
    }
  }
});

Deno.test("shyp: loop offsets keep a late start on the grid", () => {
  const loop = 8 * BAR;
  assertAlmostEquals(loopOffset(10, 10, loop), 0, 1e-12);
  assertAlmostEquals(loopOffset(10 + loop + BEAT, 10, loop), BEAT, 1e-9);
  assertAlmostEquals(loopOffset(9, 10, loop), loop - 1, 1e-9);
});

Deno.test("shyp: quantise to beat, step, bar; a rise ends on a downbeat", () => {
  const t0 = 2;
  assertAlmostEquals(nextBeat(2, t0, 0), 2, 1e-12);
  assertAlmostEquals(nextBeat(2.01, t0, 0), 2 + BEAT, 1e-12);
  assertAlmostEquals(nextStep(2 + STEP * 3.2, t0, 0), 2 + STEP * 4, 1e-12);
  assertAlmostEquals(nextBar(2 + BAR * 0.5, t0, 0), 2 + BAR, 1e-12);
  for (const [now, dur] of [[2.1, 2.7], [3, 1], [7.3, 0.5], [2, BAR]]) {
    const s = riseStart(now, t0, dur, 0);
    assert(s >= now - 1e-9);
    const k = (s + dur - t0) / BAR;
    assertAlmostEquals(k, Math.round(k), 1e-9);
    assert(s - now < BAR + 1e-9);
  }
});

Deno.test("shyp: hit level peaks on a hit and decays, wraps across the loop", () => {
  const evs = [{ step: 0 }, { step: 8 }];
  assertAlmostEquals(hitLevel(evs, 1, 0), 1, 1e-9);
  assertAlmostEquals(hitLevel(evs, 1, 8 * STEP), 1, 1e-9);
  assert(hitLevel(evs, 1, 8 * STEP + 0.1) < 0.5);
  assert(hitLevel([{ step: 8 }], 1, 2 * STEP) > 0);
  assertEquals(hitLevel([], 1, 1), 0);
  assertEquals(hitLevel(evs, 1, -1), 0);
});

Deno.test("shyp: comb cells grow from the centre, unique", () => {
  const c = combCells(SOUNDS.length);
  assertEquals(c.length, SOUNDS.length);
  assertEquals(c[0], { q: 0, r: 0 });
  assertEquals(new Set(c.map((x) => `${x.q},${x.r}`)).size, SOUNDS.length);
  for (const x of c.slice(1, 7)) assertEquals(Math.max(Math.abs(x.q), Math.abs(x.r), Math.abs(x.q + x.r)), 1);
});

Deno.test("shyp: the comb fits the band, cells never overlap", () => {
  for (const [w, h] of [[390, 760], [412, 915], [360, 640], [820, 1180], [1280, 720], [360, 340]]) {
    const L = combLayout(w, h);
    for (const c of L.cells) {
      assert(c.x - L.s * 0.866 >= -1e-6 && c.x + L.s * 0.866 <= w + 1e-6, `x ${w}x${h}`);
      assert(c.y - L.s >= h * 0.36 - 1e-6 && c.y + L.s <= h * 0.86 + 1e-6, `y ${w}x${h}`);
    }
    for (let i = 0; i < L.cells.length; i++) for (let j = i + 1; j < L.cells.length; j++) {
      assert(Math.hypot(L.cells[i].x - L.cells[j].x, L.cells[i].y - L.cells[j].y) >= L.s * Math.sqrt(3) - 1e-6);
    }
  }
});

Deno.test("shyp: signature, log bands, drive, tail fold, pump", () => {
  const d = new Float32Array(1000);
  for (let i = 0; i < 1000; i++) d[i] = Math.sin(i) * (i < 500 ? 1 : 0.25);
  const s = signature(d, 10);
  assertEquals(Math.max(...s), 255);
  assert(s[9] < s[0] && s[9] > 100);
  const bins = new Uint8Array(1024);
  bins[3] = 200; bins[600] = 90;
  const out = logBands(bins, 44100, new Uint8Array(64));
  assertEquals(Math.max(...out.slice(0, 16)), 200);
  assertEquals(Math.max(...out.slice(56)), 90);
  assert(DRIVE_HARD > DRIVE_SOFT);
  const soft = driveCurve(DRIVE_SOFT, 101), hard = driveCurve(DRIVE_HARD, 101);
  assertAlmostEquals(hard[100], 1, 1e-9);
  assert(hard[60] > soft[60]);
  assertEquals(Array.from(foldTail(new Float32Array([1, 2, 3, 4, 10, 20]), 4)), [11, 22, 3, 4]);
  assertAlmostEquals(pump(0), 0.3, 1e-9);
  assertAlmostEquals(pump(BEAT * 3), pump(0), 1e-9);
});

Deno.test("shyp: the clip prefers MP4, falls back to WebM, names itself", () => {
  assertEquals(clipMime((m) => m.startsWith("video/mp4")), "video/mp4;codecs=avc1.42E01F,mp4a.40.2");
  assertEquals(clipMime((m) => m === "video/webm"), "video/webm");
  assertEquals(clipMime(() => { throw new Error("x"); }), "");
  assertEquals(clipExt("video/webm"), "webm");
  assertEquals(clipName(new Date(2026, 11, 2, 9, 5, 7), "video/mp4"), "shyp-20261202-090507.mp4");
  assertEquals(cropNineSixteen(1440, 3120), { sx: 0, sy: 280, sw: 1440, sh: 2560 });
});
