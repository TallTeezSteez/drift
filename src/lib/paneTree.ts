/** How the panes of a workspace sit (Nov 2026): a split tree, like VS Code. A leaf is one pane (by its id);
 *  a split lays its children side by side ('row') or stacked ('col'), each with its own share (`sizes`).
 *  Any pane can be split right or down where it sits, and every bar drags on its own.
 *  Panes are drawn flat (all direct children of `.panes`) and placed with --pl / --pt / --pw / --ph from `place()`,
 *  so `.panes > .pane` and pane numbers (Ctrl+Shift+1..4) keep working. Small and plain: it's in the startup bundle. */

export type PNode = { k: 'p'; id: string } | { k: 's'; dir: 'row' | 'col'; kids: PNode[]; sizes: number[] };
export type Dir = 'row' | 'col';

export const leaf = (id: string): PNode => ({ k: 'p', id });
export const split = (dir: Dir, kids: PNode[], sizes?: number[]): PNode =>
  ({ k: 's', dir, kids, sizes: sizes && sizes.length === kids.length ? sizes : kids.map(() => 1) });

/** Pane ids in reading order. */
export function ids(n: PNode): string[] {
  return n.k === 'p' ? [n.id] : n.kids.flatMap(ids);
}

/** Tidy: a split with one child becomes that child; a split inside a split going the same way is merged into it. */
export function normalize(n: PNode): PNode {
  if (n.k === 'p') return n;
  const kids: PNode[] = [], sizes: number[] = [];
  const total = n.sizes.reduce((a, b) => a + b, 0) || 1;
  n.kids.forEach((raw, i) => {
    const c = normalize(raw);
    const share = (n.sizes[i] > 0 ? n.sizes[i] : 1) / total;
    if (c.k === 's' && c.dir === n.dir) {
      const t = c.sizes.reduce((a, b) => a + b, 0) || 1;
      c.kids.forEach((cc, j) => { kids.push(cc); sizes.push(share * (c.sizes[j] / t)); });
    } else { kids.push(c); sizes.push(share); }
  });
  if (!kids.length) return n;
  if (kids.length === 1) return kids[0];
  return { k: 's', dir: n.dir, kids, sizes };
}

/** Does the tree hold exactly these panes, once each, with sane sizes? */
export function fits(n: unknown, paneIds: string[]): n is PNode {
  const seen: string[] = [];
  const ok = (x: unknown): boolean => {
    if (!x || typeof x !== 'object') return false;
    const v = x as Record<string, unknown>;
    if (v.k === 'p') { if (typeof v.id !== 'string') return false; seen.push(v.id); return true; }
    if (v.k !== 's' || (v.dir !== 'row' && v.dir !== 'col') || !Array.isArray(v.kids) || v.kids.length < 2) return false;
    if (!Array.isArray(v.sizes) || v.sizes.length !== v.kids.length || !v.sizes.every((s) => typeof s === 'number' && s > 0 && isFinite(s))) return false;
    return v.kids.every(ok);
  };
  if (!ok(n)) return false;
  return seen.length === paneIds.length && new Set(seen).size === seen.length && paneIds.every((id) => seen.includes(id));
}

/** Put pane `id` next to `target`: right of it ('row') or below it ('col'). The two share target's old room. */
export function splitAt(n: PNode, target: string, id: string, dir: Dir): PNode {
  const walk = (x: PNode): PNode => {
    if (x.k === 'p') return x.id === target ? split(dir, [x, leaf(id)]) : x;
    const i = x.kids.findIndex((c) => c.k === 'p' && c.id === target);
    if (i >= 0 && x.dir === dir) {
      const half = x.sizes[i] / 2;
      return { ...x, kids: [...x.kids.slice(0, i + 1), leaf(id), ...x.kids.slice(i + 1)], sizes: [...x.sizes.slice(0, i), half, half, ...x.sizes.slice(i + 1)] };
    }
    return { ...x, kids: x.kids.map(walk) };
  };
  return normalize(walk(n));
}

/** Take a pane out; its neighbours grow into the room. */
export function remove(n: PNode, id: string): PNode | null {
  if (n.k === 'p') return n.id === id ? null : n;
  const kids: PNode[] = [], sizes: number[] = [];
  n.kids.forEach((c, i) => { const r = remove(c, id); if (r) { kids.push(r); sizes.push(n.sizes[i]); } });
  if (!kids.length) return null;
  return normalize({ ...n, kids, sizes });
}

/** Two panes change places. */
export function swap(n: PNode, a: string, b: string): PNode {
  if (n.k === 'p') return n.id === a ? leaf(b) : n.id === b ? leaf(a) : n;
  return { ...n, kids: n.kids.map((c) => swap(c, a, b)) };
}

/** Every split back to even shares. */
export function even(n: PNode): PNode {
  return n.k === 'p' ? n : { ...n, kids: n.kids.map(even), sizes: n.kids.map(() => 1) };
}

/** The tree's shape without ids or sizes: "row(p,col(p,p))". Used to spot which ready-made layout is showing. */
export function shape(n: PNode): string {
  return n.k === 'p' ? 'p' : `${n.dir}(${n.kids.map(shape).join(',')})`;
}

