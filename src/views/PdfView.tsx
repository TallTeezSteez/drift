// PDF viewer (Settings > Editor > "Open PDFs in Drift", `pdfView`, on unless switched off). Read-only: pages to scroll, zoom
// (fit width, fit page, − / +, Ctrl+wheel), page box, find (Ctrl+F), select and copy text, a side list (page pictures, and the
// PDF's bookmarks when it has them), Print and Open in the default app. Tab `::lib:pdf:<path>`; loaded only when a PDF opens.
//
// Big files: only the pages near the screen are drawn (an IntersectionObserver picks them, one page drawn at a time, nearest
// first); pages that scroll far away give their pictures back. Page sizes are read once, so the scroll bar is right at once.
// Safety: see pdfjs.ts. Links inside a PDF open web / mail addresses in the browser through Drift's opener, or jump inside
// the PDF; nothing else. Nothing is ever written to the PDF. Place and zoom per PDF: localStorage `drift-pdf-place`.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, ChevronDown, ChevronUp, ExternalLink, Minus, PanelLeft, Plus, Printer, Search } from 'lucide-react';
import type { PDFDocumentProxy, RenderTask } from './pdfjs';
import { clearPrint, printPdf } from './pdfPrint';
import { fs, isTauri } from '../lib/fs';
import './pdfview.css';

type Zoom = 'width' | 'page' | number;
/** A page's size in PDF points at 100% (rotation included). */
interface Size { w: number; h: number }
interface Drawn { scale: number; canvas: HTMLCanvasElement; task?: RenderTask; layer?: HTMLDivElement; divs?: HTMLElement[]; strs?: string[]; tl?: { cancel(): void }; painted: Set<number> }
interface Hit { p: number; s: number; e: number }
interface Mark { title: string; dest: unknown; url: string | null; items: Mark[] }
type TextItems = { items: { str?: string; hasEOL?: boolean }[] };

/** CSS pixels per PDF point (96 / 72): 100% zoom = the paper's real size. */
const CSS_UNITS = 96 / 72;
/** pdf.js itself is loaded once a PDF opens (its own chunk), so the tab's first paint doesn't wait for it. */
type Lib = typeof import('./pdfjs');
const PAD = 16;
const GAP = 14;
const MIN = 0.25;
const MAX = 5;
/** Biggest canvas drawn for one page (pixels); sharper than this costs memory for nothing. */
const MAX_AREA = 16_000_000;
const MAX_SIDE = 16_384;
const THUMB_AREA = 2_000_000;
declare global { interface Window { driftPdfFind?: { path: string; q: string } } }
const PLACE = 'drift-pdf-place';
const WEB = /^(https?:|mailto:)/i;

type Place = { page: number; frac: number; zoom: Zoom; at: number };
function readPlace(key: string): Place | null {
  try { return (JSON.parse(localStorage.getItem(PLACE) ?? '{}') as Record<string, Place>)[key] ?? null; } catch { return null; }
}
function savePlace(key: string, p: Omit<Place, 'at'>) {
  try {
    const all = JSON.parse(localStorage.getItem(PLACE) ?? '{}') as Record<string, Place>;
    all[key] = { ...p, at: Date.now() };
    // The 200 PDFs read last are remembered.
    const keep = Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, 200);
    localStorage.setItem(PLACE, JSON.stringify(Object.fromEntries(keep)));
  } catch { /* storage full: not worth a message */ }
}
const clamp = (n: number) => Math.min(MAX, Math.max(MIN, n));

/** The tab: `tab` = the notes path, or `outside/<n>/<name>` for a file opened from outside (bytes kept in `outside`). */
export default function PdfTab({ tab, outside, onOpenLink, toast }: {
  tab: string;
  outside: Map<string, { data: Uint8Array; path: string | null }>;
  onOpenLink(url: string): void;
  toast(text: string): void;
}) {
  const isOut = tab.startsWith('outside/');
  const out = isOut ? outside.get(tab.slice(8)) : undefined;
  const where = isOut ? out?.path ?? null : tab;
  const openDefault = () => void import('@tauri-apps/api/core')
    .then(({ invoke }) => invoke('open_pdf_default', { path: where, outside: isOut }))
    .catch((e) => toast(`Couldn't open it: ${String(e)}`));
  return (
    <PdfView tab={tab} name={tab.split('/').pop() ?? tab} storeKey={isOut ? `outside:${where ?? tab}` : tab}
      load={async () => (isOut ? out?.data ?? null : fs.readBytes(tab))}
      onOpenLink={onOpenLink} onOpenDefault={isTauri && where ? openDefault : undefined} />
  );
}

