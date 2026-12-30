# Drift: rules for coding agents

Drift is the owner's note app: markdown notes, Notepad (.txt), Word-style docs (.ddoc + .docx export), a quick-note
Inbox, whiteboards, tables, grammar, live sharing and plugins (Updraft, Tagged, AI apps). Dec 21, 2026: trimmed to one solid
notes app; the add-ons (Typing Coach, Word Storm, Books, Reading, Code, Terminal, Diagrams, Google / Microsoft,
sticky window, Finish as you type, example library) are gone. Forms, Galaxy and Publish to the web came back the same day (the owner wanted them). Don't bring them back without the owner asking. Tauri 2 (Rust) + React + TypeScript + Vite.

## The owner
The owner isn't a developer. Plain words, lead with the answer, keep it short, give a clear pick. Open the pull request, wait for the
check, and merge once it passes. Ask before deleting, moving or overwriting anything outside the change you were asked to make.
The repo is public: write "the owner", never a name, and keep addresses, keys and personal paths out.

## Rules that don't bend
1. **Lightning fast first.** Startup, opening a note and typing must never get slower. Heavy parts (doc editor,
   Word import/export, canvas) load only when used (`lazy()` / dynamic `import()`). Check bundle size in the
   `vite build` output: the main `index-*.js` must stay under 650 kB.
2. **Notes are plain files the user owns.** Everything lives in the notes folder (default `Documents\Drift`).
   No database, no lock-in. `.md` and `.txt` stay readable by Obsidian and Notepad.
3. **Never overwrite or delete by surprise.** New files get a free name (`freeName`). Deleting goes to the
   Recycle Bin (`trash` crate) after a confirm box. Opening a `.docx` makes a `.ddoc` copy; the Word file is untouched.
   **Named exception:** Version history's housekeeping (`history::prune` in `src-tauri/src/history.rs`) removes old copies for good,
   without the Recycle Bin. It only acts on copy-named regular files inside `<notes folder>/.drift/history` (checked after
   canonicalizing, never through a shortcut) and always keeps the newest copy of each page. Nothing else may remove files that way.
