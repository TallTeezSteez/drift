// Grammar inside CodeMirror (notes and text files): underlines that move with the text, a check a moment after
// typing stops, and a click on an underline opens its card.
import { isolateHistory } from '@codemirror/commands';
import { StateEffect, StateField, type Extension, type Range } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { ENDS_WORD, WORD_BEFORE, autocorrectOn, fixFor, inCode } from './autocorrect';
import { openCard, register, schedule, setActive, unregister, type Adapter, type UiFinding } from './controller';
import type { TextEdit } from './engine';
import './grammar.css';

const setMarks = StateEffect.define<UiFinding[]>();
const pruneMarks = StateEffect.define<Set<string>>();

const mark = (f: UiFinding) => Decoration.mark({
  class: f.tags.includes('document') ? 'gr-doc' : `gr-mark gr-${f.category}`,
  attributes: { 'data-gr': f.id },
  id: f.id,
});

const marksField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(set, tr) {
    set = set.map(tr.changes);
    for (const e of tr.effects) {
      if (e.is(setMarks)) {
        const len = tr.state.doc.length;
        const ranges: Range<Decoration>[] = [];
        for (const f of e.value) if (f.start < f.end && f.end <= len) ranges.push(mark(f).range(f.start, f.end));
        set = Decoration.set(ranges, true);
      } else if (e.is(pruneMarks)) {
        const keep = e.value;
        set = set.update({ filter: (_from, _to, deco) => keep.has(deco.spec.id) });
      }
    }
    return set;
  },
  provide: (f) => EditorView.decorations.from(f),
});

function rangeOf(view: EditorView, id: string): { from: number; to: number } | null {
  let hit: { from: number; to: number } | null = null;
  view.state.field(marksField).between(0, view.state.doc.length, (from, to, deco) => {
    if (deco.spec.id === id) { hit = { from, to }; return false; }
    return undefined;
  });
  return hit;
}

/** Small edits to a stretch of the note, as one undo step. */
function applyEdits(view: EditorView, base: number, source: string, edits: TextEdit[]): boolean {
  if (view.state.sliceDoc(base, base + source.length) !== source) return false;
  view.dispatch({ changes: edits.map((e) => ({ from: base + e.start, to: base + e.end, insert: e.text })), userEvent: 'input.grammar' });
  view.focus();
  return true;
}

/** opts tells the extension which file is showing (one editor is reused as you switch notes). */
export function grammarExtension(opts: () => { key: string; kind: 'md' | 'txt' }): Extension {
  const plugin = ViewPlugin.fromClass(class {
    adapter: Adapter;
    constructor(readonly view: EditorView) {
      const v = view;
      this.adapter = {
        key: () => opts().key,
        kind: () => opts().kind,
        snapshot: () => ({ text: v.state.doc.toString() }),
        show: (findings) => v.dispatch({ effects: setMarks.of(findings) }),
        prune: (keep) => v.dispatch({ effects: pruneMarks.of(keep) }),
        range: (id) => rangeOf(v, id),
        textAt: (from, to) => v.state.sliceDoc(Math.max(0, from), Math.min(v.state.doc.length, to)),
        rect: (id) => {
          const r = rangeOf(v, id);
          const a = r && v.coordsAtPos(r.from, 1);
          const b = r && v.coordsAtPos(r.to, -1);
          if (!a || !b) return null;
          return a.top === b.top ? { left: a.left, top: a.top, right: b.right, bottom: b.bottom } : { left: a.left, top: a.top, right: a.left + 40, bottom: a.bottom };
        },
        replace: (from, to, text) => { v.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length }, userEvent: 'input.grammar' }); v.focus(); },
        replaceMany: (list) => { v.dispatch({ changes: list.map((x) => ({ from: x.from, to: x.to, insert: x.text })), userEvent: 'input.grammar' }); v.focus(); },
        caret: () => v.state.selection.main.head,
        reveal: (id) => {
          const r = rangeOf(v, id);
          if (r) v.dispatch({ selection: { anchor: r.from }, effects: EditorView.scrollIntoView(r.from, { y: 'center' }) });
        },
        target: () => {
          const s = v.state.selection.main;
          if (!s.empty) {
            const text = v.state.sliceDoc(s.from, s.to);
            return { text, scope: 'selection', apply: (edits) => applyEdits(v, s.from, text, edits) };
          }
          const text = v.state.doc.toString();
          return { text, scope: 'page', apply: (edits) => applyEdits(v, 0, text, edits) };
        },
        hasFocus: () => v.hasFocus,
      };
      register(this.adapter);
    }
    update(u: ViewUpdate) {
      if (u.docChanged) schedule(this.adapter);
      if (u.focusChanged && u.view.hasFocus) setActive(this.adapter);
    }
    destroy() { unregister(this.adapter); }
  }, {
    eventHandlers: {
      click(e, view) {
        const el = (e.target as HTMLElement).closest?.('.gr-mark[data-gr]');
        const id = el?.getAttribute('data-gr');
        if (id && view.state.selection.main.empty) openCard(this.adapter, id);
      },
    },
  });
  // Fix common typos as you type: when a word is finished, swap a known slip for the right word, as its own undo step.
  const autocorrect = EditorView.inputHandler.of((view, from, to, text) => {
    if (from !== to || !ENDS_WORD.test(text) || !autocorrectOn()) return false;
    const line = view.state.doc.lineAt(from);
    const word = WORD_BEFORE.exec(line.text.slice(0, from - line.from))?.[0];
    const fix = word ? fixFor(word, text) : null;
    if (!word || !fix) return false;
    if (opts().kind === 'md' && inCode(view.state.sliceDoc(Math.max(0, from - 20000), from))) return false;
    view.dispatch({ changes: { from, insert: text }, selection: { anchor: from + text.length }, userEvent: 'input.type' });
    view.dispatch({ changes: { from: from - word.length, to: from, insert: fix }, annotations: isolateHistory.of('full'), userEvent: 'input.autocorrect' });
    return true;
  });
  return [marksField, plugin, autocorrect];
}
