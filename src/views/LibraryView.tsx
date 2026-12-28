// Library pages: click Notebooks or Docs (the tab that's already open) in the left menu to see everything at once,
// as a list, a grid or a carousel. Loaded only when opened.
import { boardPicture } from './boardPicture';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { Check, ChevronLeft, ChevronRight, Folder, LayoutGrid, List, GalleryHorizontal, Plus, Search, FileType2, FileText, X, PenTool, Network, ClipboardList, Table } from 'lucide-react';
import { ATTACH, ext, fs, type Entry } from '../lib/fs';
import { getSettings, setSettings, useSettings } from '../lib/settings';
import {
  NB_COLORS, NB_COLOR_NAMES, NB_ICONS, NB_ROOT, loosePages, countPages, lastEdited, moveSection, nbColor, nbIcon, notebooksOf, orderedDirs, sectionColor,
  setNotebookMeta, useNotebookStore,
} from '../lib/notebooks';
import { NbCover, NbGlyph, NbMini } from '../ui/Notebook';
import { openMenu } from '../ui/store';
import { answersOf, kindOf, plainName, shelfFiles, type DocKind, type Shelf } from '../lib/docKinds';

type View = 'list' | 'grid' | 'carousel';
interface Props {
  kind: 'notebooks' | 'docs' | 'files';
  /** Which page over the Docs folder this is (kind 'docs' only): Docs = documents, Boards = whiteboards + diagrams, Forms. */
  shelf?: Shelf;
  tree: Entry[];
  visible?: ((path: string) => boolean) | null;
  onOpen(path: string): void;
  onOpenNotebook(path: string): void;
  /** No argument = the page's own kind (a doc, a text file, a notebook). A command id (newcanvas, newform, newdiagram) = that. */
  onNew(cmd?: string): void;
  onNewSection(notebook: string): void;
  menuFor(e: Entry): import('../ui/store').MenuEntry[];
  /** Properties and tags of every file (from App's index), for the list-view columns. */
  fileProps?: Record<string, import('../lib/tags').Props>;
  fileTags?: Record<string, string[]>;
}

