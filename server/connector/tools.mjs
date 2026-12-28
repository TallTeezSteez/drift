// The tools Claude, ChatGPT and Codex get. Every one works on the notes folder through Vault (vault.mjs), so the safety
// rules live in one place. Read tools are marked read-only; nothing here deletes for good or overwrites without a copy.
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { Refused, FIXED, cleanRel, extOf, baseOf, dirOf, stemOf, joinRel, safeName } from './vault.mjs';
import { splitFrontMatter, joinFrontMatter, cleanTag, okKey, okValue } from './front.mjs';
import { mdToHtml, htmlToText, readDoc, newDoc, boardElements, newBoard, readBoard, boardText, below, NEW_TABLE, readTable, inTable, formText } from './formats.mjs';

export const INSTRUCTIONS = `Drift is the user's note app. Everything is plain files in one notes folder on their computer.
Folders: Notes (pages and notebooks: a notebook is a folder in Notes, its sections are folders inside it), Docs (Word-style docs, tables, whiteboards, forms), Files (anything else), Inbox (quick notes), Notes/Journal (one page a day, YYYY-MM-DD.md).
Kinds: .md = page (markdown, front matter for tags and properties; [[Page name]] links to another page; a \`\`\`mermaid block draws a diagram), .txt = plain text, .ddoc = doc (made from markdown here), .dbase = table (its rows are the pages in a folder; columns are their properties), .excalidraw = whiteboard, .dform = form (read only here).
Rules: search or list before you guess a path. Read a page before you change it, and pass its version so a change made meanwhile on another computer is never written over. Every change keeps a Version history copy. trash_page moves things to Drift's trash; nothing is ever deleted for good. Keep pages tidy and in the folder they belong in; ask the owner when unsure where something goes.`;

const TEXT = new Set(['md', 'txt', 'markdown', 'csv', 'json', 'yaml', 'yml', 'toml', 'ini', 'xml', 'html', 'css', 'js', 'ts', 'py', 'ps1', 'sh']);
const KIND = (p) => { const e = extOf(p); if (/\.drawio\.svg$/i.test(p)) return 'diagram'; return e === 'md' ? 'page' : e === 'ddoc' ? 'doc' : e === 'dbase' ? 'table' : e === 'excalidraw' ? 'whiteboard' : e === 'dform' ? 'form' : TEXT.has(e) ? 'text' : 'file'; };
const searchable = (p) => ['page', 'doc', 'text', 'whiteboard', 'table', 'form'].includes(KIND(p)) && !/\.md\.excalidraw$/i.test(p);
const two = (n) => String(n).padStart(2, '0');
const isoDay = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const quickName = (d = new Date()) => `${isoDay(d)} ${two(d.getHours())}${two(d.getMinutes())}.md`;
export const openLink = (p) => `drift://open?page=${encodeURIComponent(p)}`;

const ok = (data) => ({ content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }] });
const no = (msg) => ({ content: [{ type: 'text', text: msg }], isError: true });
const RO = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const CHANGE = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false };

const propValue = z.union([z.string(), z.number(), z.boolean(), z.array(z.string()), z.null()]);
const propsShape = z.record(z.string(), propValue).optional().describe('Page properties (front matter), e.g. {"status": "Doing", "due": "2026-12-24"}. null removes one.');

function checkProps(props) {
  for (const [k, v] of Object.entries(props ?? {})) {
    if (!okKey(k)) throw new Refused(`"${k}" can't be a property name (letters, numbers, spaces, - and _ only; use tags for tags).`);
    if (!okValue(v)) throw new Refused(`The value for "${k}" has to be one line of text, a number, true / false, or a short list.`);
  }
}
const cleanTags = (tags) => [...new Set((tags ?? []).map(cleanTag).filter(Boolean))];

/** Words of any kind of file, as plain text, for reading and searching. */
function asWords(path, text) {
  const k = KIND(path);
  if (k === 'doc') return htmlToText(readDoc(text).html);
  if (k === 'whiteboard') return boardText(readBoard(text));
  if (k === 'form') return formText(text);
  return text;
}

