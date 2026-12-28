// Small tools for documents: line spacing for the paragraphs you picked, change case (Shift+F3), and the format painter.
import { Extension, type Editor } from '@tiptap/core';
import type { Mark, Node as PMNode } from '@tiptap/pm/model';
import { Plugin } from '@tiptap/pm/state';

declare module '@tiptap/core' { interface Commands<ReturnType> { paraLine: { setParaLine: (line: number | null) => ReturnType } } }
export const LINES = [1, 1.15, 1.25, 1.5, 2, 2.5, 3];
const BLOCKS = ['paragraph', 'heading'];
/** The blocks of text the selection touches. */
function picked(editor: Editor): { node: PMNode; pos: number }[] {
  const out: { node: PMNode; pos: number }[] = [], { from, to } = editor.state.selection;
  editor.state.doc.nodesBetween(from, to, (node, pos) => { if (BLOCKS.includes(node.type.name)) { out.push({ node, pos }); return false; } return true; });
  return out;
}

export const ParaLine = Extension.create({
  name: 'paraLine',
  addGlobalAttributes: () => [{ types: BLOCKS, attributes: { line: {
    default: null,
    parseHTML: (el) => { const n = Number(el.getAttribute('data-line')); return n >= 0.5 && n <= 6 ? n : null; },
    renderHTML: (a) => (a.line ? { 'data-line': a.line, style: `line-height: ${a.line}` } : {}),
  } } }],
  addCommands: () => ({ setParaLine: (line) => ({ tr, dispatch, editor }) => {
    const l = picked(editor).filter((x) => x.node.attrs.line !== line);
    if (dispatch) for (const { node, pos } of l) tr.setNodeMarkup(pos, undefined, { ...node.attrs, line });
    return l.length > 0;
  } }),
  addKeyboardShortcuts() { return { 'Shift-F3': () => cycleCase(this.editor) }; },
  addProseMirrorPlugins() { return [painter(this.editor)]; },
});

