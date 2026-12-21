import { html } from "htm/preact";
import { useState, useEffect, useRef } from "preact/hooks";
import { useStore } from "@nanostores/preact";
import { T } from "/_rt/i18n.js";
import { haptic } from "/_rt/sensors.js";
import { useBackLayer } from "/_rt/overlay.js";
import { $lettersOpen, $prefix, fold, nextOf, useLetters } from "/_rt/letters.js";
import { $displayMode, liteDisplay } from "/_rt/perf.js";
import { ring, usePan } from "./pan.js";

const around = (list, i, offset) => list[(i + offset + list.length * 4) % list.length];
const glyph = (key) => html`<iconify-icon icon=${`lucide:${key}`} aria-hidden="true"></iconify-icon>`;

export function useShelf(lead) {
  const [picked, setPicked] = useState(lead);
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [list, setList] = useState(false);
  const [preview, setPreview] = useState(false);
  const prefix = useStore($prefix), letters = useStore($lettersOpen);
  const clear = () => { $prefix.set(""); setQuery(""); };
  const dismiss = () => { clear(); setList(false); };
  useBackLayer(preview, () => setPreview(false));
  useBackLayer(list || !!query || (!!prefix && !letters), dismiss);
  return { picked, setPicked, category, setCategory, query, setQuery, list, setList, clear, dismiss, preview, setPreview };
}

function Screens({ app, locale, shotAt, title }) {
  const [active, setActive] = useState(0);
  const strip = useRef(null);
  const light = document.documentElement.dataset.theme === "signal-light";
  const name = (i) => app.screens?.[locale]?.[i] || app.screens?.en?.[i] || String(i + 1);
  const pick = (i) => {
    const node = strip.current;
    const frame = node.children[i];
    node.scrollTo({ left: frame.offsetLeft - (node.clientWidth - frame.offsetWidth) / 2 });
  };
  const settle = (e) => {
    const node = e.currentTarget;
    const middle = node.scrollLeft + node.clientWidth / 2;
    const i = Array.from(node.children).findIndex((el) => Math.abs(el.offsetLeft + el.offsetWidth / 2 - middle) < el.offsetWidth / 2);
    if (i < 0 || i === active) return;
    if (performance.now() - lastTap.current > 260) haptic.tick();
    setActive(i);
  };
  const lastTap = useRef(0);
  return html`<div class="st-preview" data-store-shots=${app.id}>
    <div ref=${strip} class="st-strip" onScroll=${settle}>
      ${app.shots.map((id, i) => html`<img key=${id} src=${shotAt(app, i, light)} alt=${`${title} · ${name(i)}`} decoding="async" draggable="false" />`)}
    </div>
    ${app.shots.length > 1 && html`<div class="st-pager">
      ${app.shots.map((id, i) => html`<button type="button" key=${id} aria-label=${name(i)} aria-pressed=${active === i}
        onClick=${() => { lastTap.current = performance.now(); pick(i); }}><span /></button>`)}
    </div>`}
  </div>`;
}

