// Merge and split pages (Obsidian's Note composer). Loaded only when one of them is used (App.tsx `composer`).
// Merge: this page's text goes to the end of another page, links to this page point at that one, and only then this page
// goes to the Recycle Bin. Every step runs only after the one before it worked (rule 3); a step that fails stops
// everything after it and a box says what was and wasn't done. Split: the selection goes to a new page (made first, with a
// free name), then the selection becomes a link to it in one undo step.
// Writing another page goes through the same safe paths as everything else:
// - open (in any pane): saved first, its text kept in Version history (`keepNow`), then the new text is handed to the
//   editors the way the sync reload and Restore do (`swap` = App.tsx restoreVersion), then saved by the normal save;
// - closed: read with its stamp, refused if not clean UTF-8 (U+FFFD), kept in Version history, and written only if the
//   file still has that stamp (Rust `write_text_if`; "changed" = nothing written).
import { useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { fs, baseName, dirName, freeName, stem } from '../lib/fs';
import { resolveLink, wikiName } from '../lib/links';
import { targetTries } from '../lib/linkParts';
import { sameStamp, safeName, type Stamp } from '../lib/syncSafe';
import { readClean } from '../lib/linksParts';
const lossy = (raw: string) => !readClean(raw);
import { getSettings } from '../lib/settings';
import { isMac } from '../lib/platform';
import { cutsFence, mergePages, nameFromSelection, repoint, type Find } from '../lib/composerParts';
import { writeIf } from '../lib/writeIf';
import type { TagStore } from '../lib/tags';
import type { DeepApi } from '../lib/deepLinks';
import { Palette, type PaletteItem } from './Palette';
import { toast } from './store';

type Buf = { kind: string; state: string; tags: string[]; disk?: Stamp | null };
/** What App.tsx lends (built only when Merge or Split is used). */
export interface ComposerApi {
  /** The heading links' helpers: open buffers, the editors in each pane. */
  d: Pick<DeepApi, 'md' | 'focused' | 'tree'> & { buffer(path: string): unknown };
  /** An open page's file text (App.tsx `serialize`). */
  ser(b: Buf): string;
  flush(path: string): Promise<void>;
  /** Restore's hand-off: flush, keep the text in Version history, then `make(text now)` becomes the page's text in every
   *  pane, and it is queued to save. Throws (nothing changed) when the page changed meanwhile or the copy failed. */
  swap(path: string, make: (now: string) => string): Promise<void>;
  /** Pages shared live. */
  live: { has(path: string): boolean };
  /** The tag store (tags of files that can't hold them, like .txt). */
  store: { current: TagStore };
  setTags(path: string, tags: string[]): Promise<void>;
  /** The link index: page -> pages it links to (only used to count docs that link here). */
  ix: Record<string, string[]>;
  /** App.tsx `trash(path, false)`: closes its tabs and sends it to the Recycle Bin (no box: the merge box asked). */
  trash(path: string, ask: boolean): Promise<void>;
  refresh(): Promise<void>;
  scan(): Promise<void>;
  open(path: string): Promise<unknown>;
}
type Node = ReturnType<DeepApi['tree']>[number];
/** Every file in the notes folder (not the hidden .drift parts). */
const files = (api: ComposerApi) => { const out: string[] = []; const walk = (l: Node[]) => l.forEach((e) => (e.children ? walk(e.children) : !e.path.startsWith('.') && out.push(e.path))); walk(api.d.tree()); return out; };
const buf = (api: ComposerApi, p: string) => api.d.buffer(p) as Buf | undefined;
/** The notes editor in the pane with the cursor. */
const editor = (api: ComposerApi) => api.d.md(api.d.focused()) as { selectedText(): string; replaceSelection(text: string): void } | null | undefined;
/** The list, tags and links read again; then `open` opens. */
async function done(api: ComposerApi, open?: string) { await api.refresh(); await api.scan(); if (open) await api.open(open); }

const BIN = isMac ? 'Trash' : 'Recycle Bin';
const PAGE = /\.(md|txt)$/i;
const name = (p: string) => (/\.md$/i.test(p) ? stem(p) : baseName(p));
const q = (p: string) => `"${name(p)}"`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---- A small dialog of our own (the app's confirm box has no tick box) ------------------------------------------------
function show<T>(view: (done: (v: T) => void) => ReactNode): Promise<T> {
  const holder = document.createElement('div');
  document.body.appendChild(holder);
  const root = createRoot(holder);
  return new Promise<T>((resolve) => {
    let over = false;
    const done = (v: T) => { if (over) return; over = true; root.unmount(); holder.remove(); resolve(v); };
    root.render(view(done));
  });
}

function Box({ title, children, ok, okDanger, onOk, onCancel }: { title: string; children: ReactNode; ok: string; okDanger?: boolean; onOk?(): void; onCancel(): void }) {
  return (
    <div className="scrim" onMouseDown={onCancel}>
      <div className="dialog composer" style={{ width: 470 }} onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onCancel(); } }}>
        <header>{title}</header>
        <div className="bodypad">{children}</div>
        <footer>
          <span className="grow" />
          {onOk && <button className="btn" onClick={onCancel}>Cancel</button>}
          {/* No autoFocus: the Enter that picked a page in the list must not press this button too (Chrome clicks on keypress). */}
          <button className="btn primary" style={okDanger ? { background: 'var(--red)', borderColor: 'var(--red)' } : undefined}
            onClick={() => (onOk ?? onCancel)()}>{ok}</button>
        </footer>
      </div>
    </div>
  );
}
const Tick = ({ label, on, set }: { label: string; on: boolean; set(v: boolean): void }) => (
  <div className="field"><label>{label}</label>
    <label className="toggle"><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} /><span /></label></div>
);

