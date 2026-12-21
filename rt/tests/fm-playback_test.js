import { assertEquals, assertRejects } from "@std/assert";
import { audioStart, playBlocks } from "../../apps/fmradio/playback.js";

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
  const read = async () => {
    if (++n === 2) throw Object.assign(new Error("USB"), { code: "failed" });
    return new Uint8Array([n]);
  };
  await playBlocks(read, 3, () => blocks.length < 4, (b) => blocks.push(b[0]));
  assertEquals(blocks, [1, 3, 4, 5]);
  assertEquals(n, 8);
});

Deno.test("FM stops after two empty reads or one disconnect", async () => {
  for (const detach of [false, true]) {
    let count = 0;
    const read = async () => {
      count++;
      if (detach) throw Object.assign(new Error("detached"), { code: "missing" });
      return new Uint8Array();
    };
    await assertRejects(() => playBlocks(read, 3, () => true, () => { throw Error("unexpected block"); }),
      Error, detach ? "detached" : "empty USB read");
    assertEquals(count, detach ? 3 : 4);
  }
});
