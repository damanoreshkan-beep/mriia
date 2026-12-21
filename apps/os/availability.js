import { html } from "htm/preact";
import { T } from "/_rt/i18n.js";
import { ERR } from "/_rt/shell.js";
import { DeviceIntro } from "/_rt/device-art.js";
import { Icon } from "./ui.js";

export function Availability({ t, S, why, title, caption, kind, icon }) {
  return html`<section class="os-availability">
    <${DeviceIntro} kind=${kind} icon=${icon} title=${T(t, title)} status=${T(t, why === ERR.staleBridge ? "stStale" : "stNone")}>
      <p class="text-muted">${T(t, caption)}</p>
      <button class="btn btn-primary rounded-full w-full" type="button" onClick=${() => S.tab.set("me")}>
        ${Icon("lucide:smartphone")}${T(t, "appOptions")}
      </button>
    <//>
  </section>`;
}
