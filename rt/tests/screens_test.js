import { assert, assertEquals, assertThrows } from "@std/assert";
import { currencyQuote } from "../catalogue-data.js";
import { allowMotion, entryFrame, pageMotion } from "../transition-plan.js";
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

Deno.test("currency formatting is opt-in and needs a ticker with separate code and rate fields", () => {
  const rates = JSON.parse(Deno.readTextFileSync("apps/rates/spec.json"));
  const screens = JSON.parse(Deno.readTextFileSync("apps/rates/screens.json"));
  const tab = rates.tabs.find((t) => t.id === "rates");
  checkScreens(rates, screens);
  assertEquals(screens.rates.currency, true);
  assertEquals(initialScreens(rates, { uk: {}, en: {} }).rates.currency, undefined);
  const check = (patch, card = tab.card) => checkScreens({ id: rates.id, tabs: [{ ...tab, card }] }, { rates: { ...screens.rates, ...patch } });
  check({ currency: false });
  assertThrows(() => check({ currency: "true" }), Error, "invalid currency");
  assertThrows(() => check({ art: "columns" }), Error, "currency needs a ticker");
  for (const patch of [{ lead: "" }, { trailing: null }, { trailing: 12 }, { trailing: tab.card.lead }]) {
    assertThrows(() => check({}, { ...tab.card, ...patch }), Error, "currency needs a ticker");
  }
  assertThrows(() => checkScreens(rates, { ...screens, convert: { ...screens.convert, currency: true } }), Error, "currency needs a list");
});

Deno.test("currency rows localize names and four decimal places while retaining aliases and conversion precision", () => {
  const card = { lead: "iso", title: "name", trailing: "rate", unit: "USD" };
  const item = Object.freeze({ iso: "UAH", name: "Ukrainian Hryvnia", rate: 0.0224, unitRate: 1 / 44.7071 });
  const uk = currencyQuote(item, card, "uk-UA");
  assertEquals(uk.title, "Українська гривня");
  assertEquals(uk.amount, "0,0224");
  for (const name of [uk.title, item.name, item.iso]) assert(uk.aliases.includes(name));
  const en = currencyQuote(item, card, "en-US");
  assertEquals(en.title, "Ukrainian Hryvnia");
  assertEquals(en.amount, "0.0224");
  assertEquals(currencyQuote({ ...item, rate: 0 }, card, "uk-UA").amount, "0,0000");
  assertEquals(currencyQuote({ ...item, rate: 1.2 }, card, "en-US").amount, "1.2000");
  for (const iso of ["ZZZ", "?", null]) assertEquals(currencyQuote({ ...item, iso }, card, "uk-UA").title, item.name);
  for (const rate of [null, undefined, "1", NaN, Infinity]) assertEquals(currencyQuote({ ...item, rate }, card, "uk-UA").amount, null);
  assertEquals(item.unitRate, 1 / 44.7071);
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

Deno.test("screen motion covers every layout and allows only supported overrides", () => {
  const tool = { id: "test", tabs: [{ id: "radar", type: "tool" }] };
  assertEquals(Object.keys(pageMotion).length, 27);
  const variants = ["fade", "rise", "scale", "slide"];
  for (const [layout, motion] of Object.entries(pageMotion)) {
    assert(variants.includes(motion), layout);
    if (layout !== "profile") checkScreens(tool, { radar: { layout, motion } });
    const first = entryFrame(motion, 1);
    assert(first.opacity > 0 && first.opacity < 1);
    assertEquals("transform" in first, motion !== "fade");
  }
  assertEquals(entryFrame("slide", -1).transform, "translate3d(-10px,0,0)");
  assertEquals(entryFrame("slide", 1).transform, "translate3d(10px,0,0)");
  for (const motion of [undefined, "zoom", true, null]) {
    assertThrows(() => checkScreens(tool, { radar: { layout: "device", motion } }), Error, "invalid motion");
  }
  for (const id of ["feed", "me"]) assertThrows(() => checkScreens(spec, { ...pages, [id]: { ...pages[id], motion: "rise" } }), Error, "invalid motion");
});

Deno.test("motion preview never overrides accessibility, visibility or Lite", () => {
  for (let bits = 0; bits < 32; bits++) {
    const [lite, reduced, hidden, test, preview] = [1, 2, 4, 8, 16].map((mask) => !!(bits & mask));
    assertEquals(allowMotion({ lite, reduced, hidden, test, preview }), [0, 16, 24].includes(bits));
  }
});
