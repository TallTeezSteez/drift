/** Page view for docs (`docPages` setting, on unless switched off): shows where each page ends, like Word (the paper's size comes from
 *  the doc's Page setup through `setFurniture`, Letter when nothing is set; the header, footer and page number draw in the margins).
 *  The doc stays one piece of text. Where a page ends, a spacer pushes what follows to the top of the next page and one
 *  overlay draws the gap with "Page 2" in it. Pages end where the printout's pages end, as near as the screen can tell
 *  (same rules as the print styles in app.css):
 *   - a paragraph splits between lines, with KEEP lines kept together at a page's end and start (orphans / widows);
 *   - lists and quotes split inside, between their paragraphs' lines; a table splits between rows;
 *   - a heading never sits alone at the bottom of a page;
 *   - pictures, code blocks and design blocks (band, box…) move whole;
 *   - one thing taller than a page can't move, so a dashed line marks where its page ends.
 *  A page break (Ctrl+Enter) starts a new page. Every measure hides the old spacers first and reads the natural layout, so
 *  the result never depends on the spacers already there. Only on when the page holder has data-pages="on"; off = one
 *  endless page. Printing and Word export are not affected.
 *  After each measure the editor's DOM node gets a `docpages` event: detail = { count, tops } (tops = where each page
 *  starts, in CSS px from the top of the sheet). */
import { Extension } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';

export const PAGES_KEY = new PluginKey<DecorationSet>('docPages');
const IN = 96;
const GAP = 28; // the strip between two pages, in CSS px
const KEEP = 3; // lines kept together at a page's end and start (print: orphans 3, widows 3)
// The printer breaks as soon as a line runs past the page at all (it measured 0.3 px over and moved the line),
// so only measuring noise is forgiven here.
const SLACK = 0.1;
const INSIDE = new Set(['bulletList', 'orderedList', 'taskList', 'listItem', 'taskItem', 'blockquote', 'footnotes']);

/** A spacer: before a block, at a line start inside a paragraph, or a row in a table. */
type Brk = { pos: number; h: number; kind: 'block' | 'line' | 'row'; n: number; cols?: number };
type Band = { y: number; n: number };
export type PageInfo = { count: number; tops: number[] };
type Measured = { brk: Brk[]; band: Band[]; cut: Band[]; height: number; mt: number; mb: number; tops: number[] };
const NONE: Measured = { brk: [], band: [], cut: [], height: 0, mt: 0, mb: 0, tops: [0] };

/** What the doc editor tells the page view: the paper's height in inches and what repeats on each page
 *  (`run(page, pages)` = [left, center, right] words for the top and the bottom; null = nothing repeats). */
export type Furniture = { h: number; sig: string; run: ((page: number, pages: number) => { top: string[]; bottom: string[] }) | null };
const FURN = new WeakMap<Node, Furniture>();

/** The lines of a paragraph as top / bottom pairs in screen px, top to bottom. */
function lineBoxes(el: HTMLElement): { top: number; bottom: number }[] {
  const range = document.createRange();
  range.selectNodeContents(el);
  const rects = [...range.getClientRects()].filter((r) => r.height > 0).sort((a, b) => a.top - b.top);
  const lines: { top: number; bottom: number }[] = [];
  for (const r of rects) {
    const last = lines[lines.length - 1];
    const mid = (r.top + r.bottom) / 2;
    if (last && mid < last.bottom) { last.bottom = Math.max(last.bottom, r.bottom); continue; }
    lines.push({ top: r.top, bottom: r.bottom });
  }
  return lines;
}

