import { Fragment } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { html } from "htm/preact";
import { useStore } from "@nanostores/preact";
import { Chart, ListView, SegmentBar, TogglesBar } from "@microspec/core/runtime/list.js";
import { A, Empty, Icon, field, debouncedLoad } from "@microspec/core/runtime/render-ctx.js";
import { T, intlLocale } from "@microspec/core/runtime/i18n.js";
import { $prefix, fold, nextOf, useLetters } from "@microspec/core/runtime/letters.js";
import { $displayMode, liteDisplay } from "@microspec/core/runtime/perf.js";
import { warm, trTick } from "@microspec/core/runtime/translate.js";
import { warmMeta, metaTick } from "@microspec/core/runtime/enrich.js";
import { noteOpen } from "@microspec/core/runtime/near.js";
import { collectRows, currentPages, pendingCount } from "./catalogue-data.js";
import { CatalogueRow } from "./catalogue-row.js";

function FilterBar({ keys, t, filters, busy }) {
  const change = (c, value) => {
    if (busy || filters[c.key] === value) return;
    A.S.filters.setKey(c.key, value);
    if (c.refetch || A.spec.filters.refetch && c.type !== "toggle") A.load();
  };
  return html`<div class="mr-controls">
    ${keys.map((key) => {
      const c = A.spec.filters.controls.find((item) => item.key === key);
      const value = filters[key] ?? A.spec.filters.defaults?.[key] ?? "";
      if (c.type === "toggle") return html`<button type="button" key=${key} data-filter=${key}
        aria-pressed=${!!value} disabled=${busy} onClick=${() => change(c, !value)}>${T(t, c.label)}</button>`;
      if (c.type === "select" || c.options.length > 3) return html`<label class="mr-choice" key=${key}>
        <span>${T(t, c.label)}</span>
        <select data-filter=${key} value=${value} disabled=${busy} onChange=${(e) => change(c, e.currentTarget.value)}>
          ${c.options.map(([id, label]) => html`<option key=${id} value=${id}>${T(t, label)}</option>`)}
        </select>
      </label>`;
      return html`<div class="mr-segment" key=${key} role="group" aria-label=${T(t, c.label)}>
        ${c.options.map(([id, label]) => html`<button type="button" key=${id} data-filter=${key} disabled=${busy} aria-pressed=${value === id}
          onClick=${() => change(c, id)}>${T(t, label)}</button>`)}
      </div>`;
    })}
  </div>`;
}

