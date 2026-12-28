// Writing without symbols (Dec 16, 2026; `cleanWrite`, on unless switched off in Settings > Editor). The file stays plain
// markdown; the editor just doesn't show the marks: # becomes a big line, - a dot, - [ ] a box you can click, ** nothing at all.
// Inline marks (bold, links...) come back while the cursor is in them, so they can be changed. Marks at the start of a line are one
// solid piece: Backspace right after it takes the whole mark away and leaves the words.
// Only the lines on screen are looked at. Tables are drawn as tables until you click into one. Loaded right after startup.
import { syntaxTree } from '@codemirror/language';
import type { SyntaxNode } from '@lezer/common';
import { EditorSelection, EditorState, Facet, Prec, RangeSet, StateEffect, StateField, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, keymap, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { openMenu } from '../ui/store';
import type { MediaHooks } from './mediaChips';
import { cardLine, cellParts, embedLine, linePrefix, tableCells, tableText } from './cleanWriteParts';

class Dot extends WidgetType {
  eq() { return true; }
  toDOM() { const s = document.createElement('span'); s.className = 'cw-dot'; s.textContent = '•'; return s; }
}
class Rule extends WidgetType {
  eq() { return true; }
  toDOM() { const s = document.createElement('span'); s.className = 'cw-rule'; return s; }
}
class Box extends WidgetType {
  constructor(readonly on: boolean) { super(); }
  eq(o: Box) { return o.on === this.on; }
  toDOM(view: EditorView) {
    const s = document.createElement('span');
    s.className = `cw-box${this.on ? ' on' : ''}`;
    s.setAttribute('role', 'checkbox'); s.setAttribute('aria-checked', String(this.on));
    s.onmousedown = (e) => {
      e.preventDefault();
      if (view.state.readOnly) return;
      const line = view.state.doc.lineAt(view.posAtDOM(s));
      const m = /^(\s*(?:[-*+]|\d+[.)]) \[)([ xX])\]/.exec(line.text);
      if (m) view.dispatch({ changes: { from: line.from + m[1].length, to: line.from + m[1].length + 1, insert: m[2] === ' ' ? 'x' : ' ' }, userEvent: 'input' });
    };
    return s;
  }
  ignoreEvent() { return true; }
}
/** The cell to open once the table has been drawn again (Tab and Enter go from cell to cell, and each one saves). */
let next: { at: number; r: number; c: number; t: number } | null = null;
class Grid extends WidgetType {
  constructor(readonly src: string) { super(); }
  eq(o: Grid) { return o.src === this.src; }
  toDOM(view: EditorView) {
    const wrap = document.createElement('div'); wrap.className = 'cw-table'; wrap.contentEditable = 'false';
    const t = wrap.appendChild(document.createElement('table'));
    const { rows, align } = tableCells(this.src);
    const cols = Math.max(1, ...rows.map((r) => r.length));
    const tds: HTMLElement[][] = [];
    const at = () => view.posAtDOM(wrap);
    const save = (change: Parameters<typeof tableText>[1], go?: [number, number]) => {
      const from = at(), to = from + this.src.length;
      if (view.state.readOnly || view.state.sliceDoc(from, to) !== this.src) return; // the page changed underneath: leave it alone
      const text = tableText(this.src, change);
      next = go ? { at: from, r: go[0], c: go[1], t: Date.now() } : null;
      if (text !== this.src) view.dispatch({ changes: { from, to, insert: text }, userEvent: 'input' });
      else if (go) { next = null; open(go[0], go[1], true); }
    };
    const draw = (td: HTMLElement, text: string) => {
      td.textContent = '';
      // Text only, never HTML: the words go in as text nodes.
      for (const p of cellParts(text)) { const el = p.tag ? td.appendChild(document.createElement(p.tag)) : td; el.appendChild(document.createTextNode(p.text)); }
    };
    /** A cell opens as plain text in place. Enter = the cell below (a new row at the end), Tab = the next one, Esc = never mind. */
    const open = (r: number, c: number, all = false) => {
      const td = tds[r]?.[c];
      if (!td || td.querySelector('textarea') || view.state.readOnly) return;
      const was = rows[r]?.[c]?.text ?? '';
      // A real text box in the cell: select all, undo, paste and spelling work the way they do everywhere else.
      const box = document.createElement('textarea'); box.rows = 1; box.value = was; box.dataset.nogrammar = '';
      td.textContent = ''; td.appendChild(box); td.classList.add('edit');
      box.focus(); box.setSelectionRange(all ? 0 : was.length, was.length); // Tab into a filled cell picks its words, so typing replaces them
      let done = false;
      const end = (go?: [number, number] | 'row', keep = true) => {
        if (done) return; done = true;
        const now = box.value;
        td.classList.remove('edit'); draw(td, keep ? now : was);
        if (!keep) return;
        if (go === 'row') save({ cell: [r, c, now], addRow: true }, [rows.length, r === rows.length - 1 && c === cols - 1 ? 0 : c]);
        else save({ cell: [r, c, now] }, go);
      };
      box.onblur = () => end();
      box.onkeydown = (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') { e.preventDefault(); end(undefined, false); view.focus(); }
        else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); end(r + 1 < rows.length ? [r + 1, c] : 'row'); }
        else if (e.key === 'Tab') {
          e.preventDefault();
          const k = r * cols + c + (e.shiftKey ? -1 : 1);
          if (k >= 0) end(k < rows.length * cols ? [Math.floor(k / cols), k % cols] : 'row');
        }
      };
    };
    rows.forEach((cells, i) => {
      const tr = t.appendChild(document.createElement('tr'));
      tds.push([]);
      for (let j = 0; j < cols; j++) {
        const td = tr.appendChild(document.createElement(i ? 'td' : 'th'));
        if (align[j]) td.style.textAlign = align[j]!;
        draw(td, cells[j]?.text ?? '');
        td.onclick = () => open(i, j);
        td.oncontextmenu = (e) => { if (td.querySelector('textarea')) return; openMenu(e, [
          { label: 'Add a row', run: () => save({ addRow: true }) }, { label: 'Add a column', run: () => save({ addCol: true }) }, 'sep',
          { label: 'Delete this row', disabled: i === 0, run: () => save({ dropRow: i }) }, { label: 'Delete this column', disabled: cols < 2, run: () => save({ dropCol: j }) },
          { label: 'Write above the table', run: () => lineAbove(view, at()) }, { label: 'Edit as text', run: () => editText(view, at()) }, { label: 'Delete the table', danger: true, run: () => takeOut(view, at()) }]); };
        tds[i].push(td);
      }
    });
    const add = (cls: string, title: string, run: () => void) => { const b = wrap.appendChild(document.createElement('button')); b.className = cls; b.title = title; b.textContent = '+'; b.tabIndex = -1; b.onmousedown = (e) => e.preventDefault(); b.onclick = run; };
    add('cw-addrow', 'Add a row', () => save({ addRow: true }, [rows.length, 0]));
    add('cw-addcol', 'Add a column', () => save({ addCol: true }, [0, cols]));
    if (next && Date.now() - next.t < 500) { const g = next; queueMicrotask(() => { if (next === g && wrap.isConnected && at() === g.at) { next = null; open(g.r, g.c, true); } }); }
    return wrap;
  }
  ignoreEvent() { return true; }
}

