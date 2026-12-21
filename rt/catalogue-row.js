import { html } from "htm/preact";
import { useState } from "preact/hooks";
import { A, Icon, field, fieldNode, safeHref } from "@microspec/core/runtime/render-ctx.js";
import { T, sys, ago, whenLabel, sinceLabel } from "@microspec/core/runtime/i18n.js";
import { pathOf, shapeOf } from "@microspec/core/runtime/shape.js";
import { noteOpen } from "@microspec/core/runtime/near.js";
import { initialsOf } from "./catalogue-data.js";

const dates = { ago, when: whenLabel, since: sinceLabel };
const rankOnly = (art, lite) => art === "rank" || lite && art !== "initial";
const excerpt = (art, lite) => !lite && !["jacket", "initial", "poster", "rank"].includes(art);
const stamp = (col, item, t, loc) => {
  if (!col) return "";
  const value = item[col.field];
  if (value == null || value === "") return "";
  return dates[col.format] ? dates[col.format](t, value, loc, true, item[col.precision]) : String(value);
};

function Insignia({ id }) {
  const d = pathOf(shapeOf(id));
  return html`<svg aria-hidden="true" viewBox="0 0 1 1" class="mr-engraving" fill="none" stroke="currentColor" stroke-width=".014">
    ${Array.from({ length: 7 }, (_, i) => html`<path key=${i} d=${d} transform=${`translate(.5 .5) rotate(${7 * i}) scale(${1 - i * .092}) translate(-.5 -.5)`} />`)}
  </svg>`;
}

function Illustration({ id, card, art, page, title, sub, item, index, lite }) {
  const [failed, setFailed] = useState("");
  const [loaded, setLoaded] = useState("");
  const raw = item[page.image || card.image];
  const src = typeof raw === "string" && raw.startsWith("data:image/") ? raw : safeHref(raw);
  const remote = !lite && !!src && src !== failed;
  if (rankOnly(art, lite)) return html`<span class="mr-rank" aria-hidden="true">${String(index + 1).padStart(2, "0")}</span>`;
  const text = art === "initial" && sub ? sub : title;
  return html`<span class="mr-art" aria-hidden="true" data-tint=${index % 4}>
    ${art === "jacket" || art === "mark" ? html`<${Insignia} id=${id} />` : null}
    <span>${art === "poster" && item.year || initialsOf(text) || "·"}</span>
    ${remote && html`<img src=${src} loading="lazy" decoding="async" alt="" onLoad=${() => setLoaded(src)} data-ready=${loaded === src || null} onError=${() => setFailed(src)} />`}
  </span>`;
}

function Info({ card, item, t, hidden }) {
  const tags = [];
  for (const tag of card.badges || []) {
    if (tag.key && tag.key === hidden || tag.when && !item[tag.when]) continue;
    const label = tag.label ? T(t, tag.label) : item[tag.field];
    if (label == null || label === "") continue;
    tags.push(html`<span key=${tag.key || tag.field || tag.label} data-tone=${tag.variant || "normal"}>
      ${tag.icon && Icon(tag.icon)}${String(label)}
    </span>`);
  }
  return tags.length ? html`<span class="mr-meta">${tags}</span>` : null;
}

function Ticker({ item, card, title, quote }) {
  const trend = item?.[card.trend], amount = quote ? quote.amount : item?.[card.trailing];
  return html`<span class="mr-ticker" data-trend=${!!card.trend || null}>
    <strong>${item?.[card.lead]}</strong>
    <span>${title}</span>
    <b>${item && (amount == null ? "—" : [amount, card.unit].filter(Boolean).join(" "))}</b>
    ${trend != null && html`<span class="mr-change" data-up=${String(Number(trend) >= 0)}>${Number(trend) >= 0 ? "+" : ""}${trend}%</span>`}
    ${!item && card.trend && html`<span class="mr-change" />`}
  </span>`;
}

function Columns({ item, card, t, loc }) {
  return html`<span class="mr-columns">
    ${card.columns.map((col) => html`<span key=${col.field} data-align=${col.align} data-muted=${col.muted || null}>
      ${item && stamp(col, item, t, loc)}
      ${col.sub && (!item || item[col.sub]) && html`<small>${item?.[col.sub]}</small>`}
    </span>`)}
  </span>`;
}