function measure(view: EditorView): Measured | null {
  const pm = view.dom as HTMLElement;
  const host = pm.closest('[data-pages]') as HTMLElement | null;
  if (!host || host.dataset.pages !== 'on') return NONE;
  const cs = getComputedStyle(pm);
  const w = parseFloat(cs.width);
  if (!w || !pm.getBoundingClientRect().width) return null; // hidden (another tab): try again when it shows
  const mt = parseFloat(cs.paddingTop) || 0, mb = parseFloat(cs.paddingBottom) || 0;
  const pageH = (FURN.get(pm)?.h ?? 11) * IN - mt - mb;
  if (pageH < 2 * IN) return NONE;
  // Read the layout without the spacers. The sheet keeps its height (min-height), so nothing jumps; the scroll spot is put back anyway.
  const scroll = host.scrollTop;
  host.dataset.measuring = '1';
  try {
    const r = pm.getBoundingClientRect();
    const k = r.width / w; // screen px per CSS px (zoom)
    const top0 = r.top + ((parseFloat(cs.borderTopWidth) || 0) + mt) * k;
    const nat = (y: number) => (y - top0) / k;
    const brk: Brk[] = [], band: Band[] = [], cut: Band[] = [], tops = [0];
    let shift = 0, pageTop = 0, pageEnd = pageH, n = 1, force = false;
    let hold: { pos: number; t: number } | null = null; // a heading right above, to take along
    const atTop = (y: number) => y <= pageTop + 2;
    /** What starts at y (natural px) starts the next page. */
    const breakAt = (y: number, pos: number, kind: Brk['kind'], cols?: number) => {
      const h = Math.max(1, pageEnd - y + mb + GAP + mt);
      n++;
      brk.push({ pos, h, kind, n, cols });
      band.push({ y: pageEnd + shift + mt, n });
      shift += h;
      pageTop = y;
      pageEnd = y + pageH;
      tops.push(y + shift);
    };
    /** Something that can't move runs past the page: mark the spot and count the page. */
    const cutAt = () => {
      n++;
      cut.push({ y: pageEnd + shift + mt, n });
      tops.push(pageEnd + shift + mt);
      pageTop = pageEnd;
      pageEnd += pageH;
    };
    /** The first position on or after the line that starts at screen y `edge`. */
    const lineStart = (from: number, to: number, edge: number): number => {
      let lo = from, hi = to;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        let c: { top: number; bottom: number };
        try { c = view.coordsAtPos(mid, 1); } catch { return to; }
        if ((c.top + c.bottom) / 2 >= edge) hi = mid; else lo = mid + 1;
      }
      return lo;
    };

    /** Places one block. 'up' = it has to start the next page and is the first thing in its list / quote, so the parent moves instead. */
    /** `pin` = the parent was just moved to the top of a page for this block, so it stays where it is. */
    const visit = (node: PMNode, pos: number, top: boolean, first: boolean, pin = false): 'up' | void => {
      const name = node.type.name;
      if (name === 'pageBreak') { force = true; return; }
      const el = view.nodeDOM(pos);
      if (!(el instanceof HTMLElement)) return;
      const box = el.getBoundingClientRect();
      const t = nat(box.top), b = nat(box.bottom);
      if (pin) pageTop = Math.max(pageTop, t);
      const bubble = first && !top;
      /** Start this block on the next page (with the heading right above it, if there is one). */
      const whole = (): 'up' | void => {
        if (bubble) return 'up';
        if (top && hold && !atTop(hold.t)) breakAt(hold.t, hold.pos, 'block'); else breakAt(t, pos, 'block');
      };
      if (force && !atTop(t)) { if (bubble) return 'up'; force = false; whole(); }
      force = false;
      if (b <= pageEnd + SLACK) return;

      if ((name === 'paragraph' || name === 'footnoteItem') && !el.hasAttribute('data-block')) {
        const lines = lineBoxes(el).map((l) => ({ top: nat(l.top), bottom: nat(l.bottom) }));
        const L = lines.length;
        const edge = (i: number) => (i <= 0 ? t : (lines[i - 1].bottom + lines[i].top) / 2);
        /** Where line j's own box ends (the letters end a little higher; the printer goes by the box). */
        const foot = (j: number) => (j + 1 < L ? edge(j + 1) : b);
        let from = 0;
        for (let guard = 0; guard < 400; guard++) {
          const over = lines.findIndex((_, j) => j >= from && foot(j) > pageEnd + SLACK);
          if (over < 0) return;
          // The printer's order: never fewer than KEEP lines left at the bottom (else the paragraph moves whole), and KEEP lines
          // carried to the next page only when that still leaves KEEP behind. A 4-line paragraph prints 3 + 1.
          let i = over;
          if (i - from < KEEP) i = from;
          else if (L - i < KEEP && L - KEEP - from >= KEEP) i = L - KEEP;
          if (i === from) {
            if (!atTop(edge(from))) {
              if (from === 0) { if (whole() === 'up') return 'up'; }
              else breakAt(edge(from), lineStart(pos + 1, pos + node.nodeSize - 1, top0 + edge(from) * k), 'line');
              continue;
            }
            if (over === from) { while (foot(over) > pageEnd + SLACK) cutAt(); from = over + 1; continue; } // one line taller than a page
            i = over; // already at the top of a page and still too long: split where it runs out
          }
          breakAt(edge(i), lineStart(pos + 1, pos + node.nodeSize - 1, top0 + edge(i) * k), 'line');
          from = i;
        }
        return;
      }
      if (INSIDE.has(name)) {
        let up = false;
        node.forEach((child, off, idx) => {
          if (up) return;
          if (visit(child, pos + 1 + off, false, idx === 0, pin && idx === 0) !== 'up') return;
          if (bubble) { up = true; return; }
          whole();
          visit(child, pos + 1 + off, false, false, true);
        });
        return up ? 'up' : undefined;
      }
      if (name === 'table') {
        let moved = false;
        node.forEach((row, off, idx) => {
          if (moved) return;
          const rel = view.nodeDOM(pos + 1 + off);
          if (!(rel instanceof HTMLElement)) return;
          const rb = rel.getBoundingClientRect();
          const rt = nat(rb.top), rbot = nat(rb.bottom);
          if (rbot <= pageEnd + SLACK) return;
          if (atTop(rt)) { while (rbot > pageEnd + SLACK) cutAt(); return; }
          if (idx === 0) { if (whole() === 'up') moved = true; if (!moved) while (rbot > pageEnd + SLACK) cutAt(); return; }
          let cols = 0;
          row.forEach((cell) => { cols += (cell.attrs.colspan as number) || 1; });
          breakAt(rt, pos + 1 + off, 'row', cols);
          while (rbot > pageEnd + SLACK) cutAt();
        });
        return moved ? 'up' : undefined;
      }
      // A heading, picture, code block, design block: moves whole when it fits on a page.
      if (!atTop(t) && b - t <= pageH) { if (whole() === 'up') return 'up'; return; }
      while (b > pageEnd + SLACK) cutAt();
    };

    view.state.doc.forEach((node, offset) => {
      visit(node, offset, true, false);
      const el = node.type.name === 'heading' ? view.nodeDOM(offset) : null;
      hold = el instanceof HTMLElement ? { pos: offset, t: nat(el.getBoundingClientRect().top) } : null;
    });
    return { brk, band, cut, height: pageEnd + shift + mt + mb, mt, mb, tops };
  } finally {
    delete host.dataset.measuring;
    if (host.scrollTop !== scroll) host.scrollTop = scroll;
  }
}

