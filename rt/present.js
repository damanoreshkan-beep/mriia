import { html } from "htm/preact";
import { useState } from "preact/hooks";
import { useStore } from "@nanostores/preact";
import { start as mount } from "@microspec/core/runtime/index.js";
import { validateSpec } from "@microspec/core/runtime/validate.js";
import { A, Icon } from "@microspec/core/runtime/render-ctx.js";
import { Profile } from "@microspec/core/runtime/profile.js";
import { T } from "@microspec/core/runtime/i18n.js";
import { installMotion } from "./transitions.js";

function Account({ tab, page, S }) {
  const t = useStore(S.t), loc = useStore(S.locale), fav = useStore(S.fav);
  const [unavailable, setUnavailable] = useState(false);
  const target = page.shortcut && A.spec.tabs.find((item) => item.id === page.shortcut);
  const count = target && target.source === "fav" ? Object.keys(fav).length : null;
  const caption = page.caption[loc] || page.caption.en;
  return html`<div class="mr-account">
    <div class="mr-identity">
      <div class="mr-portrait" aria-hidden="true">
        ${unavailable ? Icon(A.spec.profile?.icon || tab.icon)
          : html`<img src="./icon.svg" width="72" height="72" alt="" onError=${() => setUnavailable(true)} />`}
      </div>
      <div class="mr-intro">
        <h1>${T(t, "title")}</h1>
        ${target
          ? html`<button type="button" data-shortcut=${target.id} onClick=${() => S.tab.set(target.id)}>
            <span>${caption}</span>${count !== null && html`<b>${count}</b>`}${Icon("lucide:arrow-up-right")}
          </button>`
          : html`<p>${caption}</p>`}
      </div>
    </div>
    <${Profile} tab=${tab} />
  </div>`;
}

function applyPage(id, page) {
  const root = document.documentElement.dataset;
  root.mrPage = id;
  root.mrLayout = page.layout;
  if (page.art) root.mrArt = page.art;
  else delete root.mrArt;
}

export function start(spec, options, screens, catalogue) {
  validateSpec(spec);
  const opts = typeof options === "function" ? { load: options } : options;
  const views = { ...opts?.views };
  const tabs = spec.tabs.map((tab) => {
    const page = screens[tab.id];
    const View = tab.type === "profile" ? Account : tab.type === "list" ? catalogue?.view : null;
    if (!View) return tab;
    const view = "mr:" + tab.id;
    views[view] = (props) => html`<${View} ...${props} tab=${tab} page=${page} />`;
    return { ...tab, type: "tool", view };
  });
  document.documentElement.dataset.mrApp = spec.id;
  const first = tabs[0].id;
  applyPage(first, screens[first]);
  const enter = installMotion();
  const search = catalogue && opts?.load && spec.tabs.some((tab) => tab.searchFetch);
  const load = search ? catalogue.load(opts.load) : opts?.load;
  mount({ ...spec, tabs }, { ...opts, load, views });
  const order = tabs.map((tab) => tab.id);
  A.S.tab.subscribe((id, previous) => {
    const page = screens[id] || screens[first];
    applyPage(id, page);
    enter(page, previous ? order.indexOf(id) - order.indexOf(previous) : 1);
  });
}
