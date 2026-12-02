import { assert, assertAlmostEquals, assertEquals } from "jsr:@std/assert@1";
import {
  BAR, BEAT, BPM, CLIP_MAX, LOOPS, SOUNDS, STEP, STEPS, clipExt, clipMime, clipName, combCells, combLayout, compose, cropNineSixteen, degree,
  driveCurve, euclid, foldTail, hitLevel, inKey, logBands, loopOffset, midiHz, near, nextBar, nextBeat, nextStep, pump, rate, riseStart, rng,
  signature, soundIndex, triad,
} from "../shyp.js";

Deno.test("shyp: the grid is 161.5 BPM in sixteenths", () => {
  assertEquals(BPM, 161.5);
  assertAlmostEquals(BEAT, 60 / 161.5, 1e-12);
  assertAlmostEquals(BAR, 4 * BEAT, 1e-12);
  assertAlmostEquals(STEP * STEPS, BAR, 1e-12);
  assertEquals(CLIP_MAX, 60);
});

Deno.test("shyp: 28 sounds, unique ids, loops divide four bars, one-shots carry no bars", () => {
  assertEquals(SOUNDS.length, 28);
  assertEquals(new Set(SOUNDS.map((s) => s.id)).size, 28);
  assertEquals(SOUNDS[0].id, "gabber");
  for (const s of SOUNDS) {
    assert(["beat", "tone", "vox", "pad", "hit", "rise"].includes(s.kind), s.id);
    assert(s.gain > 0 && s.gain <= 1, s.id);
    assert([0, 1, 2, 3].includes(s.group), s.id);
    if (LOOPS.has(s.kind)) assert(4 % s.bars === 0, s.id);
    else assertEquals(s.bars, undefined, s.id);
    if (s.kind === "tone") assert(typeof s.base === "number", `${s.id} tone without a base pitch`);
  }
  assertEquals(soundIndex("raw"), 4);
  assertEquals(soundIndex("nope"), -1);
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
  assertAlmostEquals(midiHz(69), 440, 1e-9);
  assertEquals(degree(31, 0), 31);
  assertEquals(degree(31, 2), 34);
  assertEquals(degree(31, 7), 43);
  assertEquals(degree(31, -1), 29);
  assertEquals(degree(31, 6, true), 42);
  assertEquals(triad(31, 0), [31, 34, 38]);
  assertEquals(triad(31, 4), [38, 42, 45]);
  assert(inKey(31, 42));
  assert(!inKey(31, 32));
  assertEquals(euclid(4, 16), [0, 4, 8, 12]);
  assertEquals(near(7, 30), 31);
  assertEquals(near(6, 30), 30);
  assertEquals(near(0, 82.4), 84);
  assertAlmostEquals(rate(42, 30), 2, 1e-12);
  assertAlmostEquals(rate(18, 30), 0.5, 1e-12);
  assertEquals(rate(null, 30), 1);
  assertEquals(rate(40, undefined), 1);
});

Deno.test("shyp: compose fills every loop, on its grid, in key, never shifting a sound past an octave", () => {
  assertEquals(JSON.stringify(compose(7)), JSON.stringify(compose(7)));
  const keys = new Set();
  for (let seed = 1; seed < 80; seed++) {
    const c = compose(seed);
    keys.add(c.key);
    for (const s of SOUNDS) {
      const evs = c.parts[s.id];
      if (!LOOPS.has(s.kind)) { assertEquals(evs, undefined, `${s.id} one-shot has a pattern`); continue; }
      assert(Array.isArray(evs) && evs.length > 0, `${seed} ${s.id} empty`);
      for (const e of evs) {
        assert(Number.isInteger(e.step) && e.step >= 0 && e.step < s.bars * STEPS, `${seed} ${s.id} step ${e.step}`);
        assert(e.len >= 1 && e.vel > 0 && e.vel <= 1, `${seed} ${s.id} len/vel`);
        if (e.midi != null) {
          assert(s.base != null, `${s.id} pitched without a base`);
          const semis = Math.abs(e.midi - s.base);
          assert(semis <= (s.id === "raw" ? 14 : 13), `${seed} ${s.id} shifted ${semis} semitones`);
          if (s.kind === "tone" || s.kind === "pad") assert(inKey(c.root, e.midi), `${seed} ${s.id} ${e.midi} off ${c.key}`);
        }
      }
    }
    assertEquals(c.parts.gabber.map((e) => e.step), [0, 4, 8, 12]);
    for (const e of c.parts.gabber) assertEquals(((e.midi - c.root) % 12 + 12) % 12, 0);
  }
  assert(keys.size >= 5, `keys ${[...keys]}`);
});

Deno.test("shyp: the roll accelerates and climbs into the drop", () => {
  const roll = compose(3).parts.raw;
  const gaps = roll.slice(1).map((e, i) => e.step - roll[i].step);
  assertEquals(gaps[0], 4);
  assertEquals(gaps[gaps.length - 1], 1);
  for (let i = 1; i < gaps.length; i++) assert(gaps[i] <= gaps[i - 1]);
  assert(roll[roll.length - 1].vel > roll[0].vel);
  assert(roll[roll.length - 1].midi > roll[0].midi);
});

