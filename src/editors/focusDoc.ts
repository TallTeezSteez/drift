// Focus mode for docs. Always part of the doc editor but does nothing until Focus mode is on:
// - Dim the rest: the top-level block you're in gets `has-focus` (TipTap's Focus extension); CSS fades the others.
// - Typewriter: reads `data-focus-tw` on <html> and scrolls the cursor to the middle after typing or arrow keys.
import { Extension } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { Focus } from '@tiptap/extensions';

export const FocusDim = Focus.configure({ className: 'has-focus', mode: 'shallowest' });

function scroller(el: HTMLElement | null): HTMLElement | null {
  for (let n = el; n; n = n.parentElement) {
    const o = getComputedStyle(n).overflowY;
    if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight) return n;
  }
  return null;
}

export const Typewriter = Extension.create({
  name: 'focusTypewriter',
  addProseMirrorPlugins() {
    let pointer = false;
    return [new Plugin({
      props: { handleDOMEvents: { mousedown: () => { pointer = true; return false; }, keydown: () => { pointer = false; return false; } } },
      view: () => ({
        update(view, prev) {
          if (document.documentElement.dataset.focusTw !== '1' || pointer) return;
          if (prev.doc.eq(view.state.doc) && prev.selection.eq(view.state.selection)) return;
          requestAnimationFrame(() => {
            if (!view.dom.isConnected) return;
            const box = scroller(view.dom as HTMLElement);
            if (!box) return;
            const at = view.coordsAtPos(view.state.selection.head);
            const r = box.getBoundingClientRect();
            box.scrollTop += at.top - (r.top + r.height / 2);
          });
        },
      }),
    })];
  },
});
