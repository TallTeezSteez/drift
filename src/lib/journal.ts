// Journal: one page a day, a plain file named by its day in Notes/Journal (the same names Obsidian's daily notes use).
// Pure parts only: App.tsx needs them at startup. The screen is src/fresh/Journal.tsx. Tests: npm run test:journal.
import type { Entry } from './fs';

export const JOURNAL = 'Notes/Journal';
const two = (n: number) => String(n).padStart(2, '0');
export const isoDay = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
/** Noon, so a clock change never lands on the day before. */
export const dayDate = (day: string) => new Date(`${day}T12:00:00`);
export const addDays = (day: string, n: number) => { const d = dayDate(day); d.setDate(d.getDate() + n); return isoDay(d); };
export const realDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(dayDate(s).getTime()) && isoDay(dayDate(s)) === s;
/** Each workspace has its own journal: Notes/Journal, or Spaces/<name>/Journal (`home` = that workspace's folder). */
export const journalDir = (home?: string | null) => (home ? `${home}/Journal` : JOURNAL);
export const isJournalDir = (dir: string) => /^(Notes|Spaces\/[^/]+)\/Journal$/.test(dir);
export const journalPath = (day: string, home?: string | null) => `${journalDir(home)}/${day}.md`;
/** The day a journal page is for, or null for any other page. */
export function journalDay(path: string): string | null {
  const m = /^(?:Notes|Spaces\/[^/]+)\/Journal\/(\d{4}-\d{2}-\d{2})\.md$/.exec(path);
  return m && realDay(m[1]) ? m[1] : null;
}
/** Sunday to Saturday around a day. */
export const weekOf = (day: string) => { const s = addDays(day, -dayDate(day).getDay()); return Array.from({ length: 7 }, (_, i) => addDays(s, i)); };
/** "Wednesday, December 16" (with the year when it isn't this one), or the short "Wed, Dec 16" for tabs. */
export function dayWords(day: string, short = false): string {
  const d = dayDate(day), w = short ? 'short' : 'long';
  return d.toLocaleDateString(undefined, { weekday: w, month: w, day: 'numeric', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
}
/** The days that have a page. */
export function writtenDays(tree: Entry[], home?: string | null): Set<string> {
  const at = journalDir(home), find = (l: Entry[]): Entry | undefined => { for (const e of l) { if (e.path === at) return e; if (at.startsWith(`${e.path}/`)) return find(e.children ?? []); } return undefined; };
  const dir = find(tree);
  return new Set((dir?.children ?? []).map((e) => journalDay(e.path)).filter((d): d is string => !!d));
}
/** True when the folder holds only day pages. Then the Journal row is its home and it stays out of the folder list. */
export const onlyDays = (e: Entry) => isJournalDir(e.path) && !!e.children?.length && e.children.every((x) => !!journalDay(x.path) || x.name.startsWith('.') || x.name === 'attachments');
