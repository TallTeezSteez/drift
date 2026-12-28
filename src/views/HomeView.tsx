// Home on a phone or tablet (the computer has src/fresh/Home.tsx). Loaded only when shown.
// Everything here comes from what's already in memory (the file tree, properties, Inbox), so it opens instantly.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, FilePlus2, FileType2, Pencil, PenTool, Plus, Search, Star } from 'lucide-react';
import { ATTACH, type Entry } from '../lib/fs';
import { useSettings } from '../lib/settings';
import { useNotebookStore } from '../lib/notebooks';
import type { Props as FileProps } from '../lib/tags';

interface Props {
  tree: Entry[];
  visible?: ((path: string) => boolean) | null;
  fileProps: Record<string, FileProps>;
  inbox: { path: string; text: string; modified?: number }[];
  onOpen(path: string): void;
  onOpenNotebook(path: string): void;
  onOpenLibrary(kind: 'notebooks' | 'docs' | 'boards' | 'files'): void;
  onOpenInbox(): void;
  onQuickSave(text: string): void;
  onToggleFav(path: string): void;
  /** 'md' / 'ddoc' / 'notebook', or a command id (newcanvas). */
  onNew(kind: 'md' | 'ddoc' | 'notebook' | 'newcanvas'): void;
  /** Extra cards from features that are on (Reading's Daily Review). */
  extra?: React.ReactNode;
}

