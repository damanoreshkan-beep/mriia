import { Fragment } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { html } from "htm/preact";
import { useStore } from "@nanostores/preact";
import { Chart, ListView, SegmentBar, TogglesBar } from "@microspec/core/runtime/list.js";
import { A, Empty, Icon, field, debouncedLoad } from "@microspec/core/runtime/render-ctx.js";
import { T, intlLocale } from "@microspec/core/runtime/i18n.js";
import { $lettersOpen, $prefix, fold, nextOf, useLetters } from "@microspec/core/runtime/letters.js";
import { useBackLayer } from "@microspec/core/runtime/overlay.js";
import { $displayMode, liteDisplay } from "@microspec/core/runtime/perf.js";
import { warm, trTick } from "@microspec/core/runtime/translate.js";
import { warmMeta, metaTick } from "@microspec/core/runtime/enrich.js";
import { noteOpen } from "@microspec/core/runtime/near.js";
import { collectRows, currencyQuote, currentPages, pendingCount } from "./catalogue-data.js";
import { CatalogueRow, CatalogueWait } from "./catalogue-row.js";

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

function setOrigin(target, name, button) {
  const art = button.querySelector(".mr-art")?.getBoundingClientRect();
  const rect = art?.width && art.height ? art : button.getBoundingClientRect();
  const px = (value, limit) => Math.round(Math.max(0, Math.min(value, limit))) + "px";
  target.style.setProperty(name + "-x", px(rect.left + rect.width / 2, innerWidth));
  target.style.setProperty(name + "-y", px(rect.top + rect.height / 2, innerHeight));
}

function finishArrival(card) {
  card.removeAttribute("data-mr-arrival");
  card.style.removeProperty("--mr-index");
}

function useFirstCards(arrived, ready) {
  const results = useRef(null);
  useLayoutEffect(() => {
    if (!ready || !results.current || arrived.current) return;
    arrived.current = true;
    if (!document.documentElement.hasAttribute("data-mr-motion") || globalThis.scrollY > 0) return;
    const bottom = document.querySelector("nav[data-dock]")?.getBoundingClientRect().top || innerHeight;
    const list = results.current, cards = [];
    for (const card of list.children) {
      if (!card.matches(".mr-card")) continue;
      const rect = card.getBoundingClientRect();
      if (rect.top >= bottom) break;
      if (rect.bottom > 0 && rect.height) cards.push(card);
      if (cards.length === 6) break;
    }
    cards.forEach((card, i) => {
      card.setAttribute("data-mr-arrival", "");
      card.style.setProperty("--mr-index", String(i));
    });
    return () => list.querySelectorAll("[data-mr-arrival]").forEach(finishArrival);
  }, [arrived, ready]);
  return results;
}

