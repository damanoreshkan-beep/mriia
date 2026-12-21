import { html } from "htm/preact";
import { Fragment } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { useStore } from "@nanostores/preact";
import { $displayMode, liteDisplay } from "/_rt/perf.js";
import { atom } from "nanostores";
import { media, T } from "/_rt/i18n.js";
import { Player } from "/_rt/video.js";
import { Segmented } from "/_rt/ui.js";
import { Pixels } from "/_rt/skeleton.js";
import { gate } from "/_rt/gate.js";
import { VPS_PROXY } from "/_rt/feed.js";
import { sealedFrameUrl } from "/_rt/sealedfetch.js";
import { Effect } from "/_rt/fx.js";
import { CONFIG } from "./config.js";

const Icon = (icon, cls) => html`<iconify-icon icon=${icon} class=${cls || ""}></iconify-icon>`;

const CODES = `ad ae af ag al am ao ar at au aw az ba bb bd be bf bg bh bi bj bn bo bq br bs bt by bz ca cd cg ch ci cl cm
cn co cr cu cv cw cy cz de dk do dz ec ee eg eh er es et fi fr ge gf gg gh gm gn gp gq gr gt gu gy hk hn hr
ht hu id ie il in iq ir is it jm jo jp ke kg kh km kn kp kr kw kz la lb lc li lk lt lu lv ly ma mc md me mg
mk ml mm mn mo mq mr mt mu mv mx my mz na nc ne ng ni nl no np nz om pa pe pf pg ph pk pl pr ps pt py qa re
ro rs ru rw sa sd se sg si sk sl sm sn so sr sv sx sy td tg th tj tm tn tr tt tw tz ua ug uk us uy uz va vc
ve vg vn ws xk ye za zw`.split(/\s+/);
const countries = (loc) => {
  const dn = new Intl.DisplayNames([loc], { type: "region" });
  return CODES.map((c) => [c, dn.of(c === "uk" ? "GB" : c.toUpperCase())]).sort((a, b) => a[1].localeCompare(b[1], loc));
};
const CAP = 120;   

const $country = atom("us"), $channels = atom([]), $loading = atom(true), $err = atom(false);
const $cat = atom(""), $query = atom(""), $sel = atom(null), $n = atom(CAP);
const cache = new Map();

function parseM3U(text) {
  const lines = text.split("\n"), out = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim(); if (!l.startsWith("#EXTINF")) continue;
    const logo = (l.match(/tvg-logo="([^"]*)"/) || [])[1] || "";
    const group = ((l.match(/group-title="([^"]*)"/) || [])[1] || "Other").split(";")[0].trim() || "Other";
    const name = l.slice(l.lastIndexOf(",") + 1).replace(/\s*\[[^\]]*\]\s*$/, "").trim();
    let url = ""; for (let j = i + 1; j < lines.length; j++) { const u = lines[j].trim(); if (u && !u.startsWith("#")) { url = u; break; } }
    if (name && url) out.push({ id: String(out.length) + "|" + name, name, logo, group, url });
  }
  return out;
}

const tried = (fx) => Effect.tryPromise({ try: async () => fx(), catch: (e) => e });
const edgeList = (code) => tried(async () => {
  const r = await fetch(`${VPS_PROXY}${CONFIG.listRoute}?c=${code}`);
  if (!r.ok) return null;
  const j = await r.json();
  return Array.isArray(j.channels) ? j.channels.map((c, i) => ({ ...c, id: String(i) + "|" + c.name })) : null;
}).pipe(Effect.catch(() => Effect.succeed(null)));
const m3uList = (code) => tried(async () => parseM3U(await (await fetch(`${CONFIG.m3uBase}${code}.m3u`)).text()));
const listOf = (code) => (gate ? Effect.succeed(null) : edgeList(code)).pipe(
  Effect.flatMap((ch) => (ch ? Effect.succeed(ch) : m3uList(code))),
);

async function loadCountry(code) {
  $err.set(false); $cat.set(""); $query.set("");
  if (cache.has(code)) { $channels.set(cache.get(code)); $loading.set(false); return; }
  $loading.set(true);
  await Effect.runPromise(listOf(code).pipe(
    Effect.tap((ch) => Effect.sync(() => { cache.set(code, ch); $channels.set(ch); })),
    Effect.catchCause(() => Effect.sync(() => { $channels.set([]); $err.set(true); })),
    Effect.andThen(Effect.sync(() => $loading.set(false))),
  ));
}

const initials = (title) => {
  const words = title.match(/[\p{L}\p{N}]+/gu) || [];
  const name = words.length > 1 ? words[0][0] + words[1][0] : (words[0] || "TV").slice(0, 2);
  return name.toUpperCase();
};