/** A picture, board or table in the page. The app draws it into the box (PageEmbed in src/fresh); the editor only holds the spot. */
class Embed extends WidgetType {
  constructor(readonly target: string, readonly hooks: () => MediaHooks | undefined) { super(); }
  eq(o: Embed) { return o.target === this.target; }
  toDOM(view: EditorView) {
    const el = document.createElement('div'); el.className = 'cw-embed'; el.contentEditable = 'false';
    const stop = this.hooks()?.embed?.(el, this.target);
    (el as HTMLElement & { cwStop?: () => void }).cwStop = stop;
    const gone = new ResizeObserver(() => view.requestMeasure()); gone.observe(el);
    el.oncontextmenu = (e) => {
      if ((e.target as HTMLElement).closest('input, textarea, .cw-base')) return;
      openMenu(e, [{ label: 'Open', run: () => this.hooks()?.open(`drift:${encodeURI(this.target)}`) },
        { label: 'Write above it', run: () => lineAbove(view, view.posAtDOM(el)) }, { label: 'Edit as text', run: () => editText(view, view.posAtDOM(el)) }, { label: 'Take it out of this page', run: () => takeOut(view, view.posAtDOM(el)) }]);
    };
    return el;
  }
  destroy(dom: HTMLElement) { (dom as HTMLElement & { cwStop?: () => void }).cwStop?.(); }
  ignoreEvent() { return true; }
}

