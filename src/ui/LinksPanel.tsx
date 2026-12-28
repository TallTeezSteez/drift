// Links panel (Nov 30, 2026; `linksPanel`, on unless switched off; open / closed = `linksPanelOpen`). Beside a page, on the
// right: Linked from (every page that links here, with the line the link sits in), Links out (heading links show the heading,
// pages not made yet are marked) and Mentions without a link (the page's name written as plain words, with Link it).
// Loads the first time the panel opens (lazy in App.tsx); the pure parts are src/lib/linksParts.ts (npm run test:links).
// Everything from a file is shown as text. "Link it" writes another page, so it goes through the same safe paths as a
// rename's link fix-up: an open page through its buffer and the normal save, a closed one read / changed / written with
// the stamped file calls, Version history's rules 1 and 2 around it, and nothing written if the file changed meanwhile.
import { useEffect, useMemo, useRef, useState } from 'react';
import ErrorBoundary from './ErrorBoundary';
import { ChevronRight, X } from 'lucide-react';
import { fs, stem, dirName } from '../lib/fs';
import { writeIf } from '../lib/writeIf';
import { getSettings, setSettings } from '../lib/settings';
import { sameStamp, type Stamp } from '../lib/syncSafe';
import { countWords } from '../lib/md';
import { splitFrontMatter } from '../lib/tags';
import { linksInDoc, linksInMarkdown, linksInProps, resolveLink, resolveTarget, wikiName } from '../lib/links';
import type { DeepApi } from '../lib/deepLinks';
import { around, aroundSpot, bodyOf, docLinkedLines, findMentions, linkMention, linkedLines, mentionLink, MIN_NAME, readClean, type Mention, type Spot } from '../lib/linksParts';
import './linksPanel.css';

/** What the panel may use from App.tsx (kept small: every name here costs startup bytes). The rest comes from
 *  `window.driftPeek` (the heading links' DeepApi + openLink, set by App.tsx every render). */
export interface LinksApi {
  /** Search's text cache (path → modified time + text), shared so a page is read once. */
  ix: Map<string, { m: number; text: string }>;
  open(path: string): Promise<unknown>;
  /** Pages shared live right now: never changed from here. */
  live: Map<string, unknown>;
  /** The open pages (App.tsx `buffers.current`). Link it swaps an open page's buffer for a new one, the hand-off the sync reload
   *  and Restore use: an editor that still holds the old buffer can't write the old text back. */
  bufs: Map<string, unknown>;
  /** Mark a page unsaved, save it the normal way (queueSave) and redraw, so every pane showing it gets the new text at once. */
  save(path: string): void;
  /** Save a page now (and wait), like closing its tab. */
  flush(path: string): Promise<void>;
  /** Index one page's links / properties again (App.tsx `indexBuffer`), after a closed page was changed. */
  idx(path: string, b: never): void;
}
type Api = LinksApi & { d: DeepApi; go(target: string, from: string): unknown; paths(): string[] };
type Buf = { kind: string; text: string; doc?: unknown; props?: Record<string, unknown>; state?: string; words?: number; chars?: number; disk?: Stamp | null; rev?: number };
type Fold = { back?: boolean; out?: boolean; ment?: boolean };

const FOLD = 'drift-links-fold';
const MAX_ROWS = 200;
const deep = () => getSettings().deepLinks !== false;
const pageName = (p: string) => stem(p).replace(/\.drawio$/i, '');
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function flat(list: { path: string; modified?: number; children?: unknown[] }[], out = new Map<string, number>()) {
  for (const e of list) { if (!e.children) out.set(e.path, e.modified ?? 0); else flat(e.children as never, out); }
  return out;
}

const docCache = new Map<string, { m: number; doc: unknown }>();

