# Shyp — research note

## What it is
A hard-dance machine for two fingers: twenty-eight AI-made sounds laid as a comb. A loop cell joins the shared grid
on the next beat and leaves on the next sixteenth; a hit cell fires once on the next beat; a rise cell starts so that
it ends on a downbeat. The screen is the clip: spikes of the live spectrum around the comb, a lane with the waveform
of every sounding cell, an oscilloscope line. One button records a vertical clip of up to a minute.

## Reference measurements
Three reference tracks of the genre were decoded to mono PCM and measured (onset flux autocorrelation, log
spectrum, Krumhansl key profile):

| | tempo | key | sub peak | energy < 60 Hz | 400–3000 Hz | > 6 kHz |
|---|---|---|---|---|---|---|
| A | 161.5 BPM | G minor | 32 Hz | 11 % | 46 % | 12 % |
| B | 161.5 BPM | C | 43 Hz | 11 % | 44 % | 14 % |
| C | 161.5 BPM | D minor | 43 Hz | 6 % | 34 % | 23 % |

All three sit on 161.5 BPM, so the grid is fixed there.

## The sounds
The first build synthesised every part in Web Audio; by ear it read as disco, not hard dance. The sounds are now made
by the farm's text-to-sound route (`/feed/sfx`, AudioGen) one at a time and measured before they are kept: peak,
spectral share in seven bands, the length above −40 dB, and for pitched sounds the fundamental (harmonic sum over a
quarter-tone search). A kick *loop* asked of the same model came back as six seconds at −46 dB with no tempo, so the
model makes single sounds and the app places them on the grid.

| id | prompt (short) | sounds | energy | pitch |
|---|---|---|---|---|
| gabber | gabber kick, distorted 909, industrial | 0.80 s | 52 % < 60 Hz | 46.3 Hz (F#1) |
| raw | rawstyle kick, reverse-bass tail | 0.25 s | 29 % < 60, 45 % 60–150 | 31.8 Hz |
| tok | hardtekk kick, tok attack | 0.10 s | 61 % 60–150 Hz | — |
| boom | distorted 808 sub hit | 0.55 s | 34 % < 60 Hz | 29.3 Hz |
| screech | hardstyle screech one shot | 0.30 s | 50 % 3–6 kHz | 952 Hz |
| screech2 | rawstyle lead scream | 0.90 s | 78 % 1–3 kHz | 1200 Hz |
| hoover | hoover synth stab | 4.2 s | 71 % 1–3 kHz | 669 Hz |
| acid | 303 squelch | 2.2 s | 49 % 400–1000 Hz | 94 Hz |
| saw | supersaw chord stab | 5 s | 36 % 1–3 kHz | 165 Hz |
| choir / vox / drone | horror choir, ethereal vox, drone | 1.5–5 s | mid | 196 / 351 Hz / — |
| shout / growl / robot | crowd shout, demonic growl, vocoder | 1.5–3 s | 46 % 1–3 kHz (shout) | — |
| clap / hat / metal / laser | one shots | 0.2–0.95 s | 56 % 1–3 kHz … 58 % 3–6 kHz | — |
| impact / crash / horn / siren / ufo / scratch / glitch | hits | 0.6–5 s | — | — |
| riser / reverse | rises | 5 s | 41–44 % 3–6 kHz | — |

No two files are byte-identical. Each was trimmed of leading silence, cut at its sounding length, faded out over
40 ms and stored as mono MP3 (28 files, 616 KB) in `assets/`, the folder the build copies.

## The engine
- Grid: `BEAT = 60 / 161.5`, `STEP = BEAT / 4`, `BAR = 4 · BEAT`. Every loop length divides four bars.
- A loop is rendered once per seed (OfflineAudioContext): each event plays its sample at
  `rate = 2^((midi − base)/12)`, gated at the event length with a 12 ms release; the tail is folded back onto the
  head. Tone, pad and voice loops carry a baked sidechain pump under the four-on-the-floor.
- No pitched note moves more than an octave from its sample's own pitch (14 semitones for the roll's climb), so a
  sound is never sped into a chipmunk or slowed into mud.
- A loop starts at `nextBeat(now, t0)` with buffer offset `loopOffset(when, t0, loop)`; `loopEnd` is set in seconds.
- Master: saturation (tanh 1.8) → compressor (−16 dB, 12:1) → +1.9 dB → limiter (−1.2 dB, 20:1).
- Composer (`rt/shyp.js` `compose(seed)`): key from seven minor roots, one of seven progressions; the gabber is tuned
  to the root, the boom, hoover, choir and voice follow the chord roots, riffs come from seeded gate libraries.

## State map
- **Loading** — the sounds download and decode, then the loops render; cells shimmer until their sound is ready.
- **Idle** — all cells outlined; spikes breathe on a seeded idle spectrum; no lanes.
- **Playing** — lit cells; every sounding cell has a lane; spikes and the kick ring follow the master bus.
- **New track** — a new seed composes and renders a new set; playing loops swap on the next bar.
- **Recording** — the record button shows the seconds left; at zero the clip stops by itself and saves.
- **No video recording** — `data-rec="fail"`, a status line says so.

## The clip
- The GL stage keeps its drawing buffer; a 720×1280 canvas copies its centred 9:16 window each frame and streams
  at 30 fps, joined with the master bus's MediaStream.
- Format: `MediaRecorder.isTypeSupported` over MP4 (H.264 + AAC) first, then WebM; the saved type is read from
  `recorder.mimeType`. The frame size never changes during a take.
- Cell labels are DOM and stay out of the clip; everything in the clip is drawn by the shader.

## Shader channels
- `ink` = comb centre (viewport fractions) and hex radius (fraction of height).
- `vary` = low / mid / high level and the kick's hit envelope.
- `points` = up to eight lanes: sound index, slot, phase, alpha.
- `buf` 256 × 31 bytes: row 0 the log spectrum, row 1 the waveform, row 2 four bytes per cell (on, hit, ready, group)
  and from byte 128 each cell's axial coordinates (+8), rows 3–30 the peak envelope of each sound.
