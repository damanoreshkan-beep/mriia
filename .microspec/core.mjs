const [tool, ...rest] = Deno.args;
if (!tool) { console.error("usage: core.mjs <tool> [args]"); Deno.exit(2); }
const spec = import.meta.resolve(`@microspec/core/${tool}`);
const out = await new Deno.Command(Deno.execPath(), { args: ["run", "--no-lock", "-A", spec, ...rest], stdin: "inherit", stdout: "inherit", stderr: "inherit" }).output();
if (out.success && tool === "build") await Deno.copyFile("THIRD_PARTY_NOTICES.txt", "dist/THIRD_PARTY_NOTICES.txt");
Deno.exit(out.code);