function Rows({ page, tab, loc, t, S, memory, arrived }) {
  const data = useStore(S.data), fav = useStore(S.fav), filters = useStore(S.filters);
  const segment = useStore(S.seg), prefix = useStore($prefix), query = useStore(S.query);
  const lite = liteDisplay(useStore($displayMode));
  const [search] = memory.search, [shown, setShown] = memory.limit;
  const [held, setHeld] = memory.stream, [selected, setSelected] = memory.selection;
  const saved = tab.source === "fav", stream = page.streamKey;
  const tick = useStore(trTick), mt = useStore(metaTick);
  const q = tab.searchFetch ? prefix : search;
  useEffect(() => {
    if (!tab.searchFetch || q === S.query.get()) return;
    S.query.set(q);
    debouncedLoad();
  }, [q, tab.searchFetch, S]);
  useEffect(() => {
    const clearOrigin = () => {
      document.documentElement.style.removeProperty("--mr-origin-x");
      document.documentElement.style.removeProperty("--mr-origin-y");
    };
    const stop = S.detail.listen((item) => {
      if (item) noteOpen(String(A.favKey(item) || item[tab.card.title] || item[tab.card.columns?.[0]?.field] || ""));
      else clearOrigin();
    });
    return () => { stop(); clearOrigin(); };
  }, [S, tab]);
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
  const card = tab.card, key = card.title || card.columns?.[0]?.field;
  const currencyLocale = page.currency && intlLocale(loc);
  const rows = useMemo(() => {
    const list = collectRows(A.spec, tab, held ? { items: held } : data, fav, filters, segment);
    return currencyLocale ? list.map((row) => ({ ...row, quote: currencyQuote(row.item, card, currencyLocale) })) : list;
  }, [data.items, held, fav, filters, segment, tab, currencyLocale]);
  const names = useMemo(() => rows.map(({ item, quote }) => quote?.aliases ?? String(field(item, key, loc) ?? "")), [rows, loc, tick]);
  useLetters(names, !!tab.searchFetch);
  const hits = useMemo(() => {
    if (tab.searchFetch) return rows;
    const pool = prefix ? nextOf(names, prefix).hits : null;
    const list = pool ? pool.map((i) => rows[i]) : rows;
    if (!search.trim()) return list;
    const str = fold(search.trim());
    return list.filter(({ item, quote }) => quote && fold(quote.title).includes(str) ||
      [key, card.subtitle, card.lead, ...(card.badges || []).map((b) => b.field)]
      .some((name) => name && fold(field(item, name, loc)).includes(str)));
  }, [rows, names, search, prefix, loc, tab.searchFetch]);
  useEffect(() => {
    const items = hits.slice(0, shown).map((row) => row.item);
    const { enrich, translate } = A.spec;
    if (enrich) warmMeta(items.map((item) => item[enrich.url]));
    if (translate?.length && loc !== "en") warm(items.flatMap((it) => translate.map((f) => field(it, f, "en"))), loc);
  }, [hits, shown, loc, mt]);
  const uk = loc === "uk", refresh = () => { setHeld(null); setSelected(""); globalThis.scrollTo({ top: 0 }); };
  const placeholder = t[tab.searchKey] || (uk ? "Пошук" : "Search");
  const target = page.emptyTo && A.spec.tabs.find((item) => item.id === page.emptyTo);
  const busy = !saved && (data.loading || tab.searchFetch && q !== query);
  const waiting = busy && (!hits.length || tab.searchFetch && q !== query);
  const prompt = tab.searchFetch && !tab.browse && !q.trim();
  const action = (label, run) => html`<button type="button" class="mr-retry" onClick=${run}>${label}${Icon("lucide:arrow-right")}</button>`;
  const paginate = !!tab.paginate && !saved;
  const manual = !tab.searchFetch && !!(q.trim() || prefix);
  const results = useFirstCards(arrived, !lite && !manual && !prompt && !waiting && hits.length > 0);
  const select = (id, button) => {
    if (A.spec.detail && document.documentElement.hasAttribute("data-mr-motion")) {
      setOrigin(document.documentElement, "--mr-origin", button);
    }
    freeze();
    setSelected(id);
  };
  const more = html`<${More} rows=${hits} shown=${shown} setShown=${setShown} data=${data} paginate=${paginate} manual=${manual || !hits.length} loc=${loc} />`;
  const list = () => {
    if (prompt) return Empty(tab.prompt?.icon || "lucide:search", T(t, tab.prompt?.text || "searchPrompt"), t[tab.prompt?.hint || "searchPromptHint"]);
    if (waiting) return html`<${CatalogueWait} tab=${tab} page=${page} lite=${lite} label=${t.statusLoading || t.title} />`;
    if (!saved && data.error && !hits.length) return html`<div class="mr-empty">
      ${Empty("lucide:cloud-off", t.statusError || (uk ? "Дані недоступні" : "Data unavailable"), t.errorHint)}
      ${A.canRefresh && action(uk ? "Оновити" : "Retry", A.load)}
    </div>`;
    if (!hits.length) {
      const searching = q.trim() || prefix;
      return html`<div class="mr-empty">
        ${Empty(tab.empty?.icon || "lucide:search-x", (searching ? t.noResults : t[tab.empty?.text]) || t.noResults || (uk ? "Поки порожньо" : "Nothing here yet"), searching ? t.noResultsHint : t[tab.empty?.hint])}
        ${more}
        ${searching ? action(uk ? "Очистити запит" : "Clear search", memory.clear) : target && action(T(t, target.label), () => S.tab.set(target.id))}
      </div>`;
    }
    const visible = hits.slice(0, shown);
    return html`<${Fragment}>
      <div ref=${results} class="mr-results" data-results=${hits.length} aria-busy=${!!busy}>
        ${visible.map((row, i) => {
          const section = tab.sections?.[row.group];
          const title = section && row.group !== visible[i - 1]?.group ? T(t, section.label, { cat: filters[section.labelParams] }) : "";
          return html`<${Fragment} key=${row.id}>
            ${title && html`<h2 class="mr-section">${section.icon && Icon(section.icon)}${title}</h2>`}
            <${CatalogueRow} row=${row} tab=${tab} page=${page} loc=${loc} t=${t} index=${i} lite=${lite}
              selected=${row.id === selected} select=${select} />
          </${Fragment}>`;
        })}
      </div>
      ${more}
    </${Fragment}>`;
  };
  return html`<div class="mr-rows" data-catalogue=${tab.id}>
    ${tab.search && html`<label class="mr-search">
      ${Icon("lucide:search")}
      <textarea rows="1" data-line enterkeyhint="search" autoComplete="off" aria-label=${placeholder} placeholder=${placeholder} value=${q} onInput=${(e) => memory.lookup(e.currentTarget.value)}></textarea>
      <span class="mr-count" aria-hidden=${prompt || busy || null} data-pending=${!prompt && busy || null}>${!prompt && !busy && hits.length}</span>
    </label>`}
    ${page.controls && html`<${FilterBar} keys=${page.controls} filters=${filters} t=${t} busy=${busy} />`}
    ${tab.banner && html`<details class="mr-notice"><summary>${Icon(tab.banner.icon)}${T(t, tab.banner.titleKey)}</summary><p>${T(t, tab.banner.bodyKey)}</p></details>`}
    ${page.note && html`<p class="mr-hint">${page.note[loc] || page.note.en}</p>`}
    ${(stream || updated || page.updated && waiting) && html`<div class="mr-stream">
      ${updated ? html`<span>${uk ? "Оновлено" : "Updated"} · ${updated}</span>`
        : page.updated && waiting && html`<span aria-hidden="true" data-pending />`}
      ${stream && html`<button type="button" onClick=${held ? refresh : freeze} aria-pressed=${!!held}>
        ${Icon(held ? "lucide:arrow-up" : "lucide:pause")}${held ? (uk ? "До нових" : "Show latest") : (uk ? "Пауза" : "Pause")}
        ${pending > 0 && html`<b>+${pending}</b>`}
      </button>`}
    </div>`}
    ${list()}
  </div>`;
}

