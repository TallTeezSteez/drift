// Page tools for markdown pages (Dec 18, 2026; `pageTools`, Settings > Editor, on unless switched off because the owner asked
// for them; design: docs/superpowers/specs/2026-12-18-pages-round-design.md). Loaded right after startup with mdAssist,
// never in the startup bundle.
//  - The ⠿ handle: point at a block (paragraph, heading, list item, quote, code, table) and drag the grip to move it, or
//    click it for Turn into / Duplicate / Delete. Only the markdown lines change (blockParts.ts).
//  - The page top: the page's cover band and icon above the first line, with Add icon / Add cover when pointing there.
import { createElement } from 'react';
import { BlockType, EditorView, ViewPlugin, Decoration, WidgetType, type BlockInfo, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { EditorState, RangeSetBuilder, StateField, type Extension } from '@codemirror/state';
import { repeatAfterTick } from '../lib/repeatParts';
import { ArrowDown, ArrowUp, Code2, Copy, Heading1, Heading2, Heading3, List, ListChecks, ListOrdered, Quote, Trash2, Type } from 'lucide-react';
import { openMenu, type MenuEntry } from '../ui/store';
import { blockAtLine, blocksOf, canTurn, deleteBlock, duplicateBlock, moveBlock, turnInto, type Block, type TurnKind } from './blockParts';
import './pageTools.css';

const ic = (I: typeof Type) => createElement(I, { className: 'icon' });

/** Replaces the page's text with `next`, sending only the part that changed (a shared page then only sends that). */
function apply(view: EditorView, next: string, select?: number) {
  const old = view.state.doc.toString();
  if (old === next) return;
  let s = 0;
  const min = Math.min(old.length, next.length);
  while (s < min && old.charCodeAt(s) === next.charCodeAt(s)) s++;
  let e = 0;
  while (e < min - s && old.charCodeAt(old.length - 1 - e) === next.charCodeAt(next.length - 1 - e)) e++;
  view.dispatch({ changes: { from: s, to: old.length - e, insert: next.slice(s, next.length - e) }, ...(select !== undefined ? { selection: { anchor: Math.min(select, next.length) } } : {}), userEvent: 'move.block', scrollIntoView: select !== undefined });
  view.focus();
}
const lineStart = (lines: string[], n: number) => { let p = 0; for (let i = 0; i < n && i < lines.length; i++) p += lines[i].length + 1; return p; };

const TURN: [TurnKind, string, typeof Type][] = [
  ['text', 'Text', Type], ['h1', 'Heading 1', Heading1], ['h2', 'Heading 2', Heading2], ['h3', 'Heading 3', Heading3],
  ['bullet', 'Bullet list', List], ['number', 'Numbered list', ListOrdered], ['todo', 'To-do list', ListChecks],
  ['quote', 'Quote', Quote], ['code', 'Code', Code2],
];

class Handle {
  grip = document.createElement('button');
  line = document.createElement('div');
  ghost = document.createElement('div');
  blocks: Block[] | null = null;
  shown: Block | null = null;
  drag: { block: Block; y: number; moved: boolean; target: Block | null; after: boolean; id: number } | null = null;
  hideTimer = 0;

  constructor(readonly view: EditorView) {
    this.grip.className = 'cm-bgrip';
    this.grip.type = 'button';
    this.grip.title = 'Drag to move · click for more';
    this.grip.setAttribute('aria-label', 'Block menu');
    this.grip.innerHTML = '<svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true"><g fill="currentColor"><circle cx="2.5" cy="3" r="1.4"/><circle cx="7.5" cy="3" r="1.4"/><circle cx="2.5" cy="8" r="1.4"/><circle cx="7.5" cy="8" r="1.4"/><circle cx="2.5" cy="13" r="1.4"/><circle cx="7.5" cy="13" r="1.4"/></g></svg>';
    this.line.className = 'cm-bdrop';
    this.ghost.className = 'cm-bghost';
    for (const el of [this.ghost, this.line, this.grip]) view.scrollDOM.appendChild(el);
    this.grip.addEventListener('pointerdown', this.down);
    this.grip.addEventListener('mouseenter', () => clearTimeout(this.hideTimer));
    view.scrollDOM.addEventListener('mousemove', this.move);
    view.scrollDOM.addEventListener('mouseleave', this.leave);
  }
  update(u: ViewUpdate) {
    if (u.docChanged) { this.blocks = null; if (!this.drag) this.hide(); }
    else if (u.geometryChanged && this.shown && !this.drag) this.place(this.shown);
  }
  destroy() {
    for (const el of [this.ghost, this.line, this.grip]) el.remove();
    this.view.scrollDOM.removeEventListener('mousemove', this.move);
    this.view.scrollDOM.removeEventListener('mouseleave', this.leave);
  }
  lines() { return this.view.state.doc.toString().split('\n'); }
  all() { return (this.blocks ??= blocksOf(this.lines())); }

  /** The block under a point on the page (or the nearest one above it when the point is on an empty line). */
  blockAt(y: number): Block | null {
    const c = this.view.contentDOM.getBoundingClientRect();
    const pos = this.view.posAtCoords({ x: c.left + Math.min(80, c.width / 2), y }, false);
    const n = this.view.state.doc.lineAt(pos).number - 1;
    const all = this.all();
    return blockAtLine(all, n) ?? [...all].reverse().find((b) => b.to < n) ?? all[0] ?? null;
  }
  /** Where a block is, inside the scroller. */
  rect(b: Block) {
    const v = this.view, doc = v.state.doc;
    // A line with a block widget on it (the page top on line 1) is several parts: take the text part.
    const text = (l: BlockInfo) => (Array.isArray(l.type) ? l.type.find((x) => x.type === BlockType.Text) ?? l : l);
    const top = text(v.lineBlockAt(doc.line(b.from + 1).from)), bottom = v.lineBlockAt(doc.line(Math.min(b.to + 1, doc.lines)).from);
    const off = v.documentTop - v.scrollDOM.getBoundingClientRect().top + v.scrollDOM.scrollTop;
    return { top: top.top + off, firstH: top.height, bottom: bottom.bottom + off };
  }
  place(b: Block) {
    const v = this.view;
    const s = v.scrollDOM.getBoundingClientRect(), c = v.contentDOM.getBoundingClientRect();
    const r = this.rect(b);
    const h = Math.min(r.firstH, 44);
    this.grip.style.top = `${r.top + Math.max(0, (h - 24) / 2)}px`;
    this.grip.style.left = `${Math.max(2, c.left - s.left + v.scrollDOM.scrollLeft + parseFloat(getComputedStyle(v.contentDOM).paddingLeft || '0') - 28)}px`;
    this.grip.dataset.on = '1';
    this.shown = b;
  }
  hide() { delete this.grip.dataset.on; this.shown = null; }
  move = (e: MouseEvent) => {
    if (this.drag || this.view.state.readOnly || (e.target as HTMLElement).closest?.('.cm-bgrip, .cm-ptop')) return;
    clearTimeout(this.hideTimer);
    const b = this.blockAt(e.clientY);
    if (!b) return this.hide();
    if (this.shown && this.shown.from === b.from && this.shown.to === b.to) return;
    this.place(b);
  };
  leave = (e: MouseEvent) => {
    if (this.drag || (e.relatedTarget as HTMLElement | null)?.closest?.('.cm-bgrip')) return;
    this.hideTimer = window.setTimeout(() => this.hide(), 250);
  };

  down = (e: PointerEvent) => {
    if (e.button !== 0 || !this.shown) return;
    e.preventDefault();
    this.grip.setPointerCapture(e.pointerId);
    this.drag = { block: this.shown, y: e.clientY, moved: false, target: null, after: false, id: e.pointerId };
    this.grip.addEventListener('pointermove', this.dragMove);
    this.grip.addEventListener('pointerup', this.up);
    this.grip.addEventListener('pointercancel', this.cancel);
  };
  dragMove = (e: PointerEvent) => {
    const d = this.drag;
    if (!d) return;
    if (!d.moved && Math.abs(e.clientY - d.y) < 4) return;
    if (!d.moved) {
      d.moved = true;
      this.view.dom.classList.add('cm-bdragging');
      const r = this.rect(d.block);
      Object.assign(this.ghost.style, { top: `${r.top - 2}px`, height: `${r.bottom - r.top + 4}px` });
      this.ghost.dataset.on = '1';
    }
    // Scroll near the top or bottom edge.
    const s = this.view.scrollDOM, sr = s.getBoundingClientRect();
    if (e.clientY < sr.top + 40) s.scrollTop -= 14; else if (e.clientY > sr.bottom - 40) s.scrollTop += 14;
    const t = this.blockAt(Math.max(sr.top + 2, Math.min(e.clientY, sr.bottom - 2)));
    const inside = !t || (t.from >= d.block.from && t.to <= d.block.to);
    if (inside) { d.target = null; delete this.line.dataset.on; return; }
    const r = this.rect(t);
    const mid = (r.top + r.bottom) / 2 - s.scrollTop + sr.top;
    d.target = t; d.after = e.clientY > mid;
    const c = this.view.contentDOM.getBoundingClientRect(), pad = parseFloat(getComputedStyle(this.view.contentDOM).paddingLeft || '0');
    Object.assign(this.line.style, { top: `${(d.after ? r.bottom : r.top) - 2}px`, left: `${c.left - sr.left + s.scrollLeft + pad}px`, width: `${c.width - pad * 2}px` });
    this.line.dataset.on = '1';
  };
  end() {
    const d = this.drag;
    if (d) { try { this.grip.releasePointerCapture(d.id); } catch { /* already gone */ } }
    this.grip.removeEventListener('pointermove', this.dragMove);
    this.grip.removeEventListener('pointerup', this.up);
    this.grip.removeEventListener('pointercancel', this.cancel);
    this.view.dom.classList.remove('cm-bdragging');
    delete this.line.dataset.on; delete this.ghost.dataset.on;
    this.drag = null;
  }
  cancel = () => this.end();
  up = (e: PointerEvent) => {
    const d = this.drag;
    this.end();
    if (!d) return;
    if (!d.moved) return this.menu(e, d.block);
    if (!d.target) return;
    const lines = this.lines();
    const next = moveBlock(lines, d.block, d.target, d.after);
    if (next === lines) return;
    // The cursor goes to the moved block, where it landed.
    const words = lines.slice(d.block.from, d.block.to + 1).join('\n');
    const text = next.join('\n');
    const land = lineStart(next, d.after ? d.target.to + 1 : d.target.from);
    const near = text.indexOf(words, Math.max(0, d.block.from < d.target.from ? land - words.length - 4 : land - 2));
    apply(this.view, text, near >= 0 ? near : undefined);
  };

  menu(e: { clientX: number; clientY: number }, b: Block) {
    const v = this.view;
    const lines = this.lines();
    const all = this.all();
    const i = all.findIndex((x) => x.from === b.from);
    const go = (next: string[], at?: number) => apply(v, next.join('\n'), at);
    const items: MenuEntry[] = [];
    if (canTurn(b.kind)) {
      for (const [k, label, I] of TURN) items.push({ label, icon: ic(I), run: () => go(turnInto(lines, b, k), lineStart(lines, b.from)) });
      items.push('sep');
    }
    items.push(
      { label: 'Move up', icon: ic(ArrowUp), disabled: i <= 0, run: () => go(moveBlock(lines, b, all[i - 1], false)) },
      { label: 'Move down', icon: ic(ArrowDown), disabled: i < 0 || i >= all.length - 1, run: () => go(moveBlock(lines, b, all[i + 1], true)) },
      { label: 'Duplicate', icon: ic(Copy), run: () => go(duplicateBlock(lines, b)) },
      { label: 'Delete', icon: ic(Trash2), danger: true, run: () => go(deleteBlock(lines, b), lineStart(lines, b.from)) },
    );
    openMenu({ clientX: e.clientX + 8, clientY: e.clientY, preventDefault() {}, stopPropagation() {} }, items);
  }
}

export const blockHandle = (): Extension => ViewPlugin.fromClass(Handle);

// ---- The page top: cover band + icon + Add icon / Add cover ----

export interface PageTop {
  icon: string;
  /** A picture's address (already readable), `color:<name>`, or ''. */
  cover: string;
  locked: boolean;
  onIcon(el: HTMLElement): void;
  onCover(el: HTMLElement): void;
}

const COLORS = new Set(['red', 'peach', 'yellow', 'green', 'teal', 'sky', 'blue', 'lavender', 'mauve', 'pink']);
export const coverColor = (c: string) => { const m = /^color:(\w+)$/.exec(c); return m && COLORS.has(m[1]) ? m[1] : null; };

class TopWidget extends WidgetType {
  constructor(readonly t: PageTop) { super(); }
  eq(o: TopWidget) { return o.t.icon === this.t.icon && o.t.cover === this.t.cover && o.t.locked === this.t.locked; }
  toDOM() {
    const t = this.t;
    const box = document.createElement('div');
    box.className = `cm-ptop${t.cover ? ' has-cover' : ''}${t.icon ? ' has-icon' : ''}`;
    box.contentEditable = 'false';
    if (t.cover) {
      const band = document.createElement('div');
      band.className = 'cm-pcover';
      const col = coverColor(t.cover);
      if (col) band.style.background = `linear-gradient(120deg, var(--${col}), color-mix(in srgb, var(--${col}) 55%, var(--panel)))`;
      else { const img = document.createElement('img'); img.alt = ''; img.src = t.cover; img.draggable = false; band.appendChild(img); }
      if (!t.locked) {
        const ch = document.createElement('button');
        ch.type = 'button'; ch.className = 'cm-pbtn cm-pchange'; ch.textContent = 'Change cover';
        ch.onmousedown = (e) => e.preventDefault(); ch.onclick = () => t.onCover(ch);
        band.appendChild(ch);
      }
      box.appendChild(band);
    }
    if (t.icon) {
      const i = document.createElement('button');
      i.type = 'button'; i.className = 'cm-picon'; i.textContent = t.icon; i.title = t.locked ? '' : 'Change icon';
      i.disabled = t.locked;
      i.onmousedown = (e) => e.preventDefault(); i.onclick = () => { if (!t.locked) t.onIcon(i); };
      box.appendChild(i);
    }
    if (!t.locked && (!t.icon || !t.cover)) {
      const row = document.createElement('div');
      row.className = 'cm-padd';
      const add = (label: string, f: (el: HTMLElement) => void) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'cm-pbtn'; b.textContent = label;
        b.onmousedown = (e) => e.preventDefault(); b.onclick = () => f(b);
        row.appendChild(b);
      };
      if (!t.icon) add('☺ Add icon', t.onIcon);
      if (!t.cover) add('▭ Add cover', t.onCover);
      box.appendChild(row);
    }
    return box;
  }
  ignoreEvent() { return true; }
}

