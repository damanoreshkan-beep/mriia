/**
 * # dancestage — a board of dancers drawn into one transparent canvas, cheaply
 *
 * Every dancer of one character shows the same pose, so a frame poses each distinct character once: three.js
 * renders those K poses into tiles of an offscreen atlas (the depth squashed toward the plane, lit from the side,
 * so a body reads as cut paper in relief — or flat black for shadows), then one instanced draw places every dancer's
 * sprite with its place, size, turn and mirror. The canvas is handed out as a GlStage tile sheet, so a field shader
 * composites it once per pixel and a clip records it.
 * @module
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { castUrl, clipBeats, clipTime, phraseMove, danceBeat, packDancers, MAX_DANCERS, DANCER_FLOATS, TILE_ASPECT, PHRASE_BEATS } from "./dance.js";
import { DEFAULT_MOVES, createMoves } from "./moves.js";

const { moveUrl } = createMoves("/afterdark/");

const DRACO_PATH = "https://www.gstatic.com/draco/versioned/decoders/1.5.7/";
const TILE_H = 256, TILE_W = TILE_H * TILE_ASPECT, COLS = 8, ROWS = 2, TILES = COLS * ROWS;
const BODY_H = 1.7, FRAME_H = 2.0, RELIEF = 0.3, LONG_SIDE = 1280;

const SPRITE_VERT = `
attribute vec4 iA; attribute vec4 iB;
uniform vec2 uRes;
varying vec2 vT; varying vec2 vL;
void main(){
  vec2 c = position.xy;
  vec2 px = vec2(c.x * iA.z * uRes.x, -c.y * iA.w * uRes.y);
  float s = sin(iB.x), k = cos(iB.x);
  px = vec2(px.x * k - px.y * s, px.x * s + px.y * k);
  vec2 p = iA.xy + px / uRes;
  vL = vec2(c.x * iB.y + 0.5, c.y + 0.5);
  float tile = iB.z;
  vT = vec2((mod(tile, ${COLS}.0) + vL.x) / ${COLS}.0, (floor(tile / ${COLS}.0) + vL.y) / ${ROWS}.0);
  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
}`;
const SPRITE_FRAG = `
precision highp float;
uniform sampler2D uAtlas; uniform float uPaper;
varying vec2 vT; varying vec2 vL;
void main(){
  if (vL.x < 0.0 || vL.x > 1.0 || vL.y < 0.0 || vL.y > 1.0) discard;
  vec4 t = texture2D(uAtlas, vT);
  float drop = texture2D(uAtlas, vT + vec2(-0.012 / ${COLS}.0, 0.02 / ${ROWS}.0)).a * 0.45 * uPaper;
  float a = max(t.a, drop);
  if (a < 0.004) discard;
  vec3 col = t.a > 0.0 ? t.rgb / max(t.a, 1e-3) : vec3(0.0);
  gl_FragColor = vec4(mix(vec3(0.0), col, t.a / a), a);
  #include <colorspace_fragment>
}`;

/**
 * Starts a dance stage. `getEnv()` returns takt's beat `{ bpm, beatPhase, beatIndex }`, `getBoard()` the dancers
 * and look `{ dancers, look, frame }` (frame = the clip frame on the stage, 0..1); `glbOf(cast)` names a
 * character's GLB (default: the bundled ones), null while unknown; `onSheet(sheet)` hears each new
 * tile sheet, the first and every one after a resize. Returns `{ sheet, ready, dispose }`:
 * `sheet()` is the current GlStage tile sheet (a new one after a resize), `ready(cast)` whether a character is posed.
 */
