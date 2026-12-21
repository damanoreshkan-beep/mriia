import { assert, assertEquals } from "jsr:@std/assert@1.0.19";
import { FAMILIES, PHRASE, PALETTE_EVERY, FADE_BEATS, ZOOM_PER_BEAT, r3, nextFamily, look, createScore, stepScore, lunge, clampStations, stationIn, GATE_STATIONS, MAX_STATIONS, GRADE, GRADE_RANGE, clampGrade, hueWidth, gradeVec, packGrade, VISUALS, EVERY, RULES, clampRules, poolOf, setRules, visualIndex, DASH, DIVS, MAX_IMG, MIN_SIDE, clampDash, shownLayers, listedLayers, picks, togglePick, addImage, removeLayer, setLayer, raise, moveRect, resizeRect, stageRect, packLayers, ringAngle, hueSpan, setHueSpan, dragHueEnd, rotateHue, tintGains, tintOf, toUnit, fromUnit, PALETTES, applyPalette, paletteOf } from "../takt.js";
import { addDancer } from "../dance.js";

Deno.test("takt: the edge's station list keeps only playable rows; an unknown id falls back to the first, an empty list to null", () => {
  const list = clampStations([
    { id: "phonk", name: "Phonk", genre: "gPhonk", credit: "", logo: "/takt/assets/st-phonk.webp", url: "https://phonk.stream.laut.fm/phonk" },
    { id: "plain", name: "Plain", url: "http://plain.example/live" },
    { id: "", name: "No id", url: "https://x.example/" },
    { id: "bare", name: "Bare", url: "https://bare.example/live", logo: 7 },
    null,
  ]);
  assertEquals(list.map((s) => s.id), ["phonk", "bare"]);
  assertEquals(list[0].credit, "Phonk");
  assertEquals(list[1].logo, null);
  assertEquals(list[1].genre, "");
  assertEquals(clampStations({ stations: [] }), []);
  assertEquals(clampStations(Array.from({ length: 99 }, (_, i) => ({ id: `s${i}`, name: "S", url: "https://s.example/" }))).length, MAX_STATIONS);
  assertEquals(stationIn(list, "bare").id, "bare");
  assertEquals(stationIn(list, "nope").id, "phonk");
  assertEquals(stationIn([], "phonk"), null);
  assert(GATE_STATIONS.length >= 2 && GATE_STATIONS.every((s) => s.url.startsWith("https://")));
});

Deno.test("takt: the neutral grade leaves the field as it was", () => {
  assertEquals(gradeVec(GRADE), [0, 1, 1, 1, 1, 1, 1, 1, 1]);
  assertEquals(clampGrade({}), GRADE);
  for (const [k, [lo, hi]] of Object.entries(GRADE_RANGE)) assert(GRADE[k] >= lo && GRADE[k] <= hi, k);
});

Deno.test("takt: the grade clamps and ignores junk", () => {
  const g = clampGrade({ sat: 9, gamma: 0, r: -1, hueTo: "x", b: NaN });
  assertEquals([g.sat, g.gamma, g.r, g.hueTo, g.b], [2, 0.2, 0, 360, 1]);
});

Deno.test("takt: the hue range wraps past 360 and a single hue has no width", () => {
  assertEquals(hueWidth(0, 360), 1);
  assertEquals(hueWidth(300, 60), 120 / 360);
  assertEquals(hueWidth(90, 90), 0);
  assertEquals(hueWidth(180, 270), 0.25);
});

Deno.test("takt: the grade packs into the free tail of points without touching the score", () => {
  const p = new Float32Array(32).fill(7);
  packGrade(p, { ...GRADE, hueFrom: 180, hueTo: 270, contrast: 1.5, gamma: 2, r: 0.5 });
  assertEquals(Array.from(p.slice(0, 23)), new Array(23).fill(7));
  assertEquals(Array.from(p.slice(23)), [1.5, 0.5, 0.25, 1, 1, 2, 0.5, 1, 1]);
  const s = createScore(0.42);
  const out = stepScore(s, { beatIndex: 0, beatPhase: 0, dt: 1 / 60 });
  assertEquals(out.points.length, 32);
  assertEquals(out.points.slice(23), new Array(9).fill(0));
});