/** A web address alone on a line, drawn as a card: title, words, site and picture (link cards). The line itself stays the address. */
class LinkCard extends WidgetType {
  constructor(readonly url: string, readonly hooks: () => MediaHooks | undefined) { super(); }
  eq(o: LinkCard) { return o.url === this.url; }
  toDOM(view: EditorView) {
    const el = document.createElement('div'); el.className = 'cw-card'; el.contentEditable = 'false';
    const site = (() => { try { return new URL(this.url).host.replace(/^www\./, ''); } catch { return this.url; } })();
    const words = el.appendChild(document.createElement('div')); words.className = 'cw-card-words';
    const title = words.appendChild(document.createElement('div')); title.className = 'cw-card-title'; title.textContent = this.url;
    const text = words.appendChild(document.createElement('div')); text.className = 'cw-card-text';
    const from = words.appendChild(document.createElement('div')); from.className = 'cw-card-site'; from.textContent = site;
    el.title = this.url;
    void this.hooks()?.card?.(this.url).then((c) => {
      if (!c) { el.dataset.bare = '1'; return; }
      if (c.title) title.textContent = c.title;
      text.textContent = c.text; from.textContent = c.site || site;
      if (c.image.startsWith('https://')) {
        const img = el.appendChild(document.createElement('img')); img.className = 'cw-card-pic'; img.alt = ''; img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer'; img.onerror = () => img.remove(); img.src = c.image;
      }
      view.requestMeasure();
    });
    el.onmousedown = (e) => { if (e.button === 0) e.preventDefault(); };
    el.onclick = (e) => { if (e.button === 0) this.hooks()?.open(this.url); };
    el.oncontextmenu = (e) => openMenu(e, [{ label: 'Open in the browser', run: () => this.hooks()?.open(this.url) },
      { label: 'Copy address', run: () => void navigator.clipboard?.writeText(this.url) },
      { label: 'Write above it', run: () => lineAbove(view, view.posAtDOM(el)) }, { label: 'Edit as text', run: () => editText(view, view.posAtDOM(el)) }, { label: 'Take it out of this page', run: () => takeOut(view, view.posAtDOM(el)) }]);
    return el;
  }
  ignoreEvent() { return true; }
}
const blockLine = (text: string) => embedLine(text) ?? cardLine(text);

const hide = Decoration.replace({});
const dot = Decoration.replace({ widget: new Dot() });
const rule = Decoration.replace({ widget: new Rule() });
const box = { on: Decoration.replace({ widget: new Box(true) }), off: Decoration.replace({ widget: new Box(false) }) };
const doneLine = Decoration.line({ class: 'cw-done' }), quoteLine = Decoration.line({ class: 'cw-quote' });
const lit = Decoration.mark({ class: 'cw-lit' });
const INLINE = new Set(['StrongEmphasis', 'Emphasis', 'Strikethrough', 'InlineCode', 'Link']);
function inCode(state: EditorState, pos: number): boolean {
  for (let n: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1); n; n = n.parent) if (/^(FencedCode|CodeBlock|InlineCode|CodeText)$/.test(n.name)) return true;
  return false;
}

