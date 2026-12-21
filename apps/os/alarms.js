import { html } from "htm/preact";
import { useState, useEffect } from "preact/hooks";
import { useStore } from "@nanostores/preact";
import { T } from "/_rt/i18n.js";
import { Availability } from "./availability.js";
import { Panel, Segmented } from "/_rt/ui.js";
import { shell } from "/_rt/shell.js";
import { Icon } from "./ui.js";
import { Effect } from "/_rt/fx.js";
import { tried } from "./probe.js";

const MINUTES = [1, 5, 15, 60];

export function alarms({ S, t, toast }) {
  const loc = useStore(S.locale);
  const [list, setList] = useState(null);
  const [failed, setFailed] = useState(false);
  const [mins, setMins] = useState(5);
  const [busy, setBusy] = useState(false);
  const why = shell.whyCapability("alarm");

  const refresh = async () => {
    if (why) { setList([]); return; }
    try {
      const r = await shell.call("alarm.list", {});
      setList([...(r.alarms || [])].sort((a, b) => a.at - b.at));
      setFailed(false);
    } catch { setFailed(true); }
  };
  useEffect(() => { refresh(); }, []);

  const schedule = async () => {
    if (busy || why) return;
    setBusy(true);
    const arm = tried(() => { const at = Date.now() + mins * 60_000; return shell.call("alarm.set", { id: `os-${at}`, at, title: T(t, "probeAlarmTitle"), body: T(t, "probeAlarmBody") }); });
    await Effect.runPromise(arm.pipe(
      Effect.flatMap((r) => Effect.try({ try: () => toast?.(r.exact ? T(t, "alExact") : T(t, "alInexact")), catch: (e) => e })),
      Effect.andThen(tried(() => refresh())),
      Effect.catch((e) => Effect.sync(() => toast?.(e?.code || T(t, "alFailed")))),
      Effect.ensuring(Effect.sync(() => setBusy(false))),
    ));
  };

  const drop = async (id) => {
    try { await shell.call("alarm.cancel", { id }); await refresh(); } catch { toast?.(T(t, "alFailed")); }
  };

  if (why) return html`<div data-alarms data-blocked="1" data-alarm-blocked>
    <${Availability} S=${S} t=${t} why=${why} title="tabAlarms" caption="alarmScope" kind="dial" icon="lucide:alarm-clock" />
  </div>`;
  return html`<div data-alarms data-blocked="0" data-mins=${mins} class="flex flex-col gap-[var(--ms-gap)] pt-1">
    <h1 class="os-heading">${T(t, "tabAlarms")}</h1>
    <${Panel} title=${T(t, "alNew")}>
      <${Segmented} attr="data-min" label=${T(t, "alNew")} value=${mins} onChange=${setMins}
        items=${MINUTES.map((m) => ({ id: m, label: `${m} ${T(t, "alMin")}` }))} />
      <button id="al-set" class="btn btn-sm btn-primary rounded-full w-full gap-2" disabled=${busy} onClick=${schedule}>
        ${Icon("lucide:alarm-clock-plus")}<span>${T(t, "alSet")}</span>
      </button>
    <//>

    <${Panel} title=${T(t, "alPending")}>
      ${failed ? html`<button type="button" class="btn btn-ghost w-full" onClick=${refresh}>${T(t, "alRetry")}</button>`
        : list === null ? null
        : list.length === 0 ? html`<div data-alarm-empty class="py-3 text-sm text-muted">${T(t, "alNone")}</div>`
        : list.map((a) => html`<div key=${a.id} data-alarm=${a.id} class="flex items-center gap-3 py-2.5 border-b border-base-content/10 last:border-0">
            <time class="os-clock" dateTime=${new Date(a.at).toISOString()}>${new Date(a.at).toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" })}</time>
            <div class="min-w-0 flex-1">
              <div class="text-sm truncate">${a.title}</div>
              <div class="text-sm text-muted">${new Date(a.at).toLocaleDateString(loc, { day: "numeric", month: "short" })}</div>
            </div>
            <button class="btn btn-sm btn-circle btn-ghost shrink-0" data-drop=${a.id}
                aria-label=${`${T(t, "alDrop")} ${a.title}`} onClick=${() => drop(a.id)}>
              ${Icon("lucide:x", "text-base")}
            </button>
          </div>`)}
    <//>
  </div>`;
}
