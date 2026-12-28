/** Docs: the headings list (for the outline and the table of contents), the table of contents block, and footnotes.
 *
 *  Table of contents (`toc`): one block that draws itself from the doc's headings (1 to 3) and, in page view, the page each
 *  one is on. It keeps itself up to date; nothing to refresh. Click a row to go there. The file only stores an empty
 *  `<div data-type="toc">`; print and every export get the finished rows through `expandToc()` / `tocEntries()`.
 *
 *  Footnotes: a small number in the text (`footnoteRef`, numbered by CSS in the order they appear) and its note in the
 *  notes list at the end of the doc (`footnotes` > `footnoteItem`). One plugin keeps the two in step after every change:
 *  the list is always the last block, has one note per number in the same order, and goes away with the last number.
 *  Delete a number and its note goes too. In the Word file they are real footnotes (docx.ts). */
import { Node, mergeAttributes, type Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import type { PageInfo } from './docPages';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    toc: { insertToc: () => ReturnType };
  }
}

export interface Head { level: number; text: string; pos: number }

/** The doc's headings in order (levels 1 to `max`), skipping empty ones. */
export function headings(doc: PMNode, max = 6): Head[] {
  const out: Head[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === 'heading') {
      const text = node.textContent.trim();
      if (text && node.attrs.level <= max) out.push({ level: node.attrs.level as number, text, pos });
    }
    return !node.isTextblock && node.type.name !== 'footnotes';
  });
  return out;
}

/** Put the cursor in the block at `pos` and bring it to the top of the window. */
export function jumpTo(editor: Editor, pos: number) {
  // The editor must not scroll to the cursor on its own here: that jump lands a frame later and stops the smooth scroll halfway.
  editor.chain().focus(null, { scrollIntoView: false }).setTextSelection(Math.min(pos + 1, editor.state.doc.content.size)).run();
  const el = editor.view.nodeDOM(pos);
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  if (el instanceof HTMLElement) el.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
}

// ---- Table of contents ------------------------------------------------------------------------------------------------

export interface TocEntry { level: number; text: string; page: number }
const TOPS = new WeakMap<Element, number[]>(); // where each page starts, per editor (from docPages' `docpages` event)
const DRAWN = new WeakMap<HTMLElement, string>();

/** Headings 1 to 3 with the page each is on (0 = page view is off, so no page numbers). */
export function tocEntries(view: EditorView): (TocEntry & { pos: number })[] {
  const pm = view.dom as HTMLElement;
  const tops = TOPS.get(pm) ?? [];
  const paged = (pm.closest('[data-pages]') as HTMLElement | null)?.dataset.pages === 'on' && tops.length > 0;
  const r = pm.getBoundingClientRect();
  const k = r.width / (pm.offsetWidth || 1) || 1;
  const base = r.top + pm.clientTop * k;
  return headings(view.state.doc, 3).map((h) => {
    let page = 0;
    const el = paged ? view.nodeDOM(h.pos) : null;
    if (el instanceof HTMLElement) {
      const y = (el.getBoundingClientRect().top - base) / k;
      page = 1;
      for (let i = 1; i < tops.length; i++) if (tops[i] <= y + 1) page = i + 1;
    }
    return { ...h, page };
  });
}

function draw(view: EditorView, dom: HTMLElement) {
  const list = tocEntries(view);
  const sig = JSON.stringify(list.map((e) => [e.level, e.text, e.page]));
  if (DRAWN.get(dom) === sig) return;
  DRAWN.set(dom, sig);
  dom.textContent = '';
  const head = dom.appendChild(document.createElement('div'));
  head.className = 'toch';
  head.textContent = 'Contents';
  if (!list.length) {
    const hint = dom.appendChild(document.createElement('div'));
    hint.className = 'tocnone';
    hint.textContent = 'Headings 1 to 3 in this doc show here.';
    return;
  }
  const top = Math.min(...list.map((e) => e.level));
  list.forEach((e, i) => {
    const row = dom.appendChild(document.createElement('div'));
    row.className = `toce l${e.level - top + 1}`;
    row.dataset.i = String(i);
    row.appendChild(document.createElement('span')).textContent = e.text;
    row.appendChild(document.createElement('i'));
    if (e.page) row.appendChild(document.createElement('b')).textContent = String(e.page);
  });
}

