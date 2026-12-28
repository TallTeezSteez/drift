// Link preview's wake-up (linkPreview.ts). Rides in mdAssist.ts's chunk, which loads right after startup, so the startup bundle only
// carries `window.driftPeek` (App.tsx: what the card may use). The first time the mouse rests on a page link, the card's code loads and
// takes over; until then this is one pointerover listener that looks at what is under the mouse.
import type { PeekApp } from './linkPreview';
import { getSettings } from './settings';

declare global { interface Window { driftPeek?: PeekApp } }

const wake = (e: PointerEvent) => {
  if (e.pointerType !== 'mouse' || !window.driftPeek || getSettings().linkPreview === false) return;
  if (!(e.target as Element).closest?.('a.wikilink, a[data-wiki], .md-wikilink, a[href^="drift:"], [data-peek]')) return;
  document.removeEventListener('pointerover', wake, true);
  void import('./linkPreview').then((m) => m.start(() => window.driftPeek!, e));
};
document.addEventListener('pointerover', wake, true);
