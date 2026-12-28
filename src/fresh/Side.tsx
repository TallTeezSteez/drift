// The new look's left menu: the workspace you're in, Search and +, All docs, Journal, then five sections that fold away:
// Favorites, Organize (the folders), Tags, Collections, Others. Settings stays at the bottom.
// Loaded at startup on a computer instead of src/ui/Sidebar.tsx (which tablets, phones and the old look still use).
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent } from 'react';
import { AlarmClock, Blocks, CalendarDays, ChevronRight, ChevronsUpDown, CircleHelp, Download, Files, Folder, FolderOpen, House, Layers, LayoutTemplate, Link2, NotebookPen, Plus, Search, Settings as Gear, Star, Trash2 } from 'lucide-react';
import type { Entry } from '../lib/fs';
import { dirName } from '../lib/fs';
import { orderedDirs, useNotebookStore } from '../lib/notebooks';
import { useSettings } from '../lib/settings';
import { isMac } from '../lib/platform';
import { inCollection, useCollections, type Collection } from '../lib/collections';
import { homeRoot, SPACES, type SpaceFolder, type Workspace } from '../lib/spaceFolders';
import type { Status } from '../space/engine';
import type { WsView } from './Workspaces';
import type { Props as FileProps } from '../lib/tags';
import { openMenu, type MenuEntry } from '../ui/store';
import { DRAG_MANY, DRAG_TYPE } from '../ui/sideBits';
import { KindIcon, alsoOf, everyPage, isRoot, kindName, loose, pageName, placeOf, skip, topFolders, type Shown } from './bits';
const Switcher = lazy(() => import('./Switcher'));

export interface SideProps {
  tree: Entry[];
  activePath: string | null;
  at: 'home' | 'all' | 'quick' | 'journal' | 'trash' | 'reminders' | null;
  /** Others › Reminders (reminders on); `late` = how many are past due. */
  onReminders?(): void;
  late?: number;
  /** The tag or collection page in front. */
  list: { tag?: string; coll?: string } | null;
  tags: { name: string; color: string }[];
  fileTags: Record<string, string[]>;
  onTag(name: string): void;
  onNewTag(): void;
  tagMenu(e: MouseEvent, name: string): void;
  onColl(id: string): void;
  onNewColl(): void;
  collMenu(c: Collection): MenuEntry[];
  onCollAdd(c: Collection, paths: string[]): void;
  onFav(paths: string[]): void;
  onTrash(): void;
  onTemplate(): void;
  onImportPages(): void;
  onTools(el: HTMLElement): void;
  onHelp(el: HTMLElement): void;
  here: string;
  quickCount: number;
  conflicts: number;
  expanded: Set<string>;
  renaming: string | null;
  favorites: string[];
  fileProps: Record<string, FileProps>;
  workspaces: Workspace[];
  /** The one you're in. null = the notes folder. */
  ws: Workspace | null;
  onSpace(id: string | null): void;
  onWs(view: WsView): void;
  onImport(): void;
  /** Their folders on this computer, and how the shared ones are doing. */
  folders: SpaceFolder[];
  status: Record<string, Status>;
  onFind(): void;
  onNew(el: HTMLElement): void;
  /** Left out when Home is switched off. */
  onHome?(): void;
  onAll(): void;
  onQuick(): void;
  /** Left out when the journal is switched off. */
  onJournal?(): void;
  onSettings(): void;
  onToggleDir(path: string): void;
  onOpen(path: string): void;
  onNewFolder(dir: string): void;
  onNewPage(dir: string): void;
  onMove(from: string, to: string): void;
  onDropFiles(files: File[], to: string): void;
  onRenameDone(path: string, name: string | null): void;
  onConflicts(): void;
  menuFor(e: Entry): MenuEntry[];
  bulk: { menu(paths: string[]): MenuEntry[]; moveMany(paths: string[], to: string): void; trash(paths: string[]): void };
}

