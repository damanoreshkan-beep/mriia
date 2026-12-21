const actions = ["system.info", "usb.list", "usb.open", "usb.close", "usb.control", "usb.bulk"];
const MAX_PENDING = 8, MAX_CONTROL = 64, MAX_READ = 262144;
const failure = (code = "failed") => Object.assign(new Error(code), { code });
const uint = (value, max) => Number.isInteger(value) && value >= 0 && value <= max;
const handle = (n) => Number.isSafeInteger(n) && n > 0;
const noop = () => {};

function reason(error) {
  switch (error?.code) {
    case "unsupported": case "staleBridge": case "update": return "update";
    case "denied": case "needsSettings": return "denied";
    case "unavailable": case "missing": return "missing";
    default: return "failed";
  }
}

function control(setup) {
  const { requestType, recipient, request, value, index } = setup || {};
  if (requestType !== "vendor" || recipient !== "device" || !uint(request, 255) ||
    !uint(value, 65535) || !uint(index, 65535)) throw failure();
  return { request, value, index };
}

function hex(data) {
  if (data === undefined) return "";
  const view = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    : data instanceof ArrayBuffer ? new Uint8Array(data) : null;
  if (!view || view.length > MAX_CONTROL) throw failure();
  return Array.from(view, (v) => v.toString(16).padStart(2, "0")).join("");
}

function operation(message) {
  const { op, endpoint, setup, length, data } = message;
  if (op === "read" && endpoint === 1 && uint(length, MAX_READ) && length > 0) {
    return ["usb.bulk", { ep: 129, length, timeout: 1000 }];
  }
  if (op === "in" && uint(length, MAX_CONTROL)) {
    return ["usb.control", { reqType: 192, ...control(setup), length }];
  }
  if (op === "out" && typeof data === "string" && data.length <= MAX_CONTROL * 2 && /^(?:[\da-f]{2})*$/i.test(data)) {
    return ["usb.control", { reqType: 64, ...control(setup), data }];
  }
  throw failure();
}

function response({ len, data = "" }, { op, length, data: sent }) {
  if (!uint(len, op === "out" ? sent.length / 2 : length)) throw failure();
  if (op === "out") return { len };
  if (typeof data !== "string" || data.length > (op === "in" ? len * 2 : Math.ceil(len / 3) * 4)) throw failure();
  return { len, data };
}

function serve(worker, shell, session) {
  const { port1: port, port2: peer } = new MessageChannel();
  const draining = session.transfers.size ? Promise.allSettled(session.transfers) : null;
  let live = true, pending = 0;
  const detach = () => {
    if (!live) return;
    live = false;
    worker.removeEventListener?.("error", detach);
    port.postMessage({ closed: true });
    port.close();
  };
  port.onmessageerror = detach;
  port.onmessage = async ({ data: message }) => {
    if (!live) return;
    if (message?.closed) return detach();
    const id = message?.id;
    if (!handle(id)) return;
    if (pending >= MAX_PENDING) return port.postMessage({ id, error: "failed" });
    pending++;
    let task;
    try {
      const [action, args] = operation(message);
      if (draining) await draining;
      if (!live) return;
      task = shell.call(action, { ...args, session: session.id });
      session.transfers.add(task);
      const reply = await task;
      if (live) port.postMessage({ id, ...response(reply, message) });
    } catch (e) {
      if (live) port.postMessage({ id, error: reason(e) });
    } finally {
      session.transfers.delete(task);
      pending--;
    }
  };
  try {
    worker.addEventListener?.("error", detach);
    worker.postMessage({ type: "usb-port", port: peer }, [peer]);
    return detach;
  } catch {
    detach();
    peer.close();
    throw failure();
  }
}

