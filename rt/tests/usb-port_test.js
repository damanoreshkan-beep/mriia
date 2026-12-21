import { assert, assertEquals, assertRejects, assertThrows } from "@std/assert";
import { usbPort, workerDevice } from "../usb-port.js";

const filters = [{ vendorId: 123, productId: 456 }];
const match = { vid: 123, pid: 456 };
const opened = { ...match, opened: true, session: 17 };
const setup = { requestType: "vendor", recipient: "device", request: 0, value: 0, index: 0 };

function fixture(overrides = {}, web) {
  const calls = [];
  const actions = {
    "system.info": () => ({ caps: "system, usb,files" }),
    "usb.list": () => ({ devices: [{ vid: 123, pid: 999 }, match] }),
    "usb.open": () => opened,
    "usb.close": () => ({ closed: true }),
    "usb.control": ({ data }) => data == null ? { len: 2, data: "00F9" } : { len: data.length / 2 },
    "usb.bulk": () => ({ len: 3, data: "APn/" }),
    ...overrides,
  };
  const shell = {
    present: true,
    has: (name) => typeof actions[name] === "function",
    call(name, args) {
      calls.push([name, args]);
      return Promise.resolve(actions[name](args));
    },
  };
  const args = (name) => calls.filter(([id]) => id === name).map(([, payload]) => payload);
  return { port: usbPort(shell, filters, web), calls, args };
}

function channel(port) {
  let peer;
  const worker = new EventTarget();
  const original = () => {};
  worker.onmessage = original;
  worker.postMessage = (message, transfer) => {
    assertEquals(message.type, "usb-port");
    assert(transfer.length === 1 && transfer[0] === message.port);
    peer = message.port;
  };
  const detach = port.attach(worker);
  assert(worker.onmessage === original);
  return { peer, worker, detach };
}

async function device(port) {
  const { peer } = channel(port);
  const dev = workerDevice(peer);
  await dev.open();
  await dev.claimInterface(0);
  return dev;
}

async function rejected(action, code = "failed") {
  const error = await assertRejects(action, Error);
  assertEquals(error.code, code);
}

Deno.test("WebUSB keeps the user gesture, handles cancellation and sends no worker port", async () => {
  const absent = usbPort({ present: false }, filters, null);
  assertEquals(await absent.inspect(), "unsupported");
  assertEquals(await absent.request(), false);
  let calls = 0;
  const web = { requestDevice: (opts) => {
    assertEquals(opts, { filters });
    if (++calls === 2) throw new DOMException("cancelled", "NotFoundError");
    return Promise.resolve(match);
  } };
  const port = usbPort({ present: false }, filters, web);
  assert(!port.native && port.supported());
  assertEquals(await port.inspect(), "browser");
  assertEquals(calls, 0);
  const first = port.request();
  assertEquals(calls, 1);
  assert(await first);
  assertEquals(channel(port).peer, undefined);
  assertEquals(await port.request(), false);
  const late = port.request();
  await port.close();
  assertEquals(await late, false);
});

Deno.test("native inspection never opens, even on an old shell, and never falls back to the browser", async () => {
  let webCalls = 0;
  const web = { requestDevice() { webCalls++; } };
  const old = fixture({ "usb.close": null }, web);
  assert(old.port.native && !old.port.supported());
  assertEquals(await old.port.inspect(), "update");
  await rejected(old.port.request, "update");
  assertEquals(old.args("usb.open"), []);
  const missing = () => ({ devices: [{ vid: 123, pid: 1 }, { vid: 1, pid: 456 }] });
  assertEquals(await fixture({ "usb.close": null, "usb.list": missing }, web).port.inspect(), "missing");
  for (const [actions, code] of [
    [{ "usb.list": missing }, "missing"],
    [{ "usb.list": () => ({}) }, "failed"],
    [{ "usb.list": null }, "update"],
    [{ "system.info": () => ({ caps: "usbHost,system" }) }, "update"],
    [{ "system.info": () => { throw new Error("offline"); } }, "failed"],
  ]) {
    const { port, args } = fixture(actions, web);
    assertEquals(await port.inspect(), code);
    await rejected(port.request, code);
    assertEquals(args("usb.open"), []);
  }
  assertEquals(webCalls, 0);
});

