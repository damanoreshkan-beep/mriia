import { html } from "htm/preact";
import { useState, useEffect } from "preact/hooks";
import { T } from "/_rt/i18n.js";
import { Panel } from "/_rt/ui.js";
import { gate } from "/_rt/gate.js";
import { shell, ERR } from "/_rt/shell.js";
import { Icon, LABEL } from "./ui.js";
import { Effect } from "/_rt/fx.js";
import { probe } from "./probe.js";

const GATE_SCENES = [
  { id: "liza", name: "Ліза", desc: "No push to main", steps: Array(86) },
  { id: "katia", name: "Катя", desc: "Power and Starlink", steps: Array(86) },
];

/** List the saved scenes the shell owns, with their step count, and run one. */
export function Scenes({ t, toast }) {
  const [scenes, setScenes] = useState(() => (gate ? GATE_SCENES : null));
  const [busy, setBusy] = useState("");

  const refresh = async () => {
    await Effect.runPromise(
      probe("scene.list", (v) => setScenes(v.scenes || v.list || []), () => setScenes([])),
    );
  };
  useEffect(() => { if (!gate) refresh(); }, []);

  const run = async (id) => {
    if (busy) return;
    setBusy(id);
    try { await shell.call("scene.run", { id }); toast?.(T(t, "scRan")); }
    catch (e) { toast?.(e?.code || e?.detail || ERR.failed); }
    finally { setBusy(""); }
  };

  const sc = scenes || [];

  return html`<div class="flex flex-col gap-[var(--ms-gap)] pt-1">
    <${Panel}>
      <div class="flex items-center gap-2 pb-1">
        ${Icon("lucide:clapperboard", "text-base text-primary shrink-0")}
        <span class="font-semibold text-sm min-w-0 flex-1 truncate">${T(t, "scTitle")}</span>
        <span data-scenes-count class=${`${LABEL} text-muted tabular-nums shrink-0`}>${sc.length}</span>
        <button data-scenes-sync aria-label=${T(t, "scSync")} class="btn btn-xs rounded-full btn-ghost shrink-0"
            disabled=${!!busy} onClick=${refresh}>${Icon("lucide:refresh-cw")}</button>
      </div>
      ${scenes && !sc.length ? html`<div data-scenes-empty class="py-2 text-sm text-muted">${T(t, "scNone")}</div>` : null}
      ${sc.map((s) => html`<div key=${s.id} data-scene=${s.id}
          class="flex items-center gap-3 py-2 border-b border-base-content/10 last:border-0">
        ${Icon("lucide:play-circle", "text-base text-muted shrink-0")}
        <div class="min-w-0 flex-1">
          <div class="text-sm truncate">${s.name || s.id}</div>
          ${s.desc ? html`<div class="text-xs text-muted truncate">${s.desc}</div>` : null}
          <div class=${`${LABEL} text-muted truncate`}>${(s.steps?.length ?? 0)} ${T(t, "scSteps")}</div>
        </div>
        <button data-scene-run=${s.id} class="btn btn-xs rounded-full btn-primary gap-1 shrink-0" disabled=${!!busy}
            onClick=${() => run(s.id)}>${Icon("lucide:play")}<span>${T(t, "scRun")}</span></button>
      </div>`)}
    <//>
  </div>`;
}
