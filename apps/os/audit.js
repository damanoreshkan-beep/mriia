import { html } from "htm/preact";
import { useState, useEffect } from "preact/hooks";
import { T } from "/_rt/i18n.js";
import { Panel } from "/_rt/ui.js";
import { shell } from "/_rt/shell.js";
import { Icon, Field } from "./ui.js";
import { Effect } from "/_rt/fx.js";
import { tried, call, probe, offered } from "./probe.js";
import { CONFIG } from "./config.js";

const PORT = CONFIG.bridgePort;

export function Audit({ t, toast }) {
  const [srv, setSrv] = useState(null);
  const [set, setSet] = useState(null);
  const [report, setReport] = useState(null);
  const [bright, setBright] = useState(50);
  const [vol, setVol] = useState(50);
  const [busy, setBusy] = useState(false);
  const [overlay, setOverlay] = useState(null);
  const [mesh, setMesh] = useState(null);
  const ready = shell.has("server.start") && shell.has("control.settings");
  const meshReady = shell.has("mesh.start") && shell.has("mesh.bridge");
  const live = !!srv?.running;
  const meshOn = !!(mesh?.running && mesh?.bridge);

  const refresh = async () => {
    await Effect.runPromise(Effect.all([
      probe("server.status", setSrv, () => setSrv(null)),
      offered("mesh.state", probe("mesh.state", (m) => {
        setMesh((was) => ({ ...was, ...m }));
        if (m.running && m.bridge && shell.has("mesh.bridge")) {
          shell.call("mesh.bridge", { on: true }).then((b) => setMesh((was) => ({ ...was, token: b.token })), () => {});
        }
      }, () => setMesh(null))),
      offered("control.settings", probe("control.settings", (s) => { setSet(s); setBright(s.brightness ?? 50); }, () => {})),
      offered("control.overlay", probe("control.overlay", (v) => setOverlay(v.granted), () => {})),
    ], { discard: true }));
  };
  useEffect(() => {
    refresh();
    const back = () => { if (!document.hidden) refresh(); };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);

  const start = async () => {
    if (busy) return;
    setBusy(true);
    await Effect.runPromise(call("server.start", { port: PORT, loopback: true, mcp: true }).pipe(
      Effect.andThen(call("bg.start", { title: T(t, "bridgeNote") })),
      Effect.andThen(tried(() => refresh())),
      Effect.andThen(probe("system.audit", setReport, () => {})),
      Effect.catch((e) => Effect.sync(() => toast?.(e?.code || String(e)))),
      Effect.ensuring(Effect.sync(() => setBusy(false))),
    ));
  };

  const stop = async () => {
    setBusy(true);
    try { await shell.call("server.stop", {}); await refresh(); } catch (e) { toast?.(e?.code || String(e)); } finally { setBusy(false); }
  };

  useEffect(() => {
    if (!meshOn || !shell.has("mesh.peers")) return;
    return shell.subscribe("mesh.peers", {}, (f) => setMesh((was) => ({ ...was, peers: f.peers, peerCount: f.peers.length })), () => {});
  }, [meshOn]);

  const meshStart = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await shell.call("mesh.start", {});
      const b = await shell.call("mesh.bridge", { on: true });
      const m = await shell.call("mesh.state", {});
      setMesh({ ...m, running: true, bridge: b.on, token: b.token });
      if (shell.has("bg.start")) await shell.call("bg.start", { title: T(t, "meshNote") });
    } catch (e) { toast?.(e?.code || String(e)); } finally { setBusy(false); }
  };

  const meshStop = async () => {
    setBusy(true);
    try { await shell.call("mesh.bridge", { on: false }); setMesh((was) => ({ ...was, bridge: false })); } catch (e) { toast?.(e?.code || String(e)); } finally { setBusy(false); }
  };

  const token = srv?.token || (meshOn ? mesh?.token : null);
  const copyToken = async () => {
    try { await shell.call("control.clip", { text: token }); toast?.(T(t, "bridgeCopied")); } catch (e) { toast?.(String(e?.code || e)); }
  };
  const askOverlay = async () => { try { await shell.call("control.overlay", { ask: true }); } catch (e) { toast?.(String(e?.code || e)); } };

  const setBrightness = async (v) => {
    setBright(v);
    try { await shell.call("control.brightness", { percent: v }); } catch (e) { toast?.(e?.code === "needsSettings" ? T(t, "bridgeGrant") : String(e?.code || e)); }
  };
  const setVolume = async (v) => { setVol(v); try { await shell.call("control.volume", { stream: "music", percent: v }); } catch (e) { toast?.(String(e?.code || e)); } };
  const torch = async (on) => { try { await shell.call("control.torch", { on }); } catch (e) { toast?.(String(e?.code || e)); } };

  return html`<div class="flex flex-col gap-[var(--ms-gap)] pt-1">
    <${Panel} title=${T(t, "bridgeTitle")}>
      <div data-audit class="flex flex-col">
        <${Field} label=${T(t, "bridgeState")} value=${live ? T(t, "bridgeOn") : T(t, "bridgeOff")} tone=${live ? "ok" : ""} />
        ${live ? html`<${Field} label=${T(t, "bridgeUrl")} value=${`127.0.0.1:${PORT}/mcp`} mono wrap />` : null}
        ${meshOn ? html`<${Field} label=${T(t, "meshState")} value=${T(t, "bridgeOn")} tone="ok" />
          <${Field} label=${T(t, "meshId")} value=${mesh.myPeerID || "—"} mono wrap />
          <${Field} label=${T(t, "meshNick")} value=${mesh.nick || "—"} />
          <${Field} label=${T(t, "meshPeers")} value=${String(mesh.peerCount ?? 0)} mono />` : null}
        ${token ? html`<${Field} label=${T(t, "bridgeToken")} value=${token} mono wrap />` : null}
        ${overlay === null ? null : html`<${Field} label=${T(t, "bridgeOverlay")} value=${T(t, overlay ? "bridgeOverlayOn" : "bridgeOverlayOff")} tone=${overlay ? "ok" : "warn"} />`}
        ${ready ? null : html`<${Field} label=${T(t, "bridgeState")} value=${T(t, "bridgeNeedsApp")} tone="warn" />`}
      </div>
      <button id="bridge-toggle" class=${`btn btn-sm rounded-full w-full gap-2 mt-3 ${live ? "" : "btn-primary"}`}
          disabled=${busy || !ready} onClick=${live ? stop : start}>
        ${Icon(live ? "lucide:plug-zap" : "lucide:plug")}<span>${T(t, live ? "bridgeStop" : "bridgeStart")}</span>
      </button>
      <button id="mesh-toggle" class=${`btn btn-sm rounded-full w-full gap-2 mt-2 ${meshOn ? "" : "btn-primary btn-outline"}`}
          disabled=${busy || !meshReady} onClick=${meshOn ? meshStop : meshStart}>
        ${Icon(meshOn ? "lucide:bluetooth-connected" : "lucide:bluetooth")}<span>${T(t, meshOn ? "meshStop" : "meshStart")}</span>
      </button>
      ${token ? html`<button id="bridge-copy" class="btn btn-sm rounded-full w-full gap-2 mt-2" onClick=${copyToken}>
        ${Icon("lucide:copy")}<span>${T(t, "bridgeCopy")}</span>
      </button>` : null}
      ${overlay === false ? html`<button id="bridge-overlay" class="btn btn-sm rounded-full w-full gap-2 mt-2" onClick=${askOverlay}>
        ${Icon("lucide:app-window")}<span>${T(t, "bridgeOverlayAsk")}</span>
      </button>` : null}
    <//>

    <${Panel} title=${T(t, "ctrlTitle")}>
      <label class="flex flex-col gap-1.5 py-2">
        <span class="text-xs uppercase tracking-wider text-muted">${T(t, "ctrlBrightness")} · ${bright}%</span>
        <input type="range" min="0" max="100" value=${bright} disabled=${!shell.has("control.brightness")}
          onChange=${(e) => setBrightness(Number(e.target.value))} class="range range-primary range-sm" />
      </label>
      <label class="flex flex-col gap-1.5 py-2">
        <span class="text-xs uppercase tracking-wider text-muted">${T(t, "ctrlVolume")} · ${vol}%</span>
        <input type="range" min="0" max="100" value=${vol} disabled=${!shell.has("control.volume")}
          onChange=${(e) => setVolume(Number(e.target.value))} class="range range-primary range-sm" />
      </label>
      <div class="flex gap-2 pt-1">
        <button class="btn btn-sm rounded-full flex-1 gap-2" disabled=${!shell.has("control.torch")} onClick=${() => torch(true)}>
          ${Icon("lucide:flashlight")}<span>${T(t, "ctrlTorchOn")}</span>
        </button>
        <button class="btn btn-sm rounded-full flex-1 gap-2" disabled=${!shell.has("control.torch")} onClick=${() => torch(false)}>
          ${Icon("lucide:flashlight-off")}<span>${T(t, "ctrlTorchOff")}</span>
        </button>
      </div>
    <//>

    <${Panel} title=${T(t, "auditTitle")}>
      <div class="flex flex-col">
        <${Field} label=${T(t, "auditAccess")} value=${report ? String(report.accessibility.length) : "—"} mono tone=${report?.accessibility.length ? "warn" : ""} />
        <${Field} label=${T(t, "auditAdmins")} value=${report ? String(report.admins.length) : "—"} mono tone=${report?.admins.length ? "warn" : ""} />
        <${Field} label=${T(t, "auditApps")} value=${report ? String(report.apps.length) : "—"} mono />
        <${Field} label=${T(t, "auditVpn")} value=${report ? T(t, report.vpn ? "auditVpnOn" : "auditVpnOff") : "—"} />
      </div>
    <//>
  </div>`;
}
