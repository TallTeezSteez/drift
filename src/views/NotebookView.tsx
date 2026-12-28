// A notebook's own page: click a notebook in the left menu (Settings > Look > Clicking a notebook).
// Cover, numbered sections with their pages and a line of each page's text, and what was edited last.
// Loaded only when opened. Reads only the pages of this notebook, and only the first bit of each.
import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { BookOpen, Clock, FilePlus2, FileText, FileType2, FolderPlus, LibraryBig, Plus } from 'lucide-react';
import { ATTACH, ext, fs, type Entry } from '../lib/fs';
import { countPages, lastEdited, nbColor, nbIcon, notebooksOf, orderedDirs, sectionColor, useNotebookStore } from '../lib/notebooks';
import type { Props as FileProps } from '../lib/tags';
import { NbCover } from '../ui/Notebook';
import { openMenu, type MenuEntry } from '../ui/store';
import { NotebookReader, type ReadPage, type ReaderLinks } from './NotebookReader';

interface Props {
  path: string;
  tree: Entry[];
  visible?: ((path: string) => boolean) | null;
  fileProps: Record<string, FileProps>;
  activePath: string | null;
  onOpen(path: string): void;
  onNewPage(dir: string): void;
  onNewDoc(dir: string): void;
  onNewSection(dir: string): void;
  onOpenLibrary(): void;
  menuFor(e: Entry | null): MenuEntry[];
  /** Heading links and embeds in the reader (deepLinks on). */
  links?: ReaderLinks;
}

