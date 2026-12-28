// Columns in documents (.ddoc; Dec 18, 2026, the owner: "docs only" — markdown pages have no columns, so Obsidian couldn't show them).
// A `columns` block holds 2 or 3 `column`s side by side, each with its own paragraphs, lists, pictures or tables.
// On screen and on paper it is a CSS grid ("Columns" in app.css); in Word it is a table with no borders (docx.ts).
import { Node, mergeAttributes } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';

export const Column = Node.create({
  name: 'column',
  content: 'block+',
  isolating: true,
  defining: true,
  parseHTML: () => [{ tag: 'div[data-type="column"]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'column', class: 'doccol' }), 0],
});

export const Columns = Node.create({
  name: 'columns',
  group: 'block',
  content: 'column{2,3}',
  isolating: true,
  parseHTML: () => [{ tag: 'div[data-type="columns"]' }],
  renderHTML: ({ node, HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'columns', 'data-n': String(node.childCount), class: 'doccols' }), 0],
  addCommands() {
    return {
      setColumns: (n: number) => ({ state, dispatch }) => setColumns(state, n, dispatch),
      unsetColumns: () => ({ state, dispatch }) => unsetColumns(state, dispatch),
    };
  },
});

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    columns: { setColumns: (n: number) => ReturnType; unsetColumns: () => ReturnType };
  }
}

/** The columns block around the cursor: its position and node. */
export function columnsAt(state: EditorState): { pos: number; node: PMNode } | null {
  const $p = state.selection.$from;
  for (let d = $p.depth; d > 0; d--) if ($p.node(d).type.name === 'columns') return { pos: $p.before(d), node: $p.node(d) };
  return null;
}

/** Puts the picked top-level blocks into the first column (the others start empty), or changes how many columns there are. */
function setColumns(state: EditorState, n: number, dispatch?: (tr: Transaction) => void): boolean {
  const { schema } = state;
  const count = Math.max(2, Math.min(3, n));
  const empty = () => schema.nodes.column.create(null, schema.nodes.paragraph.create());
  const tr = state.tr;
  const here = columnsAt(state);
  if (here) {
    const kids: PMNode[] = [];
    here.node.forEach((c) => kids.push(c));
    if (kids.length === count) return false;
    // Change only the columns at the end, so the cursor stays where it was.
    const end = here.pos + here.node.nodeSize - 1; // just inside the columns' closing edge
    if (kids.length < count) tr.insert(end, Array.from({ length: count - kids.length }, empty));
    else {
      // Fewer columns: what was in the dropped ones goes to the end of the last one kept.
      let from = here.pos + 1;
      for (let i = 0; i < count - 1; i++) from += kids[i].nodeSize;
      const rest: PMNode[] = [];
      for (const k of kids.slice(count - 1)) k.forEach((b) => rest.push(b));
      tr.replaceWith(from, end, schema.nodes.column.create(null, rest));
      // The last kept column starts with what it had, so a cursor in it keeps its place; one in a dropped column goes to its start.
      const head = state.selection.head;
      const at = head > from && head < from + kids[count - 1].nodeSize ? head : head > from ? from + 1 : -1;
      if (at >= 0) tr.setSelection(TextSelection.near(tr.doc.resolve(at)));
    }
    if (dispatch) dispatch(tr.scrollIntoView());
    return true;
  }
  const { $from, $to } = state.selection;
  if ($from.depth < 1) return false;
  const start = $from.before(1), end = $to.depth >= 1 ? $to.after(1) : $from.after(1);
  const inside: PMNode[] = [];
  state.doc.nodesBetween(start, end, (node, pos) => { if (pos >= start && pos < end) inside.push(node); return false; });
  // Never wrap the footnotes list (it stays the doc's last block) or a table of contents.
  const blocks = inside.filter((b) => b.type.name !== 'footnotes');
  if (!blocks.length || blocks.length !== inside.length) return false;
  const first = schema.nodes.column.create(null, blocks);
  const made = schema.nodes.columns.create(null, [first, ...Array.from({ length: count - 1 }, empty)]);
  tr.replaceWith(start, end, made);
  // The cursor goes back into the first column, at the end of what was moved in.
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(start + 1 + first.nodeSize - 1, tr.doc.content.size)), -1));
  if (dispatch) dispatch(tr.scrollIntoView());
  return true;
}

/** Back to one column: everything in the columns, left to right, one after the other. */
function unsetColumns(state: EditorState, dispatch?: (tr: Transaction) => void): boolean {
  const here = columnsAt(state);
  if (!here) return false;
  const all: PMNode[] = [];
  here.node.forEach((c) => c.forEach((b) => { if (!(b.type.name === 'paragraph' && b.content.size === 0 && c.childCount === 1)) all.push(b); }));
  if (!all.length) all.push(state.schema.nodes.paragraph.create());
  const tr = state.tr.replaceWith(here.pos, here.pos + here.node.nodeSize, all);
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(here.pos + 1, tr.doc.content.size))));
  if (dispatch) dispatch(tr.scrollIntoView());
  return true;
}
