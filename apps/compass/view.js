import { html } from "htm/preact";
import { useState, useEffect, useRef, useMemo } from "preact/hooks";
import { useStore } from "@nanostores/preact";
import { T } from "/_rt/i18n.js";
import { compass } from "/_rt/sensors.js";
import { declination, decimalYear, inRange } from "/_rt/geomag.js";
import { isGate, MOCK } from "/_rt/gate.js";

const Icon = (icon, cls) => html`<iconify-icon icon=${icon} class=${cls || ""}></iconify-icon>`;
const SAMPLE = { lat: 50.4501, lng: 30.5234, accuracy: 12 };

const norm = (d) => ((d % 360) + 360) % 360;
const POINTS = ["nN", "nNNE", "nNE", "nENE", "nE", "nESE", "nSE", "nSSE", "nS", "nSSW", "nSW", "nWSW", "nW", "nWNW", "nNW", "nNNW"];
const pointKey = (deg) => POINTS[Math.round(norm(deg) / 22.5) % 16];

const marks = (step, size) => Array.from({ length: 144 / step }, (_, i) => {
  const rad = i * step * Math.PI / 72;
  const point = (r) => `${(170 + Math.sin(rad) * r).toFixed(2)} ${(170 - Math.cos(rad) * r).toFixed(2)}`;
  return `M${point(158)}L${point(158 - size)}`;
}).join("");

const ticks = [marks(1, 6), marks(4, 12), marks(12, 21)];

function rose(t) {
  return html`<svg viewBox="0 0 340 340" fill="none" stroke="currentColor" aria-hidden="true">
    <circle cx="170" cy="170" r="164" opacity=".36"/>
    <circle cx="170" cy="170" r="130" opacity=".48"/>
    <circle cx="170" cy="170" r="98" opacity=".65"/>
    <circle cx="170" cy="170" r="78" stroke-dasharray=".1 3.2" stroke-width="1.6"/>
    <path d=${ticks[0]} class="rose-fine" opacity=".56"/>
    <path d=${ticks[1]} stroke-width="1.15"/>
    <path d=${ticks[2]} stroke-width="1.65" stroke="var(--color-secondary)"/>
    ${[[170, 56], [284, 170], [170, 284], [56, 170]].map(([x, y], i) => html`<text key=${i} x=${x} y=${y + 6}
      fill=${i ? "currentColor" : "var(--color-accent)"} stroke="none" text-anchor="middle" font-size="17" font-weight="570">${T(t, POINTS[i*4])}</text>`)}
    ${Array.from({ length: 8 }, (_, i) => {
      const y = i % 2 ? 109 : 78;
      return html`<g key=${i} transform=${`rotate(${i*45} 170 170)`}>
        <path d=${`M170 ${y}L181 160L170 170L159 160Z`} stroke="var(--color-secondary)" fill="var(--color-base-100)"/>
        <path d=${`M170 ${y}V170L159 160Z`} stroke="none" fill=${i ? "currentColor" : "var(--color-accent)"} />
      </g>`;
    })}
    <circle cx="170" cy="170" r="7" stroke="none" fill="var(--color-secondary)"/>
    <circle cx="170" cy="170" r="3" stroke="none" fill="var(--color-base-100)"/>
  </svg>`;
}

export function compassView({ S }) {
  const t = useStore(S.t);
  const year = decimalYear();
  const stale = !inRange(year);
  const seed = isGate || MOCK ? (stale ? null : declination(SAMPLE.lat, SAMPLE.lng, 0, year)) : null;
  const [shown, setShown] = useState(isGate || MOCK ? norm(seed || 0) : null);
  const [dec, setDec] = useState(seed);
  const [geoState, setGeoState] = useState(isGate || MOCK ? "ok" : null);
  const [needPerm, setNeedPerm] = useState(false);
  const stopRef = useRef(null);

  const listen = () => compass.start((deg, m) => { setShown(deg); setDec(m.declination); setGeoState(m.geo); });
  useEffect(() => {
    if (isGate || MOCK) return;
    if (!compass.supported) return;
    if (compass.needsPermission) { setNeedPerm(true); return; }
    stopRef.current = listen();
    return () => stopRef.current?.();
  }, []);
  useEffect(() => () => stopRef.current?.(), []);

  const grant = async () => {
    if (await compass.request()) { setNeedPerm(false); stopRef.current = listen(); }
  };

  const isTrue = dec != null;
  const card = useMemo(() => rose(t), [t]);
  const status = needPerm || !compass.supported ? "sensorOff" : "waiting";

  return html`<div data-compass data-true=${isTrue ? "1" : "0"} data-sensor=${needPerm ? "ask" : compass.supported || isGate || MOCK ? "ok" : "none"} class="flex flex-col items-center gap-[var(--ms-gap)]">
    <div class="rose-heading">
      <h1>${T(t, "title")}</h1>
      <span data-hdg>${shown == null ? "— °" : `${Math.round(norm(shown)) % 360}°`}</span>
    </div>

    <div data-rose>
      <div style=${`transform:rotate(${shown == null ? 0 : -shown}deg)`}>${card}</div>
    </div>

    <div class="rose-state">
      <span>${T(t, isTrue ? "trueHdg" : "magHdg")}</span>
      <strong>${shown == null ? T(t, status) : T(t, pointKey(shown))}</strong>
    </div>

    <div class="flex flex-col items-center gap-1.5 text-sm min-h-12">
      ${needPerm ? html`<button id="perm" data-perm class="btn btn-sm btn-primary rounded-full gap-2" onClick=${grant}>${Icon("lucide:compass")}${T(t, "enable")}</button>`
        : !compass.supported ? html`<span class="text-error flex items-center gap-1">${Icon("lucide:compass")}${T(t, "noCompass")}</span>` : null}

      ${dec != null ? html`<span data-dec data-live class="text-base-content/70 flex items-center gap-1.5 font-mono tabular-nums">
          ${Icon("lucide:magnet", "text-[0.9em]")}${T(t, "decl")} ${dec >= 0 ? "+" : "−"}${Math.abs(dec).toFixed(1)}°${dec >= 0 ? T(t, "east") : T(t, "west")}
        </span>`
        : stale ? html`<span class="text-warning flex items-center gap-1">${Icon("lucide:triangle-alert")}${T(t, "expired")}</span>`
        : geoState ? html`<span data-nodec class="text-warning flex items-center gap-1.5 text-center">${Icon("lucide:map-pin-off", "shrink-0")}${T(t, geoState === "denied" ? "noPerm" : "noPos")}</span>`
        : null}

      ${dec != null ? html`<span class="font-mono text-[length:var(--ms-label)] tracking-wider text-muted">${T(t, "model")}</span>` : null}
    </div>
  </div>`;
}
