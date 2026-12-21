import { assertEquals } from "@std/assert";
import { dialGesture, keyTick, LOW, HIGH, clampHz, fmMhz, STEP_HZ } from "../../apps/fmradio/tuning.js";

Deno.test("FM dial follows the finger and taps tune relative to the centre", () => {
  const swipe = dialGesture(1000, 130, 180);
  assertEquals(swipe(128, 180, false), null);
  assertEquals(swipe(90, 182, false), 1004);
  assertEquals(swipe(140, 180, true, 180), 999);
  assertEquals(dialGesture(1000, 150, 100)(150, 101, true, 180), 997);
  assertEquals(dialGesture(1000, 230, 100)(230, 100, true, 180), 1005);
});

Deno.test("Vertical scrolling leaves FM alone and reversing at the band edges takes one tick", () => {
  const scroll = dialGesture(980, 100, 100);
  assertEquals(scroll(99, 86, false), null);
  assertEquals(scroll(65, 85, true, 120), null);
  const low = dialGesture(LOW, 140, 75), high = dialGesture(HIGH, 140, 75);
  assertEquals(low(180, 75, false), LOW);
  assertEquals(low(170, 75, true, 150), LOW + 1);
  assertEquals(high(100, 75, false), HIGH);
  assertEquals(high(110, 75, true, 150), HIGH - 1);
});

Deno.test("FM keys and 100 kHz steps cover the whole band", () => {
  for (let tick = LOW; tick <= HIGH; tick++) {
    assertEquals(clampHz(tick * STEP_HZ + 49999), tick * STEP_HZ);
    assertEquals(fmMhz(tick * STEP_HZ), (tick / 10).toFixed(1));
    assertEquals(keyTick(tick, "ArrowRight"), Math.min(HIGH, tick + 1));
    assertEquals(keyTick(tick, "ArrowLeft"), Math.max(LOW, tick - 1));
  }
  assertEquals(keyTick(985, "PageUp"), 995);
  assertEquals(keyTick(985, "PageDown"), 975);
  assertEquals(keyTick(985, "Home"), LOW);
  assertEquals(keyTick(985, "End"), HIGH);
  assertEquals(keyTick(985, "Tab"), null);
});