const Tile = ({ ch, onPlay, lite }) => html`<button data-ch class="tv-channel" aria-label=${ch.name} onClick=${() => onPlay(ch)}>
  <span class="tv-image" aria-hidden="true">
    <strong>${initials(ch.name)}</strong>
    ${ch.logo && !lite ? html`<img src=${ch.logo} key=${ch.logo} alt="" loading="lazy" decoding="async" width="160" height="90"
      onError=${e => { e.currentTarget.hidden = true; }} />` : null}
  </span>
  <span class="tv-name">${ch.name}</span>
  ${Icon("lucide:play", "tv-play")}
</button>`;
export function iptv({ S }) {
  const t = useStore(S.t), loc = useStore(S.locale), screen = useStore(S.screen);
  const channels = useStore($channels), loading = useStore($loading), err = useStore($err);
  const cat = useStore($cat), query = useStore($query), sel = useStore($sel), country = useStore($country);
  const n = useStore($n), end = useRef(null);
  const lite = liteDisplay(useStore($displayMode));
  useEffect(() => { loadCountry(country); }, [country]);

  const cats = [...new Set(channels.map((c) => c.group))].sort();
  const q = query.trim().toLowerCase();
  const filtered = channels.filter((c) => (!cat || c.group === cat) && (!q || c.name.toLowerCase().includes(q)));
  const shown = filtered.slice(0, n);
  useEffect(() => { $n.set(CAP); }, [country, cat, q]);
  useEffect(() => {
    const el = end.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) $n.set($n.get() + CAP); }, { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [n, filtered.length]);
  const play = async (ch) => {
    const src = gate ? null : await sealedFrameUrl(ch.url, ch.ref || null, "tv").catch(() => null);
    $sel.set({ ...ch, src }); S.screen.set("play");
  };

  return html`<${Fragment}>
    <div class="tv-page">
      <h1>${T(t, "tabWatch")}</h1>
      <div class="tv-filters">
      <div class="tv-search">
        <select id="country" aria-label=${T(t, "country")} class="select select-bordered select-sm rounded-2xl w-full @min-[300px]:w-auto @min-[300px]:shrink-0" value=${country} onChange=${(e) => $country.set(e.target.value)}>
          ${countries(loc).map(([c, n]) => html`<option value=${c} key=${c}>${n}</option>`)}
        </select>
        <label class="input input-bordered input-sm flex items-center gap-2 rounded-2xl flex-1 min-w-0 w-full h-auto min-h-8">
          ${Icon("lucide:search", "opacity-50")}<textarea rows="1" data-line enterkeyhint="search" id="ch-search" aria-label=${T(t, "search")} class="grow min-w-0 leading-6 py-1 bg-transparent outline-none border-0" placeholder=${T(t, "search")} value=${query} onInput=${(e) => $query.set(e.target.value)}></textarea>
        </label>
      </div>
      ${cats.length > 1 ? html`<${Segmented} scroll size="sm" attr="data-cat" label=${T(t, "aCats")}
        items=${[{ id: "", label: T(t, "allCats") }, ...cats.map((c) => ({ id: c, label: c }))]}
        value=${cat} onChange=${(id) => $cat.set(id === cat ? "" : id)} />` : null}
      </div>

      ${loading ? html`<${Fragment}>
          <div role="status" class="tv-count">${media("loading", loc)}</div>
          <div class="tv-grid" data-skel aria-hidden="true">
            ${Array.from({ length: 12 }, (_, i) => html`<div key=${i} class="tv-channel">
              <span class="tv-image">${!lite && html`<${Pixels} cls="absolute inset-0" />`}</span>
              <span class="tv-name"></span>
            </div>`)}
          </div>
        </${Fragment}>`
        : err ? html`<div class="flex flex-col items-center gap-2 py-16 text-muted">${Icon("lucide:cloud-off", "text-4xl")}<div>${T(t, "loadErr")}</div><button class="btn btn-sm btn-outline rounded-2xl" onClick=${() => loadCountry(country)}>${T(t, "retry")}</button></div>`
        : !filtered.length ? html`<div class="flex flex-col items-center gap-2 py-16 text-muted">${Icon("lucide:tv-minimal", "text-4xl")}<div>${T(t, "noChannels")}</div></div>`
        : html`<${Fragment}>
          <div role="status" class="tv-count">${T(t, "count", { n: filtered.length })}</div>
          <div class="tv-grid">${shown.map((ch) => html`<${Tile} ch=${ch} lite=${lite} onPlay=${play} key=${ch.id} />`)}</div>
          ${filtered.length > n ? html`<div ref=${end} data-more class="min-h-8"></div>` : null}
        </${Fragment}>`}
    </div>

    ${screen === "play" && sel ? html`<${Player} url=${sel.src || sel.url} type=${sel.src ? "hls" : undefined} title=${sel.name} locale=${loc} onClose=${() => S.screen.set(null)} />` : null}
  </${Fragment}>`;
}