/** A box with only OK: what happened (used when a step stopped part way). */
const tell = (title: string, lines: string[]) => show<void>((done) => (
  <Box title={title} ok="OK" onCancel={() => done()}>{lines.map((l, i) => <p key={i} style={{ margin: i ? '8px 0 0' : 0 }}>{l}</p>)}</Box>
));

function MergeBox({ a, b, links, pages, docs, done }: { a: string; b: string; links: number; pages: number; docs: number; done(v: boolean | null): void }) {
  const [head, setHead] = useState(true);
  return (
    <Box title={`Merge ${q(a)} into ${q(b)}?`} ok="Merge" okDanger onOk={() => done(head)} onCancel={() => done(null)}>
      <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.5 }}>
        <li>{q(a)}'s text is added to the end of {q(b)}{head ? `, under a heading "${name(a)}"` : ''}. Its tags go along; where both pages have the same property, {q(b)} keeps its own.</li>
        <li>{links ? `${plural(links, 'link')} in ${plural(pages, 'page')} that point at ${q(a)} will point at ${q(b)}.` : `No other page links to ${q(a)}.`}
          {docs ? ` ${plural(docs, 'doc')} also ${docs === 1 ? 'links' : 'link'} to it; links in docs are not changed.` : ''}</li>
        <li>{q(b)} as it is now is kept in Version history first.</li>
        <li>Then {q(a)} goes to the {BIN}.</li>
      </ul>
      <div style={{ marginTop: 12 }}><Tick label="Add a heading with this page's name" on={head} set={setHead} /></div>
    </Box>
  );
}

function SplitBox({ first, folder, done }: { first: string; folder: string; done(v: { name: string; link: boolean } | null): void }) {
  const [n, setN] = useState(first);
  const [link, setLink] = useState(true);
  const go = () => n.trim() && done({ name: n.trim(), link });
  return (
    <Box title="Move to a new page" ok="Move" onOk={go} onCancel={() => done(null)}>
      <div className="field"><label>Name</label>
        <input autoFocus value={n} onChange={(e) => setN(e.target.value)} onFocus={(e) => e.target.select()}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } }} style={{ flex: 1 }} /></div>
      <Tick label="Leave a link where the text was" on={link} set={setLink} />
      <p className="muted" style={{ margin: '8px 0 0' }}>The new page goes in {folder || 'the notes folder'}, next to this one.</p>
    </Box>
  );
}

// ---- File work ------------------------------------------------------------------------------------------------------------

const msg = (e: unknown) => String((e as Error)?.message ?? e);
const why = (e: unknown) => (msg(e) === 'changed' ? 'it changed on disk while Drift was working (another device or app)' : msg(e));
const UNREADABLE = 'it has characters Drift couldn\'t read (not UTF-8), and writing it back would damage them';

/** Why a page wasn't rewritten. `screen` = the new text is in the open page on screen but its save didn't land (it saves
 *  with the next change); otherwise nothing changed. */
type Fail = { why: string; screen?: true } | null;

