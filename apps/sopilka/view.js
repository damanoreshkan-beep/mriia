import { html } from "htm/preact";
import { useState, useRef, useEffect } from "preact/hooks";
import { useStore } from "@nanostores/preact";
import { T } from "/_rt/i18n.js";
import { audioSupported, createEngine, midiToFreq } from "/_rt/audio.js";
import { blow, fingeredSemitone, handCovered } from "/_rt/wind.js";
import { haptic } from "/_rt/sensors.js";

const Icon = (icon, cls) => html`<iconify-icon icon=${icon} class=${cls || ""}></iconify-icon>`;

const TONIC = 72;
const SCALE = [11, 9, 7, 5, 4, 2, 0];
const HOLES = 6;
const TOP = 28, GAP = 11.4;
const HIT = GAP / 200;
const NAMES = ["До", "До♯", "Ре", "Ре♯", "Мі", "Фа", "Фа♯", "Соль", "Соль♯", "Ля", "Ля♯", "Сі"];
const LAT = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];

const LABEL = "font-mono text-[length:var(--ms-label)] uppercase tracking-wider text-base-content/70";

const semitoneFor = (covered) => fingeredSemitone(covered, SCALE);

export function sopilka({ S }) {
  const t = useStore(S.t);
  const [covered, setCovered] = useState(() => new Set());
  const [last, setLast] = useState(null);
  const [blowing, setBlowing] = useState(false);
  const [over, setOver] = useState(false);
  const eng = useRef(null), voice = useRef(null), pipe = useRef(null);
  const ptrs = useRef(new Map());
  const overRef = useRef(false); overRef.current = over;

  const ensure = () => {
    if (!audioSupported) return null;
    if (!eng.current) eng.current = createEngine({ master: 0.8 });
    eng.current.resume();
    return eng.current;
  };
  const freqOf = (set) => midiToFreq(TONIC + semitoneFor(set) + (overRef.current ? 12 : 0));

  useEffect(() => () => { try { voice.current?.stop(); } catch { } if (eng.current) eng.current.close(); }, []);
  useEffect(() => { if (voice.current) voice.current.setFreq(freqOf(covered)); }, [over]);

  useEffect(() => {
    const release = () => {
      ptrs.current.clear();
      voice.current?.stop();
      voice.current = null;
      setBlowing(false);
      setCovered(new Set());
    };
    const hide = () => { if (document.hidden) release(); };
    globalThis.addEventListener("blur", release);
    document.addEventListener("visibilitychange", hide);
    return () => { globalThis.removeEventListener("blur", release); document.removeEventListener("visibilitychange", hide); };
  }, []);

  const holeAt = ({ clientX, clientY }) => {
    const el = pipe.current; if (!el) return null;
    const r = el.getBoundingClientRect();
    const rel = r.width > r.height ? (clientX - r.left) / r.width : (clientY - r.top) / r.height;
    if (rel < 0 || rel > 1) return null;
    for (let i = 0; i < HOLES; i++) {
      const c = (TOP + i * GAP) / 100;
      if (Math.abs(rel - c) <= HIT) return i;
    }
    return null;
  };
  const sync = () => {
    const set = handCovered([...ptrs.current.values()].filter((v) => v != null));
    setCovered(set);
    setLast(((semitoneFor(set) % 12) + 12) % 12);
    if (voice.current) voice.current.setFreq(freqOf(set));
    return set;
  };

  const down = (e) => {
    const el = pipe.current;
    const r = el?.getBoundingClientRect();
    if (!r || e.clientY < r.top || e.clientY > r.bottom) return;
    ptrs.current.set(e.pointerId, holeAt(e));
    el.setPointerCapture?.(e.pointerId);
    const set = sync();
    haptic.tick();
    if (!voice.current) {
      const en = ensure(); setBlowing(true);
      if (en) voice.current = blow(en.ctx, en.master, freqOf(set));
    }
  };
  const move = (e) => {
    if (!ptrs.current.has(e.pointerId)) return;
    const h = holeAt(e);
    if (ptrs.current.get(e.pointerId) === h) return;
    ptrs.current.set(e.pointerId, h);
    sync(); haptic.tick();
  };
  const up = (e) => {
    if (!ptrs.current.delete(e.pointerId)) return;
    if (ptrs.current.size === 0) {
      voice.current?.stop(); voice.current = null;
      setBlowing(false); setCovered(new Set());
      return;
    }
    sync();
  };

  const semi = blowing ? last : null;
  const oct = over ? 6 : 5;
  const loc = useStore(S.locale);

  return html`<div class="so-room" data-note=${semi == null ? "" : LAT[semi]} data-blowing=${blowing} data-octave=${oct}>
    <div class="so-title">
      <div class=${LABEL}>${T(t, "octave")} · ${oct}</div>
      ${last == null ? html`<p>${T(t, "fingers")}</p>` : html`<output>${loc === "uk" ? NAMES[last] : LAT[last]} <small>${LAT[last]}${oct}</small></output>`}
    </div>

    <div ref=${pipe} data-pipe
      class="so-pipe relative w-24 rounded-full sf-e3 touch-none select-none cursor-pointer"
      onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${up} onLostPointerCapture=${up}>
      <div class="so-window"></div>
      ${Array.from({ length: HOLES }, (_, i) => html`<div key=${i} data-hole=${i} aria-hidden="true"
        class=${covered.has(i) ? "so-pad" : "so-bore"}
        style=${`--hole:${TOP + i * GAP}%`}></div>`)}
    </div>

    <button id="over" data-over aria-pressed=${over} class=${`btn rounded-full h-[var(--ms-ctl)] min-h-0 px-4 gap-2 ms-press ${over ? "sf-pressed" : "sf-raised"}`}
      data-haptic="bump" onClick=${() => setOver((v) => !v)}>${Icon("lucide:wind", "so-wind text-base")}${T(t, "overblow")}</button>
    ${!audioSupported ? html`<div class="text-sm text-muted text-center">${T(t, "noAudio")}</div>` : null}
  </div>`;
}