/** A page's text for reading: an open page's buffer (what is on screen), else search's cache or the file. md = without front matter. */
async function textOf(api: Api, p: string, mod: number): Promise<{ md?: string; doc?: unknown } | null> {
  const b = api.d.buffer(p) as Buf | undefined;
  if (b) return b.kind === 'ddoc' ? { doc: b.doc } : { md: b.text };
  if (/\.ddoc$/i.test(p)) {
    // Docs: their content, kept by modified time (search's cache holds a doc's plain text, not its links).
    const c = docCache.get(p);
    if (c && c.m === mod) return { doc: c.doc };
    try { const j = JSON.parse(await fs.readText(p)); const doc = j.doc ?? j.html ?? ''; docCache.set(p, { m: mod, doc }); return { doc }; } catch { return null; }
  }
  let e = api.ix.get(p);
  if (!e || e.m !== mod) {
    let raw: string;
    try { raw = await fs.readText(p); } catch { return null; }
    e = { m: mod, text: raw };
    api.ix.set(p, e);
  }
  return { md: bodyOf(e.text).body };
}

/** Version history must hold the page as it is right before Link it changes it (like Restore: `keepNow`). Gives back why it
 *  couldn't (then nothing is written), or null when the copy is there. */
async function keepFirst(p: string, raw: string): Promise<string | null> {
  const r = await import('../lib/history').then((h) => h.keepNow(p, raw)).catch(() => 'failed' as const);
  if (r === 'kept' || r === 'same') return null;
  return r === 'big'
    ? 'That page is over 2 MB, too big for Drift to keep a copy of it as it is now, so nothing was linked.'
    : 'Drift couldn\'t keep a copy of that page in Version history first, so nothing was linked.';
}

/** After opening a page: wait (3 s at most) for its notes editor to hold the page, then go to the line. */
function gotoWhenReady(api: Api, path: string, line: number) {
  const until = Date.now() + 3000;
  const step = () => {
    const ps = api.d.panes();
    const f = api.d.focused();
    const pi = [f, ...ps.map((_, i) => i)].find((i) => ps[i]?.tabs.find((t) => t.id === ps[i].active)?.path === path);
    const tab = pi == null ? undefined : ps[pi].tabs.find((t) => t.id === ps[pi].active);
    const h = pi == null ? null : api.d.md(pi);
    const want = (api.d.buffer(path) as Buf | undefined)?.text;
    if (tab && !tab.preview && h && want != null && h.getText() === want) return h.gotoLine(line);
    if (Date.now() < until && !(tab && tab.preview)) window.setTimeout(step, 60);
  };
  step();
}

type Props = { path: string; links: Record<string, string[]>; api: LinksApi };
export default function LinksPanel(props: Props) {
  // App.tsx only checks "open" (fewer startup bytes); switched off in Settings = nothing here.
  if (getSettings().linksPanel === false) return null;
  return <ErrorBoundary name="Links"><Panel {...props} /></ErrorBoundary>;
}

