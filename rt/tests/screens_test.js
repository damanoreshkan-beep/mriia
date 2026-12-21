import { assert, assertEquals, assertThrows } from "@std/assert";
import { checkScreens, initialScreens, linkScreens } from "../../tools/screens.mjs";

const spec = {
  id: "reader",
  tabs: [{ id: "feed", type: "list" }, { id: "saved", type: "list" }, { id: "me", type: "profile" }],
  filters: { controls: [{ key: "language", type: "select", options: [["uk", "uk"]] }, { key: "new", type: "toggle" }] },
};
const title = { uk: "Книги", en: "Books" };
const pages = {
  feed: { layout: "books", art: "jacket", image: "cover", controls: ["language", "new"], title },
  saved: { layout: "saved", art: "jacket", title, emptyTo: "feed" },
  me: { layout: "profile", caption: title, shortcut: "saved" },
};
const entry = [
  "<head>",
  "</head>",
  '    import { start } from "/_rt/index.js";',
  "    start({ ...spec, i18n: { en, uk } }, { views, load });",
].join("\n");

Deno.test("screen spec covers every tab and validates optional actions", () => {
  checkScreens(spec, pages);
  assertThrows(() => checkScreens(spec, { ...pages, extra: pages.feed }), Error, "unknown tab");
  assertThrows(() => checkScreens(spec, { ...pages, saved: undefined }), Error, "missing layout");
  for (const [tab, patch, message] of [
    ["me", { shortcut: "gone" }, "invalid shortcut"],
    ["me", { shortcut: "me" }, "invalid shortcut"],
    ["me", { caption: { uk: "Я" } }, "missing profile caption"],
    ["me", { layout: "ledger" }, "unexpected profile"],
    ["saved", { emptyTo: "saved" }, "invalid emptyTo"],
    ["feed", { title: { uk: " ", en: "Title" } }, "missing list title"],
    ["feed", { art: "unknown" }, "missing list title or art"],
    ["feed", { note: { en: "Help" } }, "missing note"],
    ["feed", { shortcut: "saved" }, "needs a profile"],
    ["feed", { typo: true }, "unknown field"],
    ["feed", { image: null }, "invalid image"],
    ["feed", { streamKey: "a.b" }, "invalid streamKey"],
    ["feed", { fullName: "true" }, "invalid fullName"],
    ["feed", { controls: ["language", "language"] }, "invalid controls"],
    ["feed", { controls: ["missing"] }, "unknown control"],
    ["me", { controls: ["new"] }, "needs a list"],
  ]) {
    assertThrows(() => checkScreens(spec, { ...pages, [tab]: { ...pages[tab], ...patch } }), Error, message);
  }
});

Deno.test("screen generator preserves boot arguments and removes obsolete links on a layout change", () => {
  const full = linkScreens(entry, true, true);
  assert(full.includes("start({ ...spec, i18n: { en, uk } }, { views, load }, screens, Catalogue);"));
  assert(full.includes('href="/_rt/folio.css"'));
  assert(full.includes('href="/_rt/catalogue.css"'));
  assert(full.includes('href="./screen.css"'));
  assertEquals(linkScreens(full, true, true), full);
  const tool = linkScreens(full, false, false);
  assert(!tool.includes("catalogue"));
  assert(!tool.includes("screen.css"));
  assert(tool.includes("{ views, load }, screens);"));
  assertEquals(linkScreens(tool, false, false), tool);
  assertEquals(linkScreens(tool, true, true), full);
  assertThrows(() => linkScreens("<head></head>", true, true), Error, "Missing screen entry point");
});

Deno.test("CI discovers shared modules from real HTML entries", async () => {
  const { appGraph } = await import("../../tools/affected.mjs");
  const affected = appGraph();
  const apps = affected(null);
  const lists = apps.filter((id) => JSON.parse(Deno.readTextFileSync(`apps/${id}/spec.json`)).tabs.some((tab) => tab.type === "list"));
  assert(lists.length > 0 && lists.length < apps.length);
  assertEquals(affected(["rt/present.js"]), apps);
  assertEquals(affected(["rt/catalogue-row.js"]), lists);
  assertEquals(affected(["rt/catalogue-data.js"]), lists);
  assertEquals(affected(["apps/store/screen.css"]), ["store"]);
  assertEquals(affected(["apps/store/README.md"]), []);
  assertEquals(affected([]), []);
});

Deno.test("new apps start with translated screens, saved items and profile navigation", () => {
  const draft = { id: "reader", tabs: [
    { id: "news", type: "list", label: "news", card: { title: "title", image: "cover" } },
    { id: "bookmarks", type: "list", label: "saved", source: "fav", card: { title: "title", image: "cover" } },
    { id: "me", type: "profile", label: "me" },
  ] };
  const labels = { uk: { news: "Новини", saved: "Збережене" }, en: { news: "News", saved: "Saved" } };
  const generated = initialScreens(draft, labels);
  checkScreens(draft, generated);
  assertEquals(generated.news, { layout: "feed", title: { uk: "Новини", en: "News" }, art: "thumbnail" });
  assertEquals(generated.bookmarks.emptyTo, "news");
  assertEquals(generated.me, { layout: "profile", shortcut: "bookmarks", caption: { uk: "Збережене", en: "Saved" } });
});
