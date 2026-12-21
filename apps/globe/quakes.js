import { html } from "htm/preact";
import { useState, useEffect } from "preact/hooks";
import { useStore } from "@nanostores/preact";
import { T } from "/_rt/i18n.js";
import { useReveal } from "/_rt/skeleton.js";
import { Globe } from "/_rt/globe.js";
import { ORGANIC, shapeOf, pathOf } from "/_rt/shape.js";
import { isGate, MOCK } from "/_rt/gate.js";
import { Effect } from "/_rt/fx.js";
import { CONFIG } from "./config.js";
import { fetched, watch } from "./poll.js";

const Icon = (icon, cls) => html`<iconify-icon icon=${icon} class=${cls || ""}></iconify-icon>`;
const USGS = CONFIG.usgs;

const MAG = [["#41C06F", "#136B3A"], ["#8FBE45", "#3F6B24"], ["#D8B23C", "#6E5200"], ["#E2932F", "#985800"], ["#E7742E", "#A24810"], ["#EC5A4A", "#B63125"], ["#C94BBA", "#8E2A86"]];
const MAG_INK = [["#A1BCAB", "#304E3D"], ["#ACBB95", "#445738"], ["#C6B581", "#564618"], ["#D5AF7F", "#7F5419"], ["#E3A986", "#8F4A1F"], ["#EFA39B", "#A6352B"], ["#E2A0DA", "#8E2A86"]];
const magI = (m) => Math.max(0, Math.min(6, Math.floor(m) - 2));
const magFill = (m) => MAG[magI(m)][0];
const magColor = (m) => `light-dark(${MAG_INK[magI(m)][1]},${MAG_INK[magI(m)][0]})`;
const magSize = (m) => 2 + Math.max(0, m - 2.5) * 1.5;
const FORMS = ORGANIC.filter((n) => !["Flower", "PuffyDiamond", "Puffy"].includes(n));

const parse = (geo) => (geo.features || []).filter((f) => f && f.properties && f.properties.mag != null && f.geometry).map((f) => ({ id: f.id, mag: f.properties.mag, place: f.properties.place || "", time: f.properties.time, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], depth: f.geometry.coordinates[2] }));

function sample() {
  const n = Date.now();
  return [
    { id: "a", mag: 6.2, place: "95 км на Пд-Сх від Kije, Японія", time: n - 12 * 60e3, lon: 141.6, lat: 38.0, depth: 35 },
    { id: "b", mag: 5.1, place: "New Britain, Папуа-Нова Гвінея", time: n - 52 * 60e3, lon: 151.4, lat: -5.7, depth: 63 },
    { id: "c", mag: 4.8, place: "Central Alaska", time: n - 96 * 60e3, lon: -150.1, lat: 63.2, depth: 12 },
    { id: "d", mag: 4.3, place: "Off the coast of Chile", time: n - 150 * 60e3, lon: -72.3, lat: -33.1, depth: 24 },
    { id: "e", mag: 3.6, place: "Southern California", time: n - 210 * 60e3, lon: -117.0, lat: 34.1, depth: 8 },
    { id: "f", mag: 3.1, place: "Kepulauan Talaud, Indonesia", time: n - 320 * 60e3, lon: 126.7, lat: 4.1, depth: 41 },
  ];
}

