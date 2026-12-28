# forms-core — the form engine shared by Drift and Airflow Design

Version: **2026-11-13.2** (forms-core 2)

**This folder in Drift is the master copy.** Airflow Design keeps a copy in its own `forms-core/` folder. Change it here
first (its own pull request on Drift), then copy the whole folder into Airflow and rebuild the bundle there.

## What's in it
- `types.ts` — the `.dform` file format: questions, pages, answers, answer files, CSV.
- `logic.ts` — show-if rules, jumps, endings, {piping}, calculations, repeat groups, "done right?" checks.
- `index.ts` — exports both.
- `forms-core.js` — `npm run forms-core:build` bundles `index.ts` into one plain script that sets `window.FormsCore`
  (for Airflow Design, which is one HTML file with no TypeScript). Built, not hand-edited.

## Rules
1. **Plain TypeScript only.** Nothing from Drift or Airflow is imported here (no React, no files, no settings).
2. **Old files keep opening.** Add fields; never rename or remove one. A form that uses anything new gets `core: 2`.
3. **Answer keys never change.** Airflow's saved answers, its sold-form PDF reader and the Parts Picker read them.

## forms-core 2 (added for Airflow Design's job forms)
| Part | What it does |
|---|---|
| `photo` question | Photos kept by the app (Drift: `<form> answers/photos/`; Airflow: this device). The web page says "add it in the app". |
| `group` question | Repeat group: one card per copy (run, damper, head). Count from an earlier answer (`countFrom`) or fixed (`min`), up to `max`. Answers saved flat as `<prefix><n><item id>` (e.g. `s1n`, `s1sz`). Item rules use `@id` for a sibling in the same copy. `{n}` in an item's wording = the copy number ("Photo: head {n} data plate"). |
| `check` on Yes/No | A "done right?" check. While any shown check is No, the pseudo question `::anycheck` is "No", so a what's-not-done box can show. |
| `either` | Required, but answering the other question counts too (type the model **or** add the data plate photo). |
| `keep` | Keep wording: another tool reads this label. |
| `buttons` | Show a multiple choice as a row of buttons. |
| Ops `>=`, `<=`, `answered, not` | At least, at most, is answered and is not. |
| `onePage` | All pages on one scroll as sections, one Submit. |
| `perSystem` | One copy of the answers per system; `shared` ids are typed once for every system. Answer files keep extra systems under `systems`. |
| `key` | The short name another app knows the form by (Airflow: `hvac`, `hsales`, `ins`, `isales`). |
