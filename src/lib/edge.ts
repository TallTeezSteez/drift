// Which pages are showing as an edgeless board on this computer, and which have a drawing next to them (see edgeParts.ts).
// Only the last view of a page is remembered here (this computer's storage); the drawing itself is a file.
const KEY = 'drift-edgeless';
let modes: Record<string, 0 | 1> = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { return {}; } })();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(modes)); } catch { /* full */ } };
/** Pages with a drawing file (kept in step by App.tsx `takeTree`). */
export let edges = new Set<string>();
export const setEdges = (s: Set<string>) => { edges = s; };
export const isEdge = (path: string) => modes[path] === 1;
/** Never opened here, has a drawing and no words: someone made it as an edgeless page, so that's how it opens. */
export const edgeFirst = (path: string, words: string) => { if (modes[path] === undefined && edges.has(path) && !words.trim()) setEdge(path, true); };
export function setEdge(path: string, on: boolean) {
  if (on) modes[path] = 1; else if (edges.has(path)) modes[path] = 0; else delete modes[path];
  save();
}
export function remapEdge(map: (p: string) => string) {
  const next = Object.fromEntries(Object.entries(modes).map(([k, v]) => [map(k), v]));
  if (Object.keys(next).some((k) => !(k in modes))) { modes = next; save(); }
  // Where you were looking on each one (EdgePage.tsx) goes along too.
  try {
    const raw = localStorage.getItem('drift-edge-view'), v = raw && Object.entries(JSON.parse(raw));
    if (v && v.some(([k]) => map(k) !== k)) localStorage.setItem('drift-edge-view', JSON.stringify(Object.fromEntries(v.map(([k, x]) => [map(k), x]))));
  } catch { /* only a view */ }
  if ([...edges].some((p) => map(p) !== p)) edges = new Set([...edges].map(map));
}
export const forgetEdge = (path: string) => { if (path in modes) { delete modes[path]; save(); } edges.delete(path); };