export function quakes({ S }) {
  const t = useStore(S.t), locale = useStore(S.locale);
  const [list, setList] = useState(isGate || MOCK ? sample() : null);
  const [err, setErr] = useState(false);
  const [selId, setSelId] = useState(null);
  const [refreshed, setRefreshed] = useState(null);
  const [request, retry] = useState(0);
  const lite = document.documentElement.hasAttribute("data-ms-lite");

  useEffect(() => {
    if (isGate || MOCK) return;
    return watch(CONFIG.quakesPollMs, fetched(USGS).pipe(
      Effect.map((geo) => { if (!Array.isArray(geo?.features)) throw new Error("USGS"); return parse(geo); }),
      Effect.tap((q) => Effect.sync(() => { setList(q); setErr(false); setRefreshed(new Date()); })),
      Effect.catchCause(() => Effect.sync(() => setErr(true))),
    ));
  }, [request]);

  const top = list && list.length ? list.reduce((a, b) => (b.mag > a.mag ? b : a)) : null;
  const sel = (list && list.find((q) => q.id === selId)) || top;

  const ready = useReveal(!!list);
  if (err && !list) return html`<div class="flex flex-col items-center text-base-content/70 py-20 gap-2 text-center px-6">${Icon("lucide:cloud-off", "text-3xl")}<span role="alert">${T(t, "qStatusError")}</span><button class="btn gl-action rounded-full" onClick=${() => { setErr(false); retry(request + 1); }}>${T(t, "refresh")}</button></div>`;
  if (!ready) return html`<div role="status" class="gl-note py-10">USGS · ${T(t, "qLoading")}</div>`;

  const rtf = new Intl.RelativeTimeFormat(locale === "en" ? "en" : locale || "uk", { numeric: "auto" });
  const ago = (ms) => { const s = (Date.now() - ms) / 1000; if (s < 60) return rtf.format(-Math.round(s), "second"); if (s < 3600) return rtf.format(-Math.round(s / 60), "minute"); if (s < 86400) return rtf.format(-Math.round(s / 3600), "hour"); return rtf.format(-Math.round(s / 86400), "day"); };
  const points = list.map((q) => ({ id: q.id, lat: q.lat, lon: q.lon, r: magSize(q.mag) + (q.id === sel?.id ? 3 : 0), color: magFill(q.mag), pulse: !lite && q.id === sel?.id }));
  const recent = list.slice().sort((a, b) => b.time - a.time).slice(0, 24);
  if (sel && !recent.includes(sel)) recent.unshift(sel);

  return html`<div class="gl-quakes flex flex-col gap-4 items-center">
    <div class="w-full flex justify-center">
      <${Globe} points=${points} focus=${sel ? { lat: sel.lat, lon: sel.lon } : null} spin=${false} height=${300} onPick=${(p) => p.point && setSelId(p.point.id)} />
    </div>

    ${sel ? html`<div class="gl-epicentre" aria-live="polite">
      <div class="flex items-baseline gap-2"><span data-mag class="text-4xl font-bold tabular-nums leading-none" style=${`color:${magColor(sel.mag)}`}>M${sel.mag.toFixed(1)}</span><span class="text-sm text-base-content/70">${ago(sel.time)}</span></div>
      <strong>${sel.place}</strong>
      <div class="gl-note tabular-nums">${new Date(sel.time).toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · ${T(t, "qDepth")} ${Math.round(sel.depth)} ${T(t, "km")}</div>
      <div class="text-xs text-base-content/70 mt-0.5">${list.length} ${T(t, "count24")}</div>
    </div>` : html`<p class="gl-note">${T(t, "qEmpty")}</p>`}

    <div class="gl-note">USGS ${refreshed ? " · " + T(t, "qUpdated") + " " + refreshed.toLocaleTimeString(locale) : ""} ${err ? " · " + T(t, "qStatusError") : ""}</div>
    <div class="w-full max-w-[420px] rounded-2xl sf-raised overflow-hidden divide-y divide-base-300/40 ms-stagger">
      ${recent.map((q, i) => html`<button data-quake=${q.id} aria-pressed=${!!sel && q.id === sel.id} style=${`--i:${i};--mag:${magFill(q.mag)}`} class=${`gl-qrow w-full text-left flex items-center gap-3 px-4 py-2.5 ${sel && q.id === sel.id ? "bg-primary/10" : "sf-press"}`} onClick=${() => setSelId(q.id)} key=${q.id}>
        <span class="gl-mag" data-form=${shapeOf(q.id, FORMS)} style=${`--mag:${magFill(q.mag)}`}><svg viewBox="0 0 1 1" class="gl-form" aria-hidden="true"><path d=${pathOf(shapeOf(q.id, FORMS))} /></svg><span class="font-bold tabular-nums text-sm" style=${`color:${magColor(q.mag)}`}>${q.mag.toFixed(1)}</span></span>
        <div class="flex-1 min-w-0"><div class="font-medium truncate text-sm">${q.place}</div><div class="text-xs text-base-content/70 tabular-nums">${Math.round(q.depth)} ${T(t, "km")} · ${ago(q.time)}</div></div>
        ${sel && q.id === sel.id ? Icon("lucide:crosshair", "text-primary shrink-0") : null}
      </button>`)}
    </div>
  </div>`;
}