function More({ rows, shown, setShown, data, paginate, manual, loc }) {
  const end = useRef(null);
  const local = shown < rows.length;
  const remote = paginate && data.next != null && !data.loading && !data.loadingMore;
  useEffect(() => {
    const node = end.current;
    if (!node || (!local && (!remote || manual)) || data.moreError) return;
    if (!local && rows.length < 36) { A.loadMore(); return; }
    if (!globalThis.IntersectionObserver) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      if (local) setShown((n) => n + 48);
      else A.loadMore();
    }, { rootMargin: "480px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [local, remote, rows.length, shown, data.moreError, manual]);
  if (data.moreError && paginate) return html`<button type="button" class="mr-retry" onClick=${A.loadMore}>${loc === "uk" ? "Спробувати ще" : "Try again"}</button>`;
  if (!local && !remote && !(paginate && data.loadingMore)) return null;
  if (!local && manual) return html`<button type="button" class="mr-retry" data-more-matches
    disabled=${data.loadingMore} onClick=${A.loadMore}>${loc === "uk" ? "Шукати далі" : "Search next page"}${Icon("lucide:arrow-down")}</button>`;
  return html`<button type="button" ref=${end} class="mr-end" onClick=${() => local ? setShown((n) => n + 48) : A.loadMore()}
    disabled=${data.loadingMore} aria-label=${loc === "uk" ? "Показати ще" : "Show more"}>${Icon("lucide:chevron-down")}</button>`;
}

function Rows({ page, tab, loc, t, S, memory }) {
  const data = useStore(S.data), fav = useStore(S.fav), filters = useStore(S.filters);
  const segment = useStore(S.seg), prefix = useStore($prefix), query = useStore(S.query);
  const lite = liteDisplay(useStore($displayMode));
  const [search, setSearch] = memory.search, [shown, setShown] = memory.limit;
  const [held, setHeld] = memory.stream, [selected, setSelected] = memory.selection;
  const saved = tab.source === "fav", stream = page.streamKey;
  const tick = useStore(trTick), mt = useStore(metaTick);
  const q = tab.searchFetch ? prefix : search;
  useEffect(() => {
    if (!tab.searchFetch || q === S.query.get()) return;
    S.query.set(q);
    debouncedLoad();
  }, [q, tab.searchFetch, S]);
  useEffect(() => S.detail.listen((item) => {
    if (item) noteOpen(String(A.favKey(item) || item[tab.card.title] || item[tab.card.columns?.[0]?.field] || ""));
  }), [S, tab]);
  const freeze = () => {
    if (stream && !held && data.items.length) setHeld(data.items);
  };
  useEffect(() => {
    if (!stream || held) return;
    const onScroll = () => { if (globalThis.scrollY > 24) freeze(); };
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, [stream, held, data.items]);
  const updated = useMemo(() => page.updated && data.items.length
    ? new Date().toLocaleTimeString(intlLocale(loc), { hour: "2-digit", minute: "2-digit", second: "2-digit" })
    : null, [page.updated, data.items, loc]);
  const pending = pendingCount(held, data.items, stream);
  const rows = useMemo(() => collectRows(A.spec, tab, held ? { items: held } : data, fav, filters, segment),
    [data.items, held, fav, filters, segment, tab]);
  const card = tab.card, key = card.title || card.columns?.[0]?.field;
  const names = useMemo(() => rows.map(({ item }) => String(field(item, key, loc) ?? "")), [rows, loc, tick]);
  useLetters(names, !!tab.searchFetch);
  const hits = useMemo(() => {
    if (tab.searchFetch) return rows;
    const pool = prefix ? nextOf(names, prefix).hits : null;
    const list = pool ? pool.map((i) => rows[i]) : rows;
    if (!search.trim()) return list;
    const str = fold(search.trim());
    return list.filter(({ item }) => [key, card.subtitle, card.lead, ...(card.badges || []).map((b) => b.field)]
      .some((name) => name && fold(field(item, name, loc)).includes(str)));
  }, [rows, names, search, prefix, loc, tab.searchFetch]);
  useEffect(() => {
    const items = hits.slice(0, shown).map((row) => row.item);
    const { enrich, translate } = A.spec;
    if (enrich) warmMeta(items.map((item) => item[enrich.url]));
    if (translate?.length && loc !== "en") warm(items.flatMap((it) => translate.map((f) => field(it, f, "en"))), loc);
  }, [hits, shown, loc, mt]);
  const uk = loc === "uk", refresh = () => { setHeld(null); setSelected(""); globalThis.scrollTo({ top: 0 }); };
  const lookup = (value) => { if (tab.searchFetch) $prefix.set(value); else { $prefix.set(""); setSearch(value); } };
  const placeholder = t[tab.searchKey] || (uk ? "Пошук" : "Search");
  const target = page.emptyTo && A.spec.tabs.find((item) => item.id === page.emptyTo);
  const busy = !saved && (data.loading || tab.searchFetch && q !== query);
  const prompt = tab.searchFetch && !tab.browse && !q.trim();
  const clear = () => { $prefix.set(""); setSearch(""); };
  const action = (label, run) => html`<button type="button" class="mr-retry" onClick=${run}>${label}${Icon("lucide:arrow-right")}</button>`;
  const paginate = !!tab.paginate && !saved;
  const manual = !tab.searchFetch && !!(q.trim() || prefix);
  const more = html`<${More} rows=${hits} shown=${shown} setShown=${setShown} data=${data} paginate=${paginate} manual=${manual || !hits.length} loc=${loc} />`;
  const list = () => {
    if (prompt) return Empty(tab.prompt?.icon || "lucide:search", T(t, tab.prompt?.text || "searchPrompt"), t[tab.prompt?.hint || "searchPromptHint"]);
    if (busy && (!hits.length || tab.searchFetch && q !== query)) return html`<div data-skel role="status" aria-busy="true" class="mr-wait" aria-label=${t.statusLoading || t.title}><i/><i/><i/><i/></div>`;
    if (!saved && data.error && !hits.length) return html`<div class="mr-empty">
      ${Empty("lucide:cloud-off", t.statusError || (uk ? "Дані недоступні" : "Data unavailable"), t.errorHint)}
      ${A.canRefresh && action(uk ? "Оновити" : "Retry", A.load)}
    </div>`;
    if (!hits.length) {
      const searching = q.trim() || prefix;
      return html`<div class="mr-empty">
        ${Empty(tab.empty?.icon || "lucide:search-x", (searching ? t.noResults : t[tab.empty?.text]) || t.noResults || (uk ? "Поки порожньо" : "Nothing here yet"), searching ? t.noResultsHint : t[tab.empty?.hint])}
        ${more}
        ${searching ? action(uk ? "Очистити запит" : "Clear search", clear) : target && action(T(t, target.label), () => S.tab.set(target.id))}
      </div>`;
    }
    const visible = hits.slice(0, shown);
    return html`<${Fragment}>
      <div class="mr-results" data-results=${hits.length} aria-busy=${!!busy}>
        ${visible.map((row, i) => {
          const section = tab.sections?.[row.group];
          const title = section && row.group !== visible[i - 1]?.group ? T(t, section.label, { cat: filters[section.labelParams] }) : "";
          return html`<${Fragment} key=${row.id}>
            ${title && html`<h2 class="mr-section">${section.icon && Icon(section.icon)}${title}</h2>`}
            <${CatalogueRow} row=${row} tab=${tab} page=${page} loc=${loc} t=${t} index=${i} lite=${lite}
              selected=${row.id === selected} select=${(id) => { freeze(); setSelected(id); }} />
          </${Fragment}>`;
        })}
      </div>
      ${more}
    </${Fragment}>`;
  };
  return html`<div class="mr-rows" data-catalogue=${tab.id}>
    ${tab.search && html`<label class="mr-search">
      ${Icon("lucide:search")}
      <textarea rows="1" data-line enterkeyhint="search" autoComplete="off" aria-label=${placeholder} placeholder=${placeholder} value=${q} onInput=${(e) => lookup(e.currentTarget.value)}></textarea>
      ${!prompt && !busy && html`<span class="mr-count">${hits.length}</span>`}
    </label>`}
    ${page.controls && html`<${FilterBar} keys=${page.controls} filters=${filters} t=${t} busy=${busy} />`}
    ${tab.banner && html`<details class="mr-notice"><summary>${Icon(tab.banner.icon)}${T(t, tab.banner.titleKey)}</summary><p>${T(t, tab.banner.bodyKey)}</p></details>`}
    ${page.note && html`<p class="mr-hint">${page.note[loc] || page.note.en}</p>`}
    ${(stream || updated) && html`<div class="mr-stream">
      ${updated && html`<span>${uk ? "Оновлено" : "Updated"} · ${updated}</span>`}
      ${stream && html`<button type="button" onClick=${held ? refresh : freeze} aria-pressed=${!!held}>
        ${Icon(held ? "lucide:arrow-up" : "lucide:pause")}${held ? (uk ? "До нових" : "Show latest") : (uk ? "Пауза" : "Pause")}
        ${pending > 0 && html`<b>+${pending}</b>`}
      </button>`}
    </div>`}
    ${list()}
  </div>`;
}

function CatalogueView({ page, tab, S }) {
  const [grid, setGrid] = useState(false);
  const memory = { search: useState(""), limit: useState(48), stream: useState(null), selection: useState("") };
  const filter = useStore(S.filters), segment = useStore(S.seg), prefix = useStore($prefix);
  const [query] = memory.search, [, setShown] = memory.limit;
  useEffect(() => { setShown(48); }, [filter, prefix, query, segment]);
  const loc = useStore(S.locale), t = useStore(S.t);
  const label = grid ? (loc === "uk" ? "Список" : "List") : (loc === "uk" ? "Соти" : "Honeycomb");
  return html`<section class="mr-catalogue">
    <div class="mr-title">
      <h1>${page.title[loc] || page.title.en}</h1>
      <button type="button" data-catalog-mode=${grid ? "comb" : "list"} aria-label=${label} title=${label} onClick=${() => { setGrid(!grid); globalThis.scrollTo({ top: 0 }); }}>
        ${Icon(grid ? "lucide:list" : "lucide:hexagon")}
      </button>
    </div>
    ${tab.chart && html`<${Chart} tab=${tab} />`}
    ${tab.segments && html`<${SegmentBar} tab=${tab} />`}
    ${tab.toggles && html`<${TogglesBar} tab=${tab} />`}
    ${grid ? html`<${ListView} tab=${tab} />` : html`<${Rows} memory=${memory} page=${page} tab=${tab} S=${S} loc=${loc} t=${t} />`}
  </section>`;
}

export const Catalogue = { view: CatalogueView, load: currentPages };