Deno.test("shyp: loop offsets keep a late start on the grid", () => {
  const loop = 4 * BAR;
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
  for (const [now, dur] of [[2.1, 4.9], [3, 1], [7.3, 0.5], [2, BAR]]) {
    const s = riseStart(now, t0, dur, 0);
    assert(s >= now - 1e-9, `starts in the past ${now} ${dur}`);
    const k = (s + dur - t0) / BAR;
    assertAlmostEquals(k, Math.round(k), 1e-9);
    assert(s - now < BAR + 1e-9, "waits more than a bar");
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

Deno.test("shyp: comb cells grow from the centre, unique, taller than wide", () => {
  const c = combCells(28);
  assertEquals(c.length, 28);
  assertEquals(c[0], { q: 0, r: 0 });
  assertEquals(new Set(c.map((x) => `${x.q},${x.r}`)).size, 28);
  for (const x of c.slice(1, 7)) assertEquals(Math.max(Math.abs(x.q), Math.abs(x.r), Math.abs(x.q + x.r)), 1);
  assertEquals(JSON.stringify(combCells(28)), JSON.stringify(c));
});

Deno.test("shyp: the comb fits the band, centred, cells never overlap", () => {
  for (const [w, h] of [[390, 760], [412, 915], [360, 640], [820, 1180], [1280, 720], [360, 340]]) {
    const L = combLayout(w, h);
    assertEquals(L.cells.length, 28);
    for (const c of L.cells) {
      assert(c.x - L.s * 0.866 >= -1e-6 && c.x + L.s * 0.866 <= w + 1e-6, `x ${w}x${h}`);
      assert(c.y - L.s >= h * 0.36 - 1e-6 && c.y + L.s <= h * 0.86 + 1e-6, `y ${w}x${h}`);
    }
    for (let i = 0; i < 28; i++) for (let j = i + 1; j < 28; j++) {
      const d = Math.hypot(L.cells[i].x - L.cells[j].x, L.cells[i].y - L.cells[j].y);
      assert(d >= L.s * Math.sqrt(3) - 1e-6, `overlap ${i} ${j}`);
    }
  }
  const L = combLayout(412, 915);
  assert(L.s > 20, `cells too small on a tall phone: ${L.s}`);
});

Deno.test("shyp: signature is a normalised peak envelope", () => {
  const d = new Float32Array(1000);
  for (let i = 0; i < 1000; i++) d[i] = Math.sin(i) * (i < 500 ? 1 : 0.25);
  const s = signature(d, 10);
  assertEquals(Math.max(...s), 255);
  assert(s[9] < s[0] && s[9] > 100);
  assertEquals(signature(new Float32Array(0), 4), new Uint8Array(4));
});

Deno.test("shyp: log bands read low bins at the bottom and high bins at the top", () => {
  const bins = new Uint8Array(1024);
  bins[3] = 200; bins[600] = 90;
  const out = logBands(bins, 44100, new Uint8Array(64));
  assertEquals(Math.max(...out.slice(0, 16)), 200);
  assertEquals(Math.max(...out.slice(56)), 90);
});

Deno.test("shyp: drive curve, tail fold and pump", () => {
  const c = driveCurve(6, 101);
  assertAlmostEquals(c[0], -1, 1e-9);
  assertAlmostEquals(c[100], 1, 1e-9);
  assertAlmostEquals(c[50], 0, 1e-9);
  assertEquals(Array.from(foldTail(new Float32Array([1, 2, 3, 4, 10, 20]), 4)), [11, 22, 3, 4]);
  assertAlmostEquals(pump(0), 0.3, 1e-9);
  assert(pump(BEAT * 0.9) > 0.98);
  assertAlmostEquals(pump(BEAT * 3), pump(0), 1e-9);
});

Deno.test("shyp: the clip prefers MP4, falls back to WebM, names itself", () => {
  assertEquals(clipMime((m) => m.startsWith("video/mp4")), "video/mp4;codecs=avc1.42E01F,mp4a.40.2");
  assertEquals(clipMime((m) => m === "video/webm"), "video/webm");
  assertEquals(clipMime(() => { throw new Error("x"); }), "");
  assertEquals(clipExt("video/mp4;codecs=avc1"), "mp4");
  assertEquals(clipExt("video/webm"), "webm");
  assertEquals(clipName(new Date(2026, 11, 2, 9, 5, 7), "video/mp4"), "shyp-20261202-090507.mp4");
  assertEquals(cropNineSixteen(1440, 3120), { sx: 0, sy: 280, sw: 1440, sh: 2560 });
  assertEquals(cropNineSixteen(1920, 1080), { sx: 656, sy: 0, sw: 608, sh: 1080 });
});
