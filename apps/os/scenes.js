import { html } from "htm/preact";
import { useState, useEffect } from "preact/hooks";
import { T } from "/_rt/i18n.js";
import { Panel } from "/_rt/ui.js";
import { gate } from "/_rt/gate.js";
import { shell, ERR } from "/_rt/shell.js";
import { Icon, LABEL } from "./ui.js";
import { Effect } from "/_rt/fx.js";
import { probe, offered } from "./probe.js";

const GATE_SCENES = [
  { id: "wake", steps: [{}, {}, {}] },
  { id: "flash", steps: [{}] },
];
const GATE_TRIGGERS = [{ beacon: "CALL", scene: "wake" }];

/** Map and run the saved scenes the shell owns: list, run, drop, and bind a beacon to a scene. */
export function Scenes({ t, toast }) {
  const [scenes, setScenes] = useState(() => (gate ? GATE_SCENES : null));
  const [triggers, setTriggers] = useState(() => (gate ? GATE_TRIGGERS : null));
  const [beacon, setBeacon] = useState("CALL");
  const [busy, setBusy] = useState(false);

  const cap = shell.has("scene.list");

  const refresh = async () => {
    await Effect.runPromise(Effect.all([
      offered("scene.list", probe("scene.list", (v) => setScenes(v.scenes || v.list || []), () => setScenes([]))),
      offered("trigger.list", probe("trigger.list", (v) => setTriggers(v.triggers || v.list || []), () => setTriggers([]))),
    ], { discard: true }));
  };
  useEffect(() => { if (!gate) refresh(); }, []);

  const run = async (id) => {
    if (busy || !shell.has("scene.run")) return;
    setBusy(true);
    try { await shell.call("scene.run", { id }); toast?.(T(t, "scRan")); }
    catch (e) { toast?.(e?.code || e?.detail || ERR.failed); }
    finally { setBusy(false); }
  };
  const drop = async (id) => {
    if (busy || !shell.has("scene.drop")) return;
    setBusy(true);
    try { await shell.call("scene.drop", { id }); await refresh(); }
    catch (e) { toast?.(e?.code || e?.detail || ERR.failed); }
    finally { setBusy(false); }
  };
  const dropTrig = async (b) => {
    if (busy || !shell.has("trigger.drop")) return;
    setBusy(true);
    try { await shell.call("trigger.drop", { beacon: b }); await refresh(); }
    catch (e) { toast?.(e?.code || e?.detail || ERR.failed); }
    finally { setBusy(false); }
  };
  const setTrig = async (scene) => {
    const b = beacon.trim();
    if (busy || !b || !shell.has("trigger.set")) return;
    setBusy(true);
    try { await shell.call("trigger.set", { beacon: b, scene }); await refresh(); toast?.(T(t, "trSetDone")); }
    catch (e) { toast?.(e?.code || e?.detail || ERR.failed); }
    finally { setBusy(false); }
  };

  const sc = scenes || [];
  const tr = triggers || [];

  return html`<div class="flex flex-col gap-[var(--ms-gap)] pt-1">
    <${Panel}>
      <div class="flex items-center gap-2 pb-1">
        ${Icon("lucide:clapperboard", "text-base text-primary shrink-0")}
        <span class="font-semibold text-sm min-w-0 flex-1 truncate">${T(t, "scTitle")}</span>
        <span data-scenes-count class=${`${LABEL} text-muted tabular-nums shrink-0`}>${sc.length}</span>
      </div>
      ${!cap && !gate ? html`<div data-scenes-cap class="py-2 text-sm text-muted">${T(t, "scNeedsApp")}</div>`
        : !sc.length ? html`<div data-scenes-empty class="py-2 text-sm text-muted">${T(t, "scNone")}</div>` : null}
      ${sc.map((s) => html`<div key=${s.id} data-scene=${s.id}
          class="flex items-center gap-3 py-2 border-b border-base-content/10 last:border-0">
        ${Icon("lucide:play-circle", "text-base text-muted shrink-0")}
        <div class="min-w-0 flex-1">
          <div class="text-sm truncate">${s.id}</div>
          <div class=${`${LABEL} text-muted truncate`}>${(s.steps?.length ?? 0)} ${T(t, "scSteps")}</div>
        </div>
        <button data-scene-run=${s.id} class="btn btn-xs rounded-full btn-primary gap-1 shrink-0" disabled=${busy || !shell.has("scene.run")}
            onClick=${() => run(s.id)}>${Icon("lucide:play")}<span>${T(t, "scRun")}</span></button>
        <button data-scene-drop=${s.id} aria-label=${T(t, "scDrop")} class="btn btn-xs rounded-full btn-ghost shrink-0" disabled=${busy || !shell.has("scene.drop")}
            onClick=${() => drop(s.id)}>${Icon("lucide:trash-2")}</button>
      </div>`)}
    <//>

    <${Panel}>
      <div class="flex items-center gap-2 pb-1">
        ${Icon("lucide:bell-ring", "text-base text-primary shrink-0")}
        <span class="font-semibold text-sm min-w-0 flex-1 truncate">${T(t, "trTitle")}</span>
        <span data-triggers-count class=${`${LABEL} text-muted tabular-nums shrink-0`}>${tr.length}</span>
      </div>
      ${!tr.length ? html`<div data-triggers-empty class="py-2 text-sm text-muted">${T(t, "trNone")}</div>` : null}
      ${tr.map((g) => html`<div key=${g.beacon} data-trigger=${g.beacon}
          class="flex items-center gap-3 py-2 border-b border-base-content/10 last:border-0">
        ${Icon("lucide:arrow-right", "text-base text-muted shrink-0")}
        <div class="min-w-0 flex-1">
          <div class="text-sm truncate">${g.beacon} → ${g.scene}</div>
        </div>
        <button data-trigger-drop=${g.beacon} aria-label=${T(t, "trDrop")} class="btn btn-xs rounded-full btn-ghost shrink-0" disabled=${busy || !shell.has("trigger.drop")}
            onClick=${() => dropTrig(g.beacon)}>${Icon("lucide:x")}</button>
      </div>`)}

      <div class="flex items-center gap-2 pt-3">
        ${Icon("lucide:radio-receiver", "text-base text-muted shrink-0")}
        <textarea rows="1" data-line data-trigger-beacon enterkeyhint="done" value=${beacon}
            aria-label=${T(t, "trBeacon")} onInput=${(e) => setBeacon(e.currentTarget.value)}
            class="textarea textarea-xs flex-1 min-w-0 rounded-2xl resize-none" />
      </div>
      <div class=${`pt-1 ${LABEL} text-muted`}>${T(t, "trPickScene")}</div>
      <div data-trigger-form class="flex flex-wrap gap-1.5 pt-1">
        ${sc.map((s) => html`<button key=${s.id} data-trigger-set=${s.id} class="btn btn-xs rounded-full btn-outline gap-1"
            disabled=${busy || !beacon.trim() || !shell.has("trigger.set")} onClick=${() => setTrig(s.id)}>
          ${Icon("lucide:link")}<span>${s.id}</span></button>`)}
      </div>
    <//>
  </div>`;
}
