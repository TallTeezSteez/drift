// Find anything (Ctrl+K): page names first, then words inside pages, then commands. The workspace you're in comes first, then the others.
// Opens with what you used last. Nothing by that name? Enter makes the page.
import { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Plus, Search, Zap } from 'lucide-react';
import { homeRoot, type Workspace } from '../lib/spaceFolders';
import type { SearchHit } from '../ui/sideBits';
import { KindIcon, pageName, placeOf } from './bits';

export interface FindCommand { id: string; title: string; keys?: string; run(): void }
interface Props {
  initial: string;
  pages: { path: string; modified?: number }[];
  recents: string[];
  commands: FindCommand[];
  /** The folder of the workspace you're in (null = the notes folder, called `notes`). */
  home: string | null;
  workspaces: Workspace[];
  notes: string;
  tags: Record<string, string[]>; // page -> its tags (type # to list a tag's pages)
  /** Looks inside every page; calls back with pages whose words match but whose name doesn't. */
  inside(q: string, stale: () => boolean): Promise<SearchHit[]>;
  newIn: string;
  /** `words`: what to look for inside it, when that's where it was found. */
  onOpen(path: string, split: boolean, words?: string): void;
  onMake(name: string): void;
  onClose(): void;
}
type Row = { key: string; group: string; path?: string; snippet?: string; cmd?: FindCommand; make?: string };

/** Enter held a moment too long repeats, and by then the page is open: without this it would get blank lines at the top. */
function holdEnter() {
  const eat = (e: KeyboardEvent) => { if (e.key === 'Enter' && e.repeat) { e.preventDefault(); e.stopPropagation(); } };
  const off = () => { window.removeEventListener('keydown', eat, true); window.removeEventListener('keyup', off, true); };
  window.addEventListener('keydown', eat, true); window.addEventListener('keyup', off, true);
}

