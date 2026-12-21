import { html } from "htm/preact";
import { Fragment } from "preact";
import { useStore } from "@nanostores/preact";
import { T } from "/_rt/i18n.js";
import { Icon } from "./util.js";
import { $likes, unlike, $items, $next, $loading, $err, $active, $ephemeral, $restoreTo, $owner } from "./store.js";
import { pushFrame } from "./feed.js";
import { useShareIntake } from "./share.js";
import { SourceSheet } from "./sheets.js";
import { FeedSurface } from "./surface.js";

export function reel({ S, toast }) {
  const t = useStore(S.t), screen = useStore(S.screen);
  useShareIntake(S, toast);
  return html`<${Fragment}>
    <${FeedSurface} S=${S} t=${t} toast=${toast} />
    ${screen === "source" ? html`<${SourceSheet} S=${S} t=${t} />` : null}
  </${Fragment}>`;
}

function clipTime(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "";
  const n = Math.max(1, Math.round(seconds));
  const pad = (value) => String(value).padStart(2, "0");
  const min = Math.floor(n / 60);
  return `${min < 60 ? min : Math.floor(min / 60) + ":" + pad(min % 60)}:${pad(n % 60)}`;
}

export function liked({ S, toast }) {
  const t = useStore(S.t), likes = useStore($likes), owner = useStore($owner);
  useShareIntake(S, toast);
  const sorted = [...likes].sort((a, b) => (b.ts || 0) - (a.ts || 0));
  if (owner === "liked") return html`<${FeedSurface} S=${S} t=${t} toast=${toast} />`;
  const playAt = (i) => {
    pushFrame(S, T(t, "tabLiked"));
    $owner.set("liked"); $ephemeral.set(false); $next.set(null); $err.set(false); $loading.set(false);
    $items.set([...sorted.slice(i), ...sorted.slice(0, i)]);
    $active.set(0); $restoreTo.set(0);
  };
  if (!sorted.length) return html`<div class="rl-empty">
    ${Icon("lucide:heart", "text-5xl text-rose-500")}
    <h1 class="rl-title">${T(t, "likedTitle")}</h1>
    <p>${T(t, "likedEmpty")}</p>
    <button class="btn btn-primary rounded-full" onClick=${() => S.tab.set("reel")}>${T(t, "toFeed")}</button>
  </div>`;
  return html`<div data-liked>
    <h1 class="rl-title">${T(t, "likedTitle")}</h1>
    ${sorted.map((l, i) => html`<div class="relative aspect-[9/16] rounded-xl overflow-hidden sf-inset" key=${l.id}>
      <button data-liked-tile class="absolute inset-0 w-full h-full active:scale-[.98] transition" aria-label=${l.title || l.host} onClick=${() => playAt(i)}>
        <div class="absolute inset-0 flex items-center justify-center">${Icon("lucide:play", "text-2xl opacity-60")}</div>
        ${l.poster
          ? html`<img src=${l.poster} alt="" loading="lazy" decoding="async" class="absolute inset-0 w-full h-full object-cover" onError=${(e) => { e.currentTarget.hidden = true; }} />`
          : null}
        <div class="rl-info">
          ${clipTime(l.duration) ? html`<span class="rl-time">${clipTime(l.duration)}</span>` : null}
          ${l.title ? html`<span class="line-clamp-2" dir="auto">${l.title}</span>` : null}
          <span class="rl-origin truncate">${l.host}</span>
        </div>
      </button>
      <button class="rl-heart absolute top-1 right-1 btn btn-circle bg-black/60 border-0 text-rose-500 hover:bg-black/70" aria-label=${T(t, "unlike")} data-haptic="bump" onClick=${() => unlike(l.id)}>${Icon("lucide:heart", "text-xl fill-rose-500")}</button>
    </div>`)}
  </div>`;
}

export { sources } from "./sources.js";
