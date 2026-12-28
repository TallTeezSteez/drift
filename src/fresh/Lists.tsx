// The pages behind three rows of the left menu: a tag, a collection, and Trash.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FilePlus2, MoreHorizontal, Plus, Trash2, Undo2, X } from 'lucide-react';
import { fs, type Binned, type Entry } from '../lib/fs';
import { edgeFile, pageOfEdge } from '../lib/edgeParts';
import { homeRoot } from '../lib/spaceFolders';
import { inCollection, setCollection, useCollections, type Collection, type Rule, type RuleBy } from '../lib/collections';
import { openMenu, type MenuEntry } from '../ui/store';
import { AllPages, type ListProps } from './Pages';
import { ago, everyPage, folderWords, KindIcon, kindName, pageName, placeOf } from './bits';

type Base = Pick<ListProps, 'tree' | 'visible' | 'onOpen' | 'menuFor'>;

export function TagPage(p: Base & { tag: string; color: string; tags: Record<string, string[]>; onEdit(e: React.MouseEvent): void }) {
  const only = useCallback((path: string) => (p.tags[path] ?? []).includes(p.tag), [p.tags, p.tag]);
  return <AllPages {...p} only={only} empty={<p className="f-hint">No page here has this tag. Type #{p.tag} on a page's tag line, or right-click a page and pick Add a tag.</p>}
    title={<div className="f-listhead"><i className="f-dot" style={{ background: p.color }} /><h1>{p.tag}</h1><button className="f-ib" title="Rename, recolor or delete this tag" onClick={p.onEdit}><MoreHorizontal className="icon" /></button></div>} />;
}

const BY: [RuleBy, string][] = [['tag', 'Tag is'], ['name', 'Name has'], ['folder', 'Is in folder'], ['kind', 'Kind is'], ['edited', 'Edited in the last']];
const KINDS: [string, string][] = [['page', 'Page'], ['doc', 'Document'], ['board', 'Board'], ['form', 'Form'], ['table', 'Table'], ['file', 'File']];
const DAYS: [string, string][] = [['1', 'day'], ['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['365', 'year']];

export function CollectionPage(p: Base & { id: string; tags: Record<string, string[]>; folders: string[]; onMenu(c: Collection): MenuEntry[]; onRename(c: Collection): void }) {
  const c = useCollections().find((x) => x.id === p.id);
  const [pick, setPick] = useState(false), [rules, setRules] = useState(false);
  const only = useCallback((path: string, e: Entry) => !!c && inCollection(c, { path, name: pageName(path), tags: p.tags[path] ?? [], kind: kindName(path), modified: e.modified }), [c, p.tags]);
  const known = useMemo(() => [...new Set(Object.entries(p.tags).filter(([x]) => homeRoot(x) === (c?.home || null)).flatMap(([, t]) => t))].sort((a, b) => a.localeCompare(b)), [p.tags, c?.home]);
  if (!c) return <div className="editorwrap f-page"><div className="f-col"><h1>Collection</h1><p className="f-hint">This collection was deleted. The pages that were in it are still where they live.</p></div></div>;
  const set = (patch: Partial<Collection>) => setCollection(c.id, patch);
  const rule = (i: number, patch: Partial<Rule>) => set({ rules: c.rules.map((r, n) => (n === i ? { ...r, ...patch } : r)) });
  const first = (by: RuleBy) => (by === 'kind' ? 'page' : by === 'edited' ? '7' : by === 'tag' ? known[0] ?? '' : by === 'folder' ? p.folders[0] ?? '' : '');
  const take = (path: string) => c.pages.includes(path) && (
    <button className="f-mini f-take" title="Take it out of this collection. The page stays where it lives." onClick={(e) => { e.stopPropagation(); set({ pages: c.pages.filter((x) => x !== path) }); }}><X className="icon" /></button>
  );
  const open = rules || c.rules.length > 0;
  return <AllPages {...p} only={only} end={take}
    title={<div className="f-listhead"><h1 title="Click to rename" onClick={() => p.onRename(c)}>{c.name}</h1>
      <span className="f-pop"><button className="btn small" aria-expanded={pick} onClick={() => setPick(!pick)}><FilePlus2 className="icon" />Add pages</button>
        {pick && <PickPages tree={p.tree} visible={p.visible} picked={c.pages} onPick={(path) => set({ pages: c.pages.includes(path) ? c.pages.filter((x) => x !== path) : [...c.pages, path] })} onClose={() => setPick(false)} />}</span>
      {!open && <button className="btn small" onClick={() => { setRules(true); set({ rules: [{ by: 'tag', is: first('tag') }] }); }}><Plus className="icon" />Add a rule</button>}
      <button className="f-ib" title="Rename or delete" onClick={(e) => openMenu(e, p.onMenu(c))}><MoreHorizontal className="icon" /></button></div>}
    head={open && (
      <div className="f-rules">
        {c.rules.length > 1 && <p>Pages that fit <select aria-label="How the rules work together" value={c.match} onChange={(e) => set({ match: e.target.value as 'all' | 'any' })}><option value="all">every rule</option><option value="any">any rule</option></select></p>}
        {c.rules.map((r, i) => (
          <div key={i} className="f-rule">
            <select aria-label="What to look at" value={r.by} onChange={(e) => { const by = e.target.value as RuleBy; rule(i, { by, is: first(by) }); }}>{BY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            {r.by === 'name' ? <Words value={r.is} onSet={(is) => rule(i, { is })} />
            : <select aria-label="Which one" value={r.is} onChange={(e) => rule(i, { is: e.target.value })}>
                {(r.by === 'kind' ? KINDS : r.by === 'edited' ? DAYS : r.by === 'tag' ? known.map((x) => [x, x]) : p.folders.map((x) => [x, folderWords(x).join(' / ')])).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                {(r.by === 'tag' && !known.includes(r.is)) || (r.by === 'folder' && !p.folders.includes(r.is)) ? <option value={r.is}>{r.is ? `${r.by === 'folder' ? folderWords(r.is).join(' / ') : r.is} (gone)` : 'Pick one'}</option> : null}
              </select>}
            <button className="f-ib" title="Remove this rule" onClick={() => set({ rules: c.rules.filter((_, n) => n !== i) })}><X className="icon" /></button>
          </div>
        ))}
        <button className="f-addrule" onClick={() => set({ rules: [...c.rules, { by: 'tag', is: first('tag') }] })}><Plus className="icon" />Add a rule</button>
      </div>
    )}
    empty={<p className="f-hint">Nothing in it yet. Add pages yourself, or add a rule and the pages that fit show up here by themselves. Pages stay in the folder they live in.</p>} />;
}
/** Typing in a rule saves a moment after you stop, not on every letter. */
function Words({ value, onSet }: { value: string; onSet(v: string): void }) {
  const [v, setV] = useState(value), set = useRef(onSet);
  set.current = onSet;
  useEffect(() => { if (v === value) return; const t = setTimeout(() => set.current(v), 350); return () => clearTimeout(t); }, [v]); // eslint-disable-line react-hooks/exhaustive-deps
  return <input autoFocus={!value} value={v} placeholder="a word in the name" aria-label="A word in the name" onChange={(e) => setV(e.target.value)} onBlur={() => { if (v !== value) onSet(v); }} />;
}
function PickPages(p: { tree: Entry[]; visible: ((path: string) => boolean) | null; picked: string[]; onPick(path: string): void; onClose(): void }) {
  const [q, setQ] = useState(''), [sel, setSel] = useState(0), box = useRef<HTMLDivElement>(null);
  const all = useMemo(() => everyPage(p.tree).filter((e) => !p.visible || p.visible(e.path)).sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0)), [p.tree, p.visible]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = all.filter((e) => words.every((w) => pageName(e.path).toLowerCase().includes(w))).slice(0, 40);
  useEffect(() => { const off = (e: globalThis.MouseEvent) => { if (!box.current?.parentElement?.contains(e.target as Node)) p.onClose(); }; window.addEventListener('mousedown', off); return () => window.removeEventListener('mousedown', off); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { box.current?.querySelectorAll('li')[sel]?.scrollIntoView({ block: 'nearest' }); }, [sel]);
  return (
    <div className="f-pick left" ref={box}>
      <input autoFocus value={q} placeholder="Type a page's name" aria-label="Find a page" onChange={(e) => { setQ(e.target.value); setSel(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, list.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
          if (e.key === 'Enter' && list[sel] && !e.repeat) p.onPick(list[sel].path);
          if (e.key === 'Escape') { e.stopPropagation(); p.onClose(); }
        }} />
      <ul>{list.map((e, i) => <li key={e.path} className={i === sel ? 'on' : ''} onMouseEnter={() => setSel(i)} onClick={() => p.onPick(e.path)}>
        <KindIcon path={e.path} /><span>{pageName(e.path)}</span><small>{placeOf(e.path)}</small>{p.picked.includes(e.path) && <b>✓</b>}</li>)}
        {!list.length && <li className="none">No page by that name.</li>}</ul>
    </div>
  );
}

/** What was deleted from this workspace, with a way back. It's the computer's own Recycle Bin: Drift never deletes for good. */
export function TrashPage(p: { home: string | null; bin: string; tree: Entry[]; onBack(path: string): void; toast(t: string): void }) {
  const [list, setList] = useState<Binned[] | null>(null), [why, setWhy] = useState(''), [busy, setBusy] = useState('');
  const load = useCallback(() => fs.binList().then((l) => { setList(l); setWhy(''); }).catch((e) => { setList([]); setWhy(String((e as Error).message ?? e)); }), []);
  useEffect(() => { void load(); }, [load, p.tree]);
  const here = (list ?? []).filter((x) => homeRoot(x.path) === p.home);
  // A page and the drawing around it (edgeParts.ts) were deleted together, so they show as one and come back together.
  const mine = here.filter((x) => { const page = pageOfEdge(x.path); return !page || !here.some((y) => y.path === page); });
  const back = async (x: Binned) => {
    setBusy(x.id);
    const drawing = here.filter((y) => y.path === edgeFile(x.path)).sort((a, b) => Math.abs(a.deleted - x.deleted) - Math.abs(b.deleted - x.deleted))[0];
    try {
      const path = await fs.binRestore(x.id);
      if (drawing) await fs.binRestore(drawing.id).catch(() => p.toast('The page is back, but the drawing around it is still in the Recycle Bin.'));
      p.onBack(path);
    } catch (e) { p.toast(String((e as Error).message ?? e)); }
    setBusy(''); void load();
  };
  return (
    <div className="editorwrap f-page"><div className="f-col wide">
      <h1>Trash</h1>
      {why === 'mac' ? <p className="f-hint">On a Mac, deleted pages go to the Trash in your Dock. Open it, right-click a page and pick Put Back.</p>
      : why ? <p className="f-hint">The {p.bin} couldn't be read: {why}</p>
      : !list ? null
      : !mine.length ? <p className="f-hint">Nothing here. Pages you delete go to the {p.bin}, and you can put them back from this page.</p>
      : <div className="f-table" role="table">
          <div className="f-tr f-th f-bin" role="row"><span role="columnheader">Name</span><span role="columnheader">Was in</span><span role="columnheader">Deleted</span><span /></div>
          {mine.map((x) => (
            <div key={x.id} className="f-tr f-bin" role="row">
              <span className="f-tname">{/\.\w+$/.test(x.path) ? <KindIcon path={x.path} /> : <Trash2 className="icon" />}<span>{pageName(x.path)}</span></span>
              <span className="f-tplace">{placeOf(x.path)}</span>
              <span className="f-twhen">{ago(x.deleted * 1000)}</span>
              <button className="btn small" disabled={!!busy} onClick={() => void back(x)}><Undo2 className="icon" />Put back</button>
            </div>))}
        </div>}
    </div></div>
  );
}