function build(view: EditorView): { deco: DecorationSet; atoms: DecorationSet } {
  const { state } = view, out: Range<Decoration>[] = [], atoms: Range<Decoration>[] = [];
  const sel = state.selection.ranges;
  const touched = (a: number, b: number) => view.hasFocus && sel.some((r) => r.from <= b && r.to >= a);
  const put = (d: Decoration, a: number, b: number, atom = false) => { if (b > a) { out.push(d.range(a, b)); if (atom) atoms.push(d.range(a, b)); } };
  const seen = new Set<number>();
  for (const { from, to } of view.visibleRanges) {
    syntaxTree(state).iterate({
      from, to,
      enter: (n) => {
        if (n.name === 'FencedCode' || n.name === 'CodeBlock' || n.name === 'Table' || n.name === 'HTMLBlock') return false;
        if (n.name === 'HorizontalRule' && !touched(n.from, n.to)) { put(rule, n.from, n.to); return false; }
        if (!INLINE.has(n.name) || touched(n.from, n.to)) return;
        if (n.name === 'Link') {
          const marks = n.node.getChildren('LinkMark');
          if (marks.length < 3 || !n.node.getChild('URL')) return; // [[page]] links are done below; [ref] links stay as typed
          put(hide, marks[0].from, marks[0].to); put(hide, marks[1].from, n.to);
          return;
        }
        for (const k of ['EmphasisMark', 'StrikethroughMark', 'CodeMark']) for (const m of n.node.getChildren(k)) put(hide, m.from, m.to);
        return;
      },
    });
    for (let pos = from; pos <= to;) {
      const line = state.doc.lineAt(pos);
      pos = line.to + 1;
      if (seen.has(line.from)) continue;
      seen.add(line.from);
      if (!line.length || inCode(state, line.from)) continue;
      const p = linePrefix(line.text);
      if (p) {
        const a = line.from + p.from, b = line.from + p.to;
        if (p.kind === 'task') { put(p.done ? box.on : box.off, a, b, true); if (p.done) out.push(doneLine.range(line.from)); }
        else if (p.kind === 'bullet') put(dot, a, b, true);
        else { put(hide, a, b, true); if (p.kind === 'quote') out.push(quoteLine.range(line.from)); }
      }
      // ==highlight==, [[page|words]] and colored words, which markdown itself doesn't know about.
      const t = line.text;
      if (t.includes('==')) for (const m of t.matchAll(/==(?=\S)([^=]+?)==/g)) {
        const a = line.from + m.index!, b = a + m[0].length;
        if (inCode(state, a)) continue;
        out.push(lit.range(a, b));
        if (!touched(a, b)) { put(hide, a, a + 2); put(hide, b - 2, b); }
      }
      if (t.includes('[[')) for (const m of t.matchAll(/(!?)\[\[([^\[\]|]+)(\|[^\[\]]*)?\]\]/g)) {
        const a = line.from + m.index!, b = a + m[0].length;
        if (m[1] || touched(a, b) || inCode(state, a)) continue;
        put(hide, a, a + 2 + (m[3] && m[3].length > 1 ? m[2].length + 1 : 0)); put(hide, b - 2 - (m[3] === '|' ? 1 : 0), b);
      }
      if (t.includes('<span')) for (const m of t.matchAll(/<span style="color:\s*(#[0-9a-fA-F]{3,8})">(.*?)<\/span>/g)) {
        const a = line.from + m.index!, b = a + m[0].length, inA = a + m[0].indexOf('>') + 1, inB = b - 7;
        if (touched(a, b) || inB <= inA) continue;
        put(hide, a, inA); out.push(Decoration.mark({ attributes: { style: `color:${m[1]}` } }).range(inA, inB)); put(hide, inB, b);
      }
    }
  }
  return { deco: Decoration.set(out, true), atoms: Decoration.set(atoms, true) };
}

const marks = ViewPlugin.fromClass(class {
  decorations: DecorationSet; atoms: DecorationSet;
  constructor(view: EditorView) { const b = build(view); this.decorations = b.deco; this.atoms = b.atoms; }
  update(u: ViewUpdate) {
    if (u.docChanged || u.viewportChanged || u.selectionSet || u.focusChanged || syntaxTree(u.state) !== syntaxTree(u.startState)) { const b = build(u.view); this.decorations = b.deco; this.atoms = b.atoms; }
  }
}, { decorations: (v) => v.decorations, provide: (p) => EditorView.atomicRanges.of((v) => v.plugin(p)?.atoms ?? RangeSet.empty) });

