// Read a notebook like a book: every page in order (loose pages, then each numbered section and its subsections),
// one sheet at a time with Previous / Next (arrow keys, Page Up / Down), or all pages in one long scroll.
// Opened from the "Read notebook" button on a notebook's page. Reads files only; never changes them.
import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, List, Pencil, Rows3, X } from 'lucide-react';
import DOMPurify from 'dompurify';
import { ext, fs, type Entry } from '../lib/fs';
import { mdToHtml } from '../lib/md';
import { targetTries } from '../lib/linkParts';
import type { DeepApi } from '../lib/deepLinks';

export interface ReadPage { entry: Entry; num: string; section: string }
/** Heading links and page embeds (deepLinks on): open a link that isn't in this notebook, and where embeds read pages from. */
export interface ReaderLinks { open(target: string, from: string): void; api: DeepApi }

const PAGE = /\.(md|ddoc|txt|dcanvas|dbase|dform)$/i;
const label = (name: string) => name.replace(PAGE, '');
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const KEEP = 'drift-read-place'; // localStorage: last page read in each notebook

/** Front matter becomes a row of small chips (status, due, lead…) above the page. */
function splitFront(raw: string): { props: [string, string][]; body: string } {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { props: [], body: raw };
  const props: [string, string][] = [];
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([\w ]+):\s*(.*)$/);
    if (!kv || !kv[2] || kv[1] === 'tags') continue;
    props.push([kv[1], kv[2].replace(/^\[|\]$/g, '').replace(/^"|"$/g, '')]);
  }
  return { props, body: raw.slice(m[0].length) };
}

async function pageHtml(e: Entry, deep: boolean): Promise<{ props: [string, string][]; html: string }> {
  const k = ext(e.name);
  if (k !== 'md' && k !== 'txt' && k !== 'ddoc') return { props: [], html: '' };
  const raw = await fs.readText(e.path);
  if (k === 'ddoc') {
    let html = '';
    try { html = String(JSON.parse(raw).html ?? ''); } catch { /* not a doc */ }
    return { props: [], html: DOMPurify.sanitize(html, { FORBID_TAGS: ['script', 'style', 'iframe', 'form', 'button', 'input', 'textarea'] }) };
  }
  if (k === 'txt') return { props: [], html: `<pre class="nbread-txt">${esc(raw)}</pre>` };
  const { props, body } = splitFront(raw);
  // Heading links on: [[Page#Heading]] keeps its heading and ![[Page]] gets an embed spot (filled in once the page shows).
  if (deep) return { props, html: await mdToHtml((await import('../lib/deepLinks')).prepMarkdown(body)) };
  // [[Page]] and [[Page|text]] become links the reader can follow (mdToHtml cleans the HTML afterwards).
  const linked = body.replace(/(?<!!)\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g, (_m, to: string, text?: string) =>
    `<a href="#" data-wiki="${esc(to.trim())}">${esc((text ?? to).trim())}</a>`);
  return { props, html: await mdToHtml(linked) };
}

interface Props {
  bookPath: string;
  bookName: string;
  pages: ReadPage[];
  onClose(): void;
  onEdit(path: string): void;
  onOpenLink(name: string): void;
  links?: ReaderLinks;
}