/** Rewrites one page with `make(its text)`. Null when done (or nothing to change). Done = the write landed on disk. */
async function rewrite(api: ComposerApi, p: string, make: (raw: string) => string): Promise<Fail> {
  if (api.live.has(p)) return { why: 'it is shared live' };
  if (buf(api, p)) {
    await api.flush(p);
    const b = buf(api, p);
    if (!b) return { why: 'it was closed while Drift was working' };
    const now = api.ser(b);
    if (lossy(now)) return { why: UNREADABLE };
    if (make(now) === now) return null;
    try { await api.swap(p, make); } catch (e) { return { why: why(e) }; }
    const nb = buf(api, p);
    const before = nb?.disk;
    await api.flush(p);
    // The write landed when the page got a new stamp, even if a key typed meanwhile made it unsaved again.
    return nb && nb.disk !== before ? null : { why: 'it couldn\'t be saved', screen: true };
  }
  let raw: string; let stamp: Stamp | null;
  try { ({ text: raw, stamp } = await fs.readStamped(p)); } catch (e) { return { why: why(e) }; }
  if (lossy(raw)) return { why: UNREADABLE };
  const next = make(raw);
  if (next === raw) return null;
  if (!stamp) return { why: 'Drift couldn\'t tell what is on disk' };
  const kept = await (await import('../lib/history')).keepNow(p, raw).catch(() => 'failed' as const);
  if (kept !== 'kept' && kept !== 'same') return { why: kept === 'big' ? 'it is over 2 MB, too big to keep a copy in Version history first' : 'Drift couldn\'t keep a copy in Version history first' };
  if (buf(api, p)) return { why: 'it was opened while Drift was working' };
  let wrote: Stamp | null | 'changed';
  try { wrote = await writeIf(p, next, stamp); } catch (e) { return { why: why(e) }; }
  if (wrote === 'changed') return { why: why('changed') };
  if (getSettings().historyOn !== false) void import('../lib/history').then((h) => h.after(p, next)).catch(() => undefined);
  // Opened in the instant before the write: its buffer holds the old text. Hand it the new one (typed meanwhile = the
  // change is made on top of that, and the save keeps the file's version as a conflict copy: nothing is lost).
  const ob = buf(api, p);
  if (ob) {
    const plain = api.ser(ob) === raw;
    const st = wrote;
    await api.swap(p, plain ? () => next : make).then(() => { const nb = buf(api, p); if (plain && nb && st) nb.disk = st; }).catch(() => undefined);
  }
  return null;
}

/** What a written link reaches, from page `from`: the whole text as a page first, then split at a "#". */
const finder = (paths: string[], from: string): Find => (target) => {
  for (const t of targetTries(target)) {
    const path = t.page ? resolveLink(t.page, paths, from) : null;
    if (path) return { path, page: t.page };
  }
  return null;
};

/** The page's text as it is now: what is on screen for an open page, else the file. */
const textOf = async (api: ComposerApi, p: string) => { const b = buf(api, p); return b ? api.ser(b) : fs.readText(p); };

