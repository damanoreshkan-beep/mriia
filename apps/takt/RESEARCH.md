# takt — one button, a field that lives on the beat

Measured 2026-10-05 (deno probes, Web Audio spec, Quilez, Roberts).

## The stream
- `https://streams.rautemusik.fm/techno/mp3-192` (the alias afterdark and tide already use). The host 302s to a
  per-request radiohost edge with an expiring token — always give `<audio>` the alias, never the target.
- CORS: both the 302 and the final 200 reflect the request `Origin` → `crossOrigin="anonymous"` +
  `createMediaElementSource` gives the analyser real samples. Without CORS the spec mandates silence to the
  graph (Web Audio §1.22.4), which is why `tide` keeps a `cors` flag per station.
- No keyless now-playing title (`status-json.xsl` says "Kein Titel Update"); the signed API is the site's own
  credential, so the screen says nothing about tracks. The privacy text anticipates third-party players.
- Direct Icecast, no HLS DVR: the DVR runs 300 s behind live and restarts on every edge deploy; a radio
  button wants now.

## The beat
Reused, not rewritten: `rt/afterbeat.js` (spectral flux on an unsmoothed 1024-FFT → onset novelty at 100 Hz →
autocorrelation tempo 118–150 BPM with a log-Gaussian prior → PLP phase; `confidence` gates the readout) and
`rt/afterdark.js` (`bassEnergy` bins 1–6, `stepPulse` kick envelope, `idleGroove` at 126 BPM when there is no
signal). `lead` = `outputLatency + baseLatency + 1/60` so the visuals anticipate the speaker.

## The conductor — `rt/takt.js`
Order is the beat grid; randomness is an R3 quasirandom sequence (Roberts: `frac(0.5 + n·(1/g, 1/g², 1/g³))`,
`g = 1.2207440846`), so picks are evenly spread and never clump or repeat a run. Schedule:
- every **beat**: a LUNGE — zoom and the bar's turn jump by one step, fast at the kick and settled before
  the next (`1 − (1 − phase)³`), and the field punches in 7 % and brightens 30 % at the downbeat, decaying
  with the beat clock itself; `flick` advances (cells re-roll, lattice rows step, a few cells blink).
  Owner, 2026-10-06: a continuous drift "barely floats" even when it is measured in beats — motion has to land ON the grid.
- every **bar** (4): hue drifts 0.02 in the look's direction, warp mutates ±0.15
- every **8 beats**: palette jump (hue +0.18–0.68, new spread and saturation)
- every **16 beats** (a 4-bar phrase; 8 or 32 by choice): a new family from the pool, never the same one, the
  family before last halved, another kind (organic · cellular · radial · linear) weighted 3 : 1 over the same kind;
  it arrives over 2 beats as a block dissolve
  (14 blocks per frame-height, random order by hash)
- a **drop** — a bar whose 2-beat energy is > 1.4× the 32-beat mean after ≥ 2 quiet bars (< 0.7×) — is a
  hard cut: new family at once, white flash decaying at 4/s, and the phrase clock re-anchors there.
Eased outputs (`cur`) follow the targets at 2.5/s so a mutation never pops; a cut copies them instantly.

## The field — `takt.frag`
Ten families answer with a value 0..1; the tone map is the same for all: hue walks between two neon hues
(HSV, sat 0.7–1) over the value, light = `smoothstep(0.2, 0.85, v)²`, white-hot core `v⁶`, gain
`(0.75 + 0.25·drive)(0.9 + 0.25·pulse)`. Light theme = the same field as ink on paper (`mix(0.95, hue·0.45, l)`).
- flow: two-stage domain warp (Quilez), ridges `1 − |2v − 1|` cubed → filaments
- cells: voronoi F1/F2, 45 % of cells lit, re-rolled every 2 beats; edges at F2−F1
- lattice: posterised cells (noise ⊕ per-cell hash), odd rows step one cell per beat, 18 % blink per beat
- kaleido: n-fold mirror (3–8) of a warped field, posterised to `quant + 2` levels, turning with the bars
- tunnel: `(θ·n, 0.5/r + zoom)` rings and spokes, rushing in a quarter-frame per beat
The five below read the sound itself, after shyp: `buf` is 256 × 2 bytes, row 0 the spectrum in log bands
30 Hz–14 kHz (`logBands`), row 1 the waveform; idle and under the gate both rows are synthesised from the groove.
- burst: 32–52 mirrored spikes from the centre, each as long as its band, and a ring thrown out on every beat
- scope: 10–20 stacked oscilloscope lines, each the spectrum hump plus the waveform under a window
- equaliser: mirrored LED columns from the centre, 16–26 segments, the top segment brighter
- lasers: two fans of 4–9 beams from the bottom corners, sweeping with the zoom clock, gated by the beat, in haze
- comb: a hex lattice lit outward by the spectrum (centre = bass), a hit ring expanding from the centre per beat
Costs ≤ ~20 noise taps or 40 buffer reads per pixel per family; both families run only during the dissolve.