// ---- Whole blocks: tables, and pictures / boards / tables of pages. They stay drawn wherever the cursor is; "Edit as text" on a
// right-click opens one until the cursor leaves it. A block that replaces whole lines has to come from a state field.
const hooksOf = Facet.define<() => MediaHooks | undefined, () => MediaHooks | undefined>({ combine: (l) => l[0] ?? (() => undefined) });
const asText = StateEffect.define<number>();
const opened = StateField.define<{ from: number; to: number } | null>({
  create: () => null,
  update: (v, tr) => {
    for (const e of tr.effects) if (e.is(asText)) { const b = blockAt(tr.startState, e.value); if (b) return b; }
    if (tr.isUserEvent('input.newtable') || tr.isUserEvent('input.newblock')) return null; // from the / menu: drawn right away
    // A table or picture being typed by hand stays text until the cursor leaves it, so it never changes shape mid-word.
    const r0 = tr.state.selection.main;
    if (tr.docChanged && r0.empty && tr.isUserEvent('input.type') && !blockAt(tr.startState, tr.startState.selection.main.head)) {
      const d = tr.state.doc; let a = d.lineAt(r0.head), b = a;
      const joins = (n: number) => n >= 1 && n <= d.lines && d.line(n).length > 0 && !blockLine(d.line(n).text);
      if (a.length && !blockLine(a.text)) { while (joins(a.number - 1)) a = d.line(a.number - 1); while (joins(b.number + 1)) b = d.line(b.number + 1); }
      return { from: a.from, to: b.to };
    }
    if (!v) return v;
    const from = tr.changes.mapPos(v.from, -1), to = tr.changes.mapPos(v.to, 1), r = tr.state.selection.main;
    return r.to < from || r.from > to ? null : { from, to };
  },
});
function blocks(state: EditorState): DecorationSet {
  const out: Range<Decoration>[] = [], o = state.field(opened), hooks = state.facet(hooksOf);
  const shut = (a: number, b: number) => !o || b < o.from || a > o.to;
  syntaxTree(state).iterate({ enter: (n) => {
    if (n.name === 'Table') {
      const a = state.doc.lineAt(n.from).from, b = state.doc.lineAt(n.to).to;
      if (shut(a, b)) out.push(Decoration.replace({ widget: new Grid(state.sliceDoc(a, b)), block: true }).range(a, b));
      return false;
    }
    return n.name === 'Document'; // tables sit at the top level; nothing deeper needs a look
  } });
  let at = 0;
  for (const text of state.doc.iterLines()) {
    const a = at, b = at + text.length; at = b + 1;
    const target = text.includes('![') ? embedLine(text) : null;
    if (target && shut(a, b) && !inCode(state, a)) out.push(Decoration.replace({ widget: new Embed(target, hooks), block: true }).range(a, b));
    else if (!target && text.includes('://') && hooks()?.card && shut(a, b) && !inCode(state, a)) {
      const url = cardLine(text);
      if (url) out.push(Decoration.replace({ widget: new LinkCard(url, hooks), block: true }).range(a, b));
    }
  }
  return Decoration.set(out, true);
}
const blockField = StateField.define<DecorationSet>({
  create: blocks,
  update: (v, tr) => (tr.isUserEvent('input.newtable') && tr.changes.iterChangedRanges((_a, _b, from) => { next = { at: tr.state.doc.lineAt(from).length ? tr.state.doc.lineAt(from).from : tr.state.doc.lineAt(Math.min(from + 1, tr.state.doc.length)).from, r: 0, c: 0, t: Date.now() }; }), tr.docChanged || tr.state.field(opened) !== tr.startState.field(opened, false) || syntaxTree(tr.state) !== syntaxTree(tr.startState) ? blocks(tr.state) : v),
  provide: (f) => [EditorView.decorations.from(f), EditorView.atomicRanges.of((v) => v.state.field(f, false) ?? RangeSet.empty)],
});
/** The drawn block a position is in or at the edge of. */
function blockAt(state: EditorState, pos: number): { from: number; to: number } | null {
  let hit: { from: number; to: number } | null = null;
  state.field(blockField, false)?.between(pos, pos, (from, to) => { hit = { from, to }; return false; });
  return hit;
}
const editText = (view: EditorView, pos: number) => { view.dispatch({ effects: asText.of(pos), selection: EditorSelection.cursor(pos) }); view.focus(); };
const lineAbove = (view: EditorView, pos: number) => { view.dispatch({ changes: { from: pos, insert: '\n' }, selection: EditorSelection.cursor(pos), userEvent: 'input' }); view.focus(); };
const takeOut = (view: EditorView, pos: number) => { const b = blockAt(view.state, pos); if (b) view.dispatch({ changes: { from: b.from, to: Math.min(b.to + 1, view.state.doc.length) }, userEvent: 'delete' }); view.focus(); };
/** Backspace just after a block: an empty line goes first, then a picture or board; a table only goes from its right-click menu. Words never join onto it. */
const blockKeys = Prec.highest(keymap.of([{ key: 'Backspace', run: (view) => {
  const r = view.state.selection.main;
  if (!r.empty) return false;
  const line = view.state.doc.lineAt(r.head), here = blockAt(view.state, r.head);
  if (here) { if (r.head === here.to && blockLine(view.state.sliceDoc(here.from, here.to))) takeOut(view, here.to); return r.head !== here.from; }
  if (r.head !== line.from || line.from === 0) return false;
  const up = blockAt(view.state, line.from - 1);
  if (!up) return false;
  if (!line.length) view.dispatch({ changes: { from: line.from - 1, to: line.from }, selection: { anchor: line.from - 1 }, userEvent: 'delete' });
  return true;
} }]));

