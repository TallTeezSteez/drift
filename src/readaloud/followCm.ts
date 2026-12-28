// Read aloud, follow-along in pages and text files (CodeMirror): the sentence being read gets a soft mark (`.f-readnow`, theme
// colors in fresh.css), the page scrolls to it only when it is off screen and the owner isn't scrolling himself, and a plain click
// on a sentence reads on from there. Loaded with the first read of a page (start.ts).
//
// Typing in the page (or anything else changing it) while it reads: the words keep being read, but the mark and click to jump
// stop for this read, because the places they point at are no longer right. Nothing is ever mapped by guesswork.
import { StateEffect, StateField, type Text } from '@codemirror/state';
import { Decoration, EditorView, type DecorationSet } from '@codemirror/view';
import { getState, jumpTo, type Follower } from './engine';
import { sentenceAt, spokenAt, srcRange, type Sentence, type Speakable } from './textParts';
import { userScrolled, watchScroll } from './followParts';

const mark = Decoration.mark({ class: 'f-readnow' });
const setMark = StateEffect.define<{ from: number; to: number; id: number } | null>();
/** The read that is marking right now (0 = none). A page's saved editor state (switching pages in a pane keeps it) can carry an old
 *  mark back in: it only shows while its own read is still the live one, so a finished or stopped read never leaves a mark behind. */
let liveId = 0, nextId = 0;
const field = StateField.define<{ deco: DecorationSet; id: number }>({
  create: () => ({ deco: Decoration.none, id: 0 }),
  update(v, tr) {
    for (const e of tr.effects) if (e.is(setMark)) return e.value ? { deco: Decoration.set([mark.range(e.value.from, e.value.to)]), id: e.value.id } : { deco: Decoration.none, id: 0 };
    return tr.docChanged ? { deco: Decoration.none, id: 0 } : v;
  },
  provide: (f) => EditorView.decorations.compute([f], (st) => { const v = st.field(f); return v.id && v.id === liveId ? v.deco : Decoration.none; }),
});

/** The read that a click in this view belongs to (one at a time). */
let current: { view: EditorView; click(pos: number): void } | null = null;
const clicks = EditorView.domEventHandlers({
  click(e, view) {
    if (!current || current.view !== view || getState().status === 'paused' || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.detail > 1) return false;
    if (!view.state.selection.main.empty) return false; // picking text is no jump
    const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
    if (pos != null) current.click(pos);
    return false;
  },
});
const ready = new WeakSet<EditorView>();
function install(view: EditorView) {
  // The editor may have been set up again (another page in the same pane): put the field back if it is gone.
  if (ready.has(view) && view.state.field(field, false) !== undefined) return;
  ready.add(view);
  view.dispatch({ effects: StateEffect.appendConfig.of([field, clicks]) });
}

/**
 * Follows a read in `view`. `sp` = the words read, `base` = where sp's source starts in the editor (0 for a whole page,
 * the start of the picked text or section otherwise).
 */
export function cmFollower(view: EditorView, sp: Speakable, list: Sentence[], base: number): Follower {
  install(view);
  const id = liveId = ++nextId;
  const doc: Text = view.state.doc; // a different doc = the page changed: stop marking
  let shown = -2, off = false;
  const live = () => !off && view.dom.isConnected && view.state.doc === doc;
  const unwatch = watchScroll(view.scrollDOM);
  const clear = () => { try { if (view.state.field(field, false)) view.dispatch({ effects: setMark.of(null) }); } catch { /* destroyed */ } };
  const me = {
    view,
    click(pos: number) {
      if (!live()) return;
      const rel = pos - base;
      const hit = rel >= 0 ? spokenAt(sp, rel, true) : null;
      if (!hit) return;
      // Only a click on the line the words are on counts (a code block or picture line between sentences is no jump).
      if (view.state.doc.lineAt(pos).number !== view.state.doc.lineAt(Math.min(doc.length, base + hit.s)).number) return;
      jumpTo(sentenceAt(list, hit.p));
    },
  };
  current = me;
  return {
    show(i) {
      if (off || i === shown) return;
      shown = i;
      if (!live()) { off = true; clear(); return; }
      const s = i >= 0 ? list[i] : null;
      if (!s) return clear();
      const r = srcRange(sp, s.start, s.end);
      const from = Math.min(doc.length, base + r.from), to = Math.min(doc.length, base + r.to);
      if (to <= from) return clear();
      const effects: StateEffect<unknown>[] = [setMark.of({ from, to, id })];
      if (!userScrolled() && !onScreen(view, from)) effects.push(EditorView.scrollIntoView(from, { y: 'center' }));
      try { view.dispatch({ effects }); } catch { off = true; }
    },
    done() {
      off = true;
      if (liveId === id) liveId = 0;
      unwatch();
      if (current === me) current = null;
      clear();
    },
  };
}

/** Is the start of the sentence inside the visible part of the editor? */
function onScreen(view: EditorView, pos: number): boolean {
  const c = view.coordsAtPos(pos);
  if (!c) return false; // outside the drawn part = far off screen
  const box = view.scrollDOM.getBoundingClientRect();
  return c.top >= box.top + 8 && c.bottom <= box.bottom - 8;
}
