import { html } from "htm/preact";
import { T } from "/_rt/i18n.js";
import { Icon } from "./ui.js";

const rim = "M170 112C156 96 129 78 132 51C134 32 148 18 170 13C192 18 206 32 208 51C211 78 184 96 170 112Z";
const strands = Array.from({ length: 8 }, (_, j) => ({
  d: `M170 116C${151 + j * 1.1} ${102 - j * 2} ${102 + j * 6.4} ${41 + j * 1.3} 170 ${13 + j * 3}C${238 - j * 6.4} ${41 + j * 1.3} ${189 - j * 1.1} ${102 - j * 2} 170 116Z`,
  tilt: `rotate(${j * .96 - 2.8} 170 60)`,
  opacity: .16 + (7 - j) * .047,
}));

function Filaments({ items, selected }) {
  return html`<svg aria-hidden="true" focusable="false" viewBox="0 0 340 340" fill="none" stroke="currentColor"
    stroke-linecap="round" stroke-linejoin="round" class="absolute inset-0 w-full h-full pointer-events-none text-secondary">
    <defs>
      <g id="os-strands">
        <path d="M170 13Q282 25 282 58Q271 99 170 117Q69 99 58 58Q58 25 170 13Z" stroke-width=".67" opacity=".29" />
        ${strands.map((line, i) => html`<path key=${i} d=${line.d} transform=${line.tilt} opacity=${line.opacity} stroke-width=${i ? .66 : 1.15} />`)}
        <path d="M162 115Q119 88 109 26M178 115Q221 88 231 26" stroke-width=".58" opacity=".62" />
        <circle cx="109" cy="26" r="1.35" stroke="none" fill="var(--color-accent)" />
        <circle cx="170" cy="58" r="22.2" fill="var(--color-base-100)" fill-opacity=".92" stroke-opacity=".3" />
      </g>
    </defs>
    <circle cx="170" cy="170" r="156" stroke-dasharray="1 4.1" opacity=".43" />
    ${items.map((it) => {
      const current = it.id === selected;
      return html`<g key=${it.id} transform=${`rotate(${it.angle} 170 170)`} opacity=${current ? 1 : .68}>
        <path d=${rim} fill="currentColor" fill-opacity=${current ? .18 : .025} stroke-width=${current ? 1.8 : 1} stroke-opacity=".66" />
        <use href="#os-strands" />
        <circle cx="170" cy="13" r=${current ? 7 : 4} fill="currentColor" stroke="none" opacity=".16" />
        <circle cx="170" cy="13" r=${current ? 3.5 : 1.95} fill="currentColor" stroke="none" />
      </g>`;
    })}
    <circle cx="170" cy="170" r="61" stroke-width=".7" opacity=".7" />
    <circle cx="170" cy="170" r="54" fill="var(--color-base-100)" stroke-width=".85" />
    <circle cx="170" cy="170" r="49" stroke-dasharray=".1 3.8" opacity=".67" />
  </svg>`;
}

export function Flower({ t, items, selected, select, activate, showAll }) {
  const index = items.findIndex((it) => it.id === selected);
  const current = items[index];
  const move = (step) => select(items[(index + step + items.length) % items.length].id);
  const change = (e) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    move(step);
  };
  const button = "btn btn-circle btn-ghost sf-raised h-[var(--ms-ctl)] w-[var(--ms-ctl)]";
  const enter = () => activate(current);
  return html`<div data-flower=${selected} onKeyDown=${change} class="flex flex-col flex-1 gap-[var(--ms-gap)]">
    <div class="relative flex-1" style="min-height:clamp(13rem,48dvh,16rem)">
      <div class="absolute inset-0 grid place-items-center" style="container-type:size">
        <div class="relative aspect-square" style="width:min(100cqw,100cqh,32rem);container-type:inline-size">
          <${Filaments} items=${items} selected=${selected} />
          ${items.map((it) => {
            const chosen = it.id === selected;
            return html`<button key=${it.id} type="button" data-form=${it.form} data-go=${it.id} data-store=${it.id === "store" ? "true" : null}
              aria-pressed=${chosen} aria-label=${it.name} onClick=${() => select(it.id)}
              class="absolute top-1/2 left-1/2 grid place-items-center rounded-full aspect-square"
              style=${`width:max(14%,2.75rem);transform:translate(-50%,-50%) rotate(${it.angle}deg) translateY(-32.94cqw) rotate(${-it.angle}deg)`}>
              <span class=${`grid place-items-center rounded-full ms-press ${chosen ? "bg-primary text-primary-content" : ""}`}
                style="width:14cqw;aspect-ratio:1;font-size:clamp(1.125rem,6.6cqw,2rem)">
                ${Icon(it.symbol)}
              </span>
            </button>`;
          })}
          <button data-enter=${selected} type="button" aria-label=${T(t, "openSection", { name: current.name })} onClick=${enter}
            class="absolute inset-0 m-auto grid justify-items-center content-center aspect-square w-[29%] rounded-full leading-tight ms-press">
            <span class="font-mono text-secondary" style="font-size:clamp(.625rem,3.2cqw,.95rem)">${String(index + 1).padStart(2, "0")} / ${String(items.length).padStart(2, "0")}</span>
            <span class="font-semibold tracking-tight" style=${`font-size:${current.name.length > 9 ? 4 : current.name.length > 6 ? 4.65 : 5.55}cqw`}>${current.name}</span>
            ${Icon("lucide:arrow-right", "text-[5cqw]")}
          </button>
        </div>
      </div>
    </div>
    <div class="flex items-center justify-between gap-2">
      <button data-previous type="button" class=${button} aria-label=${T(t, "previousSection")} onClick=${() => move(-1)}>${Icon("lucide:arrow-left", "text-xl")}</button>
      <button data-section-action type="button" onClick=${enter} aria-live="polite" aria-atomic="true"
        class="flex-1 min-w-0 min-h-[var(--ms-ctl)] text-lg font-semibold tracking-tight leading-tight ms-press">${current.subtitle}</button>
      <button data-next type="button" class=${button} aria-label=${T(t, "nextSection")} onClick=${() => move(1)}>${Icon("lucide:arrow-right", "text-xl")}</button>
    </div>
    <button data-all-sections type="button" class="btn btn-ghost sf-raised rounded-full self-center h-[var(--ms-ctl)]" onClick=${showAll}>
      ${Icon("lucide:layout-grid", "text-lg")}${T(t, "allSections")}
    </button>
  </div>`;
}
