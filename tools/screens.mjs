import { pageMotion } from "../rt/transition-plan.js";

const layouts = new Set(Object.keys(pageMotion));
const motions = new Set(Object.values(pageMotion));
const artwork = new Set("columns icon initial jacket mark portrait poster rank thumbnail ticker".split(" "));
const fields = new Set("layout motion caption shortcut title art emptyTo streamKey image note controls fullName updated currency".split(" "));
const label = (v) => ["uk", "en"].every((language) => typeof v?.[language] === "string" && v[language].trim());

export function initialScreens(spec, dictionaries) {
  const saved = spec.tabs.find((tab) => tab.type === "list" && tab.source === "fav");
  const source = spec.tabs.find((tab) => tab.type === "list" && tab.source !== "fav");
  const copy = (key) => Object.fromEntries(["uk", "en"].map((lang) => [lang, dictionaries[lang]?.[key]]));
  return Object.fromEntries(spec.tabs.map((tab) => {
    if (tab.type === "profile") {
      const shortcut = saved ? { shortcut: saved.id } : {};
      const caption = copy(saved?.label || "profTagline");
      return [tab.id, { layout: "profile", caption: label(caption) ? caption : copy(tab.label), ...shortcut }];
    }
    if (tab.type === "list") {
      const card = tab.card;
      const isSaved = tab.source === "fav";
      const table = card.layout === "table";
      const art = table ? "columns" : card.lead && card.trailing ? "ticker" : card.image ? "thumbnail" : "initial";
      const layout = isSaved ? "saved" : table || art === "ticker" ? "ledger" : "feed";
      const empty = isSaved && source ? { emptyTo: source.id } : {};
      return [tab.id, { layout, title: copy(tab.label), art, ...empty }];
    }
    return [tab.id, { layout: tab.type === "converter" ? "ledger" : "stage" }];
  }));
}

export function checkScreens(spec, pages) {
  const tabs = new Map(spec.tabs.map((tab) => [tab.id, tab]));
  const fail = (id, reason) => { throw new Error(`${spec.id}/screens.json · ${id}: ${reason}`); };
  for (const id of Object.keys(pages)) if (!tabs.has(id)) fail(id, "unknown tab");
  for (const [id, tab] of tabs) {
    const page = pages[id];
    if (!page || !layouts.has(page.layout)) fail(id, "unknown or missing layout");
    for (const key of Object.keys(page)) if (!fields.has(key)) fail(id, `unknown field ${key}`);
    if ("motion" in page && (!motions.has(page.motion) || ["profile", "list"].includes(tab.type))) fail(id, "invalid motion");
    if ((page.layout === "profile") !== (tab.type === "profile")) fail(id, "unexpected profile layout");
    for (const key of ["art", "title", "controls", "streamKey", "image", "updated", "emptyTo", "note", "fullName", "currency"]) {
      if (key in page && tab.type !== "list") fail(id, `${key} needs a list`);
    }
    for (const key of ["caption", "shortcut"]) {
      if (key in page && tab.type !== "profile") fail(id, `${key} needs a profile`);
    }
    if ("controls" in page) {
      if (!Array.isArray(page.controls) || new Set(page.controls).size !== page.controls.length) fail(id, "invalid controls");
      for (const key of page.controls) {
        const c = spec.filters?.controls?.find((v) => v.key === key);
        if (!c || !["toggle", "select", "segment"].includes(c.type) || c.type !== "toggle" && !c.options?.length) fail(id, `unknown control ${key}`);
      }
    }
    for (const key of ["updated", "fullName", "currency"]) if (key in page && typeof page[key] !== "boolean") fail(id, `invalid ${key}`);
    if ("currency" in page) {
      const { lead, trailing } = tab.card || {};
      if (page.art !== "ticker" || lead === trailing || ![lead, trailing].every((v) => typeof v === "string" && v.trim())) {
        fail(id, "currency needs a ticker with distinct lead and trailing fields");
      }
    }
    if ("note" in page && !label(page.note)) fail(id, "missing note translation");
    if (tab.type === "profile" && !label(page.caption)) fail(id, "missing profile caption");
    if (tab.type === "list" && (!label(page.title) || !artwork.has(page.art))) fail(id, "missing list title or art");
    for (const key of ["shortcut", "emptyTo"]) {
      if (key in page && (id === page[key] || !tabs.has(page[key]))) fail(id, `invalid ${key} destination`);
    }
    for (const key of ["streamKey", "image"]) {
      if (key in page && (typeof page[key] !== "string" || !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(page[key]))) fail(id, `invalid ${key}`);
    }
  }
}

export function linkScreens(html, catalogue, local) {
  const imports = [
    '    import { start } from "/_rt/present.js";',
    '    import screens from "./screens.json" with { type: "json" };',
    ...(catalogue ? ['    import { Catalogue } from "/_rt/catalogue.js";'] : []),
  ];
  const links = ["/_rt/folio.css", ...(catalogue ? ["/_rt/catalogue.css"] : []), ...(local ? ["./screen.css"] : [])]
    .map((href) => `  <link rel="stylesheet" href="${href}">`);
  const out = html
    .replace(/^ {2}<link rel="stylesheet" href="(?:\/_rt\/(?:folio|catalogue)|\.\/screen)\.css">\n/gm, "")
    .replace("</head>", links.join("\n") + "\n</head>")
    .replace(/^ {4}import \{ start \} from "\/_rt\/(?:index|present)\.js";\n(?: {4}import screens from .*;\n)?(?: {4}import \{ Catalogue \} from .*;\n)?/m, imports.join("\n") + "\n")
    .replace(/^ {4}start\((.*?)(?:, screens(?:, Catalogue)?)?\);$/m, (_, args) =>
      `    start(${args}, screens${catalogue ? ", Catalogue" : ""});`);
  if (!out.includes(imports.join("\n")) || !out.includes(links.join("\n")) || !out.includes(catalogue ? ", screens, Catalogue);" : ", screens);")) {
    throw new Error("Missing screen entry point");
  }
  return out;
}

export async function syncScreens(check = false) {
  let total = 0, count = 0, updated = 0;
  for await (const dir of Deno.readDir("apps")) {
    if (!dir.isDirectory) continue;
    const base = "apps/" + dir.name;
    const files = new Set();
    for await (const file of Deno.readDir(base)) if (file.isFile) files.add(file.name);
    if (!files.has("spec.json")) continue;
    const spec = JSON.parse(await Deno.readTextFile(base + "/spec.json"));
    const readJSON = async (path) => JSON.parse(await Deno.readTextFile(base + "/" + path));
    const create = !files.has("screens.json");
    if (check && create) throw new Error(`${base}/screens.json missing, run deno task screens`);
    const pages = create ? initialScreens(spec, {
      en: await readJSON("i18n/en.json"),
      uk: await readJSON("i18n/uk.json"),
    }) : await readJSON("screens.json");
    checkScreens(spec, pages);
    const file = base + "/index.html";
    const source = await Deno.readTextFile(file);
    const next = linkScreens(source, spec.tabs.some((tab) => tab.type === "list"), files.has("screen.css"));
    if (create) await Deno.writeTextFile(base + "/screens.json", JSON.stringify(pages, null, 2) + "\n", { createNew: true });
    count += spec.tabs.length;
    total++;
    if (next === source) continue;
    if (check) throw new Error(`${file} needs deno task screens`);
    await Deno.writeTextFile(file, next);
    updated++;
  }
  console.log(`screens: ${count} tabs · ${total} apps · ${updated} updated`);
}

if (import.meta.main) await syncScreens(Deno.args.includes("--check"));
