import { html } from "htm/preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { useStore } from "@nanostores/preact";
import { atom } from "nanostores";
import { T } from "/_rt/i18n.js";
import { Sheet, Island } from "/_rt/ui.js";
import { shell, ERR } from "/_rt/shell.js";
import { gate } from "/_rt/gate.js";
import { qrDataUri } from "/_rt/qrcode.js";
import { fitText, fitTextSource, FIT_CSS } from "/_rt/fittext.js";
import { makeAudience } from "/_rt/audience.js";
import { wakeLock } from "/_rt/sensors.js";
import { Effect, Schedule } from "/_rt/fx.js";
import { CONFIG } from "./config.js";

const Icon = (icon, cls) => html`<iconify-icon icon=${icon} class=${cls || ""}></iconify-icon>`;
const tried = (fx) => Effect.tryPromise({ try: async () => fx(), catch: (e) => e });
const attempt = (fx) => Effect.try({ try: fx, catch: (e) => e });
const call = (action, args) => tried(() => shell.call(action, args));

const PORT = CONFIG.port;
const FEED = CONFIG.feed;
const POLL_MS = CONFIG.pollMs;
const STATUS_MS = CONFIG.statusMs;
const PUBLISH_MS = CONFIG.publishMs;

const VIEWER_PAGE = (title) => `<!doctype html><html><head><meta charset="utf-8">`
  + `<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">`
  + `<title>${title}</title><style>`
  + `html,body{margin:0;height:100%;background:#000;color:#fff;overflow:hidden;-webkit-text-size-adjust:none}`
  + `#s{position:fixed;inset:4vmin;display:flex;align-items:center;justify-content:center}`
  + `#t{width:100%;text-align:center;font-family:system-ui,-apple-system,sans-serif;font-weight:700;`
  + `letter-spacing:-0.02em;${FIT_CSS}}</style></head>`
  + `<body><div id="s"><div id="t"></div></div><script>${fitTextSource()}`
  + `var s=document.getElementById("s"),t=document.getElementById("t"),last=null,q=0;`
  + `function fit(){if(q)return;q=1;requestAnimationFrame(function(){q=0;fitText(t,s)})}`
  + `function paint(v){if(v===last)return;last=v;t.textContent=v;fit()}`
  + `function tick(){fetch(${JSON.stringify(FEED)},{cache:"no-store"})`
  + `.then(function(r){return r.text()}).then(paint).catch(function(){})}`
  + `setInterval(tick,${POLL_MS});tick();addEventListener("resize",fit);`
  + `addEventListener("click",function(){var e=document.documentElement;`
  + `if(!document.fullscreenElement&&e.requestFullscreen)e.requestFullscreen().catch(function(){})});`
  + `</script></body></html>`;

const b64 = (s) => {
  const bytes = new TextEncoder().encode(s);
  if (typeof bytes.toBase64 === "function") return bytes.toBase64();
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};

const $on = atom(false);
const $url = atom("");
const $text = atom("");
const $viewers = atom(null);
const $busy = atom(false);
const $err = atom(null);

const audience = makeAudience(POLL_MS);

function noteError(e) {
  $err.set(e?.code === ERR.unavailable ? "noWifi" : "failed");
}

async function publishNow() {
  if (gate || !$on.get()) return;
  await shell.call("server.put", {
    path: FEED, contentType: "text/plain; charset=utf-8", base64: b64($text.get()),
  }).catch(noteError);
}

let pubTimer = null;
function publish() {
  clearTimeout(pubTimer);
  pubTimer = setTimeout(publishNow, PUBLISH_MS);
}

async function start(t) {
  if ($busy.get()) return;
  $busy.set(true); $err.set(null);
  if (gate) { $on.set(true); $url.set("http://192.168.1.42:8080/"); $viewers.set(3); $busy.set(false); return; }
  const serve = call("server.start", { port: PORT }).pipe(Effect.catch(() => call("server.start", { port: CONFIG.anyPort })));
  const page = attempt(() => b64(VIEWER_PAGE(T(t, "title")))).pipe(
    Effect.flatMap((base64) => call("server.put", { path: "/", contentType: "text/html; charset=utf-8", base64 })),
  );
  const live = (st) => attempt(() => {
    $on.set(!!st.running);
    $url.set(st.url || "");
    audience.reset();
    $viewers.set(null);
  }).pipe(
    Effect.andThen(tried(() => publishNow())),
    Effect.andThen(attempt(() => { if (!st.url) $err.set("noWifi"); wakeLock.acquire?.(); })),
  );
  await Effect.runPromise(serve.pipe(
    Effect.tap(() => page),
    Effect.flatMap(live),
    Effect.catch((e) => Effect.sync(() => noteError(e))),
  ));
  $busy.set(false);
}

async function stop() {
  if ($busy.get()) return;
  $busy.set(true);
  if (!gate) { try { await shell.call("server.stop", {}); } catch (e) { noteError(e); } }
  $on.set(false); $viewers.set(null); audience.reset();
  wakeLock.release?.();
  $busy.set(false);
}

