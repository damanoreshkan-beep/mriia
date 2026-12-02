import { assert, assertAlmostEquals, assertEquals } from "jsr:@std/assert@1";
import {
  BAR, BEAT, BPM, CLIP_MAX, PARTS, STEP, STEPS, clipExt, clipMime, clipName, combLayout, compose, cropNineSixteen, degree, driveCurve,
  euclid, foldTail, hallImpulse, hitLevel, inKey, logBands, loopOffset, midiHz, nextBar, nextBeat, nextStep, partIndex, pump, rng,
  signature, triad,
} from "../shyp.js";

Deno.test("shyp: the grid is 161.5 BPM in sixteenths", () => {
  assertEquals(BPM, 161.5);
  assertAlmostEquals(BEAT, 60 / 161.5, 1e-12);
  assertAlmostEquals(BAR, 4 * BEAT, 1e-12);
  assertAlmostEquals(STEP * STEPS, BAR, 1e-12);
  assertEquals(CLIP_MAX, 60);
});

Deno.test("shyp: thirteen parts, unique ids and cells, every loop divides four bars", () => {
  assertEquals(PARTS.length, 13);
  assertEquals(new Set(PARTS.map((p) => p.id)).size, 13);
  assertEquals(new Set(PARTS.map((p) => `${p.q},${p.r}`)).size, 13);
  assertEquals(PARTS[0].id, "kick");
  assertEquals([PARTS[0].q, PARTS[0].r], [0, 0]);
  for (const p of PARTS) assert(4 % p.bars === 0, p.id);
  for (const p of PARTS.slice(1, 7)) assertEquals(Math.max(Math.abs(p.q), Math.abs(p.r), Math.abs(-p.q - p.r)), 1, p.id);
  for (const p of PARTS.slice(7)) assertEquals(Math.max(Math.abs(p.q), Math.abs(p.r), Math.abs(-p.q - p.r)), 2, p.id);
  assertEquals(partIndex("chant"), 10);
  assertEquals(partIndex("nope"), -1);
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
  assertAlmostEquals(midiHz(31), 48.999, 1e-3);
  assertEquals(degree(31, 0), 31);
  assertEquals(degree(31, 2), 34);
  assertEquals(degree(31, 7), 43);
  assertEquals(degree(31, -1), 29);
  assertEquals(degree(31, 6, true), 42);
  assertEquals(triad(31, 0), [31, 34, 38]);
  assertEquals(triad(31, 4), [38, 42, 45]);
  assert(inKey(31, 42));
  assert(!inKey(31, 32));
  assertEquals(euclid(5, 16).length, 5);
  assertEquals(euclid(4, 16), [0, 4, 8, 12]);
});

Deno.test("shyp: compose is deterministic, in key, on the grid and inside each loop", () => {
  assertEquals(JSON.stringify(compose(7)), JSON.stringify(compose(7)));
  const keys = new Set();
  for (let seed = 1; seed < 60; seed++) {
    const c = compose(seed);
    keys.add(c.key);
    assert(c.root >= 24 && c.root < 36);
    assertAlmostEquals(midiHz(c.root), midiHz(c.root), 0);
    assert(midiHz(c.root) > 32 && midiHz(c.root) < 62, `kick root ${midiHz(c.root)}`);
    assertEquals(c.prog.length, 4);
    for (const p of PARTS) {
      const evs = c.parts[p.id];
      assert(Array.isArray(evs) && evs.length > 0, `${seed} ${p.id} empty`);
      for (const e of evs) {
        assert(Number.isInteger(e.step) && e.step >= 0 && e.step < p.bars * STEPS, `${seed} ${p.id} step ${e.step}`);
        assert(e.len >= 1 && e.vel > 0 && e.vel <= 1, `${seed} ${p.id} len/vel`);
        if (e.midi && p.id !== "riser") assert(inKey(c.root, e.midi), `${seed} ${p.id} midi ${e.midi} off key ${c.key}`);
      }
    }
    assertEquals(c.parts.kick.map((e) => e.step), [0, 4, 8, 12]);
    for (const e of c.parts.lead) assert(e.midi >= c.root + 36 && e.midi <= c.root + 55);
    for (const e of c.parts.bass) assert([2, 6, 10, 14].includes(e.step % 16));
  }
  assert(keys.size >= 5, `keys ${[...keys]}`);
  assert(compose(1).parts.screech.join() !== compose(2).parts.screech.join() || compose(1).key !== compose(2).key);
});