function scrollAfterRender(top) {
  const frame = requestAnimationFrame(() => globalThis.scrollTo({ top }));
  return () => cancelAnimationFrame(frame);
}

function useCatalogue(tab, S) {
  const [grid, setGrid] = useState(false);
  const filter = useStore(S.filters), segment = useStore(S.seg), prefix = useStore($prefix);
  const search = useState(""), limit = useState(48), stream = useState(null), selection = useState("");
  const [query, setQuery] = search, [shown, setShown] = limit;
  const lettersOpen = useStore($lettersOpen);
  const registered = useRef(false), beforeSearch = useRef(null), listY = useRef(null);
  const searching = !!(query.trim() || prefix.trim());
  const active = searching && (!lettersOpen || registered.current);
  useLayoutEffect(() => { registered.current = active; }, [active]);
  const remember = (value) => {
    if (!grid && value.trim() && !beforeSearch.current) beforeSearch.current = { top: globalThis.scrollY, shown, filter, segment };
  };
  useLayoutEffect(() => $prefix.listen(remember), [grid, shown, filter, segment]);
  const lookup = (value) => {
    if (tab.searchFetch) $prefix.set(value);
    else { remember(value); $prefix.set(""); setQuery(value); }
  };
  const clear = () => { $prefix.set(""); setQuery(""); };
  useBackLayer(active, clear);
  useBackLayer(grid, () => setGrid(false));
  useLayoutEffect(() => {
    const saved = beforeSearch.current;
    if (!searching) beforeSearch.current = null;
    if (searching || !saved || saved.filter !== filter || saved.segment !== segment) { setShown(48); return; }
    setShown(saved.shown);
    return scrollAfterRender(saved.top);
  }, [filter, prefix, query, segment]);
  const toggle = () => {
    if (!grid) listY.current = globalThis.scrollY;
    setGrid(!grid);
  };
  useLayoutEffect(() => {
    if (listY.current == null) return;
    const top = grid ? 0 : listY.current;
    if (!grid) listY.current = null;
    return scrollAfterRender(top);
  }, [grid]);
  return { grid, toggle, memory: { search, limit, stream, selection, lookup, clear } };
}

function CatalogueView({ page, tab, S }) {
  const { grid, toggle, memory } = useCatalogue(tab, S);
  const arrived = useRef(false);
  const loc = useStore(S.locale), t = useStore(S.t);
  const label = grid ? (loc === "uk" ? "Список" : "List") : (loc === "uk" ? "Соти" : "Honeycomb");
  const switchMode = ({ currentTarget }) => {
    const host = currentTarget.closest(".mr-catalogue");
    if (!grid && document.documentElement.hasAttribute("data-mr-motion")) {
      setOrigin(host, "--mr-comb", currentTarget);
      host.setAttribute("data-mr-comb-enter", "");
    } else host.removeAttribute("data-mr-comb-enter");
    toggle();
  };
  const settled = ({ animationName, target, currentTarget }) => {
    if (animationName === "mrCardEnter") finishArrival(target);
    if (animationName === "mrCombEnter") {
      currentTarget.removeAttribute("data-mr-comb-enter");
      currentTarget.style.removeProperty("--mr-comb-x");
      currentTarget.style.removeProperty("--mr-comb-y");
    }
  };
  return html`<section class="mr-catalogue" onAnimationEnd=${settled} onAnimationCancel=${settled}>
    <div class="mr-title">
      <h1>${page.title[loc] || page.title.en}</h1>
      <button type="button" data-catalog-mode=${grid ? "comb" : "list"} aria-label=${label} title=${label} onClick=${switchMode}>
        ${Icon(grid ? "lucide:list" : "lucide:hexagon")}
      </button>
    </div>
    ${tab.chart && html`<${Chart} tab=${tab} />`}
    ${tab.segments && html`<${SegmentBar} tab=${tab} />`}
    ${tab.toggles && html`<${TogglesBar} tab=${tab} />`}
    ${grid ? html`<${ListView} tab=${tab} />` : html`<${Rows} arrived=${arrived} memory=${memory} page=${page} tab=${tab} S=${S} loc=${loc} t=${t} />`}
  </section>`;
}

export const Catalogue = { view: CatalogueView, load: currentPages };
