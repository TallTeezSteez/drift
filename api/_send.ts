// "Save this to Drift" and "open my ... page": pages Claude sends wait in drift_sent until the person's own server picks them up and
// writes them into the notes folder. drift_shelf = a copy of the pages Claude may open again: only pages it saved (and Notes/Reference),
// never the rest of the notes. The server keeps the shelf in step, so it has the person's own edits and loses pages they delete.
// Two keys per account, only their hashes kept: the Claude key (in the connection's address) and the pick-up key (in the script).
import { getCache } from '@vercel/functions';
import { db, sha } from './_db.js';
import { setupAccounts } from './account.js';

let ready: Promise<void> | null = null;
export function setupSend(): Promise<void> {
  ready ??= (async () => {
    await setupAccounts();
    const sql = db();
    await sql`create table if not exists drift_send_keys (
      email text primary key references drift_users(email) on delete cascade,
      send_hash text not null unique, pick_hash text not null unique, created_at timestamptz not null default now())`;
    await sql`create table if not exists drift_sent (
      id bigserial primary key, email text not null references drift_users(email) on delete cascade,
      title text not null, folder text not null, body text not null, created_at timestamptz not null default now())`;
    await sql`create index if not exists drift_sent_email on drift_sent(email, id)`;
    // An update: which page it is for, and the version Claude had open (the server compares it before writing over anything).
    await sql`alter table drift_sent add column if not exists path text`;
    await sql`alter table drift_sent add column if not exists base text`;
    await sql`create table if not exists drift_shelf (
      email text not null references drift_users(email) on delete cascade,
      path text not null, title text not null, body text not null, version text not null,
      updated_at timestamptz not null default now(), primary key (email, path))`;
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

export const KEY = /^[0-9a-f]{64}$/;
export const MAX_TEXT = 200_000, MAX_WAITING = 100, MAX_SHELF = 500;

/** The server asks every few minutes, and each question to the database keeps it awake (its free hours are limited). So "nothing is
 *  waiting" is remembered for up to an hour, and forgotten the moment a page is sent. Losing the note only costs one question. */
const hour = 3600;
export async function knownEmpty(pickHash: string): Promise<boolean> { try { return (await getCache({ namespace: 'drift-send' }).get(pickHash)) === 'empty'; } catch { return false; } }
export async function rememberEmpty(pickHash: string): Promise<void> { try { await getCache({ namespace: 'drift-send' }).set(pickHash, 'empty', { ttl: hour }); } catch { /* asks the database next time */ } }
export async function forgetEmpty(pickHash: string): Promise<void> { try { await getCache({ namespace: 'drift-send' }).delete(pickHash); } catch { /* at most an hour late */ } }

// eslint-disable-next-line no-control-regex
const BAD = /[\\/:*?"<>|\u0000-\u001f\u007f]+/g;
/** A name that is safe as a file or folder on Windows, Mac and Linux. */
export function cleanName(s: unknown, max = 100): string {
  const t = [...String(s ?? '').normalize('NFC').replace(BAD, '-').replace(/\s+/g, ' ').trim()].slice(0, max).join('').replace(/^[.\s~]+|[.\s]+$/g, '');
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(t) ? `${t}_` : t;
}
/** Folders under Notes, at most three deep. "Notes/Hunting" and "Hunting" are the same place. */
export function cleanFolder(s: unknown): string {
  const parts = String(s ?? '').split(/[\\/]+/).map((p) => cleanName(p, 60)).filter(Boolean);
  if (/^notes$/i.test(parts[0] ?? '')) parts.shift();
  return parts.slice(0, 3).join('/') || 'From Claude';
}
/** The page as it will be saved: marked as Claude's in its properties, without a first heading that only repeats the title. */
export function pageText(title: string, text: string): string {
  let t = text.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '').trim();
  let props = '';
  const fm = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(t);
  if (fm) { props = fm[1].split('\n').filter((l) => !/^(source|saved)\s*:/i.test(l)).join('\n').trim(); t = t.slice(fm[0].length).trim(); }
  const h = /^#\s+(.+?)\s*#*\s*(?:\n|$)/.exec(t);
  if (h && h[1].trim().toLowerCase() === title.toLowerCase()) t = t.slice(h[0].length).trim();
  return `---\n${props ? `${props}\n` : ''}source: Claude\n---\n\n${t}\n`;
}

export async function personByKey(which: 'send' | 'pick', key: string): Promise<{ email: string; pick: string } | null> {
  if (!KEY.test(key)) return null;
  await setupSend();
  const h = await sha(key), sql = db();
  const rows = which === 'send'
    ? await sql`select email, pick_hash from drift_send_keys where send_hash = ${h}`
    : await sql`select email, pick_hash from drift_send_keys where pick_hash = ${h}`;
  return rows[0] ? { email: rows[0].email, pick: rows[0].pick_hash } : null;
}

// The same two steps as words() in public/drift-pickup.sh: both sides must get the same version for the same page.
export const words = (text: string) => text.replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/, '').replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '');
export const versionOf = (text: string) => sha(words(text));
export const titleOf = (path: string) => path.split('/').pop()!.replace(/\.md$/i, '');
export const folderOf = (path: string) => path.split('/').slice(0, -1).join('/');
/** A page's place under Notes, as the server reports it. */
export const okPath = (p: unknown): p is string => typeof p === 'string' && p.length <= 400 && /\.md$/i.test(p) && p.split('/').every((x) => x && !x.startsWith('.') && x === x.replace(BAD, '-'));
