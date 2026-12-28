// Version history in the browser preview (no Rust): the same rules as src-tauri/src/history.rs, kept in their own
// localStorage key, apart from the notes. Loaded by fs.ts's browser stand-in only when history is used.
import type { Version } from './fs';

type Copy = { text: string; at: number };
const KEY = 'drift-history-v1';
const hist: Record<string, Record<string, Copy>> = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } })();
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(hist)); } catch { /* full */ } };
const extOf = (p: string) => /\.([a-z0-9]+)$/i.exec(p.split('/').pop() ?? '')?.[1].toLowerCase() ?? 'txt';
/** Newest first; a same-second "-2" counts as newer than the plain name. */
const order = (n: string) => { const m = /^(\d{8}-\d{6})(?:-(\d+))?\./.exec(n); return m ? `${m[1]}-${(m[2] ?? '1').padStart(4, '0')}` : n; };

export function save(p: string, stamp: string, text: string): string {
  const h = (hist[p] ??= {});
  const x = extOf(p);
  let name = `${stamp}.${x}`;
  for (let n = 2; h[name]; n++) name = `${stamp}-${n}.${x}`;
  h[name] = { text, at: Date.now() };
  for (const v of list(p).slice(100)) delete h[v.name]; // 100 a page at most, like history.rs (oldest go)
  persist();
  return name;
}
export function seed(p: string, stamp: string, text: string): boolean {
  if (Object.keys(hist[p] ?? {}).length || !text) return false;
  save(p, stamp, text);
  return true;
}
export function list(p: string): Version[] {
  return Object.entries(hist[p] ?? {}).map(([name, v]) => ({ name, modified: v.at, size: v.text.length }))
    .sort((a, b) => order(b.name).localeCompare(order(a.name)));
}
export const read = (p: string, name: string) => hist[p]?.[name]?.text ?? '';
export function prune(days: number, max: number): number {
  let n = 0;
  const cut = Date.now() - days * 86_400_000;
  for (const p of Object.keys(hist)) {
    list(p).forEach((v, i) => { if (i > 0 && (i >= max || v.modified < cut)) { delete hist[p][v.name]; n++; } });
    if (!Object.keys(hist[p]).length) delete hist[p];
  }
  persist();
  return n;
}
export const gone = (exists: (p: string) => boolean) => Object.keys(hist).filter((p) => !exists(p) && Object.keys(hist[p]).length).sort();
export function move(from: string, to: string) {
  for (const k of Object.keys(hist)) {
    const nk = k === from ? to : k.startsWith(from + '/') ? to + k.slice(from.length) : null;
    if (nk && !hist[nk]) { hist[nk] = hist[k]; delete hist[k]; }
  }
  persist();
}