function decorations(view: EditorView, m: Measured): DecorationSet {
  const decos = m.brk.map((p) => Decoration.widget(p.pos, () => {
    if (p.kind === 'row') {
      const tr = document.createElement('tr');
      tr.className = 'pgsp';
      const td = tr.appendChild(document.createElement('td'));
      td.colSpan = p.cols || 1;
      td.style.height = `${p.h}px`;
      return tr;
    }
    const d = document.createElement(p.kind === 'line' ? 'span' : 'div');
    d.className = p.kind === 'line' ? 'pgsp pgl' : 'pgsp';
    d.contentEditable = 'false';
    d.style.height = `${p.h}px`;
    return d;
  }, { side: -1, marks: [], ignoreSelection: true, key: `pg${p.n}${p.kind}${Math.round(p.h)}` }));
  const furn = FURN.get(view.dom);
  const count = m.tops.length;
  if (m.height && (m.band.length || m.cut.length || furn?.run)) {
    const key = `ov${m.band.map((c) => `${Math.round(c.y)}:${c.n}`).join(',')}|${m.cut.map((c) => `${Math.round(c.y)}:${c.n}`).join(',')}|${Math.round(m.mt)}|${Math.round(m.mb)}|${count}|${furn?.sig ?? ''}`;
    decos.push(Decoration.widget(0, () => {
      const box = document.createElement('div');
      box.className = 'pgcuts';
      box.contentEditable = 'false';
      /** A page's header (in its top margin) or footer (in its bottom margin): left, center and right words. */
      const hf = (into: HTMLElement, page: number, top: boolean) => {
        const words = furn?.run?.(page, count)[top ? 'top' : 'bottom'];
        if (!words?.some(Boolean)) return;
        const d = into.appendChild(document.createElement('div'));
        d.className = `pghf ${top ? 'top' : 'bot'}`;
        d.style.height = `${top ? m.mt : m.mb}px`;
        for (const w of words) d.appendChild(document.createElement('span')).textContent = w;
      };
      hf(box, 1, true);
      hf(box, count, false);
      // A gap: the page's bottom margin, the strip between the two sheets, the next page's top margin.
      for (const c of m.band) {
        const g = box.appendChild(document.createElement('div'));
        g.className = 'pgband';
        g.style.top = `${c.y}px`;
        g.style.height = `${m.mb + GAP + m.mt}px`;
        g.style.setProperty('--strip', `${m.mb}px`);
        g.dataset.page = `Page ${c.n}`;
        hf(g, c.n - 1, false);
        hf(g, c.n, true);
      }
      for (const c of m.cut) {
        const line = box.appendChild(document.createElement('div'));
        line.className = 'pgcut';
        line.style.top = `${c.y}px`;
        line.dataset.page = `Page ${c.n}`;
      }
      return box;
    }, { side: -1, ignoreSelection: true, key }));
  }
  return DecorationSet.create(view.state.doc, decos);
}