export function PdfView({ tab, name, storeKey, load, onOpenLink, onOpenDefault }: {
  /** The tab's key (notes path or `outside/<n>/<name>`): App.tsx's zoom keys and Print name the tab they mean. */
  tab: string;
  name: string;
  /** Where the place and zoom are remembered (the notes path, or the outside file's path). */
  storeKey: string;
  /** The PDF's bytes; null = no longer available (a file opened from outside, after Drift restarted). */
  load(): Promise<Uint8Array | null>;
  onOpenLink(url: string): void;
  /** Open the file in the PC's own PDF app; left out where that can't be done (browser preview). */
  onOpenDefault?: () => void;
}) {
  const [state, setState] = useState<'loading' | 'ready' | 'gone' | 'error'>('loading');
  const [error, setError] = useState('');
  const [sizes, setSizes] = useState<Size[]>([]);
  const [zoom, setZoomRaw] = useState<Zoom>(() => readPlace(storeKey)?.zoom ?? 'width');
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [cur, setCur] = useState(0);
  const [pageText, setPageText] = useState<string | null>(null);
  const [side, setSide] = useState<false | 'pages' | 'marks'>(false);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[] | null>(null);
  // Opened from Find anything by words inside it: look for them right away.
  useEffect(() => {
    const f = () => { const w = window.driftPdfFind; if (w?.path === tab) { window.driftPdfFind = undefined; setQ(w.q); } };
    f(); window.addEventListener('drift-pdf-find', f); return () => window.removeEventListener('drift-pdf-find', f);
  }, [tab]);
  const [hitAt, setHitAt] = useState(0);
  const [finding, setFinding] = useState<string | null>(null);
  const [printing, setPrinting] = useState<string | null>(null);

  const doc = useRef<PDFDocumentProxy | null>(null);
  const lib = useRef<Lib | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const findBox = useRef<HTMLInputElement>(null);
  const shells = useRef<(HTMLDivElement | null)[]>([]);
  const drawn = useRef(new Map<number, Drawn>());
  const near = useRef(new Set<number>());
  const texts = useRef(new Map<number, Promise<TextItems>>());
  const index = useRef<{ text: string; starts: number[] }[]>([]);
  const busy = useRef(false);
  const lastTop = useRef(0);
  const pendingHit = useRef<Hit | null>(null);
  const stopPrint = useRef(false);

  // ---- Open the file ------------------------------------------------------------------------------------------------
  useEffect(() => {
    let live = true;
    let task: ReturnType<Lib['openPdf']> | null = null;
    void (async () => {
      try {
        const data = await load();
        if (!live) return;
        if (!data) return setState('gone');
        const m = await import('./pdfjs');
        if (!live) return;
        lib.current = m;
        task = m.openPdf(data);
        const d = await task.promise;
        if (!live) return;
        // Every page's size, so the whole scroll length is known before anything is drawn.
        const list: Size[] = [];
        for (let i = 1; i <= d.numPages; i++) {
          const vp = (await d.getPage(i)).getViewport({ scale: 1 });
          list.push({ w: vp.width, h: vp.height });
          if (!live) return;
        }
        doc.current = d;
        setSizes(list);
        setState('ready');
        void d.getOutline().then((o) => { if (live && o?.length) setMarks(o as unknown as Mark[]); }).catch(() => {});
      } catch (e) {
        if (!live) return;
        const n = (e as { name?: string })?.name;
        setError(n === 'PasswordException' ? 'This PDF is locked with a password, which Drift can\'t open yet.'
          : n === 'InvalidPDFException' ? 'This file isn\'t a PDF Drift can read. It may be damaged or not really a PDF.'
            : `Couldn't open this PDF (${String((e as Error)?.message ?? e)}).`);
        setState('error');
      }
    })();
    return () => {
      live = false;
      stopPrint.current = true;
      clearPrint();
      for (const d of drawn.current.values()) { d.task?.cancel(); d.tl?.cancel(); d.canvas.width = d.canvas.height = 0; }
      drawn.current.clear();
      texts.current.clear();
      doc.current = null;
      void task?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeKey]);

  // ---- Zoom and layout ----------------------------------------------------------------------------------------------
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [state]);
  const widest = useMemo(() => sizes.reduce((m, s) => Math.max(m, s.w), 0) || 612, [sizes]);
  const tallest = useMemo(() => sizes.reduce((m, s) => Math.max(m, s.h), 0) || 792, [sizes]);
  const fitW = clamp((box.w - PAD * 2) / (widest * CSS_UNITS));
  const fitP = clamp(Math.min(fitW, (box.h - PAD * 2) / (tallest * CSS_UNITS)));
  const zoomNow = zoom === 'width' ? fitW : zoom === 'page' ? fitP : clamp(zoom);
  /** CSS pixels per PDF point right now. */
  const eff = zoomNow * CSS_UNITS;
  const tops = useMemo(() => {
    const t: number[] = [];
    let y = PAD;
    for (const s of sizes) { t.push(y); y += Math.round(s.h * eff) + GAP; }
    t.push(y - GAP + PAD);
    return t;
  }, [sizes, eff]);

  const pageAt = useCallback((y: number) => {
    let lo = 0, hi = sizes.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (tops[mid] <= y) lo = mid; else hi = mid - 1; }
    return Math.max(0, lo);
  }, [sizes, tops]);
  // The drawing loop runs across renders, so it reads the newest scale and layout from here.
  const now = useRef({ eff, pageAt });
  now.current = { eff, pageAt };
  const hitsNow = useRef({ hits, hitAt });
  hitsNow.current = { hits, hitAt };

  const setZoom = (z: Zoom) => {
    setZoomRaw(z);
    savePlace(storeKey, { page: cur, frac: 0, ...(readPlace(storeKey) ?? {}), zoom: z });
  };
  const step = (dir: 1 | -1) => setZoom(clamp(Math.round((zoomNow * (dir > 0 ? 1.1 : 1 / 1.1)) * 100) / 100));

  // Keep the same spot on screen when the scale changes (zoom, or the pane got wider in "fit" modes), and come back to the
  // remembered place the first time.
  const prev = useRef<{ tops: number[]; eff: number } | null>(null);
  const restored = useRef(false);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || !sizes.length || !box.w) return;
    for (let i = 0; i < sizes.length; i++) {
      const sh = shells.current[i];
      if (sh) { sh.style.setProperty('--scale-factor', String(eff)); }
    }
    if (!restored.current) {
      restored.current = true;
      const p = readPlace(storeKey);
      if (p && p.page < sizes.length) el.scrollTop = tops[p.page] + p.frac * sizes[p.page].h * eff;
    } else if (prev.current && prev.current.eff !== eff) {
      const old = prev.current;
      let i = 0;
      while (i + 1 < sizes.length && old.tops[i + 1] <= lastTop.current) i++;
      const frac = (lastTop.current - old.tops[i]) / (sizes[i].h * old.eff);
      el.scrollTop = tops[i] + Math.max(0, frac) * sizes[i].h * eff;
    }
    lastTop.current = el.scrollTop;
    prev.current = { tops, eff };
    setCur(pageAt(el.scrollTop + el.clientHeight * 0.3));
    schedule();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tops, eff, box.w]);

  // ---- Drawing the pages near the screen ------------------------------------------------------------------------------
  const getText = (i: number): Promise<TextItems> => {
    let t = texts.current.get(i);
    if (!t) {
      t = doc.current!.getPage(i + 1).then((p) => p.getTextContent() as Promise<unknown> as Promise<TextItems>);
      texts.current.set(i, t);
    }
    return t;
  };

  function free(i: number) {
    const d = drawn.current.get(i);
    if (!d) return;
    d.task?.cancel();
    d.tl?.cancel();
    d.canvas.width = d.canvas.height = 0;
    shells.current[i]?.replaceChildren();
    drawn.current.delete(i);
    void doc.current?.getPage(i + 1).then((p) => p.cleanup()).catch(() => {});
  }

  async function draw(i: number, scale: number) {
    const d0 = doc.current;
    const shell = shells.current[i];
    if (!d0 || !shell) return;
    const page = await d0.getPage(i + 1);
    const vp = page.getViewport({ scale });
    let out = window.devicePixelRatio || 1;
    if (vp.width * vp.height * out * out > MAX_AREA) out = Math.sqrt(MAX_AREA / (vp.width * vp.height));
    out = Math.min(out, MAX_SIDE / vp.width, MAX_SIDE / vp.height); // browsers refuse a canvas side much past 32k
    const canvas = document.createElement('canvas');
    canvas.className = 'pdf-canvas';
    canvas.width = Math.max(1, Math.floor(vp.width * out));
    canvas.height = Math.max(1, Math.floor(vp.height * out));
    let d = drawn.current.get(i);
    const task = page.render({ canvas, viewport: vp, transform: out !== 1 ? [out, 0, 0, out, 0, 0] : undefined });
    if (d) { d.task?.cancel(); d.task = task; } else { d = { scale, canvas, task, painted: new Set() }; drawn.current.set(i, d); }
    try { await task.promise; } catch {
      canvas.width = canvas.height = 0;
      // A page that can't be drawn counts as done at this size, so the loop moves on.
      if (drawn.current.get(i) === d && d.task === task) { d.task = undefined; d.scale = scale; }
      return;
    }
    if (drawn.current.get(i) !== d || d.task !== task) { canvas.width = canvas.height = 0; return; }
    // Swap the new picture in (the old one stayed, stretched, while this one was drawn).
    const old = d.canvas;
    if (old !== canvas) { old.replaceWith(canvas); old.width = old.height = 0; }
    if (!canvas.isConnected) shell.prepend(canvas);
    d.canvas = canvas;
    d.scale = scale;
    d.task = undefined;
    if (!d.layer) await addLayers(i, page, d);
  }

  /** The selectable text over the picture, and the PDF's links (both sized in % / CSS variables, so a zoom needs no redo). */
  async function addLayers(i: number, page: Awaited<ReturnType<PDFDocumentProxy['getPage']>>, d: Drawn) {
    const shell = shells.current[i];
    if (!shell) return;
    const layer = document.createElement('div');
    layer.className = 'textLayer';
    d.layer = layer;
    shell.style.setProperty('--user-unit', String(page.userUnit || 1));
    const vp = page.getViewport({ scale: now.current.eff });
    try {
      const text = await getText(i);
      if (drawn.current.get(i) !== d) return;
      const tl = new lib.current!.pdfjs.TextLayer({ textContentSource: text as never, container: layer, viewport: vp });
      d.tl = tl;
      shell.append(layer);
      await tl.render();
      const end = document.createElement('div');
      end.className = 'endOfContent';
      layer.append(end);
      d.divs = tl.textDivs;
      d.strs = text.items.filter((it) => it.str !== undefined).map((it) => it.str!);
      paint(i);
    } catch { /* a page whose text can't be read still shows its picture */ }
    try {
      const notes = await page.getAnnotations({ intent: 'display' });
      if (drawn.current.get(i) !== d) return;
      const base = page.getViewport({ scale: 1 });
      const box = document.createElement('div');
      box.className = 'pdf-links';
      for (const a of notes as { subtype?: string; rect?: number[]; url?: string; dest?: unknown }[]) {
        if (a.subtype !== 'Link' || !a.rect) continue;
        const url = a.url && WEB.test(a.url) ? a.url : null;
        if (!url && a.dest == null) continue;
        const [x1, y1] = base.convertToViewportPoint(a.rect[0], a.rect[1]) as number[];
        const [x2, y2] = base.convertToViewportPoint(a.rect[2], a.rect[3]) as number[];
        const el = document.createElement('a');
        el.href = '#';
        el.className = 'pdf-link';
        el.title = url ?? 'Go to that page';
        Object.assign(el.style, {
          left: `${(Math.min(x1, x2) / base.width) * 100}%`, top: `${(Math.min(y1, y2) / base.height) * 100}%`,
          width: `${(Math.abs(x2 - x1) / base.width) * 100}%`, height: `${(Math.abs(y2 - y1) / base.height) * 100}%`,
        });
        el.addEventListener('click', (e) => { e.preventDefault(); if (url) onOpenLink(url); else void goDest(a.dest); });
        box.append(el);
      }
      if (box.childElementCount) shell.append(box);
    } catch { /* no links then */ }
  }

  /** Draws what should be drawn, nearest the page in view first, one page at a time. */
  function schedule() {
    if (busy.current) return;
    busy.current = true;
    void (async () => {
      try {
        for (;;) {
          const el = scroller.current;
          if (!el || !doc.current) break;
          const scale = now.current.eff;
          for (const i of [...drawn.current.keys()]) if (!near.current.has(i)) free(i);
          const mid = now.current.pageAt(el.scrollTop + el.clientHeight / 2);
          const todo = [...near.current].filter((i) => drawn.current.get(i)?.scale !== scale).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
          if (!todo.length) break;
          await draw(todo[0], scale);
        }
      } finally { busy.current = false; }
    })();
  }
  // schedule() reads the newest eff / tops through this ref when called from the observer.
  const scheduleRef = useRef(schedule);
  scheduleRef.current = schedule;

  useEffect(() => {
    const el = scroller.current;
    if (!el || state !== 'ready') return;
    const io = new IntersectionObserver((list) => {
      for (const en of list) {
        const i = Number((en.target as HTMLElement).dataset.i);
        if (en.isIntersecting) near.current.add(i); else near.current.delete(i);
      }
      scheduleRef.current();
    }, { root: el, rootMargin: '120% 0px' });
    for (const sh of shells.current) if (sh) io.observe(sh);
    return () => io.disconnect();
  }, [state, sizes]);

  // ---- Scrolling, the page box, the remembered place ------------------------------------------------------------------
  const saveTimer = useRef(0);
  function onScroll() {
    const el = scroller.current;
    if (!el) return;
    lastTop.current = el.scrollTop;
    const i = pageAt(el.scrollTop + el.clientHeight * 0.3);
    setCur(i);
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      const t = pageAt(el.scrollTop + 1);
      savePlace(storeKey, { page: t, frac: Math.max(0, (el.scrollTop - tops[t]) / (sizes[t].h * eff)), zoom });
    }, 400);
  }
  function goTo(i: number, yPt?: number) {
    const el = scroller.current;
    if (!el || !sizes.length) return;
    const n = Math.max(0, Math.min(sizes.length - 1, i));
    el.scrollTop = tops[n] + (yPt ? yPt * eff : 0) - (yPt ? 8 : PAD / 2);
  }
  const goNow = useRef(goTo); goNow.current = goTo; // a find that started before the window was measured still jumps to the right spot
  async function goDest(dest: unknown) {
    const d = doc.current;
    if (!d) return;
    try {
      let x = dest;
      if (typeof x === 'string') x = await d.getDestination(x);
      if (!Array.isArray(x)) return;
      const ref = x[0];
      const i = ref && typeof ref === 'object' ? await d.getPageIndex(ref) : Number.isInteger(ref) ? (ref as number) : -1;
      if (i < 0) return;
      const kind = (x[1] as { name?: string } | undefined)?.name;
      const top = kind === 'XYZ' ? x[3] : kind === 'FitH' || kind === 'FitBH' ? x[2] : null;
      if (typeof top === 'number') {
        const vp = (await d.getPage(i + 1)).getViewport({ scale: 1 });
        return goTo(i, Math.max(0, vp.convertToViewportPoint(0, top)[1]));
      }
      goTo(i);
    } catch { /* a broken bookmark just does nothing */ }
  }

  // ---- Find ---------------------------------------------------------------------------------------------------------
  const findRun = useRef(0);
  async function find(text: string) {
    const run = ++findRun.current;
    const want = text.toLowerCase();
    if (!want.trim() || !doc.current) { setHits(null); setFinding(null); return; }
    const out: Hit[] = [];
    for (let i = 0; i < sizes.length; i++) {
      if (!index.current[i]) {
        if (i % 10 === 0) setFinding(`Looking… page ${i + 1} of ${sizes.length}`);
        const t = await getText(i).catch(() => ({ items: [] }) as TextItems);
        const starts: number[] = [];
        let s = '';
        for (const it of t.items) {
          if (it.str === undefined) continue;
          starts.push(s.length);
          s += it.str + (it.hasEOL ? ' ' : '');
        }
        index.current[i] = { text: s.toLowerCase(), starts };
      }
      if (run !== findRun.current) return;
      const pg = index.current[i].text;
      for (let at = pg.indexOf(want); at >= 0 && out.length < 5000; at = pg.indexOf(want, at + want.length)) out.push({ p: i, s: at, e: at + want.length });
    }
    if (run !== findRun.current) return;
    setFinding(null);
    setHits(out);
    const first = out.findIndex((h) => h.p >= cur);
    showHit(out, first < 0 ? 0 : first);
  }
  function showHit(list: Hit[], n: number) {
    if (!list.length) return;
    const k = (n + list.length) % list.length;
    setHitAt(k);
    const h = list[k];
    pendingHit.current = h;
    if (!drawn.current.get(h.p)?.divs) goNow.current(h.p);
  }
  const findTimer = useRef(0);
  useEffect(() => {
    window.clearTimeout(findTimer.current);
    if (state !== 'ready') return;
    findTimer.current = window.setTimeout(() => void find(q), 350);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, state]);

  /** Marks the found words on one drawn page (the text layer's own spans, split around each find). */
  function paint(i: number) {
    const d = drawn.current.get(i);
    if (!d?.divs || !d.strs) return;
    const ix = index.current[i];
    const { hits, hitAt } = hitsNow.current;
    const mine = (hits ?? []).map((h, k) => ({ ...h, k })).filter((h) => h.p === i);
    const want = new Set<number>();
    const parts = new Map<number, { a: number; b: number; on: boolean }[]>();
    if (ix) for (const h of mine) {
      for (let j = 0; j < d.strs.length; j++) {
        const a = ix.starts[j], b = a + d.strs[j].length;
        if (b <= h.s || a >= h.e) continue;
        want.add(j);
        const list = parts.get(j) ?? [];
        list.push({ a: Math.max(0, h.s - a), b: Math.min(d.strs[j].length, h.e - a), on: h.k === hitAt });
        parts.set(j, list);
      }
    }
    for (const j of d.painted) if (!want.has(j)) d.divs[j].textContent = d.strs[j];
    for (const [j, list] of parts) {
      const str = d.strs[j];
      const div = d.divs[j];
      div.replaceChildren();
      let at = 0;
      for (const r of list.sort((x, y) => x.a - y.a)) {
        if (r.a > at) div.append(str.slice(at, r.a));
        const m = document.createElement('span');
        m.className = r.on ? 'pdf-hit on' : 'pdf-hit';
        m.textContent = str.slice(Math.max(at, r.a), r.b);
        div.append(m);
        at = Math.max(at, r.b);
      }
      if (at < str.length) div.append(str.slice(at));
    }
    d.painted = want;
    const h = pendingHit.current;
    if (h && h.p === i) {
      const on = shells.current[i]?.querySelector<HTMLElement>('.pdf-hit.on');
      const el = scroller.current;
      if (on && el) {
        // A quarter down the screen: the page box (read 30% down) then shows the found word's page.
        pendingHit.current = null;
        const r = on.getBoundingClientRect(), box = el.getBoundingClientRect();
        el.scrollTop += r.top - box.top - el.clientHeight * 0.25;
        if (r.left < box.left || r.right > box.right) el.scrollLeft += r.left - box.left - el.clientWidth / 3;
      }
    }
  }
  useEffect(() => { for (const i of drawn.current.keys()) paint(i); }); // after every render: cheap, only drawn pages

  // ---- Keys and the mouse wheel -------------------------------------------------------------------------------------
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      e.stopPropagation(); // not the app's note zoom
      step(e.deltaY < 0 ? 1 : -1);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  });
  function onKey(e: React.KeyboardEvent) {
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (mod && !e.altKey && k === 'f') { stop(); findBox.current?.focus(); findBox.current?.select(); return; }
    if (mod && (k === '=' || k === '+')) { stop(); step(1); return; }
    if (mod && k === '-') { stop(); step(-1); return; }
    if (mod && k === '0') { stop(); setZoom('width'); return; }
    if (e.key === 'F3' && hits?.length) { stop(); showHit(hits, hitAt + (e.shiftKey ? -1 : 1)); }
  }

  // Zoom keys (Ctrl+= / Ctrl+− / Ctrl+0) and Print (Ctrl+P, the tab's right-click menu) come from App.tsx for the open PDF tab.
  const fromApp = useRef<(act: number | 'print') => void>(() => {});
  fromApp.current = (act) => { if (act === 'print') void print(); else if (act === 0) setZoom('width'); else step(act > 0 ? 1 : -1); };
  useEffect(() => {
    const on = (e: Event) => { const [path, act] = (e as CustomEvent).detail as [string, number | 'print']; if (path === `::lib:pdf:${tab}`) fromApp.current(act); };
    window.addEventListener('drift-pdf', on);
    return () => window.removeEventListener('drift-pdf', on);
  }, [tab]);

  async function print() {
    const d = doc.current;
    if (!d || printing) return;
    stopPrint.current = false;
    try {
      await printPdf(d, (done, total) => setPrinting(`Getting pages ready ${done} of ${total}…`), () => stopPrint.current);
    } finally { setPrinting(null); }
  }

  const count = sizes.length;
  return (
    <div className="pdfview" onKeyDown={onKey}>
      <div className="pv-bar">
        <button className={`iconbtn small${side ? ' on' : ''}`} title="Page pictures and bookmarks" disabled={state !== 'ready'}
          onClick={() => setSide(side ? false : marks.length ? 'marks' : 'pages')}><PanelLeft className="icon" /></button>
        <span className="pv-name" title={name}>{name}</span>
        <span className="muted pv-ro">PDF · read-only</span>
        {state === 'ready' && <>
          <span className="pv-pagebox">
            <input aria-label="Page number" value={pageText ?? String(cur + 1)} inputMode="numeric"
              onFocus={(e) => { setPageText(String(cur + 1)); e.currentTarget.select(); }}
              onChange={(e) => setPageText(e.target.value.replace(/\D/g, ''))}
              onBlur={() => setPageText(null)}
              onKeyDown={(e) => { if (e.key === 'Enter') { goTo(Number(pageText || cur + 1) - 1); e.currentTarget.blur(); } if (e.key === 'Escape') e.currentTarget.blur(); }} />
            <span className="muted">of {count}</span>
          </span>
          <span className="grow" />
          <span className="pv-find">
            <Search className="icon" />
            <input ref={findBox} placeholder="Find in this PDF" value={q} onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && hits?.length) { e.preventDefault(); showHit(hits, hitAt + (e.shiftKey ? -1 : 1)); }
                if (e.key === 'Escape' && q) { e.stopPropagation(); setQ(''); scroller.current?.focus(); }
              }} />
            <span className="muted pv-count">{finding ?? (hits ? (hits.length ? `${hitAt + 1} of ${hits.length}${hits.length >= 5000 ? '+' : ''}` : 'Not found') : '')}</span>
            <button className="iconbtn small" title="Previous (Shift+Enter)" disabled={!hits?.length} onClick={() => hits && showHit(hits, hitAt - 1)}><ChevronUp className="icon" /></button>
            <button className="iconbtn small" title="Next (Enter)" disabled={!hits?.length} onClick={() => hits && showHit(hits, hitAt + 1)}><ChevronDown className="icon" /></button>
          </span>
          <button className="iconbtn small" title="Smaller (Ctrl+−)" onClick={() => step(-1)}><Minus className="icon" /></button>
          <span className="pv-zoom muted">{Math.round(zoomNow * 100)}%</span>
          <button className="iconbtn small" title="Bigger (Ctrl+=)" onClick={() => step(1)}><Plus className="icon" /></button>
          <button className={`btn small${zoom === 'width' ? ' on' : ''}`} title="Fit the page width (Ctrl+0)" onClick={() => setZoom('width')}>Width</button>
          <button className={`btn small${zoom === 'page' ? ' on' : ''}`} title="Show a whole page" onClick={() => setZoom('page')}>Page</button>
          <button className="iconbtn small" title="Print" disabled={!!printing} onClick={() => void print()}><Printer className="icon" /></button>
        </>}
        {state !== 'ready' && <span className="grow" />}
        {onOpenDefault && <button className="iconbtn small" title="Open in the default app" onClick={onOpenDefault}><ExternalLink className="icon" /></button>}
      </div>
      {printing && <div className="pv-note pv-printing"><span>{printing}</span><button className="btn small" onClick={() => { stopPrint.current = true; }}>Stop</button></div>}
      {state === 'loading' && <p className="pv-note muted">Opening…</p>}
      {state === 'gone' && <p className="pv-note muted">This PDF was opened from outside Drift. Open it again with File › Open.</p>}
      {state === 'error' && <p className="pv-note">{error}{onOpenDefault ? ' Try Open in the default app (the button at the top right).' : ''}</p>}
      <div className="pv-main">
        {side && state === 'ready' && doc.current && (
          <aside className="pv-side">
            <div className="pv-sidetabs">
              <button className={side === 'pages' ? 'on' : ''} onClick={() => setSide('pages')}>Pages</button>
              {marks.length > 0 && <button className={side === 'marks' ? 'on' : ''} onClick={() => setSide('marks')}><Bookmark className="icon" />Bookmarks</button>}
            </div>
            {side === 'pages' ? <Thumbs doc={doc.current} sizes={sizes} cur={cur} onGo={(i) => goTo(i)} />
              : <ul className="pv-marks">{marks.map((m, k) => <MarkRow key={k} m={m} onGo={(d) => void goDest(d)} onUrl={onOpenLink} />)}</ul>}
          </aside>
        )}
        <div ref={scroller} className="pv-pages" tabIndex={0} onScroll={onScroll} style={{ display: state === 'ready' ? undefined : 'none' }}>
          <div className="pv-track" style={{ height: tops[count] ?? 0, width: Math.round(widest * eff) + PAD * 2 }}>
            {sizes.map((s, i) => (
              <div key={i} ref={(el) => { shells.current[i] = el; }} data-i={i} className="pv-page"
                style={{ top: tops[i], width: Math.round(s.w * eff), height: Math.round(s.h * eff) }} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function MarkRow({ m, onGo, onUrl }: { m: Mark; onGo(dest: unknown): void; onUrl(url: string): void }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <div className="pv-mark">
        {m.items?.length ? <button className="pv-fold" onClick={() => setOpen(!open)} aria-label={open ? 'Fold' : 'Unfold'}>{open ? '▾' : '▸'}</button> : <span className="pv-fold" />}
        <button className="pv-marktitle" title={m.title} onClick={() => (m.url && WEB.test(m.url) ? onUrl(m.url) : onGo(m.dest))}>{m.title || 'Untitled'}</button>
      </div>
      {open && m.items?.length > 0 && <ul>{m.items.map((c, k) => <MarkRow key={k} m={c} onGo={onGo} onUrl={onUrl} />)}</ul>}
    </li>
  );
}

/** The side list's page pictures: drawn small, only while they are in view. */
function Thumbs({ doc, sizes, cur, onGo }: { doc: PDFDocumentProxy; sizes: Size[]; cur: number; onGo(i: number): void }) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = list.current;
    if (!root) return;
    const tasks = new Map<number, RenderTask>();
    const io = new IntersectionObserver((ens) => {
      for (const en of ens) {
        const holder = en.target as HTMLElement;
        const i = Number(holder.dataset.i);
        if (en.isIntersecting && !holder.firstChild) {
          const canvas = document.createElement('canvas');
          holder.append(canvas);
          void doc.getPage(i + 1).then((p) => {
            if (!canvas.isConnected) return;
            // 110 px wide, but never more than 2 million pixels (a freak page 3 pt wide and 200 inches tall stays small).
            let sc = (110 * (window.devicePixelRatio || 1)) / sizes[i].w;
            if (sizes[i].w * sizes[i].h * sc * sc > THUMB_AREA) sc = Math.sqrt(THUMB_AREA / (sizes[i].w * sizes[i].h));
            sc = Math.min(sc, (400 * (window.devicePixelRatio || 1)) / sizes[i].h); // the box is at most 400 px tall
            const vp = p.getViewport({ scale: sc });
            canvas.width = Math.max(1, Math.floor(vp.width));
            canvas.height = Math.max(1, Math.floor(vp.height));
            const t = p.render({ canvas, viewport: vp });
            tasks.set(i, t);
            return t.promise;
          }).catch(() => {}).finally(() => tasks.delete(i));
        } else if (!en.isIntersecting && holder.firstChild) {
          tasks.get(i)?.cancel();
          const c = holder.firstChild as HTMLCanvasElement;
          c.width = c.height = 0;
          holder.replaceChildren();
        }
      }
    }, { root, rootMargin: '100% 0px' });
    root.querySelectorAll('.pv-thumbpic').forEach((el) => io.observe(el));
    return () => { io.disconnect(); for (const t of tasks.values()) t.cancel(); };
  }, [doc, sizes]);
  useEffect(() => {
    list.current?.querySelector(`[data-n="${cur}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [cur]);
  return (
    <div ref={list} className="pv-thumbs">
      {sizes.map((s, i) => (
        <button key={i} data-n={i} className={`pv-thumb${i === cur ? ' on' : ''}`} onClick={() => onGo(i)} title={`Page ${i + 1}`}>
          <div className="pv-thumbpic" data-i={i} style={{ height: Math.min(400, Math.round((110 * s.h) / s.w)) }} />
          <span>{i + 1}</span>
        </button>
      ))}
    </div>
  );
}