/** List-view columns you can add (the + at the end of the header row). */
const COLS: Record<string, string> = {
  folder: 'Folder', owner: "Who's on it", description: 'Description', status: 'Status', due: 'Due date', priority: 'Priority',
  visibility: 'Private / public', tags: 'Tags', created: 'Created', edited: 'Last worked on', size: 'Size', sections: 'Sections', pages: 'Pages',
};
const COLS_FOR: Record<string, string[]> = {
  notebooks: ['sections', 'pages', 'created', 'edited'],
  docs: ['folder', 'owner', 'description', 'status', 'due', 'priority', 'visibility', 'tags', 'created', 'edited'],
  files: ['folder', 'owner', 'description', 'status', 'due', 'visibility', 'tags', 'created', 'edited', 'size'],
};
const COLS_DEFAULT: Record<string, string[]> = { notebooks: ['sections', 'pages', 'edited'], docs: ['folder', 'status', 'edited'], files: ['folder', 'size', 'edited'] };
function bytes(n?: number): string {
  if (n === undefined) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

interface Item { path: string; name: string; folder: string; edited: number; color: string; sub: string; entry: Entry; sections: Entry[] }

const WEEK = 7 * 24 * 3600 * 1000;
function ago(ms: number): string {
  if (!ms) return '';
  const d = Date.now() - ms;
  if (d < 60_000) return 'just now';
  if (d < 3_600_000) return `${Math.round(d / 60_000)} min ago`;
  if (d < 86_400_000) return `${Math.round(d / 3_600_000)}h ago`;
  if (d < 2 * 86_400_000) return 'yesterday';
  if (d < WEEK) return new Date(ms).toLocaleDateString(undefined, { weekday: 'short' });
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// The three pages over the Docs folder. Each lists its own kinds (lib/docKinds.ts), with a chip per kind when it has more than one.
type DocType = 'all' | DocKind;
const SHELVES: Record<Shelf, { title: string; types: [DocKind, string, string, string][]; empty: string }> = { // kind, chip, "New ..." label, command id ('' = the plain New doc)
  docs: { title: 'Docs', types: [['doc', 'Docs', 'New doc', ''], ['base', 'Databases', 'New doc', '']], empty: 'Docs are Word-style documents.' },
  boards: { title: 'Boards', types: [['board', 'Whiteboards', 'New whiteboard', 'newcanvas'], ['diagram', 'Diagrams', 'New diagram', 'newdiagram']], empty: 'A whiteboard is an endless page to draw, sketch and wire up on. Diagrams are draw.io drawings.' },
  forms: { title: 'Forms', types: [['form', 'Forms', 'New form', 'newform']], empty: 'A form asks questions step by step and saves each answer as a file.' },
};
/** Cards and rows for things that aren't pages of text: their own icon, color and plain name instead of a sheet of lines. */
const KIND_LOOK: Partial<Record<DocKind, { icon: typeof PenTool; color: string; name: string }>> = {
  board: { icon: PenTool, color: 'peach', name: 'Whiteboard' }, diagram: { icon: Network, color: 'teal', name: 'Diagram' },
  form: { icon: ClipboardList, color: 'teal', name: 'Form' }, base: { icon: Table, color: 'green', name: 'Database' },
};
function KindCard({ path, file, name, sub, edited, big }: { path: string; file: string; name: string; sub: string; edited: number; big: boolean }) {
  const kind = kindOf(file);
  const k = KIND_LOOK[kind]!;
  const [pic, setPic] = useState<React.ReactNode>(null);
  useEffect(() => {
    if (kind !== 'board' && kind !== 'diagram') return;
    let alive = true;
    void fs.readText(path).then((raw) => { if (alive) setPic(boardPicture(file, raw)); }).catch(() => { if (alive) setPic(null); });
    return () => { alive = false; };
  }, [path, file, kind, edited]);
  return (
    <div className={`kindcard k-${kind}${big ? ' big' : ''}${pic ? ' pic' : ''}`} style={{ ['--kc' as string]: `var(--${k.color})` }}>
      {pic ? <div className="kthumb">{pic}</div> : <span className="kicon"><k.icon className="icon" /></span>}
      <div className="dtitle">{name}</div>
      <span className="dkind">{k.name}{sub ? ` · ${sub}` : ''}</span>
    </div>
  );
}
const DOC_EXT = ['ddoc', 'docx', 'md', 'txt', 'dcanvas', 'excalidraw', 'dbase', 'dform', 'drawio'];
function docFiles(list: Entry[], any: boolean, out: Entry[] = []): Entry[] {
  for (const e of list) {
    if (e.name === ATTACH || e.name.startsWith('.')) continue;
    if (e.dir) docFiles(e.children ?? [], any, out);
    else if (any || DOC_EXT.includes(ext(e.name)) || /\.drawio\.svg$/i.test(e.name)) out.push(e);
  }
  return out;
}
/** Colors for the file-type badge in the Files library. */
const EXT_COLOR: Record<string, string> = { pdf: 'red', docx: 'blue', ddoc: 'blue', xlsx: 'green', csv: 'green', png: 'pink', jpg: 'pink', jpeg: 'pink', gif: 'pink', webp: 'pink', md: 'accent', txt: 'teal', zip: 'yellow', mp3: 'peach', m4a: 'peach', wav: 'peach', mp4: 'peach' };


export default function LibraryView(p: Props) {
  useNotebookStore(); // colors, icons and order
  const s = useSettings();
  const vkey = p.kind === 'docs' && p.shelf && p.shelf !== 'docs' ? p.shelf : p.kind; // each page remembers its own view
  const view: View = s.libView?.[vkey] ?? (p.kind === 'notebooks' || vkey !== p.kind ? 'grid' : 'carousel');
  const setView = (v: View) => setSettings({ libView: { ...getSettings().libView, [vkey]: v } });
  const [q, setQ] = useState('');
  const [week, setWeek] = useState(false);
  const shelf: Shelf = p.kind === 'docs' ? p.shelf ?? 'docs' : 'docs';
  const SH = SHELVES[shelf];
  const [type, setType] = useState<DocType>('all');
  // What New makes: the picked chip's kind, else the page's first kind (a doc, a whiteboard, a form).
  const pick = SH.types.find((x) => x[0] === type) ?? SH.types[0];
  const [sort, setSort] = useState<string>(p.kind === 'notebooks' ? 'name' : 'edited');
  const [sortDown, setSortDown] = useState(true);
  const cols = (s.libCols?.[p.kind] ?? COLS_DEFAULT[p.kind]).filter((c) => COLS_FOR[p.kind].includes(c));
  const showLoose = p.kind === 'notebooks' && s.libLoose !== false;
  const [folder, setFolder] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const show = (path: string) => !p.visible || p.visible(path);

  const rootName = p.kind === 'files' ? 'Files' : 'Docs';
  const docsRoot = p.tree.find((e) => e.path === rootName);
  // Folder chips: only folders that hold something this page lists (the Boards page doesn't offer a folder with no boards in it).
  const folders = (docsRoot?.children ?? []).filter((e) => e.dir && e.name !== ATTACH && !e.name.startsWith('.') && show(e.path) && (p.kind !== 'docs' || shelfFiles(e.children ?? [], shelf).length > 0));
  const answers = useMemo(() => (shelf === 'forms' ? answersOf(docsRoot?.children ?? []) : {}), [docsRoot, shelf]);

  // How many of each type there are in Docs (shown on the chips), whatever the search box says.
  const counts = useMemo(() => {
    const n: Record<string, number> = {};
    if (p.kind === 'docs') for (const d of shelfFiles(docsRoot?.children ?? [], shelf)) if (show(d.path)) { n.all = (n.all ?? 0) + 1; const t = kindOf(d.name); n[t] = (n[t] ?? 0) + 1; }
    return n;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.tree, p.kind, shelf, p.visible]);

  /** "3 answers" for a form that has some. */
  const answerCount = (path: string) => {
    const n = (answers[path]?.children ?? []).filter((c) => !c.dir && ext(c.name) === 'md').length;
    return n ? `${n} answer${n === 1 ? '' : 's'}` : '';
  };
  const items: Item[] = useMemo(() => {
    let list: Item[];
    if (p.kind === 'notebooks') {
      const books = notebooksOf(p.tree).filter((b) => show(b.path));
      list = books.map((b, i) => {
        const sections = orderedDirs(b.path, b.children ?? []);
        const pages = countPages(b);
        return { path: b.path, name: b.name, folder: '', edited: lastEdited(b), color: nbColor(b.path, i), entry: b, sections,
          sub: `${sections.length} section${sections.length === 1 ? '' : 's'} · ${pages} page${pages === 1 ? '' : 's'}` };
      });
      // Loose pages: notes sitting right in Notes, outside any notebook (toggle in the bar above).
      const loose = loosePages(p.tree).filter((e) => show(e.path));
      if (showLoose && loose.length) {
        const entry: Entry = { path: NB_ROOT, name: 'Loose pages', dir: true, children: loose };
        list.push({ path: NB_ROOT, name: 'Loose pages', folder: '', edited: lastEdited(entry), color: 'overlay', entry, sections: [],
          sub: `${loose.length} page${loose.length === 1 ? '' : 's'} not in a notebook` });
      }
    } else {
      list = (p.kind === 'docs' ? shelfFiles(docsRoot?.children ?? [], shelf).filter((d) => shelf !== 'docs' || DOC_EXT.includes(ext(d.name))) : docFiles(docsRoot?.children ?? [], true)).filter((d) => show(d.path) && (!folder || d.path.startsWith(folder + '/'))).map((d) => {
        const parts = d.path.split('/');
        return { path: d.path, name: p.kind === 'files' ? d.name : plainName(d.name), folder: parts.slice(1, -1).join(' › ') || rootName,
          edited: d.modified ?? 0, color: EXT_COLOR[ext(d.name)] ?? (p.kind === 'files' ? 'overlay' : 'peach'), entry: d, sections: [], sub: answerCount(d.path) };
      });
    }
    const needle = q.trim().toLowerCase();
    if (needle) list = list.filter((x) => x.name.toLowerCase().includes(needle) || x.folder.toLowerCase().includes(needle));
    if (week) list = list.filter((x) => Date.now() - x.edited < WEEK);
    if (p.kind === 'docs' && type !== 'all') list = list.filter((x) => kindOf(x.entry.name) === type);
    const key = (x: Item): string | number => {
      if (sort === 'name') return x.name.toLowerCase();
      if (sort === 'edited') return x.edited;
      if (sort === 'created') return x.entry.created ?? 0;
      if (sort === 'size') return x.entry.size ?? 0;
      if (sort === 'sections') return x.sections.length;
      if (sort === 'pages') return countPages(x.entry);
      if (sort === 'folder') return x.folder.toLowerCase();
      const v = p.fileProps?.[x.path]?.[sort];
      return v === undefined || v === null ? '' : String(v).toLowerCase();
    };
    const numeric = ['edited', 'created', 'size', 'sections', 'pages'].includes(sort);
    list.sort((a, b) => {
      const ka = key(a), kb = key(b);
      const c = typeof ka === 'number' && typeof kb === 'number' ? ka - kb : String(ka).localeCompare(String(kb), undefined, { numeric: true });
      return (numeric ? -c : c) * (sortDown ? 1 : -1);
    });
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.tree, p.kind, shelf, answers, p.visible, q, week, type, sort, sortDown, folder, s.notebook, showLoose, p.fileProps]);

  useEffect(() => { setAt((i) => Math.max(0, Math.min(i, items.length - 1))); }, [items.length]);

  const open = (x: Item) => (p.kind === 'notebooks' ? p.onOpenNotebook(x.path) : p.onOpen(x.path));
  function menu(ev: MouseEvent, x: Item) {
    if (p.kind !== 'notebooks') return openMenu(ev, p.menuFor(x.entry));
    const notes = p.tree.find((e) => e.path === NB_ROOT)?.children ?? [];
    openMenu(ev, [
      { label: 'Open notebook', icon: <NbGlyph icon={nbIcon(x.path)} />, run: () => open(x) },
      { label: 'Add a section', icon: <Plus className="icon" />, run: () => p.onNewSection(x.path) },
      'sep',
      ...NB_COLORS.map((c) => ({ label: `Color: ${NB_COLOR_NAMES[c]}`, icon: <span className="colordot" style={{ background: `var(--${c})` }} />, run: () => setNotebookMeta(x.path, { color: c }) })),
      'sep',
      ...NB_ICONS.map((ic) => ({ label: `Icon: ${ic[0].toUpperCase()}${ic.slice(1)}`, icon: <NbGlyph icon={ic} />, run: () => setNotebookMeta(x.path, { icon: ic }) })),
      'sep',
      { label: 'Move earlier', run: () => moveSection(NB_ROOT, notes, x.name, -1) },
      { label: 'Move later', run: () => moveSection(NB_ROOT, notes, x.name, 1) },
      'sep',
      ...p.menuFor(x.entry),
    ]);
  }

  const title = p.kind === 'notebooks' ? 'Notebooks' : p.kind === 'docs' ? SH.title : 'Files';
  const heading = title;
  const thumb = (x: Item, big = false) => (p.kind === 'notebooks'
    ? <NbCover name={x.name} color={x.color} icon={nbIcon(x.path)} sections={x.sections.length} big={big} />
    : p.kind === 'files' ? (
      <div className={`filecard${big ? ' big' : ''}`} style={{ ['--fc' as string]: `var(--${x.color})` }}>
        <span className="fext">{(ext(x.entry.name) || 'file').toUpperCase()}</span>
        <div className="dtitle">{x.name}</div>
      </div>
    ) : KIND_LOOK[kindOf(x.entry.name)] ? (
      <KindCard path={x.path} file={x.entry.name} name={x.name} sub={x.sub} edited={x.edited} big={big} />
    ) : (
      <div className={`docsheet${big ? ' big' : ''}`}>
        <div className="dtitle">{x.name}</div>
        {big && preview?.path === x.path && preview.lines.length
          ? <div className="dtext">{preview.lines.slice(preview.lines[0]?.toLowerCase() === x.name.toLowerCase() ? 1 : 0).map((l, i) => <p key={i}>{l}</p>)}</div>
          : [92, 78, 86, 60, 90, 72, 84, 66].slice(0, big ? 8 : 6).map((w, i) => <span key={i} style={{ width: `${w}%` }} />)}
        <span className="dkind">{ext(x.entry.name).toUpperCase()}</span>
      </div>
    ));
  const meta = (x: Item) => (p.kind === 'notebooks' ? `${x.sub} · edited ${ago(x.edited)}` : `${x.folder}${x.sub ? ` · ${x.sub}` : ''} · edited ${ago(x.edited)}`);

  /** One cell of the list view. Properties come from each file's Properties (bottom bar of a page or doc). */
  function cell(c: string, x: Item): React.ReactNode {
    const pr = p.fileProps?.[x.path] ?? {};
    const v = pr[c];
    switch (c) {
      case 'folder': return x.folder;
      case 'created': return ago(x.entry.created ?? 0);
      case 'edited': return ago(x.edited);
      case 'size': return bytes(x.entry.size);
      case 'sections': return x.sections.length;
      case 'pages': return countPages(x.entry);
      case 'tags': return (p.fileTags?.[x.path] ?? []).map((t) => <span key={t} className="rtag">#{t}</span>);
      case 'visibility': return <span className={`rpill ${String(v ?? 'Private').toLowerCase()}`}>{String(v ?? 'Private')}</span>;
      case 'status': return v ? <span className={`rpill s-${String(v).toLowerCase()}`}>{String(v)}</span> : '';
      case 'due': return typeof v === 'string' ? new Date(`${v}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
      default: return v === undefined || v === null ? '' : String(v);
    }
  }
  function colMenu(el: HTMLElement) {
    const r = el.getBoundingClientRect();
    const toggle = (c: string) => {
      const now = (getSettings().libCols?.[p.kind] ?? COLS_DEFAULT[p.kind]);
      const next = now.includes(c) ? now.filter((x) => x !== c) : [...now, c];
      setSettings({ libCols: { ...getSettings().libCols, [p.kind]: next } });
    };
    const reopen = (c: string) => () => { toggle(c); setTimeout(() => colMenu(el), 0); };
    openMenu({ clientX: Math.max(8, r.right - 230), clientY: r.bottom + 4, preventDefault() {}, stopPropagation() {} }, [
      ...COLS_FOR[p.kind].map((c) => ({ label: COLS[c], icon: (getSettings().libCols?.[p.kind] ?? COLS_DEFAULT[p.kind]).includes(c) ? <Check className="icon" style={{ color: 'var(--accent)' }} /> : <span className="checkbox" />, run: reopen(c) })),
      'sep',
      { label: "Who's on it, description, status, due date and private/public come from each page's Properties (bottom bar).", disabled: true },
    ]);
  }

  function carouselKey(e: KeyboardEvent) {
    if (e.key === 'ArrowLeft') { e.preventDefault(); setAt((i) => Math.max(0, i - 1)); }
    if (e.key === 'ArrowRight') { e.preventDefault(); setAt((i) => Math.min(items.length - 1, i + 1)); }
    if (e.key === 'Enter' && items[at]) open(items[at]);
  }
  const cur = items[at];
  // Carousel: real text on the big sheet and a few lines of detail under it, instead of a blank page.
  const [preview, setPreview] = useState<{ path: string; lines: string[] } | null>(null);
  const curPath = view === 'carousel' && cur && p.kind !== 'notebooks' ? cur.path : null;
  useEffect(() => {
    if (!curPath) return;
    const k = ext(curPath);
    if (!['md', 'txt', 'ddoc'].includes(k)) { setPreview(null); return; }
    let alive = true;
    void fs.readText(curPath).then((raw) => {
      let t = raw;
      if (k === 'ddoc') { try { t = String(JSON.parse(raw).html ?? '').replace(/<\/(p|h\d|li|tr)>/g, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' '); } catch { t = ''; } }
      else t = t.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
      const lines = t.split('\n').filter((l) => !/^[\s|:-]+$/.test(l)).map((l) => l.replace(/^(\s*(#+|>|\[!\w+\]|[-*+]\s+\[[ xX]\]|[-*+]|\d+\.)\s*)+/, '').replace(/[*_`~[\]|]/g, '').trim()).filter(Boolean);
      if (alive) setPreview({ path: curPath, lines: lines.slice(0, 14) });
    }).catch(() => { if (alive) setPreview(null); });
    return () => { alive = false; };
  }, [curPath, cur?.edited]); // eslint-disable-line react-hooks/exhaustive-deps
  const facts = (x: Item): [string, React.ReactNode][] => {
    const pr = p.fileProps?.[x.path] ?? {};
    const tags = p.fileTags?.[x.path] ?? [];
    if (p.kind === 'notebooks') {
      const pages = countPages(x.entry);
      const doing = Object.entries(p.fileProps ?? {}).filter(([k, v]) => k.startsWith(x.path + '/') && (v.status === 'Doing' || v.status === 'Waiting')).length;
      return [['Sections', x.sections.length], ['Pages', pages], ['In progress', doing], ['Last edited', ago(x.edited) || '—']];
    }
    const out: [string, React.ReactNode][] = [
      ['Type', KIND_LOOK[kindOf(x.entry.name)]?.name ?? (ext(x.entry.name) || 'file').toUpperCase()], ['Folder', x.folder], ['Edited', ago(x.edited) || '—'],
    ];
    if (x.entry.created) out.push(['Created', ago(x.entry.created)]);
    if (x.entry.size !== undefined) out.push(['Size', bytes(x.entry.size)]);
    for (const k of ['status', 'owner', 'due', 'visibility'] as const) if (pr[k] !== undefined && pr[k] !== '') out.push([k[0].toUpperCase() + k.slice(1), String(pr[k])]);
    if (tags.length) out.push(['Tags', tags.map((t) => <span key={t} className="rtag">#{t}</span>)]);
    return out;
  };
  const recentIn = (x: Item): Entry[] => {
    const all: Entry[] = [];
    const walk = (l: Entry[]) => { for (const e of l) { if (e.dir) walk(e.children ?? []); else if (/\.(md|ddoc|txt|dcanvas)$/i.test(e.name)) all.push(e); } };
    walk(x.entry.children ?? []);
    return all.sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0)).slice(0, 3);
  };

  return (
    <div className="editorwrap library">
      <div className="libhead">
        <h1>{heading}</h1>
        <span className="grow" />
        {p.kind === 'docs' && SH.types.filter((t) => t[3] && t !== pick).map((t) => (
          <button key={t[0]} className="btn" onClick={() => p.onNew(t[3])}><Plus className="icon" />{t[2].slice(4, 5).toUpperCase() + t[2].slice(5)}</button>
        ))}
        <button className="btn primary" onClick={() => p.onNew(p.kind === 'docs' ? pick[3] || undefined : undefined)}><Plus className="icon" />{p.kind === 'notebooks' ? 'Add a notebook' : p.kind === 'docs' ? pick[2] : 'New text file'}</button>
      </div>
      {p.kind === 'docs' && SH.types.filter((t) => counts[t[0]]).length > 1 && (
        <div className="libbar libtypes" role="tablist" aria-label="Type">
          {([['all', 'Everything'], ...SH.types] as [DocType, string][]).map(([k, label]) => (
            <button key={k} role="tab" aria-selected={type === k} className={`libchip${type === k ? ' on' : ''}`} onClick={() => setType(k)}>{label}<small>{counts[k] ?? 0}</small></button>
          ))}
        </div>
      )}
      <div className="libbar">
        <label className="searchbox libsearch">
          <Search className="icon" />
          <input value={q} placeholder={`Search ${title.toLowerCase()}`} onChange={(e) => setQ(e.target.value)} spellCheck={false} />
          {q && <button className="iconbtn" title="Clear" onClick={() => setQ('')}><X className="icon" style={{ width: 14, height: 14 }} /></button>}
        </label>
        <button className={`libchip${!week ? ' on' : ''}`} onClick={() => setWeek(false)}>All</button>
        <button className={`libchip${week ? ' on' : ''}`} onClick={() => setWeek(true)}>Edited this week</button>
        <span className="grow" />
        {p.kind === 'notebooks' && (
          <button className={`libchip${showLoose ? ' on' : ''}`} title="Show the pages that aren't in a notebook as their own stack" onClick={() => setSettings({ libLoose: !showLoose })}>
            {showLoose ? '✓ ' : ''}Loose pages
          </button>
        )}
        <select className="libsort" value={['edited', 'name'].includes(sort) ? sort : 'col'} onChange={(e) => { setSort(e.target.value); setSortDown(true); }} aria-label="Sort">
          <option value="edited">Sort: Last edited</option>
          <option value="name">Sort: Name</option>
          {!['edited', 'name'].includes(sort) && <option value="col">Sort: {COLS[sort] ?? sort}</option>}
        </select>
        <div className="libviews" role="tablist" aria-label="View">
          {([['list', 'List', List], ['grid', 'Grid', LayoutGrid], ['carousel', 'Carousel', GalleryHorizontal]] as const).map(([v, label, Icon]) => (
            <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}><Icon className="icon" />{label}</button>
          ))}
        </div>
      </div>
      {p.kind !== 'notebooks' && folders.length > 0 && (
        <div className="libfolders">
          <button className={`libchip${!folder ? ' on' : ''}`} onClick={() => setFolder(null)}><Folder className="icon" />All {title.toLowerCase()}</button>
          {folders.map((f) => <button key={f.path} className={`libchip${folder === f.path ? ' on' : ''}`} onClick={() => setFolder(f.path)}><Folder className="icon" />{f.name}</button>)}
        </div>
      )}

      {!items.length && (
        <div className="empty" style={{ height: 'auto', paddingTop: 60 }}>
          <div>
            <h2>{q || week ? 'Nothing matches' : p.kind === 'docs' && type !== 'all' ? `No ${pick[1].toLowerCase()} yet` : `No ${title.toLowerCase()} yet`}</h2>
            <p>{q || week ? 'Try another search or filter.' : p.kind === 'notebooks' ? 'A notebook holds numbered sections, and your pages live inside.' : p.kind === 'docs' ? SH.empty : 'Drop any file onto Files in the left menu.'}</p>
          </div>
        </div>
      )}

      {items.length > 0 && view === 'grid' && (
        <div className={`libgrid ${p.kind === 'files' ? 'docs' : p.kind}`}>
          {items.map((x) => (
            <button key={x.path} className="libcard" onClick={() => open(x)} onContextMenu={(e) => menu(e, x)} title={x.path}>
              {thumb(x)}
              <span className="cname">{x.name}</span>
              <span className="cmeta">{meta(x)}</span>
            </button>
          ))}
          {p.kind === 'notebooks' && (
            <button className="libcard" onClick={() => p.onNew(p.kind === 'docs' ? pick[3] || undefined : undefined)}>
              <span className="nbadd"><span className="plus"><Plus className="icon" /></span>Add a notebook</span>
              <span className="cmeta">Pick a color and an icon after</span>
            </button>
          )}
        </div>
      )}

      {items.length > 0 && view === 'list' && (
        <div className="liblist table" style={{ ['--cols' as string]: `minmax(200px, 2fr) ${cols.map((c) => (c === 'description' ? 'minmax(160px, 2fr)' : 'minmax(96px, 1fr)')).join(' ')} 40px` }}>
          <div className="libth">
            {[['name', 'Name'] as const, ...cols.map((c) => [c, COLS[c]] as const)].map(([c, l]) => (
              <button key={c} className={sort === c ? 'on' : ''} onClick={() => { if (sort === c) setSortDown((d) => !d); else { setSort(c); setSortDown(true); } }}>
                {l}{sort === c ? (sortDown ? ' ↓' : ' ↑') : ''}
              </button>
            ))}
            <button className="addcol" title="Add or remove columns" onClick={(e) => colMenu(e.currentTarget)}><Plus className="icon" /></button>
          </div>
          {items.map((x) => (
            <button key={x.path} className="librow" onClick={() => open(x)} onContextMenu={(e) => menu(e, x)} title={x.path}>
              <span className="rname">
                {p.kind === 'notebooks' ? <NbMini color={x.color} /> : p.kind === 'docs' && KIND_LOOK[kindOf(x.entry.name)] ? (() => { const k = KIND_LOOK[kindOf(x.entry.name)]!; return <k.icon className="icon" style={{ color: `var(--${k.color})` }} />; })() : ext(x.entry.name) === 'ddoc' || ext(x.entry.name) === 'docx' ? <FileType2 className="icon" style={{ color: 'var(--blue)' }} /> : <FileText className="icon" />}
                <span>{x.name}</span>
              </span>
              {cols.map((c) => <span key={c} className={`rmeta c-${c}`}>{cell(c, x)}</span>)}
              <span />
            </button>
          ))}
        </div>
      )}

      {items.length > 0 && view === 'carousel' && cur && (
        <div className="libcarousel" tabIndex={0} onKeyDown={carouselKey} ref={strip}>
          <div className="cstage">
            <button className="iconbtn cnav" title="Back (←)" disabled={at === 0} onClick={() => setAt(at - 1)}><ChevronLeft className="icon" /></button>
            <div className="ctrack">
              {items.map((x, i) => {
                const d = i - at;
                if (Math.abs(d) > 3) return null;
                const style = d === 0 ? {} : {
                  transform: `translateX(${d * 150 + (d > 0 ? 70 : -70)}px) rotateY(${d > 0 ? -42 : 42}deg) scale(${1 - Math.min(Math.abs(d), 3) * 0.1})`,
                  opacity: 1 - Math.abs(d) * 0.22, zIndex: 10 - Math.abs(d),
                };
                return (
                  <button key={x.path} className={`citem${d === 0 ? ' center' : ''}`} style={style}
                    onClick={() => (d === 0 ? open(x) : setAt(i))} onContextMenu={(e) => menu(e, x)} title={d === 0 ? `Open ${x.name}` : x.name}>
                    {thumb(x, true)}
                  </button>
                );
              })}
            </div>
            <button className="iconbtn cnav" title="Next (→)" disabled={at >= items.length - 1} onClick={() => setAt(at + 1)}><ChevronRight className="icon" /></button>
          </div>
          <div className="cinfo">
            <div className="cname">{cur.name}</div>
            <div className="cmeta">{meta(cur)}</div>
            {p.kind === 'notebooks' && cur.sections.length > 0 && (
              <div className="csecs">
                {cur.sections.map((sec, i) => (
                  <span key={sec.path} className="csec" style={{ ['--sc' as string]: `var(--${sectionColor(i + 1)})` }}><b>{i + 1}</b>{sec.name}</span>
                ))}
              </div>
            )}
            {p.fileProps?.[cur.path]?.description && <div className="cdesc">{String(p.fileProps[cur.path].description)}</div>}
            <div className="cfacts">
              {facts(cur).map(([k, v]) => <div key={k} className="cfact"><span>{k}</span><b>{v}</b></div>)}
            </div>
            {p.kind === 'notebooks' && recentIn(cur).length > 0 && (
              <div className="crecent">
                <span className="crl">Edited last</span>
                {recentIn(cur).map((e) => (
                  <button key={e.path} className="crow" onClick={() => p.onOpen(e.path)} title={e.path}>
                    <FileText className="icon" /><span>{e.name.replace(/\.(md|ddoc|txt|dcanvas)$/i, '')}</span><small>{ago(e.modified ?? 0)}</small>
                  </button>
                ))}
              </div>
            )}
            <div className="cbtns">
              <button className="btn primary" onClick={() => open(cur)}>{p.kind === 'notebooks' ? 'Open notebook' : 'Open'}</button>
              {p.kind === 'notebooks' && <button className="btn" onClick={() => p.onNewSection(cur.path)}><Plus className="icon" />Add a section</button>}
            </div>
            <div className="cdots">{items.slice(0, 12).map((x, i) => <button key={x.path} aria-label={x.name} className={i === at ? 'on' : ''} onClick={() => setAt(i)} />)}</div>
          </div>
        </div>
      )}
    </div>
  );
}
