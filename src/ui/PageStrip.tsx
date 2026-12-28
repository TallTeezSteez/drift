// The page strip (`pageStrip`): small lines beside a page, one per heading (or per paragraph on a page without headings). The bright one is
// where you are; pointing at one shows a card with what is there, a click goes there. Pages, Preview and docs. Lazy; the math is in stripParts.ts.
// It only scrolls: the cursor and the words are never touched.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import type { EditorHandle } from '../editors/MarkdownEditor';
import { blocksOf } from '../lib/deepLinks';
import { stopAt, stopsOf, type Block, type Stop } from '../lib/stripParts';
import './pageStrip.css';

interface Props {
  /** A page's text (.md). */
  text?: string;
  /** The page's editor; none = Preview is showing. */
  editor?(): EditorHandle | null;
  /** A doc's editor. */
  doc?: Editor;
}

const HEAD = /^H([1-6])$/;
const SOLID = new Set(['table', 'bulletList', 'orderedList', 'taskList', 'codeBlock']); // one piece, however many lines
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

function docBlocks(e: Editor): Block[] {
  const out: Block[] = [];
  e.state.doc.descendants((node, pos) => {
    if (node.type.name === 'footnotes') return false;
    if (!node.isTextblock && !SOLID.has(node.type.name)) return true;
    out.push({ level: node.type.name === 'heading' ? (node.attrs.level as number) : 0, text: node.textBetween(0, node.content.size, '\n', ' '), at: pos });
    return false;
  });
  return out;
}