function PendingContent({ card, page, lite }) {
  const { art } = page;
  if (art === "ticker") return html`<${Ticker} card=${card} />`;
  if (art === "columns") return html`<${Columns} card=${card} />`;
  return html`<span class=${rankOnly(art, lite) ? "mr-rank" : "mr-art"} />
    <span class="mr-lines">
      ${card.meta && html`<span class="mr-when" />`}
      <strong />
      ${card.subtitle && !page.fullName && html`<span class="mr-sub" />`}
      ${card.body && excerpt(art, lite) && html`<span class="mr-excerpt" />`}
      ${!!card.badges?.length && html`<span class="mr-meta" />`}
      ${card.more && art === "thumbnail" && html`<span class="mr-more" />`}
    </span>`;
}

export function CatalogueWait({ tab, page, lite, label }) {
  const count = page.art === "ticker" ? 10 : page.art === "columns" ? 6 : 4;
  return html`<div data-skel role="status" aria-busy="true" aria-label=${label} class="mr-results mr-wait">
    ${!!tab.sections?.length && html`<span class="mr-section" aria-hidden="true" />`}
    ${Array.from({ length: count }, (_, i) => html`<div key=${i} class="mr-card" aria-hidden="true">
      <div class="mr-open"><${PendingContent} card=${tab.card} page=${page} lite=${lite} /></div>
      ${A.spec.fav && html`<span class="mr-fav" />`}
    </div>`)}
  </div>`;
}

export function CatalogueRow({ row, tab, page, t, loc, index, lite, selected, select }) {
  const { item, id, saved, group, quote } = row, card = tab.card, art = page.art;
  const title = quote?.title ?? (card.title ? field(item, card.title, loc) : stamp(card.columns?.[0], item, t, loc));
  const sub = card.subtitle ? field(item, card.subtitle, loc) : null;
  const when = stamp(card.meta, item, t, loc);
  const body = card.body && field(item, card.body, loc);
  const url = card.href && safeHref(item[card.href]);
  const canOpen = A.spec.detail || url;
  const open = (event) => {
    select(id, event.currentTarget);
    if (A.spec.detail) A.S.detail.set(item);
    else if (url) { noteOpen(id); globalThis.open(url, "_blank", "noopener"); }
  };
  const main = art === "ticker" ? html`<${Ticker} item=${item} card=${card} title=${title} quote=${quote} />`
    : art === "columns" ? html`<${Columns} item=${item} card=${card} t=${t} loc=${loc} />`
    : html`<${Illustration} id=${id} art=${art} page=${page} card=${card} title=${title} sub=${sub} item=${item} index=${index} lite=${lite} />
      <span class="mr-lines">
        ${when && html`<span class="mr-when">${when}</span>`}
        <strong>${page.fullName && sub ? `${sub} / ${title}` : title}</strong>
        ${sub && !page.fullName && html`<span class="mr-sub">${sub}</span>`}
        ${item.langName && html`<span class="mr-sub">${item.langName}</span>`}
        ${body && excerpt(art, lite) && html`<span class="mr-excerpt">${fieldNode(item, card.body, loc)}</span>`}
        <${Info} card=${card} item=${item} t=${t} hidden=${tab.sections?.[group]?.hideBadge} />
        ${card.more && art === "thumbnail" && html`<span class="mr-more">${T(t, card.more)} ${Icon("lucide:arrow-up-right")}</span>`}
      </span>`;
  return html`<article class="card mr-card" data-item=${id} data-selected=${selected || null}>
    ${canOpen ? html`<button type="button" class="aw-tap mr-open" aria-label=${art === "portrait" ? [title, sub].filter(Boolean).join(" · ") : null} onClick=${open} data-row=${art === "columns" ? index : null}>${main}</button>` : html`<div class="mr-open">${main}</div>`}
    ${A.spec.fav && html`<button type="button" data-fav=${id} aria-label=${`${T(t, saved ? "unfavAria" : "favAria")} · ${title || sys("openItem", loc)}`}
      aria-pressed=${saved} class="mr-fav" onClick=${() => A.toggleFav(item)}>
      ${Icon(art === "ticker" ? "lucide:star" : saved ? "lucide:bookmark-check" : "lucide:bookmark")}
    </button>`}
  </article>`;
}