export function makeTools(vault, log = () => {}, opts = {}) {
  /** Live-shared pages take their text from the sharing room, and locked pages are read-only in Drift: hands off both. */
  async function mayChange(p, text) {
    let shared = {};
    try { const dot = await vault.ownIf(); if (dot) shared = JSON.parse(await readFile(`${dot}/shared.json`, 'utf8')) ?? {}; } catch { shared = {}; }
    if (Object.hasOwn(shared, p)) throw new Refused(`${p} is shared live with someone, so change it in Drift instead.`);
    if (extOf(p) === 'md' && splitFrontMatter(text).props.locked === true) throw new Refused(`${p} is locked in Drift. Ask the user to unlock it first.`);
  }
  const changeChecked = (p, make, version) => vault.change(p, make, version, (old) => mayChange(p, old));
  // Words of every page, kept while the file stays the same (by modified time and size).
  const cache = new Map();
  async function words(e) {
    const c = cache.get(e.path);
    if (c && c.m === e.modified && c.s === e.size) return c.w;
    let w = '';
    try { w = e.size <= 2 * 1024 * 1024 ? asWords(e.path, (await vault.read(e.path)).text) : ''; } catch { w = ''; }
    cache.set(e.path, { m: e.modified, s: e.size, w });
    return w;
  }
  const pages = async (folder = '') => (await vault.walk(folder)).filter((e) => !e.dir);

  async function search({ query, folder, kind, limit }) {
    const q = String(query ?? '').trim().toLowerCase();
    if (!q) throw new Refused('Say what to look for.');
    const terms = q.split(/\s+/).filter(Boolean);
    const tag = terms.find((t) => t.startsWith('#'))?.slice(1);
    const hits = [];
    for (const e of await pages(folder ? cleanRel(folder) : '')) {
      if (!searchable(e.path) || (kind && KIND(e.path) !== kind)) continue;
      const name = stemOf(e.path).toLowerCase();
      const w = await words(e);
      const low = w.toLowerCase();
      let score = 0;
      if (tag) { if (!splitFrontMatter(w).tags.includes(tag) && !low.includes(`#${tag}`)) continue; score += 5; }
      const rest = terms.filter((t) => !t.startsWith('#'));
      if (rest.length && !rest.every((t) => name.includes(t) || low.includes(t))) continue;
      for (const t of rest) score += (name.includes(t) ? 10 : 0) + Math.min(5, low.split(t).length - 1);
      const at = rest.length ? low.indexOf(rest[0]) : -1;
      const snip = at >= 0 ? w.slice(Math.max(0, at - 80), at + 160).replace(/\s+/g, ' ').trim() : w.slice(0, 160).replace(/\s+/g, ' ').trim();
      hits.push({ score, modified: e.modified, id: e.path, title: stemOf(e.path), kind: KIND(e.path), snippet: snip, url: openLink(e.path) });
    }
    hits.sort((a, b) => b.score - a.score || b.modified - a.modified);
    return hits.slice(0, Math.min(limit ?? 20, 50)).map(({ score, modified, ...h }) => ({ ...h, changed: new Date(modified).toISOString() }));
  }

  async function readPage(path) {
    const p = cleanRel(path);
    const k = KIND(p);
    if (k === 'file' || k === 'diagram') throw new Refused(`${p} is a ${k}, not something with words to read.`);
    const r = await vault.read(p);
    const out = { path: p, kind: k, version: r.version, changed: new Date(r.modified).toISOString(), url: openLink(p) };
    if (k === 'page') {
      const s = splitFrontMatter(r.text);
      return { ...out, tags: s.tags, properties: s.props, text: s.body };
    }
    if (k === 'doc') { const d = readDoc(r.text); return { ...out, tags: d.tags ?? [], text: htmlToText(d.html) }; }
    if (k === 'table') return { ...out, ...(await tableRows(p, readTable(r.text))) };
    return { ...out, text: asWords(p, r.text) };
  }

  async function tableRows(path, cfg) {
    const rows = [];
    for (const e of await pages(cfg.folder || '')) {
      if (!['md', 'ddoc'].includes(extOf(e.path))) continue;
      let tags = [], props = {};
      try {
        const t = (await vault.read(e.path)).text;
        if (extOf(e.path) === 'md') ({ tags, props } = splitFrontMatter(t)); else tags = readDoc(t).tags ?? [];
      } catch { continue; }
      if (!inTable(cfg, e.path, tags)) continue;
      rows.push({ name: stemOf(e.path), path: e.path, ...Object.fromEntries(cfg.columns.map((c) => [c, props[c] ?? null])) });
      if (rows.length >= 500) break;
    }
    return { table: { rows_from: cfg.folder || 'everywhere', tag: cfg.tag || null, view: cfg.view, columns: cfg.columns }, rows };
  }

  const where = (folder, fallback) => {
    const f = cleanRel(folder ?? fallback);
    if (!f) throw new Refused('Pick a folder inside the notes folder, like "Notes" or "Docs/Plans".');
    return f.split('/').map((x) => safeName(x, true)).join('/');
  };

  const tools = [
    ['search', {
      title: 'Search Drift',
      description: 'Finds pages, docs, tables, whiteboards and forms by name and by the words inside. Every word must match; #tag limits it to a tag. Returns paths to read.',
      inputSchema: { query: z.string().describe('Words to find, e.g. "furnace install checklist" or "#sop".'), folder: z.string().optional().describe('Only look in this folder, e.g. "Notes/Work".'), kind: z.enum(['page', 'doc', 'table', 'whiteboard', 'form', 'text']).optional(), limit: z.number().int().min(1).max(50).optional() },
      annotations: RO,
    }, async (a) => { const results = await search(a); return ok({ results }); }],

    ['fetch', {
      title: 'Open a Drift page',
      description: 'Gives the whole text of one page, doc, table, whiteboard or form by its path (the id from search).',
      inputSchema: { id: z.string().describe('The path, e.g. "Notes/Work/Plan.md".') },
      annotations: RO,
    }, async ({ id }) => { const r = await readPage(id); return ok({ id: r.path, title: stemOf(r.path), text: r.text ?? JSON.stringify(r.rows ?? []), url: r.url, metadata: { kind: r.kind, version: r.version, changed: r.changed, tags: r.tags ?? [], properties: r.properties ?? {} } }); }],

    ['read_page', {
      title: 'Read a page',
      description: 'Reads one page with its tags, properties and version (pass the version to edit tools). Tables come back as their rows.',
      inputSchema: { path: z.string() },
      annotations: RO,
    }, async ({ path }) => ok(await readPage(path))],

    ['list_folder', {
      title: 'List a folder',
      description: 'Lists what is in a folder (Notes, Docs, Files, Inbox, a notebook...). Empty path = the whole notes folder, top level.',
      inputSchema: { path: z.string().optional().describe('Folder path; empty for the top.'), depth: z.number().int().min(1).max(6).optional().describe('How many levels down (default 2).') },
      annotations: RO,
    }, async ({ path, depth }) => {
      const p = cleanRel(path ?? '');
      if (p && !(await vault.isDir(p))) throw new Refused(`${p} is not a folder.`);
      const all = await vault.walk(p, depth ?? 2);
      const shown = all.filter((e) => !/\.md\.excalidraw$/i.test(e.path)).slice(0, 1000);
      return ok({ folder: p || '(notes folder)', items: shown.map((e) => (e.dir ? { path: e.path + '/', kind: 'folder' } : { path: e.path, kind: KIND(e.path), changed: new Date(e.modified).toISOString() })), more: all.length > shown.length });
    }],

    ['list_recent', {
      title: 'Recently changed',
      description: 'The pages changed most recently, newest first.',
      inputSchema: { limit: z.number().int().min(1).max(100).optional(), folder: z.string().optional() },
      annotations: RO,
    }, async ({ limit, folder }) => {
      const list = (await pages(folder ? cleanRel(folder) : '')).filter((e) => searchable(e.path)).sort((a, b) => b.modified - a.modified).slice(0, limit ?? 20);
      return ok(list.map((e) => ({ path: e.path, kind: KIND(e.path), changed: new Date(e.modified).toISOString() })));
    }],

    ['list_tags', {
      title: 'List tags',
      description: 'Every tag used on pages, with how many pages have it.',
      inputSchema: {},
      annotations: RO,
    }, async () => {
      const count = {};
      for (const e of await pages()) if (extOf(e.path) === 'md') for (const t of splitFrontMatter(await words(e)).tags) count[t] = (count[t] ?? 0) + 1;
      return ok(Object.entries(count).sort((a, b) => b[1] - a[1]).map(([tag, pages]) => ({ tag, pages })));
    }],

    ['create_page', {
      title: 'Make a page or doc',
      description: 'Makes a new page (.md, markdown with [[links]] and ```mermaid diagrams), doc (.ddoc, Word-style; written in markdown here) or plain text file (.txt). It never replaces anything: a taken name gets a number.',
      inputSchema: {
        folder: z.string().describe('Where it goes, e.g. "Notes", "Notes/Work/Meetings" (a notebook section) or "Docs/Proposals". Folders are made if missing.'),
        title: z.string().min(1).max(120).describe('The page name (no extension).'),
        content: z.string().max(1_000_000).describe('Markdown.'),
        kind: z.enum(['page', 'doc', 'text']).optional().describe('Default page.'),
        tags: z.array(z.string()).optional(), properties: propsShape,
      },
      annotations: WRITE,
    }, async ({ folder, title, content, kind, tags, properties }) => {
      const dir = where(folder, 'Notes');
      const k = kind ?? 'page';
      checkProps(properties);
      const t = cleanTags(tags);
      const text = k === 'doc' ? newDoc(content, t) : k === 'text' ? content : joinFrontMatter(null, t, content.endsWith('\n') ? content : content + '\n', Object.fromEntries(Object.entries(properties ?? {}).filter(([, v]) => v !== null)));
      const path = await vault.create(dir, `${title}.${k === 'doc' ? 'ddoc' : k === 'text' ? 'txt' : 'md'}`, text);
      log('create', path);
      return ok({ made: path, url: openLink(path) });
    }],

    ['quick_note', {
      title: 'Quick note',
      description: "Saves a quick note in Drift's Quick notes (the Inbox folder), named by the time, like Drift's own quick note box.",
      inputSchema: { text: z.string().min(1).max(100_000) },
      annotations: WRITE,
    }, async ({ text }) => { const path = await vault.create('Inbox', quickName(), text.trim() + '\n'); log('quick', path); return ok({ made: path }); }],

    ['journal', {
      title: 'Write in the journal',
      description: "Adds words to the end of a day's journal page (Notes/Journal/YYYY-MM-DD.md), making the page if the day has none. Default day = today.",
      inputSchema: { text: z.string().min(1).max(100_000), day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('YYYY-MM-DD') },
      annotations: WRITE,
    }, async ({ text, day }) => {
      const d = day ?? isoDay();
      const path = `Notes/Journal/${d}.md`;
      if (await vault.createExact(path, text.trim() + '\n')) { log('journal', path); return ok({ made: path }); }
      const r = await changeChecked(path, (old) => `${old.replace(/\s*$/, '')}\n\n${text.trim()}\n`);
      log('journal', path);
      return ok({ added_to: path, version: r.version });
    }],

    ['edit_page', {
      title: 'Change a page',
      description: 'Changes an existing page, doc or text file. append / prepend add words; replace_text swaps one exact piece of text (it must appear once); under_heading adds words at the end of a heading\'s part; replace_all puts in new text (front matter, tags and properties stay). Version history keeps the old text.',
      inputSchema: {
        path: z.string(),
        version: z.string().optional().describe('The version from read_page (needed for replace_text and replace_all). If the page changed since, nothing is written.'),
        how: z.enum(['append', 'prepend', 'replace_text', 'under_heading', 'replace_all']),
        text: z.string().max(1_000_000).describe('The new words (markdown).'),
        find: z.string().optional().describe('replace_text: the exact text to swap out.'),
        heading: z.string().optional().describe('under_heading: the heading\'s words, without the #s.'),
      },
      annotations: CHANGE,
    }, async ({ path, version, how, text, find, heading }) => {
      const p = cleanRel(path);
      const k = KIND(p);
      if (!['page', 'doc', 'text'].includes(k)) throw new Refused(`edit_page works on pages, docs and text files. ${p} is a ${k}.`);
      if ((how === 'replace_all' || how === 'replace_text') && !version) throw new Refused(`Read the page first (read_page) and pass its version: ${how} needs it, so a change made meanwhile on another computer isn't written over.`);
      const change = (body) => {
        if (how === 'append') return `${body.replace(/\s*$/, '')}\n\n${text.trim()}\n`;
        if (how === 'prepend') return `${text.trim()}\n\n${body.replace(/^\s*/, '')}`;
        if (how === 'replace_all') return text.endsWith('\n') ? text : text + '\n';
        if (how === 'replace_text') {
          if (!find) throw new Refused('Say what text to replace (find).');
          const n = body.split(find).length - 1;
          if (n !== 1) throw new Refused(n ? `That text appears ${n} times. Use a longer piece so it appears once.` : "That text isn't in the page. Read it again and copy the text exactly.");
          return body.replace(find, () => text);
        }
        if (how === 'under_heading') {
          if (!heading) throw new Refused('Say which heading (heading).');
          const lines = body.split('\n');
          const at = lines.findIndex((l) => /^#{1,6}\s/.test(l) && l.replace(/^#+\s*/, '').trim().toLowerCase() === heading.trim().toLowerCase());
          if (at < 0) throw new Refused(`There's no heading "${heading}" in the page.`);
          const lvl = /^#+/.exec(lines[at])[0].length;
          let end = lines.length;
          for (let i = at + 1; i < lines.length; i++) if (/^#{1,6}\s/.test(lines[i]) && /^#+/.exec(lines[i])[0].length <= lvl) { end = i; break; }
          while (end > at + 1 && !lines[end - 1].trim()) end--;
          const listy = /^\s*([-*+]|\d+\.)\s/;
          const tight = end === at + 1 || (listy.test(lines[end - 1]) && listy.test(text.trim()));
          lines.splice(end, 0, ...(tight ? [] : ['']), text.trim());
          return lines.join('\n');
        }
        throw new Refused('Unknown change.');
      };
      const r = await changeChecked(p, (old) => {
        if (k === 'page') { const s = splitFrontMatter(old); return s.front === null ? change(s.body) : `${old.slice(0, old.length - s.body.length)}${change(s.body)}`; }
        if (k === 'doc') {
          const d = readDoc(old);
          if (how === 'replace_all') d.html = mdToHtml(text);
          else if (how === 'append') d.html = `${d.html}${mdToHtml(text)}`;
          else if (how === 'prepend') d.html = `${mdToHtml(text)}${d.html}`;
          else throw new Refused('In docs only append, prepend and replace_all work here.');
          return JSON.stringify(d);
        }
        return change(old);
      }, version);
      log('edit', p);
      return ok({ changed: r.changed, path: p, version: r.version });
    }],

    ['set_properties', {
      title: 'Set tags and properties',
      description: "Sets a page's properties (status, due, owner... shown as table columns) and adds or takes off tags. Only .md pages.",
      inputSchema: { path: z.string(), version: z.string().optional(), properties: propsShape, add_tags: z.array(z.string()).optional(), remove_tags: z.array(z.string()).optional() },
      annotations: CHANGE,
    }, async ({ path, version, properties, add_tags, remove_tags }) => {
      const p = cleanRel(path);
      if (extOf(p) !== 'md') throw new Refused('Properties and tags can be set on .md pages here.');
      checkProps(properties);
      const r = await changeChecked(p, (old) => {
        const s = splitFrontMatter(old);
        const drop = new Set(cleanTags(remove_tags));
        const tags = [...new Set([...s.tags.filter((t) => !drop.has(t)), ...cleanTags(add_tags)])];
        const props = { ...s.props, ...(properties ?? {}) };
        return joinFrontMatter(s.front, tags, s.body, Object.fromEntries(Object.entries(props).filter(([, v]) => v !== null)));
      }, version);
      log('props', p);
      return ok({ changed: r.changed, path: p, version: r.version });
    }],

    ['move_page', {
      title: 'Rename or move',
      description: "Renames a page or folder, or moves it to another folder. Never over something that is there. Drift's fixed folders (Notes, Docs, Files, Inbox) stay put. [[Links]] keep working after a move; after a rename, links using the old name need updating.",
      inputSchema: { path: z.string(), to_folder: z.string().optional().describe('New folder (keeps the name).'), new_name: z.string().optional().describe('New name, without the extension.') },
      annotations: CHANGE,
    }, async ({ path, to_folder, new_name }) => {
      const p = cleanRel(path);
      const isDir = await vault.isDir(p);
      const e = isDir ? '' : /\.drawio\.svg$/i.test(p) ? '.drawio.svg' : extOf(p) ? `.${extOf(p)}` : '';
      const name = new_name ? safeName(new_name, isDir) + e : baseOf(p);
      const to = joinRel(to_folder !== undefined ? where(to_folder) : dirOf(p), name);
      const done = await vault.move(p, to);
      // A page shown as an Edgeless board keeps its drawing next to it: it goes along.
      let note;
      if (!isDir && extOf(p) === 'md' && (await vault.exists(`${p}.excalidraw`))) {
        await vault.move(`${p}.excalidraw`, `${done}.excalidraw`).catch((e) => { note = `The page's Edgeless drawing (${p}.excalidraw) could not go along: ${e.message}`; });
      }
      log('move', `${p} -> ${done}`);
      return ok({ moved: p, now: done, ...(note ? { warning: note } : {}) });
    }],

    ['create_folder', {
      title: 'Make a folder',
      description: 'Makes a folder (a notebook is a folder in Notes; its sections are folders inside it).',
      inputSchema: { path: z.string().describe('e.g. "Notes/Garage build" or "Notes/Garage build/1 Plans".') },
      annotations: WRITE,
    }, async ({ path }) => { const p = where(path); await vault.mkdirs(p); log('folder', p); return ok({ folder: p }); }],

    ['trash_page', {
      title: 'Move to trash',
      description: "Moves a page or folder to the server's trash (only when the user switched it on). Nothing is deleted for good; restore_from_trash puts it back.",
      inputSchema: { path: z.string() },
      annotations: { ...CHANGE, idempotentHint: true },
    }, async ({ path }) => {
      if (!opts.trash) throw new Refused("Moving things to the trash is switched off on this connector (the trash lives only on the server, where Drift can't show it yet). Tell the user which page to delete, and he can do it in Drift.");
      const p = cleanRel(path);
      await mayChange(p, extOf(p) === 'md' ? (await vault.read(p)).text : '');
      const id = await vault.trash(p);
      let note;
      if (extOf(p) === 'md' && (await vault.exists(`${p}.excalidraw`))) await vault.trash(`${p}.excalidraw`).catch((e) => { note = `Its Edgeless drawing stayed: ${e.message}`; });
      log('trash', p);
      return ok({ trashed: p, trash_id: id, ...(note ? { warning: note } : {}) });
    }],

    ['list_trash', {
      title: 'What is in the trash',
      description: 'Pages the connector moved to the trash, newest first, with where they came from.',
      inputSchema: {},
      annotations: RO,
    }, async () => ok(await vault.trashed())],

    ['restore_from_trash', {
      title: 'Take out of the trash',
      description: 'Puts a trashed page back where it was (with a number if that name is taken now).',
      inputSchema: { trash_id: z.string() },
      annotations: WRITE,
    }, async ({ trash_id }) => {
      const list = await vault.trashed();
      const it = list.find((x) => x.id === trash_id);
      const back = await vault.restore(trash_id);
      // Its Edgeless drawing, trashed with it, comes back next to it.
      const pair = it?.from && list.find((x) => x.from === `${it.from}.excalidraw`);
      if (pair && extOf(back) === 'md') await vault.restore(pair.id).then((d) => d !== `${back}.excalidraw` && vault.move(d, `${back}.excalidraw`)).catch(() => {});
      log('restore', back);
      return ok({ restored: back });
    }],

    ['list_versions', {
      title: 'Version history',
      description: "Older copies of a page kept by Version history on the server (newest first). read_version shows one; to go back, edit_page with replace_all.",
      inputSchema: { path: z.string() },
      annotations: RO,
    }, async ({ path }) => ok((await vault.versions(path)).slice(0, 100).map((v) => ({ version_name: v, when: `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)} ${v.slice(9, 11)}:${v.slice(11, 13)} UTC` })))],

    ['read_version', {
      title: 'Read an older copy',
      description: 'Shows one older copy of a page from list_versions.',
      inputSchema: { path: z.string(), version_name: z.string() },
      annotations: RO,
    }, async ({ path, version_name }) => ok(asWords(cleanRel(path), await vault.readVersion(path, version_name)))],

    ['create_table', {
      title: 'Make a table',
      description: 'Makes a table (.dbase): it lists the pages in a folder (optionally only those with a tag), with their properties as columns. Add rows with add_table_row.',
      inputSchema: {
        folder: z.string().describe('Where the table file goes, e.g. "Docs/Tracking".'),
        name: z.string().min(1).max(120),
        rows_folder: z.string().describe('The folder whose pages are the rows, e.g. "Notes/Jobs". Made if missing.'),
        tag: z.string().optional().describe('Only pages with this tag.'),
        columns: z.array(z.string()).max(20).optional().describe('Property names shown as columns, e.g. ["status", "due", "customer"].'),
        view: z.enum(['table', 'board', 'cards', 'list', 'calendar', 'timeline']).optional(),
        group_by: z.string().optional().describe('A property to group by (board columns).'),
      },
      annotations: WRITE,
    }, async ({ folder, name, rows_folder, tag, columns, view, group_by }) => {
      const cols = (columns ?? NEW_TABLE.columns).map((c) => c.trim()).filter(Boolean);
      for (const c of cols) if (!okKey(c)) throw new Refused(`"${c}" can't be a column name.`);
      const rows = where(rows_folder);
      await vault.mkdirs(rows);
      const cfg = { ...NEW_TABLE, folder: rows, tag: tag ? cleanTag(tag) : '', view: view ?? 'table', columns: cols, groupBy: group_by && okKey(group_by) ? group_by : (view === 'board' ? 'status' : '') };
      const path = await vault.create(where(folder, 'Docs'), `${name}.dbase`, JSON.stringify(cfg));
      log('table', path);
      return ok({ made: path, rows_from: rows });
    }],

    ['add_table_row', {
      title: 'Add a row to a table',
      description: "Adds a row to a table: a new page in the table's folder, with the table's tag and the properties you give.",
      inputSchema: { table: z.string().describe('Path of the .dbase file.'), name: z.string().min(1).max(120), properties: propsShape, content: z.string().max(1_000_000).optional().describe('Words on the row\'s page (markdown).') },
      annotations: WRITE,
    }, async ({ table, name, properties, content }) => {
      const t = cleanRel(table);
      if (extOf(t) !== 'dbase') throw new Refused(`${t} is not a table (.dbase).`);
      const cfg = readTable((await vault.read(t)).text);
      checkProps(properties);
      const text = joinFrontMatter(null, cfg.tag ? [cfg.tag] : [], (content ?? '').trim() + '\n', Object.fromEntries(Object.entries(properties ?? {}).filter(([, v]) => v !== null)));
      const path = await vault.create(cfg.folder || 'Notes', `${name}.md`, text);
      log('row', path);
      return ok({ made: path, in_table: t });
    }],

    ['create_board', {
      title: 'Make a whiteboard',
      description: 'Makes a whiteboard (.excalidraw, opens in Drift\'s Boards) from boxes, notes, circles, diamonds and text, with arrows between them. Leave x / y out and they are laid out in rows of 4.',
      inputSchema: {
        folder: z.string().optional().describe('Default "Docs/Boards".'),
        name: z.string().min(1).max(120),
        items: z.array(z.object({
          key: z.string().optional().describe('A short name to point arrows at.'), text: z.string().max(2000),
          shape: z.enum(['box', 'note', 'circle', 'diamond', 'text']).optional(), color: z.enum(['blue', 'green', 'red', 'yellow', 'purple', 'gray', 'none']).optional(),
          x: z.number().optional(), y: z.number().optional(), width: z.number().positive().max(5000).optional(), height: z.number().positive().max(5000).optional(),
        })).max(300),
        arrows: z.array(z.object({ from: z.string(), to: z.string(), label: z.string().max(200).optional() })).max(500).optional().describe('From one item key to another.'),
      },
      annotations: WRITE,
    }, async ({ folder, name, items, arrows }) => {
      const path = await vault.create(where(folder, 'Docs/Boards'), `${name}.excalidraw`, newBoard(boardElements(items, arrows)));
      log('board', path);
      return ok({ made: path, url: openLink(path) });
    }],

    ['add_to_board', {
      title: 'Add to a whiteboard',
      description: 'Adds boxes, notes, text and arrows to a whiteboard, below what is already on it. Arrows can only join new items.',
      inputSchema: {
        path: z.string(), version: z.string().optional(),
        items: z.array(z.object({ key: z.string().optional(), text: z.string().max(2000), shape: z.enum(['box', 'note', 'circle', 'diamond', 'text']).optional(), color: z.enum(['blue', 'green', 'red', 'yellow', 'purple', 'gray', 'none']).optional(), x: z.number().optional(), y: z.number().optional() })).max(300),
        arrows: z.array(z.object({ from: z.string(), to: z.string(), label: z.string().max(200).optional() })).max(500).optional(),
      },
      annotations: CHANGE,
    }, async ({ path, version, items, arrows }) => {
      const p = cleanRel(path);
      if (extOf(p) !== 'excalidraw') throw new Refused(`${p} is not a whiteboard.`);
      const r = await changeChecked(p, (old) => { const b = readBoard(old); b.elements.push(...boardElements(items, arrows, below(b))); return JSON.stringify(b, null, 2); }, version);
      log('board+', p);
      return ok({ changed: r.changed, path: p, version: r.version });
    }],
  ];
  return tools;
}

/** Puts the tools on an McpServer; a refusal comes back to the AI as a plain sentence, anything else as a short error. */
export function addTools(server, vault, log, opts = {}) {
  for (const [name, config, run] of makeTools(vault, log, opts)) {
    server.registerTool(name, config, async (args) => {
      try { return await run(args ?? {}); } catch (e) {
        if (e instanceof Refused) return no(e.message);
        if (e instanceof SyntaxError) return no("That file isn't in the shape Drift writes, so it was left alone.");
        log('error', `${name}: ${e?.message ?? e}`);
        return no(`Something went wrong on the server: ${e?.code ?? 'error'}. Nothing more was changed.`);
      }
    });
  }
}

export { FIXED };