/** Make the tree hold exactly `paneIds`: gone panes leave, new ones go right of the pane before them. */
export function reconcile(n: PNode | null, paneIds: string[]): PNode {
  if (!paneIds.length) return leaf('');
  if (n && fits(n, paneIds)) return n;
  let t: PNode | null = n;
  for (const id of n ? ids(n) : []) if (!paneIds.includes(id) && t) t = remove(t, id);
  if (!t) t = leaf(paneIds[0]);
  const have = new Set(ids(t));
  paneIds.forEach((id, i) => {
    if (have.has(id)) return;
    const before = paneIds.slice(0, i).reverse().find((x) => have.has(x));
    if (before) t = splitAt(t!, before, id, 'row');
    else t = normalize(split('row', [leaf(id), t!]));
    have.add(id);
  });
  return t;
}

/** Older workspaces saved a flat layout: side by side, stacked, or a 2 x 2 grid with two bar positions. */
export function fromOld(layout: unknown, sizes: unknown, grid: unknown, paneIds: string[]): PNode {
  const n = paneIds.length;
  if (n === 0) return leaf('');
  if (n === 1) return leaf(paneIds[0]);
  const ls = paneIds.map(leaf);
  const g = Array.isArray(grid) ? grid.map((x) => Math.min(0.85, Math.max(0.15, Number(x) || 0.5))) : [0.5, 0.5];
  if (layout === 'grid' && n >= 3) {
    if (n === 3) return split('row', [ls[0], split('col', [ls[1], ls[2]], [g[1], 1 - g[1]])], [g[0], 1 - g[0]]);
    return split('col', [split('row', [ls[0], ls[1]], [g[0], 1 - g[0]]), split('row', [ls[2], ls[3]], [g[0], 1 - g[0]])], [g[1], 1 - g[1]]);
  }
  const sz = Array.isArray(sizes) && sizes.length === n && sizes.every((x) => typeof x === 'number' && x > 0) ? sizes as number[] : undefined;
  return split(layout === 'col' ? 'col' : 'row', ls, sz);
}

// ---- Where things sit ------------------------------------------------------------------------------------------
/** A length as a share of the whole plus pixels: calc(f * 100% + p px). Keeps bars exactly `gap` wide at any size. */
export type Len = [number, number];
export interface Box { x: Len; y: Len; w: Len; h: Len }
/** The bar between children `i` and `i + 1` of the split at `path` (child indexes from the top). */
export interface Bar { key: string; path: number[]; i: number; dir: Dir; box: Box }

export const GAP = 8;
export const len = (l: Len) => `calc(${+(l[0] * 100).toFixed(4)}% + ${+l[1].toFixed(2)}px)`;
const add = (a: Len, b: Len): Len => [a[0] + b[0], a[1] + b[1]];
const mul = (a: Len, k: number): Len => [a[0] * k, a[1] * k];

/** Where everything sits: each pane's box, each bar, and each split's own box (by its path, "0.1"; "" = the top). */
export function place(n: PNode, gap = GAP): { panes: Map<string, Box>; bars: Bar[]; splits: Map<string, Box> } {
  const panes = new Map<string, Box>();
  const splits = new Map<string, Box>();
  const bars: Bar[] = [];
  const walk = (x: PNode, b: Box, path: number[]) => {
    if (x.k === 'p') { panes.set(x.id, b); return; }
    splits.set(path.join('.'), b);
    const row = x.dir === 'row';
    const span = row ? b.w : b.h;
    const avail: Len = [span[0], span[1] - (x.kids.length - 1) * gap];
    const total = x.sizes.reduce((a, c) => a + c, 0) || 1;
    let at: Len = row ? b.x : b.y;
    x.kids.forEach((c, i) => {
      const size = mul(avail, x.sizes[i] / total);
      walk(c, row ? { ...b, x: at, w: size } : { ...b, y: at, h: size }, [...path, i]);
      at = add(at, size);
      if (i < x.kids.length - 1) {
        const bar: Box = row ? { ...b, x: at, w: [0, gap] } : { ...b, y: at, h: [0, gap] };
        bars.push({ key: `${path.join('.')}:${i}`, path, i, dir: x.dir, box: bar });
        at = add(at, [0, gap]);
      }
    });
  };
  walk(n, { x: [0, 0], y: [0, 0], w: [1, 0], h: [1, 0] }, []);
  return { panes, bars, splits };
}

/** CSS variables for one box: the pane / bar CSS reads --pl --pt --pw --ph. */
export const boxVars = (b: Box | undefined): Record<string, string> =>
  b ? { '--pl': len(b.x), '--pt': len(b.y), '--pw': len(b.w), '--ph': len(b.h) } : { '--pl': '0px', '--pt': '0px', '--pw': '100%', '--ph': '100%' };

/** The split at `path`. */
export function at(n: PNode, path: number[]): PNode | null {
  let x: PNode = n;
  for (const i of path) { if (x.k !== 's' || !x.kids[i]) return null; x = x.kids[i]; }
  return x;
}

/** A copy with the split at `path` given new sizes. */
export function withSizes(n: PNode, path: number[], sizes: number[]): PNode {
  if (!path.length) return n.k === 's' ? { ...n, sizes } : n;
  if (n.k !== 's') return n;
  const [i, ...rest] = path;
  return { ...n, kids: n.kids.map((c, k) => (k === i ? withSizes(c, rest, sizes) : c)) };
}

/** A copy with every pane id passed through `f`. */
export function mapIds(n: PNode, f: (id: string) => string): PNode {
  return n.k === 'p' ? leaf(f(n.id)) : { ...n, kids: n.kids.map((c) => mapIds(c, f)) };
}
