// Publish to the web (Dec 20, 2026; `publishOn`): a read-only copy of a page on the Drift site (api/pages.ts, shown by api/p.ts at
// /p/<id>). The page in the notes folder stays the real copy; the site only holds what was last sent. Which pages are out there is
// kept in .drift/published.json ({ path, id, at }), never in the page itself. Uses the same site address and key as Forms.
// Loaded only when the Publish box opens.
import { fs } from './fs';
import { getSettings } from './settings';

export interface Published { path: string; id: string; at: number }
const FILE = '.drift/published.json';

export const siteBase = () => (getSettings().formsServer ?? '').trim().replace(/\/+$/, '');
export const siteReady = () => !!siteBase() && !!getSettings().formsKey;
export const pageLink = (id: string) => `${siteBase()}/p/${id}`;

/** 18 random bytes as letters and digits: long enough that nobody finds a page by guessing. */
export function newPageId(): string {
  const b = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function cleanList(x: unknown): Published[] {
  if (!Array.isArray(x)) return [];
  return x.filter((r): r is Published => !!r && typeof r.path === 'string' && typeof r.id === 'string' && /^[A-Za-z0-9_-]{12,40}$/.test(r.id))
    .map((r) => ({ path: r.path, id: r.id, at: Number(r.at) || 0 }));
}
export async function readList(): Promise<Published[]> {
  try { return cleanList(JSON.parse(await fs.readText(FILE))); } catch { return []; }
}
async function writeList(list: Published[]) {
  await fs.writeText(FILE, JSON.stringify(list, null, 2));
}
/** A page was renamed or moved (or a folder it sits in): its published copy follows it. */
export async function followRename(from: string, to: string) {
  const list = await readList();
  const map = (p: string) => (p === from || p.startsWith(from + '/') ? to + p.slice(from.length) : p);
  if (!list.some((r) => map(r.path) !== r.path)) return;
  await writeList(list.map((r) => ({ ...r, path: map(r.path) })));
}

async function call(action: string, payload: Record<string, unknown>) {
  if (!siteReady()) throw new Error('Set the Drift site address and key first.');
  let res: Response;
  try {
    res = await fetch(`${siteBase()}/api/pages`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-drift-key': getSettings().formsKey ?? '' }, body: JSON.stringify({ action, ...payload }) });
  } catch { throw new Error('Can\'t reach the Drift site. Check the address and your internet.'); }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || `The Drift site said ${res.status}.`);
}

export const testSite = () => call('ping', {});

/** Sends the page (first time or again) and remembers it. Gives back its link. */
export async function publishPage(path: string, title: string, html: string): Promise<string> {
  if (html.length > 3_400_000) throw new Error('This page is too big to publish (pictures included, it has to be under about 3 MB).');
  const list = await readList();
  const had = list.find((r) => r.path === path);
  const id = had?.id ?? newPageId();
  await call('publish', { id, title, html });
  const at = Date.now();
  await writeList(had ? list.map((r) => (r.path === path ? { ...r, at } : r)) : [...list, { path, id, at }]);
  return pageLink(id);
}

/** Takes the copy off the site; only then forgets it here. */
export async function unpublishPage(path: string): Promise<void> {
  const list = await readList();
  const had = list.find((r) => r.path === path);
  if (!had) return;
  await call('unpublish', { id: had.id });
  await writeList(list.filter((r) => r.path !== path));
}