export function wallView({ t, S, openScreen, closeScreen }) {
  const on = useStore($on);
  const url = useStore($url);
  const text = useStore($text);
  const viewers = useStore($viewers);
  const busy = useStore($busy);
  const err = useStore($err);
  const screen = useStore(S.screen);
  const boxRef = useRef(null);
  const textRef = useRef(null);

  useEffect(() => {
    if (gate && !$on.get()) {
      $on.set(true); $url.set("http://192.168.1.42:8080/"); $viewers.set(3);
      $text.set("Починаємо за 5 хвилин");
    }
    const status = Effect.suspend(() => !$on.get() ? Effect.void : call("server.status", {}).pipe(
      Effect.flatMap((st) => attempt(() => {
        $on.set(!!st.running);
        if (st.url) $url.set(st.url);
        $viewers.set(audience.push(st.hits ?? 0, Date.now()));
      })),
      Effect.catch(() => Effect.void),
    ));
    const poller = gate ? null : Effect.runFork(Effect.sleep(STATUS_MS).pipe(Effect.andThen(status.pipe(Effect.repeat(Schedule.fixed(STATUS_MS))))));
    return () => { poller?.interruptUnsafe(); clearTimeout(pubTimer); };
  }, []);

  useLayoutEffect(() => {
    const el = textRef.current, box = boxRef.current;
    if (!el || !box) return;
    fitText(el, box);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => fitText(el, box));
    ro.observe(box);
    return () => ro.disconnect();
  }, [text]);

  const missing = !gate && !shell.has("server.start");
  const why = missing ? (shell.why("server.start") === ERR.staleBridge ? "needsUpdate" : "needsApp") : null;

  const osd = "font-mono text-[length:var(--ms-label)] uppercase tracking-wider text-white/70";
  const key = "btn btn-ghost btn-sm btn-circle text-white hover:bg-white/10";
  return html`<div class="wall-work h-full min-h-0 min-w-0 px-[var(--ms-pad)] pb-[var(--ms-pad)]">
    <div data-stage data-on=${on ? "yes" : "no"} data-busy=${busy ? "yes" : "no"} data-err=${err || null} class="h-full min-h-0 rounded-[var(--ms-r)] bg-black overflow-hidden
                grid grid-rows-[auto_minmax(0,1fr)_auto]">
    <div class="wall-bar flex items-center gap-2 px-[var(--ms-pad)] pt-2 min-h-[var(--ms-ctl)]">
      ${on
        ? html`<span class="w-2 h-2 rounded-full shrink-0 bg-[var(--app-accent)] animate-pulse" title=${T(t, "live")}></span>
            ${viewers != null
              ? html`<span data-viewers title=${T(t, "viewers")} class=${`${osd} flex items-center gap-1`}>
                  ${Icon("lucide:eye", "text-[1em]")}${viewers}
                </span>`
              : html`<span class=${osd}>${T(t, "live")}</span>`}
            <span class="flex-1"></span>
            <button data-qr class=${key} aria-label=${T(t, "showQr")} onClick=${() => openScreen("qr")}>
              ${Icon("lucide:qr-code", "text-[1.15em]")}
            </button>
            <button data-stop class=${key} aria-label=${T(t, "stop")} onClick=${stop} disabled=${busy}>
              ${Icon("lucide:square", "text-[1.05em]")}
            </button>`
        : html`<div class="wall-state" role="status">
              <strong>${T(t, "posterTitle")}</strong><span>${T(t, "localDraft")}</span>
            </div>
            <button data-start class="btn btn-primary shrink-0 rounded-full gap-1.5"
              onClick=${() => start(t)} disabled=${busy || missing}>
              ${Icon("lucide:megaphone", "text-[1.1em]")}<span>${T(t, "start")}</span>
            </button>`}
    </div>

    <div class="min-h-0 min-w-0 px-[var(--ms-pad)] py-2">
      <div data-fitbox ref=${boxRef} class="w-full h-full flex items-center justify-center">
        <span data-poster ref=${textRef} role="group" aria-label=${T(t, on ? "posterLabel" : "localDraft")}
          class=${`w-full text-center font-bold ${on ? "text-white" : "text-white/60"}`} style=${FIT_CSS}>${text}</span>
      </div>
    </div>

    <div class="wall-compose p-[var(--ms-pad)] pt-2">
      <label for="wall-phrase">${T(t, "phraseLabel")}</label>
      <${Island} tone=${on ? "dark" : "glass"} className="py-2">
        <textarea id="wall-phrase" data-phrase rows="2" value=${text} spellcheck="false"
          aria-label=${T(t, "phraseLabel")} placeholder=${T(t, "phrasePlaceholder")}
          onInput=${(e) => { $text.set(e.currentTarget.value); publish(); }}
          class="block w-full resize-none bg-transparent text-white text-[0.95rem] leading-snug
                 focus:outline-none placeholder:text-white/50"></textarea>
      <//>
      ${!on && (missing || err) ? html`<p role="status">${T(t, missing ? why : err)}</p>` : null}
    </div>
    </div>

    <${Sheet} id="wall-qr" open=${screen === "qr"} onClose=${closeScreen}
      title=${T(t, "joinTitle")} icon="lucide:qr-code">
      ${screen === "qr"
        ? html`<div class="flex flex-col items-center gap-[var(--ms-gap)] pb-2">
            ${url
              ? html`<img data-qrimg src=${qrDataUri(url, { margin: 3 })} alt=${T(t, "joinTitle")}
                    class="w-56 h-56 max-w-full rounded-[var(--ms-r-in)] bg-white p-3" />
                  <code class="block w-full text-center break-all font-mono text-[length:var(--ms-label)]
                    text-base-content/80 sf-inset rounded-[var(--ms-r-in)] p-2">${url}</code>`
              : html`<span class="text-base-content/70">${T(t, "noWifi")}</span>`}
          </div>`
        : null}
    <//>
  </div>`;
}
