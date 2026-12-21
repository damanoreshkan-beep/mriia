import { html } from "htm/preact";
import { useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";

const mark = (el, attr, step) => {
  if (step < 0) return () => {};
  const cells = el.querySelectorAll(`[data-step="${step}"]`);
  cells.forEach((cell) => cell.setAttribute(attr, ""));
  return () => cells.forEach((cell) => cell.removeAttribute(attr));
};

export function StepGrid({ title, zoomLabel, steps, rows, current = -1, sweep = -1, onToggle }) {
  const [zoom, setZoom] = useState(false);
  const grid = useRef(), toggle = useRef();
  toggle.current = onToggle;
  const half = steps.length / 2;
  const focus = (end) => { grid.current.scrollLeft = end ? grid.current.scrollWidth : 0; };
  useLayoutEffect(() => focus(zoom && current >= half), [zoom]);
  useLayoutEffect(() => mark(grid.current, "data-current", current), [current, rows]);
  useLayoutEffect(() => mark(grid.current, "data-sweep", sweep), [sweep, rows]);
  const cells = useMemo(() => rows.map(({ id, name, label, values, tone }) => html`
    <div key=${id} class="flex items-center gap-[3px]">
      <div class=${`w-8 shrink-0 sticky left-0 z-[1] bg-base-100 h-10 grid place-items-center text-center font-medium text-sm tabular-nums ${values.some(Boolean) ? "text-base-content" : "text-muted"}`} title=${name}>${label}</div>
      ${steps.map((s) => html`<button data-cell=${`${id}-${s}`} data-step=${s} key=${s} type="button"
        aria-pressed=${!!values[s]} aria-label=${`${name} · ${s + 1}`} onClick=${() => toggle.current(id, s)}
        class=${`flex-1 min-w-0 h-10 touch-manipulation data-current:outline-2 data-current:outline-base-content/65 data-sweep:outline-2 data-sweep:outline-accent ${s && s % 4 === 0 ? "ml-1" : ""} ${values[s] ? `rounded-full sf-e2 ${tone || "bg-primary"}` : "rounded-md sf-inset"}`}></button>`)}
    </div>`), [rows, steps]);
  return html`<section class="min-w-0 flex flex-col gap-3" data-steps=${steps.length} data-zoomed=${zoom ? "1" : "0"}>
    <div class="flex items-center flex-wrap justify-between gap-2">
      <h2 class="text-xl font-semibold tracking-tight">${title}</h2>
      <div class="flex items-center gap-1">
        ${zoom ? html`<button type="button" class="btn btn-ghost px-2 tabular-nums" onClick=${() => focus(false)}>1–${half}</button>
          <button type="button" class="btn btn-ghost px-2 tabular-nums" onClick=${() => focus(true)}>${half + 1}–${steps.length}</button>` : null}
        <button type="button" class="btn btn-ghost gap-1 px-2" data-zoom aria-label=${zoomLabel} aria-pressed=${zoom} onClick=${() => setZoom(!zoom)}>
          <iconify-icon icon=${zoom ? "lucide:zoom-out" : "lucide:zoom-in"} class="text-lg"></iconify-icon>${zoom ? half : steps.length}
        </button>
      </div>
    </div>
    <div ref=${grid} class="overflow-x-auto overscroll-x-contain pb-2">
      <div class="flex flex-col gap-[3px]" style=${zoom ? "width:calc(200% - 2rem)" : ""}>
        <div class="flex items-center gap-[3px] py-1" aria-hidden="true">
          <div class="w-8 shrink-0 sticky left-0 z-[1] bg-base-100 h-2"></div>
          ${steps.map((s) => html`<div key=${s} data-step=${s} class=${`flex-1 h-1.5 rounded-full bg-base-content/15 data-current:bg-secondary data-sweep:bg-accent ${s && s % 4 === 0 ? "ml-1" : ""}`}></div>`)}
        </div>
        ${cells}
      </div>
    </div>
  </section>`;
}
