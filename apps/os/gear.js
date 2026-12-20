import { html } from "htm/preact";
import { useState, useEffect, useRef } from "preact/hooks";
import { T } from "/_rt/i18n.js";
import { Panel } from "/_rt/ui.js";
import { gate } from "/_rt/gate.js";
import { shell, ERR } from "/_rt/shell.js";
import { identify } from "./devices.js";
import { Icon, LABEL } from "./ui.js";

const KIND_ICON = { mcu: "lucide:cpu", radio: "lucide:radio-tower", wifi: "lucide:wifi", ble: "lucide:bluetooth" };

const GATE_USB = [
  { vid: 0x1a86, pid: 0x55d4, name: "USB Single Serial" },
  { vid: 0x0bda, pid: 0x1a2b, name: "DISK" },
  { vid: 0x2550, pid: 0x8761, name: "Bluetooth Radio" },
  { vid: 0x05e3, pid: 0x0764, name: "USB Storage" },
];

const hex = (n) => (n ?? 0).toString(16).padStart(4, "0");

/** The attached USB devices, what each one is, and the one action that moves it forward. */
export function Gear({ t, toast }) {
  const [usb, setUsb] = useState(() => (gate ? GATE_USB : null));
  const [open, setOpen] = useState(() => new Set());
  const [busy, setBusy] = useState(null);
  const [air, setAir] = useState(null);
  const [ch, setCh] = useState("6");
  const stopAir = useRef(null);
  const macs = useRef(new Set());

  useEffect(() => () => { try { stopAir.current?.(); } catch { } }, []);

  const listen = async (row) => {
    if (busy) return;
    setBusy(row.id);
    macs.current = new Set();
    setAir({ state: "attach", frames: 0, clients: 0 });
    try {
      await shell.call("usb.open", { vid: row.vid, pid: row.pid });
      const a = await shell.call("rf.attach", { channel: Number(ch) || 6 });
      setAir({ state: "on", ch: a.channel, frames: 0, clients: 0 });
      stopAir.current = shell.subscribe("rf.frames", {}, (f) => {
        if (f?.a2) macs.current.add(f.a2);
        setAir((s) => ({ ...s, frames: (s?.frames || 0) + 1, clients: macs.current.size }));
      }, (e) => setAir((s) => ({ ...s, state: "error", err: e?.detail || e?.code || ERR.failed })));
    } catch (e) {
      setAir({ state: "error", err: e?.detail || e?.code || ERR.failed });
    } finally {
      setBusy(null);
    }
  };

  const quiet = async () => {
    try { stopAir.current?.(); } catch { }
    stopAir.current = null;
    try { await shell.call("rf.detach", {}); } catch { }
    setAir(null);
  };

  const list = () => {
    if (gate || !shell.has("usb.list")) return;
    shell.call("usb.list", {}).then((v) => setUsb(v.devices || []), () => setUsb([]));
  };
  useEffect(list, []);

  const act = async (row) => {
    if (busy) return;
    setBusy(row.id);
    try {
      if (row.known?.id === "ax56" && row.mode === "storage") {
        await shell.call("usb.open", { vid: row.vid, pid: row.pid });
        await shell.call("usb.switch", {});
        toast?.(T(t, "gearSwitched"));
      } else {
        await shell.call("usb.open", { vid: row.vid, pid: row.pid });
        setOpen((s) => new Set([...s, row.known.id]));
      }
    } catch (e) {
      toast?.(e?.code || e?.detail || ERR.failed);
    } finally {
      setBusy(null);
      list();
    }
  };

  const why = shell.whyCapability("usb");
  const rows = identify(usb, open);
  const status = (r) => !r.known ? T(t, "gearOther")
    : r.open ? T(t, "gearOpen")
    : r.mode === "storage" ? T(t, "gearStorage")
    : r.mode === "wifi" ? T(t, "gearWifi")
    : T(t, "gearSeen");
  const action = (r) => !r.known || r.open ? null
    : r.known.id === "ax56" && r.mode === "storage" ? ["lucide:wifi", T(t, "gearToWifi")]
    : r.known.id === "ax56" && r.mode === "wifi" ? (air?.state === "on" ? ["lucide:square", T(t, "gearQuiet")] : ["lucide:radio", T(t, "gearListen")])
    : ["lucide:plug-zap", T(t, "gearConnect")];
  const run = (r) => r.known?.id === "ax56" && r.mode === "wifi" ? (air?.state === "on" ? quiet() : listen(r)) : act(r);
  const airLine = !air ? null
    : air.state === "attach" ? T(t, "gearAttaching")
    : air.state === "error" ? air.err
    : `${T(t, "gearFrames")} ${air.frames} · ${T(t, "gearClients")} ${air.clients} · ${T(t, "gearCh")} ${air.ch}`;

  return html`<div class="flex flex-col gap-[var(--ms-gap)] pt-1">
    <${Panel}>
      <div class="flex items-center gap-2 pb-1">
        ${Icon("lucide:usb", "text-base text-primary shrink-0")}
        <span class="font-semibold text-sm min-w-0 flex-1 truncate">${T(t, "gearTitle")}</span>
        <span data-gear-count class=${`${LABEL} text-muted tabular-nums shrink-0`}>${rows.length}</span>
      </div>
      ${why ? html`<div class="py-2 text-sm text-muted">${why === ERR.staleBridge ? T(t, "stStale") : T(t, "stNone")}</div>`
        : usb && !rows.length ? html`<div data-gear-empty class="py-2 text-sm text-muted">${T(t, "gearNone")}</div>` : null}
      ${rows.map((r) => {
        const a = action(r);
        return html`<div key=${r.id} data-gear=${r.known?.id || "other"} data-mode=${r.mode || ""}
            class="flex items-center gap-3 py-2 border-b border-base-content/10 last:border-0">
          ${Icon(KIND_ICON[r.known?.kind] || "lucide:hard-drive", `text-base shrink-0 ${r.open ? "text-success" : r.known ? "text-primary" : "text-muted"}`)}
          <div class="min-w-0 flex-1">
            <div class="text-sm truncate">${r.name}</div>
            <div class=${`${LABEL} text-muted truncate`}>${status(r)}</div>
            <div class=${`${LABEL} text-muted font-mono`}>${hex(r.vid)}:${hex(r.pid)}</div>
            ${r.known?.id === "ax56" && r.mode === "wifi" && airLine ? html`<div data-gear-air class=${`${LABEL} ${air.state === "error" ? "text-error" : "text-success"} break-words`}>${airLine}</div>` : null}
          </div>
          ${r.known?.id === "ax56" && r.mode === "wifi" && air?.state !== "on" ? html`<textarea rows="1" data-line inputmode="numeric" enterkeyhint="go" value=${ch}
              aria-label=${T(t, "gearCh")} disabled=${!!busy} onInput=${(e) => setCh(e.currentTarget.value.replace(/[^0-9]/g, ""))}
              class="textarea textarea-xs w-14 text-center rounded-2xl shrink-0 resize-none" />` : null}
          ${a ? html`<button class="btn btn-xs rounded-full btn-primary gap-1 shrink-0" disabled=${!!busy} data-gear-act=${r.known.id}
              onClick=${() => run(r)}>${Icon(a[0])}<span>${a[1]}</span></button>` : null}
        </div>`;
      })}
    <//>
  </div>`;
}
