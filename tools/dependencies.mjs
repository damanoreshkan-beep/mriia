const exact = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const read = (file) => JSON.parse(Deno.readTextFileSync(file));

export function version(value) {
  if (typeof value !== "string" || !exact.test(value)) throw new Error(`Expected an exact version, got ${value}`);
  return value;
}

export function corePath(config) {
  const pkg = config.imports["@microspec/core"];
  if (!pkg?.startsWith("jsr:@microspec/core@")) throw new Error("Missing JSR core");
  return "vendor/jsr.io/@microspec/core/" + version(pkg.split("@").at(-1));
}

export function checkConfig(config, pkg) {
  if (config.lock !== false || config.vendor !== true || config.nodeModulesDir !== "none") {
    throw new Error("Expected vendored Deno dependencies without a lockfile");
  }
  for (const spec of Object.values(config.imports)) {
    if (/^(npm|jsr):/.test(spec)) version(spec.slice(spec.lastIndexOf("@") + 1).split("/")[0]);
  }
  for (const group of [pkg.dependencies, pkg.devDependencies, pkg.overrides]) {
    for (const v of Object.values(group ?? {})) version(v);
  }
  return corePath(config);
}

export async function verifyCore(path, fill = false) {
  const meta = read(path + "_meta.json");
  const files = Object.entries(meta.manifest).filter(([file]) => !file.endsWith(".lock"));
  for (const [file, info] of files) {
    if (!file.startsWith("/") || file.includes("..") || file.includes("\\")) throw new Error(`Invalid path ${file}`);
    const local = path + file;
    let data, missing = false;
    try {
      data = await Deno.readFile(local);
    } catch (error) {
      if (!(error instanceof Deno.errors.NotFound) || !fill) throw error;
      const response = await fetch("https://jsr.io/" + path.split("vendor/jsr.io/").at(-1) + file, {
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) throw new Error(`${file} returned HTTP ${response.status}`);
      data = new Uint8Array(await response.arrayBuffer());
      missing = true;
    }
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data)).toHex();
    if (info.checksum !== "sha256-" + hash || data.length !== info.size) throw new Error(`Unverified core file ${file}`);
    if (missing) {
      await Deno.mkdir(local.slice(0, local.lastIndexOf("/")), { recursive: true });
      await Deno.writeFile(local, data, { createNew: true });
    }
  }
  if (read(path + "/deno.json").version !== path.split("/").at(-1)) throw new Error("Mismatched core version");
  return files.length;
}

if (import.meta.main) {
  const root = checkConfig(read("deno.json"), read("package.json"));
  if (Deno.args[0] === "--path") console.log(root);
  else console.log(`${root} · ${await verifyCore(root)} files verified`);
}