// ---- Merge ----------------------------------------------------------------------------------------------------------------
async function merge(api: ComposerApi, a: string) {
  if (!PAGE.test(a) || a.startsWith('::') || a.startsWith('ext:') || !files(api).includes(a)) return toast('Merge works on pages (.md) and text files (.txt) in your notes folder.');
  if (api.live.has(a)) return toast('This page is shared live, so it can\'t be merged. Stop sharing it first.');
  const all = files(api);
  const items: PaletteItem[] = all.filter((p) => p !== a && PAGE.test(p) && !p.startsWith('.')).map((p) => ({
    id: p, title: name(p), hint: dirName(p) || undefined, kind: 'note', run: () => pick(p),
  }));
  let pick: (p: string | null) => void = () => undefined;
  const b = await show<string | null>((done) => {
    pick = done;
    return <Palette items={items} initial="" placeholder={`Merge ${q(a)} into which page?`} onClose={() => queueMicrotask(() => done(null))} />;
  });
  if (!b) return;
  if (api.live.has(b)) return toast(`${q(b)} is shared live, so nothing can be merged into it. Stop sharing it first.`);
  const nameB = wikiName(b, all);
  // Inside the merged text (both pages' own text) links to either page become same-page links or plain words.
  const point = (p: string) => (raw: string) => repoint(raw, finder(all, p), a, nameB, b, p === a ? 'old' : p === b ? 'new' : undefined).text;

  // Look first (reads only): both texts clean, which pages link here, none of them shared or unreadable.
  const bad = (p: string, t: string) => (lossy(t) ? `${q(p)}: ${UNREADABLE}.` : null);
  const found: { p: string; n: number }[] = [];
  try {
    const at = await textOf(api, a); const bt = await textOf(api, b);
    const stop = bad(a, at) ?? bad(b, bt);
    if (stop) return tell('Nothing was merged', [stop]);
    for (const p of all) {
      if (p === a || p === b || !/\.md$/i.test(p) || p.startsWith('.')) continue;
      const t = await textOf(api, p).catch(() => '');
      const n = repoint(t, finder(all, p), a, nameB, b).count;
      if (!n) continue;
      if (api.live.has(p)) return tell('Nothing was merged', [`${q(p)} links to ${q(a)} and is shared live, so its links can't be changed here. Stop sharing it first.`]);
      if (lossy(t)) return tell('Nothing was merged', [`${q(p)} links to ${q(a)}, but ${UNREADABLE}.`]);
      found.push({ p, n });
    }
  } catch (e) { return tell('Nothing was merged', [`Drift couldn't read the pages: ${why(e)}.`]); }
  // Docs that link here (their links are not changed in this round; the box says so).
  const docs = Object.entries(api.ix).filter(([p, to]) => /\.ddoc$/i.test(p) && to.includes(a)).length;
  const links = found.reduce((s, x) => s + x.n, 0);
  const head = await show<boolean | null>((done) => <MergeBox a={a} b={b} links={links} pages={found.length} docs={docs} done={done} />);
  if (head === null) return; // Cancel: nothing was written

  // 1. Unsaved typing in both pages is saved first. Then this page's text exactly as it is now.
  await api.flush(a); await api.flush(b);
  const ab = buf(api, a);
  const aUnsaved = !!ab && ab.state !== 'saved'; // its save failed: its newest text goes into B, but A's file lacks it
  let aRaw: string; let aStamp: Stamp | null = null;
  try { if (ab) aRaw = api.ser(ab); else ({ text: aRaw, stamp: aStamp } = await fs.readStamped(a)); }
  catch (e) { return tell('Nothing was merged', [`${q(a)} couldn't be read: ${why(e)}.`]); }
  if (lossy(aRaw)) return tell('Nothing was merged', [bad(a, aRaw)!]);
  const aMd = /\.md$/i.test(a); const bMd = /\.md$/i.test(b);
  const aTags = aMd ? [] : ab?.tags ?? api.store.current.files[a] ?? [];
  let tagsOut: string[] = [];
  let already = false; // this page's whole text was already the last lines of the other page: not added again, and said so
  // 2. The text goes into the other page (links in both texts that pointed at this page now point at that one).
  const no = await rewrite(api, b, (bNow) => {
    const r = mergePages(point(b)(bNow), point(a)(aRaw), { heading: head ? name(a) : null, intoMd: bMd, addMd: aMd, addTags: aTags });
    tagsOut = r.tags;
    already = r.already;
    return r.raw;
  });
  if (no?.screen) return tell('The merge stopped part way', [`${q(a)}'s text is in ${q(b)} on screen, but ${q(b)} couldn't be saved. It saves with your next change there (or Ctrl+S).`,
    `${q(a)} was kept and no links were changed. Merging again later won't add the text twice.`]);
  if (no) return tell('Nothing was merged', [`${q(a)}'s text couldn't be added to ${q(b)}: ${no.why}.`, `Both pages are as they were.`]);
  if (!bMd) {
    const have = buf(api, b)?.tags ?? api.store.current.files[b] ?? [];
    const next = [...new Set([...have, ...tagsOut])];
    if (next.length > have.length) await api.setTags(b, next).catch(() => undefined);
  }
  // 3. Links in other pages.
  const fixed: string[] = [];
  for (const { p } of found) {
    const fail = await rewrite(api, p, point(p));
    if (fail) {
      await done(api, b);
      return tell('The merge stopped part way', [
        `${q(a)}'s text is in ${q(b)} now (its old version is in Version history).`,
        fixed.length ? `Links in ${plural(fixed.length, 'page')} point at ${q(b)}: ${fixed.map(name).join(', ')}.` : `No links were changed.`,
        fail.screen ? `${q(p)}'s links point at ${q(b)} on screen, but it couldn't be saved; it saves with your next change there.` : `${q(p)} wasn't changed: ${fail.why}.`,
        ...(found.length - fixed.length > 1 ? [`${plural(found.length - fixed.length - 1, 'more page')} weren't tried.`] : []),
        `${q(a)} was kept, not moved to the ${BIN}. Try the merge again, or delete it yourself.`,
      ]);
    }
    fixed.push(p);
  }
  // 4. Only now, and only if this page is still exactly what was merged, it goes to the Recycle Bin.
  const nowA = buf(api, a);
  const same = nowA ? nowA.state === 'saved' && api.ser(nowA) === aRaw : !!aStamp && sameStamp(await fs.stamp(a).catch(() => null), aStamp);
  if (!same) {
    await done(api, b);
    return tell('Merged, but this page was kept', [`${q(a)}'s text is in ${q(b)}${links ? ` and the links point at ${q(b)}` : ''}.`,
      aUnsaved ? `${q(a)} couldn't be saved, so its newest text is in ${q(b)} but not in ${q(a)}'s file. It was kept (not moved to the ${BIN}).`
        : `${q(a)} changed while Drift was working, so it was kept (not moved to the ${BIN}): the newest part may not be in ${q(b)}.`]);
  }
  try { await api.trash(a, false); } catch (e) {
    await done(api, b);
    return tell('Merged, but this page was kept', [`${q(a)}'s text is in ${q(b)}${links ? ` and the links point at ${q(b)}` : ''}.`, `${q(a)} couldn't be moved to the ${BIN}: ${why(e)}.`]);
  }
  await done(api, b);
  toast(`${already ? `${q(a)}'s text was already at the end of ${q(b)}, so it wasn't added again.` : `Merged ${q(a)} into ${q(b)}.`}${links ? ` ${plural(links, 'link')} now point${links === 1 ? 's' : ''} at it.` : ''} ${q(a)} is in the ${BIN}.`);
}

