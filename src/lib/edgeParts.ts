// Edgeless pages, the pure parts. Any .md page can be seen as an endless board: its words on one card, with drawings around it.
// The words stay in the page. The drawings sit in a file next to it, `<page>.md.excalidraw` (a normal board file), made the first
// time something is drawn. The lists leave that file out while its page is there.  npm run test:collections
import type { Entry } from './fs';

const TAIL = /\.md\.excalidraw$/i;
export const edgeFile = (page: string) => `${page}.excalidraw`;
/** The page a drawing file belongs to, or null when it's a board of its own. */
export const pageOfEdge = (path: string): string | null => (TAIL.test(path) ? path.slice(0, -'.excalidraw'.length) : null);

/** The tree without the drawings that belong to a page, and which pages have one. The same tree comes back when there are none. */
export function withoutEdges(tree: Entry[]): { tree: Entry[]; edges: Set<string> } {
  const edges = new Set<string>();
  const walk = (list: Entry[]): Entry[] => {
    let next = list;
    if (list.some((e) => !e.dir && TAIL.test(e.name))) {
      const here = new Set(list.map((e) => e.path));
      next = list.filter((e) => { const p = e.dir ? null : pageOfEdge(e.path); if (!p || !here.has(p)) return true; edges.add(p); return false; });
    }
    let did = next !== list;
    const out = next.map((e) => { if (!e.children) return e; const c = walk(e.children); if (c === e.children) return e; did = true; return { ...e, children: c }; });
    return did ? out : list;
  };
  return { tree: walk(tree), edges };
}

export const CARD = 'drift-page', CARD_W = 760;
export interface El { id: string; type?: string; x: number; y: number; width?: number; height?: number; angle?: number; isDeleted?: boolean; locked?: boolean; [k: string]: unknown }
/** The shape that stands for the page's words: see-through, so the words (drawn under the board) show, but you can grab it anywhere. */
export const cardElement = (at: { x: number; y: number; w?: number; h?: number }): El => ({
  id: CARD, type: 'rectangle', x: at.x, y: at.y, width: at.w ?? CARD_W, height: at.h ?? 120, ...LOOK,
  seed: 1, version: 1, versionNonce: 1, groupIds: [], frameId: null, boundElements: null, updated: 1, link: null, index: null,
});
/** What the card always looks like. Anything else (a fill picked by accident, a turn) would cover or tilt the words. */
export const LOOK = { angle: 0, strokeColor: 'transparent', backgroundColor: '#00000001', fillStyle: 'solid', strokeWidth: 1, strokeStyle: 'solid', roughness: 0, opacity: 100, roundness: null, isDeleted: false, locked: false };
export const lookOff = (e: El): boolean => e.angle !== 0 || e.strokeColor !== LOOK.strokeColor || e.backgroundColor !== LOOK.backgroundColor || e.opacity !== 100 || e.isDeleted === true || (Array.isArray(e.groupIds) && e.groupIds.length > 0);

/** A drawing file's text, safe to open: the card first (so it's behind everything) and only once. */
export function readEdge(raw: string): { elements: El[]; files: Record<string, unknown> } {
  let j: { elements?: unknown; files?: unknown } = {};
  try { j = JSON.parse(raw || '{}') ?? {}; } catch { /* an empty board */ }
  const list = (Array.isArray(j.elements) ? j.elements : []).filter((e): e is El => !!e && typeof (e as El).id === 'string');
  const card = list.find((e) => e.id === CARD), rest = list.filter((e) => e.id !== CARD && !isCopy(e));
  const files = j.files && typeof j.files === 'object' ? (j.files as Record<string, unknown>) : {};
  return { elements: card ? [{ ...card, ...LOOK, groupIds: [] }, ...rest] : rest, files };
}
/** A copy of the card (Ctrl+D, Alt-drag) is an empty see-through box: never kept. */
export const isCopy = (e: El): boolean => e.id !== CARD && e.type === 'rectangle' && e.strokeColor === LOOK.strokeColor && e.backgroundColor === LOOK.backgroundColor;

/** Where the card goes on a board that already has drawings: to their left. Nothing drawn = the middle of everything. */
export function cardSpot(list: El[]): { x: number; y: number } {
  const real = list.filter((e) => !e.isDeleted && e.id !== CARD);
  if (!real.length) return { x: 0, y: 0 };
  return { x: Math.min(...real.map((e) => e.x)) - CARD_W - 80, y: Math.min(...real.map((e) => e.y)) };
}
/** Is there anything here the file has to keep? A card in its first spot that only grew with its words is not. */
export const worthSaving = (list: readonly El[]): boolean => list.some((e) => !e.isDeleted && (e.id !== CARD ? !isCopy(e) : e.x !== 0 || e.y !== 0 || e.width !== CARD_W));

// ---- Two people (or two computers) drawing on the same page ---------------------------------------------------------------
// Every shape counts its own changes (`version`), so the newer one of each shape wins and nothing else is touched. Deleted shapes stay in
// the file marked as deleted for a while: without that, the other side's copy would bring them back.
const KEEP_GONE = 30 * 86_400_000;
export const worthKeeping = (e: El, now: number): boolean => !isCopy(e) && (!e.isDeleted || (e.id !== CARD && now - (Number(e.updated) || 0) < KEEP_GONE));
const newer = (a: El, b: El) => { const x = Number(a.version) || 0, y = Number(b.version) || 0; return x !== y ? x > y : (Number(a.versionNonce) || 0) < (Number(b.versionNonce) || 0); };
/** Shape by shape, the newer of the two. Comes out the same whichever side does it. */
export function mergeShapes(mine: readonly El[], theirs: readonly El[]): El[] {
  const by = new Map<string, El>();
  for (const e of [...theirs, ...mine]) { const had = by.get(e.id); if (!had || newer(e, had)) by.set(e.id, e); }
  const at = (e: El) => (typeof e.index === 'string' ? e.index : '');
  return [...by.values()].sort((a, b) => Number(b.id === CARD) - Number(a.id === CARD) || (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : a.id < b.id ? -1 : 1));
}
/** Two versions of a drawing file as one. Null = one of them can't be read (then both are kept). The other side's text comes back as it is when
 *  it already has everything, so two computers don't keep sending each other the same drawing. */
export function mergeDrawings(mine: string, theirs: string): string | null {
  const read = (t: string) => { try { const j = JSON.parse(t); return j && Array.isArray(j.elements) && j.elements.every((e: El) => e && typeof e.id === 'string') ? (j as { elements: El[]; files?: Record<string, unknown> }) : null; } catch { return null; } };
  const a = read(mine), b = read(theirs);
  if (!a || !b) return null;
  const elements = mergeShapes(a.elements, b.elements), files = { ...a.files, ...b.files };
  const had = new Map(b.elements.map((e) => [e.id, e]));
  if (elements.length === b.elements.length && elements.every((e) => had.get(e.id) === e) && Object.keys(files).length === Object.keys(b.files ?? {}).length) return theirs;
  return JSON.stringify({ ...b, elements, files }, null, 2);
}
