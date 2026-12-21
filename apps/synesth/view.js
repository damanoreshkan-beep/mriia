import { html } from "htm/preact";
import { useState, useEffect, useRef, useMemo } from "preact/hooks";
import { useStore } from "@nanostores/preact";
import { $displayMode, liteDisplay } from "/_rt/perf.js";
import { T } from "/_rt/i18n.js";
import { Segmented, Transport, Island } from "/_rt/ui.js";
import { CamStage } from "/_rt/camstage.js";
import { palette, avgColor, luminance, rgbToHsl, rgbToHex, ink } from "/_rt/colour.js";
import { hueToNote, paletteToChord, brightnessToCutoff, SCALES } from "/_rt/chroma.js";
import { createEngine, midiToFreq, filter } from "/_rt/audio.js";
import { gate } from "/_rt/gate.js";
import { ORGANIC, pathOf } from "/_rt/shape.js";

const Icon = (icon, cls) => html`<iconify-icon icon=${icon} class=${cls || ""}></iconify-icon>`;
const NOTE_NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const noteName = (m) => NOTE_NAMES[((m % 12) + 12) % 12];
const SCALE_KEYS = [["penta", "scalePenta"], ["minor", "scaleMinor"], ["lydian", "scaleLydian"], ["dorian", "scaleDorian"], ["wholetone", "scaleWholetone"], ["harmonicMinor", "scaleHarmonic"], ["blues", "scaleBlues"]];

function seedBuffer() {
  const bands = [[233, 90, 74], [228, 185, 60], [70, 196, 110], [63, 199, 192], [122, 90, 200]];
  const px = new Uint8ClampedArray(bands.length * 24 * 4);
  let o = 0;
  for (const c of bands) for (let i = 0; i < 24; i++) { px[o++] = c[0]; px[o++] = c[1]; px[o++] = c[2]; px[o++] = 255; }
  return px;
}