function Panel({ path, links, api: given }: Props) {
  const peek = window.driftPeek!;
  const tree = peek.api.tree();
  const all = useMemo(() => [...flat(tree).keys()].filter((p) => !p.startsWith('.')), [tree]);
  const api: Api = { ...given, d: peek.api, go: peek.open, paths: () => all };
  const [fold, setFold] = useState<Fold>(() => { try { return JSON.parse(localStorage.getItem(FOLD) ?? '{}'); } catch { return {}; } });
  const flip = (k: keyof Fold) => setFold((f) => { const n = { ...f, [k]: !f[k] }; localStorage.setItem(FOLD, JSON.stringify(n)); return n; });
  const resolve = (target: string, from: string) => (deep() ? resolveTarget(target, api.paths(), from)?.path : resolveLink(target, api.paths(), from)) ?? null;
  const name = pageName(path);
  const [again, setAgain] = useState(0); // bumped by Look again and after Link it
  // Hidden by CSS (page area under 780px, or beside the Outline in a narrow page): read nothing until it shows again.
  const box = useRef<HTMLElement>(null);
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const el = box.current, host = el?.parentElement;
    if (!el || !host) return;
    const look = () => setShown(getComputedStyle(el).display !== 'none');
    const ro = new ResizeObserver(look);
    ro.observe(host);
    ro.observe(el); // its own box flips between 0 and its width when CSS hides or shows it (the Outline opening or closing)
    look();
    return () => ro.disconnect();
  }, []);

  // ---- Linked from ----
  // The link index is a new object after every save: keep the same list (and skip the reads) while the sources stay the same.
  const srcKey = Object.entries(links).filter(([from, tos]) => from !== path && tos.includes(path)).map(([from]) => from).sort((a, b) => pageName(a).localeCompare(pageName(b))).join('\n');
  const sources = useMemo(() => (srcKey ? srcKey.split('\n') : []), [srcKey]);
  const [back, setBack] = useState<{ path: string; spots: Spot[] }[]>([]);
  useEffect(() => {
    let stop = false;
    if (!shown) return;
    void (async () => {
      const mods = flat(api.d.tree());
      const out: { path: string; spots: Spot[] }[] = [];
      for (const p of sources) {
        const t = await textOf(api, p, mods.get(p) ?? 0);
        const isHere = (target: string) => resolve(target, p) === path;
        out.push({ path: p, spots: !t ? [] : t.md != null ? linkedLines(t.md, isHere) : docLinkedLines(t.doc, isHere) });
      }
      if (!stop) setBack(out);
    })();
    return () => { stop = true; };
  }, [sources, path, again, shown]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Links out (from the open page, a moment after typing stops) ----
  const buf = api.d.buffer(path) as Buf | undefined;
  const [out, setOut] = useState<{ target: string; path: string | null; heading: string }[]>([]);
  const src = buf?.kind === 'ddoc' ? buf.doc : buf?.text;
  useEffect(() => {
    const t = window.setTimeout(() => {
      const b = api.d.buffer(path) as Buf | undefined;
      if (!b) return setOut([]);
      const raw = b.kind === 'md' ? linksInMarkdown(b.text, deep()) : b.kind === 'ddoc' ? linksInDoc(b.doc) : [];
      const seen = new Set<string>();
      const list: { target: string; path: string | null; heading: string }[] = [];
      for (const target of [...raw, ...linksInProps(b.props)]) {
        if (/^updraft:/i.test(target)) continue;
        const r = deep() ? resolveTarget(target, api.paths(), path) : (() => { const x = resolveLink(target, api.paths(), path); return x ? { path: x, heading: '' } : null; })();
        const key = r ? `${r.path}#${r.heading.toLowerCase()}` : `?${target.toLowerCase()}`;
        if (seen.has(key) || r?.path === path && !r.heading) continue;
        seen.add(key);
        list.push({ target, path: r?.path ?? null, heading: r?.heading ?? '' });
      }
      setOut(list);
    }, 300);
    return () => window.clearTimeout(t);
  }, [path, src]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Mentions without a link (only while that part is open; a few pages at a time) ----
  const [ment, setMent] = useState<{ path: string; m: Mention }[] | null>(null);
  const job = useRef(0);
  const seenSig = useRef('');
  const timer = useRef(0);
  useEffect(() => () => { job.current++; seenSig.current = ''; window.clearTimeout(timer.current); }, []);
  useEffect(() => {
    // Saving the open page changes the file list too: only look again when another page changed (or was added / removed).
    const mods = flat(tree);
    if (!shown) { job.current++; seenSig.current = ''; window.clearTimeout(timer.current); return; }
    let sig = `${path}|${again}|${fold.ment}`;
    for (const [p, m] of mods) if (p !== path) sig += `|${p}:${m}`;
    if (sig === seenSig.current) return;
    seenSig.current = sig;
    const me = ++job.current;
    window.clearTimeout(timer.current);
    setMent(null);
    if (fold.ment || name.length < MIN_NAME) return;
    timer.current = window.setTimeout(() => void (async () => {
      const low = name.toLowerCase().split(/\s+/)[0];
      const found: { path: string; m: Mention }[] = [];
      let n = 0;
      for (const [p, mod] of mods) {
        if (p === path || !/\.md$/i.test(p) || p.startsWith('.')) continue;
        if (++n % 20 === 0) { await wait(0); if (job.current !== me) return; }
        const t2 = await textOf(api, p, mod);
        if (!t2?.md || !t2.md.toLowerCase().includes(low)) continue;
        for (const m of findMentions(t2.md, name)) found.push({ path: p, m });
      }
      if (job.current === me) setMent(found.sort((a, b) => pageName(a.path).localeCompare(pageName(b.path)) || a.m.line - b.m.line));
    })(), 250);
  }, [path, fold.ment, tree, again, shown]); // eslint-disable-line react-hooks/exhaustive-deps

  const [busy, setBusy] = useState('');
  async function linkIt(p: string, m: Mention) {
    if (busy || api.live.has(p)) return;
    setBusy(`${p}:${m.line}:${m.col}`);
    const target = wikiName(path, api.paths());
    const toast = api.d.toast;
    const changed = () => { toast('That page changed while Drift was linking, so nothing was written. The list is fresh now: try again.'); setAgain((n) => n + 1); };
    const bufOf = () => api.bufs.get(p) as Buf | undefined;
    try {
      if (bufOf()) {
        // Open somewhere. Save what's typed first, keep the page as it is now in Version history, then hand every pane a new
        // buffer with the link in it (an editor still holding the old buffer can't bring the old text back) and save it.
        if (bufOf()!.kind !== 'md') return;
        await api.flush(p);
        const { text: raw } = await fs.readStamped(p);
        const no = await keepFirst(p, raw);
        if (no) return toast(no);
        for (let i = 0; i < 5 && bufOf()?.state === 'saving'; i++) await api.flush(p);
        const b = bufOf();
        if (!b || b.kind !== 'md' || b.state === 'saving' || api.live.has(p)) return changed();
        const next = linkMention(b.text, m, name, target);
        if (next === null) return changed();
        api.bufs.set(p, { ...b, text: next, words: countWords(next), chars: next.length, rev: (b.rev ?? 0) + 1 });
        api.save(p);
      } else {
        // Closed: read with its stamp, change only that one spot, keep the old text in Version history, then write only if the
        // file's stamp is still the one read (checked by the file side right before the swap).
        const { text: raw, stamp } = await fs.readStamped(p);
        if (!readClean(raw)) return toast('Some characters in that page couldn\'t be read (it was saved in an older text format), so Link it left it alone. Open the page to link it there.');
        const { front, body } = bodyOf(raw);
        const next = linkMention(body, m, name, target);
        if (next === null || !stamp) return changed();
        const data = front + next;
        const no = await keepFirst(p, raw);
        if (no) return toast(no);
        if (bufOf()) return changed(); // opened meanwhile: link it there
        const wrote = await writeIf(p, data, stamp);
        if (wrote === 'changed') return changed();
        if (getSettings().historyOn !== false) void import('../lib/history').then((h) => h.after(p, data)).catch(() => undefined);
        api.ix.delete(p);
        const sp = splitFrontMatter(data);
        api.idx(p, { kind: 'md', text: sp.body, props: sp.props, tags: sp.tags } as never);
        // A page that opened while this was writing read the old text (same stamp, nothing typed yet): hand it the new one.
        const ob = bufOf();
        if (ob && ob.kind === 'md' && ob.state === 'saved' && ob.disk && sameStamp(ob.disk, stamp)) {
          api.bufs.set(p, { ...ob, text: sp.body, words: countWords(sp.body), chars: sp.body.length, disk: wrote ?? ob.disk, rev: (ob.rev ?? 0) + 1 });
          api.save(p);
        }
      }
      setAgain((n) => n + 1);
    } catch (e) {
      toast(`Couldn't link it: ${String((e as Error).message ?? e)}`);
    } finally {
      setBusy('');
    }
  }

  const head = (k: keyof Fold, label: string, count: number | null) => (
    <button className={`lphead${fold[k] ? '' : ' open'}`} aria-expanded={!fold[k]} onClick={() => flip(k)}>
      <ChevronRight className="icon" /><span>{label}</span><span className="lpcount">{count === null ? 'Looking…' : count}</span>
    </button>
  );
  const nBack = back.reduce((n, x) => n + Math.max(1, x.spots.length), 0);
  return (
    <aside ref={box} className="linkspanel" aria-label="Links">
      <header>Links<span className="grow" />
        <button className="iconbtn" title="Close the links panel" onClick={() => setSettings({ linksPanelOpen: false })}><X className="icon" /></button>
      </header>
      <div className="lplist">
        {head('back', 'Linked from', sources.length ? (back.length ? nBack : null) : 0)}
        {!fold.back && (
          <div className="lppart">
            {!sources.length && <p className="lpnone">No page links here yet.</p>}
            {back.map((x) => (x.spots.length ? x.spots.slice(0, MAX_ROWS) : [{ line: 0, text: '' }]).map((s, i) => (
              <button key={`${x.path}:${i}`} className="lprow" title={x.path}
                onClick={() => void api.open(x.path).then(() => { if (s.line) gotoWhenReady(api, x.path, s.line); })}>
                <span className="lpname">{pageName(x.path)}</span>
                <span className="lpline">{s.text ? around(s.text) : x.path.endsWith('.ddoc') ? 'In the doc' : 'In its properties'}</span>
              </button>
            )))}
          </div>
        )}
        {head('out', 'Links out', out.length)}
        {!fold.out && (
          <div className="lppart">
            {!out.length && <p className="lpnone">This page doesn't link anywhere yet.</p>}
            {out.slice(0, MAX_ROWS).map((x) => (
              <button key={`${x.path ?? '?'}#${x.heading}#${x.target}`} className={`lprow${x.path ? '' : ' missing'}`}
                title={x.path ?? `There is no page called "${x.target}" yet. Click to make it.`} onClick={() => void api.go(x.target, path)}>
                <span className="lpname">{x.path ? pageName(x.path) : x.target.split('#')[0].split('/').pop()}{x.heading && <span className="lphd"> › {x.heading}</span>}</span>
                <span className="lpline">{x.path ? dirName(x.path) : 'Not made yet'}</span>
              </button>
            ))}
          </div>
        )}
        {head('ment', 'Mentions without a link', fold.ment ? null : ment === null ? (name.length < MIN_NAME ? 0 : null) : ment.length)}
        {!fold.ment && (
          <div className="lppart">
            {name.length < MIN_NAME && <p className="lpnone">Names under {MIN_NAME} letters aren't looked for (too many false hits).</p>}
            {ment?.length === 0 && <p className="lpnone">No page says "{name}" without a link.</p>}
            {ment?.slice(0, MAX_ROWS).map(({ path: p, m }) => {
              const shared = api.live.has(p);
              const noPipe = !shared && mentionLink(wikiName(path, all), m.text, m.table) === null;
              return (
                <div key={`${p}:${m.line}:${m.col}`} className="lprow lpment">
                  <button className="lpgo" title={p} onClick={() => void api.open(p).then(() => gotoWhenReady(api, p, m.line))}>
                    <span className="lpname">{pageName(p)}</span>
                    <span className="lpline">{(() => { const [x, w, y] = aroundSpot(m.lineText, m.col, m.len); return <>{x}<mark>{w}</mark>{y}</>; })()}</span>
                  </button>
                  <button className="btn soft small lplink" disabled={shared || noPipe || !!busy}
                    title={shared ? 'This page is shared live: its text comes from the shared room, so it can\'t be changed from here.'
                      : noPipe ? 'This is in a table, and two pages are called this, so the link would need a | that breaks the table. Link it by hand.'
                      : `Turn this "${m.text}" into a link to ${name}`}
                    onClick={() => void linkIt(p, m)}>Link it</button>
                </div>
              );
            })}
            {(ment?.length ?? 0) > MAX_ROWS && <p className="lpnone">and {ment!.length - MAX_ROWS} more</p>}
            {ment !== null && <button className="lpagain" onClick={() => setAgain((n) => n + 1)}>Look again</button>}
          </div>
        )}
      </div>
    </aside>
  );
}