export function NotebookReader(p: Props) {
  const { pages } = p;
  const start = useMemo(() => {
    try { const saved = JSON.parse(localStorage.getItem(KEEP) ?? '{}')[p.bookPath]; const i = pages.findIndex((x) => x.entry.path === saved); return i >= 0 ? i : 0; } catch { return 0; }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [at, setAt] = useState(start);
  const [dir, setDir] = useState<1 | -1>(1);
  const [mode, setMode] = useState<'flip' | 'scroll'>(() => (localStorage.getItem('drift-read-mode') === 'scroll' ? 'scroll' : 'flip'));
  const [toc, setToc] = useState(false);
  const [cache, setCache] = useState<Record<string, { props: [string, string][]; html: string }>>({});
  const sheetRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const cur = pages[at];
  // Load this page and the ones either side (or, in scroll mode, every page) so flipping is instant.
  useEffect(() => {
    const want = mode === 'scroll' ? pages : [pages[at - 1], cur, pages[at + 1]].filter(Boolean);
    let alive = true;
    void (async () => {
      for (const pg of want) {
        if (cache[pg.entry.path]) continue;
        try {
          const got = await pageHtml(pg.entry, !!p.links);
          if (!alive) return;
          setCache((c) => ({ ...c, [pg.entry.path]: got }));
        } catch { /* unreadable: shown as empty */ }
      }
    })();
    return () => { alive = false; };
  }, [at, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!cur) return;
    try { const all = JSON.parse(localStorage.getItem(KEEP) ?? '{}'); all[p.bookPath] = cur.entry.path; localStorage.setItem(KEEP, JSON.stringify(all)); } catch { /* storage full */ }
    if (mode === 'flip') sheetRef.current?.scrollTo({ top: 0 });
  }, [at]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (i: number) => { if (i < 0 || i >= pages.length || i === at) return; setDir(i > at ? 1 : -1); setAt(i); if (mode === 'scroll') document.getElementById(`nbr-${i}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  useEffect(() => {
    rootRef.current?.focus();
    const key = (ev: KeyboardEvent) => {
      if (document.querySelector('.scrim')) return; // a dialog is open
      const t = ev.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (!rootRef.current?.isConnected) return;
      if (ev.key === 'Escape') { ev.preventDefault(); if (toc) setToc(false); else p.onClose(); return; }
      if (mode !== 'flip') return;
      if (ev.key === 'ArrowRight' || ev.key === 'PageDown') { ev.preventDefault(); go(at + 1); }
      else if (ev.key === 'ArrowLeft' || ev.key === 'PageUp') { ev.preventDefault(); go(at - 1); }
      else if (ev.key === 'Home') { ev.preventDefault(); go(0); }
      else if (ev.key === 'End') { ev.preventDefault(); go(pages.length - 1); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  // In scroll mode, the page in view becomes the current page (for the counter and the contents list).
  useEffect(() => {
    if (mode !== 'scroll') return;
    const box = sheetRef.current;
    if (!box) return;
    document.getElementById(`nbr-${at}`)?.scrollIntoView({ block: 'start' });
    const io = new IntersectionObserver((list) => {
      const top = list.filter((x) => x.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (top) setAt(Number((top.target as HTMLElement).dataset.i));
    }, { root: box, rootMargin: '0px 0px -70% 0px' });
    box.querySelectorAll('[data-i]').forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, [mode, Object.keys(cache).length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Embeds: filled in after a page shows (each article knows its page, so an embed of itself shows a link).
  useEffect(() => {
    const links = p.links;
    const box = sheetRef.current;
    if (!links || !box) return;
    box.querySelectorAll<HTMLElement>('article[data-path]').forEach((art) => {
      if (art.querySelector('span.pgembed')) void import('../lib/deepLinks').then((d) => d.fillEmbeds(art, d.makeHost(art.dataset.path!, links.api)));
    });
  }, [cache, at, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  /** A heading link: a page in this notebook flips there and scrolls to the heading; anything else opens in a tab. */
  const followTarget = (target: string, fromIndex: number) => {
    for (const t of targetTries(target)) {
      const i = t.page ? pages.findIndex((x) => label(x.entry.name).toLowerCase() === t.page.toLowerCase()) : fromIndex;
      if (i < 0) continue;
      if (i !== at) go(i);
      if (t.heading) {
        const until = Date.now() + 2000;
        const look = () => {
          const art = document.getElementById(`nbr-${i}`);
          const body = art?.querySelector<HTMLElement>('.nbread-body');
          if (body) void import('../lib/deepLinks').then((d) => { if (!d.scrollToHeading(body, t.heading, true) && Date.now() < until) window.setTimeout(look, 80); });
          else if (Date.now() < until) window.setTimeout(look, 80);
        };
        window.setTimeout(look, 30);
      }
      return;
    }
    p.links?.open(target, pages[fromIndex]?.entry.path ?? '');
  };

  const clickLink = (ev: React.MouseEvent) => {
    const a = (ev.target as HTMLElement).closest('a');
    if (!a) return;
    if (p.links && a.classList.contains('wikilink') && a.dataset.target != null) {
      ev.preventDefault();
      const i = Number((a.closest('article[data-i]') as HTMLElement | null)?.dataset.i ?? at);
      return followTarget(a.dataset.target, i);
    }
    const wiki = a.getAttribute('data-wiki');
    if (wiki != null) {
      ev.preventDefault();
      const i = pages.findIndex((x) => label(x.entry.name).toLowerCase() === wiki.toLowerCase());
      if (i >= 0) go(i); else p.onOpenLink(wiki);
    } else if (a.getAttribute('href') === '#') ev.preventDefault();
  };

  const sheet = (pg: ReadPage, i: number) => {
    const got = cache[pg.entry.path];
    const k = ext(pg.entry.name);
    const readable = k === 'md' || k === 'txt' || k === 'ddoc';
    return (
      <article key={pg.entry.path} id={`nbr-${i}`} data-i={i} data-path={pg.entry.path} className="nbread-page">
        <div className="nbread-where"><span className="secnum">{pg.num || '•'}</span>{pg.section}</div>
        <h1 className="nbread-title">{label(pg.entry.name)}</h1>
        {got && got.props.length > 0 && (
          <div className="nbread-props">{got.props.map(([k2, v]) => <span key={k2} className="pill"><b>{k2}</b> {v}</span>)}</div>
        )}
        {!readable ? (
          <div className="notice">This is a {k === 'dbase' ? 'database' : k === 'dform' ? 'form' : 'canvas'}. <button className="btn small" onClick={() => p.onEdit(pg.entry.path)}>Open it</button></div>
        ) : got ? (
          <div className="preview nbread-body" onClick={clickLink} dangerouslySetInnerHTML={{ __html: got.html.replace(/^\s*<h1[^>]*>[\s\S]*?<\/h1>/, '') }} />
        ) : <div className="nbread-loading"><span className="spinner" /></div>}
        <div className="nbread-foot">{i + 1}</div>
      </article>
    );
  };

  if (!pages.length) return (
    <div className="nbread" ref={rootRef} tabIndex={-1}>
      <div className="nbread-bar"><button className="iconbtn" title="Close (Esc)" onClick={p.onClose}><X className="icon" /></button><span className="nbread-book">{p.bookName}</span></div>
      <p className="muted" style={{ textAlign: 'center', marginTop: 80 }}>This notebook has no pages yet.</p>
    </div>
  );

  let lastSec = '';
  return (
    <div className="nbread" ref={rootRef} tabIndex={-1}>
      <div className="nbread-bar">
        <button className="iconbtn" title="Close (Esc)" onClick={p.onClose}><X className="icon" /></button>
        <button className={`iconbtn${toc ? ' on' : ''}`} title="Contents" onClick={() => setToc((v) => !v)}><List className="icon" /></button>
        <BookOpen className="icon nbread-bookicon" />
        <span className="nbread-book">{p.bookName}</span>
        <span className="grow" />
        <span className="nbread-count">Page {at + 1} of {pages.length}</span>
        <div className="segmented">
          <button className={mode === 'flip' ? 'on' : ''} title="One page at a time" onClick={() => { setMode('flip'); localStorage.setItem('drift-read-mode', 'flip'); }}><BookOpen className="icon" />Flip</button>
          <button className={mode === 'scroll' ? 'on' : ''} title="All pages in one scroll" onClick={() => { setMode('scroll'); localStorage.setItem('drift-read-mode', 'scroll'); }}><Rows3 className="icon" />Scroll</button>
        </div>
        <button className="btn small" title="Edit this page" onClick={() => p.onEdit(cur.entry.path)}><Pencil className="icon" />Edit</button>
      </div>

      <div className="nbread-main">
        {toc && (
          <nav className="nbread-toc">
            {pages.map((pg, i) => {
              const head = pg.section !== lastSec ? (lastSec = pg.section, <div key={`h-${i}`} className="nbread-tochead"><span className="secnum">{pg.num.split('.').slice(0, -1).join('.') || '•'}</span>{pg.section}</div>) : null;
              return [head, <button key={pg.entry.path} className={`nbread-tocrow${i === at ? ' on' : ''}`} onClick={() => go(i)}>{label(pg.entry.name)}</button>];
            })}
          </nav>
        )}
        <div className={`nbread-scroll ${mode}`} ref={sheetRef}>
          {mode === 'flip'
            ? <div key={at} className={`nbread-flip ${dir > 0 ? 'fwd' : 'back'}`}>{sheet(cur, at)}</div>
            : pages.map(sheet)}
        </div>
      </div>

      {mode === 'flip' && (
        <div className="nbread-nav">
          <button className="btn" disabled={at === 0} onClick={() => go(at - 1)} title="Previous page (←)">
            <ChevronLeft className="icon" /><span className="nbread-navt">{at > 0 ? label(pages[at - 1].entry.name) : 'Previous'}</span>
          </button>
          <div className="nbread-dots" aria-hidden>
            {pages.length <= 40 && pages.map((_, i) => <span key={i} className={i === at ? 'on' : ''} onClick={() => go(i)} />)}
          </div>
          <button className="btn" disabled={at === pages.length - 1} onClick={() => go(at + 1)} title="Next page (→)">
            <span className="nbread-navt">{at < pages.length - 1 ? label(pages[at + 1].entry.name) : 'Next'}</span><ChevronRight className="icon" />
          </button>
        </div>
      )}
    </div>
  );
}