/** Margins that used to collapse stop collapsing next to a spacer (a heading's top margin, list items), so what follows a
 *  spacer can land a few px below the top of its page. Reads where each one landed and takes the difference out of the spacer.
 *  True = some heights changed. */
function fix(view: EditorView, m: Measured): boolean {
  const pm = view.dom as HTMLElement;
  const sp = pm.querySelectorAll<HTMLElement>('.pgsp');
  if (sp.length !== m.brk.length) return false;
  const r = pm.getBoundingClientRect();
  const k = r.width / (parseFloat(getComputedStyle(pm).width) || 1);
  const base = r.top + pm.clientTop * k;
  let before = 0, changed = false;
  m.brk.forEach((b, i) => {
    const el = b.kind === 'line' ? sp[i] : sp[i].nextElementSibling;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const off = ((b.kind === 'line' ? box.bottom : box.top) - base) / k - (m.tops[b.n - 1] + m.mt);
    const e = off - before;
    before = off;
    if (Math.abs(e) < 0.5 || b.h - e < 1) return;
    b.h -= e;
    changed = true;
  });
  return changed;
}

export const DocPages = Extension.create({
  name: 'docPages',
  addProseMirrorPlugins() {
    return [new Plugin<DecorationSet>({
      key: PAGES_KEY,
      state: {
        init: () => DecorationSet.empty,
        apply: (tr, old) => (tr.getMeta(PAGES_KEY) as DecorationSet | undefined) ?? old.map(tr.mapping, tr.doc),
      },
      props: { decorations: (state) => PAGES_KEY.getState(state) },
      view(view) {
        let timer = 0, last = '';
        const run = () => {
          timer = 0;
          if (view.isDestroyed) return;
          const m = measure(view);
          if (!m) return;
          const sig = JSON.stringify([m.brk.map((p) => [p.pos, p.kind, Math.round(p.h)]), m.band.map((c) => Math.round(c.y)), m.cut.map((c) => Math.round(c.y)), Math.round(m.mt), Math.round(m.mb), FURN.get(view.dom)?.sig ?? '']);
          (view.dom as HTMLElement).style.minHeight = m.height ? `${m.height}px` : '';
          if (sig === last) return;
          last = sig;
          const put = () => view.dispatch(view.state.tr.setMeta(PAGES_KEY, decorations(view, m)).setMeta('addToHistory', false));
          put();
          if (fix(view, m)) put();
          view.dom.dispatchEvent(new CustomEvent<PageInfo>('docpages', { detail: { count: m.height ? m.tops.length : 0, tops: m.tops } }));
        };
        const later = (ms = 120) => { if (timer) clearTimeout(timer); timer = window.setTimeout(run, ms); };
        // The first measure waits for the page to be on screen (the observer's first call), so nothing is sent to an editor
        // React has not finished putting up.
        let first = true;
        const ro = new ResizeObserver(() => { later(first ? 0 : 120); first = false; });
        ro.observe(view.dom);
        const again = () => { last = ''; later(0); };
        view.dom.addEventListener('docpages-refresh', again);
        return {
          update(v, prev) { if (v.state.doc !== prev.doc) later(); },
          destroy() { ro.disconnect(); view.dom.removeEventListener('docpages-refresh', again); if (timer) clearTimeout(timer); (view.dom as HTMLElement).style.minHeight = ''; },
        };
      },
    })];
  },
});

/** The paper's height or what repeats on each page changed. */
export function setFurniture(view: EditorView, f: Furniture) {
  FURN.set(view.dom, f);
  refreshPages(view);
}

/** Measure again (the switch, margins or zoom changed). */
export function refreshPages(view: EditorView) {
  view.dom.dispatchEvent(new Event('docpages-refresh'));
}
