---
date: 2026-11-11
type: Reference
area: Apps
tags: [drift, grammar, wordly]
status: active
---

# Grammar in Drift (Wordly, built in)

Wordly was the owner's own grammar app: a Python engine, a small local server, and a demo notes page. Drift now has the
whole thing inside it, rewritten in TypeScript, so there is no Python and no server to start. Your text never leaves
the computer.

## Turn it on
Settings > Grammar > **Check my writing**, or press **Ctrl+Alt+G** (first press turns it on and opens the panel).
It is off by default, and none of it loads until it is on.

## What it does
- **Underlines as you type** in notes (.md), text files (.txt) and docs (.ddoc): red = correctness, blue = clarity,
  pink = engagement, green = delivery. Click one for the card: the fix, why, Dismiss, Ignore rule, add to Dictionary.
  Alt+↓ / Alt+↑ move between suggestions while the card is open; Esc closes it.
- **Side panel** (Ctrl+Alt+G): overall score and grade, four bars, reading level, tone (with the words that earned it),
  the list of suggestions, and Rewrite.
- **Rewrite**: Concise, Formal, Casual, Confident, Simplify, Friendly, plus Corrected (all the safe fixes at once).
  Works on the selection, or the whole page. "Use this" changes only the words that differ, as one undo step.
- **Fix spoken punctuation**: select dictated text; "period", "comma", "new paragraph" become the marks.
- **Settings > Grammar**: on/off, US or UK spelling, formality, which kinds of checks run, your dictionary, and the
  rules you turned off. The dictionary and turned-off rules are saved in `.drift/grammar.json` in the notes folder.
- A chip in the bottom bar shows the score and how many suggestions the open file has.

In notes, markdown is left alone: front matter, code, links, `[[page links]]`, #tags, math, list and heading marks.
A list item may start with a small letter.

## Where the code is
- `src/grammar/engine/` — the engine. Plain TypeScript, nothing from the app, so it runs in a background worker.
  `rules.ts` (38 rule families, same order as Wordly), `spell.ts`, `scoring.ts`, `tone.ts`, `rewrite.ts`, `voice.ts`,
  `tokenizer.ts`, `lexicons.ts` (word lists, generated, don't edit by hand).
- `src/grammar/en.json.gz` — the 160,000-word list (650 kB, fetched only when Grammar is on; never part of a bundle).
- `src/grammar/worker.ts` + `client.ts` — the background worker and how the app talks to it.
- `src/grammar/controller.ts` — tracks open editors, runs checks 450 ms after typing stops, holds what the UI shows.
- `src/grammar/cm.ts` (notes, text files) and `pm.ts` (docs) — underlines inside the two editors.
- `src/grammar/GrammarUI.tsx` (card, panel, chip), `GrammarSettings.tsx`, `grammar.css`, `user.ts` (dictionary file),
  `markdown.ts` (what to skip in notes).

## Tests
`npm run test:grammar` — Wordly's own tests (ported), the same answers as the original Python engine on 197 sample
texts (`scripts/grammar/golden.json`, about 1,400 findings plus scores, tone and reading level), and Drift's own
checks (markdown safety, rewrites, speed).

To rebuild the word lists or the test answers from Wordly's Python source:
```
copy the Wordly folder somewhere, then:
python scripts/grammar/wordly-fixes.py <copy>
set PYTHONPATH=<copy>;<folder with pyspellchecker>
python scripts/grammar/lexicons.py     # writes src/grammar/engine/lexicons.ts
python scripts/grammar/golden.py       # writes scripts/grammar/golden.json
```

## What is different from Wordly, on purpose
Everything else gives the same answer as Wordly. These were bugs or false alarms (each one is in
`scripts/grammar/wordly-fixes.py`, numbered the same way):

1. The "There is… / It is…" check crashed every time, so it never showed. It works now.
2. "we'll" was flagged as missing an apostrophe.
3. Every "may", "march" and "polish" was flagged for a capital letter. Now only next to a date word (in may, may 5).
4. "an HVAC unit", "an SOP": a / an leaves ALL-CAPS words alone.
5. "Missing space after a period" fired on `notes.md`, `p.m.`, `U.S.`, `Node.js`. Now only on "word.Next".
6. "Did he go", "let it run", "make it work" were flagged as subject/verb errors.
7. ALL-CAPS and missing-apostrophe checks skip words in your dictionary.
8. The Simplify button sent a mode the engine didn't know, so it did nothing.
9. The dialect showed as EN-US in messages.
10. "3 p.m. in the shop" was split into two sentences (a.m., p.m., U.S., Ph.D. are abbreviations now).
11. "I do" was flagged as a subject/verb error.
12. A "fix" identical to the text is no longer offered.
13. "A number of" offered itself as the fix.
14. "peace of mind" was flagged as a wrong word.
15. "more water", "most interest" were flagged as double comparatives. Now only real ones (more better).
16. "Maybe we should", "everyday use" were flagged as wrong. The check is narrower now.
17. The comma-splice fix replaced the words after the comma (deleting them). It only swaps the comma now.
18. Comma splice needs a full clause before the comma ("However, we need…" is fine).
19. Noun-heavy phrasing keeps the tense ("made a decision" → "decided").
20. "all", "every", "none" are no longer "absolute claims".
21. "has an understanding": the pattern never matched "an".
22. `its'` never matched.
23. "a lot of parts" became "many of parts" in Formal.

Rewrite also works differently underneath: Wordly replaced the whole text and its tidy-up step broke things like
"e.g." → "e. g." and would have flattened markdown. Drift rewrites one line of prose at a time, never touches
protected parts, and hands back small edits.

## Drift's own layer (the "extras" option)
`src/grammar/engine/extras.ts` runs after Wordly's rules. It is always on inside Drift and off in the comparison with
Wordly, so the copy of Wordly's rules stays a copy. It does three things:

1. **Takes back findings Wordly gets wrong:** "plan on going"; an acronym that owns something ("the HVAC's filter",
   only "two HVAC's" / "the HVAC's are" is flagged); a space before `.NET`, `:)`, `...`, `![picture]`; `:)` and `a)` list
   marks as "unmatched brackets"; acronyms the dictionary doesn't know as "all caps"; and **names**: a capitalized word
   the dictionary doesn't know is left alone mid-sentence unless a very common word is one letter away ("Recieved" is
   still caught, "Zorie" and "Lennox" are not). At the start of a sentence it is left alone when the same word shows
   up mid-sentence elsewhere on the page. "Everything" flags them all.
