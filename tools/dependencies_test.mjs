import { assert, assertEquals, assertThrows } from "@std/assert";
import { checkConfig, corePath, verifyCore, version } from "./dependencies.mjs";

const config = JSON.parse(await Deno.readTextFile("deno.json"));
const pkg = JSON.parse(await Deno.readTextFile("package.json"));

Deno.test("delivery: exact versions only", () => {
  for (const bad of [null, 1, "1", "1.2", "latest", "1.02.3", "^1.2.3", "~1.2.3", "1.2.3-beta", "../1.2.3"]) {
    assertThrows(() => version(bad));
  }
  assertEquals(version("1.2.3"), "1.2.3");
  assertThrows(() => checkConfig({ ...config, lock: true }, pkg));
  assertThrows(() => checkConfig(config, { overrides: { "d3-array": "^3.2.4" } }));
  assertThrows(() => corePath({ imports: { "@microspec/core": "npm:@jsr/microspec__core@1" } }));
});

Deno.test("delivery: one JSR release supplies tools, assets and the overlay", async () => {
  const root = checkConfig(config, pkg);
  const releases = [...Deno.readDirSync("vendor/jsr.io/@microspec/core")].filter((e) => e.isDirectory);
  assertEquals(releases.map((e) => e.name), [root.split("/").at(-1)]);
  assert(await verifyCore(root) > 0);
  const map = JSON.parse(await Deno.readTextFile("preflight.map.json"));
  assertEquals(map.imports["@microspec/core/preflight"], config.imports["@microspec/core"] + "/preflight");
  for (const key of ["8n8", "shell", "schema", "build", "verify"]) {
    const url = import.meta.resolve("@microspec/core/" + key);
    assertEquals(url.replace("jsr:/", "jsr:"), config.imports["@microspec/core"] + "/" + key);
  }
  assertThrows(() => Deno.statSync("deno.lock"), Deno.errors.NotFound);
});

Deno.test("delivery: every app pins its browser imports", async () => {
  for await (const dir of Deno.readDir("apps")) {
    if (!dir.isDirectory) continue;
    const base = "apps/" + dir.name;
    try {
      await Deno.stat(base + "/spec.json");
    } catch (error) {
      if (error instanceof Deno.errors.NotFound) continue;
      throw error;
    }
    const html = await Deno.readTextFile(base + "/index.html");
    for (const [url] of html.matchAll(/https:\/\/(?:esm.sh\/|cdn.jsdelivr.net\/npm\/|unpkg.com\/)[^"\s'<>]+/g)) {
      assert(/@\d+\.\d+\.\d+(?:[?/]|$)/.test(url), base + " " + url);
    }
  }
});

Deno.test("delivery: every transitive npm version matches its override and each JSR dependency is local", async () => {
  const { exports } = JSON.parse(await Deno.readTextFile(corePath(config) + "/deno.json"));
  const names = new Set(Object.keys(config.imports));
  names.delete("@microspec/core");
  for (const key of Object.keys(exports)) names.add("@microspec/core" + key.slice(1));
  await Deno.mkdir(".8n8", { recursive: true });
  const file = await Deno.makeTempFile({ dir: ".8n8", suffix: ".mjs" });
  try {
    await Deno.writeTextFile(file, [...names].map((s) => `import ${JSON.stringify(s)};`).join("\n"));
    const graph = await new Deno.Command(Deno.execPath(), {
      args: ["info", "--no-lock", "--json", file],
      stderr: "inherit",
    }).output();
    assert(graph.success, "Cannot resolve the dependency graph");
    const { modules, packages, npmPackages } = JSON.parse(new TextDecoder().decode(graph.stdout));
    assertEquals(modules.filter((m) => m.error), []);
    for (const id of new Set(Object.values(packages))) {
      const file = "vendor/jsr.io/" + id.replace(/@(?=\d)/, "/") + "_meta.json";
      assert((await Deno.stat(file)).isFile, id);
    }
    const deps = new Set(Object.values(npmPackages).flatMap((node) => node.dependencies));
    assert(deps.size > 0);
    for (const id of deps) {
      const dep = npmPackages[id];
      assertEquals(pkg.overrides[dep.name], dep.version, id);
    }
  } finally {
    await Deno.remove(file);
  }
});
