# Screen composition

The core reads `spec.json` for data, actions and navigation. The product reads `screens.json` for the presentation of each tab. Every key is a tab ID. Keep the IDs stable so saved links and account shortcuts still work.

Run `deno task screens` after creating an app. It writes the first `screens.json` from the tab definitions and the Ukrainian and English dictionaries. It preserves an existing screen file, updates the imports in `index.html` and links `screen.css` when present. Add a matching entry yourself when adding a tab to an existing app.

```json
{
  "feed": {
    "layout": "books",
    "title": { "uk": "Книжки", "en": "Books" },
    "art": "jacket",
    "image": "cover"
  },
  "saved": {
    "layout": "saved",
    "title": { "uk": "Моя полиця", "en": "My shelf" },
    "art": "jacket",
    "image": "cover",
    "emptyTo": "feed"
  },
  "me": {
    "layout": "profile",
    "caption": { "uk": "Моя полиця", "en": "My shelf" },
    "shortcut": "saved"
  }
}
```

| Tab | Required settings | Optional settings |
| --- | --- | --- |
| List | `layout`, bilingual `title`, `art` | `image` names an item field. `controls` lists existing select, segment or toggle filter keys in display order. `emptyTo` links to another tab. |
| Live list | Same as any list | `streamKey` identifies an item while the reader pauses the stream. `updated` displays the time. `note` accepts Ukrainian and English text. `fullName` includes the subtitle in the name. |
| Currency list | `art` set to `ticker`. In `spec.json`, `card.lead` names the field holding the currency code and `card.trailing` names a separate numeric rate field. | Set `currency` to `true` for localized currency names and rates with four decimal places. Search and the letter keyboard match the displayed name, original title and code. |
| Profile | `layout` set to `profile` and bilingual `caption` | `shortcut` links to a tab and shows a saved count for a favorites source. |
| Tool or converter | `layout` | Choose `motion` for the entrance if the default for this layout is unsuitable. Scope local CSS with `html[data-mr-page="…"]`. |

The `motion` field accepts `scale` for a focal element, `rise` for content, `slide` for directional navigation or `fade` for a live scene. For example, `"radar": {"layout":"device","motion":"fade"}` leaves the radar geometry fixed. The layout defaults are in `rt/transition-plan.js`. Lists and profiles own their transitions. The Store follows the finger while dragging. Lite and reduced motion keep direct controls and skip the extra movement. Use `?__anim=1` on a test host to exercise motion.

Use `jacket`, `portrait`, `poster`, `thumbnail`, `mark`, `icon`, `rank` or `initial` for a card. Use `columns` for table definitions and `ticker` for a card with `lead` and `trailing`. The layout name supplies the root `data-mr-layout` selector. All layouts and supported keys are defined in `tools/screens.mjs`.

Currency names come from `Intl.DisplayNames` for the current locale. If the device cannot resolve a code, the list keeps the original title. Formatting preserves the unit and the source values used by the converter.

`rt/present.js` connects the existing core profile and tool views. `rt/catalogue.js` provides a searchable list and a switch to the core honeycomb. Lite uses the shared setting under Appearance. It avoids fetching decorative list images and retains the list actions.

Run `deno task prepare` to refresh the import map and offline shell, check the contract and build the release. `deno task affected --range origin/main...HEAD` follows imports from the HTML entry for each app. Run it on committed revisions. The CI workflow uses the same graph with paths on standard input.
