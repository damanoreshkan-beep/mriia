import { html } from "htm/preact";
import { Overview } from "./overview.js";
import { pathOf, shapeOf } from "/_rt/shape.js";
import { useState, useEffect } from "preact/hooks";
import { useStore } from "@nanostores/preact";
import { T } from "/_rt/i18n.js";
import { Panel } from "/_rt/ui.js";
import { gate } from "/_rt/gate.js";
import { $displayMode, liteDisplay } from "/_rt/perf.js";
import { shell } from "/_rt/shell.js";
import { buildApk, apkFilename } from "/_rt/apk.js";
import { PERMISSIONS, GROUPS, permLabels, permState, permRequest, refreshHeld } from "/_rt/permissions.js";
import { DeviceConstellation } from "./hero.js";
import { ROSTER, STATE, classify as classifyDevices, demoStates } from "./devices.js";
import { Icon, LABEL, CAPTION, Field } from "./ui.js";
import { Console } from "./console.js";
import { Ports } from "./ports.js";
import { Gear } from "./gear.js";
import { Audit } from "./audit.js";
import { Scenes } from "./scenes.js";
import { band } from "./radar.js";
import { Effect } from "/_rt/fx.js";
import { CONFIG } from "./config.js";
import { tried, probe as probeOnce, offered } from "./probe.js";

const probe = (action, land, lost) => offered(action, probeOnce(action, land, lost));

const TILE_DOT = { granted: "bg-success", partial: "bg-warning", denied: "bg-error", needsApp: "bg-base-content/30", staleApp: "bg-warning", prompt: "", unsupported: "", unknown: "" };

function Petal({ id, icon, dim, dot }) {
  return html`<span class="relative grid place-items-center w-3/4 max-w-20 aspect-square">
    <svg aria-hidden="true" viewBox="0 0 1 1" class="absolute inset-0 w-full h-full text-primary">
      <path d=${pathOf(shapeOf(id))} fill="currentColor" fill-opacity=".08" stroke="currentColor" stroke-opacity=".5" stroke-width=".014" />
    </svg>
    ${Icon(icon, dim ? "text-2xl text-muted" : "text-2xl text-base-content")}
    ${dot ? html`<span class=${`absolute top-0 right-0 size-2.5 rounded-full ring-2 ring-base-100 ${dot}`} aria-hidden="true"></span>` : null}
  </span>`;
}

function Launcher({ S, loc, t, toast }) {
  const L = permLabels(loc);
  const [states, setStates] = useState({});
  const keys = Object.keys(PERMISSIONS);

  const refresh = async () => {
    setStates(await Effect.runPromise(tried(() => refreshHeld()).pipe(
      Effect.andThen(Effect.reduce(keys, () => ({}), (out, k) => tried(() => permState(k)).pipe(Effect.map((p) => ({ ...out, [k]: p.state }))))),
    )));
  };
  useEffect(() => { refresh(); }, []);

  const tap = async (k) => {
    const st = states[k];
    if (k === "files") {
      if (!shell.hasCapability("files")) { toast?.(st === "staleApp" ? L.staleAppHint : L.needsAppHint); return; }
      S.tab.set("files");
      return;
    }
    if (PERMISSIONS[k]?.capability && shell.present) { await permRequest(k); await refresh(); return; }
    if (st === "granted") { toast?.(L.revokeHint); return; }
    if (st === "needsApp") { toast?.(L.needsAppHint); return; }
    if (st === "staleApp") { toast?.(L.staleAppHint); return; }
    if (st === "denied") {
      if (shell.has("system.settings")) { await shell.call("system.settings", { page: "app" }); return; }
      toast?.(L.deniedHint);
      return;
    }
    await permRequest(k);
    await refresh();
  };

  const ordered = GROUPS.flatMap((g) => keys.filter((k) => PERMISSIONS[k].group === g));

  return html`<${Panel} title=${L.title}>
    <div data-launcher class="ms-comb pt-2"><div class="ms-comb-cells">
      <a data-store href="../store/" class="flex flex-col items-center gap-1.5 min-w-0">
        <${Petal} id="os:store" icon="lucide:layout-grid" />
        <span class=${`${CAPTION} text-base-content/80`}>${T(t, "storeTile")}</span>
      </a>
      ${ordered.map((k) => {
        const st = states[k] || "unknown";
        const dim = st === "needsApp" || st === "unsupported";
        return html`<button key=${k} data-perm=${k} data-state=${st} onClick=${() => tap(k)}
            class="flex flex-col items-center gap-1.5 min-w-0 transition-opacity"
            aria-label=${`${L[k]} — ${L[st] || st}`}>
          <${Petal} id=${k} icon=${PERMISSIONS[k].icon} dim=${dim} dot=${TILE_DOT[st]} />
          <span class=${`${CAPTION} ${dim ? "text-muted" : "text-base-content/80"}`}>${L[k]}</span>
        </button>`;
      })}
    </div></div>
  <//>`;
}