export function usbPort(shell, filters, web) {
  const native = !!shell?.present;
  const browser = () => web === undefined ? globalThis.navigator?.usb : web;
  const supported = () => native ? actions.every((name) => shell.has(name)) : typeof browser()?.requestDevice === "function";
  let generation = 0, session = null, opening = null, detach = noop;

  async function find() {
    if (!shell.has("system.info") || !shell.has("usb.list")) throw failure("update");
    const info = await shell.call("system.info", {});
    if (typeof info?.caps !== "string" || !info.caps.split(",").some((cap) => cap.trim() === "usb")) throw failure("update");
    const list = await shell.call("usb.list", {});
    if (!Array.isArray(list?.devices)) throw failure();
    const device = list.devices.find((d) => uint(d?.vid, 65535) && uint(d?.pid, 65535) &&
      filters.some((f) => f.vendorId === d.vid && f.productId === d.pid));
    if (!device) throw failure("missing");
    if (!supported()) throw failure("update");
    return device;
  }

  async function inspect() {
    if (!native) return supported() ? "browser" : "unsupported";
    try {
      await find();
      return "ready";
    } catch (error) {
      const code = reason(error);
      return code === "denied" ? "failed" : code;
    }
  }

  async function release(id) {
    try { await shell.call("usb.close", { session: id }); } catch { return; }
  }

  async function connect(token) {
    if (!native) {
      try { return !!(await browser()?.requestDevice({ filters })) && generation === token; } catch { return false; }
    }
    try {
      const { vid, pid } = await find();
      if (generation !== token) return false;
      const result = await shell.call("usb.open", { vid, pid, session: true });
      const id = result?.session;
      if (generation !== token || result?.opened !== true || result.vid !== vid || result.pid !== pid || !handle(id)) {
        if (handle(id)) await release(id);
        if (generation !== token) return false;
        if (result?.opened === false) throw failure("denied");
        throw failure(result?.opened && id == null ? "update" : "failed");
      }
      session = { id, transfers: new Set() };
      return true;
    } catch (error) {
      if (generation !== token) return false;
      throw failure(reason(error));
    }
  }

  function request() {
    if (session) return Promise.resolve(true);
    if (opening) return opening;
    const token = generation;
    opening = connect(token).finally(() => { if (generation === token) opening = null; });
    return opening;
  }

  function attach(worker) {
    if (!session) return noop;
    detach();
    detach = serve(worker, shell, session);
    return detach;
  }

  async function close() {
    generation++;
    opening = null;
    detach();
    detach = noop;
    const previous = session;
    session = null;
    if (previous) await release(previous.id);
  }

  return { native, supported, inspect, request, attach, close };
}

function decode({ len, data }, read) {
  let bytes;
  if (read) {
    if (Uint8Array.fromBase64) bytes = Uint8Array.fromBase64(data);
    else {
      const raw = atob(data);
      bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    }
  } else {
    if (data.length !== len * 2 || !/^[\da-f]*$/i.test(data)) throw failure();
    bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = parseInt(data.slice(i * 2, i * 2 + 2), 16);
  }
  if (bytes.length !== len) throw failure();
  return { status: "ok", data: new DataView(bytes.buffer, bytes.byteOffset, len) };
}

export function workerDevice(port) {
  const pending = new Map();
  let sequence = 0, closed = false, opened = false, claimed = false;
  function stop() {
    if (closed) return;
    closed = true;
    opened = claimed = false;
    for (const task of pending.values()) task.reject(failure());
    pending.clear();
    port.close();
  }
  port.onmessageerror = stop;
  port.onmessage = ({ data }) => {
    if (data?.closed) return stop();
    const task = pending.get(data?.id);
    if (!task) return;
    pending.delete(data.id);
    if (data.error) task.reject(failure(reason({ code: data.error })));
    else task.resolve(data);
  };
  async function transfer(message) {
    if (!opened || message.op === "read" && !claimed || pending.size >= MAX_PENDING) throw failure();
    operation(message);
    const id = ++sequence;
    return await new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      try { port.postMessage({ ...message, id }); } catch { pending.delete(id); reject(failure()); }
    });
  }
  return {
    get opened() { return opened; },
    configuration: { configurationValue: 1 },
    open() {
      if (closed) return Promise.reject(failure());
      opened = true;
      return Promise.resolve();
    },
    claimInterface(n) {
      if (!opened || n !== 0) return Promise.reject(failure());
      claimed = true;
      return Promise.resolve();
    },
    releaseInterface(n) {
      if (!opened || n !== 0) return Promise.reject(failure());
      claimed = false;
      return Promise.resolve();
    },
    async controlTransferOut(setup, data) {
      const { len } = await transfer({ op: "out", setup, data: hex(data) });
      return { status: "ok", bytesWritten: len };
    },
    async controlTransferIn(setup, length) {
      return decode(await transfer({ op: "in", setup, length }), false);
    },
    async transferIn(endpoint, length) {
      return decode(await transfer({ op: "read", endpoint, length }), true);
    },
    close() {
      if (!closed) port.postMessage({ closed: true });
      stop();
      return Promise.resolve();
    },
  };
}
