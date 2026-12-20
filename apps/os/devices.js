export const ROSTER = [
  { id: "m5",     kind: "mcu",   name: "M5 Stick",  short: "M5",     usb: [[0x1a86]], transport: "ble+serial" },
  { id: "hackrf", kind: "radio", name: "HackRF",    short: "HackRF", usb: [[0x1d50, 0x6089]], transport: "usb" },
  { id: "rtlsdr", kind: "radio", name: "RTL-SDR",   short: "RTL",    usb: [[0x0bda, 0x2838], [0x0bda, 0x2832]], transport: "usb" },
  { id: "ax56",   kind: "wifi",  name: "AX56",      short: "AX56",   usb: [[0x0b05, 0x1997, "wifi"], [0x0bda, 0x1a2b, "storage"]], transport: "usb/agent" },
  { id: "wisp",   kind: "ble",   name: "wisp BT",   short: "wisp",   usb: [[0x2550]], transport: "usb" },
];

export const STATE = { ABSENT: "absent", PRESENT: "present", CONNECTED: "connected", ACTIVE: "active", ERROR: "error" };

const vidOf = (u) => u?.vendorId ?? u?.vid;
const pidOf = (u) => u?.productId ?? u?.pid;

/** Which roster entry a USB device is, and in which mode: [entry, mode] or [null, null]. */
export function match(u) {
  for (const d of ROSTER) {
    for (const [vid, pid, mode] of d.usb) {
      if (vidOf(u) === vid && (pid === undefined || pidOf(u) === pid)) return [d, mode || "usb"];
    }
  }
  return [null, null];
}

/** Every attached USB device as a row: the roster entry it matches (or none), its mode, ids and the shell's name. */
export function identify(usb, open = new Set()) {
  return (usb || []).filter(Boolean).map((u) => {
    const [d, mode] = match(u);
    return { id: d?.id || `${vidOf(u)}:${pidOf(u)}`, known: d, mode, vid: vidOf(u), pid: pidOf(u), name: d?.name || u.name || "USB", open: !!d && open.has(d.id) };
  });
}

/**
 * Pure classifier: given a snapshot of what the shell reports, decide each device's state.
 * @param snap { present:boolean, usb:Array<{vid?:number,pid?:number}>|null, ble:{on?:boolean}|null, open?:Set<string> }
 * @returns Map<id, state>
 */
export function classify(snap) {
  const out = new Map();
  const bridge = !!(snap && snap.present);
  const open = (snap && snap.open) || new Set();
  const seen = new Set(identify(snap && snap.usb).filter((r) => r.known).map((r) => r.known.id));
  for (const d of ROSTER) {
    if (!bridge) { out.set(d.id, STATE.ABSENT); continue; }
    if (open.has(d.id)) { out.set(d.id, STATE.CONNECTED); continue; }
    out.set(d.id, seen.has(d.id) ? STATE.PRESENT : STATE.ABSENT);
  }
  return out;
}

export function demoStates() {
  return new Map([
    ["m5", STATE.CONNECTED],
    ["hackrf", STATE.PRESENT],
    ["rtlsdr", STATE.ABSENT],
    ["ax56", STATE.ABSENT],
    ["wisp", STATE.ERROR],
  ]);
}
