// Read aloud, follow-along: the bits both editors share. The page follows the sentence being read, but never while the owner is
// scrolling or looking around himself: after his own wheel, touch, scrollbar drag or paging key, it waits 4 seconds.
let mine = 0;
const QUIET = 4000;
export const userScrolled = () => Date.now() - mine < QUIET;

/** Notes the owner's own scrolling in `el` until the returned function is called. */
export function watchScroll(el: HTMLElement): () => void {
  const now = () => { mine = Date.now(); };
  const down = (e: MouseEvent) => { if (e.target === el) now(); }; // the scrollbar itself
  const key = (e: KeyboardEvent) => { if (/^(PageUp|PageDown|Home|End|ArrowUp|ArrowDown)$/.test(e.key)) now(); };
  el.addEventListener('wheel', now, { passive: true });
  el.addEventListener('touchmove', now, { passive: true });
  el.addEventListener('mousedown', down);
  el.addEventListener('keydown', key);
  return () => {
    el.removeEventListener('wheel', now);
    el.removeEventListener('touchmove', now);
    el.removeEventListener('mousedown', down);
    el.removeEventListener('keydown', key);
  };
}

/** The element that scrolls `el` (for docs, whose page sits in a scrolling box). */
export function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

export const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