const DAY = 86_400_000;
const PAGE = /\.(md|ddoc|txt|dcanvas|dbase|dform)$/i;
const label = (name: string) => name.replace(PAGE, '');
function ago(ms?: number): string {
  if (!ms) return '';
  const d = Date.now() - ms;
  if (d < 60_000) return 'just now';
  if (d < 3_600_000) return `${Math.round(d / 60_000)} min ago`;
  if (d < DAY) return `${Math.round(d / 3_600_000)}h ago`;
  if (d < 2 * DAY) return 'yesterday';
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
/** A short plain-text line from a page: front matter, markdown marks and HTML taken out. */
function snippetOf(raw: string, kind: string): string {
  let t = raw;
  if (kind === 'ddoc') { try { const j = JSON.parse(raw); t = String(j.html ?? ''); } catch { return ''; } t = t.replace(/<\/(p|h\d|li|tr)>/g, '\n').replace(/<[^>]+>/g, ' '); }
  else t = t.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
  const lines = t.split('\n').filter((l) => !/^[\s|:-]+$/.test(l)).map((l) => l.replace(/^(\s*(#+|>|\[!\w+\]|[-*+]\s+\[[ xX]\]|[-*+]|\d+\.)\s*)+/, '').replace(/[*_`~[\]|]/g, '').replace(/&nbsp;/g, ' ').trim()).filter(Boolean);
  // Skip the title line when it just repeats the page name.
  return lines.slice(lines.length > 1 ? 1 : 0).join(' · ').slice(0, 180);
}
function pagesIn(e: Entry, out: Entry[] = []): Entry[] {
  for (const c of e.children ?? []) {
    if (c.name === ATTACH || c.name.startsWith('.')) continue;
    if (c.dir) pagesIn(c, out); else if (PAGE.test(c.name)) out.push(c);
  }
  return out;
}

export default function NotebookView(p: Props) {
  useNotebookStore();
  const show = (path: string) => !p.visible || p.visible(path);
  const books = notebooksOf(p.tree);
  const idx = books.findIndex((b) => b.path === p.path);
  const book = books[idx];
  const pages = useMemo(() => (book ? pagesIn(book).filter((e) => show(e.path)) : []), [book, p.visible]); // eslint-disable-line react-hooks/exhaustive-deps
  const [snips, setSnips] = useState<Record<string, string>>({});
  const sig = pages.map((e) => `${e.path}:${e.modified ?? 0}`).join('|');
  useEffect(() => {
    let alive = true;
    void (async () => {
      const out: Record<string, string> = {};
      for (const e of pages.slice(0, 80)) {
        const k = ext(e.name);
        if (k !== 'md' && k !== 'txt' && k !== 'ddoc') continue;
        try { out[e.path] = snippetOf(await fs.readText(e.path), k); } catch { /* unreadable */ }
      }
      if (alive) setSnips(out);
    })();
    return () => { alive = false; };
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps

  // Staggered columns: as many ~420px columns as fit; each section goes to the shortest column so far.
  const secsRef = useRef<HTMLDivElement>(null);
  const [reading, setReading] = useState(false);
  useEffect(() => setReading(false), [p.path]);
  const [cols, setCols] = useState(2);
  useEffect(() => {
    const el = secsRef.current;
    if (!el) return;
    const fit = () => setCols(Math.max(1, Math.floor((el.clientWidth + 14) / (420 + 14))));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [book?.path]);

  if (!book) return <div className="editorwrap"><div className="nbpage"><p className="muted">This notebook isn't here anymore. It may have been renamed or moved.</p></div></div>;

  const color = nbColor(book.path, Math.max(0, idx));
  const sections = orderedDirs(book.path, book.children ?? []).filter((e) => show(e.path));
  const loose = (book.children ?? []).filter((e) => !e.dir && PAGE.test(e.name) && show(e.path));
  const recent = [...pages].sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0)).slice(0, 4);
  const doing = pages.filter((e) => ['Doing', 'Waiting'].includes(String(p.fileProps[e.path]?.status ?? ''))).length;

  /** Rough height of a section card: header, page rows, subsections (good enough to balance the columns). */
  const tall = (sec: Entry): number => {
    const kids = sec.children ?? [];
    const own = kids.filter((e) => !e.dir && PAGE.test(e.name) && show(e.path)).length;
    const subs = kids.filter((e) => e.dir && !e.name.startsWith('.') && e.name !== ATTACH && show(e.path));
    return 60 + Math.max(own, subs.length ? 0 : 1) * 44 + subs.reduce((n, x) => n + tall(x) - 20, 0);
  };
  const menu = (ev: MouseEvent, e: Entry) => openMenu(ev, p.menuFor(e));
  const pageRow = (e: Entry) => {
    const pr = p.fileProps[e.path] ?? {};
    const status = typeof pr.status === 'string' ? pr.status : '';
    return (
      <button key={e.path} className="nbprow" onClick={() => p.onOpen(e.path)} onContextMenu={(ev) => menu(ev, e)} title={e.path}>
        {ext(e.name) === 'ddoc' ? <FileType2 className="icon" style={{ color: 'var(--blue)' }} /> : <FileText className="icon" />}
        <span className="pt">
          <span className="pn">{label(e.name)}</span>
          {snips[e.path] && <span className="ps">{snips[e.path]}</span>}
        </span>
        {status && <span className={`hstatus s-${status.toLowerCase()}`}>{status}</span>}
        <span className="pe">{ago(e.modified)}</span>
      </button>
    );
  };
  const section = (sec: Entry, num: string, depth: number): React.ReactNode => {
    const kids = sec.children ?? [];
    const own = kids.filter((e) => !e.dir && PAGE.test(e.name) && show(e.path)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const subs = orderedDirs(sec.path, kids).filter((e) => show(e.path));
    return (
      <div key={sec.path} className={depth ? 'nbsub' : 'nbsec'} style={{ ['--sc' as string]: `var(--${sectionColor(parseInt(num, 10))})` }}>
        <div className="nbsechead" onContextMenu={(ev) => menu(ev, sec)}>
          <span className="secnum">{num}</span>
          <span className="sn">{sec.name}</span>
          <span className="sc">{countPages(sec)} page{countPages(sec) === 1 ? '' : 's'}</span>
          <span className="grow" />
          <button className="iconbtn" title={`New page in ${sec.name}`} onClick={() => p.onNewPage(sec.path)}><FilePlus2 className="icon" /></button>
          <button className="iconbtn" title={`Add a subsection to ${sec.name}`} onClick={() => p.onNewSection(sec.path)}><FolderPlus className="icon" /></button>
        </div>
        {own.map(pageRow)}
        {!own.length && !subs.length && <button className="nbempty" onClick={() => p.onNewPage(sec.path)}><Plus className="icon" />Add the first page</button>}
        {subs.map((s2, i) => section(s2, `${num}.${i + 1}`, depth + 1))}
      </div>
    );
  };

  /** Every page in reading order: loose pages, then each numbered section (its pages, then its subsections). */
  const readOrder = (): ReadPage[] => {
    const out: ReadPage[] = loose.map((e) => ({ entry: e, num: '', section: 'Pages' }));
    const walk = (sec: Entry, num: string, where: string) => {
      const kids = sec.children ?? [];
      kids.filter((e) => !e.dir && PAGE.test(e.name) && show(e.path)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
        .forEach((e, i) => out.push({ entry: e, num: `${num}.${i + 1}`, section: where }));
      orderedDirs(sec.path, kids).filter((e) => show(e.path)).forEach((s2, i) => walk(s2, `${num}.${i + 1}`, `${where} › ${s2.name}`));
    };
    sections.forEach((sec, i) => walk(sec, String(i + 1), sec.name));
    return out.filter((x) => /\.(md|txt|ddoc)$/i.test(x.entry.name)); // databases, forms and canvases open on their own
  };
  const openByName = (name: string) => {
    const want = name.toLowerCase();
    const find = (list: Entry[]): Entry | undefined => {
      for (const e of list) { if (!e.dir && label(e.name).toLowerCase() === want) return e; const f = e.children && find(e.children); if (f) return f; }
      return undefined;
    };
    const hit = find(p.tree);
    if (hit) p.onOpen(hit.path);
  };
  if (reading) return (
    <div className="editorwrap nbview" style={{ ['--nbc' as string]: `var(--${nbColor(book.path, Math.max(0, idx))})` }}>
      <NotebookReader key={book.path} bookPath={book.path} bookName={book.name} pages={readOrder()}
        onClose={() => setReading(false)} onEdit={(path) => p.onOpen(path)} onOpenLink={openByName} links={p.links} />
    </div>
  );

  return (
    <div className="editorwrap nbview">
      <div className="nbpage" style={{ ['--nbc' as string]: `var(--${color})` }}>
        <header className="nbhero">
          <NbCover name={book.name} color={color} icon={nbIcon(book.path)} sections={sections.length} />
          <div className="nbhinfo">
            <span className="kicker">Notebook</span>
            <h1>{book.name}</h1>
            <div className="nbstats">
              <span><b>{sections.length}</b> section{sections.length === 1 ? '' : 's'}</span>
              <span><b>{countPages(book)}</b> page{countPages(book) === 1 ? '' : 's'}</span>
              {doing > 0 && <span><b>{doing}</b> in progress</span>}
              <span>edited {ago(lastEdited(book)) || 'never'}</span>
            </div>
            <div className="nbhbtns">
              <button className="btn primary" onClick={() => setReading(true)}><BookOpen className="icon" />Read notebook</button>
              <button className="btn" onClick={() => p.onNewPage(sections[0]?.path ?? book.path)}><FilePlus2 className="icon" />New page</button>
              <button className="btn" onClick={() => p.onNewDoc(sections[0]?.path ?? book.path)}><FileType2 className="icon" />New doc</button>
              <button className="btn" onClick={() => p.onNewSection(book.path)}><Plus className="icon" />Add a section</button>
              <button className="btn ghost" onClick={p.onOpenLibrary}><LibraryBig className="icon" />All notebooks</button>
            </div>
          </div>
        </header>

        {recent.length > 0 && (
          <>
            <h2 className="nbh2"><Clock className="icon" />Edited last</h2>
            <div className="nbrecent">
              {recent.map((e) => (
                <button key={e.path} className="nbcard" onClick={() => p.onOpen(e.path)} onContextMenu={(ev) => menu(ev, e)} title={e.path}>
                  <span className="cn">{label(e.name)}</span>
                  <span className="cw">{e.path.split('/').slice(2, -1).join(' › ') || book.name}</span>
                  <span className="cs">{snips[e.path] || 'Empty page'}</span>
                  <span className="ce">{ago(e.modified)}</span>
                </button>
              ))}
            </div>
          </>
        )}

        <h2 className="nbh2">Sections</h2>
        <div className="nbsecs" ref={secsRef}>
          {stagger([
            ...(loose.length ? [{ h: 60 + loose.length * 44, node: (
              <div key="::loose" className="nbsec" style={{ ['--sc' as string]: 'var(--overlay)' }}>
                <div className="nbsechead"><span className="sn">Pages</span><span className="sc">not in a section</span></div>
                {loose.map(pageRow)}
              </div>
            ) }] : []),
            ...sections.map((sec, i) => ({ h: tall(sec), node: section(sec, String(i + 1), 0) })),
            { h: 60, node: <button key="::add" className="nbaddsec" onClick={() => p.onNewSection(book.path)}><Plus className="icon" />Add a section</button> },
          ], cols)}
        </div>
      </div>
    </div>
  );
}

/** Deals cards into columns in order, each to the shortest column so far, so there are no gaps under short ones. */
function stagger(cards: { h: number; node: ReactNode }[], cols: number) {
  const out: ReactNode[][] = Array.from({ length: cols }, () => []);
  const hs = new Array(cols).fill(0);
  for (const c of cards) {
    const i = hs.indexOf(Math.min(...hs));
    out[i].push(c.node);
    hs[i] += c.h + 14;
  }
  return out.map((list, i) => <div key={i} className="nbcol">{list}</div>);
}
