import { html } from "htm/preact";
import { useState, useEffect, useRef, useLayoutEffect } from "preact/hooks";
import { useStore } from "@nanostores/preact";
import { T } from "/_rt/i18n.js";
import { useReveal } from "/_rt/skeleton.js";
import { Panel } from "/_rt/ui.js";
import { shapeOf, shaper } from "/_rt/shape.js";
import { isGate, MOCK, gate } from "/_rt/gate.js";
import { Effect } from "/_rt/fx.js";
import { CONFIG } from "./config.js";

const Icon = (icon, cls) => html`<iconify-icon icon=${icon} class=${cls || ""}></iconify-icon>`;
const LABEL = "font-mono text-[length:var(--ms-label)] uppercase tracking-wider text-base-content/70";
const KP_URL = CONFIG.kpUrl;
const WIND_URL = CONFIG.windUrl;
const tried = (fx) => Effect.tryPromise({ try: async () => fx(), catch: (e) => e });
const windOf = (wR) => tried(async () => (await wR.json())?.[0]?.proton_speed ?? null).pipe(Effect.catch(() => Effect.succeed(null)));
const spaceWeather = Effect.all([tried(() => fetch(KP_URL, { signal: AbortSignal.timeout(12000) })), tried(() => fetch(WIND_URL, { signal: AbortSignal.timeout(12000) })).pipe(Effect.catch(() => Effect.succeed(null)))], { concurrency: "unbounded" }).pipe(
  Effect.flatMap(([kpR, wR]) => (!kpR.ok ? Effect.fail(0) : tried(() => kpR.json()).pipe(
    Effect.flatMap((rows) => {
      const entries = Array.isArray(rows) ? rows.filter((e) => e && e.kp != null && Number.isFinite(Number(e.kp)) && Number.isFinite(parseUTC(e.time_tag).getTime())) : [];
      if (!entries.length) return Effect.fail(0);
      return windOf(wR).pipe(Effect.map((wind) => ({ entries, wind })));
    }),
  ))),
);
const every = (ms, step) => step.pipe(Effect.forkChild, Effect.andThen(Effect.sleep(ms)), Effect.forever);

const kpIdx = (kp) => Math.max(0, Math.min(9, Math.floor(kp)));
const kpFill = (kp) => `var(--kp-${kpIdx(kp)})`;
const gLevel = (kp) => kp >= 5 ? Math.min(5, Math.floor(kp) - 4) : 0;
const SEV = ["", "gMinor", "gModerate", "gStrong", "gSevere", "gExtreme"];
const auroraLat = (kp) => Math.round(67 - kp * 1.9);
const hhmm = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const parseUTC = (s) => new Date(String(s).endsWith("Z") ? s : s + "Z");

function makeSample() {
  const kps = [2.33, 2.67, 3.33, 4.00, 4.67, 5.00, 5.67, 6.00, 5.33, 4.33, 3.67, 3.00];
  const base = Date.now();
  return { entries: kps.map((kp, i) => ({ time_tag: new Date(base + (i - 5) * 3 * 3600e3).toISOString().slice(0, 19), kp, observed: i <= 5 ? "observed" : "predicted" })), wind: 512 };
}

const gauge = (kp) => {
  const R = 42, C = 2 * Math.PI * R, ARC = 0.75, frac = Math.min(1, kp / 9);
  return html`<svg viewBox="0 0 100 100" class="w-36 h-36">
    <circle cx="50" cy="50" r=${R} fill="none" class="text-base-300" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-dasharray=${`${(ARC * C).toFixed(1)} ${C.toFixed(1)}`} transform="rotate(135 50 50)"></circle>
    <circle cx="50" cy="50" r=${R} fill="none" stroke=${kpFill(kp)} stroke-width="7" stroke-linecap="round" stroke-dasharray=${`${(frac * ARC * C).toFixed(1)} ${C.toFixed(1)}`} transform="rotate(135 50 50)"></circle>
  </svg>`;
};