// ---- Change case ------------------------------------------------------------------------------------------------------------
export type Case = 'upper' | 'lower' | 'title' | 'sentence';
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'if', 'in', 'of', 'on', 'or', 'the', 'to', 'up', 'via', 'with']);
/** Same length as the text that goes in, letter for letter (one that would become two, like ß, stays), so bold and links keep their spots. */
export function caseOf(text: string, how: Case): string {
  const up = (c: string) => { const x = c.toLocaleUpperCase(); return x.length === c.length ? x : c; }, low = (c: string) => { const x = c.toLocaleLowerCase(); return x.length === c.length ? x : c; };
  if (how === 'upper' || how === 'lower') return [...text].map(how === 'upper' ? up : low).join('');
  let first = true;
  return text.replace(/[\p{L}\p{N}][\p{L}\p{N}'’]*|[.!?:]+(?=\s)/gu, (w) => {
    if (!/[\p{L}\p{N}]/u.test(w)) { if (how === 'title' || w !== ':') first = true; return w; }
    const l = [...w].map(low), cap = how === 'title' ? first || !SMALL.has(l.join('')) : first || l.join('') === 'i' || /^i['’]/.test(l.join(''));
    first = false; if (cap) l[0] = up(l[0]); return l.join('');
  });
}
export function changeCase(editor: Editor, how: Case): boolean {
  const { state } = editor, { from, to, empty } = state.selection, tr = state.tr;
  if (empty) return false;
  for (const { node, pos } of textblocks(state.doc, from, to)) {
    // Work on the block's picked text as one line, then put each piece back with its own look.
    const pieces: { at: number; text: string; marks: readonly Mark[] }[] = [];
    node.forEach((n, off) => { if (!n.isText) return; const a = Math.max(from, pos + 1 + off), b = Math.min(to, pos + 1 + off + n.nodeSize); if (a < b) pieces.push({ at: a, text: n.text!.slice(a - pos - 1 - off, b - pos - 1 - off), marks: n.marks }); });
    const all = pieces.map((x) => x.text).join(''), next = caseOf(all, how);
    if (next === all || next.length !== all.length) continue;
    let i = 0; for (const x of pieces) { const t = next.slice(i, (i += x.text.length)); if (t !== x.text) tr.replaceWith(x.at, x.at + x.text.length, state.schema.text(t, x.marks)); }
  }
  if (!tr.docChanged) return false;
  editor.view.dispatch(tr.setSelection(state.selection.map(tr.doc, tr.mapping))); return true;
}
function textblocks(doc: PMNode, from: number, to: number) { const out: { node: PMNode; pos: number }[] = []; doc.nodesBetween(from, to, (node, pos) => { if (node.isTextblock) { if (node.type.name !== 'codeBlock') out.push({ node, pos }); return false; } return true; }); return out; }
function cycleCase(editor: Editor): boolean {
  const { from, to, empty } = editor.state.selection; if (empty) return false;
  const t = editor.state.doc.textBetween(from, to, ' ');
  changeCase(editor, t === caseOf(t, 'upper') ? 'lower' : t === caseOf(t, 'lower') ? 'title' : 'upper');
  return true;
}

// ---- Format painter ---------------------------------------------------------------------------------------------------------
interface Brush { marks: readonly Mark[]; type: string; attrs: Record<string, unknown>; keep: boolean }
const brushes = new WeakMap<Editor, Brush>();
const CARRY = ['textAlign', 'line', 'indent', 'pstyle'], STAY = ['link', 'comment']; // a link or a comment belongs to its words
export const brushOn = (editor: Editor) => brushes.has(editor);
export function dropBrush(editor: Editor) { if (brushes.delete(editor)) { editor.view.dom.removeAttribute('data-brush'); editor.view.dispatch(editor.state.tr); } }
/** Take the look of the words at the cursor. `keep` = paint as often as you like, until Esc. */
export function takeBrush(editor: Editor, keep: boolean) {
  const { $from, empty, from } = editor.state.selection, b = $from.parent;
  const marks = (empty ? editor.state.storedMarks ?? $from.marks() : editor.state.doc.resolve(from + 1).marks()).filter((m) => !STAY.includes(m.type.name));
  brushes.set(editor, { marks, type: b.type.name, attrs: b.attrs, keep });
  editor.view.dom.setAttribute('data-brush', ''); editor.view.dispatch(editor.state.tr);
}
function paint(editor: Editor) {
  const brush = brushes.get(editor); if (!brush) return;
  const { state } = editor, { schema } = state; let { from, to } = state.selection;
  if (from === to) { // a click paints the word under it
    const $p = state.selection.$from, text = $p.parent.textBetween(0, $p.parent.content.size, undefined, ' '), at = $p.parentOffset;
    const a = /[\p{L}\p{N}'’_-]*$/u.exec(text.slice(0, at))![0].length, b = /^[\p{L}\p{N}'’_-]*/u.exec(text.slice(at))![0].length;
    from -= a; to += b; if (from === to) return;
  }
  const tr = state.tr;
  for (const m of Object.values(schema.marks)) if (!STAY.includes(m.name)) tr.removeMark(from, to, m);
  for (const m of brush.marks) tr.addMark(from, to, m);
  // Whole lines picked: the line's own look goes along too (heading, alignment, spacing).
  for (const { node, pos } of picked(editor)) if (from <= pos + 1 && to >= pos + node.nodeSize - 1 && node.content.size) {
    const type = BLOCKS.includes(brush.type) ? schema.nodes[brush.type] : node.type;
    tr.setNodeMarkup(pos, type, { ...node.attrs, ...(type.name === 'heading' ? { level: brush.attrs.level ?? node.attrs.level } : {}), ...Object.fromEntries(CARRY.filter((k) => k in brush.attrs).map((k) => [k, brush.attrs[k]])) });
  }
  if (tr.docChanged) editor.view.dispatch(tr);
  if (!brush.keep) dropBrush(editor);
}
const painter = (editor: Editor) => new Plugin({ props: { handleDOMEvents: {
  mouseup: () => { if (brushes.has(editor)) setTimeout(() => paint(editor), 0); return false; },
  keydown: (_v, e) => { if (e.key === 'Escape' && brushes.has(editor)) { dropBrush(editor); e.preventDefault(); return true; } return false; },
} } });
/** How many words are picked (0 = nothing). */
export function wordsPicked(editor: Editor): number {
  const { from, to, empty } = editor.state.selection;
  return empty ? 0 : editor.state.doc.textBetween(from, to, ' ', ' ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}