/** The doc's HTML with every table of contents filled in (the file itself keeps them empty). For print and exports. */
export function expandToc(view: EditorView, html: string): string {
  const live = [...view.dom.querySelectorAll<HTMLElement>('.toc')];
  let n = 0;
  return html.replace(/<div data-type="toc"[^>]*><\/div>/g, (m) => {
    const dom = live[n++];
    if (!dom) return m;
    draw(view, dom);
    return `<div data-type="toc" class="toc">${dom.innerHTML}</div>`;
  });
}

export const Toc = Node.create({
  name: 'toc',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  /** Only filled in for the Word export (DocEditor's getJSON). Never saved. */
  addAttributes() {
    return { entries: { default: null, rendered: false } };
  },
  parseHTML: () => [{ tag: 'div[data-type="toc"]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'toc', class: 'toc' })],
  addCommands() {
    return { insertToc: () => ({ commands }) => commands.insertContent({ type: this.name }) };
  },
  addNodeView() {
    return ({ editor }) => {
      const dom = document.createElement('div');
      dom.className = 'toc';
      dom.dataset.type = 'toc';
      dom.contentEditable = 'false';
      const row = (ev: Event) => (ev.target instanceof Element ? ev.target.closest<HTMLElement>('.toce') : null);
      dom.addEventListener('click', (ev) => {
        const at = row(ev);
        const h = at ? headings(editor.state.doc, 3)[Number(at.dataset.i)] : null;
        if (h) { ev.preventDefault(); jumpTo(editor, h.pos); }
      });
      setTimeout(() => { if (!editor.isDestroyed) draw(editor.view, dom); }, 0);
      return { dom, ignoreMutation: () => true, stopEvent: (ev) => !!row(ev) };
    };
  },
  addProseMirrorPlugins() {
    return [new Plugin({
      key: new PluginKey('docToc'),
      view(view) {
        let timer = 0;
        const go = () => {
          timer = 0;
          if (!view.isDestroyed) view.dom.querySelectorAll<HTMLElement>('.toc').forEach((d) => draw(view, d));
        };
        const soon = (ms: number) => { if (timer) clearTimeout(timer); timer = window.setTimeout(go, ms); };
        const pages = (ev: Event) => { TOPS.set(view.dom, (ev as CustomEvent<PageInfo>).detail.tops); soon(0); };
        view.dom.addEventListener('docpages', pages);
        return {
          update(v, prev) { if (v.state.doc !== prev.doc) soon(250); },
          destroy() { view.dom.removeEventListener('docpages', pages); if (timer) clearTimeout(timer); },
        };
      },
    })];
  },
});

// ---- Footnotes --------------------------------------------------------------------------------------------------------

const FN_KEY = new PluginKey('docFootnotes');
const newId = () => Math.random().toString(36).slice(2, 10);
const inNote = (state: EditorState) => state.selection.$from.parent.type.name === 'footnoteItem';

/** The small number in the text. */
export const FootnoteRef = Node.create({
  name: 'footnoteRef',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return { id: { default: '', parseHTML: (el) => el.getAttribute('data-fn') ?? '', renderHTML: (a) => ({ 'data-fn': a.id as string }) } };
  },
  parseHTML: () => [{ tag: 'span[data-fn]', priority: 60 }],
  renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { class: 'fnref' })],
});

/** One note. Plain text with bold, italic, links; Enter makes a new line inside the note. */
export const FootnoteItem = Node.create({
  name: 'footnoteItem',
  content: '(text | hardBreak)*',
  defining: true,
  isolating: true,
  addAttributes() {
    return { id: { default: '', parseHTML: (el) => el.getAttribute('data-fn') ?? '', renderHTML: (a) => ({ 'data-fn': a.id as string }) } };
  },
  parseHTML: () => [{ tag: 'li[data-fn]', priority: 60 }],
  renderHTML: ({ HTMLAttributes }) => ['li', HTMLAttributes, 0],
  addKeyboardShortcuts() {
    const edge = (end: boolean) => () => {
      const { selection } = this.editor.state;
      const { $from } = selection;
      // Backspace at the start or Delete at the end would glue two notes together. To remove a note, delete its number.
      return inNote(this.editor.state) && selection.empty && $from.parentOffset === (end ? $from.parent.content.size : 0);
    };
    return {
      Enter: () => inNote(this.editor.state) && this.editor.commands.setHardBreak(),
      Backspace: edge(false),
      Delete: edge(true),
      // Esc in a note goes back to its number in the text.
      Escape: () => {
        if (!inNote(this.editor.state)) return false;
        const id = this.editor.state.selection.$from.parent.attrs.id as string;
        let at = -1;
        this.editor.state.doc.descendants((n, pos) => { if (at < 0 && n.type.name === 'footnoteRef' && n.attrs.id === id) at = pos; return at < 0; });
        return at >= 0 && this.editor.chain().setTextSelection(at + 1).scrollIntoView().run();
      },
    };
  },
});

