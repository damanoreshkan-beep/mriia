import { assert, assertAlmostEquals, assertEquals } from "jsr:@std/assert@1.0.19";
import {
  MAX_DANCERS, PHRASE_BEATS, DANCE_CAST, DANCER_FLOATS, MIN_DANCER, clipBeats, clipTime, phraseMove, clampDancer,
  clampDancers, addDancer, setDancer, removeDancer, castOf, formation, turnToward, packDancers, castUrl, danceBeat, clampMoves, MAX_MOVES,
} from "../dance.js";
import { DEFAULT_MOVES as DANCE_MOVES, MOVES, createMoves } from "../moves.js";

const { moveUrl } = createMoves("/afterdark/");

Deno.test("dance: a clip's beats come from its length at 125 bpm, at least one", () => {
  assertEquals(clipBeats(3.84), 8);
  assertEquals(clipBeats(7.7), 16);
  assertEquals(clipBeats(0), 1);
});

Deno.test("dance: the clip time follows the beat clock and wraps on the clip's loop", () => {
  assertEquals(clipTime(4, 8, 0, 0), 0);
  assertAlmostEquals(clipTime(4, 8, 2, 0.5), 1.25);
  assertAlmostEquals(clipTime(4, 8, 10, 0.5), 1.25);
  assertAlmostEquals(clipTime(4, 8, -1, 0), 3.5);
  assert(clipTime(4, 8, 7, 0.999) < 4);
});

Deno.test("dance: the move holds for a phrase, changes on the next, and differs by character", () => {
  const a = phraseMove(DANCE_MOVES, 0, 0);
  for (let b = 0; b < PHRASE_BEATS; b++) assertEquals(phraseMove(DANCE_MOVES, b, 0), a);
  for (let p = 1; p < 40; p++) assert(phraseMove(DANCE_MOVES, p * PHRASE_BEATS, 0) !== phraseMove(DANCE_MOVES, (p - 1) * PHRASE_BEATS, 0), `phrase ${p}`);
  const salts = new Set(DANCE_CAST.map((_, i) => phraseMove(DANCE_MOVES, 0, i)));
  assert(salts.size > 1);
  assertEquals(phraseMove(["x"], 99, 3), "x");
  assertEquals(phraseMove([], 0, 0), null);
});

Deno.test("dance: a stored dancer is clamped, turned into -180..180, and the list holds a hundred unique", () => {
  const d = clampDancer({ id: "a", cast: "eve", h: 9, rot: 270, x: "zz" });
  assertEquals(d.h, 1);
  assertEquals(d.rot, -90);
  assert(Number.isFinite(d.x));
  assertEquals(clampDancer({ h: 0 }).h, MIN_DANCER);
  const many = Array.from({ length: 130 }, (_, i) => ({ id: `d${i % 120}`, cast: "kaya" }));
  assertEquals(clampDancers(many).length, MAX_DANCERS);
  assertEquals(clampDancers(null), []);
});

Deno.test("dance: adding fills the line-up up to a hundred, then stops; set, remove and the cast follow", () => {
  let list = [];
  for (let i = 0; i < MAX_DANCERS + 5; i++) list = addDancer(list, DANCE_CAST[i % 3].id);
  assertEquals(list.length, MAX_DANCERS);
  assertEquals(new Set(list.map((d) => d.id)).size, MAX_DANCERS);
  for (const d of list) assert(d.x + d.w / 2 >= 0 && d.x + d.w / 2 <= 1 && d.y + d.h <= 1, d.id);
  assertEquals(castOf(list), DANCE_CAST.slice(0, 3).map((c) => c.id));
  list = setDancer(list, "d1", { rot: 45, w: 0.2 });
  assertEquals(list[0].rot, 45);
  assertEquals(list[0].w, 0.2);
  assertEquals(removeDancer(list, "d1").length, MAX_DANCERS - 1);
});

Deno.test("dance: the line-up keeps the first row's five apart and the back rows smaller", () => {
  const row = [0, 1, 2, 3, 4].map((i) => formation(i));
  for (let i = 1; i < 5; i++) assert(row[i].x > row[i - 1].x + row[i - 1].w * 0.5, `col ${i}`);
  assert(formation(5).h < formation(0).h);
  assert(formation(5).y < formation(0).y);
});

Deno.test("dance: a turn points the dancer's head at the pointer", () => {
  assertAlmostEquals(turnToward(0, 0, 0, -1), 0);
  assertAlmostEquals(turnToward(0, 0, 1, 0), 90);
  assertAlmostEquals(turnToward(0, 0, -1, 0), -90);
});

Deno.test("dance: packing places each posed dancer in stage units and skips the unposed", () => {
  const out = new Float32Array(MAX_DANCERS * DANCER_FLOATS);
  const list = [clampDancer({ id: "a", cast: "eve", x: 0.25, y: 0.5, w: 0.5, h: 0.25, rot: 90, flip: true }), clampDancer({ id: "b", cast: "nope" })];
  const n = packDancers(out, list, { x: 0.25, y: 0, w: 0.5, h: 1 }, (c) => (c === "eve" ? 3 : -1));
  assertEquals(n, 1);
  assertAlmostEquals(out[0], 0.5);
  assertAlmostEquals(out[1], 0.625);
  assertAlmostEquals(out[2], 0.25);
  assertAlmostEquals(out[3], 0.25);
  assertAlmostEquals(out[4], Math.PI / 2, 1e-6);
  assertEquals(out[5], -1);
  assertEquals(out[6], 3);
});

Deno.test("dance: above 150 bpm the dancers count half time, below they keep the track's beat", () => {
  assertEquals(danceBeat(7, 0.5, 128), { index: 7, phase: 0.5 });
  assertEquals(danceBeat(7, 0.5, 160), { index: 3, phase: 0.75 });
  assertEquals(danceBeat(8, 0.5, 160), { index: 4, phase: 0.25 });
  assertEquals(danceBeat(-1, 0, 160), { index: -1, phase: 0.5 });
});

Deno.test("dance: bodies and curated moves come from afterdark's assets, served library moves from the farm's library", () => {
  assertEquals(castUrl("eve"), "/afterdark/assets/eve.glb");
  assertEquals(moveUrl(MOVES[0].id), `/afterdark/assets/move-${MOVES[0].id}.glb`);
  assertEquals(createMoves("https://x.test/a").moveUrl(MOVES[0].id), `https://x.test/a/assets/move-${MOVES[0].id}.glb`);
  assertEquals(moveUrl("122110901"), "/geo/mx/move/122110901.glb");
  assertEquals(moveUrl("109280901"), null);
  assertEquals(moveUrl("../x"), null);
});

Deno.test("dance: the chosen moves keep only moves with a clip, once each; none chosen is the starred set", () => {
  assertEquals(clampMoves(["108850901", "108850901", "nope", 7, "109280901", "122110901"]), ["108850901", "122110901"]);
  assertEquals(clampMoves(["109280901"]), DANCE_MOVES);
  assertEquals(clampMoves([]), DANCE_MOVES);
  assertEquals(clampMoves("x"), DANCE_MOVES);
  assert(clampMoves([...MOVES.map((m) => m.id), "122110901"]).length <= MAX_MOVES);
});