Deno.test("shyp: the roll accelerates into the drop", () => {
  const roll = compose(3).parts.roll;
  const gaps = roll.slice(1).map((e, i) => e.step - roll[i].step);
  assertEquals(gaps[0], 4);
  assertEquals(gaps[gaps.length - 1], 1);
  for (let i = 1; i < gaps.length; i++) assert(gaps[i] <= gaps[i - 1]);
  assert(roll[roll.length - 1].vel > roll[0].vel);
});

Deno.test("shyp: loop offsets keep a late start on the grid", () => {
  const loop = 4 * BAR;
  assertAlmostEquals(loopOffset(10, 10, loop), 0, 1e-12);
  assertAlmostEquals(loopOffset(10 + loop + BEAT, 10, loop), BEAT, 1e-9);
  assertAlmostEquals(loopOffset(9, 10, loop), loop - 1, 1e-9);
});

Deno.test("shyp: quantise to the next beat, step and bar", () => {
  const t0 = 2;
  assertAlmostEquals(nextBeat(2, t0, 0), 2, 1e-12);
  assertAlmostEquals(nextBeat(2.01, t0, 0), 2 + BEAT, 1e-12);
  assertAlmostEquals(nextBeat(1, t0, 0), 2, 1e-12);
  const s = nextStep(2 + STEP * 3.2, t0, 0);
  assertAlmostEquals(s, 2 + STEP * 4, 1e-12);
  assertAlmostEquals(nextBar(2 + BAR * 0.5, t0, 0), 2 + BAR, 1e-12);
  assert(nextBeat(2 + BEAT - 0.01, t0, 0.03) > 2 + BEAT);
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

Deno.test("shyp: the comb fits the band, centred, cells never overlap", () => {
  for (const [w, h] of [[390, 760], [412, 915], [360, 640], [820, 1180], [1280, 720]]) {
    const L = combLayout(w, h);
    assertEquals(L.cells.length, 13);
    assertAlmostEquals(L.cells[0].x, w / 2, 1e-9);
    for (const c of L.cells) {
      assert(c.x - L.s * 0.87 >= -1e-6 && c.x + L.s * 0.87 <= w + 1e-6, `x ${w}x${h}`);
      assert(c.y - L.s >= h * 0.36 - 1e-6 && c.y + L.s <= h * 0.86 + 1e-6, `y ${w}x${h}`);
    }
    for (let i = 0; i < 13; i++) for (let j = i + 1; j < 13; j++) {
      const d = Math.hypot(L.cells[i].x - L.cells[j].x, L.cells[i].y - L.cells[j].y);
      assert(d >= L.s * Math.sqrt(3) - 1e-6, `overlap ${i} ${j}`);
    }
  }
});

Deno.test("shyp: signature is a normalised peak envelope", () => {
  const d = new Float32Array(1000);
  for (let i = 0; i < 1000; i++) d[i] = Math.sin(i) * (i < 500 ? 1 : 0.25);
  const s = signature(d, 10);
  assertEquals(s.length, 10);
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

Deno.test("shyp: curves, hall, tail fold and pump", () => {
  const c = driveCurve(6, 101);
  assertAlmostEquals(c[0], -1, 1e-9);
  assertAlmostEquals(c[100], 1, 1e-9);
  assertAlmostEquals(c[50], 0, 1e-9);
  const [l, r] = hallImpulse(8000, 1, 3);
  assertEquals(l.length, 8000);
  assert(l.join() !== r.join());
  const rms = (a, b) => Math.sqrt(l.slice(a, b).reduce((s, v) => s + v * v, 0) / (b - a));
  assert(rms(200, 1200) > rms(6800, 7800) * 3);
  const f = foldTail(new Float32Array([1, 2, 3, 4, 10, 20]), 4);
  assertEquals(Array.from(f), [11, 22, 3, 4]);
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