/** The cursor never rests in front of a hidden line mark, so a typed letter can't land before the "# ". Left from the first word goes up a line. */
const keepOut = EditorState.transactionFilter.of((tr) => {
  if (!tr.selection || tr.docChanged || !tr.selection.main.empty || tr.selection.ranges.length > 1) return tr;
  const head = tr.selection.main.head, line = tr.state.doc.lineAt(head), p = linePrefix(line.text);
  if (!p || head >= line.from + p.to || inCode(tr.state, line.from)) return tr;
  const start = line.from + p.to;
  const left = tr.startState.selection.main.head === start && tr.startState.selection.main.empty;
  return [tr, { selection: EditorSelection.cursor(left && line.from > 0 ? line.from - 1 : start), sequential: true }];
});

/** "[] " or "[ ] " at the start of a line makes a box to tick; "---" makes a divider. */
const boxes = EditorView.inputHandler.of((view, from, to, text) => {
  if (from !== to) return false;
  const line = view.state.doc.lineAt(from);
  // Words typed at the edge of a drawn block get a line of their own, before or after it.
  const edge = blockAt(view.state, from);
  if (edge) {
    const after = from !== edge.from;
    view.dispatch({ changes: { from: after ? edge.to : edge.from, insert: after ? `\n${text}` : `${text}\n` }, selection: { anchor: after ? edge.to + 1 + text.length : edge.from + text.length }, userEvent: 'input.type' });
    return true;
  }
  // "---" right under a line of words would turn those words into a heading. The owner means a divider, so it gets its own spot.
  if (text === '-' && line.text === '--' && line.number > 1 && view.state.doc.line(line.number - 1).text.trim() && !inCode(view.state, line.from)) {
    view.dispatch({ changes: { from: line.from, to: line.to, insert: '\n---' }, selection: { anchor: line.from + 4 }, userEvent: 'input.type' });
    return true;
  }
  // Words typed right under a table would become another row of it: leave an empty line between.
  if (!line.length && text !== '|' && line.number > 1) {
    const up = view.state.doc.line(line.number - 1);
    for (let n: SyntaxNode | null = up.length ? syntaxTree(view.state).resolveInner(up.from, 1) : null; n; n = n.parent) if (n.name === 'Table') {
      view.dispatch({ changes: { from, insert: `\n${text}` }, selection: { anchor: from + 1 + text.length }, userEvent: 'input.type' });
      return true;
    }
  }
  if (text !== ' ') return false;
  if (!/^\s*\[ ?\]$/.test(view.state.sliceDoc(line.from, from)) || inCode(view.state, line.from)) return false;
  const a = line.from + /^\s*/.exec(line.text)![0].length;
  view.dispatch({ changes: { from: a, to: from, insert: '- [ ] ' }, selection: { anchor: a + 6 }, userEvent: 'input.type' });
  return true;
});
/** Enter on an empty quote line leaves the quote (lists already do this). */
const leaveQuote = Prec.highest(keymap.of([{ key: 'Enter', run: (view) => {
  const r = view.state.selection.main, line = view.state.doc.lineAt(r.head), p = linePrefix(line.text);
  if (!r.empty || p?.kind !== 'quote' || line.text.trim().replace(/[> ]/g, '')) return false;
  // An empty line has to stay between the quote and what comes next, or markdown still counts it as part of the quote.
  view.dispatch({ changes: { from: line.from, to: line.to, insert: '\n' }, selection: { anchor: line.from + 1 }, userEvent: 'input' });
  return true;
} }]));

export const cleanWriting = (hooks: () => MediaHooks | undefined): Extension => [hooksOf.of(hooks), marks, opened, blockField, keepOut, blockKeys, boxes, leaveQuote];
