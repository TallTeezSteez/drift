# Drift

Drift is a Windows and Mac writing app that keeps notes and documents in a folder you own.

- Write plain text and Markdown notes without an account.
- Lay out pages with footnotes, comments and suggested edits.
- Keep a daily journal alongside your notes.
- Map ideas on a canvas or in a mind map.

![Drift with sample data](docs/showcase/1.jpg)

## Get started

- **Download for Windows:** [Drift-Setup.exe](https://github.com/TallTeezSteez/drift/releases/latest/download/Drift-Setup.exe). If Windows says "Windows protected your PC", click **More info**, then **Run anyway**. After that it updates itself.
- **No account needed.** Everything works without signing in, and nothing leaves your computer unless you share it.

## What's in it

- Markdown pages, Notepad-style text files, and Word-style docs with real pages, footnotes, comments and suggested edits
- Quick notes from anywhere, a journal, reminders and repeating to-dos
- Tables with board, calendar, timeline and chart views, and an endless canvas with mind maps and storyboards
- Links between pages, a map of all of them, and search that also looks inside PDF, Word, Excel and PowerPoint files
- Version history, so an older copy of a page is always there
- Spelling and grammar help that runs on your computer
- Opens and saves Word files, and brings in OneNote pages
- Lets Claude and Codex read and write your notes, if you connect them

Notes live in `Documents\Drift` as `.md` and `.txt` files, so Obsidian and Notepad can open them too. Sync them with Syncthing, OneDrive or anything that copies folders.

## Build it yourself

You need [Node.js](https://nodejs.org) and [Rust](https://rustup.rs).

```
npm install
npm run app      # the app, with live reload
npm run dev      # a preview in the browser
npm run dist     # an installer
```

## The site and sharing (optional)

Forms, publishing a page, sharing by name and saving from Claude use a small site: this repo on [Vercel](https://vercel.com) with a [Neon](https://neon.tech) database, both free. Only people you add can have an account on it.

1. Import the repo in Vercel, then connect a Neon database under **Storage**.
2. Add `DRIFT_FORMS_KEY` (a long random password) under **Settings > Environment Variables**, and redeploy.
3. In Drift, open a page's **···** menu, click **Publish to the web**, and put in the site's address and key. Then add yourself and the people you share with in **Settings > Account**.

Writing on a page together also needs the small server in [server/relay](server/relay/README.md), on a computer that stays on.

Rules for coding agents: [AGENTS.md](AGENTS.md). Putting out a release: [docs/RELEASING.md](docs/RELEASING.md).

## License

[MIT](LICENSE). What Drift is built with is listed in [docs/LICENSES.md](docs/LICENSES.md).

### Credits
Fonts: IBM Plex, Inter, Lora, Merriweather, Source Serif 4, Atkinson Hyperlegible, Nunito, JetBrains Mono, Caveat
(all SIL OFL). Libraries: CodeMirror, TipTap, marked, marked-footnote, KaTeX, mammoth, docx, d3-force, fflate,
turndown, lucide, Tauri (all MIT, BSD or Apache-2.0). Colors: Catppuccin (MIT). Grammar's word list: pyspellchecker (MIT). Grammar's phrase lists: cliches, retext-simplify,
hedges (MIT). Grammar's optional deeper check: Harper (Apache-2.0, Automattic), used unchanged from the `harper.js` package.
Word exact view: docx-preview (Apache-2.0, Volodymyr Baydalka), used unchanged from the `docx-preview` package, with JSZip
(dual-licensed MIT or GPL-3.0; Drift uses it under MIT).
Reading: ts-fsrs (MIT) for the Daily Review; the Drift site cleans saved pages with Defuddle (MIT) and linkedom (ISC).
