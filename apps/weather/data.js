import { fetchJson } from "/_rt/feed.js";
import { geo } from "/_rt/sensors.js";
import { gate } from "/_rt/gate.js";
import { wmoIcon, wmoKey, solarPosition, moonPhase, skyVary, skyInk } from "/_rt/weather.js";
import { Effect } from "/_rt/fx.js";
import { CONFIG } from "./config.js";

import uk from "./i18n/uk.json" with { type: "json" };
import en from "./i18n/en.json" with { type: "json" };

const KYIV = CONFIG.fallback;
const CITIES = {
  kyiv: KYIV,
  lviv: { lat: 49.8397, lng: 24.0297 },
  odesa: { lat: 46.4825, lng: 30.7233 },
  dnipro: { lat: 48.4647, lng: 35.0462 },
  kharkiv: { lat: 49.9935, lng: 36.2304 },
};
const LAST = CONFIG.lastFixKey;
const tried = (fx) => Effect.tryPromise({ try: async () => fx(), catch: (e) => e });

const placeName = (lat, lng, loc) => tried(() => fetchJson(`${CONFIG.geocode}?latitude=${lat}&longitude=${lng}&localityLanguage=${loc}`)).pipe(
  Effect.flatMap((g) => Effect.try({ try: () => g.city || g.locality || g.principalSubdivision || null, catch: (e) => e })),
  Effect.catch(() => Effect.succeed(null)),
);

const FIXTURE = {
  place: "Kyiv",
  cur: { temperature_2m: -15, apparent_temperature: -21, relative_humidity_2m: 93, weather_code: 73,
    wind_speed_10m: 42, wind_direction_10m: 310, wind_gusts_10m: 108, cloud_cover: 96, precipitation: 1.8,
    precipitation_probability: 100, is_day: 1, visibility: 3200, uv_index: 0, time: "2026-01-14T13:15" },
  hourly: [-15, -14, -14, -13, -13, -12, -12, -13, -14, -15, -16, -17],
  daily: [[-11, -18, 73, 100], [-8, -15, 71, 80], [-3, -9, 3, 20], [1, -4, 61, 60], [2, -1, 3, 0]],
};

export async function load(filters = {}) {
  const loc = (typeof document !== "undefined" && document.documentElement.lang) || "en";
  const t = loc === "uk" ? uk : en;
  const selected = Object.hasOwn(CITIES, filters.city) ? CITIES[filters.city] : null;
  const label = filters.city === "kyiv" ? t.place : t[filters.city];
  if (gate) return shape(selected ? label : FIXTURE.place, KYIV.lat, KYIV.lng, gateResponse(), loc);

  const forecast = (at) => tried(() => fetchJson(`${CONFIG.forecast.base}?latitude=${at.lat.toFixed(4)}&longitude=${at.lng.toFixed(4)}${CONFIG.forecast.query}`));
  if (selected) {
    const wire = await Effect.runPromise(forecast(selected));
    return shape(label, selected.lat, selected.lng, wire, loc);
  }

  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(LAST) || "null"); } catch { }
  if (!Number.isFinite(saved?.lat) || !Number.isFinite(saved?.lng)) saved = null;
  const locate = tried(() => geo.once({ ...CONFIG.geo })).pipe(
    Effect.catch(() => Effect.succeed(null)),
    Effect.tap((fix) => Effect.sync(() => { if (fix) { try { localStorage.setItem(LAST, JSON.stringify({ lat: fix.lat, lng: fix.lng })); } catch { } } })),
  );
  return await Effect.runPromise(locate.pipe(
    Effect.flatMap((fix) => {
      const at = fix || saved || KYIV;
      const fallback = fix ? t.autoCity : saved ? t.savedCity : t.fallbackCity;
      return (fix || saved ? placeName(at.lat, at.lng, loc) : Effect.succeed(null)).pipe(
        Effect.flatMap((place) => forecast(at).pipe(Effect.map((wire) => shape(place || fallback, at.lat, at.lng, wire, loc)))),
      );
    }),
  ));
}

/** The fixture in the wire's own shape, so everything below stays under test rather than being bypassed. */
function gateResponse() {
  const day = (i) => `2026-01-${String(14 + i).padStart(2, "0")}`;
  return {
    utc_offset_seconds: 7200,
    current: FIXTURE.cur,
    hourly: {
      time: FIXTURE.hourly.map((_, i) => `2026-01-14T${String(13 + i).padStart(2, "0")}:00`),
      temperature_2m: FIXTURE.hourly,
      weather_code: FIXTURE.hourly.map(() => 73),
    },
    daily: {
      time: FIXTURE.daily.map((_, i) => day(i)),
      temperature_2m_max: FIXTURE.daily.map((d) => d[0]),
      temperature_2m_min: FIXTURE.daily.map((d) => d[1]),
      weather_code: FIXTURE.daily.map((d) => d[2]),
      precipitation_probability_max: FIXTURE.daily.map((d) => d[3]),
    },
  };
}

function shape(place, lat, lng, d, loc) {
  const now = d.current;
  const ms = Date.parse(now.time + "Z") - (d.utc_offset_seconds || 0) * 1000;
  const sun = solarPosition(lat, lng, ms);

  const hourKey = now.time.slice(0, 13);
  const start = Math.max(0, d.hourly.time.findIndex((t) => t.slice(0, 13) >= hourKey));
  const hourly = d.hourly.time.slice(start, start + 12).map((t, i) => ({
    time: t.slice(11, 13),
    temp: Math.round(d.hourly.temperature_2m[start + i]),
    wicon: wmoIcon(d.hourly.weather_code[start + i]),
  }));

  const items = d.daily.time.map((t, i) => ({
    day: t,
    hi: Math.round(d.daily.temperature_2m_max[i]),
    lo: Math.round(d.daily.temperature_2m_min[i]),
    prob: d.daily.precipitation_probability_max[i] ?? 0,
    wicon: wmoIcon(d.daily.weather_code[i]),
  }));

  const [skyAlt, skyCloud, skyWet, skyWind] = skyVary({
    alt: sun.alt, cloudPct: now.cloud_cover, precipMm: now.precipitation,
    precipProb: now.precipitation_probability, windKmh: now.wind_speed_10m,
  });
  const [skySnow, skyHaze, skyStorm, skyLight] = skyInk({
    code: now.weather_code, visibilityM: now.visibility, az: sun.az,
  });

  return {
    items,
    meta: {
      place: place + " · " + now.time.slice(11, 16),
      temp: Math.round(now.temperature_2m),
      cond: wmoKey(now.weather_code),
      wicon: wmoIcon(now.weather_code),
      feels: Math.round(now.apparent_temperature),
      humidity: now.relative_humidity_2m,
      wind: Math.round(now.wind_speed_10m),
      gust: Math.round(now.wind_gusts_10m),
      rain: now.precipitation_probability ?? 0,
      hourly,
      skyAlt, skyCloud, skyWet, skyWind, skySnow, skyHaze, skyStorm, skyLight,
      moon: moonPhase(ms),
    },
  };
}