export default function Find(p: Props) {
  const [q, setQ] = useState(p.initial);
  const [sel, setSel] = useState(0);
  const [deep, setDeep] = useState<{ q: string; hits: SearchHit[] }>({ q: '', hits: [] });
  const list = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(0); // PDFs and Office files still being read: look again as they come in
  useEffect(() => { const f = () => setMore((n) => n + 1); window.addEventListener('drift-filetext', f); return () => window.removeEventListener('drift-filetext', f); }, []);
  const only = q.startsWith('>');
  const clean = q.replace(/^>/, '').trim().toLowerCase();
  const words = useMemo(() => clean.split(/\s+/).filter(Boolean), [clean]);
  const mine = (path: string) => homeRoot(path) === p.home;
  const found = useMemo(() => {
    const rank = new Map(p.recents.map((r, i) => [r, i]));
    if (only) return [];
    if (q.startsWith('#') && clean.length > 1) { const t = clean.slice(1); return Object.entries(p.tags).filter(([, l]) => l.some((x) => x.toLowerCase().startsWith(t))).map(([x]) => x).sort((a, b) => Number(mine(b)) - Number(mine(a)) || pageName(a).localeCompare(pageName(b))).slice(0, 60); }
    if (!words.length) {
      const have = new Set(p.pages.map((x) => x.path).filter(mine));
      const r = p.recents.filter((x) => have.has(x)).slice(0, 8);
      return r.length ? r : p.pages.filter((x) => mine(x.path)).sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0)).slice(0, 8).map((x) => x.path);
    }
    const out: { path: string; n: number }[] = [];
    for (const { path } of p.pages) {
      const name = pageName(path).toLowerCase(), all = `${name} ${placeOf(path).toLowerCase()}`;
      if (!words.every((w) => all.includes(w))) continue;
      const inName = words.filter((w) => name.includes(w)).length;
      const n = (name === clean ? 0 : name.startsWith(clean) ? 10 : name.includes(` ${clean}`) ? 20 : name.includes(clean) ? 30 : 40) + (words.length - inName) * 15 + (rank.has(path) ? rank.get(path)! / 20 - 4 : 0);
      out.push({ path, n });
    }
    const all = out.sort((a, b) => a.n - b.n || a.path.localeCompare(b.path)).map((x) => x.path);
    return [...all.filter(mine).slice(0, 12), ...all.filter((x) => !mine(x)).slice(0, 6)];
  }, [p.home, p.pages, p.recents, p.tags, words, clean, only, q]);
  useEffect(() => {
    if (only || clean.length < 2) { setDeep({ q: '', hits: [] }); return; }
    let gone = false;
    const t = setTimeout(() => void p.inside(clean, () => gone).then((hits) => { if (!gone) setDeep({ q: clean, hits }); }), 60);
    return () => { gone = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clean, only, more]);
  const cmds = useMemo(() => (!words.length && !only ? [] : p.commands.filter((c) => words.every((w) => c.title.toLowerCase().includes(w)))
    .sort((a, b) => Number(b.title.toLowerCase().startsWith(clean)) - Number(a.title.toLowerCase().startsWith(clean))).slice(0, only ? 80 : 5)), [p.commands, words, clean, only]);
  const named = found.filter(mine), away = found.filter((x) => !mine(x));
  const rows: Row[] = [
    ...named.map((path) => ({ key: path, group: words.length ? 'Pages' : 'Last opened', path })),
    ...away.map((path) => ({ key: path, group: 'In other workspaces', path })),
    ...(only ? [] : deep.hits.filter((h) => h.snippet && !found.includes(h.path)).sort((a, b) => Number(mine(b.path)) - Number(mine(a.path))).slice(0, 12).map((h) => ({ key: `in:${h.path}`, group: 'Written inside', path: h.path, snippet: h.snippet }))),
    ...cmds.map((cmd) => ({ key: `c:${cmd.id}`, group: 'Commands', cmd })),
    ...(words.length && !only && !q.startsWith('#') && !named.some((x) => pageName(x).toLowerCase() === clean) ? [{ key: 'make', group: 'New', make: q.trim() }] : []),
  ];
  useEffect(() => setSel(0), [q]);
  useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }, [sel]);
  const go = (r: Row | undefined, split = false) => { if (!r) return; p.onClose(); if (r.path) p.onOpen(r.path, split, r.snippet ? (r.snippet.toLowerCase().includes(clean) ? clean : [...words].sort((a, b) => b.length - a.length)[0]) : undefined); else if (r.cmd) r.cmd.run(); else if (r.make) p.onMake(r.make); };
  /** The words you typed, lit up. */
  const lit = (t: string) => {
    if (!words.length) return t;
    const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'ig');
    return t.split(re).map((x, i) => (i % 2 ? <mark key={i}>{x}</mark> : x));
  };
  let last = '';
  return (
    <div className="scrim f-scrim" onMouseDown={p.onClose}>
      <div className="dialog f-finder" role="dialog" aria-label="Find anything" onMouseDown={(e) => e.stopPropagation()}>
        <div className="f-findbox"><Search className="icon" />
          <input autoFocus value={q} placeholder="Find anything" role="combobox" aria-expanded="true" aria-controls="f-found" onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, rows.length - 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
              if (e.key === 'Enter') { e.preventDefault(); if (!e.repeat) { holdEnter(); go(rows[sel], e.ctrlKey || e.metaKey); } }
              if (e.key === 'Escape') p.onClose();
            }} />
        </div>
        <div className="f-found" id="f-found" role="listbox" ref={list}>
          {rows.map((r, i) => {
            const head = r.group !== last; last = r.group;
            const h = r.path && !mine(r.path) ? homeRoot(r.path) : undefined, m = h === undefined ? null : h ? p.workspaces.find((w) => w.home === h)?.name ?? h.split('/')[1] : p.notes;
            return (
              <div key={r.key}>
                {head && <div className="f-group">{r.group}</div>}
                <div role="option" aria-selected={i === sel} className="f-hit" onMouseMove={() => { if (sel !== i) setSel(i); }} onClick={(e) => go(r, e.ctrlKey || e.metaKey)}>
                  {r.path ? <KindIcon path={r.path} /> : r.cmd ? <Zap className="icon" /> : <Plus className="icon" />}
                  <span className="f-hittext"><span>{r.path ? lit(pageName(r.path)) : r.cmd ? lit(r.cmd.title) : <>Make a page called “{r.make}”</>}</span>{r.snippet && <small>{lit(r.snippet)}</small>}</span>
                  {r.path && <span className="f-hitplace">{m ? `${m}${placeOf(r.path) === 'Not in a folder' ? '' : ` / ${placeOf(r.path)}`}` : placeOf(r.path)}</span>}
                  {r.cmd?.keys && <kbd>{r.cmd.keys}</kbd>}
                  {r.make && <span className="f-hitplace">{p.newIn}</span>}
                  {i === sel && <CornerDownLeft className="icon f-enter" />}
                </div>
              </div>
            );
          })}
          {!rows.length && <p className="f-hint">No command by that name.</p>}
        </div>
      </div>
    </div>
  );
}