export default function Side(p: SideProps) {
  useNotebookStore(); // folder order
  const [drop, setDrop] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const anchor = useRef<string | null>(null);
  const order = useRef<string[]>([]);
  order.current = [];
  const hold = useRef<{ key: string; t: number } | null>(null);
  const stopHold = () => { if (hold.current) { clearTimeout(hold.current.t); hold.current = null; } };
  useEffect(() => {
    const end = () => { stopHold(); setDrop(null); };
    window.addEventListener('dragend', end); window.addEventListener('drop', end);
    return () => { window.removeEventListener('dragend', end); window.removeEventListener('drop', end); stopHold(); };
  }, []);
  useEffect(() => { document.querySelector('.f-tree .f-row.on')?.scrollIntoView({ block: 'nearest' }); }, [p.activePath]);
  // Picked things (Ctrl-click, Shift-click): Esc lets go, Delete sends them to the Recycle Bin (it asks first).
  useEffect(() => {
    if (!picked.length) return;
    const key = (e: KeyboardEvent) => {
      const a = document.activeElement as HTMLElement | null;
      if (e.key === 'Escape') setPicked([]);
      else if ((e.key === 'Delete' || (isMac && e.key === 'Backspace' && e.metaKey)) && !a?.closest('input, textarea, [contenteditable=true]')) { e.preventDefault(); p.bulk.trash(picked); setPicked([]); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [picked, p.bulk]);

  const s = useSettings(), name = p.ws?.name ?? (s.notesName?.trim() || 'My notes'), color = p.ws?.color ?? s.notesColor ?? 'var(--blue)';
  const [pick, setPick] = useState(false);
  const home = p.ws?.home ?? null, base = home ?? 'Notes';
  const away = !!home && !p.folders.some((f) => `${SPACES}/${f.name}` === home && f.there);
  const tops = useMemo(() => topFolders(p.tree, home), [p.tree, home, s.journalOn]); // eslint-disable-line react-hooks/exhaustive-deps
  const lost = useMemo(() => loose(p.tree, home), [p.tree, home]);
  /** Pages that also show in a folder they don't live in: folder -> pages. */
  const guests = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const [path, pr] of Object.entries(p.fileProps)) for (const d of alsoOf(pr)) if (dirName(path) !== d) m.set(d, [...(m.get(d) ?? []), path]);
    return m;
  }, [p.fileProps]);
  /** Every page of this workspace, by name. */
  const pages = useMemo(() => everyPage(p.tree).filter((e) => homeRoot(e.path) === home).sort((a, b) => pageName(a.path).localeCompare(pageName(b.path), undefined, { numeric: true })), [p.tree, home]);
  const known = useMemo(() => { const s = new Set<string>(); const w = (l: Entry[]) => l.forEach((e) => { s.add(e.path); if (e.children) w(e.children); }); w(p.tree); return s; }, [p.tree]);

  const click = (e: MouseEvent, path: string, go: () => void) => {
    if (e.ctrlKey || e.metaKey) { anchor.current = path; setPicked((s) => (s.includes(path) ? s.filter((x) => x !== path) : [...s, path])); return; }
    if (e.shiftKey && anchor.current) {
      const a = order.current.indexOf(anchor.current), b = order.current.indexOf(path);
      if (a >= 0 && b >= 0) { setPicked(order.current.slice(Math.min(a, b), Math.max(a, b) + 1)); return; }
    }
    anchor.current = path; if (picked.length) setPicked([]); go();
  };
  const dragStart = (e: DragEvent, path: string) => {
    e.stopPropagation();
    if (picked.length > 1 && picked.includes(path)) e.dataTransfer.setData(DRAG_MANY, JSON.stringify(picked));
    e.dataTransfer.setData(DRAG_TYPE, path); e.dataTransfer.effectAllowed = 'move';
  };
  const target = (dir: string) => ({
    onDragOver: (e: DragEvent) => {
      const t = [...e.dataTransfer.types];
      if (!t.includes(DRAG_TYPE) && !t.includes('Files')) return;
      e.preventDefault(); e.stopPropagation();
      if (drop !== dir) setDrop(dir);
      // Hold over a closed folder and it opens.
      if (hold.current?.key !== dir) { stopHold(); if (!isRoot(dir) && !p.expanded.has(dir)) hold.current = { key: dir, t: window.setTimeout(() => { hold.current = null; p.onToggleDir(dir); }, 650) }; }
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault(); e.stopPropagation(); stopHold(); setDrop(null);
      const many = e.dataTransfer.getData(DRAG_MANY), one = e.dataTransfer.getData(DRAG_TYPE);
      if (many) { p.bulk.moveMany(JSON.parse(many), dir); setPicked([]); }
      else if (one) { if (one !== dir && !dir.startsWith(one + '/')) p.onMove(one, dir); }
      else if (e.dataTransfer.files.length) p.onDropFiles([...e.dataTransfer.files], dir);
    },
  });
  const menu = (e: MouseEvent, x: Entry) => {
    if (picked.length > 1 && picked.includes(x.path)) return openMenu(e, p.bulk.menu(picked));
    openMenu(e, p.menuFor(x));
  };
  const named = useRef('');
  useEffect(() => { named.current = ''; }, [p.renaming]);
  const finish = (path: string, v: string | null) => { if (named.current === path) return; named.current = path; p.onRenameDone(path, v); };
  const nameBox = (e: Entry) => (
    <input className="f-rename" autoFocus defaultValue={e.dir ? e.name : pageName(e.path)} onFocus={(ev) => ev.target.select()} onClick={(ev) => ev.stopPropagation()}
      onKeyDown={(ev) => { if (ev.key === 'Enter') finish(e.path, ev.currentTarget.value); if (ev.key === 'Escape') finish(e.path, null); }}
      onBlur={(ev) => finish(e.path, ev.target.value)} />
  );
  const pageRow = (path: string, depth: number, guest = false, key = path) => {
    if (!guest) order.current.push(path);
    const e: Entry = { name: path.split('/').pop()!, path, dir: false } as Entry;
    return (
      <div key={key} role="treeitem" tabIndex={-1} className={`f-row${p.activePath === path ? ' on' : ''}${picked.includes(path) ? ' picked' : ''}`} style={{ '--d': depth } as React.CSSProperties}
        title={guest ? `${pageName(path)}\nLives in ${placeOf(path)}` : pageName(path)} draggable={p.renaming !== path} onDragStart={(ev) => dragStart(ev, path)}
        onClick={(ev) => click(ev, path, () => p.onOpen(path))} onContextMenu={(ev) => menu(ev, e)}
        {...(guest ? {} : target(dirName(path)))}>
        <KindIcon path={path} />
        {p.renaming === path && p.activePath !== path && !guest ? nameBox(e) : <span className="f-name">{pageName(path)}</span>}
        {guest && !/^(~|fav:)/.test(key) && <Link2 className="icon f-guest" />}
      </div>
    );
  };
  const folderRow = (e: Shown, depth: number): React.ReactNode => {
    const open = p.expanded.has(e.path);
    order.current.push(e.path);
    const kids = (e.children ?? []).filter((x) => !skip(x));
    const pages = kids.filter((x) => !x.dir).sort((a, b) => pageName(a.path).localeCompare(pageName(b.path), undefined, { numeric: true }));
    const visitors = [...(guests.get(e.path) ?? []), ...(e.half ? guests.get(e.half) ?? [] : [])].filter((x) => known.has(x) && !pages.some((y) => y.path === x));
    return (
      <div key={e.path} role="none">
        <div role="treeitem" aria-expanded={open} tabIndex={-1} className={`f-row f-folder${open ? ' open' : ''}${(p.here === e.path || (e.half && p.here === e.half)) ? ' here' : ''}${drop === e.path ? ' drop' : ''}${picked.includes(e.path) ? ' picked' : ''}`}
          style={{ '--d': depth } as React.CSSProperties} draggable={p.renaming !== e.path && !isRoot(e.path)} onDragStart={(ev) => dragStart(ev, e.path)}
          onClick={(ev) => click(ev, e.path, () => p.onToggleDir(e.path))} onContextMenu={(ev) => menu(ev, e)} {...target(e.path)}>
          <span className="f-swap">{open ? <FolderOpen className="icon" /> : <Folder className="icon" />}<ChevronRight className="icon f-chev" /></span>
          {p.renaming === e.path ? nameBox(e) : <span className="f-name">{e.name}</span>}
          <button className="f-mini" title={`New page in ${e.name}`} onClick={(ev) => { ev.stopPropagation(); p.onNewPage(e.path); }}><Plus className="icon" /></button>
        </div>
        {open && (
          <div role="group">
            {orderedDirs(e.path, kids).map((x) => folderRow(x, depth + 1))}
            {pages.map((x) => pageRow(x.path, depth + 1))}
            {visitors.map((x) => pageRow(x, depth + 1, true, `${e.path}<${x}`))}
            {!kids.length && !visitors.length && <div className="f-none" style={{ '--d': depth + 1 } as React.CSSProperties}>Empty</div>}
          </div>
        )}
      </div>
    );
  };
  /** Pages that aren't in any folder, at the end of Organize. */
  const looseRow = () => {
    const open = p.expanded.has('~loose');
    return (
      <div role="none">
        <div role="treeitem" aria-expanded={open} tabIndex={-1} className={`f-row f-folder f-loose${open ? ' open' : ''}`} title="Pages that are not in any folder. Drag one onto a folder to file it." onClick={() => p.onToggleDir('~loose')}>
          <span className="f-swap"><Files className="icon" /><ChevronRight className="icon f-chev" /></span><span className="f-name">Not in a folder</span><span className="f-n">{lost.length}</span>
        </div>
        {open && <div role="group">{lost.map((e) => pageRow(e.path, 1))}</div>}
      </div>
    );
  };
  /** A section of the menu. Its name folds it away; what's open is remembered. `add` shows a + while you point at it. */
  const section = (key: string, label: string, body: () => React.ReactNode, more: { closed?: boolean; add?: [string, () => void]; drop?: (paths: string[]) => void } = {}) => {
    const flag = more.closed ? `~${key}` : `~${key}-`, open = p.expanded.has(flag) === !!more.closed;
    const dz = more.drop ? { ...take(`~${key}`, more.drop), 'data-drop': drop === `~${key}` || undefined } : {};
    return (
      <section className="f-sect" aria-label={label} {...dz}>
        <div className="f-label"><button className={open ? 'open' : ''} aria-expanded={open} onClick={() => p.onToggleDir(flag)}><span>{label}</span><i aria-hidden="true" /></button>
          {more.add && <button className="f-mini" title={more.add[0]} onClick={more.add[1]}><Plus className="icon" /></button>}</div>
        {open && body()}
      </section>
    );
  };
  /** Takes pages dropped on it (Favorites, a collection) without moving them anywhere. */
  const take = (key: string, go: (paths: string[]) => void) => ({
    onDragOver: (e: DragEvent) => { if (![...e.dataTransfer.types].includes(DRAG_TYPE)) return; e.preventDefault(); e.stopPropagation(); stopHold(); if (drop !== key) setDrop(key); },
    onDrop: (e: DragEvent) => {
      const many = e.dataTransfer.getData(DRAG_MANY), one = e.dataTransfer.getData(DRAG_TYPE);
      if (!many && !one) return;
      e.preventDefault(); e.stopPropagation(); setDrop(null); setPicked([]);
      go((many ? (JSON.parse(many) as string[]) : [one]).filter((x) => pages.some((y) => y.path === x)));
    },
  });
  /** A tag or a collection: click its name for its page, the arrow to see what's in it right here. */
  const listRow = (key: string, icon: React.ReactNode, label: string, on: boolean, inside: string[], go: () => void, ctx: (e: MouseEvent) => void, more?: object) => {
    const open = p.expanded.has(key);
    return (
      <div key={key} role="none">
        <div role="treeitem" aria-expanded={open} tabIndex={-1} className={`f-row f-folder${open ? ' open' : ''}${on ? ' on' : ''}${drop === key ? ' drop' : ''}`} title={label} onClick={go} onContextMenu={ctx} {...more}>
          <button className="f-swap" aria-label={open ? 'Fold it away' : 'Show what is in it'} onClick={(e) => { e.stopPropagation(); p.onToggleDir(key); }}>{icon}<ChevronRight className="icon f-chev" /></button>
          <span className="f-name">{label}</span><span className="f-n">{inside.length || ''}</span>
        </div>
        {open && <div role="group">{inside.slice(0, 60).map((x) => pageRow(x, 1, true, `${key}<${x}`))}
          {inside.length > 60 && <button className="f-none" style={{ '--d': 1 } as React.CSSProperties} onClick={go}>All {inside.length}</button>}
          {!inside.length && <div className="f-none" style={{ '--d': 1 } as React.CSSProperties}>Empty</div>}</div>}
      </div>
    );
  };
  const favs = p.favorites.filter((f) => known.has(f) && homeRoot(f) === home);
  const tagged = useMemo(() => { const m = new Map<string, string[]>(); for (const e of pages) for (const t of p.fileTags[e.path] ?? []) m.set(t, [...(m.get(t) ?? []), e.path]); return m; }, [pages, p.fileTags]);
  const tags = p.tags.filter((t) => tagged.has(t.name) || !home);
  const colls = useCollections().filter((c) => c.home === (home ?? ''));
  const collPages = (c: Collection) => pages.filter((e) => inCollection(c, { path: e.path, name: pageName(e.path), tags: p.fileTags[e.path] ?? [], kind: kindName(e.path), modified: e.modified })).map((e) => e.path);
  const place = (on: boolean, icon: React.ReactNode, label: string, go: () => void, extra?: React.ReactNode, more?: object) => (
    <button className={`f-row f-place${on ? ' on' : ''}`} onClick={go} {...more}>{icon}<span className="f-name">{label}</span>{extra}</button>
  );

  // Who else is in a shared workspace shows as faces on the page they're on. Only real trouble gets a mark here: a red dot on the workspace.
  const bad = p.ws ? (away ? 'Its folder isn\'t there right now.' : p.status[p.ws.id]?.problem ?? null) : null;

  return (
    <nav className="side f-side" aria-label="Left menu">
      <div className="f-space">
        <button className="f-wsname" aria-haspopup="dialog" aria-expanded={pick} title={bad ? `${name}: ${bad}` : 'Workspaces'} onClick={() => setPick(!pick)}>
          <span className="f-ava" data-bad={bad ? '' : undefined} style={{ '--sc': color } as React.CSSProperties} aria-hidden="true">{([...name][0] ?? '?').toUpperCase()}</span><span className="f-name">{name}</span><ChevronsUpDown className="icon" />
        </button>
        {pick && <Suspense fallback={null}><Switcher workspaces={p.workspaces} now={p.ws?.id ?? null} folders={p.folders} status={p.status} desktop onSwitch={p.onSpace} onView={p.onWs} onImport={p.onImport} onClose={() => setPick(false)} /></Suspense>}
      </div>
      <div className="f-find">
        <button className="f-row f-place" onClick={p.onFind}><Search className="icon" /><span className="f-name">Search</span><kbd>{isMac ? '⌘K' : 'Ctrl K'}</kbd></button>
        <button className="f-add" title="New" aria-label="New" onClick={(e) => p.onNew(e.currentTarget)}><Plus className="icon" /></button>
      </div>
      <div className="f-places">
        {p.onHome && place(p.at === 'home', <House className="icon" />, 'Home', p.onHome)}
        {place(p.at === 'all', <Files className="icon" />, 'All docs', p.onAll)}
        {p.onJournal && place(p.at === 'journal', <CalendarDays className="icon" />, 'Journal', p.onJournal)}
      </div>
      <div className="f-tree" role="tree" aria-label="Sections" aria-multiselectable="true" onClick={(e) => { if (e.target === e.currentTarget) setPicked([]); }}>
        {section('fav', 'Favorites', () => (favs.length ? favs.map((f) => pageRow(f, 0, true, `fav:${f}`)) : <div className="f-nofav"><i><Star className="icon" /></i>No favorites</div>), { drop: p.onFav })}
        {section('org', 'Organize', () => (
          <div className="f-org" role="none" {...target(base)} data-drop={drop === base || undefined}>
            {tops.map((e) => folderRow(e, 0))}
            {away && p.ws ? <div className="f-hint"><p>The folder for {p.ws.name} isn't there right now.</p><button className="btn small" onClick={() => p.onWs({ at: 'one', id: p.ws!.id })}>Look at its settings</button></div>
            : !tops.length && !(home && lost.length) && <p className="f-hint">No folders yet. Click + to make one.</p>}
            {home ? lost.map((e) => pageRow(e.path, 0)) : lost.length > 0 && looseRow()}
          </div>
        ), { add: ['New folder', () => p.onNewFolder(base)] })}
        {section('tags', 'Tags', () => (tags.length ? tags.map((t) => listRow(`~tag:${t.name}`, <i className="f-dot" style={{ background: t.color }} />, t.name, p.list?.tag === t.name, tagged.get(t.name) ?? [], () => p.onTag(t.name), (e) => p.tagMenu(e, t.name)))
          : <p className="f-hint">No tags yet.</p>), { closed: true, add: ['New tag', p.onNewTag] })}
        {section('coll', 'Collections', () => (colls.length ? colls.map((c) => listRow(`~coll:${c.id}`, <Layers className="icon" />, c.name, p.list?.coll === c.id, collPages(c), () => p.onColl(c.id), (e) => openMenu(e, p.collMenu(c)), take(`~coll:${c.id}`, (l) => p.onCollAdd(c, l))))
          : <p className="f-hint">A collection gathers pages from any folder, by hand or by rule. Click + to make one.</p>), { closed: true, add: ['New collection', p.onNewColl] })}
        {section('more', 'Others', () => <>
          {!home && place(p.at === 'quick', <NotebookPen className="icon" />, 'Quick notes', p.onQuick, p.quickCount > 0 && <span className="f-count" title={`${p.quickCount} to put away`}>{p.quickCount}</span>, { ...target('Inbox'), 'data-drop': drop === 'Inbox' || undefined })}
          {p.onReminders && place(p.at === 'reminders', <AlarmClock className="icon" />, 'Reminders', p.onReminders, (p.late ?? 0) > 0 && <span className="f-count late" title={`${p.late} late`}>{p.late}</span>)}
          {place(p.at === 'trash', <Trash2 className="icon" />, 'Trash', p.onTrash)}
          {place(false, <Download className="icon" />, 'Import', p.onImportPages)}
          {place(false, <LayoutTemplate className="icon" />, 'Templates', p.onTemplate)}
          <button className="f-row f-place" aria-haspopup="menu" onClick={(e) => p.onTools(e.currentTarget)}><Blocks className="icon" /><span className="f-name">Tools</span></button>
          <button className="f-row f-place" aria-haspopup="menu" onClick={(e) => p.onHelp(e.currentTarget)}><CircleHelp className="icon" /><span className="f-name">Help</span></button>
        </>)}
      </div>
      <div className="f-foot">
        {p.conflicts > 0 && <button className="f-row f-warn" onClick={p.onConflicts}><span className="f-name">{p.conflicts} sync conflict{p.conflicts > 1 ? 's' : ''}</span></button>}
        <button className="f-row f-place" onClick={p.onSettings}><Gear className="icon" /><span className="f-name">Settings</span></button>
      </div>
    </nav>
  );
}
