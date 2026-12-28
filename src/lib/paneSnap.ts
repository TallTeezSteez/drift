/** Snap a pane to a corner or a side (Nov 2026). Loaded only when a pane or tab is dragged, so startup stays small. */
import { type PNode, type Box, type Dir, ids, place, leaf, split, normalize, fits, reconcile } from './paneTree';

const colOf = (c: number) => c % 2, rowOf = (c: number) => c >> 1;
const isRect = (cs: number[]) => cs.length === 1 || cs.length === 4 ||
  (cs.length === 2 && (rowOf(cs[0]) === rowOf(cs[1]) || colOf(cs[0]) === colOf(cs[1])));

/** Put pane `d` in the quarters `target` (one corner, or two for a side). The other panes keep the quarters they
 *  still have and fill the empty ones (the pane above or below goes first, so "two on one side, one tall on the
 *  other" comes out the way it looks). Every pane keeps a spot; shares come back even. Up to 4 panes. A quarter nobody
 *  can fill gets a new empty pane from `fresh()` (the caller adds it), so a corner snap stays a real corner. */
export function snapTo(t: PNode, d: string, target: number[], fresh?: () => string): PNode {
  const all = ids(t);
  if (!all.includes(d) || all.length > 4 || !target.length) return t;
  const g = place(t, 0);
  const inside = (b: Box, c: number) => {
    const cx = 0.25 + 0.5 * colOf(c), cy = 0.25 + 0.5 * rowOf(c);
    return cx >= b.x[0] && cx < b.x[0] + b.w[0] && cy >= b.y[0] && cy < b.y[0] + b.h[0];
  };
  const owner: (string | null)[] = [0, 1, 2, 3].map((c) => all.find((id) => { const b = g.panes.get(id); return !!b && inside(b, c); }) ?? null);
  for (let c = 0; c < 4; c++) if (owner[c] === d) owner[c] = null;
  for (const c of target) owner[c] = d;
  const others = all.filter((id) => id !== d);
  const cellsOf = (id: string) => [0, 1, 2, 3].filter((c) => owner[c] === id);
  // A pane that had all four quarters and lost one keeps the half away from the snap.
  for (const id of others) {
    const cs = cellsOf(id);
    if (cs.length !== 3) continue;
    const pairs = [[0, 2], [1, 3], [0, 1], [2, 3]].filter((p) => p.every((c) => cs.includes(c)));
    const keep = pairs.find((p) => p.every((c) => colOf(c) !== colOf(target[0]))) ?? pairs.find((p) => p.every((c) => rowOf(c) !== rowOf(target[0]))) ?? pairs[0];
    for (const c of cs) if (!keep.includes(c)) owner[c] = null;
  }
  const homeless = others.filter((id) => !cellsOf(id).length);
  for (let c = 0; c < 4; c++) if (!owner[c] && homeless.length) owner[c] = homeless.shift()!;
  /** Fill empty quarters: first a pane right above or below grows into it, then (room permitting) a new empty pane
   *  takes it, then a pane beside it grows, and last the snapped pane itself. */
  const fill = (ok: (id: string, c: number) => boolean) => {
    for (let c = 0; c < 4; c++) {
      if (owner[c]) continue;
      const id = others.find((x) => cellsOf(x).length && isRect([...cellsOf(x), c]) && ok(x, c));
      if (id) owner[c] = id;
    }
  };
  const below = (x: string, c: number) => cellsOf(x).some((k) => colOf(k) === colOf(c));
  fill(below); fill(below);
  const firstFree = owner.findIndex((x) => !x);
  if (firstFree >= 0 && fresh && target.length === 1 && all.length < 4) { const e = fresh(); others.push(e); owner[firstFree] = e; fill(below); }
  fill(() => true);
  for (let c = 0; c < 4; c++) if (!owner[c]) owner[c] = d;
  // Still a pane with no room? Take a quarter from a pane that has two.
  while (homeless.length) {
    const big = others.find((id) => cellsOf(id).length > 1) ?? (cellsOf(d).length > 1 ? d : null);
    if (!big) break;
    const cs = cellsOf(big);
    owner[cs.find((c) => !target.includes(c)) ?? cs[cs.length - 1]] = homeless.shift()!;
  }
  const o = owner as string[];
  if (o.every((x) => x === o[0])) return leaf(o[0]);
  const two = (a: string, b: string, dir: Dir): PNode => (a === b ? leaf(a) : split(dir, [leaf(a), leaf(b)]));
  const out = o[0] !== o[1] && o[2] !== o[3]
    ? split('row', [two(o[0], o[2], 'col'), two(o[1], o[3], 'col')])
    : split('col', [two(o[0], o[1], 'row'), two(o[2], o[3], 'row')]);
  const n = normalize(out);
  return fits(n, [...all, ...others.filter((x) => !all.includes(x))]) ? n : t;
}

type P<T> = { id: string; tabs: T[]; active: string | null };

/** Snap pane `id` (or, for a tab, a new pane holding it) to `cells`. Returns the new panes, tree and the pane to focus,
 *  or a message when there's no room. Empty panes are added for corners nobody can fill. Plain data in, plain data out. */
export function snapLayout<T extends { id: string }>(panes: P<T>[], tree: PNode, cells: number[], newId: () => string,
  move: { pane: string } | { from: number; tab: string }, max: number): { panes: P<T>[]; tree: PNode; focus: number } | string {
  let next = panes.map((p) => ({ ...p }));
  let id: string;
  if ('pane' in move) id = move.pane;
  else {
    const src = next[move.from];
    const tab = src?.tabs.find((t) => t.id === move.tab);
    if (!src || !tab) return '';
    if (src.tabs.length === 1) id = src.id;
    else {
      if (next.length >= max) return `Up to ${max} panes. Drop the tab on a pane, or close a pane first.`;
      const tabs = src.tabs.filter((t) => t.id !== move.tab);
      next[move.from] = { ...src, tabs, active: src.active === move.tab ? tabs[0]?.id ?? null : src.active };
      id = newId();
      next.push({ id, tabs: [tab], active: tab.id });
    }
  }
  const made: string[] = [];
  const t = snapTo(reconcile(tree, next.map((p) => p.id)), id, cells, () => { const n = newId(); made.push(n); return n; });
  next = [...next, ...made.map((n) => ({ id: n, tabs: [] as T[], active: null }))];
  return { panes: next, tree: t, focus: next.findIndex((p) => p.id === id) };
}