2. **Adds checks:** verb forms ("didn't went", "going to replaced", "have ran", "I seen"), a plural subject with a
   singular verb at the start of a clause ("The parts is"), "Me and him went" / "with Tanner and I", 30 mixed-up phrases
   ("suppose to", "mute point", "on accident"), doubled commas, and comma splices with he / she / it verbs (", it needs").
3. **Bigger phrase lists** (`lexicons-extra.ts`, built by `scripts/grammar/wordlists.mjs`): 609 clichés, 38
   plain-language swaps, 11 hedges. Phrases of two or more words only; single words flag far too much.

Also new on top of Wordly:
- **How much to flag** (Settings > Grammar, `grammarLevel`): Light = clear mistakes only; Standard (default) = mistakes plus
  plain-writing advice; Everything = every check. The lists are `PICKY` and `UNSURE` in `controller.ts`.
- **Don't check this page** (panel footer) and **Dismiss that sticks**: both saved in `.drift/grammar.json` (`skip`,
  `dismissed`, newest 150 per page and 300 pages). A dismissal comes back when those words change. A renamed page
  starts fresh.
- **Word packs** (`packs.ts`): the HVAC pack adds 163 trade words, short forms and brand names. Pasting a list into the
  dictionary box adds every word in it.
- **Reading level by five formulas** (Flesch-Kincaid, Gunning fog, SMOG, Coleman-Liau, ARI); the panel shows the average,
  the tooltip each one.
- List items and table cells in docs, and `a)` list lines in notes, may start with a small letter.

