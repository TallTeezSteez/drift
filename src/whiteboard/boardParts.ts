// Pure math for the board tools (mind maps, storyboards, frames shown one by one, page cards). No Excalidraw here, so
// `npm run test:boards` can check it. Board.tsx / boardTools.ts turn these boxes into real board shapes.

export interface Box { x: number; y: number; width: number; height: number }

/** Size of a new mind-map idea. */
export const NODE = { width: 180, height: 56 };
const GAP_X = 90; // from a parent's right edge to its children
const GAP_Y = 24; // between children stacked under each other

/** Where a new child of `parent` goes: right of it, under the last child it already has (or level with it for the first). */
export function childSpot(parent: Box, kids: Box[]): { x: number; y: number } {
  const x = parent.x + parent.width + GAP_X;
  if (!kids.length) return { x, y: parent.y + parent.height / 2 - NODE.height / 2 };
  return { x, y: Math.max(...kids.map((k) => k.y + k.height)) + GAP_Y };
}

/** The first idea of a new mind map: centered on the view's middle. */
export function rootSpot(center: { x: number; y: number }): { x: number; y: number } {
  return { x: Math.round(center.x - NODE.width / 2), y: Math.round(center.y - NODE.height / 2) };
}

/** Frames in reading order: top row first (frames whose tops are within half a frame of each other share a row), left to right.
 *  A frame named "1 …", "2 …" (or "Shot 3") is put by its number first, so a storyboard plays in its own order. */
export function frameOrder<T extends Box & { name?: string | null }>(frames: T[]): T[] {
  const num = (f: T) => { const m = /(\d+)/.exec(f.name ?? ''); return m ? Number(m[1]) : null; };
  if (frames.length && frames.every((f) => num(f) !== null) && new Set(frames.map(num)).size === frames.length) return [...frames].sort((a, b) => num(a)! - num(b)!);
  const rows: T[][] = [];
  for (const f of [...frames].sort((a, b) => a.y - b.y)) {
    const row = rows.find((r) => Math.abs(r[0].y - f.y) < Math.max(r[0].height, f.height) / 2);
    if (row) row.push(f); else rows.push([f]);
  }
  return rows.flatMap((r) => r.sort((a, b) => a.x - b.x));
}

/** A storyboard: `count` 16:9 panels in rows of `cols`, each with a box for notes under it. */
export const PANEL = { width: 480, height: 270, note: 110, gapX: 60, gapY: 50 };
export function storyboard(count: number, origin: { x: number; y: number }, cols = 3): { frame: Box; note: Box; n: number }[] {
  const out: { frame: Box; note: Box; n: number }[] = [];
  const n = Math.max(1, Math.min(60, Math.floor(count)));
  for (let i = 0; i < n; i++) {
    const c = i % cols, r = Math.floor(i / cols);
    const x = origin.x + c * (PANEL.width + PANEL.gapX);
    const y = origin.y + r * (PANEL.height + PANEL.note + 16 + PANEL.gapY);
    out.push({ n: i + 1, frame: { x, y, width: PANEL.width, height: PANEL.height }, note: { x, y: y + PANEL.height + 16, width: PANEL.width, height: PANEL.note } });
  }
  return out;
}

/** The words on a page card: its name, then the first lines of the page as plain text (no markdown marks, no front matter). */
export function cardText(name: string, md: string, lines = 7): string {
  const body = md.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
  const out: string[] = [];
  let fence = false;
  for (const raw of body.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(raw)) { fence = !fence; continue; }
    if (fence) continue;
    const l = raw
      .replace(/^\s{0,3}#{1,6}\s+/, '')
      .replace(/^\s*[-*+]\s+\[( |x|X)\]\s+/, (_, x) => (x === ' ' ? '☐ ' : '☑ '))
      .replace(/^\s*[-*+]\s+/, '• ')
      .replace(/^\s*>\s?/, '')
      .replace(/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (_, a, b) => b ?? a)
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/(\*\*|__|~~|`)/g, '')
      .replace(/(^|\W)[*_]([^*_]+)[*_](?=\W|$)/g, '$1$2')
      .trim();
    if (!l || l === name) continue;
    out.push(l.length > 70 ? `${l.slice(0, 68)}…` : l);
    if (out.length >= lines) break;
  }
  return [name, ...(out.length ? ['', ...out] : [])].join('\n');
}
