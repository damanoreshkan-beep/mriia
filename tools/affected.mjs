import { APPS, RT, buildClosure, classifyAffected } from "@microspec/core/graph";

export function appGraph() {
  const sources = new Map();
  const read = (file) => {
    if (!sources.has(file)) {
      try {
        sources.set(file, Deno.readTextFileSync(file));
      } catch (error) {
        if (!(error instanceof Deno.errors.NotFound)) throw error;
        sources.set(file, null);
      }
    }
    return sources.get(file);
  };
  const ids = [...Deno.readDirSync(APPS)].filter((d) => d.isDirectory && read(`${APPS}/${d.name}/spec.json`) != null)
    .map((d) => d.name).sort();
  for (const id of ids) {
    for (const name of ["index.html", "e2e.spec.mjs"]) {
      if (!read(`${APPS}/${id}/${name}`)) throw new Error(`${id} needs ${name}`);
    }
  }
  let core, apps;
  return (changes) => {
    if (changes == null) return ids;
    core ??= buildClosure(RT + "index.js", read);
    apps ??= ids.map((id) => ({ id, closure: buildClosure(`${APPS}/${id}/index.html`, read) }));
    return classifyAffected(changes, apps, core);
  };
}

async function diff(args) {
  if (args.includes("--all")) return null;
  let input;
  if (args[0] === "--range") {
    const range = args[1];
    if (!range || range.startsWith("-")) throw new Error("Missing git range");
    const result = await new Deno.Command("git", { args: ["diff", "--name-only", range, "--"], stderr: "inherit" }).output();
    if (!result.success) throw new Error("Cannot determine changed files");
    input = new TextDecoder().decode(result.stdout);
  } else {
    input = await new Response(Deno.stdin.readable).text();
  }
  return input.split(/\r?\n/).filter(Boolean);
}

if (import.meta.main) {
  const affected = appGraph();
  console.log(JSON.stringify(affected(await diff(Deno.args))));
}
