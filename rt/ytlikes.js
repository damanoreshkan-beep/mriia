import { html } from "htm/preact";
import { useEffect, useRef } from "preact/hooks";
import { atom } from "nanostores";
import { useStore } from "@nanostores/preact";
import { T } from "@microspec/core/runtime/i18n.js";
import { gate } from "@microspec/core/runtime/gate.js";
import { VPS_PROXY } from "@microspec/core/runtime/feed.js";
import { Panel } from "@microspec/core/runtime/ui.js";
import { openOutside } from "@microspec/core/runtime/tma.js";
import { session, restore } from "@microspec/core/runtime/auth.js";
import { clock, FIXTURE_LIKES } from "./muzak.js";
import { Effect, Cause } from "@microspec/core/runtime/fx.js";
import { tried } from "./task.js";
import { YTLIKES } from "./ytlikes.config.js";

const GONE = Symbol("gone");

const Icon = (icon, cls = "") => html`<iconify-icon icon=${icon} class=${cls}></iconify-icon>`;

export const $likes = atom(gate ? FIXTURE_LIKES : null);   
export const $lBusy = atom("");                            
export const $lErr = atom("");
let back = false;                                          

try {
  const u = new URL(location.href), k = u.searchParams.get("yt");
  if (k) {
    if (k !== "ok") $lErr.set(k === "denied" ? "ytDenied" : "ytFail");
    u.searchParams.delete("yt");
    window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
  }
} catch { }

const yt = (route, body = {}) => fetch(`${VPS_PROXY}${YTLIKES.route}${route}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(YTLIKES.timeout) });
const ytErr = async (r) => ((await r.json().catch(() => ({}))).error === "quota" ? "errQuota" : "errLikes");

/** Reads the list (or, `more`, its next page). → `{ was, songs }` when a page grew the list, so a caller walking the
 *  old list can walk on into the new songs; nothing otherwise. */
export async function readLikes(more = false) {
  if (gate || $lBusy.get()) return null;
  const was = more ? $likes.get() : null;
  if (more && !was?.next) return null;
  $lBusy.set(more ? "more" : "list");
  const refused = (r) => (r.status === 401 ? Effect.sync(() => $likes.set({ connected: false })) : tried(() => ytErr(r)).pipe(Effect.map((k) => $lErr.set(k)))).pipe(
    Effect.andThen(Effect.fail(GONE)),
  );
  const paged = (page) => tried(() => yt("likes", page ? { page } : {})).pipe(
    Effect.flatMap((r) => r.ok ? tried(() => r.json()) : refused(r)),
    Effect.flatMap((j) => j.connected ? Effect.succeed(j) : Effect.sync(() => $likes.set(j)).pipe(Effect.andThen(Effect.fail(GONE)))),
  );
  const grown = (songs, page, i) => paged(page).pipe(Effect.flatMap((j) => {
    const seen = new Set(songs.map((s) => s.id));
    const all = [...songs, ...j.songs.filter((s) => !seen.has(s.id))];
    const next = j.next || "";
    return all.length > (was?.songs.length || 0) || !next || i + 1 >= YTLIKES.pages ? Effect.succeed({ j, songs: all, page: next }) : grown(all, next, i + 1);
  }));
  return await Effect.runPromise(grown(was?.songs || [], was?.next || "", 0).pipe(
    Effect.map(({ j, songs, page }) => {
      $likes.set({ ...j, songs, next: page || null });
      return more ? { was: was.songs, songs } : null;
    }),
    Effect.catchCause((cause) => Effect.sync(() => {
      if (Cause.squash(cause) !== GONE) $lErr.set("errLikes");
      return null;
    })),
    Effect.ensuring(Effect.sync(() => $lBusy.set(""))),
  ));
}

/** Google's consent, coming back to this app's likes tab (`app` = the app id, edge yt.js keeps a closed list). */
export async function connect(app) {
  if (gate || $lBusy.get()) return;
  $lErr.set(""); $lBusy.set("connect");
  try {
    const r = await yt("start", { app });
    if (!r.ok) { if (r.status !== 401) $lErr.set("ytFail"); return; }   
    back = openOutside((await r.json()).url) !== "page";
  } catch { $lErr.set("ytFail"); }
  finally { $lBusy.set(""); }
}

export async function disconnect(toast, t) {
  if (!gate) { const r = await yt("revoke").catch(() => null); if (!r?.ok) { $lErr.set("errLikes"); return; } }
  $likes.set({ connected: false });
  toast?.(T(t, "ytOff"));
}

/**
 * The list on a screen: reads it once the session is there, again when the person comes back from the browser the
 * consent ran in, and the next page as the sentinel (`tail`) nears the viewport.
 * @param onMore called with readLikes(true)'s `{ was, songs }` when a scrolled-in page grew the list
 * @returns `{ l, busy, err, songs, on, reading, tail }` — `tail` is the ref for the sentinel under the list
 */
export function useLikes(onMore) {
  const sid = useStore(session)?.sid || "";
  const l = useStore($likes), busy = useStore($lBusy), err = useStore($lErr);
  useEffect(() => { if (!gate) restore().then((s) => { if (!s) $likes.set({ connected: false }); }).catch(() => {}); }, []);
  useEffect(() => { if (sid && !gate) readLikes(); }, [sid]);   
  useEffect(() => {
    const on = () => { if (back && document.visibilityState === "visible") { back = false; readLikes(); } };
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  const tail = useRef();
  const songs = l?.connected ? l.songs : [];
  useEffect(() => {
    if (!tail.current || !l?.next) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) readLikes(true).then((g) => { if (g) onMore?.(g); }); }, { rootMargin: "0px 0px 600px 0px" });
    io.observe(tail.current);
    return () => io.disconnect();
  }, [l?.next, songs.length]);
  return { l, busy, err, songs, on: !!l?.connected, reading: !gate && !!sid && l === null, tail };
}

/** Four skeleton rows: the list being read. */
export const LikesSkeleton = ({ n = 4 }) => [...Array(n).keys()].map((i) => html`<div key=${"s" + i} class="flex items-center gap-3 px-1 py-1.5"><div class="skeleton w-12 h-12 shrink-0 rounded-[var(--ms-r-in)]"></div><div class="flex-1 flex flex-col gap-1.5"><div class="skeleton h-3.5 w-2/3"></div><div class="skeleton h-3 w-1/3"></div></div></div>`);

/** Not connected (or the grant expired): what the list is and the one button. `app` goes to connect(). */
export function LikesConnect({ t, app, expired }) {
  const busy = useStore($lBusy);
  return html`<${Panel} title=${T(t, "likesTitle")}>
    <div data-connect class="flex flex-col gap-3">
      <p class="text-sm leading-relaxed text-base-content/80">${T(t, expired ? "ytExpired" : "connectBody")}</p>
      <button data-yt-connect disabled=${busy === "connect"} onClick=${() => connect(app)}
        class=${`btn btn-primary w-full h-[var(--ms-ctl)] min-h-0 gap-2 sf-e3 ${busy === "connect" ? "animate-pulse" : ""}`}>
        ${Icon("lucide:heart", "text-[length:var(--ms-icon)]")}<span>${T(t, busy === "connect" ? "connecting" : "connect")}</span>
      </button>
      <p class="text-xs leading-relaxed text-base-content/70">${T(t, "connectNote")}</p>
    </div>
  <//>`;
}

