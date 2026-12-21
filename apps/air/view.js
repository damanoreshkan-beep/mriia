import { html } from "htm/preact";
import { useState, useEffect, useRef, useLayoutEffect } from "preact/hooks";
import { useStore } from "@nanostores/preact";
import { T } from "/_rt/i18n.js";
import { useReveal } from "/_rt/skeleton.js";
import { shapeOf, pathOf, scalePath, shaper } from "/_rt/shape.js";
import { eaqiBand, pollutantBand, pollenBand } from "/_rt/air.js";
import { geo } from "/_rt/sensors.js";
import { isGate, MOCK, gate } from "/_rt/gate.js";
import { Effect } from "/_rt/fx.js";
import { CONFIG } from "./config.js";

const Icon = (icon, cls) => html`<iconify-icon icon=${icon} class=${cls || ""}></iconify-icon>`;
const KYIV = { lat: 50.45, lng: 30.52, place: null, located: false };
const CITIES = {
  place: KYIV,
  lviv: { lat: 49.8397, lng: 24.0297 },
  odesa: { lat: 46.4825, lng: 30.7233 },
  dnipro: { lat: 48.4647, lng: 35.0462 },
  kharkiv: { lat: 49.9935, lng: 36.2304 },
};
const CITY_KEY = "air.city.v1";
const urlFor = (lat, lng) => `${CONFIG.api}?latitude=${lat}&longitude=${lng}${CONFIG.fields}`;
const airNow = (lat, lng) => Effect.tryPromise({
  try: async () => {
    const r = await fetch(urlFor(lat, lng), { signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw 0;
    const d = await r.json();
    if (!Number.isFinite(d.current?.european_aqi)) throw new Error("AQI");
    const start = Math.max(0, (d.hourly?.time || []).findIndex((x) => x >= d.current.time));
    const hours = (d.hourly?.time || []).slice(start, start + CONFIG.hours).map((time, i) => ({
      time, aqi: d.hourly.european_aqi[start + i],
    }));
    return { current: d.current, hours };
  },
  catch: (e) => e,
});

const AQ = ["#41C06F", "#9BCB3C", "#E4C13A", "#E7742E", "#EC5A4A", "#C94BBA"];
const clamp = (b, n) => Math.max(0, Math.min(n, b));
const fillFor = (b) => AQ[clamp(b, 5)];
const AQI_KEYS = ["aqiGood", "aqiFair", "aqiModerate", "aqiPoor", "aqiVeryPoor", "aqiExtreme"];
const POLLEN_DOT = [null, fillFor(0), fillFor(2), fillFor(3), fillFor(4)];
const dot = (fill) => html`<span class="w-2 h-2 rounded-full shrink-0" aria-hidden="true" style=${`background:${fill}`}></span>`;
const grain = (p, fill) => html`<svg viewBox="0 0 1 1" class="w-3.5 h-3.5 shrink-0" aria-hidden="true" data-grain=${p.sp}><path d=${pathOf(p.form)} style=${`fill:${fill}`}></path></svg>`;
const LABEL = "font-mono text-[length:var(--ms-label)] uppercase tracking-wider text-base-content/70";
const POLLEN_KEYS = ["pnNone", "pnLow", "pnModerate", "pnHigh", "pnVeryHigh"];

const POLLUTANTS = [
  { sp: "pm2_5", f: "pm2_5", label: "PM2.5" },
  { sp: "pm10", f: "pm10", label: "PM10" },
  { sp: "o3", f: "ozone", label: "O₃" },
  { sp: "no2", f: "nitrogen_dioxide", label: "NO₂" },
  { sp: "so2", f: "sulphur_dioxide", label: "SO₂" },
];
const POLLENS = [
  { f: "grass_pollen", sp: "grass", key: "pGrass", form: "Cookie12Sided" },
  { f: "birch_pollen", sp: "birch", key: "pBirch", form: "Cookie6Sided" },
  { f: "mugwort_pollen", sp: "mugwort", key: "pMugwort", form: "Clover4Leaf" },
  { f: "ragweed_pollen", sp: "ragweed", key: "pRagweed", form: "SoftBurst" },
  { f: "alder_pollen", sp: "alder", key: "pAlder", form: "Cookie4Sided" },
  { f: "olive_pollen", sp: "olive", key: "pOlive", form: "Cookie7Sided" },
];

const hhmm = (iso) => String(iso).slice(11, 16);

function makeSample() {
  const base = "2026-07-17T";
  const wave = [72, 68, 61, 55, 58, 66, 79, 88, 92, 86, 78, 70];
  const hours = Array.from({ length: 24 }, (_, i) => ({
    time: `${base}${String(i).padStart(2, "0")}:00`,
    aqi: wave[Math.floor(i / 2)] ?? 70,
  }));
  return {
    current: {
      time: `${base}14:00`,
      european_aqi: 88, pm2_5: 42, pm10: 68, ozone: 260, nitrogen_dioxide: 55, sulphur_dioxide: 12,
      grass_pollen: 85, birch_pollen: 0, mugwort_pollen: 18, ragweed_pollen: 6, alder_pollen: 0, olive_pollen: 0,
    },
    hours,
  };
}

const gauge = (aqi, band) => {
  const R = 42, C = 2 * Math.PI * R, ARC = 0.75, frac = Math.min(1, aqi / 100);
  return html`<svg viewBox="0 0 100 100" class="w-full h-full" aria-hidden="true">
    <circle cx="50" cy="50" r=${R} fill="none" style="stroke:var(--sf-track-face)" stroke-width="7" stroke-linecap="round" stroke-dasharray=${`${(ARC * C).toFixed(1)} ${C.toFixed(1)}`} transform="rotate(135 50 50)"></circle>
    <circle cx="50" cy="50" r=${R} fill="none" stroke=${fillFor(band)} stroke-width="7" stroke-linecap="round" stroke-dasharray=${`${(frac * ARC * C).toFixed(1)} ${C.toFixed(1)}`} transform="rotate(135 50 50)"></circle>
  </svg>`;
};

function ReadingOrb({ seed, band, children }) {
  const name = shapeOf(seed);
  const orb = useRef(), fill = useRef(), rim = useRef(), form = useRef();
  useLayoutEffect(() => {
    let w = orb.current.offsetWidth, last = "";
    const lay = (d) => {
      last = d;
      if (w) fill.current.style.clipPath = `path("${scalePath(d, w)}")`;
      for (const p of rim.current.children) p.setAttribute("d", d);
    };
    form.current = shaper(name, lay);
    const ro = new ResizeObserver(() => { const nw = orb.current?.offsetWidth || 0; if (nw !== w) { w = nw; if (last) lay(last); } });
    ro.observe(orb.current);
    return () => { ro.disconnect(); form.current.stop(); };
  }, []);
  useLayoutEffect(() => { form.current?.to(name); }, [name]);
  return html`<div ref=${orb} data-orb data-form=${name} class="air-orb" style=${`--band:${fillFor(band)}`}>
    <div ref=${fill} class="air-fill" aria-hidden="true"></div>
    <svg ref=${rim} class="air-rim" viewBox="0 0 1 1" aria-hidden="true"><path class="b1"></path><path class="b2"></path><path class="e"></path></svg>
    <div class="air-gauge">${children}</div>
  </div>`;
}

export function air({ S }) {
  const t = useStore(S.t), locale = useStore(S.locale);
  const [city, setCity] = useState(() => {
    try {
      const key = localStorage.getItem(CITY_KEY);
      if (key === "myLocation" || Object.hasOwn(CITIES, key)) return key;
    } catch { return ""; }
    return "";
  });
  const [gps, setGps] = useState(null);
  const [denied, setDenied] = useState(false);
  const [hour, setHour] = useState(null);
  const [request, retry] = useState(0);
  const auto = city === "myLocation";
  const loc = auto ? gps || KYIV : CITIES[city] || KYIV;
  const name = auto && gps ? gps.place || T(t, "myLocation") : T(t, auto || !city ? "place" : city);
  const [data, setData] = useState(isGate || MOCK ? makeSample() : null);
  const [err, setErr] = useState(false);

  const changeCity = (value) => {
    if (!isGate && !MOCK) setData(null);
    setHour(null); setErr(false); setDenied(false); setGps(null); setCity(value);
    retry((r) => r + 1);
    try { localStorage.setItem(CITY_KEY, value); } catch { return; }
  };

  useEffect(() => {
    if (!auto || isGate || MOCK) return;
    if (!geo.supported) { setDenied(true); return; }
    let live = true;
    let stop = () => {};
    stop = geo.watch(
      (fix) => {
        if (!live) return;
        stop();
        setGps({ lat: fix.lat, lng: fix.lng });
        setData(null); setErr(false);
        fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${fix.lat}&longitude=${fix.lng}&localityLanguage=${locale}`)
          .then((r) => r.json())
          .then((g) => { const name = g.city || g.locality || g.principalSubdivision; if (live && name) setGps((l) => ({ ...l, place: name })); })
          .catch(() => {});
      },
      () => { stop(); if (live) setDenied(true); },
    );
    return () => { live = false; stop(); };
  }, [auto, request]);

  useEffect(() => {
    if (isGate || MOCK || (auto && !gps && !denied)) return;
    const reading = airNow(loc.lat, loc.lng).pipe(
      Effect.tap((d) => Effect.sync(() => { setData(d); setErr(false); })),
      Effect.catchCause(() => Effect.sync(() => setErr(true))),
    );
    const fiber = Effect.runFork(reading.pipe(Effect.forkChild, Effect.andThen(Effect.sleep(CONFIG.pollMs)), Effect.forever));
    return () => fiber.interruptUnsafe();
  }, [loc.lat, loc.lng, request, denied, !!gps]);

  const picker = html`<div class="air-place">
    <label>${Icon("lucide:map-pin")}<select aria-label=${T(t, "chooseCity")} value=${city || "place"} onChange=${(e) => changeCity(e.currentTarget.value)}>
      ${[...Object.keys(CITIES), "myLocation"].map((key) => html`<option key=${key} value=${key}>${T(t, key)}</option>`)}
    </select></label>
    <span>${T(t, denied ? "denied" : auto ? "geoSource" : city ? "selected" : "defaultCity")}</span>
  </div>`;
  const ready = useReveal(!!data);
  if (!ready || !data) return html`<div data-air data-ready="0" class="flex flex-col gap-[var(--ms-gap)] items-center">
    ${picker}
    ${err ? html`<div role="alert" data-empty class="flex flex-col items-center text-muted py-16 gap-2 text-center px-6"><span data-mascot aria-hidden="true"></span>${Icon("lucide:cloud-off", "text-4xl")}<span class="font-medium">${T(t, "statusError")}</span><button class="btn rounded-full" onClick=${() => changeCity(city)}>${T(t, "refresh")}</button></div>`
      : html`<p role="status" class="text-muted py-10">${T(t, "loading")}</p>`}
  </div>`;

  const c = data.current;
  const aqi = Math.round(c.european_aqi ?? 0), band = eaqiBand(c.european_aqi);

  const hrs = data.hours || [];
  const index = Math.max(0, hrs.findIndex((h) => h.time === hour));
  const selected = hrs[index];
  const info = selected ? hhmm(selected.time) + " · AQI " + (selected.aqi ?? "—") : "";
  const H = 84, cap = Math.max(100, ...hrs.map((h) => h.aqi || 0)), yOf = (v) => H - (Math.min(cap, v) / cap) * (H - 4), bw = hrs.length ? 100 / hrs.length : 100;
  const ticks = hrs.map((h, i) => ({ i, label: hhmm(h.time) })).filter((_, i) => i % 6 === 0);

  const active = POLLENS.map((p) => ({ ...p, v: c[p.f] })).filter((p) => p.v != null && p.v > 0).sort((a, b2) => b2.v - a.v);

  return html`<div data-air data-ready="1" data-band=${band} class="flex flex-col gap-[calc(var(--ms-gap)*1.5)] items-center">
    ${picker}
    <!-- current AQI gauge in the place's form: the number is ink; the band is the arc's hue -->
    <${ReadingOrb} seed=${`${loc.lat.toFixed(1)},${loc.lng.toFixed(1)}`} band=${band}>
      ${gauge(aqi, band)}
      <div class="absolute flex flex-col items-center">
        <div data-aqi class="text-5xl font-bold tabular-nums leading-none">${aqi}</div>
        <div class=${`${LABEL} mt-1`}>AQI</div>
      </div>
    <//>
    <div class="flex flex-col items-center gap-0.5 -mt-1 text-center px-[var(--ms-pad)]">
      <div class="text-lg font-bold inline-flex items-center gap-2">${dot(fillFor(band))}${T(t, AQI_KEYS[clamp(band, 5)])}</div>
      <div class="text-sm text-muted inline-flex items-center gap-1" data-live>${Icon("lucide:map-pin", "text-[0.85em]")}${name} · ${T(t, "updated")} ${hhmm(c.time)}${err ? " · " + T(t, "statusError") : ""}</div>
    </div>

    <!-- 24-hour forecast -->
    <div class="w-full max-w-[420px] flex flex-col gap-1">
      <div class=${`${LABEL} px-1`}>${T(t, "forecastLabel")}</div>
      ${selected ? html`<div data-forecast class="sf-inset rounded-[var(--ms-r-in)] p-2 pb-1 flex flex-col gap-1">
        <div class="air-timeline">
        <svg aria-hidden="true" viewBox=${`0 0 100 ${H}`} class="w-full" style="height:96px" preserveAspectRatio="none">
          ${hrs.map((h, i) => h.aqi == null ? null : html`<rect opacity=${index === i ? 1 : .65} x=${(i * bw + bw * 0.12).toFixed(2)} y=${yOf(h.aqi).toFixed(2)} width=${(bw * 0.76).toFixed(2)} height=${Math.max(0.6, H - yOf(h.aqi)).toFixed(2)} rx="0.5" fill=${fillFor(eaqiBand(h.aqi))} key=${i}></rect>`)}
          <line x1=${(index + .5) * bw} x2=${(index + .5) * bw} y1="0" y2=${H} vector-effect="non-scaling-stroke" stroke="currentColor" stroke-width="1.5" />
        </svg>
        <input type="range" min="0" max=${hrs.length - 1} value=${index} aria-label=${T(t, "forecastLabel")} aria-valuetext=${info} onInput=${(e) => setHour(hrs[Number(e.currentTarget.value)].time)} />
        </div>
        <div class="relative h-4 font-mono text-[length:var(--ms-label)] text-muted">
          ${ticks.map((d) => html`<span class="absolute -translate-x-1/2 whitespace-nowrap" style=${`left:${Math.min(94, Math.max(4, (d.i + 0.5) * bw)).toFixed(1)}%`} key=${d.i}>${d.label}</span>`)}
        </div>
        <output class="air-detail"><span>${hhmm(selected.time)}</span><strong>AQI ${selected.aqi ?? "—"}</strong></output>
      </div>` : html`<p class="text-muted">${T(t, "noForecast")}</p>`}
    </div>

    <!-- pollutants: each value carries its own EEA sub-index band as the dot beside it -->
    <div class="ms-stagger w-full max-w-[420px] flex flex-col gap-1">
      <div class=${`${LABEL} px-1 mb-0.5`}>${T(t, "pollutantsLabel")}</div>
      ${POLLUTANTS.map((p, i) => {
        const v = c[p.f], pb = pollutantBand(p.sp, v);
        return html`<div class="flex items-center justify-between gap-2 py-1.5 border-b border-base-300/50 last:border-0" style=${`--i:${i + 1}`} key=${p.sp}>
          <span class="font-mono text-sm font-semibold shrink-0">${p.label}</span>
          <span class="flex items-baseline gap-1.5 min-w-0">
            ${pb >= 0 ? dot(fillFor(pb)) : html`<span class="w-2 h-2 rounded-full sf-inset shrink-0" aria-hidden="true"></span>`}
            <span class="tabular-nums font-bold text-lg">${v != null ? Math.round(v) : "—"}</span>
            <span class="font-mono text-[length:var(--ms-label)] text-muted @max-[240px]:hidden">µg/m³</span>
          </span>
        </div>`;
      })}
    </div>

    <!-- pollen: active species, banded -->
    <div class="ms-stagger w-full max-w-[420px] flex flex-col gap-1">
      <div class=${`${LABEL} px-1 mb-0.5`}>${T(t, "pollenLabel")}</div>
      ${active.length ? active.map((p, i) => {
        const pb = pollenBand(p.sp, p.v);
        return html`<div class="flex items-center gap-2 py-1.5 border-b border-base-300/50 last:border-0" style=${`--i:${i + 1}`} key=${p.sp}>
          ${grain(p, POLLEN_DOT[pb] || "var(--sf-track-face)")}
          <span class="font-medium truncate flex-1 min-w-0">${T(t, p.key)}</span>
          <span class="text-sm font-semibold shrink-0">${T(t, POLLEN_KEYS[pb])}</span>
          <span class="tabular-nums font-mono text-[length:var(--ms-label)] text-muted text-right shrink-0 @max-[280px]:hidden">${Math.round(p.v)} ${T(t, "grains")}</span>
        </div>`;
      }) : html`<div class="flex items-center gap-2 py-1.5 text-muted"><span class="w-2 h-2 rounded-full sf-inset shrink-0"></span><span>${T(t, "pnNone")}</span></div>`}
    </div>
  </div>`;
}
