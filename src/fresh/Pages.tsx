// All docs (every page in one list, newest first; also the pages of a tag or a collection) and Quick notes (write one, then put each away in a folder).
import { useEffect, useMemo, useRef, useState } from 'react';
import { FolderInput, Trash2 } from 'lucide-react';
import type { Entry } from '../lib/fs';
import { openMenu, type MenuEntry } from '../ui/store';
import { DRAG_TYPE } from '../ui/sideBits';
import { FolderPick } from './PageHead';
import { ago, everyPage, folderWords, KindIcon, kindName, pageName, placeOf, type Kind } from './bits';

const KINDS: [Kind | 'all', string][] = [['all', 'All'], ['page', 'Pages'], ['doc', 'Documents'], ['board', 'Boards'], ['form', 'Forms'], ['table', 'Tables'], ['file', 'Files']];

export interface ListProps {
  tree: Entry[]; visible: ((path: string) => boolean) | null; onOpen(path: string): void; menuFor(e: Entry): MenuEntry[];
  title?: React.ReactNode; only?: (path: string, e: Entry) => boolean; head?: React.ReactNode; empty?: React.ReactNode;
  /** A button at the end of a row (a collection: take it out). */
  end?: (path: string) => React.ReactNode;
}
export function AllPages(p: ListProps) {
  const [kind, setKind] = useState<Kind | 'all'>('all');
  const [sort, setSort] = useState<'edited' | 'name' | 'place'>('edited');
  const [n, setN] = useState(150); // long lists grow as you scroll
  const all = useMemo(() => everyPage(p.tree).filter((e) => (!p.visible || p.visible(e.path)) && (!p.only || p.only(e.path, e))), [p.tree, p.visible, p.only]);
  const count = useMemo(() => { const c: Record<string, number> = { all: all.length }; for (const e of all) { const k = kindName(e.path); c[k] = (c[k] ?? 0) + 1; } return c; }, [all]);
  const rows = useMemo(() => {
    const l = kind === 'all' ? [...all] : all.filter((e) => kindName(e.path) === kind);
    return l.sort(sort === 'edited' ? (a, b) => (b.modified ?? 0) - (a.modified ?? 0) : sort === 'name' ? (a, b) => pageName(a.path).localeCompare(pageName(b.path), undefined, { numeric: true })
      : (a, b) => placeOf(a.path).localeCompare(placeOf(b.path)) || pageName(a.path).localeCompare(pageName(b.path), undefined, { numeric: true }));
  }, [all, kind, sort]);
  useEffect(() => setN(150), [kind, sort]);
  const th = (k: typeof sort, label: string) => <button role="columnheader" aria-sort={sort === k ? (k === 'edited' ? 'descending' : 'ascending') : 'none'} className={sort === k ? 'on' : ''} onClick={() => setSort(k)}>{label}</button>;
  return (
    <div className="editorwrap f-page" onScroll={(e) => { const t = e.currentTarget; if (n < rows.length && t.scrollTop + t.clientHeight > t.scrollHeight - 600) setN(n + 200); }}>
      <div className="f-col wide">
        {p.title ?? <h1>All docs</h1>}
        {p.head}
        {all.length > 0 && <div className="f-kinds" role="tablist">{KINDS.filter(([k]) => count[k]).map(([k, label]) => <button key={k} role="tab" aria-selected={kind === k} onClick={() => setKind(k)}>{label}<i>{count[k]}</i></button>)}</div>}
        {all.length > 0 ? <div className="f-table" role="table">
          <div className="f-tr f-th" role="row">{th('name', 'Name')}{th('place', 'Folder')}{th('edited', 'Edited')}</div>
          {rows.slice(0, n).map((e) => (
            <div key={e.path} className="f-tr" role="row" tabIndex={0} draggable onDragStart={(ev) => ev.dataTransfer.setData(DRAG_TYPE, e.path)}
              onClick={() => p.onOpen(e.path)} onKeyDown={(ev) => { if (ev.key === 'Enter') p.onOpen(e.path); }} onContextMenu={(ev) => openMenu(ev, p.menuFor(e))}>
              <span className="f-tname"><KindIcon path={e.path} /><span>{pageName(e.path)}</span></span>
              <span className="f-tplace">{placeOf(e.path)}</span>
              <span className="f-twhen">{ago(e.modified)}{p.end?.(e.path)}</span>
            </div>))}
          {!rows.length && <p className="f-hint">Nothing here yet.</p>}
        </div> : p.empty ?? <p className="f-hint">Nothing here yet.</p>}
      </div>
    </div>
  );
}