const stateOf = (kp, g) => g > 0 ? `g${g}` : kp >= 4 ? "active" : "quiet";
const formOf = (state) => shapeOf(`kp:${state}`);
function StateForm({ state, kp }) {
  const path = useRef(), form = useRef();
  useLayoutEffect(() => {
    form.current = shaper(formOf(state), (d) => path.current?.setAttribute("d", d));
    return () => form.current.stop();
  }, []);
  useLayoutEffect(() => { form.current.to(formOf(state)); }, [state]);
  return html`<svg aria-hidden="true" viewBox="0 0 1 1" data-state-form=${state} data-form=${formOf(state)} class="kp-form" style=${`--kp-c:${kpFill(kp)}`}><path ref=${path} /></svg>`;
}

export function kp({ S }) {
  const t = useStore(S.t), locale = useStore(S.locale);
  const [data, setData] = useState(isGate || MOCK ? makeSample() : null);
  const [err, setErr] = useState(false);
  const [stamp, pick] = useState(null);
  const [request, retry] = useState(0);

  useEffect(() => {
    if (isGate || MOCK) return;
    const fiber = Effect.runFork(every(CONFIG.pollMs, spaceWeather.pipe(
      Effect.tap((d) => Effect.sync(() => { setData(d); setErr(false); })),
      Effect.catchCause(() => Effect.sync(() => setErr(true))),
    )));
    return () => fiber.interruptUnsafe();
  }, [request]);

  const ready = useReveal(!!data);
  if (err && !data) return html`<div data-empty class="flex flex-col items-center text-muted py-16 gap-2 text-center px-6"><span data-mascot aria-hidden="true"></span>${Icon("lucide:cloud-off", "text-4xl")}<span class="font-medium">${T(t, "statusError")}</span><button class="btn rounded-full" onClick=${() => { setErr(false); retry(request + 1); }}>${T(t, "refresh")}</button></div>`;
  if (!ready || !data) return html`<div role="status" class="text-center text-muted py-10" data-loading>${T(t, "kpLoading")}</div>`;

  const entries = (data.entries || []).filter((e) => e && e.kp != null);
  const observed = entries.filter((e) => e.observed === "observed");
  const cur = observed[observed.length - 1] || entries[entries.length - 1];
  const kpNow = Number(cur.kp), g = gLevel(kpNow);
  const ci = entries.indexOf(cur);
  const win = entries.slice(Math.max(0, ci - 4));
  const current = Math.max(0, win.indexOf(cur));
  const index = Math.max(0, win.findIndex((e) => e.time_tag === stamp));
  const selected = stamp && win[index]?.time_tag === stamp ? index : current;
  const interval = win[selected];
  const stampAt = parseUTC(interval.time_tag);
  const moment = stampAt.toLocaleDateString(locale, { day: "numeric", month: "short" }) + " · " + hhmm(stampAt) + "–" + hhmm(new Date(stampAt.getTime() + 10800000));
  const value = "Kp " + Number(interval.kp).toFixed(1);
  const peak = Math.max(...win.slice(current).map((e) => Number(e.kp)));
  const H = 92, yOf = (v) => H - (Math.min(9, v) / 9) * (H - 4), bw = 100 / win.length;

  const days = []; let last = "";
  win.forEach((e, i) => { const d = parseUTC(e.time_tag); const k = d.toISOString().slice(0, 10); if (k !== last) { days.push({ x: (i + 0.5) * bw, label: d.toLocaleDateString(locale === "en" ? "en-GB" : locale || "uk", { weekday: "short", day: "numeric" }) }); last = k; } });

  const stat = (i, icon, label, value, unit) => html`<${Panel} style=${`--i:${i}`}><div class="flex flex-col gap-0.5">
    <div class=${`${LABEL} flex items-center gap-1`}>${Icon(icon)}${T(t, label)}</div>
    <div class="text-xl font-bold tabular-nums">${value}<span class="text-sm font-medium text-muted ml-1">${unit ? T(t, unit) : ""}</span></div>
  </div><//>`;

  return html`<div class="flex flex-col gap-[var(--ms-gap)] items-center" data-g=${g} data-storm=${g > 0}>
    <div class="kp-reading">
    <!-- current Kp gauge: the arc carries the scale's colour, the reading is ink -->
    <div class="relative w-36 h-36 flex items-center justify-center">
      ${gauge(kpNow)}
      <div class="absolute flex flex-col items-center">
        <div data-kp class="text-4xl font-bold tabular-nums leading-none">${kpNow.toFixed(1)}</div>
        <div class=${`${LABEL} mt-1`}>Kp</div>
      </div>
    </div>
    <div class="flex flex-col items-center gap-0.5 -mt-1">
      <div class="text-lg font-bold flex items-center gap-2"><${StateForm} state=${stateOf(kpNow, g)} kp=${kpNow} /><span>${g > 0 ? `G${g} · ${T(t, SEV[g])}` : T(t, kpNow >= 4 ? "stActive" : "stQuiet")}</span></div>
      <div class="text-sm text-muted">${T(t, "updated")} ${hhmm(parseUTC(cur.time_tag))}</div>
      <span class="tabular-nums">${T(t, "peak")} · Kp ${peak.toFixed(1)}</span>
      ${err ? html`<p role="status" class="text-sm text-muted">${T(t, "statusError")}</p>` : null}
    </div>
    </div>

    <!-- 3-day Kp forecast -->
    <div class="w-full max-w-[420px] flex flex-col gap-1" data-forecast=${win.length}>
      <div class="kp-key"><span>${T(t, "forecast")}</span><span>${T(t, "threshold")} Kp 5</span></div>
      <div class="kp-chart">
      <svg aria-hidden="true" viewBox=${`0 0 100 ${H}`} class="w-full" style="height:120px" preserveAspectRatio="none">
        ${win.map((e, i) => html`<rect x=${(i * bw + bw * 0.12).toFixed(2)} y=${yOf(e.kp).toFixed(2)} width=${(bw * 0.76).toFixed(2)} height=${Math.max(0.6, H - yOf(e.kp)).toFixed(2)} rx="0.5" fill=${kpFill(e.kp)} opacity=${selected === i ? 1 : e.observed === "observed" ? .42 : .8} key=${i}></rect>`)}
        <line x1="0" y1=${yOf(5)} x2="100" y2=${yOf(5)} stroke="currentColor" vector-effect="non-scaling-stroke" stroke-width="1.25" stroke-dasharray="4 4" />
        <line x1=${(selected + .5) * bw} x2=${(selected + .5) * bw} y1="0" y2=${H} vector-effect="non-scaling-stroke" stroke="currentColor" stroke-width="1.5" />
      </svg>
      <input type="range" min="0" max=${win.length - 1} value=${selected} aria-label=${T(t, "forecast")} aria-valuetext=${moment + " · " + value} onInput=${(e) => pick(win[Number(e.currentTarget.value)].time_tag)} />
      </div>
      <div class=${`relative h-4 ${LABEL}`}>
        ${days.map((d, i) => html`<span class="absolute -translate-x-1/2 whitespace-nowrap" style=${`left:${Math.min(94, Math.max(6, d.x)).toFixed(1)}%`} key=${i}>${d.label}</span>`)}
      </div>
      <output class="kp-value"><span>${moment}</span><strong>${value}</strong></output>
    </div>

    <!-- the readings arrive one after the other once the data lands (mounts once; a refresh does not replay it) -->
    <div class="grid grid-cols-2 gap-2 w-full max-w-[420px] ms-stagger">
      ${stat(0, "lucide:wind", "wind", data.wind != null ? Math.round(data.wind) : "—", "kms")}
      ${stat(1, "lucide:sparkles", "aurora", "~" + auroraLat(kpNow) + "°", null)}
    </div>
  </div>`;
}