Deno.test("a native device does not consult the WebUSB interface and accepts device setup before claiming", async () => {
  let accessed = false;
  const { port } = fixture({}, { get requestDevice() { accessed = true; throw new Error("no browser"); } });
  assert(port.native && port.supported());
  assertEquals(await port.inspect(), "ready");
  assert(await port.request());
  const dev = workerDevice(channel(port).peer);
  await rejected(() => dev.controlTransferIn(setup, 2));
  await dev.open();
  assertEquals((await dev.controlTransferOut(setup)).bytesWritten, 0);
  assertEquals((await dev.controlTransferIn(setup, 2)).data.byteLength, 2);
  await rejected(() => dev.transferIn(1, 4));
  await dev.claimInterface(0);
  assertEquals((await dev.transferIn(1, 4)).data.byteLength, 3);
  await dev.close();
  await port.close();
  assert(!accessed);
});

Deno.test("native request checks the device again and rejects invalid grants without leaking sessions", async () => {
  let present = true;
  const { port, args } = fixture({ "usb.list": () => ({ devices: present ? [match] : [] }) });
  assertEquals(await port.inspect(), "ready");
  assertEquals(args("usb.open"), []);
  present = false;
  await rejected(port.request, "missing");
  assertEquals(args("usb.open"), []);
  for (const [answer, code] of [
    [{ ...match, opened: false }, "denied"],
    [{ ...match, opened: true }, "update"],
    [{ ...opened, session: 0 }, "failed"],
    [{ ...opened, session: 3.2 }, "failed"],
    [{ ...opened, pid: 457 }, "failed"],
  ]) {
    const test = fixture({ "usb.open": () => answer });
    await rejected(test.port.request, code);
    assertEquals(channel(test.port).peer, undefined);
    assertEquals(test.args("usb.close"), answer.session === 17 ? [{ session: 17 }] : []);
  }
  const denied = fixture({ "usb.open": () => Promise.reject({ code: "denied" }) });
  await rejected(denied.port.request, "denied");
});

Deno.test("a delayed grant cannot overwrite a newer session and duplicate requests share one prompt", async () => {
  const started = Promise.withResolvers(), delayed = Promise.withResolvers();
  let first = true;
  const { port, args } = fixture({ "usb.open": () => {
    if (!first) return { ...opened, session: 18 };
    first = false;
    started.resolve();
    return delayed.promise;
  } });
  const pending = port.request();
  assert(port.request() === pending);
  await started.promise;
  await port.close();
  assert(await port.request());
  delayed.resolve(opened);
  assertEquals(await pending, false);
  assert(await port.request());
  assertEquals(args("usb.open"), [{ ...match, session: true }, { ...match, session: true }]);
  assertEquals(args("usb.close"), [{ session: 17 }]);
  await port.close();
  await port.close();
  assertEquals(args("usb.close"), [{ session: 17 }, { session: 18 }]);
});

Deno.test("worker uses one claimed interface, exact byte ranges and a single inbound endpoint", async () => {
  const { port, args } = fixture();
  await port.request();
  const { peer, detach } = channel(port);
  const dev = workerDevice(peer);
  assertEquals(dev.configuration.configurationValue, 1);
  assertEquals("transferOut" in dev, false);
  await rejected(() => dev.claimInterface(0));
  await dev.open();
  await rejected(() => dev.claimInterface(1));
  await dev.claimInterface(0);
  const view = new DataView(new Uint8Array([5, 0, 249, 4]).buffer, 1, 2);
  assertEquals(await dev.controlTransferOut(setup, view), { status: "ok", bytesWritten: 2 });
  assertEquals((await dev.controlTransferOut(setup)).bytesWritten, 0);
  const control = await dev.controlTransferIn(setup, 64);
  assertEquals(control.status, "ok");
  assert(control.data instanceof DataView);
  assertEquals(control.data.getUint16(0), 249);
  assertEquals(args("usb.control"), [
    { reqType: 64, request: 0, value: 0, index: 0, data: "00f9", session: 17 },
    { reqType: 64, request: 0, value: 0, index: 0, data: "", session: 17 },
    { reqType: 192, request: 0, value: 0, index: 0, length: 64, session: 17 },
  ]);
  const read = await dev.transferIn(1, 262144);
  assertEquals(new Uint8Array(read.data.buffer), new Uint8Array([0, 249, 255]));
  assertEquals(args("usb.bulk"), [{ session: 17, ep: 129, length: 262144, timeout: 1000 }]);
  await dev.releaseInterface(0);
  await rejected(() => dev.transferIn(1, 4));
  await dev.close();
  await rejected(() => dev.open());
  detach();
  assertEquals(args("usb.close"), []);
  await port.close();
  assertEquals(args("usb.close"), [{ session: 17 }]);
});

