// Version history: the plain rules (no app imports), so `npm run test:history` can check them.
// The file work is in history.ts (lazy) and src-tauri/src/history.rs.

/** Pages bigger than this get no copies (same cap as the Rust side). */
export const MAX_BYTES = 2 * 1024 * 1024;
/** Copies kept per page at most (oldest go first; the newest always stays). */
export const MAX_PER_PAGE = 100;
/** Settings > Editor > Version history choices. */
export const EVERY_CHOICES = [1, 5, 15, 30];
export const KEEP_CHOICES = [3, 7, 14, 30];

/** Minutes between copies (setting `historyEvery`); anything odd = the default 5. */
export const everyMinutes = (v: unknown) => (EVERY_CHOICES.includes(v as number) ? (v as number) : 5);
/** Days copies are kept (setting `historyKeep`); anything odd = the default 7. */
export const keepDays = (v: unknown) => (KEEP_CHOICES.includes(v as number) ? (v as number) : 7);

const p2 = (n: number) => String(n).padStart(2, '0');
/** "YYYYMMDD-HHMMSS" in UTC: the name of a copy (the extension is added by the file side). UTC so the newest copy is
 *  always the last name, even across a daylight-saving change or a time zone move. The panel shows local time. */
export function stampName(d = new Date()): string {
  return `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}-${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}${p2(d.getUTCSeconds())}`;
}
/** The moment in a copy's name ("20261130-101500.md", "20261130-101500-2.md", UTC), or null when it isn't one. */
export function nameTime(name: string): Date | null {
  const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})(?:-\d+)?\./.exec(name);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** What is known about a page's newest copy: when it was written, and its text once read (null = not read yet). */
export type Newest = { at: number; text: string | null; name?: string } | null;
/**
 * Rule 2 (after a save): keep the text just saved?
 * - 'big': over the size cap, never
 * - 'wait': the newest copy is younger than the interval
 * - 'read': the interval has passed but the newest copy's text isn't known yet (read it, then ask again)
 * - 'same': identical to the newest copy
 * - 'keep': make a copy
 */
export function decide(newest: Newest, text: string, now: number, everyMs: number): 'big' | 'wait' | 'read' | 'same' | 'keep' {
  if (text.length > MAX_BYTES) return 'big';
  if (!newest) return 'keep';
  if (now - newest.at < everyMs) return 'wait';
  if (newest.text === null) return 'read';
  return newest.text === text ? 'same' : 'keep';
}
/** Rule 3 (before a Restore): keep the current text unless it is exactly the newest copy already. */
export function decideNow(newest: Newest, text: string): 'big' | 'read' | 'same' | 'keep' {
  if (text.length > MAX_BYTES) return 'big';
  if (!newest) return 'keep';
  if (newest.text === null) return 'read';
  return newest.text === text ? 'same' : 'keep';
}

/** What Restore needs from the file side (history.ts gives the real one; the test gives a stand-in). */
export interface KeepIO {
  /** The page's newest copy as it is on disk now (not a cached guess). */
  newest(): Promise<Newest>;
  /** Fills in the newest copy's text. */
  fill(n: NonNullable<Newest>): Promise<void>;
  /** Writes a new copy; throws when it couldn't. */
  save(text: string): Promise<void>;
}
/**
 * Rule 3, done: keep the current text before a Restore. 'kept' = a new copy was written, 'same' = the newest copy already
 * is this exact text, 'big' = over the cap, nothing kept. Anything that goes wrong throws. Restore may only go ahead on
 * 'kept' or 'same'.
 */
export async function keepCurrent(io: KeepIO, text: string): Promise<'kept' | 'same' | 'big'> {
  const n = await io.newest();
  let d = decideNow(n, text);
  if (d === 'read' && n) { await io.fill(n); d = decideNow(n, text); }
  if (d === 'big' || d === 'same') return d;
  if (d !== 'keep') throw new Error('The newest copy could not be read.');
  await io.save(text);
  return 'kept';
}

/** "just now", "5 minutes ago", "2 hours ago", "yesterday", "4 days ago". */
export function ago(at: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'} ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

/** File name for "Open as a new page": "Truck list (version 2026-11-30 1015).md". No characters Windows refuses. */
export function versionFileName(page: string, at: Date): string {
  const name = page.split('/').pop() ?? page;
  const m = /^(.*?)((?:\.drawio)?\.[A-Za-z0-9]+)$/.exec(name);
  const [s, x] = m && m[1] ? [m[1], m[2]] : [name, ''];
  return `${s} (version ${at.getFullYear()}-${p2(at.getMonth() + 1)}-${p2(at.getDate())} ${p2(at.getHours())}${p2(at.getMinutes())})${x}`;
}
