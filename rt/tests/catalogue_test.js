import { assertEquals } from "@std/assert";
import { accepts, collectRows, currentPages, initialsOf, pendingCount, rowId } from "../catalogue-data.js";

const card = { title: "title" };
const spec = { fav: { key: "code" }, filters: { controls: [
  { type: "range", key: "limits", field: "price" },
  { type: "multi", key: "languages", field: "language" },
] } };
const a = { code: "a", price: "7", language: "uk", open: true };
const b = { code: "b", price: 4, language: "uk", featured: true };
const c = { code: "c", price: 0, language: "en", open: true };
const data = { items: [a, b, c, { ...a, title: "Duplicate" }] };
const ids = (rows) => rows.map((row) => row.id);

Deno.test("catalogue keys preserve zero, links and the first occurrence of a repeated record", () => {
  assertEquals(rowId({ code: 0, id: "another" }, "code", card), "0");
  assertEquals(rowId({ link: "url", title: "title" }, "link", card), "url");
  assertEquals(rowId({ first: "A" }, undefined, { columns: [{ field: "first" }] }), "A");
  const rows = collectRows(spec, { card }, data, { b }, {});
  assertEquals(ids(rows), ["a", "b", "c"]);
  assertEquals(rows[0].item, a);
  assertEquals(rows.map((row) => row.saved), [false, true, false]);
});

Deno.test("saved entries remain available without a network response", () => {
  const fav = { b, a };
  const saved = collectRows(spec, { card, source: "fav" }, { error: true }, fav, {});
  assertEquals(ids(saved), ["b", "a"]);
  assertEquals(saved.every((row) => row.saved), true);
  assertEquals(ids(collectRows(spec, { card, filter: "!fav" }, data, fav, {})), ["c"]);
  assertEquals(accepts(c, false, "!open"), false);
});

Deno.test("filters combine inclusive ranges, multi selection, segments and toggles", () => {
  const tab = { card, segments: [{ key: "all" }, { key: "starred", filter: "fav" }], clientFilters: [{ key: "active", when: "open" }] };
  const collect = (filters, segment) => ids(collectRows(spec, tab, data, { b }, filters, segment));
  assertEquals(collect({ limits: { from: "4", to: 7 }, languages: ["uk"] }), ["a", "b"]);
  assertEquals(collect({ limits: { from: "", to: 0 } }), ["c"]);
  assertEquals(collect({ languages: [] }), []);
  assertEquals(collect({ active: true }), ["a", "c"]);
  assertEquals(collect({}, "starred"), ["b"]);
  assertEquals(collect({ active: true }, "starred"), []);
});

Deno.test("sections retain order and place an item in the first matching group only", () => {
  const tab = { card, sections: [{ filter: "featured" }, { filter: "!fav" }, { filter: "open" }] };
  assertEquals(collectRows(spec, tab, data, { c }, {}).map(({ id, group }) => [id, group]), [["b", 0], ["a", 1], ["c", 2]]);
  assertEquals(data.items[0].code, "a");
});

Deno.test("a paused stream reports a prefix, a complete replacement and an idle state", () => {
  assertEquals(pendingCount([a, b], [c, a, b], "code"), 1);
  assertEquals(pendingCount([a, b], [c], "code"), 1);
  assertEquals(pendingCount([a], [a, b], "code"), 0);
  assertEquals(pendingCount(null, [a], "code"), 0);
  assertEquals(pendingCount([a], [], "code"), 0);
  assertEquals(initialsOf("Східна Україна"), "СУ");
  assertEquals(initialsOf("  Kyiv / Ukraine / Earth"), "KU");
});

Deno.test("late searches cannot replace the current search or undo pagination", async () => {
  const first = Promise.withResolvers(), later = Promise.withResolvers();
  const load = currentPages(({ q, cursor }) => q === "old" ? first.promise : cursor ? { items: [c], next: null } : later.promise);
  const old = load({ q: "old" });
  const fresh = load({ q: "new" });
  later.resolve({ items: [b], next: 1 });
  assertEquals((await fresh).items, [b]);
  assertEquals((await load({ q: "new", cursor: 1 })).items, [c]);
  first.resolve({ items: [a], next: 2 });
  assertEquals((await old).items, [b, c]);
});

Deno.test("stale pages never append records to a different search", async () => {
  const extra = Promise.withResolvers();
  const load = currentPages(({ q, cursor }) => cursor ? extra.promise : { items: [q], next: q + "-more" });
  await load({ q: "one" });
  const stale = load({ q: "one", cursor: "one-more" });
  await load({ q: "two" });
  extra.reject(new Error("first page expired"));
  assertEquals(await stale, { items: [], next: "two-more" });
});
