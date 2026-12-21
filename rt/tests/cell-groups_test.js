import { assertEquals } from "@std/assert";
import { cellGroups } from "../../apps/os/cell-groups.js";

Deno.test("OS radar groups mixed-case technologies and retains every record in order", () => {
  const repeated = { type: "wcdma", rssi: -88 };
  const serving = { type: " WCDMA ", rssi: -95, serving: true };
  const strongest = { type: "WCDMA", rssi: -60 };
  const other = { type: "LTE", rssi: -73 };
  const [group, lte] = cellGroups([repeated, other, serving, repeated, strongest]);
  assertEquals(group.type, "WCDMA");
  assertEquals(group.rows, [repeated, serving, repeated, strongest]);
  assertEquals(group.serving, true);
  assertEquals(group.rssi, -60);
  assertEquals(lte.rows, [other]);
  assertEquals(lte.serving, false);
});

Deno.test("OS radar keeps a group's identity when the list changes and clears stale status", () => {
  const [old] = cellGroups([{ type: "WCDMA", serving: true, rssi: -68 }]);
  const [unknown, fresh] = cellGroups([{}, { type: "wcdma" }, { type: null }]);
  assertEquals(fresh.key, old.key);
  assertEquals(fresh.serving, false);
  assertEquals(fresh.rssi, -999);
  assertEquals(unknown.rows.length, 2);
  assertEquals([...cellGroups([])], []);
});
