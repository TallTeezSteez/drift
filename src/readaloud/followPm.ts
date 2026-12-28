// Read aloud, follow-along in documents (TipTap / ProseMirror): the same as followCm.ts for pages. The sentence being read gets
// a soft mark (`.f-readnow`), the page scrolls to it only when it is off screen and the owner isn't scrolling himself, a plain click
// on a sentence reads on from there, and any change to the doc ends the mark and the jumping for this read.
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { Editor } from '@tiptap/core';
import { getState, jumpTo, type Follower } from './engine';
import { sentenceAt, spokenAt, srcRange, type Sentence, type Speakable } from './textParts';
import { calm, scrollerOf, userScrolled, watchScroll } from './followParts';

const KEY = new PluginKey<DecorationSet>('driftReadNow');
let current: { view: EditorView; click(pos: number): void } | null = null;

const plugin = () => new Plugin<DecorationSet>({
  key: KEY,
  state: {
    init: () => DecorationSet.empty,
    apply(tr, deco) {
      const m = tr.getMeta(KEY) as { from: number; to: number } | null | undefined;
      if (m !== undefined) return m ? DecorationSet.create(tr.doc, [Decoration.inline(m.from, m.to, { class: 'f-readnow' })]) : DecorationSet.empty;
      return tr.docChanged ? DecorationSet.empty : deco;
    },
  },
  props: {
    decorations: (state) => KEY.getState(state),
    handleClick(view, pos, e) {
      if (!current || current.view !== view || getState().status === 'paused' || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.detail > 1) return false;
      current.click(pos);
      return false; // the click still puts the cursor there
    },
  },
});

function install(editor: Editor) {
  if (!KEY.getState(editor.state)) editor.registerPlugin(plugin());
}

/** Follows a read of `sp` (made by docSpeakable from this editor's doc) in the doc editor. */
export function pmFollower(editor: Editor, sp: Speakable, list: Sentence[]): Follower {
  install(editor);
  const view = editor.view;
  const doc: PMNode = editor.state.doc; // a different doc = the doc changed: stop marking
  let shown = -2, off = false;
  const live = () => !off && !editor.isDestroyed && editor.state.doc === doc;
  const scroller = scrollerOf(view.dom);
  const unwatch = scroller ? watchScroll(scroller) : () => undefined;
  const send = (m: { from: number; to: number } | null) => {
    try { if (!editor.isDestroyed && KEY.getState(editor.state)) view.dispatch(editor.state.tr.setMeta(KEY, m).setMeta('addToHistory', false)); } catch { off = true; }
  };
  const me = {
    view,
    click(pos: number) {
      if (!live() || !editor.state.selection.empty) return;
      const hit = spokenAt(sp, pos, true);
      if (!hit) return;
      // Only a click inside the block the words are in counts.
      const a = doc.resolve(Math.min(pos, doc.content.size)), b = doc.resolve(Math.min(hit.s, doc.content.size));
      if (!a.parent.isTextblock || a.start() !== b.start()) return;
      jumpTo(sentenceAt(list, hit.p));
    },
  };
  current = me;
  return {
    show(i) {
      if (off || i === shown) return;
      shown = i;
      if (!live()) { off = true; send(null); return; }
      const s = i >= 0 ? list[i] : null;
      if (!s) return send(null);
      const r = srcRange(sp, s.start, s.end);
      const end = doc.content.size;
      const from = Math.min(end, r.from), to = Math.min(end, r.to);
      if (to <= from) return send(null);
      send({ from, to });
      if (scroller && !userScrolled()) {
        try {
          const c = view.coordsAtPos(from), box = scroller.getBoundingClientRect();
          if (c.top < box.top + 8 || c.bottom > box.bottom - 8) scroller.scrollBy({ top: c.top - (box.top + box.height / 3), behavior: calm() ? 'auto' : 'smooth' });
        } catch { /* not drawn */ }
      }
    },
    done() {
      off = true;
      unwatch();
      if (current === me) current = null;
      send(null);
    },
  };
}