export function Shelf({ state, t, locale, shotAt, all, categories, nameOf, lineOf, groupName, launch, tile, markOf, installed, onComb }) {
  const { picked, setPicked, category, setCategory, query, setQuery, list, setList, clear, dismiss, preview, setPreview } = state;
  const [small, setSmall] = useState(false);
  const input = useRef(null);
  const lite = liteDisplay(useStore($displayMode)), prefix = useStore($prefix);
  useEffect(() => {
    const media = matchMedia("(max-height: 635px), (max-width: 316px)");
    const resize = () => setSmall(media.matches);
    resize();
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);
  const subset = category ? all.filter((a) => a.category === category) : all;
  const names = subset.map(nameOf);
  useLetters(names);
  const matching = prefix ? nextOf(names, prefix).hits.map((i) => subset[i]) : subset;
  const search = fold(query.trim());
  const apps = search ? matching.filter((a) => [a.id, a.title, ...Object.values(a.titles || {})].some((word) => word && fold(word).includes(search))) : matching;
  const current = Math.max(0, apps.findIndex((a) => a.id === picked));
  const app = apps[current];
  const compact = lite || small || list || !!query || !!prefix;
  const showShots = preview && !!app?.shots?.length;
  useEffect(() => { if (lite || small) setPreview(false); }, [lite, small]);
  const pan = usePan(apps, current, setPicked, compact || showShots, category);
  const neighbors = !compact && app ? ring(apps, current) : [];
  const label = (id) => T(t, id);
  const showList = () => { setList(true); requestAnimationFrame(() => input.current?.focus()); };
  const change = (e) => { setCategory(e.currentTarget.value); clear(); };
  const marked = (a) => markOf(a) || null;
  const art = (a) => html`<span class="st-token">${tile(a, "")}${marked(a) && html`<i aria-hidden="true" />`}</span>`;
  const attrs = (a) => ({ "data-app": a.id, "data-mark": marked(a), "data-seen": installed(a) ? "1" : null });
  const arrow = (n) => html`<button type="button" class="st-arrow" data-step=${n} disabled=${apps.length < 2}
    onClick=${() => pan.pick(around(apps, current, n).id)} aria-label=${label(n < 0 ? "prevApp" : "nextApp")}>${glyph(n < 0 ? "chevron-left" : "chevron-right")}</button>`;
  return html`<section class=${compact ? "st-shelf" : "st-shelf ms-stage"} data-showcase=${app?.id || ""} data-compact=${compact || null}>
    <div class="st-topline">
      <h1>${label("today")}</h1>
      <label class="st-pick">${glyph("layers")}<span>${category ? groupName(category) : label("categories")}</span>
        <select data-collection aria-label=${label("categories")} value=${category} onChange=${change}>
          <option value="">${label("catAll")}</option>
          ${categories.filter((c) => all.some((a) => a.category === c)).map((c) => html`<option value=${c} key=${c}>${groupName(c)}</option>`)}
        </select>
      </label>
      <button type="button" class="st-icon" data-store-comb aria-label=${label("showComb")} title=${label("showComb")} onClick=${onComb}>${glyph("hexagon")}</button>
    </div>
    <div class="st-find" hidden=${!compact}>
      <label>${glyph("search")}<textarea rows="1" data-line enterkeyhint="search" ref=${input} value=${query} placeholder=${label("findApp")} aria-label=${label("findApp")}
        data-store-query autoComplete="off" onInput=${(e) => { $prefix.set(""); setQuery(e.currentTarget.value); }}></textarea>
        <span>${apps.length}</span>
      </label>
      ${(!small && !lite || !!query || !!prefix) && html`<button type="button" class="st-icon" data-store-wheel aria-label=${label("close")} onClick=${dismiss}>${glyph("x")}</button>`}
    </div>
    ${compact ? html`<div class="st-lines">
      ${apps.map((a) => html`<button type="button" key=${a.id} ...${attrs(a)} data-cell="list" class="st-line" onClick=${() => launch(a)}>
        ${art(a)}<span><strong>${nameOf(a)}</strong><small>${groupName(a.category)}</small></span>${glyph("arrow-up-right")}
      </button>`)}
      ${!apps.length && html`<button type="button" class="st-clear" onClick=${clear}>${label("noResultsHint")} ${glyph("x")}</button>`}
    </div>` : app && html`<div class="st-exhibit">
      <div class="st-field">
        ${showShots ? html`<${Screens} key=${app.id} app=${app} title=${nameOf(app)} locale=${locale} shotAt=${shotAt} />` : html`<div class="st-wheel" ...${pan.bindings}>
        <button type="button" key=${app.id} ...${attrs(app)} class="st-central" aria-label=${`${label("openApp")} · ${nameOf(app)}`} onClick=${() => launch(app)}>${art(app)}</button>
        ${neighbors.map(({ app: a, position }) => html`<button type="button" ...${attrs(a)} key=${a.id} ...${position}
            class="st-neighbor" aria-label=${nameOf(a)} onClick=${() => pan.pick(a.id)}>
            ${art(a)}<small>${nameOf(a)}</small></button>`)}
        </div>`}
      </div>
      <div class="st-focus">
        ${arrow(-1)}
        <div key=${app.id} aria-live="polite" aria-atomic="true">
          <small>${groupName(app.category)}</small>
          <strong>${nameOf(app)}</strong>
        </div>
        ${arrow(1)}
        <span key=${"description-" + app.id}>${lineOf(app)}</span>
      </div>
      <div class="st-actions">
        ${!!app.shots?.length && html`<button type="button" class="st-icon" data-store-preview aria-pressed=${showShots}
          aria-label=${label("previewApp")} title=${label("previewApp")} onClick=${() => setPreview(!preview)}>${glyph(showShots ? "x" : "images")}</button>`}
        <button type="button" class="btn btn-primary rounded-full" data-store-open onClick=${() => launch(app)}>${label("openApp")}</button>
        <button type="button" class="st-icon" data-store-search aria-label=${label("findApp")} title=${label("findApp")} onClick=${showList}>${glyph("search")}</button>
      </div>
    </div>`}
  </section>`;
}
