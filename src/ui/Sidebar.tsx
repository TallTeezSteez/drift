import { useEffect, useRef, useState, type DragEvent, type MouseEvent, type RefObject } from 'react';
import {
  ChevronRight, FilePlus2, FileText, FileType2, Folder, FolderOpen, FolderPlus, Inbox, NotebookPen, PanelLeftClose,
  PanelLeftOpen, Puzzle, Search, Settings as Gear, Sparkles, FileCode2, Image as ImageIcon, X, Plus, Database, FileStack, AlertTriangle, BookOpenText, Files, PenTool, Trash2, FolderInput, MoreHorizontal, SlidersHorizontal,
  ChevronDown, LibraryBig, ArrowUp, ArrowDown, ClipboardList,
  Network, } from 'lucide-react';
import { NB_COLORS, NB_COLOR_NAMES, NB_ICONS, NB_ROOT, countPages, loosePages, moveSection, nbColor, notebooksOf, orderedDirs, sectionColor, setNotebookMeta, setSectionOrder, useNotebookStore } from '../lib/notebooks';
import { NbGlyph, NbMini } from './Notebook';
import type { Mode } from '../lib/modes';
import { isMac } from '../lib/platform';
import { setSettings, useSettings } from '../lib/settings';
import { ATTACH, INBOX, dirName, ext, type Entry } from '../lib/fs';
import { openMenu, type MenuEntry } from './store';
import { DRAG_MANY, DRAG_TYPE, SECTIONS, type SearchHit } from './sideBits';

/** A steady color for a folder from its name (Colored folder bars), so it keeps its color between visits. */
const BAR_COLORS = ['blue', 'peach', 'green', 'pink', 'teal', 'yellow', 'accent'];
function barColor(name: string): string {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return BAR_COLORS[h % BAR_COLORS.length];
}


interface Props {
  tree: Entry[];
  folded: boolean;
  activePath: string | null;
  selectedDir: string;
  inboxOn: boolean;
  inboxCount: number;
  conflicts: number;
  sectionsOpen: Record<string, boolean>;
  onToggleSection(name: string): void;
  query: string;
  onQuery(q: string): void;
  hits: SearchHit[];
  hitsTitle?: string;
  onClearHits?(): void;
  searchRef: RefObject<HTMLInputElement | null>;
  expanded: Set<string>;
  renaming: string | null;
  fileTags: Record<string, string[]>;
  tags: { name: string; color: string; count: number }[];
  activeTag: string | null;
  onToggleFold(): void;
  onToggleDir(path: string): void;
  onOpen(path: string): void;
  onOpenInbox(): void;
  onShowConflicts(): void;
  onMove(from: string, toDir: string): void;
  onDropFiles(files: File[], toDir: string): void;
  onRenameDone(path: string, newName: string | null): void;
  menuFor(entry: Entry | null): MenuEntry[];
  onNewIn(dir: string, kind: 'md' | 'txt' | 'ddoc' | 'folder' | 'base'): void;
  onNewNote(): void;
  onNewFolder(): void;
  onCommands(): void;
  onSettings(): void;
  onPlugins(): void;
  /** Tools (icon, name, what opens it), listed at the bottom of the menu. */
  tools: { id: string; name: string; icon: React.ReactNode; run(): void }[];
  onQuick(): void;
  /** New left menu (notebooks): open the Notebooks or Docs library page, add a notebook. */
  onOpenLibrary(kind: 'notebooks' | 'docs' | 'files'): void;
  libraryOn?: 'notebooks' | 'docs' | 'files' | null;
  onNewNotebook(): void;
  /** Right-click on empty space in the left menu (dir = the folder you're looking at). */
  blankMenu?(dir: string): MenuEntry[];
  /** Click a notebook (Settings > Look > Clicking a notebook = page): opens its notebook page. */
  onOpenNotebookPage?(path: string): void;
  /** New-anything menu next to New page: canvas, form, doc from a template. */
  onNewKind(dir: string | undefined, kind: 'canvas' | 'template'): void;
  /** Mode filter: only show what's in the current mode (null = show everything). */
  visible?: ((path: string) => boolean) | null;
  modes?: { list: Mode[]; current: string | null; onSwitch(id: string | null): void; onEdit(): void } | null;
  /** Several picked items (Ctrl/⌘-click, Shift-click). */
  bulk: { menu(paths: string[]): MenuEntry[]; moveMenu(paths: string[]): MenuEntry[]; group(paths: string[]): void; trash(paths: string[]): void; moveMany(paths: string[], toDir: string): void };
}

function iconFor(e: { name: string }) {
  if (/\.drawio(\.svg)?$/i.test(e.name)) return <Network className="icon" style={{ color: 'var(--ficon, var(--teal))' }} />;
  const x = ext(e.name);
  if (x === 'txt') return <FileCode2 className="icon" />;
  if (x === 'ddoc' || x === 'docx') return <FileType2 className="icon" style={{ color: 'var(--ficon, var(--blue))' }} />;
  if (x === 'dbase') return <Database className="icon" style={{ color: 'var(--ficon, var(--green))' }} />;
  if (x === 'dcanvas' || x === 'excalidraw') return <PenTool className="icon" style={{ color: 'var(--ficon, var(--peach))' }} />;
  if (x === 'dform') return <ClipboardList className="icon" style={{ color: 'var(--ficon, var(--teal))' }} />;
  if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(x)) return <ImageIcon className="icon" />;
  return <FileText className="icon" />;
}


