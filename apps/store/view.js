import { html } from "htm/preact";
import { useState, useEffect, useRef } from "preact/hooks";
import { atom } from "nanostores";
import { Shelf, useShelf } from "./shelf.js";
import { useBackLayer } from "/_rt/overlay.js";
import { useStore } from "@nanostores/preact";
import { T } from "/_rt/i18n.js";
import { collection } from "/_rt/db.js";
import { ORGANIC, shapeOf, pathOf } from "/_rt/shape.js";
import { frequent } from "/_rt/usage.js";
import { Comb, MARK } from "/_rt/comb.js";
import apps from "./apps.json" with { type: "json" };
import spec from "./spec.json" with { type: "json" };

const Icon = (icon, cls, style) => html`<iconify-icon icon=${icon} class=${cls || ""} style=${style || ""}></iconify-icon>`;
const LABEL = "font-mono text-[length:var(--ms-label)] uppercase tracking-wider text-base-content/70";
const DOT = (accent2) => html`<span aria-hidden="true" class="w-1.5 h-1.5 rounded-full shrink-0" style=${`background:var(${accent2 ? "--app-accent-2" : "--app-accent"})`}></span>`;
const AppArt = (a, size) => a.icon
  ? html`<img src=${`../${a.id}/icon.svg`} alt="" aria-hidden="true" decoding="async" loading="lazy" style=${`width:${size};height:${size}`} class="rounded-[inherit] block" />`
  : a.art
  ? html`<svg viewBox="0 0 24 24" style=${`width:${size};height:${size};color:var(--color-base-content)`} fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: a.art }}></svg>`
  : Icon(a.glyph, "", `font-size:${size};color:var(--color-base-content)`);
