// Link preview on hover, the pure parts (npm run test:links): which links get a card, what the card shows, where it goes.
// No imports, so the test loads it straight from Node. The card itself is src/lib/linkPreview.ts (loads on the first hover).

/** The page a link points at, or null when it gets no card: web links (Drift never fetches websites), Updraft links,
 *  a spot in an e-book. `drift:` links (docs) lose their prefix. */
export function peekTarget(raw: string | null | undefined): string | null {
  let t = (raw ?? '').trim();
  if (!t || t === '#' || /^(https?:|mailto:|www\.|updraft:|file:|javascript:|data:)/i.test(t)) return null;
  if (/^drift:/i.test(t)) { try { t = decodeURI(t.slice(6)); } catch { t = t.slice(6); } }
  if (/^updraft:/i.test(t) || /\.(epub|mobi|azw3?|fb2|fbz|cbz)#/i.test(t)) return null;
  return t.trim() || null;
}

const KINDS: [RegExp, string][] = [
  [/\.(excalidraw|dcanvas)$/i, 'Whiteboard'],
  [/\.drawio(\.svg)?$/i, 'Diagram'],
  [/\.dform$/i, 'Form'],
  [/\.dbase$/i, 'Database'],
  [/\.pdf$/i, 'PDF'],
  [/\.docx?$/i, 'Word file'],
  [/\.(epub|mobi|azw3?|fb2|fbz|cbz)$/i, 'E-book'],
  [/\.(png|jpe?g|gif|webp|svg|bmp)$/i, 'Picture'],
  [/\.(mp3|m4a|wav|ogg|oga|webm|aac|flac|opus)$/i, 'Audio'],
];

export interface PeekPlan {
  /** text = the start of the page is shown; kind = only its name and kind; missing = "Not made yet". */
  show: 'text' | 'kind' | 'missing';
  name: string;
  /** The folders it sits in, for the quiet crumb ("Notes › Jobs"). */
  folder: string;
  /** What kind of file, for `kind` cards. */
  kind: string;
}

/** What the card shows for a link: `path` = the file it reaches (null = no such page), `target` = what was written. */
export function peekPlan(target: string, path: string | null): PeekPlan {
  if (!path) {
    const t = target.replace(/^#/, '');
    const i = t.lastIndexOf('#');
    const page = i > 0 ? t.slice(0, i) : t;
    return { show: 'missing', name: (page.split('/').pop() ?? page).trim(), folder: '', kind: '' };
  }
  const parts = path.split('/');
  const file = parts.pop() ?? path;
  const folder = parts.join(' › ');
  if (/\.(md|txt|ddoc)$/i.test(file)) return { show: 'text', name: file.replace(/\.(md|txt|ddoc)$/i, ''), folder, kind: '' };
  const k = KINDS.find(([re]) => re.test(file));
  return { show: 'kind', name: file.replace(/\.drawio\.svg$/i, '').replace(/\.[^.]+$/, ''), folder, kind: k ? k[1] : 'File' };
}

export interface Box { left: number; top: number; right: number; bottom: number }

/** Where the card goes. Under the link (above it when there is more room above), or beside it (`side`: menu rows).
 *  Always inside the window with a margin; `h` may come out smaller than asked, then the card scrolls inside. */
export function placeCard(a: Box, card: { w: number; h: number }, view: { w: number; h: number }, side = false, m = 8, gap = 6) {
  const w = Math.max(0, Math.min(card.w, view.w - 2 * m));
  if (side) {
    const right = view.w - m - (a.right + gap);
    const left = a.left - gap - m;
    const onRight = w <= right || right >= left;
    const h = Math.max(0, Math.min(card.h, view.h - 2 * m));
    const x = onRight ? a.right + gap : a.left - gap - w;
    return { left: Math.max(m, Math.min(x, view.w - m - w)), top: Math.max(m, Math.min(a.top, view.h - m - h)), w, h, above: false };
  }
  const below = view.h - m - (a.bottom + gap);
  const above = a.top - gap - m;
  const under = card.h <= below || below >= above;
  const h = Math.max(0, Math.min(card.h, under ? below : above));
  return { left: Math.max(m, Math.min(a.left, view.w - m - w)), top: under ? a.bottom + gap : a.top - gap - h, w, h, above: !under };
}

/** The [[link]] in a line of markdown that covers `off` (0-based), or null. `deep` = keep "#Heading" (heading links on). */
export function wikiAt(line: string, off: number, deep: boolean): { target: string; from: number; to: number } | null {
  for (const m of line.matchAll(/!?\[\[([^\]\n]+)\]\]/g)) {
    const from = m.index!;
    const to = from + m[0].length;
    if (off < from || off > to) continue;
    let t = m[1].split('|')[0].trim();
    if (!deep) t = t.split('#')[0].trim();
    return t ? { target: t, from, to } : null;
  }
  return null;
}