export function Sidebar(p: Props) {
  const [dropOn, setDropOn] = useState<string | null>(null);
  /** What is being dragged right now (so it can't be dropped on itself, and its row dims). */
  const [dragging, setDragging] = useState<string | null>(null);
  /** Hold a drag over a closed folder (or another tab) for a moment and it opens. */
  const hover = useRef<{ key: string; timer: number } | null>(null);
  const expandedRef = useRef(p.expanded);
  expandedRef.current = p.expanded;
  const stopHover = () => { if (hover.current) { clearTimeout(hover.current.timer); hover.current = null; } };
  const holdOpen = (key: string, run: () => void) => {
    if (hover.current?.key === key) return;
    stopHover();
    hover.current = { key, timer: window.setTimeout(() => { hover.current = null; run(); }, 650) };
  };
  /** Dragging a section (or notebook) to a new spot: the line shows above or below this one. */
  const [insert, setInsert] = useState<{ path: string; after: boolean } | null>(null);
  const dragIsDir = useRef(false);
  /** A notebook is being dragged: it can only be put in a different spot in the list, never inside something. */
  const dragBook = useRef(false);
  // Opening a page from somewhere else (a link, Home, back/forward) scrolls its row into view in the list.
  useEffect(() => { if (p.activePath) document.querySelector('.side .sidescroll .row.on')?.scrollIntoView({ block: 'nearest' }); }, [p.activePath]);
  const dragDone = () => { stopHover(); setDropOn(null); setDragging(null); setInsert(null); dragIsDir.current = false; dragBook.current = false; };
  /** The drag left the left menu: nothing in it is a drop spot any more. */
  const leaveSide = (e: DragEvent) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) { stopHover(); setDropOn(null); } };
  useEffect(() => {
    // A drag that ends anywhere (dropped, cancelled with Esc, let go outside the window) clears the highlight.
    window.addEventListener('dragend', dragDone);
    window.addEventListener('drop', dragDone);
    return () => { window.removeEventListener('dragend', dragDone); window.removeEventListener('drop', dragDone); stopHover(); };
  }, []);
  const [picked, setPicked] = useState<string[]>([]);
  const anchor = useRef<string | null>(null);
  const shown = useRef<string[]>([]);
  shown.current = [];
  const pickedSet = new Set(picked);
  const clearPick = () => { setPicked([]); anchor.current = null; };
  const togglePick = (path: string) => { anchor.current = path; setPicked((s) => (s.includes(path) ? s.filter((x) => x !== path) : [...s, path])); };
  const rangePick = (path: string) => {
    const list = shown.current;
    const a = list.indexOf(anchor.current ?? path), b = list.indexOf(path);
    if (a < 0 || b < 0) return togglePick(path);
    const [lo, hi] = a < b ? [a, b] : [b, a];
    setPicked((s) => [...new Set([...s, ...list.slice(lo, hi + 1)])]);
  };
  // Drop picks that vanished (moved, trashed, hidden by a mode).
  const known = new Set<string>();
  (function walk(list: Entry[]) { for (const e of list) { known.add(e.path); if (e.children) walk(e.children); } })(p.tree);
  if (picked.some((x) => !known.has(x))) queueMicrotask(() => setPicked((s) => s.filter((x) => known.has(x))));
  useEffect(() => {
    if (!picked.length) return;
    const key = (e: KeyboardEvent) => {
      const a = document.activeElement;
      const inText = a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement || (a as HTMLElement | null)?.isContentEditable;
      if (e.key === 'Escape') clearPick();
      else if ((e.key === 'Delete' || (isMac && e.key === 'Backspace' && e.metaKey)) && !inText) { e.preventDefault(); p.bulk.trash(picked); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [picked, p.bulk]);
  const st = useSettings();
  const tagColor = (name: string) => p.tags.find((t) => t.name === name)?.color ?? 'var(--overlay)';

  /** Dropping `from` into `dir` would do nothing: it's already there, or it's the folder itself or one inside it. */
  const pointless = (from: string | null, dir: string) => !!from && (dirName(from) === dir || dir === from || dir.startsWith(from + '/'));
  const findEntry = (path: string): Entry | null => {
    let found: Entry | null = null;
    (function walk(list: Entry[]) { for (const e of list) { if (found) return; if (e.path === path) { found = e; return; } if (e.children && path.startsWith(e.path + '/')) walk(e.children); } })(p.tree);
    return found;
  };
  /** Puts the dragged notebook or section right above or below `target` (moving it there first if it came from somewhere else). */
  const placeBeside = (from: string, target: Entry, after: boolean) => {
    const parent = dirName(target.path);
    const name = from.slice(from.lastIndexOf('/') + 1);
    const same = dirName(from) === parent;
    let names = orderedDirs(parent, findEntry(parent)?.children ?? []).map((x) => x.name);
    if (same) names = names.filter((n) => n !== name);
    else if (names.includes(name)) return p.onMove(from, parent); // that name is taken there: it gets a free name and goes last
    names.splice(names.indexOf(target.name) + (after ? 1 : 0), 0, name);
    setSectionOrder(parent, names);
    if (!same) p.onMove(from, parent);
  };
  /** A numbered section dragged over the top or bottom edge of another section: it would land above / below it. The middle still means "into". */
  const edge = (e: Entry, ev: DragEvent): 'before' | 'after' | null => {
    const from = dragging;
    if (!from || !e.dir || !dragIsDir.current || dragBook.current || picked.length > 1 || from === e.path) return null;
    if (!from.startsWith(NB_ROOT + '/') || from.split('/').length < 3 || e.path.startsWith(from + '/')) return null;
    const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const y = (ev.clientY - r.top) / r.height;
    return y < 0.3 ? 'before' : y > 0.7 ? 'after' : null;
  };
  const showInsert = (ev: DragEvent, path: string, after: boolean) => {
    ev.preventDefault();
    ev.stopPropagation();
    ev.dataTransfer.dropEffect = 'move';
    stopHover();
    setDropOn((d) => (d === null ? d : null));
    setInsert((i) => (i?.path === path && i.after === after ? i : { path, after }));
  };
  const rowOver = (e: Entry, numbered: boolean) => (ev: DragEvent) => {
    const at = numbered && [...ev.dataTransfer.types].includes(DRAG_TYPE) ? edge(e, ev) : null;
    if (at) return showInsert(ev, e.path, at === 'after');
    setInsert((i) => (i === null ? i : null));
    dragOver(e.dir ? e.path : dirName(e.path))(ev);
  };
  const rowDrop = (e: Entry, numbered: boolean) => (ev: DragEvent) => {
    const at = numbered ? edge(e, ev) : null;
    if (!at) return drop(e.dir ? e.path : dirName(e.path))(ev);
    ev.preventDefault();
    ev.stopPropagation();
    const from = dragging;
    dragDone();
    if (from) placeBeside(from, e, at === 'after');
  };
  /** Notebooks: drag one over another (anywhere on it, open or closed) and it lands above or below it. */
  const lowerHalf = (ev: DragEvent) => { const r = (ev.currentTarget as HTMLElement).getBoundingClientRect(); return ev.clientY > r.top + r.height / 2; };
  const bookOver = (b: Entry) => (ev: DragEvent) => {
    if (!dragBook.current) return dragOver(b.path)(ev);
    if (dragging === b.path) { ev.stopPropagation(); setInsert((i) => (i === null ? i : null)); return; }
    showInsert(ev, b.path, lowerHalf(ev));
  };
  const bookDrop = (b: Entry) => (ev: DragEvent) => {
    if (!dragBook.current) return drop(b.path)(ev);
    ev.preventDefault();
    ev.stopPropagation();
    const from = dragging, after = lowerHalf(ev);
    dragDone();
    if (from && from !== b.path) placeBeside(from, b, after);
  };
  const dragOver = (dir: string) => (e: DragEvent) => {
    if (![...e.dataTransfer.types].some((t) => t === DRAG_TYPE || t === 'Files')) return;
    if (dragBook.current) return; // a notebook only changes places with other notebooks (the notebook rows handle that)
    e.stopPropagation();
    if (pointless(dragging, dir)) { stopHover(); setDropOn((d) => (d === null ? d : null)); return; } // not a drop spot: the cursor shows "no"
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDropOn((d) => (d === dir ? d : dir));
    if (dir && !SECTIONS.includes(dir) && !expandedRef.current.has(dir)) holdOpen(dir, () => { if (!expandedRef.current.has(dir)) p.onToggleDir(dir); });
    else if (hover.current && hover.current.key !== dir && !hover.current.key.startsWith('tab:')) stopHover();
  };
  const drop = (dir: string) => (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragDone();
    const many = e.dataTransfer.getData(DRAG_MANY);
    const from = e.dataTransfer.getData(DRAG_TYPE);
    if (many) { try { p.bulk.moveMany(JSON.parse(many), dir); clearPick(); } catch { /* bad data */ } }
    else if (from) p.onMove(from, dir);
    else if (e.dataTransfer.files.length) p.onDropFiles([...e.dataTransfer.files], dir);
  };

  /** nb: notebook outline (pages first, then numbered sections in their saved order). */
  /** The + that shows when you point at a folder: what it makes there (a page in Notes, a document in Docs, a text file in Files). */
  const addIn = (dir: string): { kind: 'md' | 'ddoc' | 'txt'; label: string } =>
    dir === 'Docs' || dir.startsWith('Docs/') ? { kind: 'ddoc', label: 'New document' } : dir === 'Files' || dir.startsWith('Files/') ? { kind: 'txt', label: 'New text file' } : { kind: 'md', label: 'New page' };
  function rows(list: Entry[], depth: number, nb?: { prefix: string; dir: string }): React.ReactNode[] {
    const out: React.ReactNode[] = [];
    const kept = [...list]
      .filter((e) => e.path !== INBOX && e.name !== ATTACH && !e.name.startsWith('.') && !(depth === 0 && !nb && SECTIONS.includes(e.path)) && (!p.visible || p.visible(e.path)));
    const nbDirs = nb ? orderedDirs(nb.dir, kept) : [];
    const sorted = nb
      ? [...kept.filter((e) => !e.dir).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), ...nbDirs]
      : kept.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name, undefined, { numeric: true }) : a.dir ? -1 : 1));
    for (const e of sorted) {
      const num = nb && e.dir ? `${nb.prefix}${nbDirs.indexOf(e) + 1}` : null;
      const open = p.expanded.has(e.path);
      const label = e.dir ? e.name : e.name.replace(/\.drawio\.svg$/i, '').replace(/\.(md|ddoc|dbase|dcanvas|excalidraw|dform|drawio)$/i, '');
      const ftags = p.fileTags[e.path] ?? [];
      shown.current.push(e.path);
      const isPicked = pickedSet.has(e.path);
      out.push(
        <div
          key={e.path}
          className={`row${e.dir ? ' dir' : ''}${p.activePath === e.path ? ' on' : ''}${e.dir && p.selectedDir === e.path ? ' sel' : ''}${dropOn === e.path ? ' drop' : ''}${dropOn && !SECTIONS.includes(dropOn) && e.path.startsWith(dropOn + '/') ? ' dropin' : ''}${dragging === e.path || (dragging && isPicked && pickedSet.has(dragging)) ? ' dragging' : ''}${insert?.path === e.path ? (insert.after ? ' insafter' : ' insbefore') : ''}${isPicked ? ' picked' : ''}`}
          style={{ paddingLeft: 10 + depth * 14, ['--gd' as string]: depth - (nb ? 1 : 0), ['--gx' as string]: `${nb ? 31 : 17}px`,
            // Colored folder bars (Settings > Look): a section takes its number's color, any other folder a color from its name.
            ...(e.dir ? { ['--rc' as string]: `var(--${num ? sectionColor(parseInt(num, 10)) : barColor(e.name)})`, ['--bi' as string]: `${4 + depth * 14}px` } : {}) }}
          draggable={p.renaming !== e.path}
          aria-selected={isPicked || undefined}
          onDragStart={(ev) => {
            ev.dataTransfer.setData(DRAG_TYPE, e.path); ev.dataTransfer.effectAllowed = 'move';
            if (isPicked && picked.length > 1) ev.dataTransfer.setData(DRAG_MANY, JSON.stringify(picked));
            setDragging(e.path);
            dragIsDir.current = e.dir;
            dragBook.current = false;
          }}
          onDragEnd={dragDone}
          // A folder takes the drop itself. A page or file passes it to the folder it sits in, so you don't have to aim at the folder row.
          // A numbered section dragged over the top or bottom edge of another one changes places with it instead.
          onDragOver={rowOver(e, !!num)}
          onDrop={rowDrop(e, !!num)}
          onClick={(ev: MouseEvent) => {
            if (isMac ? ev.metaKey : ev.ctrlKey) { ev.preventDefault(); return togglePick(e.path); }
            if (ev.shiftKey) { ev.preventDefault(); return rangePick(e.path); }
            if (picked.length) clearPick();
            anchor.current = e.path;
            if (e.dir) p.onToggleDir(e.path); else p.onOpen(e.path);
          }}
          onContextMenu={(ev: MouseEvent) => openMenu(ev, isPicked && picked.length > 1 ? p.bulk.menu(picked)
            : [...(num && nb ? sectionMenu(e, nb.dir, kept) : []), ...p.menuFor(e), 'sep', { label: isPicked ? 'Unselect' : `Select (${isMac ? '⌘' : 'Ctrl'}+click to pick several)`, icon: <MoreHorizontal className="icon" />, run: () => togglePick(e.path) }])}
          title={e.path}
        >
          {e.dir ? <ChevronRight className={`chev${open ? ' open' : ''}`} /> : <span style={{ width: 14 }} />}
          {num ? <span className="secnum" style={{ ['--sc' as string]: `var(--${sectionColor(parseInt(num, 10))})` }}>{num}</span>
            : e.dir ? (open ? <FolderOpen className="icon" /> : <Folder className="icon" />) : iconFor(e)}
          {p.renaming === e.path ? (
            <input
              autoFocus
              defaultValue={label}
              onClick={(ev) => ev.stopPropagation()}
              onFocus={(ev) => ev.target.select()}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); p.onRenameDone(e.path, (ev.target as HTMLInputElement).value); }
                if (ev.key === 'Escape') p.onRenameDone(e.path, null);
              }}
              onBlur={(ev) => p.onRenameDone(e.path, ev.target.value)}
            />
          ) : (
            <>
              <span className="name">{label}</span>
              {ftags.slice(0, 3).map((t) => <span key={t} className="tagdot" style={{ background: tagColor(t) }} title={`#${t}`} />)}
              {ext(e.name) === 'docx' && <span className="tag">word</span>}
              {e.dir && <button className="rowadd" title={`${addIn(e.path).label} in ${e.name}`} aria-label={`${addIn(e.path).label} in ${e.name}`}
                onClick={(ev) => { ev.stopPropagation(); p.onNewIn(e.path, addIn(e.path).kind); }}><Plus className="icon" /></button>}
            </>
          )}
        </div>,
      );
      // What's inside an open folder sits in one box (`.kids`), so it can slide open (CSS "Left menu flow").
      if (e.dir && open && e.children) out.push(
        <div key={`${e.path}/`} className="kids">
          {rows(e.children, depth + 1, num ? { prefix: `${num}.`, dir: e.path } : undefined)}
          {!e.children.some((c) => c.name !== ATTACH && !c.name.startsWith('.') && (!p.visible || p.visible(c.path)))
            && <div className="rowhint" style={{ paddingLeft: 10 + (depth + 1) * 14 + 20 }}>{e.path.startsWith(NB_ROOT + '/') ? 'No pages yet' : 'Empty'}</div>}
        </div>,
      );
    }
    return out;
  }

  const I = { className: 'icon' };
  // The same button sits in three spots of the menu (old layout, notebook layout, folded); written once.
  const conflictsBtn = p.conflicts > 0 && (
    <button className="navbtn warn" title="Sync made copies of notes changed in two places" onClick={p.onShowConflicts}><AlertTriangle {...I} /><span className="label">Sync conflicts</span><span className="count">{p.conflicts}</span></button>
  );
  // Tools sit at the bottom of the menu in both layouts, side by side in columns (plain icons when the menu is folded); written once.
  // Clicking the Tools header tucks the list away (`toolsFold`).
  const toolsBlock = (
    <div className={`sidetools${st.toolsFold ? ' shut' : ''}`}>
      <div className="nblabel">
        <button className="toolshead label" title="Show or hide your tools" onClick={() => setSettings({ toolsFold: !st.toolsFold })}><ChevronDown {...I} />Tools</button>
      </div>
      <div className="toolgrid">
        {p.tools.map((x) => <button key={x.id} className="toolrow" title={x.name} onClick={x.run}>{x.icon}<span className="label">{x.name}</span></button>)}
      </div>
    </div>
  );
  const showHits = !!p.query || !!p.activeTag;
  // Search results and the search box sit in both layouts; written once.
  const hitsBlock = !p.folded && showHits && (
          <div className="tree results">
            <div className="section">
              <span className="grow">{p.hitsTitle ?? (p.hits.length ? `${p.hits.length} found` : 'Nothing found')}</span>
              {p.activeTag && <button className="iconbtn" title="Show all" onClick={p.onClearHits}><X className="icon" style={{ width: 14, height: 14 }} /></button>}
            </div>
            {p.hits.filter((h) => !p.visible || p.visible(h.path)).map((h) => (
              <div key={h.path} className={`row hit${p.activePath === h.path ? ' on' : ''}`} onClick={() => p.onOpen(h.path)} title={h.path}
                draggable onDragStart={(ev) => { ev.dataTransfer.setData(DRAG_TYPE, h.path); ev.dataTransfer.effectAllowed = 'move'; setDragging(h.path); dragIsDir.current = false; dragBook.current = false; }} onDragEnd={dragDone}
                onContextMenu={(ev) => openMenu(ev, p.menuFor({ path: h.path, name: h.name, dir: false }))}>
                {iconFor(h)}
                <div className="hitbody">
                  <div className="name">{h.name.replace(/\.drawio\.svg$/i, '').replace(/\.(md|ddoc|dbase|dcanvas|excalidraw|dform|drawio)$/i, '')}<span className="muted"> {h.folder}</span></div>
                  {h.snippet && <div className="snippet">{h.snippet}</div>}
                </div>
              </div>
            ))}
          </div>
        );
  const modeBar = !p.folded && p.modes && (
        <div className="modebar" role="tablist" aria-label="Mode">
          <button role="tab" aria-selected={!p.modes.current} className={`modechip${!p.modes.current ? ' on' : ''}`} onClick={() => p.modes!.onSwitch(null)}>All</button>
          {p.modes.list.map((m) => (
            <button key={m.id} role="tab" aria-selected={p.modes!.current === m.id} className={`modechip${p.modes!.current === m.id ? ' on' : ''}`}
              style={{ ['--mc' as string]: m.color }} onClick={() => p.modes!.onSwitch(m.id)} title={`${m.name} mode: shows only ${m.name} folders and files (plus anything not put in a mode)`}>
              <span className="mdot" />{m.name}
            </button>
          ))}
          <button className="iconbtn" title="Edit modes" onClick={p.modes.onEdit}><SlidersHorizontal {...I} /></button>
        </div>
      );
  const selBar = !p.folded && picked.length > 0 && (
        <div className="selbar">
          <b>{picked.length} selected</b>
          <span className="grow" />
          <button className="iconbtn" title="Put them in a new folder" onClick={() => { p.bulk.group(picked); clearPick(); }}><FolderPlus {...I} /></button>
          <button className="iconbtn" title="Move to…" onClick={(ev) => openMenu(ev, p.bulk.moveMenu(picked).map((x) => (typeof x === 'string' ? x : { ...x, run: () => { x.run?.(); clearPick(); } })))}><FolderInput {...I} /></button>
          <button className="iconbtn" title="More…" onClick={(ev) => openMenu(ev, p.bulk.menu(picked))}><MoreHorizontal {...I} /></button>
          <button className="iconbtn danger" title={`Move to ${isMac ? 'Trash' : 'Recycle Bin'} (Delete)`} onClick={() => p.bulk.trash(picked)}><Trash2 {...I} /></button>
          <button className="iconbtn" title="Clear (Esc)" onClick={clearPick}><X {...I} /></button>
        </div>
      );
  const foot = (
    <div className="sidefoot">
      <button className="iconbtn" title="Connections" onClick={p.onPlugins}><Puzzle {...I} /></button>
      <button className="iconbtn" title="Commands (Ctrl+K)" onClick={p.onCommands}><Sparkles {...I} /></button>
      <span style={{ flex: 1 }} />
      <button className="iconbtn" title="Settings (Ctrl+,)" onClick={p.onSettings}><Gear {...I} /></button>
    </div>
  );
  const searchBox = (ph: string) => (p.folded ? (
    <button className="navbtn" title="Search (Ctrl+Shift+F)" onClick={() => { p.onToggleFold(); setTimeout(() => p.searchRef.current?.focus(), 160); }}><Search {...I} /></button>
  ) : (
    <div className="searchbox">
      <Search className="icon" />
      <input ref={p.searchRef} value={p.query} placeholder={ph} title="Search (Ctrl+Shift+F)" spellCheck={false}
        onChange={(e) => p.onQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') { p.onQuery(''); (e.target as HTMLInputElement).blur(); }
          if (e.key === 'Enter' && p.hits[0]) p.onOpen(p.hits[0].path);
        }} />
      {p.query ? <button className="iconbtn" title="Clear" onClick={() => p.onQuery('')}><X className="icon" style={{ width: 14, height: 14 }} /></button> : null}
    </div>
  ));
  /** Right-click extras for a numbered section: order, subsections, pages. */
  function sectionMenu(e: Entry, dir: string, siblings: Entry[]): MenuEntry[] {
    return [
      { label: 'New page here', icon: <FilePlus2 {...I} />, run: () => p.onNewIn(e.path, 'md') },
      { label: 'Add a subsection', icon: <FolderPlus {...I} />, run: () => p.onNewIn(e.path, 'folder') },
      { label: 'Move up', icon: <ArrowUp {...I} />, run: () => moveSection(dir, siblings, e.name, -1) },
      { label: 'Move down', icon: <ArrowDown {...I} />, run: () => moveSection(dir, siblings, e.name, 1) },
      'sep',
    ];
  }

  // ---- Phone / tablet left menu: notebooks ----
  const nbStore = useNotebookStore();
  void nbStore; // re-render when colors or order change
  // Notebooks · Docs · Files.
  const saved = st.sideTab ?? 'notebooks';
  const tab: 'notebooks' | 'docs' | 'files' = saved === 'files' ? 'files' : saved === 'notebooks' || saved === 'notes' ? 'notebooks' : 'docs';
  const notesEntry = p.tree.find((e) => e.path === NB_ROOT);
  const books = notebooksOf(p.tree).filter((e) => !p.visible || p.visible(e.path));
  const loose = loosePages(p.tree).filter((e) => !p.visible || p.visible(e.path));
  const bookAt = (path?: string | null) => (path ? books.find((b) => path === b.path || path.startsWith(b.path + '/')) : undefined);
  // The notebook you're working in: the picked folder's, else the open page's, else the last one clicked.
  const curBook = bookAt(p.selectedDir) ?? bookAt(p.activePath) ?? books.find((b) => b.path === st.notebook) ?? books[0] ?? null;
  const colorOf = (b: Entry) => nbColor(b.path, Math.max(0, books.indexOf(b)));

  function bookMenu(ev: MouseEvent, b: Entry) {
    openMenu(ev, [
      ...NB_COLORS.map((c) => ({ label: `Color: ${NB_COLOR_NAMES[c]}`, icon: <span className="colordot" style={{ background: `var(--${c})` }} />, run: () => setNotebookMeta(b.path, { color: c }) })),
      'sep',
      ...NB_ICONS.map((ic) => ({ label: `Icon: ${ic[0].toUpperCase()}${ic.slice(1)}`, icon: <NbGlyph icon={ic} />, run: () => setNotebookMeta(b.path, { icon: ic }) })),
      'sep',
      { label: 'Move notebook up', icon: <ArrowUp {...I} />, run: () => moveSection(NB_ROOT, notesEntry?.children ?? [], b.name, -1) },
      { label: 'Move notebook down', icon: <ArrowDown {...I} />, run: () => moveSection(NB_ROOT, notesEntry?.children ?? [], b.name, 1) },
      'sep',
      ...p.menuFor(b),
    ]);
  }
  const inDir = (path: string, dir: string) => path === dir || path.startsWith(dir + '/');
  /** Where New puts things: the picked section or folder in the open tab, else the notebook / Docs / Files. */
  function hereDir(): string {
    const base = tab === 'notebooks' ? curBook?.path ?? NB_ROOT : tab === 'files' ? 'Files' : 'Docs';
    return p.selectedDir && inDir(p.selectedDir, base) ? p.selectedDir : base;
  }
  function newHere() {
    const dir = hereDir();
    p.onNewIn(dir, addIn(dir).kind);
  }
  function newMenu(ev: MouseEvent) {
    const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const dir = hereDir();
    const where = dir.split('/').pop();
    openMenu({ clientX: r.left, clientY: r.bottom + 4, preventDefault() {}, stopPropagation() {} }, [
      { label: 'Page (markdown note)', icon: <FileText {...I} />, hint: '.md', run: () => p.onNewIn(dir, 'md') },
      { label: 'Doc (Word-style)', icon: <FileType2 {...I} style={{ color: 'var(--blue)' }} />, hint: '.ddoc', run: () => p.onNewIn(dir, 'ddoc') },
      { label: 'Plain text (Notepad)', icon: <FileCode2 {...I} />, hint: '.txt', run: () => p.onNewIn(dir, 'txt') },
      { label: 'Doc from a template…', icon: <FileStack {...I} />, run: () => p.onNewKind(dir, 'template') },
      { label: 'Whiteboard (draw, sketch)', icon: <PenTool {...I} style={{ color: 'var(--peach)' }} />, run: () => p.onNewKind(dir, 'canvas') },
      { label: 'Database (table, board)', icon: <Database {...I} style={{ color: 'var(--green)' }} />, hint: '.dbase', run: () => p.onNewIn(dir, 'base') },
      'sep',
      { label: tab === 'notebooks' ? (curBook && dir === curBook.path ? 'Add a section' : 'Add a subsection here') : 'New folder', icon: <FolderPlus {...I} />, run: () => p.onNewIn(dir, 'folder') },
      ...(tab === 'notebooks' ? [{ label: 'Add a notebook', icon: <Plus {...I} />, run: p.onNewNotebook }] : []),
      'sep',
      { label: `Goes in: ${where}`, disabled: true },
    ]);
  }
  const newLabel = tab === 'notebooks' ? 'New page' : tab === 'docs' ? 'New doc' : 'New file';
  const TABS: { key: 'notebooks' | 'docs' | 'files'; label: string; icon: React.ReactNode }[] = [
    { key: 'notebooks', label: 'Notebooks', icon: <BookOpenText {...I} /> },
    { key: 'docs', label: 'Docs', icon: <FileStack {...I} /> },
    { key: 'files', label: 'Files', icon: <Files {...I} /> },
  ];
  const TAB_DIR = { notebooks: NB_ROOT, docs: 'Docs', files: 'Files' } as const;
  const sectionDir = tab === 'files' ? 'Files' : 'Docs';
  const rawSection = p.tree.find((e) => e.path === sectionDir)?.children ?? [];
  const sectionEntries = rawSection;
  const openTab = (k: (typeof TABS)[number]['key']) => p.onOpenLibrary(k);
  return (
    <aside className={`side nbside${p.folded ? ' folded' : ''}`} onDragLeave={leaveSide}>
      <div className="sidehead">
        <button className="iconbtn" title={p.folded ? 'Open sidebar (Ctrl+\\)' : 'Fold sidebar (Ctrl+\\)'} onClick={p.onToggleFold}>
          {p.folded ? <PanelLeftOpen {...I} /> : <PanelLeftClose {...I} />}
        </button>
      </div>
      <div className="newsplit">
        <button className="newpage" title={`${newLabel} (Ctrl+N)`} onClick={newHere}><Plus {...I} /><span className="label">{newLabel}</span></button>
        <button className="newmore" title="New: page, doc, text, canvas, database, template…" onClick={newMenu}><ChevronDown {...I} /></button>
      </div>
      <div className="quickchips">
        <button className="qchip" style={{ ['--qc' as string]: 'var(--accent)' }} title="Quick note (Ctrl+Shift+N)" onClick={p.onQuick}><NotebookPen {...I} /><span className="label">Quick</span></button>
        <button className={`qchip${p.inboxOn ? ' on' : ''}`} style={{ ['--qc' as string]: 'var(--peach)' }} title="Inbox: your quick notes" onClick={p.onOpenInbox}
          onDragOver={dragOver(INBOX)} onDrop={drop(INBOX)}>
          <Inbox {...I} /><span className="label">Inbox</span>{p.inboxCount > 0 && <span className="badge">{p.inboxCount}</span>}
        </button>
      </div>
      {searchBox('Search')}
      {modeBar}
      {selBar}
      <div className="sidetabs" role="tablist" aria-label="Show">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} className={`${tab === t.key ? 'on' : ''}${dropOn === TAB_DIR[t.key] ? ' drop' : ''}`}
            title={tab === t.key ? `Open the ${t.label} library` : t.label}
            onClick={() => (tab === t.key ? openTab(t.key) : setSettings({ sideTab: t.key }))}
            onDragOver={(ev) => {
              dragOver(TAB_DIR[t.key])(ev);
              if (tab !== t.key && !dragBook.current && [...ev.dataTransfer.types].some((x) => x === DRAG_TYPE || x === 'Files')) holdOpen(`tab:${t.key}`, () => setSettings({ sideTab: t.key }));
            }}
            onDragLeave={() => { if (hover.current?.key === `tab:${t.key}`) stopHover(); setDropOn((d) => (d === TAB_DIR[t.key] ? null : d)); }}
            onDrop={drop(TAB_DIR[t.key])}>
            {t.icon}<span className="label">{t.label}</span>
          </button>
        ))}
      </div>
      <div className={`sidescroll${!showHits && dropOn === TAB_DIR[tab] ? ' droptarget' : ''}`} onContextMenu={(ev) => p.blankMenu && openMenu(ev, p.blankMenu(tab === 'notebooks' ? curBook?.path ?? NB_ROOT : sectionDir))}
        // Empty space below the list counts too: a drop there lands loose in Notes (or at the top of Docs / Files).
        onDragOver={showHits ? undefined : dragOver(TAB_DIR[tab])} onDrop={showHits ? undefined : drop(TAB_DIR[tab])}>
        {conflictsBtn}
        {hitsBlock}
        {!p.folded && !showHits && tab === 'notebooks' && (
          <div className="sectree nbtree" onContextMenu={(ev) => p.blankMenu && openMenu(ev, p.blankMenu(NB_ROOT))}>
            <div className="nbpick">
              <span className="nbtitle">All notebooks</span>
              <button className="iconbtn" title="Add a notebook" onClick={p.onNewNotebook}><Plus {...I} /></button>
              <button className="iconbtn" title="Notebook library" onClick={() => p.onOpenLibrary('notebooks')}><LibraryBig {...I} /></button>
            </div>
            {books.map((b) => {
              const open = p.expanded.has(b.path);
              return (
                <div key={b.path} className={`nbgroup${open ? ' open' : ''}${dropOn === b.path ? ' dropgroup' : ''}${insert?.path === b.path ? (insert.after ? ' insafter' : ' insbefore') : ''}`} style={{ ['--nbc' as string]: `var(--${colorOf(b)})` }}
                  onDragOver={bookOver(b)} onDrop={bookDrop(b)}>
                  <div className={`row dir nbrow${p.selectedDir === b.path ? ' sel' : ''}${dropOn === b.path ? ' drop' : ''}${dragging === b.path ? ' dragging' : ''}`} title={b.path}
                    // Drag a notebook up or down to put it in a different spot in the list.
                    draggable={p.renaming !== b.path}
                    onDragStart={(ev) => { ev.dataTransfer.setData(DRAG_TYPE, b.path); ev.dataTransfer.effectAllowed = 'move'; setDragging(b.path); dragIsDir.current = true; dragBook.current = true; }}
                    onDragEnd={dragDone}
                    onClick={() => {
                      setSettings({ notebook: b.path });
                      if (st.nbClick === 'folder' || !p.onOpenNotebookPage) return p.onToggleDir(b.path);
                      p.onOpenNotebookPage(b.path);
                      if (!open) p.onToggleDir(b.path); // show its sections too
                    }}
                    onContextMenu={(ev) => bookMenu(ev, b)}
                    onDragOver={(ev) => { if (!dragBook.current) dragOver(b.path)(ev); }} onDrop={(ev) => { if (!dragBook.current) drop(b.path)(ev); }}>
                    <ChevronRight className={`chev${open ? ' open' : ''}`} onClick={(ev) => { ev.stopPropagation(); p.onToggleDir(b.path); }} />
                    <NbMini color={colorOf(b)} />
                    {p.renaming === b.path ? (
                      <input autoFocus defaultValue={b.name} onClick={(ev) => ev.stopPropagation()} onFocus={(ev) => ev.target.select()}
                        onKeyDown={(ev) => { if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); p.onRenameDone(b.path, (ev.target as HTMLInputElement).value); } if (ev.key === 'Escape') p.onRenameDone(b.path, null); }}
                        onBlur={(ev) => p.onRenameDone(b.path, ev.target.value)} />
                    ) : <span className="name">{b.name}</span>}
                    <button className="rowadd" title={`New page in ${b.name}`} aria-label={`New page in ${b.name}`} onClick={(ev) => { ev.stopPropagation(); p.onNewIn(b.path, 'md'); }}><Plus {...I} /></button>
                    <span className="nbcount">{countPages(b)}</span>
                  </div>
                  {open && (
                    <div className="nbkids">
                      {rows(b.children ?? [], 1, { prefix: '', dir: b.path })}
                      <button className="addrow" style={{ paddingLeft: 38 }} onClick={() => p.onNewIn(b.path, 'folder')}><Plus {...I} />Add a section</button>
                    </div>
                  )}
                </div>
              );
            })}
            {loose.length > 0 && (
              <>
                {books.length > 0 && <div className="nblabel">Loose pages</div>}
                {rows(loose, 0)}
              </>
            )}
            {!books.length && (
              <div className="emptytree">
                Notebooks hold sections (1, 2, 3…), sections hold subsections (1.1, 1.2…), and your pages live inside.
                <button className="btn primary" style={{ marginTop: 10 }} onClick={p.onNewNotebook}><Plus {...I} />Add a notebook</button>
              </div>
            )}
          </div>
        )}
        {!p.folded && !showHits && (tab === 'docs' || tab === 'files') && (
          <div className="sectree" onContextMenu={(ev) => p.blankMenu && openMenu(ev, p.blankMenu(sectionDir))}>
            <div className="nbpick">
              <span className="nbtitle">{tab === 'docs' ? 'All docs' : 'All files'}</span>
              <button className="iconbtn" title="New folder" onClick={() => p.onNewIn(sectionDir, 'folder')}><FolderPlus {...I} /></button>
              <button className="iconbtn" title={tab === 'docs' ? 'Docs library' : 'Files library'} onClick={() => p.onOpenLibrary(tab === 'docs' ? 'docs' : 'files')}><LibraryBig {...I} /></button>
            </div>
            {rows(sectionEntries, 0)}
            {!sectionEntries.filter((e) => e.name !== ATTACH).length && <div className="emptytree">Empty. Use {newLabel} above, or drag files here.</div>}
          </div>
        )}
      </div>
      {toolsBlock}
      {foot}
    </aside>
  );

}
