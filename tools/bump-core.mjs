import { cp } from "node:fs/promises";
import { checkConfig, verifyCore, version } from "./dependencies.mjs";

const dry = Deno.args.includes("--dry");
const args = Deno.args.filter((v) => v !== "--dry");
if (args.length !== 1) throw new Error("Usage: deno task bump-core 1.x.y [--dry]");
const next = version(args[0]);
const before = await Deno.readTextFile("deno.json");
const config = JSON.parse(before);
const previous = config.imports["@microspec/core"];
config.imports["@microspec/core"] = "jsr:@microspec/core@" + next;
const path = checkConfig(config, JSON.parse(await Deno.readTextFile("package.json")));
const manifest = JSON.stringify(config, null, 2) + "\n";
const run = async (cwd, ...args) => {
  const cmd = new Deno.Command(Deno.execPath(), { cwd, args, stdin: "null", stdout: "inherit", stderr: "inherit" });
  if (!(await cmd.output()).success) throw new Error(`deno ${args.join(" ")} failed`);
};

await Deno.mkdir(".8n8", { recursive: true });
const dir = await Deno.makeTempDir({ dir: ".8n8", prefix: "core-" });
try {
  await cp("vendor", dir + "/vendor", {
    recursive: true,
    filter: (src) => !src.endsWith("vendor/jsr.io/@microspec"),
  });
  await Deno.writeTextFile(dir + "/deno.json", manifest);
  await Deno.copyFile("package.json", dir + "/package.json");
  await run(dir, "install", "--no-lock", "--reload=jsr:@microspec/core");
  const count = await verifyCore(dir + "/" + path, true);
  console.log(`${previous} -> ${next} · ${count} files verified${dry ? " (dry run)" : ""}`);
  if (!dry) {
    if (await Deno.readTextFile("deno.json") !== before) throw new Error("deno.json changed during preparation");
    await Deno.rename("vendor", dir + "/previous");
    try {
      await Deno.rename(dir + "/vendor", "vendor");
      await Deno.rename(dir + "/deno.json", "deno.json");
    } catch (error) {
      await Deno.rename("vendor", dir + "/vendor").catch(() => {});
      await Deno.rename(dir + "/previous", "vendor");
      throw error;
    }
  }
} finally {
  await Deno.remove(dir, { recursive: true });
}
if (!dry) {
  await run(".", "task", "rtmap");
  await run(".", "task", "sw");
}