/** Put the cursor at the end of the note with this id. */
function focusNote(editor: Editor, id: string): boolean {
  let at = -1;
  editor.state.doc.descendants((n, pos) => { if (at < 0 && n.type.name === 'footnoteItem' && n.attrs.id === id) at = pos + 1 + n.content.size; return at < 0; });
  return at >= 0 && editor.chain().focus().setTextSelection(at).scrollIntoView().run();
}

/** Add a footnote where the cursor is: the number goes in the text, the cursor goes to the new note at the end of the doc. */
export function insertFootnote(editor: Editor): boolean {
  if (inNote(editor.state)) return false;
  const id = newId();
  // The plugin below adds the note to the list in the same step, so one undo takes both away.
  if (!editor.chain().focus().insertContent({ type: 'footnoteRef', attrs: { id } }).run()) return false;
  return focusNote(editor, id);
}

/** The notes list at the end of the doc. */
export const Footnotes = Node.create({
  name: 'footnotes',
  group: 'block',
  content: 'footnoteItem+',
  isolating: true,
  defining: true,
  selectable: false,
  draggable: false,
  parseHTML: () => [{ tag: 'ol[data-type="footnotes"]', priority: 60 }],
  renderHTML: ({ HTMLAttributes }) => ['ol', mergeAttributes(HTMLAttributes, { 'data-type': 'footnotes', class: 'fnlist' }), 0],
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [new Plugin({
      key: FN_KEY,
      props: {
        handleClickOn(_view, _pos, node, _nodePos, _ev, direct) {
          return direct && node.type.name === 'footnoteRef' && focusNote(editor, node.attrs.id as string);
        },
      },
      // Keeps the numbers in the text and the notes list in step.
      appendTransaction(trs, _old, state) {
        if (!trs.some((t) => t.docChanged) || trs.some((t) => t.getMeta(FN_KEY) || t.getMeta('y-sync$'))) return null;
        const { doc, schema } = state;
        const refs: { id: string; pos: number; fresh: boolean }[] = [];
        const boxes: { pos: number; node: PMNode }[] = [];
        const notes = new Map<string, PMNode>();
        const seen = new Set<string>();
        doc.descendants((node, pos) => {
          const name = node.type.name;
          if (name === 'footnoteRef') {
            // A copied number (same id twice) or one with no id gets its own, empty note.
            const id = node.attrs.id as string;
            const fresh = !id || seen.has(id);
            const use = fresh ? newId() : id;
            seen.add(use);
            refs.push({ id: use, pos, fresh });
            return false;
          }
          if (name === 'footnotes') {
            boxes.push({ pos, node });
            node.forEach((it) => { if (!notes.has(it.attrs.id as string)) notes.set(it.attrs.id as string, it); });
            return false;
          }
          return true;
        });
        const want = refs.map((x) => x.id);
        const box = boxes[0];
        const have: string[] = [];
        box?.node.forEach((it) => have.push(it.attrs.id as string));
        // Right above the list there has to be somewhere to type (after a table or a picture there would be no way back in).
        const stuck = (n: PMNode | null) => !n || n.isAtom || n.type.name === 'table';
        const fine = !refs.some((x) => x.fresh) && (want.length
          ? boxes.length === 1 && box.pos + box.node.nodeSize === doc.content.size && have.join() === want.join() && !stuck(doc.childCount > 1 ? doc.child(doc.childCount - 2) : null)
          : boxes.length === 0);
        if (fine) return null;

        const tr = state.tr.setMeta(FN_KEY, true);
        for (const x of refs) if (x.fresh) tr.setNodeMarkup(x.pos, null, { id: x.id });
        for (const b of [...boxes].reverse()) tr.delete(b.pos, b.pos + b.node.nodeSize);
        if (stuck(tr.doc.lastChild)) tr.insert(tr.doc.content.size, schema.nodes.paragraph.create());
        if (want.length) {
          const item = schema.nodes.footnoteItem;
          tr.insert(tr.doc.content.size, schema.nodes.footnotes.create(null, want.map((id) => {
            const old = notes.get(id);
            return old && old.attrs.id === id ? old : item.create({ id });
          })));
        }
        return tr;
      },
    })];
  },
});