// ---- Split ----------------------------------------------------------------------------------------------------------------
async function split(api: ComposerApi, path: string) {
  if (!/\.md$/i.test(path) || path.startsWith('ext:') || !files(api).includes(path)) return toast('Move to a new page works in pages (.md) in your notes folder.');
  if (api.live.has(path)) return toast('This page is shared live, so text can\'t be moved out of it here.');
  const m = editor(api);
  const sel = m?.selectedText() ?? '';
  if (!m || !sel.trim()) return toast('Select the text to move in the page first (in the editor, not Preview).');
  if (cutsFence(sel)) return toast('That selection cuts a code block in half. Select the whole code block (from its first ``` line to its last), or none of it.');
  const dir = dirName(path);
  const got = await show<{ name: string; link: boolean } | null>((done) => <SplitBox first={nameFromSelection(sel)} folder={dir} done={done} />);
  if (!got) return;
  const want = safeName(got.name) || 'New page';
  const text = /\r?\n$/.test(sel) ? sel : `${sel}\n`;
  // 1. The new page first, with a name nobody has (and never over a file that appears meanwhile).
  let made = '';
  for (let i = 0; i < 3 && !made; i++) {
    const p = await freeName(dir, `${want}.md`);
    try { if ((await writeIf(p, text, null)) !== 'changed') made = p; } catch (e) { return tell('Nothing was moved', [`The new page couldn't be made: ${why(e)}.`]); }
  }
  if (!made) return tell('Nothing was moved', ['The new page couldn\'t be made: the name kept being taken.']);
  // 2. Only then the selection becomes the link (one step: Ctrl+Z brings the text back).
  const still = editor(api) === m && m.selectedText() === sel && files(api).includes(path);
  if (!still) {
    await done(api);
    return tell('The text was copied, not moved', [`${q(made)} was made with the text, but the selection changed meanwhile, so the text was left in ${q(path)}.`]);
  }
  const end = /\r?\n$/.exec(sel)?.[0] ?? '';
  m.replaceSelection(got.link ? `[[${wikiName(made, [...files(api), made])}]]${end}` : '');
  await done(api);
  toast(`Moved to a new page: ${q(made)}.${want !== got.name ? ` ("${got.name}" can't be a file name on every device.)` : ''}`);
}

export function run(what: 'merge' | 'split', path: string, api: ComposerApi): Promise<void> {
  return (what === 'merge' ? merge(api, path) : split(api, path)).catch((e) => toast(`Something went wrong: ${why(e)}`));
}
