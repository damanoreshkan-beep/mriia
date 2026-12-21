import { gate } from "@microspec/core/runtime/gate.js";
import { $displayMode, liteDisplay } from "@microspec/core/runtime/perf.js";
import { allowMotion, entryFrame, pageMotion } from "./transition-plan.js";

const surfaces = [
  "[data-device-art], [data-cover], [data-mascot], [data-portrait], [data-poster], [data-aqi], [data-forecast]",
  ".card, [data-gear], [data-day-row], [data-fs-entry], [data-layer][data-on], [data-step], [data-habit], [data-clip-row]",
  "h1, h2, [data-empty], .mr-empty, [data-prime], .btn-primary",
];

function targets(view) {
  for (const selector of surfaces) {
    const group = [];
    for (const el of view.querySelectorAll(selector)) {
      if (el.closest(".ms-stagger, .ms-reveal, .ms-detail-in, [aria-hidden=true]") ||
        el.matches(".fixed, .sticky, .ms-stage, canvas, video") || el.querySelector(".ms-stage, .fixed, canvas, video") ||
        group.some((item) => item.contains(el))) continue;
      const rect = el.getBoundingClientRect();
      if (rect.height && rect.width && rect.bottom > 0 && rect.top < innerHeight &&
        getComputedStyle(el).transform === "none" && !el.getAnimations().length) group.push(el);
      if (group.length === 4) break;
    }
    if (group.length) return group;
  }
  return [];
}

export function installMotion() {
  const root = document.documentElement;
  const media = matchMedia("(prefers-reduced-motion: reduce)");
  const preview = new URLSearchParams(location.search).has("__anim");
  const effects = new Set();
  let frame = 0;
  const cancel = () => {
    cancelAnimationFrame(frame);
    for (const effect of effects) effect.cancel();
    effects.clear();
  };
  const sync = () => {
    const active = allowMotion({
      preview, lite: liteDisplay($displayMode.get()), reduced: media.matches, hidden: document.hidden, test: gate,
    });
    root.toggleAttribute("data-mr-motion", active);
    if (!active) cancel();
  };
  $displayMode.subscribe(sync);
  media.addEventListener("change", sync);
  document.addEventListener("visibilitychange", sync);
  return (page, direction) => {
    cancel();
    if (!root.hasAttribute("data-mr-motion") || !root.animate || page.layout === "profile") return;
    frame = requestAnimationFrame(() => {
      const view = document.getElementById("view");
      if (!view || view.querySelector(".st-shelf, .mr-catalogue")) return;
      const motion = page.motion || pageMotion[page.layout];
      const items = motion === "fade" ? [] : targets(view);
      const from = entryFrame(items.length ? motion : "fade", direction);
      const style = getComputedStyle(root);
      const easing = style.getPropertyValue("--ease-out").trim();
      const duration = parseFloat(style.getPropertyValue("--t-state"));
      if (!easing || !(duration > 0)) return;
      if (!items.length) items.push(view);
      items.forEach((element, index) => {
        const to = from.transform ? { transform: "none", opacity: 1 } : { opacity: 1 };
        const effect = element.animate([from, to], { id: "mr-page", easing, duration, delay: index * 30, fill: "backwards" });
        effects.add(effect);
        effect.onfinish = effect.oncancel = () => effects.delete(effect);
      });
    });
  };
}
