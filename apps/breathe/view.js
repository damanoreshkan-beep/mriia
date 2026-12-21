import { html } from "htm/preact";
import { useState, useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { useStore } from "@nanostores/preact";
import { $displayMode, liteDisplay } from "/_rt/perf.js";
import { T } from "/_rt/i18n.js";
import { Segmented, Transport } from "/_rt/ui.js";
import { scalePath, shaper } from "/_rt/shape.js";

const TECHS = {
  box: { name: "tBox", sub: "sBox", in: 4, h1: 4, out: 4, h2: 4 },
  "478": { name: "t478", sub: "s478", in: 4, h1: 7, out: 8, h2: 0 },
  coherent: { name: "tCoherent", sub: "sCoherent", in: 5, h1: 0, out: 5, h2: 0 },
  calm: { name: "tCalm", sub: "sCalm", in: 4, h1: 0, out: 6, h2: 0 },
};
const ORDER = ["box", "478", "coherent", "calm"];
const FORM = { box: "PuffyDiamond", "478": "Puffy", coherent: "Cookie12Sided", calm: "Flower" };
const ease = (p) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);
const readTech = () => { try { const k = localStorage.getItem("breathe.tech"); return TECHS[k] ? k : "box"; } catch { return "box"; } };

export function breathe({ S }) {
  const t = useStore(S.t);
  const loc = useStore(S.locale);
  const [tech, setTech] = useState(readTech);
  const [playing, setPlaying] = useState(true);
  const quiet = liteDisplay(useStore($displayMode)) || globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const progress = useRef(0), target = useRef(tech);
  const orbRef = useRef(), phaseRef = useRef(), countRef = useRef();
  const fill = useRef(), rim = useRef(), form = useRef();

  useLayoutEffect(() => {
    let w = orbRef.current.offsetWidth, last = "";
    const lay = (d) => {
      last = d;
      if (w) fill.current.style.clipPath = `path("${scalePath(d, w)}")`;
      for (const p of rim.current.children) p.setAttribute("d", d);
    };
    form.current = shaper(FORM[tech], lay);
    const ro = new ResizeObserver(() => { const nw = orbRef.current?.offsetWidth || 0; if (nw !== w) { w = nw; if (last) lay(last); } });
    ro.observe(orbRef.current);
    return () => { ro.disconnect(); form.current.stop(); };
  }, []);
  useLayoutEffect(() => { form.current?.to(FORM[tech]); }, [tech]);

  const choose = (k) => { setTech(k); try { localStorage.setItem("breathe.tech", k); } catch { } };

  useEffect(() => {
    if (target.current !== tech) { target.current = tech; progress.current = 0; }
    const c = TECHS[tech], total = c.in + c.h1 + c.out + c.h2;
    const label = { in: T(t, "pIn"), hold: T(t, "pHold"), out: T(t, "pOut") };
    let raf, timer, start = null;
    const loop = () => {
      const now = performance.now();
      const elapsed = start == null ? progress.current : now - start;
      const el = (elapsed / 1000) % total;
      let scale, ph, rem;
      if (el < c.in) { scale = 0.55 + 0.45 * ease(el / c.in); ph = "in"; rem = c.in - el; }
      else if (el < c.in + c.h1) { scale = 1; ph = "hold"; rem = c.in + c.h1 - el; }
      else if (el < c.in + c.h1 + c.out) { scale = 1 - 0.45 * ease((el - c.in - c.h1) / c.out); ph = "out"; rem = c.in + c.h1 + c.out - el; }
      else { scale = 0.55; ph = "hold"; rem = total - el; }
      if (orbRef.current) orbRef.current.style.transform = `scale(${(quiet ? .85 : scale).toFixed(3)})`;
      const seconds = String(Math.ceil(rem));
      if (phaseRef.current?.textContent !== label[ph]) phaseRef.current.textContent = label[ph];
      if (countRef.current?.textContent !== seconds) countRef.current.textContent = seconds;
      if (start == null) return;
      if (quiet) timer = setTimeout(loop, 1002 - (elapsed % 1000));
      else raf = requestAnimationFrame(loop);
    };
    const pause = () => {
      if (start != null) progress.current = performance.now() - start;
      start = null;
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
    const sync = () => {
      pause();
      if (playing && !document.hidden) start = performance.now() - progress.current;
      loop();
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => { pause(); document.removeEventListener("visibilitychange", sync); };
  }, [tech, playing, quiet, t]);

  const c = TECHS[tech];
  return html`<div data-breathe data-tech-sel=${tech} data-playing=${playing ? "1" : "0"} class="br-session">
    <div class="br-heading">
      <h1>${T(t, c.name)}</h1>
      <span>${[c.in, c.h1, c.out, c.h2].filter(Boolean).join(" · ")}</span>
    </div>
    <div class="br-menu">
      <${Segmented} attr="data-tech" scroll label=${T(t, "tabBreathe")}
        items=${ORDER.map((k) => ({ id: k, label: T(t, TECHS[k].name), title: T(t, TECHS[k].sub) }))} value=${tech} onChange=${choose} />
    </div>

    <div class="br-wheel">
      <div ref=${orbRef} data-orb data-form=${FORM[tech]} class="br-orb" aria-hidden="true">
        <div ref=${fill} class="br-fill"></div>
        <svg ref=${rim} class="br-rim" viewBox="0 0 1 1"><path class="b1" /><path class="b2" /><path class="e" /></svg>
      </div>
      <div class="br-timer" role="timer">
        <span ref=${phaseRef} data-phase></span>
        <span ref=${countRef} data-seconds></span>
      </div>
    </div>
    <div class="br-action">
      <${Transport} form locale=${loc} playing=${playing} onToggle=${() => setPlaying((p) => !p)} />
      <span>${playing ? T(t, "aPause") : T(t, "aStart")}</span>
    </div>
  </div>`;
}
