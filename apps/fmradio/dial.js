import { html } from "htm/preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { T } from "/_rt/i18n.js";
import { haptic } from "/_rt/sensors.js";
import { LOW, HIGH, PITCH, STEP_HZ, dialGesture, fmMhz, keyTick } from "./tuning.js";

const width = (HIGH - LOW) * PITCH;
const x = (tick) => (tick - LOW) * PITCH;
const ticks = Array.from({ length: HIGH - LOW + 1 }, (_, i) => LOW + i);
const major = (tick) => tick === LOW || tick % 10 === 0;
const marks = (test, height) => ticks.filter(test).map((tick) => `M${x(tick)} 46v-${height}`).join("");
const fine = marks((tick) => tick % 5, 12);
const half = marks((tick) => !major(tick) && tick % 5 === 0, 23);
const full = marks(major, 32);

function graduations(stations, saved) {
  const fav = new Set(saved.map((s) => s.freq));
  const signals = new Set([...stations.map((s) => s.freq), ...fav]);
  return html`<svg width=${width} height="76" aria-hidden="true">
    <g stroke="currentColor" stroke-linecap="round">
      <path d=${fine} opacity=".45"/><path d=${half} stroke-width="1.5" opacity=".8"/>
      <path d=${full} stroke-width="2"/>
    </g>
    ${ticks.filter(major).map((n) => html`<text key=${n} x=${x(n)} y="69" text-anchor="middle" fill="currentColor">${n / 10}</text>`)}
    ${[...signals].map((hz) => html`<circle key=${hz} cx=${x(hz / STEP_HZ)} cy="6" r=${fav.has(hz) ? 3.5 : 2}
      fill=${fav.has(hz) ? "var(--app-accent)" : "currentColor"}/>`)}
  </svg>`;
}

export function Dial({ freq, tune, stations, saved, t }) {
  const finger = useRef(null);
  useEffect(() => () => clearTimeout(finger.current?.timer), []);
  const [offset, setOffset] = useState(null);
  const scale = useMemo(() => graduations(stations, saved), [stations, saved]);
  const tick = freq / STEP_HZ, pos = offset ?? tick;
  const value = fmMhz(Math.round(pos) * STEP_HZ), unit = T(t, "unitMhz");

  function down(e) {
    if (finger.current || e.isPrimary === false || e.button !== 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    finger.current = {
      id: e.pointerId, move: dialGesture(tick, e.clientX, e.clientY), centre: rect.left + rect.width / 2,
      last: tick, sent: tick, at: -Infinity, buzz: -Infinity,
    };
    if (e.isTrusted) {
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { cancel(e); }
    }
  }
  function update(e, finish) {
    const f = finger.current;
    if (!f || f.id !== e.pointerId) return;
    const next = f.move(e.clientX, e.clientY, finish, f.centre);
    if (next != null) {
      const n = Math.round(next), now = performance.now();
      if (n !== f.last && now - f.buzz >= 45) { haptic.tick(); f.buzz = now; }
      f.last = n;
      const send = () => {
        f.at = performance.now();
        f.sent = n;
        tune(n * STEP_HZ);
      };
      clearTimeout(f.timer);
      if (n !== f.sent) {
        if (finish || now - f.at >= 85) send();
        else f.timer = setTimeout(send, 85 - (now - f.at));
      }
      if (!finish) setOffset(next);
    }
    if (finish) cancel(e);
  }
  function cancel(e) {
    if (finger.current?.id !== e.pointerId) return;
    clearTimeout(finger.current.timer);
    finger.current = null;
    setOffset(null);
  }
  function keys(e) {
    const n = keyTick(tick, e.key);
    if (n === null) return;
    e.preventDefault();
    if (n !== tick) { haptic.tick(); tune(n * STEP_HZ); }
  }
  return html`<div class="fm-tuner">
    <div class="fm-readout">
      <button type="button" class="btn btn-circle btn-ghost" data-tune-down data-haptic="tick" disabled=${tick <= LOW}
        aria-label=${T(t, "tuneDown")} onClick=${() => tune(freq - STEP_HZ)}><iconify-icon icon="lucide:minus"></iconify-icon></button>
      <div class="fm-digits" aria-hidden="true">${value}<span>${unit}</span></div>
      <button type="button" class="btn btn-circle btn-ghost" data-tune-up data-haptic="tick" disabled=${tick >= HIGH}
        aria-label=${T(t, "tuneUp")} onClick=${() => tune(freq + STEP_HZ)}><iconify-icon icon="lucide:plus"></iconify-icon></button>
    </div>
    <div id="band" data-band role="slider" tabindex="0" aria-label=${T(t, "band")}
      aria-valuemin=${LOW / 10} aria-valuemax=${HIGH / 10} aria-valuenow=${value} aria-valuetext=${value + " " + unit}
      data-moving=${offset !== null} onKeyDown=${keys} onPointerDown=${down}
      onPointerMove=${(e) => update(e, false)} onPointerUp=${(e) => update(e, true)}
      onPointerCancel=${cancel} onLostPointerCapture=${cancel}>
      <div class="fm-track" style=${`transform:translateX(${-x(pos)}px)`}>${scale}</div>
      <div class="fm-needle" aria-hidden="true"></div>
    </div>
  </div>`;
}