export default function PageStrip({ text, editor, doc }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [stops, setStops] = useState<Stop[]>([]);
  const [now, setNow] = useState(0);
  const [over, setOver] = useState(-1);
  const [spot, setSpot] = useState<{ x: number; right: boolean } | null>(null); // null = the page fits the window, or no room
  const live = useRef({ text, editor, doc, stops });
  live.current = { text, editor, doc, stops };

  // Everything that asks the page itself, for the three kinds of page.
  const page = useRef({
    host: () => root.current?.parentElement ?? null,
    scroller(): HTMLElement | null {
      const { editor: ed } = live.current;
      return ed ? ed()?.view()?.scrollDOM ?? null : this.host()?.querySelector<HTMLElement>(':scope > .editorwrap') ?? null;
    },
    words(): HTMLElement | null {
      const { editor: ed, doc: d } = live.current;
      return ed ? ed()?.view()?.contentDOM ?? null : d ? (d.isDestroyed ? null : d.view.dom as HTMLElement) : this.scroller()?.querySelector<HTMLElement>('.preview') ?? null;
    },
    blocks(): Block[] {
      const { editor: ed, doc: d, text: t } = live.current;
      if (d) return d.isDestroyed ? [] : docBlocks(d);
      if (ed) return blocksOf(t ?? '');
      return [...(this.words()?.children ?? [])].map((el, i) => ({ level: Number(HEAD.exec(el.tagName)?.[1] ?? 0), text: el.querySelector('svg') ? '' : el.textContent ?? '', at: i }));
    },
    el(at: number): HTMLElement | null {
      const { doc: d } = live.current;
      const n = d ? (d.isDestroyed ? null : d.view.nodeDOM(at)) : this.words()?.children[at];
      return n instanceof HTMLElement ? n : null;
    },
    /** Where a spot is on screen (its top). */
    top(at: number): number {
      const v = live.current.editor?.()?.view();
      if (v) return v.documentTop + v.lineBlockAt(v.state.doc.line(Math.max(1, Math.min(at, v.state.doc.lines))).from).top;
      return this.el(at)?.getBoundingClientRect().top ?? Infinity;
    },
    go(at: number) {
      const ed = live.current.editor?.();
      if (ed) ed.showLine(at);
      else this.el(at)?.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
    },
  }).current;

  /** Which line is bright, and where the strip sits: in the left margin, or the right one when the page's own buttons need the left. */
  const look = useRef(() => {
    const s = page.scroller(), w = page.words(), box = root.current;
    if (!s || !w || !box) return;
    const r = s.getBoundingClientRect(), c = w.getBoundingClientRect();
    const z = r.width / (s.offsetWidth || 1) || 1, k = c.width / (w.offsetWidth || 1); // App size, and a doc's own zoom on top of it
    const pad = getComputedStyle(w);
    // The last part of a page's editor is empty room to scroll into: it doesn't make a short page a long one.
    const long = live.current.editor ? c.height / z > s.clientHeight : s.scrollHeight > s.clientHeight + 40;
    // The empty room beside the words, in the app's own pixels.
    const left = (c.left - r.left + parseFloat(pad.paddingLeft) * k) / z, right = s.clientWidth - (c.right - r.left - parseFloat(pad.paddingRight) * k) / z;
    const onRight = left < 88 && right > left - 30; // 88 = the strip and the grip beside the words
    const x = Math.round((r.left - box.getBoundingClientRect().left) / z) + (onRight ? s.clientWidth : 0);
    setSpot((o) => (!long || s.clientWidth < 420 ? null : o && o.x === x && o.right === onRight ? o : { x, right: onRight }));
    const st = live.current.stops;
    if (!st.length) return;
    const end = s.scrollTop > 0 && s.scrollTop + s.clientHeight >= s.scrollHeight - 4;
    setNow(end ? st.length - 1 : stopAt(st.map((q) => page.top(q.at)), r.top + Math.min(120, r.height / 4)));
  }).current;

  // The page's pieces: read again 300 ms after the last change, never on every key.
  useEffect(() => {
    let id = 0, tries = 0;
    const read = () => {
      if (!page.words()) { if (tries++ < 60) id = window.setTimeout(read, 150); return; } // the editor is still loading
      setStops(stopsOf(page.blocks()));
    };
    const soon = () => { window.clearTimeout(id); id = window.setTimeout(read, 300); };
    soon();
    if (doc) { doc.on('update', soon); return () => { doc.off('update', soon); window.clearTimeout(id); }; }
    if (editor) return () => window.clearTimeout(id);
    // Preview draws itself a moment later (and again after a change).
    const mo = new MutationObserver(soon);
    const h = page.host();
    if (h) mo.observe(h, { childList: true, subtree: true });
    return () => { mo.disconnect(); window.clearTimeout(id); };
  }, [text, doc, !editor]);

  useEffect(() => {
    const h = page.host();
    if (!h) return;
    let raf = 0;
    const soon = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; look(); }); };
    const onScroll = (e: Event) => { if (e.target === page.scroller()) soon(); };
    h.addEventListener('scroll', onScroll, { capture: true, passive: true });
    const ro = new ResizeObserver(soon);
    ro.observe(h);
    const w = page.words();
    if (w) ro.observe(w);
    soon();
    return () => { h.removeEventListener('scroll', onScroll, { capture: true }); ro.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, [stops]);

  // The card sits beside its line, kept inside the page.
  const card = useRef<HTMLDivElement>(null);
  const nav = useRef<HTMLElement>(null);
  const s = over >= 0 && spot ? stops[over] : undefined;
  useLayoutEffect(() => {
    const c = card.current, row = nav.current?.children[over] as HTMLElement | undefined, box = root.current;
    if (!c || !row || !box) return;
    const b = box.getBoundingClientRect(), r = row.getBoundingClientRect(), k = b.height / (box.offsetHeight || 1);
    const y = (r.top + r.height / 2 - b.top) / (k || 1) - c.offsetHeight / 2;
    c.style.top = `${Math.max(8, Math.min(y, box.offsetHeight - c.offsetHeight - 8))}px`;
  }, [s]);

  const go = (i: number) => {
    // Typing in the last 300 ms may have moved it: the same words, nearest to where it was.
    const fresh = stopsOf(page.blocks()).filter((f) => f.title === stops[i].title).sort((a, b) => Math.abs(a.at - stops[i].at) - Math.abs(b.at - stops[i].at))[0];
    page.go((fresh ?? stops[i]).at);
  };
  return (
    <div className="pgstrip" ref={root} data-side={spot?.right ? 'right' : 'left'} style={{ '--sx': `${spot?.x ?? 0}px` } as React.CSSProperties}>
      {spot && stops.length > 1 && (
        <nav ref={nav} aria-label="Parts of this page" onPointerLeave={() => setOver(-1)}>
          {stops.map((q, i) => (
            <button key={i} tabIndex={-1} aria-label={q.title} aria-current={i === now ? 'location' : undefined}
              data-near={over < 0 || Math.abs(i - over) > 3 ? undefined : Math.abs(i - over)} data-depth={Math.min(q.depth, 2)}
              onPointerEnter={(e) => { if (e.pointerType === 'mouse') setOver(i); }} onMouseDown={(e) => e.preventDefault()} onClick={() => go(i)}><i /></button>
          ))}
        </nav>
      )}
      {s && <div className="pgstripcard" ref={card} aria-hidden="true"><b>{s.title}</b>{s.body && <p>{s.body}</p>}</div>}
    </div>
  );
}
