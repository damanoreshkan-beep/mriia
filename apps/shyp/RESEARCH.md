# Shyp — research note

## What it is
A hard-dance machine for two fingers: thirteen ready-made loops laid as a comb, a tap drops a loop in on the next
beat, a second tap takes it out on the next sixteenth. The screen is the clip: spikes of the live spectrum behind
the comb, a lane with the waveform of every playing loop, an oscilloscope line. One button records a vertical clip
of up to a minute.

## Reference measurements
Three reference tracks of the genre were decoded to mono PCM and measured (onset flux autocorrelation, log
spectrum, Krumhansl key profile):

| | tempo | key | sub peak | energy < 60 Hz | 400–3000 Hz | > 6 kHz |
|---|---|---|---|---|---|---|
| A | 161.5 BPM | G minor | 32 Hz | 11 % | 46 % | 12 % |
| B | 161.5 BPM | C | 43 Hz | 11 % | 44 % | 14 % |
| C | 161.5 BPM | D minor | 43 Hz | 6 % | 34 % | 23 % |

All three sit on 161.5 BPM, so the grid is fixed there. Track A's form: 16-bar intro without the kick, 32-bar drop,
16-bar break, a long drop with a one-bar kick cut, outro — the reason loops are 1, 2 or 4 bars and a part can leave
on any sixteenth.

A text-to-sound model on the farm was asked for a kick loop at 160 BPM: six seconds at −46 dB RMS with no tempo.
The loops are therefore synthesised on the device.

## State map
- **Rendering** — the thirteen loops render once into buffers (OfflineAudioContext); cells shimmer until their
  loop is ready. `data-ready` counts them, `yes` when all are in.
- **Idle** — all cells outlined; spikes breathe on a seeded idle spectrum; no lanes.
- **Playing** — lit cells; every playing loop has a lane; spikes and the kick ring follow the master bus.
- **New track** — a new seed composes and renders a new set; playing parts swap on the next bar.
- **Recording** — the record button shows the seconds left; at zero the clip stops by itself and saves.
- **No video recording** — `data-rec="fail"`, a status line says so.

## The engine
- Grid: `BEAT = 60 / 161.5`, `STEP = BEAT / 4`, `BAR = 4 · BEAT`. Every loop length divides four bars.
- A part starts at `nextBeat(now, t0)` with buffer offset `loopOffset(when, t0, loop)`, so every loop sits on one
  grid whatever moment it joined. `loopEnd` is set in seconds, so the loop does not drift by rounding to samples.
- Rendering: each loop renders `loop + tail` seconds and the tail is folded back onto the head, so reverb rings
  across the seam. Melodic loops carry a baked sidechain pump under the four-on-the-floor kick.
- Kick: a sine swept 3200 → 260 → 2.4·f₀ → f₀ Hz in 95 ms, tanh drive 9 → low-pass 7.2 kHz → drive 2.6, plus a
  driven triangle tail band-passed at 420 Hz and a 6 ms noise click; f₀ is the key's root between 32 and 62 Hz.
- Screech: three saws ±14 cents bent up from −140 cents + a square an octave down → sine fold → resonant band-pass
  swept from 6–9× to 2.5–3.2× the pitch → drive.
- Shout: a saw at the singing pitch through three formant band-passes (eh / oh / ah) → drive → hall.
- Master: soft saturation → compressor (−14 dB, 10:1) → +1.2 dB → limiter (−1.5 dB, 20:1). The analyser and the
  recorder tap after the limiter.
- Composer (`rt/shyp.js` `compose(seed)`): key from seven minor roots, one of seven progressions, seeded rhythm
  libraries; every pitched note is in natural or harmonic minor.

## The clip
- The GL stage keeps its drawing buffer; a 720×1280 canvas copies its centred 9:16 window each frame and streams
  at 30 fps, joined with the master bus's MediaStream.
- Format: `MediaRecorder.isTypeSupported` over MP4 (H.264 + AAC) first, then WebM. Chrome rewrites a bare `avc1`
  to a full profile, so the saved type is read from `recorder.mimeType`. The frame size never changes during a take.
- Cell labels are DOM and stay out of the clip; everything in the clip is drawn by the shader.

## Shader channels
- `ink` = comb centre (viewport fractions) and hex radius (fraction of height).
- `vary` = low / mid / high level and the kick's hit envelope.
- `points` = up to eight lanes: part index, slot, loop phase, alpha.
- `buf` 256 × 16 bytes: row 0 the log spectrum, row 1 the waveform, row 2 four bytes per cell (on, hit, ready,
  group), rows 3–15 the peak envelope of each loop.