export function synesth({ S }) {
  const t = useStore(S.t), loc = useStore(S.locale);
  const seed = useMemo(() => (gate ? { pal: palette(seedBuffer(), 5), lum: luminance(avgColor(seedBuffer())) } : null), []);
  const [pal, setPal] = useState(seed ? seed.pal : []);
  const [lum, setLum] = useState(seed ? seed.lum : 0.5);
  const lite = liteDisplay(useStore($displayMode));
  const [scale, setScale] = useState("penta");
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [vid, setVid] = useState(null);
  const canvasRef = useRef();
  const engRef = useRef(null), filterRef = useRef(null), voicesRef = useRef(new Map());

  const notes = useMemo(() => paletteToChord(pal, SCALES[scale]), [pal, scale]);

  useEffect(() => {
    const v = vid, cv = canvasRef.current;
    if (!v || !cv) return;
    const sample = () => {
      if (document.hidden || v.readyState < 2) return;
      try {
        const W = lite ? 32 : 48, H = Math.max(20, Math.round(W * ((v.videoHeight || 4) / (v.videoWidth || 3))));
        if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
        const ctx = cv.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(v, 0, 0, W, H);
        const data = ctx.getImageData(0, 0, W, H).data;
        setPal(palette(data, 5)); setLum(luminance(avgColor(data)));
      } catch { }
    };
    const timer = setInterval(sample, lite ? 900 : 400);
    return () => clearInterval(timer);
  }, [vid, lite]);

  useEffect(() => {
    const eng = engRef.current, f = filterRef.current;
    if (!playing || !eng || !f) return;
    const ctx = eng.ctx, now = ctx.currentTime, voices = voicesRef.current, want = new Set(notes);
    try { f.frequency.setTargetAtTime(brightnessToCutoff(lum), now, 0.4); } catch { }
    for (const n of notes) if (!voices.has(n)) {
      try {
        const osc = ctx.createOscillator(); osc.type = "triangle"; osc.frequency.value = midiToFreq(n);
        const g = ctx.createGain(); g.gain.value = 0; osc.connect(g); g.connect(f); osc.start();
        g.gain.setTargetAtTime(0.13, now, 0.6); voices.set(n, { osc, g });
      } catch { }
    }
    for (const [n, v] of voices) if (!want.has(n)) {
      try { v.g.gain.setTargetAtTime(0, now, 0.4); v.osc.stop(now + 1.4); } catch { }
      voices.delete(n);
    }
  }, [notes, lum, playing]);

  const silence = () => {
    const ctx = engRef.current?.ctx, now = ctx?.currentTime || 0;
    for (const [, v] of voicesRef.current) { try { v.g.gain.setTargetAtTime(0, now, 0.2); v.osc.stop(now + 0.6); } catch { } }
    voicesRef.current.clear();
  };
  const toggle = () => {
    if (playing) { silence(); setPlaying(false); return; }
    try {
      if (!engRef.current) {
        const eng = createEngine({ noise: false });
        if (!eng) return;
        engRef.current = eng;
        const f = filter(eng.ctx, "lowpass", brightnessToCutoff(lum), 0.8); f.connect(eng.master); filterRef.current = f;
      }
      engRef.current.resume(); setPlaying(true);
    } catch { }
  };
  useEffect(() => () => { try { silence(); engRef.current?.close(); } catch { } }, []);

  return html`<div class="ms-stage z-20 bg-base-100 flex flex-col" data-enabled=${ready ? "yes" : "no"} data-playing=${playing ? "on" : "off"} data-scale-id=${scale}>
    <div class="relative flex-1 min-h-0 overflow-hidden bg-black">
      ${""}
      <${CamStage} loc=${loc} reason=${T(t, "primeReason")} onSettings=${() => S.screen.set("perms")}
          show=${true} picClassName="opacity-35" primeFull=${true} fullscreen=${false} gestures=${false}
          onVideo=${(el) => setVid(el)} onState=${(s) => setReady(!!s.ready)}>
        ${gate ? html`<div class="absolute inset-0 z-[2] opacity-35" style=${`background:linear-gradient(135deg, ${(pal.length ? pal : [[20, 20, 24]]).map(rgbToHex).join(",")})`}></div>` : null}
        <canvas ref=${canvasRef} class="hidden"></canvas>
        ${ready ? html`<div data-readout class="ms-stagger absolute inset-0 z-[2] flex items-center justify-center gap-4 flex-wrap content-center px-8">
          ${pal.map((rgb, i) => {
            const hex = rgbToHex(rgb), m = hueToNote(rgbToHsl(rgb)[0], SCALES[scale]), note = noteName(m), f = ORGANIC[((m % 12) + 12) % 12];
            
            return html`<div data-orb data-form=${f} class="sy-orb text-lg font-mono font-semibold" style=${`--sy-c:${hex};color:${ink(rgb)};--i:${i}`} key=${i}>
              <svg aria-hidden="true" viewBox="0 0 1 1"><path class="f" d=${pathOf(f)} /><path class="e" d=${pathOf(f)} /></svg>
              <span>${note}</span>
            </div>`;
          })}
        </div>` : null}
      <//>
    </div>

    <div class="sy-deck shrink-0 px-[var(--ms-gap)] pb-[var(--ms-gap)] pt-[var(--ms-gap)]">
      <div class="sy-state">
        <span>${Icon(ready ? "lucide:camera" : "lucide:camera-off")}${T(t, ready ? "cameraActive" : "cameraIdle")}</span>
        <span>${Icon(playing ? "lucide:volume-2" : "lucide:volume-x")}${T(t, playing ? "soundOn" : "soundOff")}</span>
      </div>
      ${!ready ? html`<div class="sy-sample">
        <span>${T(t, "example")}</span>
        ${[[220, 100, 84], [54, 184, 145], [82, 115, 214]].map((rgb) => html`<span><i style=${`background-color:${rgbToHex(rgb)}`}></i>${noteName(hueToNote(rgbToHsl(rgb)[0], SCALES[scale]))}</span>`)}
      </div>` : null}
      <${Island} className="sy-controls max-w-md w-full mx-auto flex flex-col gap-[var(--ms-gap)]">
        <${Segmented} attr="data-scale" scroll size="sm"
          items=${SCALE_KEYS.map(([s, k]) => ({ id: s, label: T(t, k) }))} value=${scale} onChange=${setScale} />
        
        <${Transport} form locale=${loc} playing=${playing} onToggle=${toggle}
          subtitle=${notes.length ? notes.map(noteName).join(" · ") : T(t, SCALE_KEYS.find(([id]) => id === scale)[1])} />
      <//>
    </div>
  </div>`;
}