## Dashboard
One tab holds the layers and the colours; the field behind it is the composition itself, so it is also the clip.
State is `takt:dash` (`clampDash`): the rotation pool and step, the mode, and the layers bottom to top.
- Rotate: one visual layer, `fam: "auto"`, driven by the conductor; tapping a tile pins it in the preview.
- Manual: up to four visuals at once, each its own layer; pictures (three at most, GIFs animate) in both modes.
- A layer: full screen or a window inside the 9:16 clip frame (so the layout is the clip on any screen), opacity,
  its own beat division (½, 1, 2, 4 beats: zoom steps, punch and the picture pulse land on that grid), reaction to
  the sound (visuals) or pulse (pictures). Visuals blend as screen (dark is transparent, light shines through) and as
  ink on paper in the light theme; pictures blend normally.
- `packLayers` writes 16 bytes a layer into row 2 of `buf` (kind, family or slot, a u16 rect in stage space,
  opacity, division, reaction, pulse, picture aspect); the shader loops them in order and evaluates a field only
  inside its rect.
- Pictures live in IndexedDB on the phone only and are drawn into a 512 × 1536 atlas (three 512² slots) handed to the
  stage as a `cam` tile sheet, so only a changed slot uploads; animated GIF/WebP frames come from `ImageDecoder`
  at their own durations, a still image from `createImageBitmap`. The shader corrects the aspect (cover fit).
- Layout mode hides the chrome: tap selects the top layer under the finger, a second tap the one below it, a double
  tap toggles full screen, drag moves, the corner dots resize; the dashed rectangle is what the clip records.
GLSL rule kept: no reversed `smoothstep`. Dither ±0.5/255 before the write.

## Chrome
dock fade after 4 s without a touch while it plays (`data-immersive`, nothing removed), never under the gate.
The stream credit is the profile's source link. Kit fix that this app surfaced: the hero's glyph used
`!text-base-content`, which the browser build never emits — invisible in the gate, store shots and `see`.

## Stations
The stations live in the edge's Postgres, table `radio_station` (app, id, pos, name, genre key, the credit the media
session shows, logo path, stream, shown), served by `GET /feed/stations?app=takt`; a station is added, reordered or
hidden there without a release of the app. The app keeps the last list it read (`takt:stations`) so it starts offline,
and `clampStations` drops any row without an https stream. The gate plays `GATE_STATIONS` instead. The choice persists
(`takt:station`); changing it on air restarts the element on the new URL. A station belongs here only if its stream
answers CORS for the farm origin — without it Web Audio §1.22.4 feeds the graph silence, so the field loses the beat
and the clip loses its sound.

Phonk, jumpstyle, hardbass and rave come from laut.fm, found by its station search (`api.laut.fm/search/stations`) and
radio-browser tags. Each was read in the VPS Chromium behind a VPN slot: a cross-origin `fetch` of the stream answered
200 `audio/mpeg` with bytes, and `api.laut.fm/station/<id>/last_songs` showed what it plays. Latenight Radio carries
$UICIDEBOY$ with Night Lovell and Sewerperson; Phonk plays Kordhell and DVRST; Hard FM is hardstyle, hardcore and
jumpstyle; Rebels Of Hardbass is hardbass and hardstyle; Ravery is hard rave techno; Rave Satellite is the early-90s
rave of Brainchild, Cygnus X and Resistance D. Stations named for a genre but playing pop (Hardbassgut, Gaggenau,
Jumpstyle Sound Radio) were left out. laut.fm's image host sends no CORS header, so the logos are the station images
as the browser drew them, cut to 256 px.