const DAY = 86_400_000;
function flat(list: Entry[], out: Entry[] = []): Entry[] {
  for (const e of list) { if (e.name === ATTACH || e.name.startsWith('.')) continue; out.push(e); if (e.children) flat(e.children, out); }
  return out;
}
const label = (path: string) => path.split('/').pop()!.replace(/\.(md|ddoc|dbase|dcanvas|excalidraw|dform|txt)$/i, '');
const where = (path: string) => path.split('/').slice(0, -1).join(' › ');
function ago(ms?: number): string {
  if (!ms) return '';
  const d = Date.now() - ms;
  if (d < 60_000) return 'just now';
  if (d < 3_600_000) return `${Math.round(d / 60_000)} min ago`;
  if (d < DAY) return `${Math.round(d / 3_600_000)}h ago`;
  if (d < 2 * DAY) return 'yesterday';
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
function dueText(due: string): { text: string; late: boolean; soon: boolean } {
  const d = new Date(`${due}T00:00:00`);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Math.round((d.getTime() - today.getTime()) / DAY);
  if (Number.isNaN(days)) return { text: due, late: false, soon: false };
  if (days < 0) return { text: `${-days} day${days === -1 ? '' : 's'} late`, late: true, soon: false };
  if (days === 0) return { text: 'Today', late: false, soon: true };
  if (days === 1) return { text: 'Tomorrow', late: false, soon: true };
  return { text: d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }), late: false, soon: days <= 3 };
}
export default function HomeView(p: Props) {
  useNotebookStore();
  const s = useSettings();
  const show = (path: string) => !p.visible || p.visible(path);
  const all = useMemo(() => flat(p.tree), [p.tree]);
  const byPath = useMemo(() => new Map(all.map((e) => [e.path, e])), [all]);
  const pages = useMemo(() => all.filter((e) => !e.dir && /\.(md|ddoc|txt|dcanvas|dbase|dform)$/i.test(e.name) && show(e.path)), [all, p.visible]);
  const opened = (s.recents ?? []).filter((r) => byPath.has(r) && show(r));
  // Nothing opened yet: fall back to what was edited last, so the card is never empty on a full harbor.
  const recent = (opened.length ? opened : [...pages].sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0)).map((e) => e.path)).slice(0, 6);
  const [q, setQ] = useState('');
  const hits = q.trim() ? pages.filter((e) => e.path.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : [];
  const favs = (s.favorites ?? []).filter((r) => byPath.has(r) && show(r)).slice(0, 8);
  const due = Object.entries(p.fileProps)
    .filter(([path, pr]) => typeof pr.due === 'string' && pr.due && byPath.has(path) && show(path) && pr.status !== 'Done' && pr.done !== true)
    .map(([path, pr]) => ({ path, due: pr.due as string, ...dueText(pr.due as string) }))
    .filter((x) => x.late || new Date(`${x.due}T00:00:00`).getTime() - Date.now() < 14 * DAY)
    .sort((a, b) => a.due.localeCompare(b.due)).slice(0, 7);
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const favSet = new Set(s.favorites ?? []);
  // The desk (Dec 1, 2026): one box that finds or jots, then three short lists.
  const [newOpen, setNewOpen] = useState(false);
  const newRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!newOpen) return;
    const off = (e: MouseEvent) => { if (!newRef.current?.contains(e.target as Node)) setNewOpen(false); };
    window.addEventListener('mousedown', off);
    return () => window.removeEventListener('mousedown', off);
  }, [newOpen]);
  const name = (s.homeName ?? '').trim();
  const jotQ = () => { if (q.trim()) { p.onQuickSave(q); setQ(''); } };
  const drow = (path: string, meta: React.ReactNode, folder = true) => (
    <div key={path} className="drow" role="button" tabIndex={0} onClick={() => p.onOpen(path)} onKeyDown={(e) => { if (e.key === 'Enter') p.onOpen(path); }} title={path}>
      <span className="dname">{label(path)}</span>
      {folder && <span className="dwhere">{where(path).split(' › ').pop()}</span>}
      <span className="dmeta">{meta}</span>
      <button className={`dstar${favSet.has(path) ? ' on' : ''}`} title={favSet.has(path) ? 'Unpin from Home' : 'Pin to Home'}
        onClick={(e) => { e.stopPropagation(); p.onToggleFav(path); }}><Star className="icon" /></button>
    </div>
  );
  const make = (kind: Parameters<Props['onNew']>[0]) => { setNewOpen(false); p.onNew(kind); };
  return (
    <div className="editorwrap home desk">
      <div className="deskwrap">
        <h1 className="dhello">{name ? `${hello}, ${name}` : hello}</h1>
        <div className="ddate">{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
        <div className="dtop">
          <div className="dbox">
            <Search className="icon" />
            <input value={q} aria-label="Search or jot a quick note" placeholder="Search, or type a quick note and press Enter" onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !hits[0])) { e.preventDefault(); jotQ(); }
                else if (e.key === 'Enter' && hits[0]) p.onOpen(hits[0].path);
                if (e.key === 'Escape') setQ('');
              }} />
            {q.trim() && (
              <div className="dhits">
                {hits.map((h) => drow(h.path, ago(h.modified)))}
                <button className="djot" onClick={jotQ}><Pencil className="icon" />Save “{q.trim().slice(0, 60)}” as a quick note<kbd>{hits.length ? 'Ctrl+Enter' : 'Enter'}</kbd></button>
              </div>
            )}
          </div>
          <div className="dnew" ref={newRef}>
            <button className="btn primary" aria-expanded={newOpen} onClick={() => setNewOpen((o) => !o)}>New<ChevronDown className="icon" /></button>
            {newOpen && (
              <div className="dmenu" role="menu">
                <button role="menuitem" onClick={() => make('md')}><FilePlus2 className="icon" />Page</button>
                <button role="menuitem" onClick={() => make('ddoc')}><FileType2 className="icon" />Doc</button>
                <button role="menuitem" onClick={() => make('newcanvas')}><PenTool className="icon" />Whiteboard</button>
                <button role="menuitem" onClick={() => make('notebook')}><Plus className="icon" />Notebook</button>
              </div>
            )}
          </div>
        </div>
        <section className="dsec">
          <h2>Continue</h2>
          {recent.length ? recent.slice(0, 5).map((r) => drow(r, ago(byPath.get(r)?.modified))) : <p className="dempty">Pages you open show up here.</p>}
        </section>
        <div className="dpair">
          <section className="dsec">
            <h2>Pinned</h2>
            {favs.length ? favs.slice(0, 5).map((f) => drow(f, null, false)) : <p className="dempty">Point at a page and click its star to pin it here.</p>}
          </section>
          {due.length > 0 && (
            <section className="dsec">
              <h2>Due soon</h2>
              {due.slice(0, 5).map((d) => drow(d.path, <span className={d.late || d.soon ? 'dlate' : ''}>{d.text}</span>, false))}
            </section>
          )}
        </div>
        {p.extra}
      </div>
    </div>
  );
}
