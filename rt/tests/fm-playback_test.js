import { assertEquals, assertRejects } from "@std/assert";
import { audioStart, createTuner, playBlocks } from "../../apps/fmradio/playback.js";

Deno.test("FM playback absorbs scheduling jitter and refills only on underrun", () => {
  const start = audioStart(1, 0);
  const next = start + 0.065536;
  assertEquals(audioStart(1.14, next), next);
  assertEquals(audioStart(1.32, next), 1.32 + 0.14);
  assertEquals(audioStart(1, 9), start);
});

Deno.test("FM drops one transient read and keeps ordered audio", async () => {
  let n = 0;
  const blocks = [];
  const read = () => {
    if (++n === 2) return Promise.reject(Object.assign(new Error("USB"), { code: "failed" }));
    return Promise.resolve(new Uint8Array([n]));
  };
  await playBlocks(read, 3, () => blocks.length < 4, (b) => blocks.push(b[0]));
  assertEquals(blocks, [1, 3, 4, 5]);
  assertEquals(n, 8);
});

Deno.test("FM stops after two empty reads or one disconnect", async () => {
  for (const detach of [false, true]) {
    let count = 0;
    const read = () => {
      count++;
      if (detach) return Promise.reject(Object.assign(new Error("detached"), { code: "missing" }));
      return Promise.resolve(new Uint8Array());
    };
    await assertRejects(() => playBlocks(read, 3, () => true, () => { throw Error("unexpected block"); }),
      Error, detach ? "detached" : "empty USB read");
    assertEquals(count, detach ? 3 : 4);
  }
});

function testTuner(options) {
  const events = [];
  const tuner = createTuner({
    tune: (freq) => events.push(["tune", freq]),
    reset: (freq) => events.push(["reset", freq]),
    post: (message) => events.push(message),
    stream(freq) { events.push(["stream", freq]); tuner.request({ type: "stop" }); },
    ...options,
  });
  return { ...tuner, events };
}

Deno.test("FM drag drains old reads and keeps only the last pending frequency", async () => {
  const read = Promise.withResolvers(), tuning = Promise.withResolvers(), started = Promise.withResolvers();
  const calls = [];
  const radio = testTuner({
    tune(freq) { calls.push(freq); started.resolve(); return tuning.promise; },
    stream(freq, active) {
      if (freq === 100e6) return playBlocks(() => read.promise, 3, active, () => radio.events.push("stale"));
      radio.events.push(["stream", freq]);
      radio.request({ type: "stop" });
    },
  });
  const done = radio.run(100e6);
  radio.request({ type: "tune", freq: 90e6 });
  radio.request({ type: "tune", freq: 91e6 });
  assertEquals(calls, []);
  read.resolve(new Uint8Array([1]));
  await started.promise;
  for (let freq = 92e6; freq <= 108e6; freq += 100_000) radio.request({ type: "tune", freq });
  assertEquals(calls, [91e6]);
  tuning.resolve();
  await done;
  assertEquals(calls, [91e6, 108e6]);
  assertEquals(radio.events, [["reset", 108e6], ["stream", 108e6]]);
});

Deno.test("FM manual tuning drops partial scans and interrupted seeks", async () => {
  for (const type of ["scan", "seek"]) {
    const pending = Promise.withResolvers();
    let active;
    const radio = testTuner({
      scan(valid) { active = valid; return pending.promise; },
      seek(_freq, _dir, valid) { active = valid; return pending.promise; },
    });
    radio.request({ type, dir: 1 });
    const done = radio.run(100e6);
    assertEquals(active(), true);
    radio.request({ type: "tune", freq: 93e6 });
    assertEquals(active(), false);
    pending.resolve(type === "scan" ? { type: "scanDone", stations: [] } : { type: "seekDone", freq: 95e6 });
    await done;
    assertEquals(radio.events, [["tune", 93e6], ["reset", 93e6], ["stream", 93e6]]);
  }
});

Deno.test("FM late seek completion cannot override a manual tune or stop", async () => {
  for (const type of ["tune", "stop"]) {
    const pending = Promise.withResolvers(), started = Promise.withResolvers();
    const radio = testTuner({
      seek: () => ({ type: "seekDone", freq: 95e6, found: true }),
      tune(freq) { radio.events.push(["tune", freq]); started.resolve(); return pending.promise; },
    });
    radio.request({ type: "seek", dir: -1 });
    const done = radio.run(100e6);
    await started.promise;
    radio.request({ type, freq: 93e6 });
    radio.request({ type: "tune", freq: 94e6 });
    pending.resolve();
    await done;
    assertEquals(radio.events, type === "stop" ? [["tune", 95e6]]
      : [["tune", 95e6], ["tune", 94e6], ["reset", 94e6], ["stream", 94e6]]);
  }
});

Deno.test("FM completed scan restores the station and seek publishes before the RDS reset", async () => {
  for (const type of ["scan", "seek"]) {
    const result = type === "scan" ? { type: "scanDone", stations: [{ freq: 91e6 }] } : { type: "seekDone", freq: 95e6, found: true };
    const radio = testTuner({ scan: () => result, seek: () => result });
    radio.request({ type, dir: 1 });
    await radio.run(100e6);
    const freq = type === "scan" ? 100e6 : 95e6;
    assertEquals(radio.events, [["tune", freq], result, ["reset", freq], ["stream", freq]]);
  }
});
