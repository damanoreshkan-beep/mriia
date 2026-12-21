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
| Profile | `layout` set to `profile` and bilingual `caption` | `shortcut` links to a tab and shows a saved count for a favorites source. |
| Tool or converter | `layout` | The existing view handles its interactive surface. Scope local CSS with `html[data-mr-page="…"]`. |

Use `jacket`, `portrait`, `poster`, `thumbnail`, `mark`, `icon`, `rank` or `initial` for a card. Use `columns` for table definitions and `ticker` for a card with `lead` and `trailing`. The layout name supplies the root `data-mr-layout` selector. All layouts and supported keys are defined in `tools/screens.mjs`.

`rt/present.js` connects the existing core profile and tool views. `rt/catalogue.js` provides a searchable list and a switch to the core honeycomb. Lite uses the shared setting under Appearance. It avoids fetching decorative list images and retains the list actions.

Run `deno task prepare` to refresh the import map and offline shell, check the contract and build the release. `deno task affected --range origin/main...HEAD` follows imports from the HTML entry for each app. Run it on committed revisions. The CI workflow uses the same graph with paths on standard input.
