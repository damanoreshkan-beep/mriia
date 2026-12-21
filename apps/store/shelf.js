import { html } from "htm/preact";
import { useState, useEffect, useRef } from "preact/hooks";
import { useStore } from "@nanostores/preact";
import { T } from "/_rt/i18n.js";
import { $prefix, fold, nextOf, useLetters } from "/_rt/letters.js";
import { $displayMode, liteDisplay } from "/_rt/perf.js";

const arc = (i) => {
  const angle = i * Math.PI / 3 - Math.PI / 3;
  const x = 50 + 36 * Math.cos(angle), y = 50 + 36 * Math.sin(angle);
  return { style: `left:${x}%;top:${y}%`, "data-zone": y < 31 ? "top" : "rest" };
};
const around = (list, i, offset) => list[(i + offset + list.length * 4) % list.length];
const glyph = (key) => html`<iconify-icon icon=${`lucide:${key}`} aria-hidden="true"></iconify-icon>`;

export function Shelf({ t, all, categories, nameOf, lineOf, groupName, launch, tile, markOf, installed, onComb }) {
  const [picked, setPicked] = useState(all[0]?.id);
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [list, setList] = useState(false);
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
  const neighbors = app ? [...new Set([1, -1, 2, -2, 3, -3].map((n) => around(apps, current, n)))].filter((a) => a !== app) : [];
  const label = (id) => T(t, id);
  const clear = () => { $prefix.set(""); setQuery(""); };
  const showList = () => { setList(true); requestAnimationFrame(() => input.current?.focus()); };
  const change = (e) => { setCategory(e.currentTarget.value); clear(); };
  const marked = (a) => markOf(a) || null;
  const art = (a) => html`<span class="st-token">${tile(a, "")}${marked(a) && html`<i aria-hidden="true" />`}</span>`;
  const attrs = (a) => ({ "data-app": a.id, "data-mark": marked(a), "data-seen": installed(a) ? "1" : null });
  const arrow = (n) => html`<button type="button" class="st-arrow" data-step=${n} disabled=${apps.length < 2}
    onClick=${() => setPicked(around(apps, current, n).id)} aria-label=${label(n < 0 ? "prevApp" : "nextApp")}>${glyph(n < 0 ? "chevron-left" : "chevron-right")}</button>`;
  return html`<section class="st-shelf" data-showcase=${app?.id || ""} data-compact=${compact || null}>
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
      ${!small && !lite && html`<button type="button" class="st-icon" data-store-wheel aria-label=${label("today")} onClick=${() => { clear(); setList(false); }}>${glyph("circle-dot")}</button>`}
    </div>
    ${compact ? html`<div class="st-lines">
      ${apps.map((a) => html`<button type="button" key=${a.id} ...${attrs(a)} data-cell="list" class="st-line" onClick=${() => launch(a)}>
        ${art(a)}<span><strong>${nameOf(a)}</strong><small>${groupName(a.category)}</small></span>${glyph("arrow-up-right")}
      </button>`)}
      ${!apps.length && html`<button type="button" class="st-clear" onClick=${clear}>${label("noResultsHint")} ${glyph("x")}</button>`}
    </div>` : app && html`<div class="st-exhibit">
      <div class="st-wheel">
        <button type="button" ...${attrs(app)} class="st-central" aria-label=${`${label("openApp")} · ${nameOf(app)}`} onClick=${() => launch(app)}>${art(app)}</button>
        ${neighbors.map((a, i) => html`<button type="button" ...${attrs(a)} key=${a.id} ...${arc(i)}
            class="st-neighbor" aria-label=${nameOf(a)} onClick=${() => setPicked(a.id)}>
            ${art(a)}<small>${nameOf(a)}</small></button>`)}
      </div>
      <div class="st-focus">
        ${arrow(-1)}
        <div aria-live="polite">
          <small>${groupName(app.category)}</small>
          <strong>${nameOf(app)}</strong>
          <span>${lineOf(app)}</span>
        </div>
        ${arrow(1)}
      </div>
      <div class="st-actions">
        <button type="button" class="btn btn-primary rounded-full" data-store-open onClick=${() => launch(app)}>${label("openApp")}</button>
        <button type="button" class="st-icon" data-store-search aria-label=${label("findApp")} title=${label("findApp")} onClick=${showList}>${glyph("search")}</button>
      </div>
    </div>`}
  </section>`;
}