/** The list's head: whose YouTube it is, and behind the app's confirm. */
export function LikesHead({ t, l, id, toast, confirm }) {
  const askOff = () => confirm({ title: T(t, "offTitle"), body: T(t, "offBody"), verb: T(t, "offYes"), onConfirm: () => disconnect(toast, t) });
  return html`<div class="flex items-center justify-between gap-3">
    <h2 id=${id} class="min-w-0 truncate font-mono text-[length:var(--ms-label)] uppercase tracking-wider text-base-content/70">${l.channel ? T(t, "ytAs", { name: l.channel }) : T(t, "likesTitle")}</h2>
    <details class="relative shrink-0">
      <summary class="btn btn-ghost gap-2 px-2 text-sm">${Icon("lucide:settings-2")} ${T(t, "ytOptions")}</summary>
      <button data-yt-off onClick=${(e) => { e.currentTarget.parentElement.open = false; askOff(); }}
        class="btn absolute z-10 right-0 whitespace-nowrap mt-1 sf-e3">${T(t, "ytOffBtn")}</button>
    </details>
  </div>`;
}

/**
 * One liked song: its cover, title, artist and length as one press target, then the app's own action buttons.
 * @param props `s` the song; `here` it is the app's current song; `busy` it is playing / being made (the cover dims
 *   under a live glyph); `label` the press target's accessible name; `onPick`; `attr` the press target's data
 *   attribute ({ "data-play": id } in muzak); children: the actions
 */
export function LikeRow({ s, here, busy, label, onPick, attr, children }) {
  return html`<div data-like=${s.id} class="mz-row flex items-center gap-1">
    <button ...${attr} aria-pressed=${here ? "true" : "false"} aria-label=${label} onClick=${onPick}
      class="flex-1 min-w-0 flex items-center gap-3 text-left px-1 py-1.5 min-h-0 rounded-[var(--ms-r-in)] ms-press">
      <span class="mz-cover sf-raised bg-base-200 flex items-center justify-center text-base-content/40">
        ${Icon(busy ? "lucide:audio-lines" : "lucide:music-2", "text-lg")}
        ${s.cover ? html`<img src=${s.cover} alt="" loading="lazy" class=${`absolute inset-0 w-full h-full object-cover ${busy ? "opacity-60" : ""}`} onError=${(e) => { e.target.remove(); }} />` : null}
      </span>
      <span class="min-w-0 flex-1 flex flex-col leading-tight gap-px">
        <span class=${`font-semibold text-sm truncate ${here ? "text-primary" : ""}`}>${s.title}</span>
        <span class="text-xs leading-tight text-base-content/70 truncate">${s.artist}</span>
        <span class="text-[11px] leading-none text-base-content/70 font-mono tabular-nums">${clock(s.dur)}</span>
      </span>
    </button>
    ${children}
  </div>`;
}