export function createDanceStage({ getEnv, getBoard, glbOf = castUrl, onSheet = () => {}, onStatus = () => {} }) {
  const canvas = document.createElement("canvas");
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true, powerPreference: "low-power" });
  } catch (e) {
    onStatus("failed", String(e?.message || e).slice(0, 80));
    return { sheet: () => null, ready: () => false, dispose() {} };
  }
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.autoClear = false;

  const atlas = new THREE.WebGLRenderTarget(TILE_W * COLS, TILE_H * ROWS, { samples: 4 });
  const pose = new THREE.Scene();
  const poseCam = new THREE.OrthographicCamera(-FRAME_H * TILE_ASPECT / 2, FRAME_H * TILE_ASPECT / 2, FRAME_H, 0, -10, 10);
  poseCam.position.set(0, 0, 5);
  const side = new THREE.DirectionalLight(0xffffff, 3.2); side.position.set(-3, 2.2, 1.4); pose.add(side);
  const fill = new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 0.55); pose.add(fill);
  const paperMat = new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.95, metalness: 0 });
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x050505 });

  const spriteGeo = new THREE.PlaneGeometry(1, 1);
  const iA = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DANCERS * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const iB = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DANCERS * 4), 4).setUsage(THREE.DynamicDrawUsage);
  spriteGeo.setAttribute("iA", iA); spriteGeo.setAttribute("iB", iB);
  const spriteMat = new THREE.ShaderMaterial({
    uniforms: { uAtlas: { value: atlas.texture }, uRes: { value: new THREE.Vector2(1, 1) }, uPaper: { value: 1 } },
    vertexShader: SPRITE_VERT, fragmentShader: SPRITE_FRAG, transparent: true, depthTest: false, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const sprites = new THREE.InstancedMesh(spriteGeo, spriteMat, MAX_DANCERS);
  sprites.frustumCulled = false; sprites.count = 0;
  const board = new THREE.Scene(); board.add(sprites);
  const boardCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const draco = new DRACOLoader().setDecoderPath(DRACO_PATH);
  const loader = new GLTFLoader().setDRACOLoader(draco);
  const hipsOf = (obj) => { let h = null; obj.traverse((o) => { if (!h && /hips$/i.test(o.name)) h = o; }); return h ? { y: h.position.y, prefix: h.name.replace(/hips$/i, "") } : { y: 0, prefix: "" }; };

  const moves = new Map(), loadingMoves = new Set(), failedMoves = new Set();
  const loadMove = (id) => {
    if (!id || moves.has(id) || loadingMoves.has(id) || failedMoves.has(id)) return;
    const url = moveUrl(id);
    if (!url) { failedMoves.add(id); return; }
    loadingMoves.add(id);
    loader.loadAsync(url).then((g) => {
      const clip = g.animations[0];
      if (!dead && clip) moves.set(id, { clip, hips: hipsOf(g.scene), beats: clipBeats(clip.duration) });
      else failedMoves.add(id);
    }).catch(() => failedMoves.add(id)).finally(() => loadingMoves.delete(id));
  };
  const choose = (chosen, beatIndex, salt, current) => {
    const want = phraseMove(chosen, beatIndex, salt);
    loadMove(want);
    loadMove(phraseMove(chosen, beatIndex + PHRASE_BEATS, salt));
    if (moves.has(want)) return want;
    if (current && moves.has(current)) return current;
    return chosen.find((m) => moves.has(m)) || [...moves.keys()][0] || null;
  };

  const fitClip = (src, cast) => {
    const c = src.clip.clone(), rename = src.hips.prefix !== cast.hips.prefix;
    const r = src.hips.y && cast.hips.y ? cast.hips.y / src.hips.y : 1;
    for (const t of c.tracks) {
      if (rename && t.name.startsWith(src.hips.prefix)) t.name = cast.hips.prefix + t.name.slice(src.hips.prefix.length);
      if (/hips\.position$/i.test(t.name)) {
        const x0 = t.values[0], z0 = t.values[2];
        for (let i = 0; i < t.values.length; i += 3) { t.values[i] = x0; t.values[i + 1] *= r; t.values[i + 2] = z0; }
      }
    }
    return c;
  };

  const casts = new Map();
  const loadCast = (id) => {
    if (casts.has(id)) return;
    const e = { root: null, mixer: null, hips: null, actions: new Map(), move: null, tile: -1 };
    casts.set(id, e);
    const url = glbOf(id);
    if (!url) { casts.delete(id); return; }
    loader.loadAsync(url).then((g) => {
      if (dead || casts.get(id) !== e) return;
      const root = g.scene;
      let box = new THREE.Box3().setFromObject(root);
      root.scale.setScalar(BODY_H / (box.getSize(new THREE.Vector3()).y || BODY_H));
      box = new THREE.Box3().setFromObject(root);
      root.position.set(-(box.min.x + box.max.x) / 2, -box.min.y + 0.05, 0);
      root.scale.z *= RELIEF;
      root.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.userData.own = o.material; } });
      root.visible = false;
      pose.add(root);
      e.root = root; e.mixer = new THREE.AnimationMixer(root); e.hips = hipsOf(root);
      onStatus("ready", id);
    }).catch((err) => onStatus("failed", `${id}: ${String(err?.message || err).slice(0, 80)}`));
  };

  const dropCast = (id) => {
    const e = casts.get(id);
    if (e?.root) { pose.remove(e.root); e.root.traverse((o) => { if (o.isMesh) { o.geometry?.dispose(); for (const m of [].concat(o.userData.own || [])) m.dispose?.(); } }); }
    casts.delete(id);
  };

  let look = "", dirty = false, sheetObj = null, w = 0, h = 0;
  const setLook = (l) => {
    if (l === look) return;
    look = l;
    const mat = look === "shadow" ? shadowMat : paperMat;
    for (const e of casts.values()) e.root?.traverse((o) => { if (o.isMesh) o.material = mat; });
    spriteMat.uniforms.uPaper.value = look === "shadow" ? 0 : 1;
  };

  const resize = () => {
    const vw = globalThis.innerWidth || 1, vh = globalThis.innerHeight || 1, k = Math.min(1, LONG_SIDE / Math.max(vw, vh));
    const nw = Math.max(2, Math.round(vw * k)), nh = Math.max(2, Math.round(vh * k));
    if (nw === w && nh === h) return;
    w = nw; h = nh;
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    spriteMat.uniforms.uRes.value.set(w, h);
    sheetObj = { w, h, next: () => { if (!dirty) return null; dirty = false; return { x: 0, y: 0, src: canvas }; }, pending: () => dirty };
    onSheet(sheetObj);
  };

  const pack = new Float32Array(MAX_DANCERS * DANCER_FLOATS);
  const order = [];
  let dead = false, raf = 0;
  loadMove(DEFAULT_MOVES[0]);

  function frame() {
    if (dead) return;
    raf = requestAnimationFrame(frame);
    if (document.hidden) return;
    const b = getBoard() || {};
    const list = Array.isArray(b.dancers) ? b.dancers : [];
    if (!list.length) return;
    resize();
    const wanted = [...new Set(list.map((d) => d.cast))].slice(0, TILES);
    for (const id of [...casts.keys()]) if (!wanted.includes(id)) dropCast(id);
    for (const id of wanted) loadCast(id);
    for (const e of casts.values()) if (e.root && !e.root.userData.looked) { e.root.traverse((o) => { if (o.isMesh) o.material = look === "shadow" ? shadowMat : paperMat; }); e.root.userData.looked = true; }
    setLook(b.look === "shadow" ? "shadow" : "paper");

    const env = getEnv() || {};
    const picked = (Array.isArray(b.moves) && b.moves.length ? b.moves : DEFAULT_MOVES).filter((m) => !failedMoves.has(m));
    const chosen = picked.length ? picked : DEFAULT_MOVES;
    const { index: beatIndex, phase: beatPhase } = danceBeat(env.beatIndex, env.beatPhase, env.bpm);
    renderer.setRenderTarget(atlas);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    let tile = 0;
    for (const id of wanted) {
      const e = casts.get(id);
      if (!e?.root) { if (e) e.tile = -1; continue; }
      const mid = choose(chosen, beatIndex, wanted.indexOf(id), e.move);
      const src = mid && moves.get(mid);
      if (src) {
        let a = e.actions.get(mid);
        if (!a) { a = e.mixer.clipAction(fitClip(src, e)); a.setLoop(THREE.LoopRepeat, Infinity); e.actions.set(mid, a); }
        if (e.move !== mid) { e.actions.get(e.move)?.stop(); a.reset().play(); e.move = mid; }
        a.time = clipTime(src.clip.duration, src.beats, beatIndex, beatPhase);
        e.mixer.update(0);
      }
      e.tile = tile;
      const col = tile % COLS, row = Math.floor(tile / COLS);
      renderer.setViewport(col * TILE_W, row * TILE_H, TILE_W, TILE_H);
      renderer.setScissor(col * TILE_W, row * TILE_H, TILE_W, TILE_H);
      renderer.setScissorTest(true);
      e.root.visible = true;
      renderer.render(pose, poseCam);
      e.root.visible = false;
      tile++;
    }
    renderer.setScissorTest(false);
    renderer.setRenderTarget(null);
    renderer.setViewport(0, 0, w, h);
    renderer.clear();

    order.length = 0;
    for (const d of list) order.push(d);
    order.sort((p, q) => (p.y + p.h) - (q.y + q.h));
    const n = packDancers(pack, order, b.frame || { x: 0, y: 0, w: 1, h: 1 }, (c) => casts.get(c)?.tile ?? -1);
    for (let i = 0; i < n; i++) {
      const o = i * DANCER_FLOATS;
      iA.setXYZW(i, pack[o], pack[o + 1], pack[o + 2], pack[o + 3]);
      iB.setXYZW(i, pack[o + 4], pack[o + 5], pack[o + 6], 0);
    }
    iA.needsUpdate = true; iB.needsUpdate = true;
    sprites.count = n;
    renderer.render(board, boardCam);
    dirty = true;
  }
  raf = requestAnimationFrame(frame);

  return {
    sheet: () => sheetObj,
    ready: (cast) => (casts.get(cast)?.tile ?? -1) >= 0,
    dispose() {
      dead = true; cancelAnimationFrame(raf);
      for (const id of [...casts.keys()]) dropCast(id);
      atlas.dispose(); spriteGeo.dispose(); spriteMat.dispose(); paperMat.dispose(); shadowMat.dispose();
      draco.dispose(); renderer.dispose();
    },
  };
}