4. **The Rust side only touches the notes folder** (`resolve()` refuses anything else), plus files the owner picked
   himself in an Open or Save box this session (`Picked` list, for Notepad-style editing in place). The plugin
   caller only talks to 127.0.0.1.
   (The first five exceptions, terminal, Google / Microsoft, book catalogs, Code view and draw.io, were cut on Dec 21, 2026.)
   **Sixth exception:** `src-tauri/src/spaces.rs` (workspaces): a path `Spaces/<name>/...` goes to that workspace's own folder. A folder only gets on the list
   when Drift makes it (`space_make`, in `Drift workspaces`) or the owner picks it in a folder box (`space_pick`; never a drive root or the whole user folder).
   **Seventh exception:** `src-tauri/src/hub.rs` listens on the network (port 47230+) only while a workspace is shared from this computer (Enable sync > This computer),
   only answers to its key, only for those workspaces' rooms, and keeps its data in the app's local folder (`Drift/shared`), never anywhere else.
   **Eighth exception:** `src-tauri/src/voice.rs` (Read aloud, desktop only) downloads the Kokoro voice (onnx-community/Kokoro-82M-v1.0-ONNX: the q8 model,
   tokenizer / config and four US voice files, the fixed `FILES` list) only when the owner clicks "Get the voice" (Settings > Editor > Read aloud), only from Hugging Face's
   own hosts (`allowed()`: huggingface.co, hf.co and their subdomains; redirects checked one by one; a size cap per file; every file after the first from the commit
   the first came from; the voice files checked by SHA-256), into `<app local data>/voice` (never the notes folder). Nothing listens on a port: `voice_file` hands
   the page one file from that list by name. Remove (after a confirm box, refused while a download runs) and a new download delete only `<app local data>/voice`, for good: Drift's own download, never the notes folder. The voice runs in a Web Worker whose fetch only reaches the app's own files; transformers.js has remote models off.
   **Ninth exception:** `src-tauri/src/aiapps.rs` (Settings > Connections > AI apps, desktop only). Only when the owner clicks Connect / Disconnect: copies the connector Drift ships
   (read by Rust from the app's own built files, `connector/drift-connector.mjs`; never text the page sends) into `<app local data>/connector`, and either opens a `Drift.mcpb` for
   the Claude desktop app to install, runs `claude mcp add/remove --scope user drift`, or adds / removes its own marked block in Codex's `config.toml` (a backup copy first; never
   touches a `drift` entry it didn't make, an unreadable or broken file, or a block whose end line is gone). Opening the list only reads (`~/.claude.json`, Codex's file,
   Claude's Extensions folder) and refreshes Drift's own connector copy if one is there (`ai_refresh`).
   The apps then run the connector themselves on this computer, with `DRIFT_NOTES` = the notes folder.
   **Tenth exception:** `src-tauri/src/linkcard.rs` (link cards, `linkCards`): `link_card(url)` reads one web page's head (title, words, picture address) for an
   address alone on a line of a page. http / https only, never a sign-in in the address, never this computer, the home network, link-local or CGNAT addresses
   (`private()`, checked on every redirect and again in the connection's own resolver), 8 s, 512 kB, 5 redirects. It writes nothing; the page side keeps cards
   in `.drift/linkcards.json` (`src/lib/linkCards.ts`). Pictures show only from https.
8. **Notes, Docs, Files and Inbox are fixed folders.** They can't be renamed, moved or deleted from the app.
7. **Printing prints only the document,** on white paper, through `#print-root` and `src/ui/Print.tsx`. Never let
   app chrome or the dark theme leak into print.
5. **One look across the owner's apps:** the shared theme lives in `theme/` (a copy; the master is the `theme/` folder in the `app-team` repo; read `theme/README.md`). Colors, corners,
   shadows, glass, buttons, dialogs, the settings window and menus come from there; `src/styles/app.css` is only Drift's own parts.
   Never write a color, corner size or shadow by hand: use the variables (`--accent`, `--r-md`, `--shadow-2`, `--line-soft`...).
   A change to the look goes into `theme/` first, checked in `theme/preview.html`.
6. **New features sit behind a setting or a plugin, off by default,** until the owner turns them on.

## Map
- **The new look (Drift 2)** (Dec 16, 2026; the only look on every screen since Dec 21, 2026). **Three rules, in his words: everything has one home,
  find anything in seconds, fast and smooth. An idea that breaks one doesn't go in. No AI buttons.** Code in `src/fresh/`, all CSS in
  `src/styles/fresh.css` (under `data-fresh="on"`, names start with `f-`), theme `drift` + `data-tint` in `theme/tokens.css` (the room leans to the space's color).
  `Side.tsx` = left menu (see "Left menu and Edgeless" below). `Find.tsx` = Ctrl+K (names, then words
  inside through `searchPages` in App.tsx, then commands; `#tag`, `>` commands; makes the page). `PageHead.tsx` = the line above a page. `Pages.tsx` = All docs
  (`::lib:all`) and Quick notes with Put away. `Home.tsx`, `SelectBar.tsx` (the bar over picked text; the Aa button `freshBar` shows the full one).
  **One folder tree:** Notes and Docs can hold a folder with the
  same name; it shows as one (`join2` in bits.tsx) and rename / move / delete do both halves (`halfOf`). **Here** (`here()`) = the open page's folder or the folder
  clicked last; new things go there, else they're loose ("Not in a folder"). **Also show in:** a page's `also` property lists other folders; the file has one real home;
  `fixAlso` follows folder renames. Since Dec 21, 2026 it is the only look everywhere (no switch): on phones and tablets the left menu slides in over the page (hamburger), fills the phone screen when nothing is open, and the page line drops the folder path ("Phones and tablets" at the end of fresh.css). `Sidebar.tsx` / `HomeView.tsx` are no longer shown.
- **Left menu and Edgeless** (Dec 17, 2026; new look only; laid out like AFFiNE's because the owner asked for "just like this").
  No logo and no Menu button in the top bar (the old menus: `menuRows` in Help and a page's ··· menu). `Side.tsx`: name, Search and +, All docs, Journal, then `section()`s: Favorites, Organize, Tags, Collections, Others
  (`toolsMenu`, Help, Trash…), Settings at the bottom. List pages share one tab (`openList`, `isList`): `::lib:tag:<name>`, `::lib:coll:<id>`, `::lib:trash` in `src/fresh/Lists.tsx` (lazy).
  Collections: `src/lib/collectionParts.ts` (pure) + `collections.ts` (store, `.drift/collections.json`). Trash: `src-tauri/src/bin.rs` (`bin_list`, `bin_restore`; only things from Drift's own folders, never over a file).
  **Edgeless:** any .md page as an endless board. Words stay in the page, the drawing is `<page>.md.excalidraw` next to it (`src/lib/edgeParts.ts`, pure; `edge.ts` = which pages show that way here). `takeTree` keeps
  it out of every list; `moveEdge`, `trash`, `saveEdge` in App.tsx keep the two together: a new way to move or delete a page must do the same. `src/whiteboard/EdgePage.tsx` (lazy): the page's own editor on a card under a
  see-through Excalidraw; the box `drift-page` in the drawing stands for the card.
  **Board tools** (Dec 21, 2026; the owner: "one canvas that has everything", no separate modes): Edgeless (and older board files) get Mind map, Storyboard, Page and Present
  buttons top right (`src/whiteboard/BoardBar.tsx`, `useBoardTools`). Mind map = idea boxes (`customData.mind`, `parent`); Tab = branch, Ctrl+Enter = one beside it, Enter = type
  (keys only while no words are being typed). Storyboard = numbered frames "Shot n" + a notes box under each. Page = a card linking `drift:<path>` whose words are read again when the
  board opens (`refreshCards`). Present = the frames one by one, full screen (`frameOrder`: numbered names first, else rows). Shapes go in through `boardTools.ts`
  (colors read from the theme's variables at the time); math in `boardParts.ts` (pure, `npm run test:boards`). Whiteboards are out of the menus; Edgeless is the canvas. Two versions of a drawing are put together by `mergeDrawings` (saving, sync, and `merge` in `src/space/engine.ts`), never copied.
  **Sizes:** the new look is drawn at real size (14px words, 30px rows, 248px menu; `--tx` 1). `sizeFresh` / `setFresh` change the old defaults over and back; `autoScale` has its own numbers for it. Keep new parts at these sizes.
- **Page tools** (Dec 18, 2026; `pageTools`, Settings > Editor, on unless switched off because the owner asked for the Notion-style pages round). `src/editors/pageTools.ts` + `.css` (lazy, loaded with mdAssist; `toolsMod` in MarkdownEditor.tsx):
  the ⠿ grip beside the block under the mouse (drag = move, click = Turn into / Move up / down / Duplicate / Delete) and the page top (cover band + icon +
  Add icon / Add cover, a block widget at position 0). The block math is pure: `src/editors/blockParts.ts` (`npm run test:blocks`); only the changed text is
  dispatched, so a shared page sends just that part. Saved in front matter, hidden from Properties (`PAPER_KEYS`): `icon:` (emoji, `src/fresh/IconPick.tsx`, lazy),
  `cover:` (`attachments/<picture>` or `color:<theme color>`; read with `coverNow` in coverUrl.ts; book / article pages show no band), `locked: true`
  (`locked` prop = read-only editor; lock button on the page line). Icons show wherever a file icon would (`src/lib/pageIcons.ts` → `KindIcon`, tabs, page line).
  Duplicate (`duplicatePage` in App.tsx; ··· menu, left menu right-click, Ctrl+K) copies next to it with a free name, its Edgeless drawing too. Columns: docs only (the owner's pick, Dec 18), see `docColumns.ts` under DocEditor.
- **Reminders and repeating** (Dec 20, 2026; `remindOn`, Settings > Editor, on unless switched off because the owner asked for the last round; `remindTime` = time for
  a date-only reminder). Plain text, readable by Obsidian's Reminder and Tasks plugins:
  `(@2026-12-21 09:00)` on a line, `remind:` in front matter, `🔁 every month` on a to-do. `src/lib/remindParts.ts` (pure, small, startup) + `src/lib/repeatParts.ts` (ticking, `🔁` copies, repeating pages; lazy) (`npm run test:remind`): `remindersIn`
  is read by `scanTags` / `indexBuffer` into `remindIndex` (App.tsx, `remindInto`). Every 30 s a due one pops up once (`drift-reminded` in localStorage, snoozes in
  `drift-snooze`: this computer only, the file never changes for a snooze; older than a week = only listed). Done = `rewritePage` (open page through `restoreVersion`,
  closed one `readStamped` + `keepNow` + `writeIf`), which ticks the line and adds the next copy of a repeating one. Ticking a `🔁` to-do in the editor = `repeatTicks`
  (pageTools.ts, a transactionFilter, typed / clicked ticks only). Repeating pages: `.drift/repeats.json` (`cleanRepeats`, `dueDay`: missed days make only the newest
  copy; the copy is written with `writeIf(…, null)`, so a copy another computer made already is left alone). Screens: `src/fresh/Remind.tsx` (lazy: `RemindCards`,
  `RemindersPage` = Others › Reminders `::lib:reminders`, `RepeatBox` from the left menu's right-click).
- **Read aloud** (Dec 20, 2026; `readAloud`, Settings > Editor, off by default; both steps done: pages, text files
  and docs). All in `src/readaloud/`, loaded on the first read: `engine.ts` (the one door is `speak({ text, list, sp, start, follow })`: plain text + its sentences;
  `jumpTo(i)` reads on from a sentence), `start.ts` (what each way in reads: `readCm` for pages / text files, `readDoc` for docs, `readText` for Preview; `How` = page, picked
  text, `here` = from the cursor, `{ line }` / `{ pos }` = a heading's section), `textParts.ts` (pure, `npm run test:read`: `speakable` = the words without markdown, `runs`
  map them back to the source; `srcAt` / `srcRange` = words to page, `spokenAt` = page to words; `sentences` with offsets, long ones cut at 280 letters; `sectionOf` = a
  heading to the next one of the same or a higher level, not in code or front matter), `docText.ts` (pure: `docSpeakable` = a doc's words with ProseMirror positions;
  skips the table of contents, embeds, pictures, audio, code, page breaks, footnote numbers and suggested deletions; footnotes are read last as "Footnotes. Note 1. …";
  `docSectionOf`, `cutSpeakable` for picked text), follow-along `followCm.ts` (a CodeMirror StateField + click handler added to the view once with `appendConfig`) and
  `followPm.ts` (a ProseMirror plugin added with `registerPlugin`) + `followParts.ts`: the sentence being read gets `.f-readnow` (fresh.css, accent mixed in, theme variables
  only), the page scrolls to it only when it is off screen and not within 4 s of the owner's own wheel / touch / scrollbar / paging key, a plain click on a sentence = `jumpTo`.
  **Any change to the page while it reads (typing, a sync reload, another page in the pane) ends the mark and click to jump for that read** (the follower compares the
  editor's doc with the one it started on); the words keep being read. Never map old offsets onto a changed page. `kokoroWorker.ts` (Kokoro through @huggingface/transformers in a module Web Worker; words become sounds in `phonemize.ts` (HeadTTS English, MIT, CMU dictionary `en-us.txt.gz`; never eSpeak / `phonemizer`, which is GPL): WebGPU when it
  works and `readGpu` isn't off, else WebAssembly; files asked of the page, which reads them through `voice_file`; one sentence plays
  while the next is made), `Player.tsx` (`.f-read` under the panes in `.workcol`; hides when idle), `ReadAloudSettings.tsx` (Get the voice / Remove, voice, speed, graphics card),
  `api.ts` (Rust calls; `KOKORO_VOICES` must match `FILES` in voice.rs). Until the voice is downloaded (and in the browser preview) the computer's own voice reads, only
  `localService` voices so no words go online. Ways in: page line speaker (PageHead `onRead`, pages, text files, docs), SelectBar speaker (pages and docs), editor right-click
  (Read aloud / Read this page or doc aloud, plus Read this section on a heading: `headingUnder` in App.tsx), Outline right-click Read this section (PageOutline / DocEditor
  `readSection`), Ctrl+Shift+Space (`readaloud` command; the key handler maps the space bar to `Space`), Ctrl+K (`readhere` = Read from here). `EditorHandle.view()` gives
  the CodeMirror view. Startup holds only the commands, `readAloud()` / `headingUnder()` in App.tsx and the lazy lines.
- **Workspaces** (Dec 16, 2026; new look only; works like AFFiNE's, written fresh, never copy its code or art).
  `My notes` = the notes folder; every other one is a folder of its own (`Spaces/<name>/...`, `homeRoot()`), listed in settings `workspaces` (`src/lib/spaceFolders.ts`), never in
  the notes folder. `ws` / `curWs()` in App.tsx = the one you're in; `modeVisible` hides everything else; a page from another one in front switches to it; `openWorkspace()` switches by hand.
  The old modes (`src/lib/modes.ts`) are only for the old look. Tab groups (Ctrl+Alt+T) are called **tab sets** in the new look (`SETS()`). Screens (lazy): `src/fresh/Switcher.tsx`,
  `Workspaces.tsx`, `SharePop.tsx`. Sharing (lazy, only when a workspace has `share`): `src/space/app.ts` (`SpaceApp`, invites, `whereIs`), `engine.ts` (`Space`: one Yjs doc per workspace,
  whole files by fingerprint), `merge.ts` (pure), `files.ts`. Servers: `server/relay/relay.cjs` (home server) and `src-tauri/src/hub.rs` (this computer); both speak the same language, so change both.
  **Never lose anything:** a missing file is never a delete, only the `d` mark is; clashes keep a `.sync-conflict-` copy; many gone at once asks first. `npm run test:space`
  (first `(cd server/relay && npm install)`; with `HUB=<built test program>` it runs against hub.rs: see the top of the script).
- **Find inside files** (Dec 16, 2026; `fileText`, on unless switched off; Settings > Editor): `src/lib/fileText.ts` (lazy, at the first search) reads PDFs (pdf.js), Word, Excel and
  PowerPoint (`officeText.ts`, pure, `npm run test:filetext`) one by one in the background and keeps the words in IndexedDB; `drift-filetext` tells Find to look again.
  A PDF found by its words opens at that page (`window.driftPdfFind`).
- **Documents, newer tools** (Dec 16, 2026): `src/editors/docEmbed.ts` (a board or table shown in a doc: node `driftEmbed`, only the file's name is saved, drawn by PageEmbed.tsx),
  `src/lib/embedOut.tsx` (the same spots as a picture / plain table for print, Preview and Word), `src/editors/docTools.ts` (line spacing per paragraph = `data-line`, change case with Shift+F3,
  format painter, count of picked words). A rename follows into docs (`renameInDoc`).
- **Link cards** (Dec 21, 2026; `linkCards`, Settings > Editor, on unless switched off because the owner asked for the AFFiNE round): a web address alone on a line
  (`cardLine` in cleanWriteParts.ts) is drawn as a card by `LinkCard` in cleanWrite.ts through `MediaHooks.card` (App.tsx `cardFor`, .md pages only); the file keeps the bare address.
  `src/lib/linkCards.ts` (lazy) asks Rust `link_card` once and keeps 500 cards for 30 days. Click = open in the browser; right-click = Edit as text / take out.
- **Writing without symbols** (Dec 16, 2026; `cleanWrite`, Settings > Editor, on unless switched off): `src/editors/cleanWrite.ts` (lazy, with mdAssist) hides marks with
  decorations only, the file stays plain markdown. Line marks (# - [ ] >) are atomic; inline marks show while the cursor is in them; tables are drawn and edited
  in place (`Grid`, text nodes only, never HTML). Tables and embeds are drawn wherever the cursor is (`blockField`); `opened` = the one being typed by hand or opened with
  Edit as text. Pure parts `cleanWriteParts.ts` (`npm run test:write`).
- **Pictures, boards and tables inside a page** (Dec 16, 2026; part of `cleanWrite`): a line that is only `![[x.excalidraw]]`, `![[x.dbase]]`, `![[x.drawio.svg]]` or a picture. cleanWrite.ts
  holds the spot, App.tsx keeps the list (`embedSpots`, `addEmbed`, `embedPath`) and `src/fresh/PageEmbed.tsx` draws into it through portals, so a table in a page is the same live `baseView()` as its own tab.
  The / menu makes them (`makeInPage`): the file goes next to the page. Only files already in the notes folder are read; web addresses are never loaded.
- **Journal** (Dec 16, 2026; `journalOn`, Settings > Editor, on unless switched off because the owner asked for it; part of the new look): one page a day = `Notes/Journal/YYYY-MM-DD.md`, and each other workspace has its own (`<workspace>/Journal/`). `src/lib/journal.ts` (pure, `npm run test:journal`),
  `src/fresh/Journal.tsx` (`DayBar` = the week bar, also above a written day; `Journal` = a day with no page, tab `::lib:journal:<day>`). `openDay` keeps it to one tab;
  `writeDay` makes the file with the first words only, through `writeIf(…, null)`, so looking around leaves no empty files. Day pages keep their names, and the folder
  stays out of the folder list while it holds only days (`onlyDays`). Ctrl+J = today.
- **Calendar view for tables** (Dec 16, 2026; `view: 'calendar'`, `dateBy` in the .dbase; part of `baseViews`): `src/views/Calendar.tsx`, math in baseMath.ts (`monthWeeks`, `dayOf`).
- **The text editor loads after the first screen** (`loadEditor` in App.tsx): never import MarkdownEditor or CodeMirror statically from App.tsx or what it
  imports at startup. 496 kB startup bundle on Dec 16, 2026 (624 before).
- Logo (an iceberg, the owner's pick on Dec 16, 2026): `public/mark.svg` (`src/ui/DriftMark.tsx`); app icons are made from it with `npx tauri icon <1024 px png>`.
- `src/App.tsx` — app shell: tabs + panes, open buffers and autosave, commands + shortcuts, File/View/Apps menus, Inbox.
- **Workspaces and panes** (App.tsx, "Panes (up to 4 per workspace) and workspaces" + `src/lib/paneTree.ts`): a workspace (`Space`) keeps
  its own panes, tabs and layout tree. The layout is a split tree (`PNode`: a leaf = a pane id; a split = 'row' / 'col' with `kids` and
  `sizes`). The open one lives in `panes` / `focused` / `ptree` (`ptree` is `reconcile()`d against the pane ids every render, so a pane
  added or removed anywhere just works); the rest wait in `spaces` (`snapshotSpace()` = live copy). Saved in localStorage `drift-session`
  `{ spaces, current }`; older saves (`layout` / `sizes` / `grid`, or `{ panes, focused }`) convert through `fromOld()`.
  Panes stay flat children of `.panes.lay-tree` (so `.panes > .pane` and pane numbers work) and are placed with `--pl/--pt/--pw/--ph`
  from `place()`; bars are `.splitter[data-bar]`. Up to 4 panes (`MAX_PANES`): `splitPane('row' | 'col')` splits the focused pane where it
  sits (`splitAt`), `closePane` (tabs move next door), `cycleLayout` (side by side, stacked, grid for 3-4 via `presetTree`), `dragBar`
  moves panes directly while dragging (`placeDom`) and saves at the end, double-click a bar = `evenBar`. Phone and focus mode show one
  pane full size (CSS at "Workspaces and panes"). `switchSpace` saves notes, preloads the target's open notes, then swaps.
  `dropBufferIfUnused` checks every workspace; renames remap every workspace. Keys: Ctrl+Shift+\ split right,
  Ctrl+Shift+- split down, Ctrl+Shift+W close pane, Ctrl+Alt+L layout, Ctrl+Shift+1..4 go to pane, Ctrl+Alt+\ next pane,
  Ctrl+Alt+T new workspace, Ctrl+Alt+1..9 go to workspace, Ctrl+Alt+PageDown / PageUp next / previous. Title bar `.spacebtn` = switcher.
  Pane layouts (`paneLayouts`, Settings > Look, off by default): right-click the split button (or View > Panes and layout, Ctrl+K
  "Pane layouts") opens `src/ui/LayoutPicker.tsx` (lazy; `PRESETS` with slots a-d, thumbnails drawn by `place()`); `applyLayout` fills the
  slots with the panes in order (adds empty ones; fewer slots = extra panes' tabs move into the last pane). The ⠿ grip (`.panegrip`,
  `PANE_DRAG`) dropped on another pane = `swapPanes`.
  Snap (Nov 15, 2026, part of Pane layouts): drag the grip or a tab near a corner of the work area = that quarter, near a side = that half
  (`snapZone` in App.tsx; the top edge doesn't count over a tab bar; at 4 panes only corners). A see-through `.snapghost` (`data-at`) shows where.
  The drop runs `snapMove` → `src/lib/paneSnap.ts` (lazy: `snapTo` = the 2x2 quarters math, `snapLayout` = panes + tree). A tab gets its own
  pane; a corner nobody can fill gets a new empty pane. At 4 panes the split button stays (titled Layouts) and opens the picker.
- Apps menu (`appsMenu`): every tool in one place (Places, Tools, Make, Connect); View keeps view things only. New tools go in Apps.
- `src/lib/dialogs.ts` — a dialog takes the cursor when it opens (spotted by the scrim's `theme-scrim` animation, so nothing
  watches the page while typing); Escape always closes the top dialog, even over a note that would grab it, and the cursor goes
  back; Tab moves into it. Installed once in main.tsx; a dialog only needs `.scrim` with close-on-mousedown. Shared copy: `theme/dialog-keys.js`.
- `src/ui/Print.tsx` — print dialog (paper, margins, title, page numbers) and the print copy. A doc brings its own page: see "The sheet" below.
- **Notebook menu** (not shown since Dec 21, 2026; kept in the code for now): `src/ui/Sidebar.tsx` (left menu: New page, Quick / Inbox,
  Notebooks · Docs · Files tabs, notebook picker, numbered outline) + `src/lib/notebooks.ts` (notebooks = folders in Notes, sections =
  their folders, subsections below; color, icon and section order in `.drift/notebooks.json`) + `src/ui/Notebook.tsx` (glass book icon
  and cover) + `src/views/LibraryView.tsx` (Notebooks / Docs library pages: list, grid, carousel; lazy). Notes inside are called pages.
  Notebooks tab lists every notebook at once (`.nbtree`: click to open its numbered sections, right-click for color/icon/order), loose pages below.
  Clicking a notebook opens its page (`src/views/NotebookView.tsx`, lazy, tab path `::lib:nb:<path>`, `openNotebookPage` in App.tsx): cover,
  numbered sections with pages and a text line each, edited last.
  **Read notebook** button there opens `src/views/NotebookReader.tsx`: every .md/.txt/.ddoc page in order (loose, then sections and
  subsections), Flip (one sheet, Previous / Next, ←/→, PageUp/Down, Home/End) or Scroll, contents list, [[links]] jump inside the notebook,
  last page read per notebook in localStorage `drift-read-place`, mode in `drift-read-mode`. Read-only. Settings > Look > Clicking a notebook (`nbClick`: page / folder).
  Back / forward: the title bar's two arrows (`.hist`, one icon flipped for Back), mouse side buttons and Alt+←/→ (`navHist` + `goHistory` in App.tsx)
  step through the tabs you looked at. The bell (@mentions) only shows when live sharing is on or there is a new mention.
  Library carousel: real text on the big sheet + detail chips (type, folder, dates, size, status, tags; notebooks: counts + edited last).
  Home: star on any row pins it (= favorites); Pinned card always shown.
  Notebook covers: Matte only (`data-nbstyle='matte'`, the other styles were cut on Dec 21, 2026). Files library too (`::lib:files`).
  The New button's arrow (Sidebar `newMenu`) makes any file type in the picked section/folder.
  The list below the switch uses the "Clean lines" look (end of app.css; the top of the menu is untouched).
  Drag and drop in the left menu (`dragOver` / `drop` in Sidebar.tsx): a folder, notebook or section takes the drop; a page or file passes it
  to the folder it sits in; empty space = loose in Notes (or the top of Docs / Files). Holding a drag over a closed folder or another tab
  opens it (`holdOpen`, 650 ms). `pointless()` blocks drops that would do nothing (same folder, a folder into itself).
  Drag to change the order: a numbered section over the top or bottom edge of another section lands above / below it (`edge`, `placeBeside`,
  the middle still means "into"); a notebook dragged over another notebook changes places with it and can never go inside anything
  (`dragBook`, `bookOver`). Order is saved with `setSectionOrder`. Folders in Docs / Files stay A to Z.
  Rows also have guide lines for every level (`--gd` / `--gx` on the row), a + on folders when you point at them (`rowadd`), and a hint in empty folders.
  Left menu flow (Nov 23, 2026; "Left menu flow" at the end of app.css, CSS only): an open folder's rows sit in one box (`.nbkids` for a notebook,
  `.kids` for any other folder) that slides open; a tab's list settles in; hover fills fade out; the selected folder has no fill (bolder name);
  "Add a section" shows only for the notebook you point at or are in; Notes tab pages line up with the quick notes. Nothing moves with reduce motion on.
- `src/views/HomeView.tsx` — Home dashboard (`::home` tab, `homeOn` on by default, `homePath` = any page instead; house button in the top bar).
  Not shown since Dec 21, 2026 (every screen uses `src/fresh/Home.tsx`). **Desk look** (Dec 1, 2026; the dashboard look was cut Dec 21, 2026): serif greeting (Source Serif 4, `homeName` adds his name), one box that finds pages or saves a quick note
  (Enter opens the top hit, or saves when nothing matches; Ctrl+Enter always saves), a New menu, then Continue / Pinned / Due soon (only when
  something is due) as plain rows. CSS "Desk Home" at the end of app.css; on phones New floats bottom right. Mockups: Drive Drift Designs/.
  Autosave switch top right (`autosave` setting; off = Ctrl+S, but closing a tab or quitting still saves). Library list view has
  columns (`libCols`) from Properties (owner, description, status, due, visibility…) plus created/size from the Rust tree.
- **Harbors** (= vaults): `src-tauri/src/harbor.rs` (list / open / forget / pick-open / create; list + `setupDone` in drift-config.json next to
  `notesFolder`; never moves or deletes) + `src/ui/StartPage.tsx` (first start from main.tsx before App loads, File > Switch harbor;
  `#start` shows it in a browser preview with demo data). Switching reloads the window.
- Click the name in the title bar to rename the open page (`titleEdit` in App.tsx → `renameDone`).
- `src/lib/toolbar.ts` — Toolbar menu (View > Toolbar buttons): hides toolbar buttons by their tooltip text (`tbHidden` setting, one style rule).
  Loaded only when something is hidden or the menu opens (keeps it out of the startup bundle).
- `src/ui/Properties.tsx` — note properties (status, due…). `src/views/BaseView.tsx` — databases (table/board).
  **More database views** (Nov 30, 2026; `baseViews`, on unless switched off because the owner asked for it; Settings > Editor): Cards (grid that reflows; `cover` property via `useCover` in `src/lib/coverUrl.ts`,
  shared with Books, read only when the card nears the screen) and List, Group by with folding, a totals row under Table. Saved as optional
  `.dbase` fields (`view: 'cards' | 'list'`, `cardProps`, `totals`, `folded`); off = shown as Table, file untouched. Math in `src/views/baseMath.ts`
  (pure, `npm run test:bases`); CSS in `src/views/bases.css`. Never drop unknown fields when saving a `.dbase`.
  **Worked-out columns** (Dec 18, 2026, the tables round; part of `baseViews`):
  `src/views/baseMore.ts` (pure, `npm run test:bases`) works out formulas (its own small reader: no eval, only `FUNCS`, columns looked up with
  `Object.hasOwn`), "Linked from" columns (pages whose link property points here) and rollups, for the table's own pages (`sourceOf`), with every page for
  links. They are added to the rows' props before `rowsOf`, so sort / filter / totals / groups just work; never written to pages, never Board / Calendar
  moves. Saved in the .dbase as `formulas`, `backlinks`, `rollups` (read with `cleanMore`). `src/views/CalcEditor.tsx` = the make / change box (live answer for the first rows).
  **Timeline and Chart views** (same day): `src/views/Timeline.tsx` (bars from `startBy` to `endBy`, `timeScale` day / week / month; drag = move, drag an end = stretch,
  click a dateless row = start it there; both dates go in one write through `onSetProps`, never two `onSetProp`s) and `src/views/Chart.tsx` (bars / line / donut as plain
  SVG in theme colors, `chart: { type, by, value, how }`). Math in `src/views/baseTime.ts` (pure, `npm run test:bases`).
  **Sub-items and row templates** (same day): Table's Sub-items picker = `subBy` (a link property); `nest()` in baseMore.ts puts a page under its parent
  (loops broken, `subShut` = folded parents), + on a row = a new sub-item. Templates (`templates`, checked by `cleanTemplates`): New page ▾ lists them; right-click a
  row's name › Save as template keeps its own properties (not `subBy`, icon, cover, locked) and its words (`readBody`); `onNew(props, body)` makes the page.
- `src/lib/links.ts` — [[links]] and backlinks. `src/editors/mdAssist.ts` — / commands and autocomplete; loaded right after startup
  (`assistMod` in MarkdownEditor.tsx, with bracket closing), which keeps CodeMirror's autocomplete (40 kB) out of the startup bundle:
  609 kB on Nov 23, 2026. `scripts/bundle-parts.mjs` lists what is in the startup bundle (build with `--sourcemap` first).
- **Heading links and page embeds** (Nov 30, 2026; `deepLinks`, on unless switched off because the owner asked for it; Settings > Editor): `[[Page#Heading]]`, `[[Page#Heading|words]]`, `[[#Heading]]` open the
  page at the heading (`openLink` → `linkGoal` + `jumpWhenReady`: `EditorHandle.gotoLine`, Preview `scrollToHeading`, `DocHandle.jumpToHeading`;
  not found = top of the page + one toast; another tab picked first = stops quietly). The whole text is tried as a page name before
  splitting at `#` (`targetTries`), so names with `#` keep working, and a rename leaves `[[C# notes]]` alone when C is renamed (`otherPage`).
  Typing `[[Page#` lists its headings (`headings` hook, mdAssist.ts). `![[Page]]` / `![[Page#Heading]]` show the page or that part in
  Preview, the notebook reader and print / export (`fillEmbeds`, after the page shows; one level deep, never itself, 200 kB cap, .md
  rendered through `clean()`, .txt / .ddoc as plain text, cached by path + modified time or a hash of an open page's text; CSS "Page
  embeds" at the end of app.css). Startup holds only `targetTries` (`src/lib/linkParts.ts`) and `resolveTarget` (links.ts); everything else,
  including the app side through a small `DeepApi` from App.tsx, is in the lazy `src/lib/deepLinks.ts`: keep it that way. With it on, the
  link index resolves through `resolveTarget`, so heading links count as links to the page. `npm run test:links`.
- **Link preview on hover** (Nov 30, 2026; `linkPreview`, on unless switched off because the owner asked for it; Settings > Editor): rest the mouse 450 ms on a page link (notes editor `.md-wikilink`, Preview /
  reader `a.wikilink`, doc `drift:` links, menu rows with `peek`) = a card with the start of the page (deepLinks.ts `body(..., 15)`: same
  `clean()`, cap, section cut and cache). Startup holds only `window.driftPeek` (App.tsx); `src/lib/peekHook.ts` (in mdAssist's chunk) loads
  `src/lib/linkPreview.ts` + `.css` on the first hover. Pure parts in `src/lib/peekParts.ts` (`npm run test:links`). Never takes focus.
- **Page outline** (Nov 30, 2026; `pageOutline`, on unless switched off because the owner asked for it, Settings > Editor; open / closed =
  `pageOutlineOpen`, one for every page): `src/ui/PageOutline.tsx`
  (lazy) lists a .md page's headings 1 to 4 (`outlineOf` in deepLinks.ts) beside the editor or Preview, inside `.mdbody` (always there, so
  opening it never remounts the editor). Redone 300 ms after typing stops; the marked row follows the cursor line (`headingAt`) or, in
  Preview, the scroll; click = `gotoLine` / `scrollToHeading(..., nth)`. Looks like the Docs outline (`.docoutline`); hidden under 780px,
  in focus mode and on phones. Command `outline` (toolbar button, View > Outline, Ctrl+K) works on pages and docs (`docOutline`).
- **Page strip** (Dec 22, 2026; `pageStrip`, Settings > Editor, on unless switched off because the owner asked for it): small lines in the empty margin of a page, one
  per heading (1 to 4), or per paragraph when there are fewer than two headings (40 at most); the bright one is where you are, pointing shows a card, a click goes there.
  `src/ui/PageStrip.tsx` + `pageStrip.css` (lazy; in `.mdbody` and `.docbody`, takes no width): editor, Preview and docs. Math in `src/lib/stripParts.ts` (pure) and `blocksOf` in
  deepLinks.ts (`npm run test:links`). It only scrolls (`EditorHandle.showLine`), the cursor stays put. Read again 300 ms after typing stops. It moves to the right margin when the
  left one is needed for the ⠿ grip. Not on phones, in focus mode, on Edgeless, or on a page that fits the window.
- **Diagrams from text** (Nov 30, 2026; `textDiagrams`, on unless switched off because the owner asked for it; Settings > Editor): a ```mermaid block is drawn by Mermaid (MIT, pinned; `docs/LICENSES.md`) inside
  `render()` in mdhtml.ts, so Preview, reader, embeds, cards and print all get it. `src/lib/textDiagrams.ts` (lazy, only for pages with a block):
  strict mode, no HTML labels, the SVG cleaned again (own DOMPurify, `<style>` rules kept only if they start with the picture's id, no outside
  addresses), put in after `clean()`; cached by text + look; theme colors through `themeVariables`, redrawn on a theme change; print = `forPaper`
  (neutral, dark on white). Pure parts `src/lib/textDiagramParts.ts` (`npm run test:diagrams`). Never load Mermaid at startup.
  `mermaidTrim` (vite.config.ts) swaps elkjs for `src/lib/elkStub.ts` and points Mermaid at the app's KaTeX; `layout` is dagre and secure.
  **Mermaid never runs in Drift's page:** it draws in the hidden `diagram-frame.html` (second Vite entry, `src/diagramFrame/main.ts`, own meta
  CSP: nothing from outside may load; app CSP `frame-src` names only `…/diagram-frame.html`, never `'self'`: an e-book chapter is a blob page under the app's CSP and could otherwise frame the whole app), and every key that can carry CSS or markup is in `secure`. Picture
  shapes / icon packs show as text (`refuse()`). Only Mermaid's own keyframes are kept. Preview waits 300 ms after typing on pages with a
  diagram. After changing any of this, run `scripts/diagrams-hostile.mjs` against the built app (how: at its top); it must say all passed.
- **Slides** (Nov 30, 2026; `slidesOn`, on unless switched off because the owner asked for it, Settings > Editor): View > Present, the ··· menu, Ctrl+K "Present this page" show a .md page full
  screen as slides (`src/views/Slides.tsx` + `slides.css`, lazy; own React root on <body>). Cut at `---` rules, else at # / ## headings
  (`src/lib/slideParts.ts`, pure, marked's lexer, `npm run test:slides`); drawn in one go by `mdOut` (print's path) with a marker between
  slides. While `.slides` shows, App's key and side-button listeners step aside (`presenting()`). Print slides = `printSlides` in Print.tsx.
- `src/lib/mdhtml.ts` — markdown renderer (callouts, footnotes, math). Output goes through DOMPurify (`clean()`): notes can come from other people, so never skip it. `src/ui/ShortcutSheet.tsx` — shortcuts + markdown cheat sheet.
- **Links panel** (Nov 30, 2026; `linksPanel`, on unless switched off because the owner asked for it, Settings > Editor; open / closed =
  `linksPanelOpen`): `src/ui/LinksPanel.tsx` (lazy, at the right of
  `.mdbody` / `.docbody` via DocEditor's `aside`): Linked from (line of each link), Links out, Mentions without a link + **Link it**.
  Pure parts `src/lib/linksParts.ts` (`npm run test:links`). Link it writes another page, so: the old text goes into Version history
  first (`keepNow`, only 'kept' / 'same' go on); open page = `flush`, then a new buffer object with the link (the sync reload's hand-off)
  + `queueSave` + `bump`; closed page = `readStamped`, refused if not clean UTF-8 (U+FFFD), one spot (front matter and BOM byte for
  byte), written only through `writeIf` (`src/lib/writeIf.ts`, lazy; Rust `write_text_if` → `syncsafe::write_if_stamped`: its own temp file, synced, stamp compared
  right before the swap under one lock, `expect: null` = new file only; "changed" = nothing written, no temp file left), then `after` and `indexBuffer`. In a table row the link has no `|`. Never on a shared live page. Not rendered on
  phones or in focus mode; reads nothing while CSS hides it. Startup holds only the lazy line, the command, View > Links, the bottom-bar
  toggle and the mount.
- **Links into Drift** (Nov 30, 2026; `driftLinks`, on unless switched off because the owner asked for it; Settings > Editor; desktop only): `drift://open?page=<path>(&heading=)`, `drift://new?name=&text=`,
  `drift://search?q=` from any app or web page. `tauri-plugin-deep-link` (scheme `drift` in tauri.conf.json `plugins > deep-link`; the
  installer registers it) + single-instance's `deep-link` feature hand the raw string to `src/lib/driftLinks.ts` (lazy, started with
  launch.ts; dev preview: `window.driftLink(url)`). Rule 4 stays true: Rust only passes the string on, `launch_paths` drops any argument that is an address (`has_scheme`: a web page can start Drift with one argument, and Windows would resolve `drift:x/../…` as a file path and put it on `Picked`), and every link is treated as
  hostile on the page side: `readLink` (`src/lib/driftLinkParts.ts`, pure, `npm run test:links`) allows only those three actions,
  `cleanPage` refuses `..`, absolute, drive, share, hidden and `:` paths, and `open` needs a path Drift already lists and opens itself,
  then goes through `openFile` (Rust `resolve()`). `new` always asks first and uses `freeName` in the Inbox. One link at a time; more than
  5 in 10 s dropped (`burstGate`). A link never deletes, renames, overwrites, runs anything or changes a setting: keep it that way.
  `drift://join?invite=drift-share:…` (Dec 21, 2026) only fills in the Join box (`host.join`); joining takes his click. The Share box's link goes through the Drift
  site's `public/join.html` (`/join#<invite>`: the invite stays after the #, never reaches the site) when `formsServer` is set, else it is the drift:// link.
  Copy link: left menu right-click, File, Ctrl+K `copylink`, Outline heading right-click (`copyHeading` on PageOutline / DocEditor).
  A `drift://` clicked inside Drift goes through `openLink` to the same handler; the old `drift:<file>` links are untouched.
- Templates: `src/lib/designs.ts` (designed templates: content outlines drawn in 6 looks x 4 colors; `render(spec, look, color)`)
  + `src/lib/templates.ts` (required formats only: MLA, APA, Chicago, research, lab, manuscripts, poem) + `src/ui/TemplatePicker.tsx`
  (gallery, lazy). `src/editors/docDesign.ts` — design blocks (data-block band/box/rule/caps/pill/kicker/quote), table styles
  (data-tstyle), cell shading (data-bg); CSS under "Designed docs" in app.css; Word mapping in docx.ts. `page.design` = white
  paper in the app + full-color print. `src/lib/page.ts` + `src/editors/docExtras.ts` — page setup, indents, page breaks.
- `src/lib/importer.ts` + `src/ui/ImportExport.tsx` — import/export. OneNote (Dec 21, 2026): a page or section saved from OneNote as .mht ("Single File Web Page") becomes a page, pictures into `attachments/` (`importMht`; the pack is read by `src/lib/mhtParts.ts`, pure, `npm run test:onenote`). OneNote's own .one / .onepkg can't be read: they're listed as skipped with how to export. Settings > Sync (`sync_info`, `pick_notes_folder` in lib.rs).
- **Sync safety** (Nov 30, 2026; on, no setting): every open page
  keeps `Buffer.disk` = the file's stamp (modified ms + size) of exactly what was read or written: `read_text_stamped` (stamp, read, stamp,
  retry if they differ) in `ensureBuffer` and `write_text_stamped` (stamp of the temp file before the swap) in the save, through
  `fs.readStamped` / `fs.writeStamped` (`read_text` / `write_text` are unchanged for everything else). It is refreshed after every save of
  a notes-folder file, shared ones too, and never left empty (falls back to the last known stamp). The sync check in App.tsx calls
  `fs.stamp` (`file_stamp`, the same Rust call) for each open saved page and reloads it when the stamp differs at all (older counts:
  Syncthing keeps real edit times). A reloaded (or restored) buffer goes through `reloaded(path, old, new)`: editors that load content
  only once must get the new one or their next save writes the old text back with no conflict copy, so docs get `setContent` in every
  pane showing the page and canvases / whiteboards / diagrams remount (key carries `Buffer.rev`); md, txt, forms, databases follow props. the tree is only used to skip files that are gone. Saves of one page are chained (`savingRef`), so two
  never overlap. Before saving (not shared notes) a different stamp = copy the disk version to
  `<stem>.sync-conflict-<YYYYMMDD>-<HHMMSS>-DRIFT.<ext>` (`conflictName` + `freeName`, `copy_path` never overwrites), then save; if the copy
  fails nothing is written. `sync_prepare(add)` makes `.stignore` with Drift's block (marker line `// drift-ignore`; `*.drift-tmp`, lock
  files, OS junk, `(?d)/.drift/trash`, `(?d)/.drift/history`; never the rest of `.drift`) when missing, called once at startup on the computer; the owner's own file is
  only appended to with Settings > Sync's button. `walk` hides `*.drift-tmp` and `~syncthing~*`. `sync_info` adds `hidden` (conflict copies
  in `.drift/`), `stores` (newest time of tags / notebooks / modes, baseline taken when startup loads them: a change reloads them unless one
  was changed in the app meanwhile, `storeEdited` / `storeEditCount`) and `at_root`. Typed names go through `safeName(name, folder)`: bad
  characters become "-", device names get "_", folders also lose a dot / space at the end. Pure parts: `src/lib/syncSafe.ts` and
  `src-tauri/src/syncsafe.rs` (with `cargo test`s). `npm run test:sync`.
- **Version history** (Nov 30, 2026; `historyOn`, on unless switched off because the owner asked for it; `historyEvery` minutes 1/5/15/30,
  `historyKeep` days 3/7/14/30, Settings > Editor): older copies
  of a page as plain files in `.drift/history/<page path>/<YYYYMMDD-HHMMSS>.<ext>` (UTC names; the panel shows local time; 100 a page,
  held at each new copy by `trim_page`) (not synced: `(?d)/.drift/history` in the
  `.stignore` block; a block that has the marker but misses a later line gets it appended at startup, `LATER_LINES` in syncsafe.rs). `src-tauri/src/history.rs` (save with create_new, seed, list, read, prune, move, gone; `cargo test`s) + `history_*`
  commands in lib.rs; `rename_path` moves a page's copies along. `src/lib/historyRules.ts` (pure, `npm run test:history`) +
  `src/lib/history.ts` (lazy): `writeBuffer` calls `historyFirst` (rule 1: a page's first save this run copies what is on disk when it
  has no copies; waited on, 1.5 s at most) and, after the write, `after` (rule 2: fire and forget, a copy when the newest is older than the
  interval and different). Never let history fail, slow or reorder a save. `src/ui/History.tsx` (lazy dialog: list, read-only look,
  Restore = `restoreVersion` in App.tsx: `keepNow` first and **only restore on 'kept' / 'same'** (too big, or the copy failed = nothing
  changes, the dialog says so); every way out without restoring throws; then `ensureBuffer(path, text)` + `reloaded`), Copy text,
  Open as a new page; `HistorySettings` incl. "Pages that are gone"). Restore is off for shared pages and non-text kinds. Ways in: note
  toolbar button, doc bottom bar, View menu, Ctrl+K. Housekeeping (`housekeep`) 8 s after start and daily. Browser preview:
  `src/lib/historyMem.ts`.
- **Merge and split pages** (Nov 30, 2026; `composer`, on unless switched off because the owner asked for it; Settings > Editor): left menu right-click > Merge into another page… / Ctrl+K "Merge this page
  into another" (.md / .txt), editor right-click on a selection > Move to a new page… / Ctrl+K "Move selection to a new page" (.md).
  All in the lazy `src/ui/Composer.tsx` (pure parts `src/lib/composerParts.ts`, `npm run test:composer`). Merge order, each step only
  after the one before worked: reads + refusals (shared live, U+FFFD) → box (Cancel = nothing written) → `flush` → text into the other
  page (never twice: `alreadyIn`) → links in other pages (`repoint`: each link matched to the page it really reaches; inside the merged
  text links between the two pages become `[[#H]]` or words) → this page to the Recycle Bin only if it is unchanged. Stop boxes say
  exactly what reached the other page ("on screen, not saved" when its save didn't land). Writing a page goes through `rewrite`: open =
  `restoreVersion(path, make)` (keepNow, nothing typed meanwhile, `reloaded`, normal save; done = the write landed); closed =
  `readStamped`, `readClean`, `keepNow`, `writeIf` (`src/lib/writeIf.ts`, lazy, shared with the Links panel → Rust `write_text_if`;
  `expect: null` = new file only). Split refuses half a code block (`cutsFence`), makes the page first, then one `replaceSelection`. Startup holds only `compOn`, `composer`, `compItem`, two commands and two menu items.
- `src/lib/tags.ts` + `src/ui/Tags.tsx` — tags (front matter for .md, inside .ddoc, `.drift/tags.json` for the rest), tag editor, tag bar, zoom control.
- `src/editors/MarkdownEditor.tsx` — CodeMirror 6 for .md and .txt.
  Page paper (`src/lib/paper.ts`; menu in `paperMenu.ts`, lazy; Paper button in the page toolbar): blank / lined / college / grid / dot grid + Handwriting font
  (Patrick Hand, bundled, lazy) per page, saved as `paper:` / `handwriting:` in front matter (hidden from Properties). CSS "Notebook paper"
  at the end of app.css: each line is exactly one rule tall (`--pl`), heading spans get line-height 0 so lines never slip.
- `src/editors/DocEditor.tsx` — TipTap docs, advanced toolbar, image layouts.
  Page view (`docPages`, on unless switched off because the owner asked for it on Nov 23, 2026; Settings > Editor > Show pages in docs, View > Page view,
  and the Pages / Continuous switch in a doc's bottom bar; off = one endless page): `src/editors/docPages.ts`. Each measure (debounced,
  ResizeObserver) hides the old spacers (`data-measuring` on the holder), reads the natural layout against Letter pages minus the margins and
  puts a `.pgsp` spacer where a page ends: a div before a block, a block-level span (`.pgl`) at a line start inside a paragraph (3 lines kept
  together, like print's orphans / widows), a spacer row in a table; lists and quotes split inside; a heading goes along with what follows it;
  pictures, code and design blocks move whole; something taller than a page gets a dashed `.pgcut` line. `fix()` then takes out the few px that
  margins add once they stop collapsing next to a spacer. One overlay (`.pgcuts`) draws every gap (`.pgband`). A page break node starts a new
  page. The editor's DOM node gets a `docpages` event (`{ count, tops }`); DocEditor shows "Page n of N" + the switch through a portal into the
  status bar's empty `.pgslot` (App.tsx), which keeps it out of the startup bundle. Not on phones. Editor only: print and Word export don't change.
  **The sheet** (Nov 23, 2026; `src/lib/sheet.ts`, loaded only by the doc editor, print and Word export): `page.sheet` in the .ddoc holds the paper
  (Letter, Legal, Tabloid, A4, A5), landscape, header and footer text with a side each, the page number's spot and style, and "Not on page 1".
  `cleanPage` passes it through unchecked to keep the startup bundle small, so **always read it with `sheetOf(page)`**. Page setup's second row
  (`.pagebar.sheetbar`) edits it. The editor: `--pg-w` sets the page's width, `setFurniture(view, { h, sig, run })` gives docPages the paper's
  height and the words for each page, drawn in the margins by the overlay (`.pghf`). Print: `ownSheet()` in Print.tsx; the doc's paper wins over
  the print box, header and footer are page-margin boxes (`@top-right`…, `@page :first` for "Not on page 1"). Word: page size, landscape,
  header / footer with PAGE and NUMPAGES fields, `titlePage` (docx.ts `runLine`).
  **Screen = paper.** A doc prints with `b.page ?? DEFAULT_PAGE` and the `.print-doc.paged` rules in app.css, which repeat the editor's sizes and
  spacing (headings, quotes, code, tables, task lists; tables sit in a `.tw` box like the editor's `.tableWrapper`); no title block for docs.
  Lines must wrap at the same word too: the print copy uses ProseMirror's text setup (`white-space: break-spaces`, no ligatures), and the
  page's edge in the editor is a shadow ring, never a border (a border takes 2px off the text column). docPages follows the printer's rules
  (a line counts by its full box and may not run past the page at all, `SLACK`; 3 lines stay at the bottom or the paragraph moves whole; 3
  are carried over only if 3 can stay). After changing either side run `scripts/print-compare.mjs` (page starts on screen against Chrome's
  print output; how to run it is at its top) plain and with `PROSE=1`: uneven words catch wrapping, which same-width test words hide. Nov 23,
  2026: every page matched for 7 page setups, both ways, with a title, table of contents and footnotes in the doc.
  **Outline, table of contents, footnotes, Title / Subtitle** (Nov 23, 2026; `src/editors/docParts.ts`, in the doc editor's chunk):
  `headings(doc)` feeds the Outline panel (`docOutline` setting, toolbar button, `.docoutline` left of the page; hidden when the doc area is
  under 780px) and `jumpTo` (smooth scroll; it tells the editor not to scroll by itself, or the jump stops halfway). `Toc` = a block that
  draws headings 1 to 3 with their page from the `docpages` event (no page numbers in Continuous); nothing is saved in it, and the handle
  fills in `entries` (Word) and `expandToc` (print, other exports) at save time. Footnotes are Drift's own: `FootnoteRef` (the number in the
  text, numbered by CSS counter) + one `Footnotes` list kept as the doc's last block by an appendTransaction (one note per number, in text
  order; deleting a number deletes its note; `trailingNode` is told not to add a paragraph after it, or the two fight forever). They are
  notes at the end of the doc on screen and paper, and real page footnotes in the Word file (docx.ts). Title / Subtitle are paragraph
  styles (`data-pstyle`), in the Style list.
  **Columns** (Dec 18, 2026; docs only, the owner's pick: markdown pages have none): `src/editors/docColumns.ts` (`columns` = 2 or 3 `column`s; `setColumns(n)` wraps the picked
  top-level blocks or changes the count at the end so the cursor keeps its place; `unsetColumns` lays them out one after the other). Toolbar button + Insert menu
  (`insert('cols2' | 'cols3' | 'cols1')`). CSS "Columns in documents" at the end of app.css (same grid on screen and paper); Word = a borderless table (docx.ts).
  **Suggested edits** (Dec 20, 2026; `suggestOn`, Settings > Editor, on unless switched off because the owner asked for the last round; docs only, pages have none): `src/editors/docSuggest.ts` = marks `suggestIns` / `suggestDel` (id, by, color, at; saved in the .ddoc)
  + `Suggest` (an appendTransaction that, while on, marks typed words and puts deleted words back struck through; your own new words really go; joins of lines,
  undo, reloads, shared-room changes and its own accept / reject are left alone) + `acceptSuggestion` / `rejectSuggestion` / `…All`. The Suggest switch and "N changes"
  sit in the bottom bar (`.pgsug`), the toolbar has a button; `src/ui/Changes.tsx` = the Changes panel (one card per id, read 250 ms after typing stops).
  Word export writes them as real tracked changes (`InsertedTextRun` / `DeletedTextRun` in docx.ts `runs`).
- `src/lib/fs.ts` — file layer (Tauri commands, or localStorage in a plain browser for previews).
- Word exact view (`docxView`, Settings > Editor, off by default): `src/views/DocxView.tsx` (lazy, through `FileView.tsx`) draws a .docx with docx-preview (Apache-2.0)
  in a shadow root: sizes, bold, indents, borders (none where the table has none), pages. Read-only; tab `::lib:word:<path>` (`WORD_TAB`), files from
  outside Drift (File > Open, File Explorer) as `::lib:word:outside/<name>`, bytes kept in `outsideWord` while Drift runs. "Edit a copy" = `wordCopy`
  (the usual .ddoc copy). Alt chunks, comments and tracked changes are off; links only open in the browser (http/https/mailto) or jump inside.
  "Exact layout" files (scanner apps' Word copies, PDF-to-Word converters): `src/views/docxExact.ts` reads document.xml and, before drawing, pins
  paragraphs with page-anchored `w:framePr` at x / y / width (absolute in the page's `section`), stretches runs by `w:w` (scaleX), and puts
  `wp:anchor behindDoc="1"` pictures measured from the page under the text (`.drift-behind`, z-index -1). Paragraphs are matched to
  docx-preview's parsed ones in order by their text; drawings in order. Other files are drawn exactly as before.
- **PDF viewer** (Nov 30, 2026; `pdfView`, on unless switched off because the owner asked for it; Settings > Editor): `src/views/PdfView.tsx` (tab `::lib:pdf:<path>` (`PDF_TAB`), outside files
  as `::lib:pdf:outside/<n>/<name>`; App.tsx loads one small lazy `src/views/FileView.tsx` that picks the Word view or PdfView, and both kinds of
  outside file share one Map, `outsideWord` = `{ data, path }`) on pdf.js (`pdfjs-dist`, pinned, Apache-2.0; `src/views/pdfjs.ts`, imported
  dynamically by PdfView). App.tsx's zoom keys (Ctrl+= / − / 0) and Print (Ctrl+P, tab menu) go to the open PDF tab through a `drift-pdf`
  window event (`pdfAct`), never to the note zoom or the WebView's own print; `startPrint` toasts on tabs with no page (Word view, Home). Only pages
  near the screen are drawn (one IntersectionObserver, one page at a time, canvases given back when far); text layer for select / copy; find
  by splitting the text layer's spans; links: web / mail through `openLink`, inside jumps; bookmarks + page pictures; place and zoom in
  localStorage `drift-pdf-place`. **No network, no scripts:** the worker and `/pdfjs/` files (cmaps, symbol fonts, wasm decoders, icc) come
  from the app (`pdfAssets` in vite.config.ts copies them into `dist/pdfjs`; never quickjs). Print = `src/views/pdfPrint.ts` (150 dpi pictures
  in `#print-root.pdf-print`, paper per page size; `clearPrint` empties it and frees the pictures on `afterprint`, when the tab closes and
  at the next print). Canvases are capped by area and by side (16k); page pictures in the side list and `![[file.pdf]]` pictures too (a
  canvas the browser refuses = the embed falls back to a link). "Open in the default app" = Rust `open_pdf_default` (`.pdf` only; notes folder or `Picked`).
  `![[file.pdf]]` = first page as a picture (`embedPicture`, from deepLinks.ts). Nothing is ever written to a PDF. `.pdf` is not in
  `fileAssociations` (the installer would take over PDFs).
- `src/lib/docx.ts` — Word import (mammoth) / export (docx). With `docxView` on, `docxToHtml(data, keepLook)` also keeps font sizes set on
  the text (`driftsz-*`), left / hanging indents (`driftind-*`, `drifthang-*` → `data-indent` / `data-pstyle`) and borderless tables (`tableBorders()`
  reads document.xml + styles.xml with fflate → `data-tstyle="layout"`). First-line indents follow the page's "Indent first lines". `src/lib/md.ts` — markdown + word count.
- **Drift connector** (Dec 20, 2026; `server/connector/`, its own Node program): an MCP server that works on the notes folder, run by the AI apps
  on this computer over stdio. `vault.mjs` = every file rule (paths through `full()`: inside the folder, no hidden folders, no shortcuts out; `create` = free
  name, `change` = Version history copy first + the AI's `version` checked + temp file swapped in; `trash` = `.drift/trash`, never for good, off unless
  `DRIFT_CONNECTOR_TRASH=1`; fixed folders stay put), `front.mjs` = a copy of the front matter parts of `src/lib/tags.ts` (change both), `formats.mjs` = .ddoc /
  .dbase / .excalidraw / .dform as words and back, `tools.mjs` = the tools (read ones marked `readOnlyHint`), `stdio.mjs` = the server. `npm run test:connector`.
  (The home-server version with sign-in was cut on Dec 21, 2026.)
  **Per computer (Dec 20, 2026; the owner's pick: Connect buttons in Drift, one computer at a time, no home server needed):**
  `scripts/connector-bundle.mjs` (end of `npm run build`) packs it with esbuild into `dist/connector/drift-connector.mjs`. `src/ui/AiApps.tsx` (lazy, Settings > Connections, desktop only)
  shows the state and calls `aiapps.rs` (`ai_status`, `ai_connect`, `ai_disconnect`, `ai_refresh` after updates). Claude desktop = .mcpb (its own Node), Claude Code and Codex need Node.js.
- `src/plugins/` — plugin API and built-in plugins.
- `src/lib/collab.ts` + `src/ui/SharePanel.tsx` + `server/relay/` — live sharing (Yjs). Relay runs on the home server (the owner wants to own it: no Cloudflare, Dec 21, 2026); the Share box's "Invite someone to this page" (`live` on SharePop) uses Settings > Sharing's server, else the first workspace server (`shareConf`); someone who joins with no server of their own keeps the invite's.
  **Drift accounts** (Dec 21, 2026): `api/account.ts` on the Drift site (Neon `drift_users`, `drift_sessions`, `drift_shares`; passwords PBKDF2; invite only unless the site has `DRIFT_OPEN_SIGNUP=1`; the owner's Drift can add / reset people with the site key), `src/lib/account.ts` + `src/ui/AccountSettings.tsx` (Settings › Account) + `src/ui/SignIn.tsx` (the sign-in page when Drift opens until you sign in or pick "Use without signing in", `signinSkipped`; all lazy). The Share box shares a live page with a person by name (`shareTo`); their Drift asks about it at startup and on focus, at most every 15 min (inbox effect in App.tsx). Rooms
  in `.drift/shared.json`. Shared notes take their text from the room only: never push file text into a shared editor.
- **Save to Drift from Claude** (Dec 28, 2026; the owner's pick, replaces the Google Drive copy): he says "save this to Drift" or "open my mule deer research" in any Claude chat, works on the page, and saves it back.
  **Always one page, never two; older versions in Version history.** `api/mcp.ts` = the Claude connection (a custom connector, so phone too; `save_to_drift`, `open_from_drift`, `list_drift_pages`; no delete) → saves wait in
  Neon (`drift_sent`, `api/_send.ts`) → his home server's User Script (`public/drift-pickup.sh`, every 5 min) collects them through `api/send.ts` and writes `Notes/<folder>/<title>.md` with `source: Claude`; Syncthing does the rest.
  `drift_shelf` = the copy Claude opens: only pages with `source: Claude` (and Notes/Reference), kept in step by the script with his own edits, moves and deletes; the rest of his notes never leave his computers. An update needs the
  `version` from opening (`words()` in the script and `words` in `_send.ts` must stay the same), so an old copy can't write over newer words. Before an update the script puts the old text in `.drift/updates/Notes/<page>/<stamp>.md`
  (synced, 50 a page), and `history.rs` `list` / `read` / `move_page` show those with the page's own copies. `/claude` (`public/claude.html`) = sign in, make the link and the script; two keys, only hashes kept, new ones stop the old.
  "Nothing waiting" is remembered in Vercel's Runtime Cache for an hour, and the script only reports pages when one changed, so the free database can sleep: don't take that out. The script must work with only bash, curl and php (Unraid).
- **Galaxy** (`src/views/GraphView.tsx`, d3-force, lazy; tab `::graph`, Ctrl+G, Tools › Galaxy): every page and doc as a star, links as lines.
- **Publish to the web** (`publishOn`, on unless switched off; `src/lib/publish.ts` + `src/ui/PublishBox.tsx`; a page's ··· menu): a read-only copy on the Drift site
  (`api/pages.ts` saves, `api/p.ts` shows it at /p/<id>), Neon table `drift_pages`. Renames follow (`followRename`).
- `src/plugins/updraft.ts` + `src/ui/UpdraftPanel.tsx` — Updraft links (`[[updraft:meeting/<id>|Title]]`, `updraft:dictation/<time>`), Galaxy toggle.
- `src/lib/fonts.ts` (PC fonts via `system_fonts`, packs loaded at idle) + `src/lib/fontPacks.ts` (Settings > Fonts downloads to `.drift/fonts`).
- `src/ink/` (types, InkSurface, InkToolbar) — the older drawing engine (new boards are whiteboards, see Whiteboard below; this still runs `.dcanvas`
  files and the Draw button in docs) (perfect-freehand): pen/pencil/highlighter, eraser, shapes,
  text, select/move/resize, pressure, stylus eraser, palm rejection. Used by `src/views/CanvasView.tsx` (canvas mode,
  `.dcanvas` JSON files, endless pan/zoom) and by docs (Draw button; drawings saved as `ink` in the `.ddoc`).
- **Whiteboard** (Nov 23, 2026; `whiteboardOn`, on unless switched off because the owner asked for it): `src/whiteboard/Board.tsx` + `board.css` = the real Excalidraw editor
  (`@excalidraw/excalidraw`, MIT), loaded only when a board opens. A board is an `.excalidraw` file with kind `canvas`:
  `views/CanvasView.tsx` is the door for both (`readCanvas` gives `{ ex: text }` for a board, the default export shows `Board` for those
  and the old ink canvas for `.dcanvas`; `newBoard()` picks what New makes), so App.tsx barely knows boards exist and the startup bundle
  stays small. Board text is written 350 ms after the last change. Follows dark / light through `data-mode`; main colors tied to the
  theme in board.css. **No network:** `vite.config.ts` (`excalidrawFonts`) serves the fonts from node_modules in dev and copies them to
  `dist/excalidraw/fonts` on build (not the 13 MB Xiaolai font); `EXCALIDRAW_ASSET_PATH` is set before the import. If a local font
  ever fails Excalidraw tries a CDN, which the app's CSP blocks: keep the fonts local. "My library" lives in
  `.drift/whiteboard-library.excalidrawlib`. `formsOn` is on by default too, and the New menus always list Form and Diagram.
  **HVAC wiring shapes** (`src/whiteboard/hvac.ts`, built when a board opens, after the fonts are in): the draw.io HVAC Wiring parts list as
  whiteboard library items (12 wires in trade colors, 37 boards / parts / accessories). Every terminal is its own small box on the part's
  edge, colored by its name (`colorOf`), and comes after the captions in the element list so a wire sticks to the terminal and not to
  the "24V" caption beside it. Items carry `drift-hvac-` ids (`hvacIds.ts`) and are never written into the owner's own library file. Change a
  part here only (draw.io was cut on Dec 21, 2026). Home's top row has a Whiteboard button
  (`onNew` takes a command id for those).
  **Library pages** (Nov 23, 2026, evening; the tidy menu's tabs and "menu follows the page" were cut Dec 21, 2026; the owner found one mixed Docs list murky): the tidy menu's tab line is Notebooks · Notes · Docs · Boards · Forms.
  `src/lib/docKinds.ts` says what a file is (`kindOf`) and where it shows (`shelfOf`: docs = documents + databases, boards = whiteboards +
  diagrams, forms). Nothing moves on disk: Boards and Forms are flat lists of files that live in Docs (`shelfFiles`; Forms also lists the
  "<form> answers" folders, `answersOf`), and the Docs tree leaves those kinds out (`docsOnly`). Each tab's own buttons sit on the
  `.tabhead` line under the tabs with a count; CSS "Five tabs" at the end of app.css (the menu's default width follows the five words,
  and in a narrow menu the tabs that aren't open show their icon). Library pages: `::lib:docs`, `::lib:boards`, `::lib:forms`
  (`DOCS_LIB` in App.tsx; LibraryView `shelf` prop, `SHELVES`; kind cards = `KIND_LOOK` + `.kindcard`). Commands `boards` / `allforms`
  and Home's tiles open those pages. Whiteboard and Forms take no row in Tools while the tidy menu is on. The old menu, the folded
  strip, tablet and phone keep Notebooks · Docs · Files with everything in Docs.
  **Board pictures:**
  a whiteboard's or diagram's library card shows what is on it (`boardPicture` / `KindCard` in LibraryView.tsx: a whiteboard's shapes
  redrawn as a plain SVG from the file, no Excalidraw loaded; a `.drawio.svg` as an `<img>`), on `--paper`. Nothing from a file goes in as HTML.
- `src/editors/Rulers.tsx` (View > Rulers, page `sides` margins; since Nov 23, 2026 a slim 16px strip with no box: the text area is lit, the
  margins fade into the background, inch numbers + half and quarter marks, small pointer markers with a 12px grab area, and a guide line
  across the page while one is dragged (`data-drag`). They sit 16px off the page (`--rg`; the owner found 6px too tight). CSS at "Rulers" in app.css. Snap is still 1/8 inch.) · `src/ui/Pickers.tsx` (typed size box) · `src/ui/TableGrid.tsx` (table picker, lazy) · `src/lib/cleanup.ts` (Clean up text).
- `src/lib/layout.ts` — Desktop / Tablet / Phone layouts (`data-layout` on <html>, CSS at the end of app.css), long-press = right-click,
  `isIOS`. Rust: computer-only parts (terminal, updater, hotkeys, single-instance, trash) are `#[cfg(desktop)]`; on iPhone/iPad
  deleting moves to `.drift/trash`. `npm run ios:init` / `ios` / `ios:build` on the Mac. `capabilities/desktop.json` = computer-only perms.
- `src/ui/mediaChip.ts` + `src/editors/mediaChips.ts` + `AudioClip` in docExtras — audio clip and dictation chips with a waveform.
- Home menu (arrow next to Open): `favorites` / `recents` in settings.
- **Themes** (Drift shows 5 since Dec 21, 2026: Drift, Dark, Light (= Powder), Mocha, Latte; `KEEP` in `src/lib/themes.ts` + `KEEP_THEMES` in settings.ts, which moves a saved
  look that's gone to Drift or Latte. `theme/` keeps every look for the owner's other apps; Settings > Look has the picker): the list is `theme/themes.json`, read through `src/lib/themes.ts`, which only
  late-loading parts import (Settings, Canvas, Terminal) so the startup bundle stays small. App.tsx sets `data-theme` and reads dark / light
  from the look's own `color-scheme` into `data-mode`; glass is off on light looks. In CSS say `:root[data-mode='light']`, never one look's
  name. Ctrl+Shift+L = `flipTheme()` (last dark / last light). Terminal colors come from `theme/tokens.json`. Adding a look: `theme/README.md`.
- `src/editors/mdLang.ts` — markdown highlighting, loaded right after startup (keeps the main bundle small) `findLanguage` maps
  what's typed after ``` (py, ps1, c#, yml…) to a language.
- Code in notes: `src/editors/codeTheme.ts` (`codeHighlighter` puts `.syn-*` classes on code, `CODE_LANGS` = the ``` picker, `LANG_ALIAS`),
  `src/editors/codeView.ts` (each ``` block in a dark box with its language top right, visible lines only), `src/lib/codeHighlight.ts`
  (colors code on the finished page; lazy, called from mdhtml.ts). Colors are `--syn-*` in `theme/tokens.css`; print uses Latte colors.
- Focus mode (`focusOn`, off by default; Settings > Editor; F11, View > Focus mode, Ctrl+K "Focus mode"; Esc / F11 leaves): `focusMode`
  in App.tsx sets `data-focus` / `data-focus-tw` / `data-focus-dim` + `--focus-w` on <html> and full screen (`allow-set-fullscreen`).
  One CSS block ("Focus mode", end of app.css) hides the chrome. `src/editors/focusMd.ts` (lazy, MarkdownEditor `focus` prop):
  typewriter + `cm-fcur` on the current paragraph. `src/editors/focusDoc.ts` (in DocEditor): TipTap Focus (`has-focus`) + typewriter
  that reads `data-focus-tw`. `src/ui/Focus.tsx` (lazy): info corner, Exit focus button, goal line (`focusGoal`), Esc.
- `src/lib/comments.ts` + `src/ui/Comments.tsx` — doc comments (side panel, replies, resolve, @mentions). Threads live
  inside the .ddoc; the text they point at has a `comment` mark (`CommentMark` in docExtras.ts). Bell + mention alerts in App.tsx.
- Right-click: App.tsx swaps the built-in Windows menu (it ignored Drift's size) for Drift's own (Cut/Copy/Paste/Select all on text boxes). Shift+right-click = built-in.
  Empty space anywhere (left menu, Home, libraries, tab bar…) gets `blankMenu(dir)` in App.tsx: `newItems(dir)` (also used by `menuFor`) + Home / libraries / Settings.
  Screen type (`screenType`, Settings > Look > Screen, View > App size): `SCREENS` in `src/lib/system.ts` sets what Auto size aims for.
  Auto size goes by the screen's long and short sides (a monitor on its side counts the same): 1080 tall = 80%, 1440 tall = 105%.
- **Text size** (`textSize`, Settings > Look > App text size, View > Text size, default 115%): words only, bars and buttons keep
  their size. `vite.config.ts` multiplies every px font size in the app's CSS by `--tx` at build time, so write plain
  `font-size: 12px` and never add `--tx` to a font size by hand. Left alone: print, the pinned quick-note window, node_modules,
  and any size written with var() or calc() (pin a size with `calc(12px)`). Rows that grow with the text are at the end of app.css.
  Docs: "Fit page width" may grow the page back to real size when App size is under 100% (`appScaleNow()`).
- `src/lib/platform.ts` — Mac vs Windows: shows ⌘ ⌥ ⇧ shortcuts on the Mac. `src-tauri/tauri.macos.conf.json` puts the
  Mac's own window buttons top left (Drift's own buttons are hidden there).
- `src/lib/formats.ts` — Save as: .rtf, .odt, .epub (plus md/txt/docx/html/pdf in `exportCurrent`, App.tsx). Loaded only when exporting.
- `src/lib/modes.ts` + `src/ui/ModesDialog.tsx` — Work / Personal modes (`.drift/modes.json`; `modesOn`/`mode` in settings, off by default).
  Anything not in a mode shows in every mode. Sidebar multi-select (Ctrl/⌘-click, Shift-click) → `bulk` in App.tsx.
- **`forms-core/`** (Nov 2026) — the form engine shared with Airflow Design's job forms; **this is the master copy** (read
  `forms-core/README.md`). Drift's Forms app (`src/forms/`, Tools › Forms, + › Form; the share page is `site/f.html` + `site/form/`, served at /f/<id>, with `api/f.ts` and `api/forms.ts`) uses it too. Plain TS, no app imports. forms-core 2 adds: photo questions (Drift saves them in `<form> answers/photos/` through
  `FormHostContext`; the web page says "add it in the app"), repeat groups (`group`: one card per copy, answers `<prefix><n><id>`, `@id` =
  sibling), "done right?" checks (`check` → pseudo question `::anycheck`), `either`, `keep`, `buttons`, ops `>=` `<=` `answered, not`,
  `onePage`, `perSystem` (systems bar in Preview & fill; extra systems saved under `systems` in the answer file). Never rename or remove
  a field or an answer key (Airflow's saved answers and Parts Picker read them). `npm run test:forms` builds `forms-core/forms-core.js`
  (window.FormsCore, for Airflow) and runs the engine checks; copy the whole folder to Airflow after a change.
- `src/grammar/` — Grammar (Wordly, built in; `grammarOn`, off by default; Settings > Grammar, Ctrl+Alt+G = side panel). All lazy:
  `engine/` (plain TS, no app imports: rules, spell, scoring, tone, rewrite, voice; `lexicons.ts` and `lexicons-extra.ts` are generated, never
  edit by hand; `extras.ts` = Drift's own corrections and checks on top of Wordly's rules, on in the app, off in the comparison test),
  `worker.ts` + `client.ts` (engine runs in a background worker; word list `src/grammar/en.json.gz`), `controller.ts` (open editors,
  check 450 ms after typing stops, card / panel state), `cm.ts` (notes + text files) and `pm.ts` (docs) draw the underlines,
  `GrammarUI.tsx` (card, side panel, bottom-bar chip), `GrammarSettings.tsx`, `user.ts` (`.drift/grammar.json`: dictionary, ignored rules,
  word packs, skipped pages, dismissed suggestions), `packs.ts` (HVAC word pack), `grammarLevel` (Light / Standard / Everything),
  `markdown.ts` (front matter, code, links, tags are skipped in notes). MarkdownEditor takes a `grammar` prop; DocEditor reads the setting.
  `autocorrect.ts` + `engine/autocorrect.ts` = fix common typos as you type (`grammarAutocorrect`, off by default). Ctrl+. = suggestion at the
  cursor; right-click fixes come through `window.driftGrammarMenu` (set by GrammarLayer, read in `editorMenu`); "Wrong?" writes `.drift/grammar-feedback.md`.
  `boxes.ts` = Grammar in the small text boxes (quick note, jot box, pinned note, comments, forms): a see-through copy over the focused
  `<textarea>` carries the underlines; mark a box `data-nogrammar` to leave it out.
  `harper.ts` = Harper, an optional second engine (`grammarHarper`, off by default; `harper.js`, Apache-2.0, a 20 MB WebAssembly file loaded in
  the worker only when the switch is on; needs `'wasm-unsafe-eval'` in the CSP). It only adds findings where Wordly found nothing.
  Text never leaves the computer. `npm run test:grammar` must pass (it compares against Wordly's own answers). See `docs/GRAMMAR.md`.
- Top bar (Nov 15, 2026): menu button, Drift, Back / Forward, then File Edit View Apps Insert Format Tags Help. The Toolbar menu is View > Toolbar
  buttons…. The Save button only shows while autosave is off. No Add-ons button (Tools in the left menu replaced it).
- **Updates** (`docs/RELEASING.md`): `src-tauri/src/updates.rs` (`update_check` reads this repo's latest release's `latest.json`; `update_install`) + `checkForUpdates` in
  `src/lib/system.ts`. Settings > About: `updateAuto` (on: checks 30 s after start + every 6 h, `.updpill` "Update ready" in the top bar). Builds come from Actions > Release,
  signed with the owner's key; `Drift-Setup.exe` is the permanent download name.
- `src-tauri/src/lib.rs` — file commands, Recycle Bin, localhost MCP caller, app plugins.
  Opening from File Explorer (double-click / Open with): the file path arrives as a command-line argument (`.setup` on first start,
  the single-instance callback when Drift is already open). `queue_launch` adds it to `Picked` and the `Launch` list and emits
  "drift-open-files"; `src/lib/launch.ts` (lazy, after the notes list loads) calls `launch_files` and opens each one through
  `openOutside` in App.tsx (same as File > Open: .docx becomes a .ddoc copy, the rest open where they are). File types: `fileAssociations`
  in tauri.conf.json (md, ddoc, docx, yaml/yml).
- `src/editors/codeFile.ts` — YAML, JSON, XML, INI, TOML open in Notepad mode with colors, line numbers, 2-space Tab and a
  problem check (YAML: the `yaml` package, ISC; JSON: JSON.parse) — red underline, gutter marker, F8 = next problem. Loaded only when such
  a file opens (`CODE_FILE` in MarkdownEditor.tsx). Grammar stays off on these files.

## Checks before every pull request
`npm run typecheck`, `npm run build` (watch the main bundle size), `cargo check` in `src-tauri`.
Touched `theme/`? Also `npm run test:theme` (every look sets every color, text contrast, data files in step).
Touched `src/grammar/`? Also `npm run test:grammar`. Touched `forms-core/`? Also `npm run test:forms`. Touched sync code (`src/lib/syncSafe.ts`, `src-tauri/src/syncsafe.rs`, saving or the sync check in App.tsx)? Also `npm run test:sync` and `cargo test`.
Touched version history (`src/lib/history*.ts`, `src-tauri/src/history.rs`, `src/ui/History.tsx`)? Also `npm run test:history` and `cargo test`.
Touched databases (`src/views/BaseView.tsx`, `src/views/baseMath.ts`)? Also `npm run test:bases`.
Touched workspaces or sharing (`src/space/`, `src/lib/spaceFolders.ts`, `server/relay/`, `hub.rs`, `spaces.rs`)? Also `npm run test:space` (both servers) and `cargo test`.
Touched search inside files (`src/lib/officeText.ts`, `fileText.ts`)? Also `npm run test:filetext`.
Touched the journal (`src/lib/journal.ts`, `openDay` / `writeDay`)? Also `npm run test:journal`.
Touched collections or Edgeless (`src/lib/collectionParts.ts`, `edgeParts.ts`, `EdgePage.tsx`)? Also `npm run test:collections` (and `test:space` for merging).
Touched board tools (`src/whiteboard/board*.ts`, `BoardBar.tsx`)? Also `npm run test:boards`.
Touched writing without symbols (`src/editors/cleanWrite*.ts`)? Also `npm run test:write`.
Touched slides (`src/lib/slideParts.ts`, `src/views/Slides.tsx`)? Also `npm run test:slides`.
Touched page tools (`src/editors/blockParts.ts`, `pageTools.ts`)? Also `npm run test:blocks`.
Touched reminders (`src/lib/remindParts.ts`, `repeatParts.ts`, `src/fresh/Remind.tsx`, `repeatTicks`)? Also `npm run test:remind`.
Touched links (`src/lib/links.ts`, `src/lib/linkParts.ts`, `src/lib/deepLinks.ts`, `openLink` / the link index / the rename in App.tsx)? Also `npm run test:links`.
Touched merge and split (`src/ui/Composer.tsx`, `src/lib/composerParts.ts`, `syncsafe::write_if_stamped`)? Also `npm run test:composer` and `cargo test`.
Touched read aloud (`src/readaloud/`, `src-tauri/src/voice.rs`)? Also `npm run test:read` and `cargo test voice`.
Touched `server/connector/`? Also `npm run test:connector`.
Touched save to Drift (`api/_send.ts`, `api/send.ts`, `api/mcp.ts`, `public/drift-pickup.sh`)? Also `npm run test:send`.
Touched the OneNote import (`src/lib/mhtParts.ts`, `importMht`)? Also `npm run test:onenote`.
Touched text diagrams (`src/lib/textDiagram*.ts`, `src/diagramFrame/`, `diagram-frame.html`, the mermaid part of mdhtml.ts)? Also `npm run test:diagrams` and `scripts/diagrams-hostile.mjs` on the built app.
Try the change in `npm run dev` (browser preview) and, for anything touching files or the window, `npm run app`.

<!-- app-team:begin -->
## App team
This app uses the shared app team (repo app-team). This app's own rules win over the team's files, except on the owner's firm rules for all his apps: one family look, every feature free forever, nothing private in the code, and what waits for his go. An older rule here that says otherwise? Follow the firm rule and tell the Lead, who gets the old line fixed.
- "The owner" is the person this app belongs to. In the thread they talk to, you're the Lead: follow `.team/lead.md`. With a job card, you're a helper: follow `.team/rules.md` and the role it names, and skip the Lead's files.
- **All of this app's rules count for both Claude and Codex.** If `CLAUDE.md` holds more than a line that points here, those are rules too. Codex: read it, and when it's long, search it for the parts your job touches. New rules go in this file.
- **Team scripts** run as `.team/run.cmd X.py`, in PowerShell or Git Bash. It finds a Python even when `python` isn't there.
- **Start by getting the latest,** work on a branch, and push before you stop. The owner works from several computers.
- **Every agent keeps the board true.** New thread: read it with `.team/run.cmd board.py`. Before starting, find or create its issue and `--take "Job (#12)"`. Pick one up from another chat: `--take` with `--from`. Changed or stopping: `--update`. Finished: `--done`, in the same turn. Helpers only use `--note`. The exact lines are in `.team/board.md`. Only `docs/milestones.md` may also track goals. Follow `.team/showcase.md` for visible changes, proven milestones and screenshots.
- **One repo per app.** The board, directions and job issues are in this app's own repo, and that can be public: nothing private on them, no open security hole, nothing about money. The business page and server plan go in the owner's own notes, never on GitHub.
- **He never waits for tests.** A change goes to a preview link he can try within minutes, then you start his next job. Full checks run later, in one batch, before the main version: `.team/previews.md`.
- **Stop and ask first:** database changes, deleting data, sign-in, payments, who can see what, anything public, anything that costs money.
- **The owner's newest direction wins** over older docs, screens and your own memory. Before you change how something looks or works, run `.team/run.cmd directions.py WORD`. A new one? The Lead writes it there in the same turn (`.team/directions.md`).
- **One family look for every app:** `.team/family-look.md`. No fonts, text sizes or colors written by hand.
- **No personal info or keys** in code, commits, pull requests or sample data. Write "the owner", never a name.
- **Use the team's skills.** They are our set ways of doing a job, the same for Claude and Codex: a wish or change `brief`, a new app idea `team-idea-check`, building a new app `team-new-app`, one feature from screen to data `team-feature`, a bug `team-fix`, going public `team-launch`, servers and costs `team-scale`, a check or a messy app `team-review`, junk files `team-cleanup`. No skill button? Read `.agents/skills/<name>/SKILL.md`. Where a general add-on skill covers the same thing, like brainstorming, planning, branches or reviews, the team's way wins.
- No favourites between Claude and Codex. The Lead picks with `.team/lead.md`, `.team/models.md` and `.team/scoreboard.md`, and hands work over with `.team/handoff.md`.
- Plain words to app words: search `.team/word-book.md` and `.team/my-words.md`.
- Don't edit the team's files here. Change them in the app-team repo, then run its installer. `.team/my-words.md`, `.team/scoreboard.md` and `.team/app.json` are the exceptions.
<!-- app-team:end -->