const FR = 60, BPM = 128;
function run(s, beats, energy = () => 0.3, from = 0) {
  const spb = 60 / BPM, dt = 1 / FR;
  let out = null, t = from * spb;
  const end = (from + beats) * spb;
  while (t < end) {
    const b = t / spb, beatIndex = Math.floor(b);
    out = stepScore(s, { beatIndex, beatPhase: b - beatIndex, bpm: BPM, energy: energy(beatIndex), pulse: 0, dt });
    t += dt;
  }
  return out;
}

Deno.test("r3: every coordinate in [0,1), consecutive points far apart, deterministic", () => {
  let minGap = 1;
  for (let n = 0; n < 500; n++) {
    const p = r3(n, 0.3), q = r3(n + 1, 0.3);
    for (const x of p) assert(x >= 0 && x < 1);
    minGap = Math.min(minGap, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
  }
  assert(minGap > 0.2, `consecutive points too close: ${minGap}`);
  assertEquals(r3(7, 0.5), r3(7, 0.5));
});

Deno.test("nextFamily: never the current one, every family reachable, prefers contrast", () => {
  for (let cur = 0; cur < FAMILIES; cur++) {
    const seen = new Set();
    for (let i = 0; i < 200; i++) { const f = nextFamily(cur, -1, (i + 0.5) / 200); assert(f !== cur); seen.add(f); }
    assertEquals(seen.size, FAMILIES - 1);
  }
  assertEquals(nextFamily(0, -1, 0.0), 1);
  let other = 0;
  for (let i = 0; i < 400; i++) if (VISUALS[nextFamily(0, -1, (i + 0.5) / 400)].kind !== VISUALS[0].kind) other++;
  assert(other / 400 > 0.85, `contrast share ${other / 400}`);
});

Deno.test("visuals: ten, unique ids, the pool limits the next family, a pool of one keeps it", () => {
  assertEquals(FAMILIES, 10);
  assertEquals(new Set(VISUALS.map((v) => v.id)).size, 10);
  const pool = [2, 5, 7];
  for (let i = 0; i < 100; i++) assert(pool.includes(nextFamily(5, -1, (i + 0.5) / 100, pool)) && nextFamily(5, -1, (i + 0.5) / 100, pool) !== 5);
  assertEquals(nextFamily(4, -1, 0.3, [4]), 4);
});

Deno.test("visual rules: clamped, a mix needs two, one mode is a pool of one", () => {
  assertEquals(clampRules({}), RULES);
  assertEquals(clampRules({ mode: "x", pool: ["burst"], one: "nope", every: 5 }), RULES);
  assertEquals(clampRules({ pool: ["comb", "flow", "nope"] }).pool, ["flow", "comb"]);
  assertEquals(EVERY.map((e) => clampRules({ every: e }).every), EVERY);
  assertEquals(poolOf({ mode: "one", one: "lasers" }), [visualIndex("lasers")]);
  assertEquals(poolOf({ pool: ["scope", "bars"] }), [6, 7]);
});

Deno.test("visual rules: the score starts in the pool, leaves a family taken out on the next beat, phrases follow every", () => {
  const s = createScore(0.2, { mode: "one", one: "burst" });
  assertEquals(s.a.family, visualIndex("burst"));
  run(s, 40);
  assertEquals(s.a.family, visualIndex("burst"));
  setRules(s, { pool: ["scope", "bars"] });
  run(s, 1 + FADE_BEATS + 0.5, undefined, 40);
  assert([6, 7].includes(s.a.family), `family ${s.a.family}`);
  const e = createScore(0.6, { every: 8 });
  run(e, 8);
  run(e, 1, undefined, 8);
  assertEquals(e.phrases, 1);
});

Deno.test("look: parameters inside the shader's ranges", () => {
  for (let n = 0; n < 100; n++) {
    const l = look(n, 0.42, n % FAMILIES);
    assert(l.scale >= 1 && l.scale <= 4 && l.warp >= 0.3 && l.warp <= 1.5);
    assert(l.sym >= 3 && l.sym <= 8 && l.quant >= 2 && l.quant <= 7);
    assert(l.hue >= 0 && l.hue < 1 && l.sat >= 0.45 && l.contrast >= 0.8);
    assert(l.spin === 1 || l.spin === -1);
  }
});

Deno.test("phrase: a new family starts a crossfade at beat 32 and lands within 4 beats", () => {
  const s = createScore(0.2), fam = s.a.family;
  let out = run(s, PHRASE);
  assertEquals(s.phrases, 0);
  out = run(s, 1, undefined, PHRASE);
  assertEquals(s.phrases, 1);
  assert(s.b && s.b.family !== fam, "no fresh family B");
  assert(out.mix > 0 && out.mix < 1, `mix mid-fade: ${out.mix}`);
  assert(out.ink[0] === fam && out.ink[1] === s.b.family);
  out = run(s, FADE_BEATS, undefined, PHRASE + 1);
  assertEquals(s.b, null);
  assertEquals(out.mix, 0);
  assert(out.ink[0] !== fam, "A did not become the new family");
});

Deno.test("palette: hue jumps every 16 beats, drifts a little every bar, eased in the output", () => {
  const s = createScore(0.9);
  run(s, 4);
  const h0 = s.a.hue;
  run(s, 1, undefined, 4);
  const drift = Math.abs(s.a.hue - h0);
  assert(drift > 0.005 && drift < 0.05, `bar drift ${drift}`);
  run(s, PALETTE_EVERY - 5, undefined, 5);
  const hBefore = s.a.hue;
  run(s, 1, undefined, PALETTE_EVERY);
  const jump = Math.abs(((s.a.hue - hBefore + 1.5) % 1) - 0.5);
  assert(jump > 0.1, `palette jump ${jump}`);
  const out = run(s, 0.05, undefined, PALETTE_EVERY + 1);
  assert(Math.abs(out.points[4] - s.a.hue) > 0.01, "hue is not eased");
});

Deno.test("drop: a loud bar after two quiet bars cuts hard — new family, flash, phrase re-anchored", () => {
  const s = createScore(0.5);
  const energy = (b) => (b < 32 ? 0.4 : b < 44 ? 0.05 : 0.6);
  run(s, 44, energy);
  assert(s.lull >= 2, `lull ${s.lull}`);
  const before = s.a.family;
  const out = run(s, 5, energy, 44);
  assertEquals(s.cuts, 1);
  assert(s.a.family !== before && s.b === null && out.mix === 0);
  assertEquals(s.phraseAt, 48);
  assert(out.ink[3] > 0, "no flash");
  run(s, 4, energy, 49);
  assert(s.flash < 0.01, "flash did not decay");
});

Deno.test("lunge: starts fast, lands at 1, never overshoots", () => {
  assertEquals(lunge(0), 0); assertEquals(lunge(1), 1);
  assert(lunge(0.25) > 0.55 && lunge(0.5) > 0.85 && lunge(1.5) === 1 && lunge(-1) === 0);
});

Deno.test("steady music: no cut, zoom lunges one step per beat, same seed = same score", () => {
  const a = createScore(0.33), b = createScore(0.33);
  const oa = run(a, 40, () => 0.35), ob = run(b, 40, () => 0.35);
  assertEquals(a.cuts, 0);
  assert(Math.abs(a.zoom - 40 * ZOOM_PER_BEAT) < 0.3, `zoom ${a.zoom}`);
  assertEquals(oa.points, ob.points);
  assertEquals(oa.ink, ob.ink);
});

Deno.test("dash: the default is one rotating full-screen layer; junk is clamped; the auto layer always exists", () => {
  assertEquals(clampDash({}), DASH);
  const d = clampDash({ mode: "pick", layers: [{ kind: "vis", fam: "nope", op: 7, div: 3, w: 0.01 }, { id: "img-1", kind: "img", x: 5 }] });
  assertEquals(d.layers[0].id, "auto");
  assertEquals(d.layers[1], { ...d.layers[1], fam: "flow", op: 1, div: 1, w: MIN_SIDE });
  assertEquals(d.layers[2].x, 1 - d.layers[2].w);
  assertEquals(shownLayers(clampDash({ layers: [{ kind: "vis", fam: "comb" }] })).map((l) => l.id), ["auto"]);
});

Deno.test("dash: manual choice picks up to four visuals, stacked under the pictures; a second tap removes", () => {
  let d = { ...DASH, mode: "pick" };
  d = addImage(d, "img-a", 1);
  for (const f of ["burst", "scope", "comb", "bars", "lasers"]) d = togglePick(d, f);
  assertEquals(picks(d), ["burst", "scope", "comb", "bars"]);
  assertEquals(shownLayers(d).map((l) => l.id), ["vis-burst", "vis-scope", "vis-comb", "vis-bars", "img-a"]);
  d = togglePick(d, "scope");
  assertEquals(picks(d), ["burst", "comb", "bars"]);
});

Deno.test("dash: pictures fit the frame by aspect, three at most; z-order skips layers of the other mode", () => {
  let d = clampDash({});
  d = addImage(d, "img-a", 1);
  const a = d.layers.at(-1);
  assert(Math.abs((a.w * 9) / (a.h * 16) - 1) < 1e-9, "square picture is not square on screen");
  d = addImage(addImage(addImage(d, "img-b", 2), "img-c", 0.5), "img-d", 1);
  assertEquals(d.layers.filter((l) => l.kind === "img").length, MAX_IMG);
  d = togglePick({ ...d, mode: "pick" }, "comb");
  d = { ...d, mode: "mix" };
  assertEquals(listedLayers(d).map((l) => l.id), ["auto", "img-a", "img-b", "img-c"]);
  const up = raise(d, "auto", 1);
  assertEquals(listedLayers(up).map((l) => l.id), ["img-a", "auto", "img-b", "img-c"]);
  assertEquals(raise(d, "img-c", 1), d);
  assertEquals(removeLayer(d, "auto"), d);
  assertEquals(listedLayers(removeLayer(d, "img-b")).map((l) => l.id), ["auto", "img-a", "img-c"]);
});

Deno.test("dash: move and resize stay inside the clip frame and above the minimum side", () => {
  const l = { x: 0.1, y: 0.1, w: 0.5, h: 0.5 };
  assertEquals(moveRect(l, 1, -1), { x: 0.5, y: 0 });
  const r = resizeRect(l, "tl", 0.9, 0.9);
  assert(Math.abs(r.w - MIN_SIDE) < 1e-9 && Math.abs(r.x + r.w - 0.6) < 1e-9);
  assertEquals(resizeRect(l, "br", 2, 2), { x: 0.1, y: 0.1, w: 0.9, h: 0.9 });
  assertEquals(stageRect({ ...l, full: false }, { x: 0, y: 0.25, w: 1, h: 0.5 }), [0.1, 0.3, 0.6, 0.55]);
  assertEquals(stageRect({ ...l, full: true }, { x: 0, y: 0.25, w: 1, h: 0.5 }), [0, 0, 1, 1]);
});

Deno.test("dash: packed layers decode back — kind, family, rect, opacity, beat division, pictures without a slot skipped", () => {
  let d = togglePick({ ...DASH, mode: "pick" }, "lasers");
  d = setLayer(d, "vis-lasers", { op: 0.5, div: 2, react: 0.25, full: false, x: 0.25, y: 0.5, w: 0.5, h: 0.25 });
  d = addImage(addImage(d, "img-a", 2), "img-b", 1);
  const out = new Uint8Array(256);
  const n = packLayers(out, d, { x: 0, y: 0, w: 1, h: 1 }, (id) => (id === "img-a" ? 1 : -1));
  assertEquals(n, 2);
  assertEquals(out[255], 2);
  const r16 = (i) => (out[i] + out[i + 1] * 256) / 65535;
  assertEquals([out[0], out[1], out[10], out[11], out[12]], [1, visualIndex("lasers"), 128, DIVS.indexOf(2), 64]);
  assert(Math.abs(r16(2) - 0.25) < 1e-4 && Math.abs(r16(4) - 0.5) < 1e-4 && Math.abs(r16(6) - 0.75) < 1e-4 && Math.abs(r16(8) - 0.75) < 1e-4);
  assertEquals([out[16], out[17]], [2, 1]);
  assert(Math.abs(r16(30) * 10 - 2) < 1e-3);
  assertEquals(packLayers(out, DASH, { x: 0, y: 0, w: 1, h: 1 }), 1);
  assertEquals(out[1], 255);
});

Deno.test("takt colour: the hue ring keeps its window when rotated, drags one end, and wraps through red", () => {
  assertEquals(Math.round(ringAngle(0, -1)), 0);
  assertEquals(Math.round(ringAngle(1, 0)), 90);
  const g = setHueSpan(GRADE, 70, 40);
  assertEquals([g.hueFrom, g.hueTo], [70, 110]);
  const r = rotateHue(g, 300);
  assertEquals([r.hueFrom, r.hueTo], [10, 50]);
  assertEquals(Math.round(hueSpan(rotateHue(g, 290)).width), 40);
  const d = dragHueEnd(g, "to", 200);
  assertEquals([d.hueFrom, d.hueTo], [70, 200]);
  const f = dragHueEnd(g, "from", 340);
  assertEquals([f.hueFrom, f.hueTo, Math.round(hueSpan(f).width)], [340, 110, 130]);
  assertEquals([setHueSpan(g, 50, 360).hueFrom, setHueSpan(g, 50, 360).hueTo], [0, 360]);
  assertEquals(rotateHue(GRADE, 90).hueTo, 360);
});

Deno.test("takt colour: the tint puck round-trips through the three gains and rests at 1,1,1", () => {
  assertEquals(tintGains(0, 0), { r: 1, g: 1, b: 1 });
  const red = tintGains(0, 1);
  assert(red.r > 1.5 && red.g < 1 && red.b < 1);
  const t = tintOf(tintGains(200, 0.7));
  assert(Math.abs(t.angle - 200) < 1e-6 && Math.abs(t.amount - 0.7) < 1e-6);
  assertEquals(tintOf(GRADE).amount, 0);
});

Deno.test("takt colour: faders map linear and logarithmic ranges with 1 at the expected spot", () => {
  assertEquals(fromUnit(0.5, GRADE_RANGE.contrast), 1);
  assertEquals(toUnit(1, GRADE_RANGE.bright), 0.5);
  const t = toUnit(1, GRADE_RANGE.gamma, true);
  assert(Math.abs(fromUnit(t, GRADE_RANGE.gamma, true) - 1) < 1e-9);
  assertEquals(fromUnit(2, GRADE_RANGE.sat), 2);
});

Deno.test("takt colour: a palette sets the window and saturation, and is recognised back", () => {
  assertEquals(PALETTES.length, 6);
  const g = applyPalette({ ...GRADE, contrast: 1.4 }, PALETTES[0]);
  assertEquals([g.hueFrom, g.hueTo, g.sat, g.contrast], [70, 110, 1.2, 1.4]);
  assertEquals(paletteOf(g), "acid");
  assertEquals(paletteOf(GRADE), "full");
  assertEquals(paletteOf({ ...GRADE, sat: 0.5 }), "");
});

Deno.test("takt dancers: the dance layer comes with the first dancer, goes with the last, and packs as kind 3 over the stage", () => {
  assertEquals(clampDash({}).dancers, []);
  assertEquals(clampDash({}).look, "paper");
  assert(!clampDash({}).layers.some((l) => l.kind === "dance"));
  const one = clampDash({ ...DASH, dancers: addDancer([], "eve"), look: "shadow" });
  assertEquals(one.look, "shadow");
  assertEquals(one.layers.filter((l) => l.kind === "dance").length, 1);
  assert(listedLayers(one).some((l) => l.id === "dance"));
  assert(listedLayers(clampDash({ ...one, mode: "pick" })).some((l) => l.id === "dance"));
  const out = new Uint8Array(256);
  const n = packLayers(out, one, { x: 0.2, y: 0, w: 0.6, h: 1 });
  assertEquals(n, 2);
  assertEquals(out[16], 3);
  assertEquals([out[18] | (out[19] << 8), out[22] | (out[23] << 8)], [0, 65535]);
  assert(!clampDash({ ...one, dancers: [] }).layers.some((l) => l.kind === "dance"));
  assertEquals(clampDash({ ...one, look: "neon" }).look, "paper");
});
