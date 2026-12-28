// Grammar inside docs (TipTap / ProseMirror). The doc is read as plain text, one paragraph per block, with a map
// back to positions in the doc, so underlines and fixes land on the right words and formatting stays put.
import type { Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { closeHistory } from '@tiptap/pm/history';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { ENDS_WORD, WORD_BEFORE, autocorrectOn, fixFor } from './autocorrect';
import { openCard, register, schedule, setActive, unregister, type Adapter, type Target, type UiFinding } from './controller';
import type { TextEdit } from './engine';
import './grammar.css';

/** A run of text: `len` characters starting at text offset `t`, sitting at doc position `p`, in block number `b`. */
interface Seg { t: number; p: number; len: number; b: number }
/** soft: where list items and table cells begin (a small first letter is fine there). */
interface TextMap { text: string; segs: Seg[]; doc: PMNode; soft: number[] }

/** The doc as plain text. Code blocks are skipped; pictures and other inline objects become a placeholder. */
export function project(doc: PMNode, from = 0, to = doc.content.size): TextMap {
  let text = '';
  const segs: Seg[] = [];
  const soft: number[] = [];
  let block = 0;
  doc.nodesBetween(from, to, (node, pos, parent) => {
    if (!node.isTextblock) return true;
    if (node.type.spec.code) return false;
    if (text) text += '\n\n';
    block++;
    if (parent && /^(?:listItem|taskItem|tableCell|tableHeader)$/.test(parent.type.name)) soft.push(text.length);
    node.forEach((child, offset) => {
      const p = pos + 1 + offset;
      if (child.isText && child.text) {
        const a = Math.max(p, from), b = Math.min(p + child.text.length, to);
        if (b <= a) return;
        // Inline code is not prose: it goes in as a placeholder so nothing in it is checked or changed.
        if (child.marks.some((m) => m.type.name === 'code')) { text += '￼'; return; }
        segs.push({ t: text.length, p: a, len: b - a, b: block });
        text += child.text.slice(a - p, b - p);
      } else if (p >= from && p < to) {
        text += child.type.name === 'hardBreak' ? '\n' : '￼';
      }
    });
    return false;
  });
  return { text, segs, doc, soft };
}

/** Doc positions for a stretch of the text, or null when it isn't inside one run of words in one block. */
function locate(map: TextMap, start: number, end: number): { from: number; to: number } | null {
  let a: Seg | undefined, b: Seg | undefined;
  for (const s of map.segs) {
    if (!a && start >= s.t && start < s.t + s.len) a = s;
    if (end > s.t && end <= s.t + s.len) { b = s; break; }
  }
  if (!a || !b || a.b !== b.b) return null;
  return { from: a.p + (start - a.t), to: b.p + (end - b.t) };
}

const key = new PluginKey<DecorationSet>('drift-grammar');
type Meta = { set: Decoration[] } | { keep: Set<string> };

function rangeOf(view: EditorView, id: string): { from: number; to: number } | null {
  const found = key.getState(view.state)?.find(undefined, undefined, (spec) => spec.id === id)[0];
  return found ? { from: found.from, to: found.to } : null;
}

function applyEdits(view: EditorView, map: TextMap, edits: TextEdit[]): boolean {
  if (view.state.doc !== map.doc) return false;
  const tr = view.state.tr;
  for (const e of [...edits].sort((x, y) => y.start - x.start)) {
    // A pure insert sits at one spot; give locate one character to hold on to.
    if (e.start === e.end) {
      const before = locate(map, e.start - 1, e.end);
      const at = before ? before.to : locate(map, e.start, e.start + 1)?.from;
      if (at !== undefined && e.text) tr.insertText(e.text, at, at);
      continue;
    }
    const r = locate(map, e.start, e.end);
    if (!r) continue;
    if (e.text) tr.insertText(e.text, r.from, r.to); else tr.delete(r.from, r.to);
  }
  if (!tr.docChanged) return false;
  view.dispatch(tr);
  view.focus();
  return true;
}

/** Turns Grammar on for one doc editor. Returns the function that turns it off again. */
export function attachGrammar(editor: Editor, docKey: () => string): () => void {
  let adapter: Adapter | null = null;
  const plugin = new Plugin<DecorationSet>({
    key,
    state: {
      init: () => DecorationSet.empty,
      apply(tr, set) {
        set = set.map(tr.mapping, tr.doc);
        const meta = tr.getMeta(key) as Meta | undefined;
        if (meta && 'set' in meta) return DecorationSet.create(tr.doc, meta.set);
        if (meta && 'keep' in meta) return set.remove(set.find(undefined, undefined, (spec) => !meta.keep.has(spec.id)));
        return set;
      },
    },
    props: {
      decorations: (state) => key.getState(state),
      handleClick(view, _pos, event) {
        const id = (event.target as HTMLElement).closest?.('.gr-mark[data-gr]')?.getAttribute('data-gr');
        if (id && adapter && view.state.selection.empty) openCard(adapter, id);
        return false;
      },
      handleDOMEvents: { focus: () => { if (adapter) setActive(adapter); return false; } },
      // Fix common typos as you type: when a word is finished, swap a known slip for the right word, as its own undo step.
      handleTextInput(view, from, to, text) {
        if (from !== to || !ENDS_WORD.test(text) || !autocorrectOn()) return false;
        const $from = view.state.doc.resolve(from);
        if ($from.parent.type.spec.code || $from.marks().some((m) => m.type.name === 'code')) return false;
        const word = WORD_BEFORE.exec($from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc'))?.[0];
        const fix = word ? fixFor(word, text) : null;
        if (!word || !fix) return false;
        view.dispatch(view.state.tr.insertText(text, from));
        view.dispatch(closeHistory(view.state.tr).insertText(fix, from - word.length, from));
        return true;
      },
    },
    view(view) {
      const a: Adapter = {
        key: docKey,
        kind: () => 'doc',
        snapshot: () => { const map = project(view.state.doc); return { text: map.text, map, soft: map.soft }; },
        show(findings: UiFinding[], m) {
          const map = m as TextMap | undefined;
          if (!map || map.doc !== view.state.doc) return;
          const set: Decoration[] = [];
          for (const f of findings) {
            const r = locate(map, f.start, f.end) ?? locate(map, f.start, Math.min(f.end, f.start + 1));
            if (!r) continue;
            set.push(Decoration.inline(r.from, r.to, { class: f.tags.includes('document') ? 'gr-doc' : `gr-mark gr-${f.category}`, 'data-gr': f.id }, { id: f.id }));
          }
          view.dispatch(view.state.tr.setMeta(key, { set } satisfies Meta).setMeta('addToHistory', false));
        },
        prune: (keep) => view.dispatch(view.state.tr.setMeta(key, { keep } satisfies Meta).setMeta('addToHistory', false)),
        range: (id) => rangeOf(view, id),
        textAt: (from, to) => view.state.doc.textBetween(Math.max(0, from), Math.min(view.state.doc.content.size, to), '\n', '￼'),
        rect(id) {
          const r = rangeOf(view, id);
          if (!r) return null;
          const s = view.coordsAtPos(r.from, 1), e = view.coordsAtPos(r.to, -1);
          return s.top === e.top ? { left: s.left, top: s.top, right: e.right, bottom: e.bottom } : { left: s.left, top: s.top, right: s.left + 40, bottom: s.bottom };
        },
        replace(from, to, text) {
          const tr = view.state.tr;
          if (text) tr.insertText(text, from, to); else tr.delete(from, to);
          view.dispatch(tr);
          view.focus();
        },
        reveal(id) {
          const r = rangeOf(view, id);
          if (r) view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, r.from)).scrollIntoView());
        },
        target(): Target {
          const { from, to, empty } = view.state.selection;
          const map = empty ? project(view.state.doc) : project(view.state.doc, from, to);
          return { text: map.text, scope: empty ? 'page' : 'selection', apply: (edits) => applyEdits(view, map, edits) };
        },
        replaceMany(list) {
          const tr = view.state.tr;
          for (const x of [...list].sort((p, q) => q.from - p.from)) { if (x.text) tr.insertText(x.text, x.from, x.to); else tr.delete(x.from, x.to); }
          view.dispatch(tr);
          view.focus();
        },
        caret: () => view.state.selection.head,
        hasFocus: () => view.hasFocus(),
      };
      adapter = a;
      register(a);
      return {
        update(v, prev) { if (prev.doc !== v.state.doc) schedule(a); },
        destroy() { unregister(a); adapter = null; },
      };
    },
  });
  editor.registerPlugin(plugin);
  return () => { if (!editor.isDestroyed) editor.unregisterPlugin(key); };
}
