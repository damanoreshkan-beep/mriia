# Shyp — research note

## What it is
A hard-dance machine for two fingers: nine cells laid as a comb over ready-made sounds made by people. A loop cell
joins the shared grid on the next beat and leaves on the next sixteenth; a hit fires once on the next beat; a roll
starts so that it ends on a downbeat; the drive cell switches the master between a soft and a hard overdrive. The
screen is the clip: spikes of the live spectrum, a lane with the waveform of every sounding cell, an oscilloscope
line. One button records a vertical clip of up to a minute.

## Reference measurements
Three reference tracks, tempo from the spectrum of the onset envelope (0.1 BPM steps; checked on a loop its author
labels 150 BPM, measured 149.9):

| | tempo | energy < 60 Hz | 60–150 | 150–400 | 400–1000 | 1–3 kHz | 3–6 kHz | > 6 kHz |
|---|---|---|---|---|---|---|---|---|
| A | 158.7 BPM | 11 % | 7 % | 8 % | 23 % | 23 % | 16 % | 12 % |
| B | 160 BPM (the DAW in the clip shows 160.000) | 11 % | | | | | | 14 % |
| C | 157.4 BPM | 6 % | 10 % | 7 % | 12 % | 22 % | 21 % | 23 % |

An earlier analyser quantised tempo to whole lags of 512-sample frames and could only answer 152, 161.5 or 172.3 in
this range; its "161.5" for all three was that artefact. The grid is 160 BPM: one bar is exactly 1.5 s.

## Craft
- The kick is the instrument: a short click (about 5–15 ms) over a pitched body; distortion in stages with EQ before
  each stage. *(musicproductionwiki, edmprod, Native Instruments — search excerpts)*
- Hardtekk: clipped, overdriven four-on-the-floor, offbeat hats, sirens, minimal breakdowns, loop-driven.
  *(musicmetricsvault, melodigging — search excerpts)*

## Prior art
- Incredibox: every sound of a version is made by one musician so that any combination works. Shyp v2 broke this
  with 28 unrelated AI sound effects; v1 synthesised its parts and sounded like disco.

## Technology
| Option | Result |
|---|---|
| Web Audio synthesis (v1) | rejected by ear: disco |
| AudioGen sound effects via `/feed/sfx` (v2) | rejected by ear: no shared key, timbre or mix |
| Commercial royalty-free packs | licences forbid making the raw sound available in an extractable form (Sample Focus §, Soundgas) — a web app serves files, so they cannot ship |
| **CC0 sounds on Freesound** | public domain: may ship as files; licence checked on each sound's page (`publicdomain/zero/1.0`) |

## Recommendation
Three 30-second demos were mixed from CC0 sounds and played to the owner; he asked for all of them together. The
app carries every sound of the three demos, one key (the lead shifted −2 semitones to match the zaag loop, G# minor),
160 BPM, and the hard overdrive of demo C as a cell.

| cell | source (CC0) | treatment |
|---|---|---|
| kick | MASSACRESOUNDZ — https://freesound.org/people/MASSACRESOUNDZ/sounds/215441/ | leading silence cut, 0.42 s |
| zaag | CAT-FOX_ALEX "Happy Zaag Kick Loop" — https://freesound.org/people/CAT-FOX_ALEX/sounds/840210/ | 8 bars at 160 BPM as delivered (12.000 s) |
| lead | CAT-FOX_ALEX "Big Hardstyle Lead 1, 150 bpm" — https://freesound.org/people/CAT-FOX_ALEX/sounds/859956/ | −2 semitones, 150 → 160 BPM without pitch change, cut to 8 bars |
| screech | Kurlyjoe "Hardstyle Screech 2" — https://freesound.org/people/Kurlyjoe/sounds/412090/ | riff in key, never moved past an octave |
| hat | Rodrigo The Mad "Mini 909ish Open Hat" — https://freesound.org/people/Rodrigo%20The%20Mad/sounds/165028/ | offbeats |
| clap | ani_music "909 Snare + Clap" — https://freesound.org/people/ani_music/sounds/165326/ | 2 and 4 |
| roll | ani_music "Techno Snare Roll" — https://freesound.org/people/ani_music/sounds/165330/ | ends on a downbeat |
| crash | waveplaySFX "Crash cymbol" — https://freesound.org/people/waveplaySFX/sounds/187535/ | cut to 4 s |

Vocal samples tagged CC0 ("Rock until gabber hit", "this is hardstyle") were left out: a CC0 tag does not show that
the uploader owned a phrase that may come from someone else's record.

## Sources
- https://freesound.org/people/CAT-FOX_ALEX/sounds/840210/
- https://freesound.org/people/CAT-FOX_ALEX/sounds/859956/
- https://freesound.org/people/MASSACRESOUNDZ/sounds/215441/
- https://freesound.org/people/Kurlyjoe/sounds/412090/
- https://freesound.org/people/ani_music/sounds/165326/
- https://samplefocus.com/license
- https://soundgas.com/pages/soundgas-sounds-royalty-free-sample-license
- https://en.wikipedia.org/wiki/Incredibox
- https://musicproductionwiki.com/articles/how-to-recreate-the-hardstyle-kick
- https://www.musicmetricsvault.com/genres/hardtekk/5719

## The engine
- Grid: `BEAT = 60 / 160`, `STEP = BEAT / 4`, `BAR = 4 · BEAT`. Loops are 1, 2 or 8 bars.
- A loop renders once per seed (OfflineAudioContext); ready loops (`clip`) play as delivered; the tail folds onto the
  head. A loop starts at `nextBeat(now, t0)` with offset `loopOffset(when, t0, loop)`; `loopEnd` is in seconds.
- Master: saturation (tanh 1.2, or 5 with drive on) → compressor → limiter. The analyser and the recorder tap after
  the limiter.

## The clip
- The GL stage keeps its drawing buffer; a 720×1280 canvas copies its centred 9:16 window each frame at 30 fps,
  joined with the master bus. `MediaRecorder.isTypeSupported` picks MP4 (H.264 + AAC) first, then WebM.

## Shader channels
- `ink` = comb centre and hex radius; `vary` = low / mid / high and the kick's hit envelope; `points` = up to eight
  lanes; `buf` 256 × (3 + cells) bytes: spectrum, waveform, four bytes per cell plus axial coordinates from byte 128,
  then one peak envelope per sound.