function Perms({ S, t, toast }) {
  const loc = useStore(S.locale);
  return html`<div class="flex flex-col gap-[var(--ms-gap)] pt-1"><${Launcher} S=${S} loc=${loc} t=${t} toast=${toast} /></div>`;
}

function Station({ t, toast }) {
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);

  const read = async () => { try { setSt(await shell.call("server.status", {})); } catch { setSt(null); } };
  useEffect(() => { read(); }, []);

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    const page = () => `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">`
      + `<title>${T(t, "title")}</title><body style="font:16px system-ui;padding:2rem"><h1>${T(t, "title")}</h1>`;
    const serve = tried(() => shell.call("server.start", { port: CONFIG.stationPort })).pipe(
      Effect.andThen(tried(() => shell.call("server.put", { path: "/", contentType: "text/html; charset=utf-8", base64: btoa(unescape(encodeURIComponent(page()))) }))),
    );
    await Effect.runPromise((st?.running ? tried(() => shell.call("server.stop", {})) : serve).pipe(
      Effect.andThen(tried(() => read())),
      Effect.catch((e) => Effect.sync(() => toast?.(e?.code || String(e)))),
      Effect.ensuring(Effect.sync(() => setBusy(false))),
    ));
  };

  const on = !!st?.running;
  return html`<div class="flex flex-col gap-[var(--ms-gap)] pt-1">
    <${Panel}>
      <div data-station class="flex flex-col">
        <${Field} label=${T(t, "srvState")} value=${on ? T(t, "srvOn") : T(t, "srvOff")} tone=${on ? "ok" : ""} />
        ${on ? html`<${Field} label=${T(t, "srvUrl")} value=${st.url || "—"} mono wrap />` : null}
        <!-- One number per label. "3 · 1" was requests and resources under a heading that named only the
             first — the same defect twice on two screens, and moving it here did not fix it. -->
        ${on ? html`<${Field} label=${T(t, "srvServed")} value=${String(st.hits ?? 0)} mono />` : null}
        ${on ? html`<${Field} label=${T(t, "srvRoutes")} value=${String(st.routes ?? 0)} mono />` : null}
      </div>
      <button id="srv-toggle" data-on=${on} class=${`btn btn-sm rounded-full w-full gap-2 mt-3 ${on ? "" : "btn-primary"}`}
          disabled=${busy || !shell.has("server.start")} onClick=${toggle}>
        <!-- Power, not play: a station is switched on, and a play/square pair would claim this is a media
             transport — which is exactly what preflight reads it as, and it is right to. -->
        ${Icon(on ? "lucide:power-off" : "lucide:power")}<span>${T(t, on ? "srvStop" : "srvStart")}</span>
      </button>
    <//>
  </div>`;
}

const HOME_MS = 30_000;

