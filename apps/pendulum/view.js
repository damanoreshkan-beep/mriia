import { html } from "htm/preact";
import { useState, useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { useStore } from "@nanostores/preact";
import { $displayMode, liteDisplay } from "/_rt/perf.js";
import { T } from "/_rt/i18n.js";
import { state as pstate } from "/_rt/pendulum.js";
import { gate } from "/_rt/gate.js";
import { scalePath, shaper } from "/_rt/shape.js";

const buzz = () => { try { navigator.vibrate?.(10); } catch { } };
const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

const DUALITIES = [
  ["dThoughtIn", "dThoughtOut"],
  ["dLife", "dDeath"],
  ["dCreate", "dDestroy"],
  ["dAll", "dNothing"],
  ["dInhale", "dExhale"],
  ["dLove", "dUnlove"],
  ["dCertain", "dUncertain"],
  ["dWaking", "dReverie"],
];
const N = DUALITIES.length;
const FORM = ["Puffy", "Flower", "Clover8Leaf", "Cookie6Sided", "PuffyDiamond", "Clover4Leaf", "Cookie4Sided", "Cookie7Sided"];

const PERIOD = 8000;
const AMP = 15;
const ADVANCE = 6;
const PULSE_MS = 700;
const GATE_PH = 0.12;


const poleInk = (w) => (0.7 + 0.3 * w).toFixed(3);

export function pendulum({ S }) {
  const t = useStore(S.t);
  const [durIdx, setDurIdx] = useState(0);
  const lite = liteDisplay(useStore($displayMode));
  const [hint, setHint] = useState(() => { try { return !localStorage.getItem("pendulum.turned"); } catch { return true; } });

  const armRef = useRef(), bobRef = useRef();
  const aRef = useRef(), bRef = useRef();
  const totalRef = useRef(0), advanceAtRef = useRef(ADVANCE), pulseAtRef = useRef(-PULSE_MS);

  const turn = () => {
    setHint(false);
    try { localStorage.setItem("pendulum.turned", "1"); } catch { }
    advance();
  };
  useEffect(() => {
    if (!hint) return;
    const timeout = setTimeout(() => setHint(false), 6000);
    return () => clearTimeout(timeout);
  }, [hint]);
  const advance = () => { pulseAtRef.current = performance.now(); buzz(); setDurIdx((i) => (i + 1) % N); advanceAtRef.current = totalRef.current + ADVANCE; };

  const paint = (st, bloom) => {
    if (armRef.current) armRef.current.style.transform = `rotate(${st.angle.toFixed(2)}deg)`;
    if (bobRef.current) bobRef.current.style.transform = `translate(-50%,-50%) scale(${(1 + 0.14 * bloom).toFixed(3)})`;
    const set = (el, w) => { if (el) { el.style.opacity = poleInk(w); el.style.color = w >= 0.5 ? "var(--color-accent)" : ""; } };
    set(aRef.current, st.weightA);
    set(bRef.current, st.weightB);
  };

  useEffect(() => {
    if (gate) return;
    const reduce = reduced();
    let raf, timer, startT = performance.now(), runLast = 0, hiddenAt = null;
    const loop = (now) => {
      const st = pstate(now - startT, PERIOD, AMP);
      if (reduce) st.angle = 0;
      paint(st, reduce ? 0 : Math.sin(clamp01((now - pulseAtRef.current) / PULSE_MS) * Math.PI));
      if (st.breath !== runLast) {
        runLast = st.breath; totalRef.current += 1;
        if (totalRef.current >= advanceAtRef.current) advance();
      }
      if (reduce || lite) timer = setTimeout(() => loop(performance.now()), reduce ? 500 : 1000 / 24);
      else raf = requestAnimationFrame(loop);
    };
    const pause = () => { clearTimeout(timer); cancelAnimationFrame(raf); };
    const resume = () => {
      pause();
      const now = performance.now();
      if (document.hidden) { hiddenAt = now; return; }
      if (hiddenAt != null) startT += now - hiddenAt;
      hiddenAt = null;
      loop(now);
    };
    resume();
    document.addEventListener("visibilitychange", resume);
    return () => { pause(); document.removeEventListener("visibilitychange", resume); };
  }, [lite]);

  const fillRef = useRef(), rimRef = useRef(), formRef = useRef();
  useLayoutEffect(() => {
    let w = bobRef.current.offsetWidth, last = "";
    const lay = (d) => {
      last = d;
      if (w) fillRef.current.style.clipPath = `path("${scalePath(d, w)}")`;
      for (const p of rimRef.current.children) p.setAttribute("d", d);
    };
    formRef.current = shaper(FORM[durIdx], lay);
    const ro = new ResizeObserver(() => { const nw = bobRef.current?.offsetWidth || 0; if (nw !== w) { w = nw; if (last) lay(last); } });
    ro.observe(bobRef.current);
    return () => { ro.disconnect(); formRef.current.stop(); };
  }, []);
  useLayoutEffect(() => { formRef.current?.to(FORM[durIdx]); }, [durIdx]);

  const [aKey, bKey] = DUALITIES[durIdx];
  const init = gate ? pstate(GATE_PH * PERIOD, PERIOD, AMP) : pstate(0, PERIOD, AMP);
  const poleStyle = (w) => `opacity:${poleInk(w)};color:${w >= 0.5 ? "var(--color-accent)" : "inherit"}`;

  return html`<button data-stage data-pair=${durIdx} type="button" class="ms-stage pd-stage" onClick=${turn} aria-label=${`${T(t, aKey)}, ${T(t, bKey)}. ${T(t, "aTurn")}`}>
    <div class="pd-poles">
      <span ref=${aRef} data-pole data-pole-a style=${poleStyle(init.weightA)}>${T(t, aKey)}</span>
      <span ref=${bRef} data-pole data-pole-b style=${poleStyle(init.weightB)}>${T(t, bKey)}</span>
    </div>
    <div class="pd-orbit" aria-hidden="true">
      <div class="pd-bearing" ref=${armRef} style=${`transform:rotate(${init.angle.toFixed(2)}deg)`}>
        <div class="pd-weight" ref=${bobRef} data-bob data-form=${FORM[durIdx]}>
            <div class="pd-halo" style="position:absolute;left:50%;top:50%;width:15rem;height:15rem;transform:translate(-50%,-50%)"></div>
            <div ref=${fillRef} class="pd-bob" style="position:absolute;inset:0"></div>
            <svg ref=${rimRef} class="pd-rim" viewBox="0 0 1 1"><path class="b1" /><path class="b2" /><path class="e" /></svg>
        </div>
      </div>
    </div>
    <span class="pd-hint">${hint ? T(t, "tapNext") : `${durIdx + 1} / ${N}`}</span>
  </button>`;
}
