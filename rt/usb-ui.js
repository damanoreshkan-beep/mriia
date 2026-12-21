import { useState, useEffect } from "preact/hooks";
import { useStore } from "@nanostores/preact";
import { T } from "@microspec/core/runtime/i18n.js";
import { gate } from "@microspec/core/runtime/gate.js";
import { shell } from "@microspec/core/runtime/shell.js";
import { usbPort } from "./usb-port.js";

export function receiverPort(filters) {
  return usbPort(gate ? null : shell, filters);
}

const labels = {
  checking: "usbChecking", ready: "usbReady", opening: "usbOpening", missing: "usbMissing",
  update: "usbUpdate", denied: "usbDenied", failed: "usbFailed", unsupported: "noUsb",
};

export function useReceiver(transport, session, t) {
  const phase = useStore(session.$status);
  const connected = useStore(session.$connected);
  const [inventory, setInventory] = useState(transport.native ? "checking" : transport.supported() ? "browser" : "unsupported");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!transport.native || connected || phase === "opening") return;
    let active = true;
    const inspect = async () => {
      if (document.hidden) return;
      const next = await transport.inspect();
      if (active) setInventory(next);
    };
    inspect();
    document.addEventListener("visibilitychange", inspect);
    return () => { active = false; document.removeEventListener("visibilitychange", inspect); };
  }, [transport, connected, phase, refresh]);
  const state = connected ? "connected" : phase === "opening" ? phase
    : inventory === "missing" || inventory === "update" ? inventory
    : phase === "denied" || phase === "failed" ? phase : inventory;
  const check = () => { setInventory("checking"); setRefresh((n) => n + 1); };
  return {
    state, status: T(t, labels[state] || "connectTitle"),
    busy: state === "checking" || state === "opening",
    available: state !== "unsupported" && state !== "update",
    button: T(t, state === "missing" ? "usbCheck" : state === "failed" || state === "denied" ? "usbRetry" : "connectBtn"),
    action: (connect) => state === "missing" ? check : connect,
  };
}
