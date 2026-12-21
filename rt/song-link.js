import { html } from "htm/preact";
import { T } from "@microspec/core/runtime/i18n.js";

/** Link entry shared by the song player and remix editor. */
export function SongLink({ t, input, link, busy, paste, find, onInput }) {
  const submit = (e) => {
    e.preventDefault();
    input.current?.blur();
    if (link.trim() && busy !== "meta") find(link);
  };
  return html`<form class="mr-song-link flex flex-col gap-2" onSubmit=${submit}>
    <div class="flex flex-wrap items-center justify-between gap-x-2">
      <label for="song-link" class="font-semibold">${T(t, "link")}</label>
      <button type="button" data-paste aria-label=${T(t, "aPaste")} onClick=${paste}
        class="btn btn-ghost gap-2 px-2 text-primary">
        <iconify-icon icon="lucide:clipboard-paste" aria-hidden="true"></iconify-icon>
        ${T(t, "pasteLabel")}
      </button>
    </div>
    <div class="flex items-center gap-2">
      <textarea id="song-link" rows="1" data-line ref=${input} data-link inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go"
        class="input input-bordered sf-inset min-w-0 flex-1 text-base" placeholder=${T(t, "linkPlaceholder")} value=${link} onInput=${onInput}></textarea>
      <button type="submit" data-find aria-label=${T(t, "aFind")} disabled=${!link.trim() || busy === "meta"}
        class="btn btn-primary btn-circle shrink-0 w-[var(--ms-ctl)] h-[var(--ms-ctl)] min-h-0 sf-e3">
        <iconify-icon icon="lucide:search" class="text-[length:var(--ms-icon)]" aria-hidden="true"></iconify-icon>
      </button>
    </div>
  </form>`;
}
