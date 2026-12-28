// Collections, the pure parts: which pages are in one, and keeping them right when things are renamed.  npm run test:collections
// A collection is a list of pages picked by hand, plus rules that add pages by themselves ("tag is job", "name has quote").
export type RuleBy = 'tag' | 'name' | 'folder' | 'kind' | 'edited';
export interface Rule { by: RuleBy; is: string }
export interface Collection {
  id: string; name: string;
  /** The folder of the workspace it belongs to. '' = the notes folder. */
  home: string;
  pages: string[];
  rules: Rule[];
  /** Every rule has to fit, or any one of them. */
  match: 'all' | 'any';
}
export interface PageFacts { path: string; name: string; tags: string[]; kind: string; modified?: number }

const DAY = 86_400_000;
export function ruleFits(r: Rule, f: PageFacts, now: number): boolean {
  const want = r.is.trim().toLowerCase();
  if (!want) return false; // a rule that isn't filled in yet adds nothing
  if (r.by === 'tag') return f.tags.some((t) => t.toLowerCase() === want.replace(/^#/, ''));
  if (r.by === 'name') return f.name.toLowerCase().includes(want);
  if (r.by === 'folder') return f.path.toLowerCase().startsWith(`${want}/`);
  if (r.by === 'kind') return f.kind === want;
  const days = Number(want);
  return days > 0 && now - (f.modified ?? 0) <= days * DAY;
}
/** Picked by hand, or the rules say so. */
export function inCollection(c: Collection, f: PageFacts, now = Date.now()): boolean {
  if (c.pages.includes(f.path)) return true;
  const rules = c.rules.filter((r) => r.is.trim());
  return rules.length > 0 && (c.match === 'any' ? rules.some((r) => ruleFits(r, f, now)) : rules.every((r) => ruleFits(r, f, now)));
}

/** Whatever is in the file, made safe to use. */
export function cleanCollections(raw: unknown): Collection[] {
  const list = (raw as { collections?: unknown })?.collections;
  if (!Array.isArray(list)) return [];
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const seen = new Set<string>();
  return list.flatMap((c): Collection[] => {
    const id = str(c?.id), name = str(c?.name).trim();
    if (!id || !name || seen.has(id)) return [];
    seen.add(id);
    return [{
      ...c, id, name, home: str(c.home), match: c.match === 'any' ? 'any' : 'all',
      pages: [...new Set((Array.isArray(c.pages) ? c.pages : []).filter((p: unknown): p is string => typeof p === 'string' && !!p))] as string[],
      rules: (Array.isArray(c.rules) ? c.rules : []).filter((r: Rule) => ['tag', 'name', 'folder', 'kind', 'edited'].includes(r?.by)).map((r: Rule) => ({ by: r.by, is: str(r.is) })),
    }];
  });
}
/** A page or folder was renamed or moved: hand-picked pages and folder rules follow it. Null = nothing to change. */
export function remapped(list: Collection[], map: (p: string) => string): Collection[] | null {
  let did = false;
  const m = (p: string) => { const n = map(p); if (n !== p) did = true; return n; };
  const next = list.map((c) => ({ ...c, home: c.home ? m(c.home) : c.home, pages: c.pages.map(m), rules: c.rules.map((r) => (r.by === 'folder' ? { ...r, is: m(r.is) } : r)) }));
  return did ? next : null;
}
export function retagged(list: Collection[], from: string, to: string): Collection[] | null {
  if (!list.some((c) => c.rules.some((r) => r.by === 'tag' && r.is === from))) return null;
  return list.map((c) => ({ ...c, rules: c.rules.map((r) => (r.by === 'tag' && r.is === from ? { ...r, is: to } : r)) }));
}
