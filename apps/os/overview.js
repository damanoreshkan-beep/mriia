import { html } from "htm/preact";
import { useRef, useEffect, useState } from "preact/hooks";
import { useStore } from "@nanostores/preact";
import { Comb } from "/_rt/comb.js";
import { shapeOf, pathOf } from "/_rt/shape.js";
import { useLetters, $prefix, nextOf } from "/_rt/letters.js";
import { Flower } from "./flower.js";
import { Icon } from "./ui.js";
import { T } from "/_rt/i18n.js";

const actions = [
  ["scenes", "tileScenes", "hintScenes", "lucide:layout-grid", "M9 5Q7 4 7 6V18Q7 20 9 19L20 13Q21.5 12 20 11Z"],
  ["gear", "tileGear", "hintGear", "lucide:watch", "M12 19V3M9 6L12 3L15 6M12 16L6 12V9M12 13L18 9V7M5 8H7M17 6H19M10 20A2 2 0 1 0 14 20A2 2 0 1 0 10 20"],
  ["perms", "tilePerms", "hintPerms", "lucide:shield-check", "M12 2L20 5V11Q20 18 12 22Q4 18 4 11V5ZM8 12L11 15L16 9"],
  ["store", "storeTile", "hintStore", "lucide:store", "M4 4H10V10H4ZM14 4H20V10H14ZM4 14H10V20H4ZM14 14H20V20H14Z"],
  ["audit", "tileAudit", "hintAudit", "lucide:link", "M9 15L15 9M8 11L5 14A4 4 0 0 0 11 20L14 17M16 13L19 10A4 4 0 0 0 13 4L10 7"],
  ["station", "tileStation", "hintStation", "lucide:radio", "M12 13V21M10 11A2 2 0 1 0 14 11A2 2 0 1 0 10 11M7 6Q2 11 7 16M17 6Q22 11 17 16M4 3Q-3 11 4 19M20 3Q27 11 20 19"],
  ["ports", "tilePorts", "hintPorts", "lucide:plug", "M8 3V8M16 3V8M4 8H20M6 8V12A6 6 0 0 0 18 12V8M12 18V22"],
  ["console", "tileConsole", "hintConsole", "lucide:terminal", "M4 6L10 12L4 18M12 18H20"],
];

function artwork(form, glyph, tint, large) {
  const rim = pathOf(form);
  const mark = large ? "translate(37 19) scale(1.08)" : "translate(25 25) scale(2.08)";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 100 100">
    <defs><radialGradient id="light" cy=".35" r=".65">
      <stop stop-color="${tint}" stop-opacity=".28"/><stop offset=".62" stop-color="${tint}" stop-opacity=".06"/><stop offset="1" stop-color="${tint}" stop-opacity=".46"/>
    </radialGradient></defs>
    <path transform="scale(100)" d="${rim}" fill="#07090d"/>
    <path transform="scale(100)" d="${rim}" fill="url(#light)"/>
    <g fill="none" stroke="${tint}" stroke-linecap="round" stroke-linejoin="round">
      <path d="${rim}" transform="translate(3 3) scale(94)" stroke-width=".009"/>
      <path d="${rim}" transform="translate(6 6) scale(88)" stroke-width=".004" opacity=".66"/>
      <g transform="${mark}"><path d="${glyph}" stroke-width="4" opacity=".15"/><path d="${glyph}" stroke-width="1.7"/><path d="${glyph}" stroke="#fff" stroke-width=".65"/></g>
    </g></svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}

const art = actions.map(([id, label, hint, symbol, glyph], i) => {
  const form = shapeOf(id === "console" ? id : "os:" + id);
  const tint = i % 2 ? "#65E6EB" : "#FFC462";
  const icons = [];
  return { id, label, hint, form, symbol, angle: i * 360 / actions.length, color: i % 2 ? "secondary" : "accent",
    image: (large) => icons[+large] ??= artwork(form, glyph, tint, large) };
});

function Launcher({ items, cell, lite, ...props }) {
  const names = items.map((it) => it.name);
  useLetters(names);
  const prefix = useStore($prefix);
  const hits = prefix ? nextOf(names, prefix).hits : [];
  if (!lite && !hits.length) return html`<${Flower} items=${items} ...${props} />`;
  const visible = hits.length ? hits.map((i) => items[i]) : items;
  return html`<div data-comb=${lite ? "lite" : "filtered"} class="ms-comb">
    <div class="ms-comb-cells ms-comb-lg">${visible.map((it, i) => cell(it, i, "dom"))}</div>
  </div>`;
}

export function Overview({ t, open, lite, children, expanded, all, closeAll, selected, select }) {
  const ref = useRef(null);
  const [focus, setFocus] = useState(null);
  const dial = !all && !expanded && !lite;
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || !all || expanded || lite || typeof ResizeObserver === "undefined") return;
    const measure = () => setHeight(el.offsetHeight);
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, [expanded, lite, all]);
  const items = art.map((it) => ({ ...it, name: T(t, it.label), subtitle: T(t, it.hint) }));
  const activate = (it) => {
    select(it.id);
    if (it.id === "store") location.assign("../store/");
    else open(it.id);
  };
  const cell = (it, _i, mode) => {
    const store = it.id === "store";
    const Tag = store ? "a" : "button";
    return html`<${Tag} key=${it.id} data-go=${it.id} data-form=${it.form} aria-label=${it.name}
      data-store=${store ? "true" : null} href=${store ? "../store/" : null} onClick=${store ? null : () => activate(it)}
      class="flex flex-col items-center gap-1 min-w-0 ms-press">
      ${mode === "dom" ? html`<img src=${it.icon || it.image(false)} class="w-3/4 max-w-24 aspect-square" alt="" />` : null}
      <span class="text-sm font-medium leading-tight text-center">${it.name}</span>
    <//>`;
  };
  return html`<div class=${dial ? "ms-stage overflow-y-auto overscroll-contain" : ""}>
    <div class=${dial ? "min-h-full flex flex-col gap-[var(--ms-gap)] max-w-xl mx-auto px-4 py-[var(--ms-gap)]" : ""}>
      <div ref=${ref} class=${all && !expanded ? "relative z-10 pointer-events-none [&_button]:pointer-events-auto [&_summary]:pointer-events-auto" : ""}>
        ${children}
        ${all && !expanded ? html`<button data-back-to-flower class="btn btn-ghost btn-sm rounded-full sf-raised mt-2" onClick=${closeAll}>
          ${Icon("lucide:flower-2")}${T(t, "backToFlower")}
        </button>` : null}
      </div>
      ${!expanded ? html`<div data-tiles class=${dial ? "flex flex-col flex-1" : "pt-3"}>
        ${all && !lite ? html`<${Comb} items=${items.map((it) => ({ ...it, icon: it.image(focus === it.id) }))}
          cell=${cell} focus=${selected} top=${height + 32} onOpen=${activate} onBloom=${(it) => setFocus(it?.id || null)} />`
          : html`<${Launcher} t=${t} items=${items} cell=${cell} lite=${lite} selected=${selected}
              select=${select} activate=${activate} showAll=${() => open("sections")} />`}
      </div>` : null}
    </div>
  </div>`;
}