const FORMS = ORGANIC.filter((n) => !["Flower", "PuffyDiamond", "Puffy"].includes(n));
const formOf = (a) => shapeOf(a.id, FORMS);
const Forms = () => html`<svg aria-hidden="true" class="st-forms" width="0" height="0"><defs>${FORMS.map((n) => html`<clipPath key=${"c" + n} id=${`st-c-${n}`} clipPathUnits="objectBoundingBox"><path d=${pathOf(n)} /></clipPath><path key=${"p" + n} id=${`st-p-${n}`} d=${pathOf(n)} vector-effect="non-scaling-stroke" />`)}</defs></svg>`;
const Tile = (a, cls) => { const f = formOf(a); return html`<div data-form=${f} class=${`st-tile ${cls}`}>
  <div class="st-tile-art" style=${`clip-path:url(#st-c-${f})`}>${AppArt(a, a.icon ? "100%" : "46%")}</div>
  <svg aria-hidden="true" class="st-rim" viewBox="0 0 1 1"><use href=${`#st-p-${f}`} /></svg>
</div>`; };
const SEEN = collection("seen");
const CATALOG = collection("catalog");
const appUrl = (id) => `../${id}/`;
const CATS = ["science", "feeds", "tools", "sound", "hackrf", "creative", "money", "wellness", "play", "esoterica"];
const catKey = (c) => "cat" + c[0].toUpperCase() + c.slice(1);
const TODAY_DAYS = 2;
const ageDays = (a) => Math.max(0, Math.floor((Date.now() - Date.parse(a.added + "T00:00:00")) / 86400000));
const isNewborn = (a) => !!a.added && ageDays(a) < TODAY_DAYS;
const NEWBORN = apps.filter(isNewborn).sort((x, y) => y.added.localeCompare(x.added) || x.title.localeCompare(y.title, "uk"));
const TOP = 6;
const byId = new Map(apps.map((a) => [a.id, a]));
const USED = frequent().map((x) => byId.get(x.id)).filter(Boolean);
const PICKS = [...new Set([...USED, ...(spec.featured || []).map((id) => byId.get(id)).filter(Boolean)])].slice(0, TOP);
const LEAD = PICKS[0] || null;
const NEW = NEWBORN.filter((a) => !PICKS.includes(a));
const CAT_GROUPS = CATS.map((c) => ({ id: c, key: catKey(c), items: apps.filter((a) => a.category === c && !PICKS.includes(a) && !isNewborn(a)).sort((x, y) => x.title.localeCompare(y.title, "uk")) })).filter((g) => g.items.length);
const OTHER = apps.filter((a) => !CATS.includes(a.category) && !PICKS.includes(a) && !isNewborn(a));
const GROUPS = [
  { id: "picks", key: "featured", color: "accent", items: PICKS },
  ...(NEW.length ? [{ id: "new", key: "fresh", color: "secondary", items: NEW }] : []),
  ...CAT_GROUPS.map((g, i) => ({ ...g, color: ["accent", "secondary", "ink"][i % 3] })),
  ...(OTHER.length ? [{ id: "other", key: "allApps", color: "ink", items: OTHER }] : []),
];
const ORDER = GROUPS.flatMap((g) => g.items);
const GROUP_OF = new Map(GROUPS.flatMap((g, gi) => g.items.map((a) => [a.id, gi])));

const $storeView = atom("showcase");

export function store({ S }) {
  const classic = useStore($storeView) === "comb";
  const t = useStore(S.t), locale = useStore(S.locale);
  const nameOf = (a) => a.titles?.[locale] || a.title;
  const taglineOf = (a) => a.taglines?.[locale] || a.tagline || "";
  const subtitleOf = (a) => { const s = taglineOf(a); const m = /^(.{12,90}?[.!?—])\s/.exec(s + " "); return m ? m[1].replace(/[—.]$/, "") : s; };
  const [seen, setSeen] = useState(null);
  const [fresh, setFresh] = useState(null);
  useEffect(() => {
    Promise.all([SEEN.all(), CATALOG.all()]).then(([s, c]) => {
      setSeen(Object.fromEntries(s.map((x) => [x.id, x.v])));
      const ids = apps.map((a) => a.id);
      const rec = c.find((x) => x.id === "known");
      const known = rec ? new Set(rec.ids || []) : null;
      setFresh(known ? new Set(ids.filter((i) => !known.has(i))) : new Set());
      CATALOG.put("known", { ids }).catch(() => {});
    }).catch(() => { setSeen({}); setFresh(new Set()); });
  }, []);
  const badgeOf = (a) => (!seen || !fresh ? null : fresh.has(a.id) && !(a.id in seen) ? "new" : (a.id in seen) && seen[a.id] !== a.version ? "upd" : null);
  const installed = (a) => !!seen && a.id in seen;
  const remember = (a) => { SEEN.put(a.id, { v: a.version }).catch(() => {}); setSeen((s) => ({ ...(s || {}), [a.id]: a.version })); };
  const launch = (a) => { remember(a); try { window.open(appUrl(a.id), "_blank", "noopener"); } catch { location.assign(appUrl(a.id)); } };
  const tap = (a) => launch(a);

  const markOf = (a) => { const b = badgeOf(a); return b === "upd" ? MARK.updated : b === "new" || isNewborn(a) ? MARK.new : MARK.none; };
  const sloganOf = (a) => t?.["slogan_" + a.id] || "";
  const lineOf = (a) => sloganOf(a) || subtitleOf(a);
  const [bloom, setBloom] = useState(null);
  const [shotIx, setShotIx] = useState(0);
  const shelf = useShelf(LEAD?.id);
  const returnToShelf = () => { setBloom(null); $storeView.set("showcase"); };
  useBackLayer(classic, returnToShelf);
  const shotAt = (a, i, light) => (a.shots?.length ? `./assets/shot-${a.id}--${a.shots[Math.min(i, a.shots.length - 1)]}${light ? "--light" : ""}.webp` : "");
  const shot = (a, light) => shotAt(a, bloom && bloom.app.id === a.id ? shotIx : 0, light);
  const items = classic && ORDER.map((a) => ({ id: a.id, name: nameOf(a), icon: a.icon ? `../${a.id}/icon.svg` : null, window: a.shots?.length ? { dark: shot(a), light: shot(a, true) } : null, color: a.fg || "accent", mark: markOf(a), form: formOf(a), group: GROUP_OF.get(a.id) || 0 }));
  const groups = classic && GROUPS.map((g) => ({ id: g.id, name: T(t, g.key), color: g.color }));
  const Cell = (a, i, mode) => { const mark = markOf(a), word = mark === MARK.updated ? T(t, "updBadge") : mark === MARK.new ? T(t, "newBadge") : "";
    const label = word ? `${nameOf(a)} · ${word}` : nameOf(a);
    if (mode === "gl") return html`<button key=${a.id} data-app=${a.id} data-cell="comb" data-seen=${installed(a) ? "1" : null} data-mark=${mark || null} style=${`--i:${Math.min(i, 14)}`} aria-label=${label} onClick=${() => tap(a)}>${nameOf(a)}</button>`;
    return html`<button key=${a.id} data-app=${a.id} data-cell="dom" data-seen=${installed(a) ? "1" : null} data-mark=${mark || null} aria-label=${label} onClick=${() => tap(a)} style=${`--i:${Math.min(i, 14)}`} class="st-cell ms-press">
      <span class="st-cell-form">${Tile(a, "")}${mark ? html`<span aria-hidden="true" class="st-cell-dot" style=${`background:var(${mark === MARK.updated ? "--app-accent-2" : "--app-accent"})`}></span>` : null}</span>
      <span class="st-cell-name">${nameOf(a)}</span>
    </button>`; };
  const cellOf = (it, i, mode) => { const a = byId.get(it.id); return a ? Cell(a, i, mode) : null; };
  const [focus, setFocus] = useState(LEAD);
  const headRef = useRef(null);
  const [headH, setHeadH] = useState(72);
  useEffect(() => {
    const el = headRef.current; if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setHeadH(el.offsetHeight || 0)); ro.observe(el); setHeadH(el.offsetHeight || 0);
    return () => ro.disconnect();
  }, [classic]);

  if (!classic) return html`<div data-store-mode="today" data-store-used=${USED.length} data-store-lead=${LEAD?.id}>
    <${Shelf} state=${shelf} t=${t} locale=${locale} shotAt=${shotAt} all=${ORDER} categories=${CATS} nameOf=${nameOf} lineOf=${lineOf}
      groupName=${(id) => T(t, catKey(id))} launch=${launch} tile=${Tile} markOf=${markOf} installed=${installed}
      onComb=${() => $storeView.set("comb")} />
    <${Forms} />
  </div>`;

  const dateLine = new Intl.DateTimeFormat(locale === "uk" ? "uk-UA" : "en-GB", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  const headRow = html`<div class="flex flex-col gap-0.5 min-w-0 px-0.5">
      <div class=${`${LABEL} text-muted`}>${dateLine}</div>
      <h2 class="text-[2rem] font-bold leading-none tracking-tight">${T(t, "today")}</h2>
    </div>`;

  const open = bloom ? bloom.app : null;
  const openGroup = open ? GROUPS[GROUP_OF.get(open.id) || 0] : null;
  const CAPTION_H = 180;
  const caption = open ? html`<div data-open-caption data-app=${open.id} class="ms-stage z-10 pointer-events-none flex flex-col justify-end items-center px-6 pb-3">
    <div class="w-full max-w-[22rem] flex flex-col items-center justify-end text-center gap-1.5" style=${`height:${CAPTION_H}px`}>
      ${open.shots?.length > 1 ? html`<div data-shots class="flex gap-2 pointer-events-auto">${open.shots.map((_, i) => html`<button key=${i} aria-label=${open.screens?.[locale]?.[i] || String(i + 1)} onClick=${() => setShotIx(i)}
        class=${`w-2 h-2 rounded-full ms-press ${i === shotIx ? "" : "opacity-35"}`} style="background:var(--app-accent)"></button>`)}</div>` : null}
      <div class=${`${LABEL} flex items-center gap-1.5`}>${isNewborn(open) ? DOT() : null}<span>${openGroup ? T(t, openGroup.key) : ""}${openGroup && openGroup.id !== open.category ? ` · ${T(t, catKey(open.category))}` : ""}</span></div>
      <h3 class="font-bold text-[1.5rem] leading-tight tracking-tight">${nameOf(open)}</h3>
      ${sloganOf(open) ? html`<p data-slogan class="font-bold tracking-tight text-[1.05rem] leading-snug">${sloganOf(open)}</p>` : null}
      <p class="text-[0.85rem] leading-snug text-muted line-clamp-2">${taglineOf(open)}</p>
      <button data-card-open class="btn btn-primary rounded-full px-8 min-h-10 text-base font-bold ms-press pointer-events-auto mt-0.5" onClick=${() => launch(open)}>${T(t, "openApp")}</button>
    </div>
  </div>` : null;

  return html`<div class="flex flex-col gap-4" data-store-mode="today" data-store-used=${USED.length} data-store-lead=${LEAD ? LEAD.id : null} data-store-focus=${focus ? focus.id : null}>
    <div ref=${headRef} class="relative z-10 flex items-center justify-between pointer-events-none [&_button]:pointer-events-auto">
      ${headRow}
      <button type="button" class="st-icon" data-store-return aria-label=${T(t, "showShelf")}
        onClick=${returnToShelf}>${Icon("lucide:circle-dot")}</button>
    </div>
    <${Comb} items=${items} groups=${groups} cell=${cellOf} top=${headH + 32} onOpen=${(it) => { const a = byId.get(it.id); if (a) tap(a); }} onFocus=${(it) => setFocus(byId.get(it.id) || null)}
      onBloom=${(it, at) => { const a = it ? byId.get(it.id) : null; if (a) { setShotIx(0); setBloom({ app: a, at }); } else setBloom(null); }} />
    ${caption}
    <${Forms} />
  </div>`;
}
