// Collections: the small store behind the left menu's section and the collection pages. A page can be in any number of them and
// never moves. Saved in .drift/collections.json in the notes folder, for every workspace. Loaded with the left menu.
import { useSyncExternalStore } from 'react';
import { fs } from './fs';
import { storeEdited } from './syncSafe';
import { cleanCollections, remapped, retagged, type Collection } from './collectionParts';
export * from './collectionParts';

export const COLL_STORE = '.drift/collections.json';
let store: Collection[] = [];
let loaded = false, readable = true;
const subs = new Set<() => void>();
/** `stillOk` (sync reload): checked right before the read is applied; false = something changed meanwhile, keep what's here. */
export async function loadCollections(stillOk?: () => boolean): Promise<void> {
  loaded = true;
  try {
    if (await fs.exists(COLL_STORE)) {
      const next = cleanCollections(JSON.parse(await fs.readText(COLL_STORE)));
      if (stillOk && !stillOk()) return;
      store = next;
    }
    readable = true;
  } catch { readable = false; }
  subs.forEach((f) => f());
}
async function save(next: Collection[]): Promise<void> {
  // A file that can't be read is somebody's list too: it's kept under another name before a new one is written.
  if (!readable) { try { await fs.copy(COLL_STORE, COLL_STORE.replace('.json', `.old-${Date.now()}.json`)); readable = true; } catch { /* nothing there after all */ } }
  storeEdited();
  store = next; subs.forEach((f) => f());
  if (!(await fs.exists('.drift'))) await fs.mkdir('.drift');
  await fs.writeText(COLL_STORE, JSON.stringify({ version: 1, collections: store }, null, 2));
  storeEdited(); // again once the write has landed (see reloadStores in App.tsx)
}
export const collections = () => store;
export function useCollections(): Collection[] {
  if (!loaded) void loadCollections();
  return useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => store);
}
export function newCollection(name: string, home: string, pages: string[] = []): Collection {
  const c: Collection = { id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name, home, pages, rules: [], match: 'all' };
  void save([...store, c]);
  return c;
}
export const setCollection = (id: string, patch: Partial<Collection>) => void save(store.map((c) => (c.id === id ? { ...c, ...patch } : c)));
export const dropCollection = (id: string) => void save(store.filter((c) => c.id !== id));
export const remapCollections = (map: (p: string) => string) => { const n = remapped(store, map); if (n) void save(n); };
export const retagCollections = (from: string, to: string) => { const n = retagged(store, from, to); if (n) void save(n); };