## Rewrite in the panel
Rewrite follows fixed rules (Wordly's), so each style only changes certain words and phrases. The panel says so: a
short hint before the first press, a tooltip on each style naming what it looks for (`MODES` in `GrammarUI.tsx`), a
preview of the text with the changes marked in place, plain names for each result ("Shorter", "Simpler words"),
**Use this** / **Cancel**, and when nothing matches, which words that style looks for. Nothing changes until Use this.
A Claude-written rewrite is not built (waiting on the owner).

## Faster to use
- **Fix common typos as I type** (`grammarAutocorrect`, off by default; `engine/autocorrect.ts` = the list and rules,
  `autocorrect.ts` = the setting and your dictionary). About 190 slips with one right answer (teh, recieve, dont…), a
  lone "i", and two capitals ("THe"). Real words (wont, cant, its), short forms and units (IDs, GHz) and anything in
  your dictionary are left alone, and so are code, links and properties in notes. It is its own undo step: one Ctrl+Z
  right after puts your typing back. Hooked into notes (`EditorView.inputHandler` in `cm.ts`) and docs
  (`handleTextInput` in `pm.ts`).
- **Ctrl+.** opens the suggestion at the cursor, or the next one after it. A card opened this way takes **Enter** or
  **Tab** for the first suggestion (a card you clicked open does not, so Enter still means a new line).
- **Right-click an underline:** the fixes, Add to dictionary and Dismiss sit at the top of Drift's own menu
  (`menuFor` in `controller.ts`; `editorMenu` in App.tsx asks for them through `window.driftGrammarMenu`).
- **Fix the N sure ones** (panel): every fix with one right answer in one go, one Ctrl+Z to undo (`isSure`, `fixSure`).
- **Wrong?** on a card hides the suggestion and adds a line to `.drift/grammar-feedback.md` (rule, the words, what it
  suggested). Nothing is sent anywhere; hand the file to Claude to get rules fixed.

## The small text boxes
`src/grammar/boxes.ts` checks whichever text box has the cursor: the quick note, the Inbox jot box on Home, the pinned
quick-note window, doc comments, form questions and long answers, the notes box on a calendar event. A text box can't
show underlines itself, so a see-through copy of its text sits exactly on top of it and carries them (`.gr-boxlayer`).
Click an underlined word for the card; the panel, Rewrite and "Fix the sure ones" work on the box too. Fixes are typed
in the way a person would type them, so the box's own Ctrl+Z works. None of those boxes' own code changed.
- Left out: share codes, text on a drawing, the terminal, and any box (or its parent) marked `data-nogrammar`.
- A box is not a page: nothing about it is saved in `.drift/grammar.json`; a dismissal lasts until the cursor leaves.
- The pinned quick-note window is its own small window, so `Sticky.tsx` mounts the Grammar layer itself (lazy, only
  when Grammar is on).
- Typo autocorrect is for notes and docs only, not these boxes.

## Harper, the optional deeper check
Settings > Grammar > **Deeper check (Harper)** (`grammarHarper`, off by default). Harper is an open-source grammar
engine from Automattic (Apache-2.0, the `harper.js` package, used unchanged) with about 900 checks. Like Wordly it runs
only on this computer.

- **How it loads:** it is a 20 MB WebAssembly file (`harper_wasm_slim_bg.wasm`, shipped with the app, about 8 MB in the
  installer). Nothing of it is fetched or started until the switch is on. It lives in the Grammar worker
  (`src/grammar/harper.ts`); the first check returns Wordly's answer at once, Harper loads behind it (a few seconds),
  then the open pages are checked again. The panel shows "+ Harper", "Harper loading…" or "Harper couldn't start".
- **Who does what:** Wordly keeps spelling (it knows the dictionary, the word packs and names), the scores and the
  rewrites. Harper only **adds** findings where Wordly found nothing (`pickHarper`), outside protected text
  (code, links, tags, front matter). Its findings carry a "Harper" badge and rule ids like `HARPER_Discuss`, so
  Dismiss and Ignore rule work the same way. They count toward the scores.
- **Kept quiet:** 34 Harper rules are off (`OFF` in `harper.ts`): the ones Wordly already has (spelling, capitals at
  the start of a sentence, long sentences, spaces, repeated words, a / an), ones that nag in notes (title case in
  headings, Oxford comma, dashes, `6"` as an unclosed quote), and ones that were wrong too often on a sweep of real
  documents ("plugin" → "plug in", "word lists" → "wordlists"). Harper's style advice only shows on "Everything".
- **Needs:** `script-src 'self' 'wasm-unsafe-eval'` in the app's content-security policy (`tauri.conf.json`). That lets
  the app compile WebAssembly it ships itself; it does not allow `eval` or scripts from anywhere else. And
  `worker: { format: 'es' }` in `vite.config.ts`.
- **If it can't start** (old webview, no background worker), Grammar carries on with Wordly alone.
- Tests: section 5 of `npm run test:grammar` runs the real engine (skipped when `harper.js` isn't installed).

## Not brought over (yet)
- **Wordly's own dictation** (Whisper inside the app). Updraft already types into Drift. Waiting on the owner's call.
- **Check in any Windows app** (Wordly's hotkey agent). Needs a new exception to "Drift only touches the notes folder".
  Waiting on the owner's call.
- The local web server and browser SDK: not needed, Drift is the app.
- The Audience setting: it did nothing in Wordly.

## Licenses
Engine: The owner's own (Wordly). Word list: from pyspellchecker (MIT, Tyler Barrus), unchanged.
Extra phrase lists (all MIT, phrases copied as data, credit in `lexicons-extra.ts`): cliches 1.0.6 (Bruce Thomas),
retext-simplify 8.0.0 and hedges 2.0.1 (Titus Wormer).
Harper: `harper.js` 3.0.0, Apache-2.0, (c) Automattic / Elijah Potter, https://github.com/Automattic/harper. Used as
published; its license file ships inside the package.