## The stream does not choke
`stalled` fires on a mobile link's short gap while the element keeps playing from its buffer, and `playing` does not
fire again after it. The old path armed an 8 s timer on `stalled` and killed a healthy stream when it ran out. Now
`waiting`/`stalled` only mark the state; death is the playhead standing still for 8 s (`progressCheck`, also while
reconnecting); a moving `timeupdate` returns the state to live. The context is created with
`latencyHint: "playback"`: a larger render quantum survives a busy main thread drawing the field; the visual lead
already adds `outputLatency + baseLatency`, so the beat stays on the light.

## The clip
`rt/clip.js` (shared with shyp): the stage is cropped 9:16 into a 720×1280 canvas at 30 fps, the stream joins it
through a `MediaStreamAudioDestinationNode` tapped from the element source, `MediaRecorder` prefers MP4 (H.264 + AAC)
over WebM, 8 Mb/s video, 192 kb/s audio, 60 s at most, light and sound only. The record button sits in the
bottom-right corner, so play stays centred. On stop the file is saved, then the OS share sheet opens —
`navigator.share` needs a user activation, so a tap on stop shares at once and the 60 s auto-stop leaves a share
button. On a wide screen with a fine pointer the recording canvas rides in a draggable phone frame (9:19.5, contain).

## Colour
Nine controls ride the free tail of `points` (index 23, 24–31): the hue range remaps every palette hue into
`from + fract(h)·width` (width wraps past 360°, 0 = one hue), then saturation around Rec. 709 luma, contrast around
0.5, brightness × RGB gains, gamma last. Neutral is the field as it was. The grade is applied before dither, so the
clip carries it. Persisted as `takt:grade`, clamped on read.
The nine values are set by gestures, not sliders: a hue ring (drag the arc to turn the window, an end to widen it),
a light pad (contrast across, brightness up), saturation and shadow-gamma faders (gamma on a log scale), a tone wheel
that tints the three gains toward the puck's colour, and six palettes that set the window and saturation at once. A
double tap on any control returns it to neutral. The mapping is `rt/takt.js` (`ringAngle`, `dragHueEnd`,
`tintGains`, `fromUnit`…) with its tests.

## Dancers
Up to 100 dancers stand on the board, each a layer with a place, a size and a turn, drawn as cut white paper on the
field (or as shadows), dancing on takt's beat.

The dances are afterdark's, shared through `rt/moves.js`: the 36 curated moves plus the library moves the farm serves
(`LIB_SERVED`), with search, Top and All dances. `createMoves(base)` resolves clips and `moves.json` against the folder
that holds them, so afterdark finds its own files wherever it is served. The board keeps the chosen set (`moves`,
the starred fourteen by default); each phrase every character takes the next move from it, loads it and the following
phrase's move ahead, and keeps its current move until the new clip is in. Measured 2026-12-06: of the catalogue's
136 library dances `/geo/mx/move` serves 5 (plus one non-dance move); only those are listed.

- **Motion** — the afterdark engine: rigged GLB characters (the 11 bundled ones and the `/geo/mx` library) and
  Mixamo moves, each clip retimed `timeScale = bpm / clipBpm` and phase-locked to `beatPhase`; the move changes on a
  phrase (16 beats). takt already runs the same `afterbeat` tracker, so `bpm`, `beatPhase`, `beatIndex` and
  `confidence` come for free.
- **Cost** — dancers that share a character dance in step, so a frame poses each distinct character once, not each
  dancer: three.js renders the K distinct poses into tiles of an offscreen render target (K ≤ the characters on the
  board), then one instanced draw places the 100 sprites with their transforms. K skinned draws plus one instanced
  draw, whatever the count.
- **Look** — paper: an all-white material, a raking side light and a soft drop shadow under each sprite, the depth
  of the figure squashed toward the plane so it reads as a bas-relief. Shadow: the same sprite as a soft dark
  silhouette.
- **Into the field** — the dancer canvas reaches `takt.frag` as a tile sheet on a GlStage texture unit, sampled once
  per pixel and composited before the grade, so the clip records the dancers and the colours tint them.
- Three.js loads only when the first dancer is added.
- **Made characters** — `rt/genchar.js` makes a rigged body from a photo or words and is paid from the farm wallet
  at the app's catalogue price; takt has no price in the edge catalogue yet.