/** `get` is read each time the extension is set up again (MarkdownEditor does that when the icon, cover or lock change). */
export function pageTop(get: () => PageTop | null): Extension {
  const t = get();
  if (!t) return [];
  const deco = (): DecorationSet => {
    const b = new RangeSetBuilder<Decoration>();
    b.add(0, 0, Decoration.widget({ widget: new TopWidget(t), block: true, side: -1 }));
    return b.finish();
  };
  return StateField.define<DecorationSet>({ create: deco, update: (d, tr) => d.map(tr.changes), provide: (f) => EditorView.decorations.from(f) });
}

// ---- Repeating to-dos (remindParts.ts): ticking `- [ ] … 🔁 every month` adds the next one right above it ----

/** Only a tick typed or clicked here counts (not a change coming in from a shared page), and only one line at a time. */
export const repeatTicks = (today: () => string): Extension => EditorState.transactionFilter.of((tr) => {
  if (!tr.docChanged || !tr.isUserEvent('input')) return tr;
  let range: [number, number, number, number] | null = null, many = false;
  tr.changes.iterChangedRanges((fa, ta, fb, tb) => { if (range) many = true; range = [fa, ta, fb, tb]; });
  if (!range || many) return tr;
  const [fa, ta, fb, tb] = range as [number, number, number, number];
  const was = tr.startState.doc.lineAt(fa), now = tr.newDoc.lineAt(fb);
  if (tr.startState.doc.lineAt(ta).number !== was.number || tr.newDoc.lineAt(tb).number !== now.number || !now.text.includes('🔁')) return tr;
  const hit = repeatAfterTick(was.text, now.text, today());
  if (!hit) return tr;
  const done = now.text.includes('✅') ? '' : ` ✅ ${today()}`;
  return [tr, { changes: [{ from: now.from, insert: `${hit.text}\n` }, { from: now.to, insert: done }], sequential: true, userEvent: 'input.repeat' }];
});
