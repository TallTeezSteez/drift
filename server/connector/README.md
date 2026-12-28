# Drift connector (Claude, ChatGPT, Codex)

The small program that lets Claude, ChatGPT and Codex use Drift: search, read, make pages, quick notes, journal days,
docs, tables, whiteboards, change pages, tags and properties, rename, move, and move things to the trash.
It runs on this computer, started by the AI app itself, and works on the notes folder (`DRIFT_NOTES`). Drift reloads an
open page when it changes.

## What it will never do

- Leave the notes folder, open Drift's hidden folders (`.drift`, `.stfolder`), or follow a shortcut out.
- Overwrite anything: new files get a free name ("Plan 2.md", in any letter case); a change keeps the old bytes in
  Version history first (`.drift/history`, same names as Drift's) and is refused if the page changed since
  the AI read it (a full rewrite needs the version from reading it). Drift's own housekeeping trims them.
- Delete anything. `trash_page` is off in the version Drift ships.
- Change a page that is shared live (`.drift/shared.json`) or locked in Drift, or a file that isn't plain UTF-8 text.
- Rename, move or trash Drift's fixed folders (Notes, Docs, Files, Inbox).
- Pass on HTML the AI typed into a doc: it shows as text.

## Tools

search, fetch, read_page, list_folder, list_recent, list_tags, create_page (page, doc or text), quick_note, journal,
edit_page (append, prepend, replace_text, under_heading, replace_all), set_properties, move_page, create_folder,
trash_page, list_trash, restore_from_trash, list_versions, read_version, create_table, add_table_row, create_board,
add_to_board. Read tools are marked read-only, so ChatGPT and Claude don't ask before using them.

## How to connect

Drift > Settings > Connections > **AI apps** has a Connect button for the Claude desktop app, Claude Code and Codex.
It sets that app up on this computer only (do it once on each computer). Drift ships this connector as one file
(`stdio.mjs` packed by `scripts/connector-bundle.mjs` at the end of `npm run build`).

## Checks

`npm run test:connector` from the repo root (runs `test.mjs`: every tool, in memory, on a throwaway folder).