export function home({ S, t, toast }) {
  const loc = useStore(S.locale);
  const screen = useStore(S.stack).at(-1);
  const [info, setInfo] = useState(null);
  const [batt, setBatt] = useState(null);
  const [net, setNet] = useState(null);
  const [roots, setRoots] = useState(null);
  const [ble, setBle] = useState(null);
  const [usb, setUsb] = useState(null);
  const [alarms, setAlarms] = useState(null);
  const [srv, setSrv] = useState(null);
  const previousLite = useStore(S.toggles).osLite;
  const display = useStore($displayMode);
  const legacy = typeof previousLite === "boolean" ? (previousLite ? "lite" : "full") : "";
  useEffect(() => {
    if (legacy && !$displayMode.get()) $displayMode.set(legacy);
  }, [legacy]);
  const [compact, setCompact] = useState(() => (globalThis.innerHeight || 832) < 500);
  useEffect(() => {
    const media = globalThis.matchMedia?.("(max-height: 499px)");
    if (!media?.addEventListener) return;
    const resize = () => setCompact(media.matches);
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);
  const lite = liteDisplay(display || legacy, compact || (!gate && globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true));
  const [selected, setSelected] = useState("scenes");
  const [expanded, setExpanded] = useState(false);
  const [upd, setUpd] = useState(false);

  const read = async () => {
    await Effect.runPromise(Effect.all([
      probe("system.info", setInfo, () => {}),
      probe("system.battery", setBatt, () => setBatt(null)),
      probe("wifi.info", setNet, () => setNet(null)),
      probe("files.roots", (v) => setRoots(v.roots || []), () => setRoots(null)),
      probe("ble.state", setBle, () => setBle(null)),
      probe("usb.list", (v) => setUsb(v.devices || []), () => setUsb(null)),
      probe("alarm.list", (v) => setAlarms(v.alarms || []), () => setAlarms(null)),
      probe("server.status", setSrv, () => setSrv(null)),
    ], { discard: true }));
  };
  useEffect(() => {
    read();
    if (gate) {
      const want = new URLSearchParams(location.search).get("home");
      if (want && ["perms", "console", "station", "ports", "audit", "gear", "scenes"].includes(want)) S.stack.set([want]);
    }
    const refresh = () => { if (!document.hidden && !S.stack.get().length) read(); };
    const id = setInterval(refresh, HOME_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", refresh); if (S.stack.get().length) S.stack.set([]); };
  }, []);

  const open = (id) => S.stack.set(screen === "sections" ? ["sections", id] : [id]);

  const update = async () => {
    if (upd) return;
    setUpd(true);
    const build = tried(() => buildApk({ url: location.href.split("#")[0].split("?")[0], name: T(t, "title"), power: "os" }));
    const encode = (blob) => Effect.callback((resume) => {
      const f = new FileReader();
      f.onload = () => resume(Effect.succeed(String(f.result).split(",")[1]));
      f.onerror = (ev) => resume(Effect.fail(ev));
      f.readAsDataURL(blob);
    });
    const install = (base64) => tried(() => shell.call("system.update", { name: apkFilename(T(t, "title")), base64 }));
    await Effect.runPromise(build.pipe(
      Effect.flatMap(encode),
      Effect.flatMap(install),
      Effect.flatMap(() => Effect.try({ try: () => toast?.(T(t, "updStarted")), catch: (e) => e })),
      Effect.catch((e) => Effect.sync(() => toast?.(e?.code || T(t, "updFailed")))),
      Effect.ensuring(Effect.sync(() => setUpd(false))),
    ));
  };

  const sub = (body) => html`<div data-home data-screen=${screen}>${body}</div>`;
  if (screen === "perms") return sub(html`<${Perms} S=${S} t=${t} toast=${toast} />`);
  if (screen === "console") return sub(html`<${Console} S=${S} t=${t} toast=${toast} />`);
  if (screen === "station") return sub(html`<${Station} t=${t} toast=${toast} />`);
  if (screen === "ports") return sub(html`<${Ports} S=${S} t=${t} toast=${toast} />`);
  if (screen === "gear") return sub(html`<${Gear} t=${t} toast=${toast} />`);
  if (screen === "scenes") return sub(html`<${Scenes} t=${t} toast=${toast} />`);
  if (screen === "audit") return sub(html`<${Audit} t=${t} toast=${toast} />`);

  const battLine = !batt ? "—"
    : [`${batt.level}%`, T(t, batt.charging ? "battCharging" : "battIdle"),
       batt.saver ? T(t, "battSaver") : "", batt.unrestricted === false ? T(t, "battRestricted") : ""]
      .filter(Boolean).join(" · ");
  const netLine = !net ? "—" : net.connected ? `${net.ssid || "?"}` : T(t, "netOff");
  const radioLine = [
    ble ? `BT ${T(t, ble.supported ? (ble.on ? "radioOn" : "radioOff") : "radioNone")}` : "",
    usb == null ? "" : `USB ${usb.length}`,
  ].filter(Boolean).join("  ·  ") || "—";
  const netSub = net?.connected ? [`${net.rssi} dBm`, band(net.freq), net.ip].filter(Boolean).join(" · ") : "";

  const dvMap = gate ? demoStates() : classifyDevices({ present: shell.present, usb: usb || [], ble });
  const dv = ROSTER.map((d) => ({ ...d, state: dvMap.get(d.id) || STATE.ABSENT }));

  const closeAll = () => S.stack.set([]);

  return html`<div data-home data-screen=${screen || "home"} data-bridge-on=${shell.present ? "1" : "0"}>
    <${Overview} t=${t} open=${open} lite=${lite} expanded=${expanded} selected=${selected} select=${setSelected}
      all=${screen === "sections"} closeAll=${closeAll}>
      <div class="@container relative">
        <details onToggle=${(e) => setExpanded(e.currentTarget.open)}>
          <summary class="cursor-pointer flex items-center justify-between min-h-[var(--ms-ctl)] gap-2 list-none">
            <h2 class="text-lg @min-[20rem]:text-2xl font-semibold tracking-tight truncate">${info?.model || T(t, "myDevice")}</h2>
            <span class="flex items-center gap-1 text-sm font-medium shrink-0">${Icon("lucide:info", "text-base")}<span class="@max-[20rem]:sr-only">${T(t, "deviceDetails")}</span></span>
          </summary>
          ${expanded ? html`<${DeviceConstellation} devices=${dv} t=${t} lite=${lite} />` : null}
          <${Panel}>
            <div data-state class="flex flex-col">
              <${Field} label=${T(t, "secDevice")} value=${info?.model || "—"}
                sub=${info ? `Android ${info.release || "?"} · SDK ${info.sdk ?? "?"}` : ""} />
              <${Field} label=${T(t, "secBattery")} value=${battLine} mono
                tone=${batt && batt.level <= 15 && !batt.charging ? "bad" : batt?.charging ? "ok" : ""} />
              <${Field} label=${T(t, "secNetwork")} value=${netLine} sub=${netSub} />
              <${Field} label=${T(t, "secRadio")} value=${radioLine} mono />
              <${Field} label=${T(t, "secStorage")} value=${roots == null ? "—" : roots.length ? roots.map((r) => r.name).join(" · ") : T(t, "secNoFolder")} />
              <${Field} label=${T(t, "secStation")} value=${srv?.running ? (srv.url || T(t, "srvOn")) : T(t, "srvOff")} mono
                tone=${srv?.running ? "ok" : ""} />
              <${Field} label=${T(t, "secAlarms")} value=${alarms == null ? "—" : String(alarms.length)} mono
                sub=${alarms?.length ? new Date(Math.min(...alarms.map((a) => a.at))).toLocaleString(loc, { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : ""} />
              <${Field} label=${T(t, "secBridge")} value=${shell.present ? `bridge ${shell.version}` : T(t, "bridgeOff")} mono
                tone=${shell.present ? "ok" : "bad"}
                sub=${info?.missing?.length ? `missing ${info.missing.join(" ")}` : ""} />
            </div>
          <//>
        </details>
        ${!expanded && net ? html`<div class=${`${CAPTION} text-muted flex items-center justify-center gap-1`}>
          ${Icon("lucide:wifi", "text-base shrink-0")}<span class="truncate">${net.connected && !net.ssid ? "Wi-Fi" : netLine}</span>
        </div>` : null}
        ${!shell.present ? html`<div class=${`${CAPTION} text-muted`}>${T(t, "devNeedApp")}</div>` : null}
      </div>
      ${shell.updateAvailable ? html`<${Panel} data-update>
        <div class="flex items-center gap-3">
          ${Icon("lucide:download", "text-xl text-warning shrink-0")}
          <div class="min-w-0 flex-1">
            <div class="font-medium truncate">${T(t, "updTitle")}</div>
            <div class=${`${LABEL} text-muted truncate`}>bridge ${shell.version} → ${shell.catalogueVersion}</div>
          </div>
          <button id="do-update" class="btn btn-sm btn-warning rounded-full shrink-0" disabled=${upd} onClick=${update}>${T(t, "updBtn")}</button>
        </div>
      <//>` : null}
    <//>
  </div>`;
}
