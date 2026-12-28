// Notebooks: the folders inside Notes. A notebook holds sections (its folders), sections hold subsections
// (their folders), and the notes inside are "pages". Numbers (1, 1.1, 1.2, 2…) come from the order kept here.
// Everything stays plain folders and files; this only adds a color, an icon and the section order,
// saved in .drift/notebooks.json in the notes folder.
import { useSyncExternalStore } from 'react';
import { fs, ATTACH, type Entry } from './fs';
import { storeEdited } from './syncSafe';

export const NB_ROOT = 'Notes';
export const NB_STORE = '.drift/notebooks.json';

/** Theme color names (CSS variables), so notebooks follow Mocha / Latte. */
export const NB_COLORS = ['blue', 'teal', 'green', 'peach', 'pink', 'accent', 'yellow', 'red'] as const;
export const NB_COLOR_NAMES: Record<string, string> = { blue: 'Blue', teal: 'Teal', green: 'Green', peach: 'Orange', pink: 'Pink', accent: 'Purple', yellow: 'Yellow', red: 'Red' };
/** Section colors cycle through these, by section number. */
export const SEC_COLORS = ['blue', 'peach', 'green', 'pink', 'teal', 'yellow'];
export const NB_ICONS = ['book', 'wrench', 'layers', 'house', 'target', 'briefcase', 'heart', 'code', 'star', 'tent'] as const;
export type NbIcon = (typeof NB_ICONS)[number];

export interface NbMeta { color?: string; icon?: NbIcon }
interface Store { meta: Record<string, NbMeta>; order: Record<string, string[]> }

let store: Store = { meta: {}, order: {} };
let loaded = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

/** `stillOk` (sync reload): checked right before the read is applied; false = something changed meanwhile, keep what's here. */
export async function loadNotebooks(stillOk?: () => boolean): Promise<void> {
  try {
    if (await fs.exists(NB_STORE)) {
      const j = JSON.parse(await fs.readText(NB_STORE));
      if (stillOk && !stillOk()) return;
      store = { meta: j.meta ?? {}, order: j.order ?? {} };
    }
  } catch { /* unreadable: start fresh, the file is left alone until the next change */ }
  loaded = true;
  emit();
}

async function save(next: Store) {
  storeEdited();
  store = next;
  emit();
  try {
    if (!(await fs.exists('.drift'))) await fs.mkdir('.drift');
    await fs.writeText(NB_STORE, JSON.stringify(store, null, 2));
  } catch { /* a failed save only loses colors/order, never notes */ }
  storeEdited(); // again once the write has landed (see reloadStores in App.tsx)
}

export function useNotebookStore(): Store {
  if (!loaded) { loaded = true; void loadNotebooks(); }
  return useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => store);
}

export function setNotebookMeta(path: string, patch: NbMeta) {
  void save({ ...store, meta: { ...store.meta, [path]: { ...store.meta[path], ...patch } } });
}

/** Keeps colors and order when a notebook or section is renamed or moved. */
export function remapNotebooks(map: (p: string) => string) {
  const meta = Object.fromEntries(Object.entries(store.meta).map(([k, v]) => [map(k), v]));
  const order: Record<string, string[]> = {};
  for (const [dir, names] of Object.entries(store.order)) {
    const nd = map(dir);
    order[nd] = names.map((n) => { const full = map(`${dir}/${n}`); return full.slice(full.lastIndexOf('/') + 1); });
  }
  if (JSON.stringify(meta) !== JSON.stringify(store.meta) || JSON.stringify(order) !== JSON.stringify(store.order)) void save({ meta, order });
}

const visible = (e: Entry) => e.name !== ATTACH && !e.name.startsWith('.');

/** Folders in their saved order; new ones go at the end, A to Z. */
export function orderedDirs(dir: string, children: Entry[]): Entry[] {
  const dirs = children.filter((e) => e.dir && visible(e));
  const saved = store.order[dir] ?? [];
  const known = saved.map((n) => dirs.find((d) => d.name === n)).filter(Boolean) as Entry[];
  const rest = dirs.filter((d) => !saved.includes(d.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return [...known, ...rest];
}

/** Moves a section (or notebook) one place up or down. */
export function moveSection(dir: string, siblings: Entry[], name: string, by: -1 | 1) {
  const names = orderedDirs(dir, siblings).map((e) => e.name);
  const i = names.indexOf(name);
  const j = i + by;
  if (i < 0 || j < 0 || j >= names.length) return;
  [names[i], names[j]] = [names[j], names[i]];
  void save({ ...store, order: { ...store.order, [dir]: names } });
}

/** A new notebook or section goes at the end (after the ones already there), not in A-Z order. */
export function appendSection(dir: string, siblings: Entry[], name: string) {
  const names = orderedDirs(dir, siblings).map((e) => e.name).filter((n) => n !== name);
  void save({ ...store, order: { ...store.order, [dir]: [...names, name] } });
}

export function notebooksOf(tree: Entry[]): Entry[] {
  const notes = tree.find((e) => e.path === NB_ROOT);
  return orderedDirs(NB_ROOT, notes?.children ?? []);
}
/** Pages sitting right in Notes, outside any notebook. */
export function loosePages(tree: Entry[]): Entry[] {
  const notes = tree.find((e) => e.path === NB_ROOT);
  return (notes?.children ?? []).filter((e) => !e.dir && visible(e));
}

export function nbColor(path: string, index: number): string {
  return store.meta[path]?.color ?? NB_COLORS[index % NB_COLORS.length];
}
export function nbIcon(path: string): NbIcon {
  return store.meta[path]?.icon ?? 'book';
}
export function sectionColor(n: number): string {
  return SEC_COLORS[(n - 1) % SEC_COLORS.length];
}

/** Which notebook a path is in (the notebook's path), or null. */
export function notebookOf(path: string): string | null {
  const parts = path.split('/');
  return parts[0] === NB_ROOT && parts.length >= 2 ? `${NB_ROOT}/${parts[1]}` : null;
}

export function countPages(e: Entry): number {
  return (e.children ?? []).reduce((n, c) => n + (!visible(c) ? 0 : c.dir ? countPages(c) : 1), 0);
}
export function lastEdited(e: Entry): number {
  return (e.children ?? []).reduce((m, c) => Math.max(m, c.dir ? lastEdited(c) : c.modified ?? 0), e.modified ?? 0);
}

/** Sets the section order of a notebook or section in one go (used by the sample library). */
export function setSectionOrder(dir: string, names: string[]) {
  void save({ ...store, order: { ...store.order, [dir]: names } });
}