/** The box you type a quick note in. Enter saves it, Shift+Enter makes a new line. */
export function Jot({ onSave, big, label = 'Write a quick note', button = 'Save' }: { onSave(text: string): void; big?: boolean; label?: string; button?: string }) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);
  const save = () => { if (text.trim()) { onSave(text); setText(''); } };
  useEffect(() => { const t = ref.current; if (t) { t.style.height = '0'; t.style.height = `${t.scrollHeight}px`; } }, [text]);
  return (
    <div className={`f-jot${big ? ' big' : ''}`}>
      <textarea ref={ref} rows={1} value={text} placeholder={label} aria-label={label} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); save(); } if (e.key === 'Escape') e.currentTarget.blur(); }} />
      <button className="btn primary" disabled={!text.trim()} onClick={save}>{button}</button>
    </div>
  );
}

export interface Quick { path: string; text: string; modified?: number }
/** A quick note with the folders you use most one click away. */
export function QuickRow(p: { q: Quick; suggest: string[]; folders: string[]; onOpen(path: string): void; onPut(path: string, dir: string): void; onTrash?(path: string): void }) {
  const [pick, setPick] = useState(false);
  const lines = p.q.text.trim().split('\n');
  return (
    <div className="f-quick" draggable onDragStart={(e) => e.dataTransfer.setData(DRAG_TYPE, p.q.path)}>
      <button className="f-qtext" onClick={() => p.onOpen(p.q.path)}><span>{lines[0].replace(/^#+\s*/, '') || 'Empty note'}</span>{lines.length > 1 && <small>{lines.slice(1).join(' ').trim().slice(0, 160)}</small>}</button>
      <time>{ago(p.q.modified)}</time>
      <div className="f-put">
        {p.suggest.map((d) => <button key={d} className="f-chip" title={`Put it in ${folderWords(d).join(' / ')}`} onClick={() => p.onPut(p.q.path, d)}>{folderWords(d).pop()}</button>)}
        <span className="f-pop"><button className="f-chip" onClick={() => setPick(!pick)}><FolderInput className="icon" />Other folder</button>
          {pick && <FolderPick mode="move" canAlso={false} here="Inbox" also={[]} folders={p.folders} onClose={() => setPick(false)} onPick={(d) => { setPick(false); p.onPut(p.q.path, d); }} />}</span>
        {p.onTrash && <button className="f-ib" title="Move to the Recycle Bin" onClick={() => p.onTrash!(p.q.path)}><Trash2 className="icon" /></button>}
      </div>
    </div>
  );
}

export function QuickNotes(p: { notes: Quick[]; suggest: string[]; folders: string[]; onSave(t: string): void; onOpen(path: string): void; onPut(path: string, dir: string): void; onTrash(path: string): void }) {
  return (
    <div className="editorwrap f-page"><div className="f-col">
      <h1>Quick notes</h1>
      <Jot onSave={p.onSave} />
      <p className="f-sub">{p.notes.length ? `${p.notes.length} to put away` : 'Everything has a home.'}</p>
      {p.notes.map((q) => <QuickRow key={q.path} q={q} suggest={p.suggest} folders={p.folders} onOpen={p.onOpen} onPut={p.onPut} onTrash={p.onTrash} />)}
      {!p.notes.length && <p className="f-hint">Notes you jot down wait here until you put them in a folder.</p>}
    </div></div>
  );
}
