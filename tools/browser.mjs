import { corePath } from "./dependencies.mjs";

const core = corePath(JSON.parse(await Deno.readTextFile("deno.json")));
const { imports } = JSON.parse(await Deno.readTextFile(core + "/deno.json"));
const check = Deno.args.includes("--check");
const families = new Set(Object.values(imports).map((id) => id.slice(0, id.lastIndexOf("@"))));
let count = 0;
for await (const dir of Deno.readDir("apps")) {
  if (!dir.isDirectory) continue;
  const base = "apps/" + dir.name;
  try {
    await Deno.stat(base + "/spec.json");
  } catch (error) {
    if (error instanceof Deno.errors.NotFound) continue;
    throw error;
  }
  const file = base + "/index.html";
  const html = await Deno.readTextFile(file);
  const match = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  if (!match) throw new Error(`Missing import map in ${file}`);
  const map = JSON.parse(match[1]);
  const before = JSON.stringify(map);
  for (const id of Object.keys(map.imports)) {
    if (id.startsWith("npm:") && families.has(id.slice(0, id.lastIndexOf("@")))) delete map.imports[id];
  }
  for (const [name, id] of Object.entries(imports)) {
    if (map.imports[name]) map.imports[id] = map.imports[name];
  }
  if (JSON.stringify(map) === before) continue;
  if (check) throw new Error(`Stale browser imports in ${file}. Run deno task rtmap`);
  const block = JSON.stringify(map, null, 2).replace(/^/gm, "  ");
  await Deno.writeTextFile(file, html.replace(match[1], "\n" + block + "\n  "));
  count++;
}
console.log(`browser imports: ${count} updated`);