Deno.test("only bounded device vendor controls and inbound reads reach the owner", async () => {
  const { port, calls } = fixture();
  await port.request();
  const dev = await device(port);
  const before = calls.length;
  for (const invalid of [{ requestType: "standard" }, { recipient: "interface" }, { value: 65536 }, { index: -1 }, { request: 256 }]) {
    await rejected(() => dev.controlTransferIn({ ...setup, ...invalid }, 4));
  }
  await rejected(() => dev.controlTransferOut(setup, new Uint8Array(65)));
  await rejected(() => dev.controlTransferIn(setup, 65));
  for (const [ep, size] of [[0, 4], [129, 4], [1, 0], [1, 262145], [1, 0.1]]) {
    await rejected(() => dev.transferIn(ep, size));
  }
  await dev.close();
  const { peer } = channel(port);
  for (const message of [{ op: "usb.open" }, { op: "read", endpoint: 2, length: 8 }, { op: "out", setup, data: "0" }]) {
    const reply = Promise.withResolvers();
    peer.onmessage = ({ data }) => reply.resolve(data);
    peer.postMessage({ id: 1, ...message });
    assertEquals(await reply.promise, { id: 1, error: "failed" });
  }
  assertEquals(calls.length, before);
  peer.close();
  await port.close();
});

Deno.test("restarting a worker drops late replies and owner shutdown rejects queued reads", async () => {
  const deferred = Promise.withResolvers(), started = Promise.withResolvers();
  let reads = 0;
  const { port, args } = fixture({ "usb.bulk": () => {
    if (++reads === 1) { started.resolve(); return deferred.promise; }
    return { len: 0, data: "" };
  } });
  await port.request();
  const first = await device(port);
  const stale = rejected(() => first.transferIn(1, 32));
  await started.promise;
  const next = await device(port);
  await stale;
  deferred.resolve({ len: 1, data: "AA==" });
  assertEquals((await next.transferIn(1, 32)).data.byteLength, 0);
  assertEquals(args("usb.close"), []);
  const queue = Array.from({ length: 8 }, () => next.transferIn(1, 32));
  const settled = Promise.allSettled(queue);
  await rejected(() => next.transferIn(1, 32));
  await port.close();
  assert((await settled).every((result) => result.status === "rejected"));
  assertEquals(args("usb.close"), [{ session: 17 }]);
});

Deno.test("malformed results, failed worker handoff and worker errors leave the owner reusable", async () => {
  const { port } = fixture({ "usb.control": () => ({ len: 2, data: "00" }), "usb.bulk": () => ({ len: 1, data: "AAAA" }) });
  await port.request();
  assertThrows(() => port.attach({ postMessage() { throw new Error("worker unavailable"); } }), Error, "failed");
  const { peer, worker } = channel(port);
  const dev = workerDevice(peer);
  await dev.open();
  await dev.claimInterface(0);
  await rejected(() => dev.controlTransferIn(setup, 2));
  await rejected(() => dev.transferIn(1, 8));
  worker.dispatchEvent(new Event("error"));
  await rejected(() => dev.transferIn(1, 8));
  await port.close();
});
