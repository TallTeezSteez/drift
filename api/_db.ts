// Shared bits for the Drift Forms API (Vercel functions). Answers are held in Neon (Postgres) only until
// Drift pulls them into the owner's folder. DATABASE_URL comes from the Neon storage hooked up in Vercel;
// DRIFT_FORMS_KEY is the key Drift sends to publish forms and read answers.
import { neon } from '@neondatabase/serverless';

let ready: Promise<void> | null = null;
export function db() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('The forms site has no database yet (DATABASE_URL is missing in Vercel).');
  return neon(url);
}
export function setup(): Promise<void> {
  ready ??= (async () => {
    const sql = db();
    await sql`create table if not exists drift_forms (
      id text primary key, def jsonb not null, settings jsonb not null, pw_hash text, updated_at timestamptz not null default now())`;
    await sql`create table if not exists drift_answers (
      id bigserial primary key, form_id text not null references drift_forms(id) on delete cascade,
      at timestamptz not null default now(), device text, data jsonb not null)`;
    await sql`create index if not exists drift_answers_form on drift_answers(form_id, id)`;
    // Spam limits: one row per answer sent or wrong password, keyed by form + a hash of the sender's address.
    await sql`create table if not exists drift_hits (k text not null, at timestamptz not null default now())`;
    await sql`create index if not exists drift_hits_k on drift_hits(k, at)`;
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

/** Published pages (Publish to the web): a read-only copy of one page, by a hard-to-guess id. Drift is the real copy;
 *  Unpublish deletes the row. Its own table, made the first time a page is published or opened. */
let pagesReady: Promise<void> | null = null;
export function setupPages(): Promise<void> {
  pagesReady ??= (async () => {
    await db()`create table if not exists drift_pages (
      id text primary key, title text not null, html text not null, updated_at timestamptz not null default now())`;
  })().catch((e) => { pagesReady = null; throw e; });
  return pagesReady;
}

export async function sha(s: string): Promise<string> {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type, x-drift-key, x-form-pw',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cache-control': 'no-store',
};
export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...CORS } });
export const preflight = () => new Response(null, { status: 204, headers: CORS });
export const bad = (error: string, status = 400) => json({ error }, status);

/** Reads a JSON body, refusing anything over `max` characters (256 kB unless told otherwise). */
export async function body(req: Request, max = 256_000): Promise<any> {
  const t = await req.text();
  if (t.length > max) throw Object.assign(new Error('Too big.'), { status: 413 });
  try { return JSON.parse(t || '{}'); } catch { throw Object.assign(new Error('Bad request.'), { status: 400 }); }
}

/** A stand-in for the sender (hash of their address, never the address itself). */
export async function who(req: Request, formId: string): Promise<string> {
  const ip = req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  return (await sha(`${formId}:${ip}`)).slice(0, 24);
}

/** True if `key` has hit `limit` in the last `minutes`. */
export async function tooMany(key: string, limit: number, minutes: number): Promise<boolean> {
  const rows = await db()`select count(*)::int as n from drift_hits where k = ${key} and at > now() - make_interval(mins => ${minutes})`;
  return Number(rows[0]?.n ?? 0) >= limit;
}

/** Counts one hit for `key` (and clears out hits older than a day now and then). */
export async function hit(key: string): Promise<void> {
  const sql = db();
  await sql`insert into drift_hits (k) values (${key})`;
  if (Math.random() < 0.05) await sql`delete from drift_hits where at < now() - interval '1 day'`;
}

/** Keeps only answers to real questions, in the shapes Drift uses (text, number, list of text, small object), size-capped. */
export function cleanAnswers(def: any, a: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!a || typeof a !== 'object' || Array.isArray(a)) return out;
  // Repeat groups save one answer per copy as <prefix><n><item id> (forms-core 2), so those ids count too.
  const idsOf = (q: any): string[] => q.type === 'group'
    ? Array.from({ length: Math.min(50, Math.max(1, Number(q.max) || 12)) }, (_, i) => (q.items ?? []).map((it: any) => `${q.prefix ?? q.id}${i + 1}${it.id}`)).flat()
    : q.type === 'text' || q.type === 'photo' ? [] : [q.id];
  const ids = new Set<string>((def?.pages ?? []).flatMap((p: any) => (p.items ?? []).flatMap(idsOf)));
  const str = (x: unknown) => (typeof x === 'string' ? x.slice(0, 10_000) : typeof x === 'number' && Number.isFinite(x) ? String(x) : null);
  for (const [k, v] of Object.entries(a as Record<string, unknown>)) {
    if (!ids.has(k)) continue;
    if (v === null || typeof v === 'string') out[k] = v === null ? null : v.slice(0, 10_000);
    else if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (Array.isArray(v)) out[k] = v.slice(0, 200).map(str).filter((x) => x !== null);
    else if (typeof v === 'object') {
      const o: Record<string, string> = {};
      for (const [kk, vv] of Object.entries(v as Record<string, unknown>).slice(0, 20)) { const t = str(vv); if (t !== null) o[kk.slice(0, 40)] = t; }
      out[k] = o;
    }
  }
  return out;
}
