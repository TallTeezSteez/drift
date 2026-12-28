// "Save this to Drift" (see _send.ts). Signed-in people make their two links on /claude; their server collects waiting pages here.
import { bad, body, db, json, preflight, sha } from './_db.js';
import { personOf } from './account.js';
import { forgetEmpty, KEY, knownEmpty, MAX_SHELF, MAX_TEXT, okPath, personByKey, rememberEmpty, setupSend, titleOf, versionOf } from './_send.js';

export const OPTIONS = preflight;
const fresh = () => [...crypto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, '0')).join('');

/** The server's script: pages waiting, oldest first. */
export async function GET(req: Request): Promise<Response> {
  try {
    const key = req.headers.get('x-drift-pickup') ?? '';
    if (!KEY.test(key)) return bad('Wrong key.', 401);
    if (await knownEmpty(await sha(key))) return json({ pages: [] });
    const me = await personByKey('pick', key);
    if (!me) return bad('Wrong key. Get a new script from the Drift site, /claude.', 401);
    const rows = await db()`select id::text as id, title, folder, body, path, base from drift_sent where email = ${me.email} order by id limit 10`;
    if (!rows.length) await rememberEmpty(me.pick);
    return json({ pages: rows });
  } catch (e: any) { return bad(e?.message ?? 'Something went wrong.', e?.status ?? 500); }
}

export async function POST(req: Request): Promise<Response> {
  try {
    const b = await body(req, 1_000_000);
    const sql = db();
    if (b.action === 'got') { // written to the notes folder: nothing stays here
      const me = await personByKey('pick', req.headers.get('x-drift-pickup') ?? '');
      if (!me) return bad('Wrong key.', 401);
      const ids = (Array.isArray(b.ids) ? b.ids : []).map(String).filter((x: string) => /^\d{1,18}$/.test(x)).slice(0, 50);
      for (const id of ids) await sql`delete from drift_sent where email = ${me.email} and id = ${id}::bigint`;
      return json({ ok: true });
    }
    if (b.action === 'shelf') { // the pages in the notes right now: says which ones it needs, and forgets the ones that are gone
      const me = await personByKey('pick', req.headers.get('x-drift-pickup') ?? '');
      if (!me) return bad('Wrong key.', 401);
      const now = new Map<string, string>();
      for (const p of (Array.isArray(b.pages) ? b.pages : []).slice(0, MAX_SHELF)) if (okPath(p?.path) && KEY.test(String(p?.version))) now.set(p.path, p.version);
      const busy = await sql`select 1 from drift_sent where email = ${me.email} limit 1`;
      if (busy[0]) return json({ need: [], again: true }); // something newer is on its way to the notes: look again next time
      const have = await sql`select path, version from drift_shelf where email = ${me.email}`;
      for (const h of have) if (!now.has(h.path)) await sql`delete from drift_shelf where email = ${me.email} and path = ${h.path} and version = ${h.version}`;
      const known = new Map(have.map((h: any) => [h.path, h.version]));
      return json({ need: [...now].filter(([p, v]) => known.get(p) !== v).map(([p]) => p) });
    }
    if (b.action === 'page') {
      const me = await personByKey('pick', req.headers.get('x-drift-pickup') ?? '');
      if (!me) return bad('Wrong key.', 401);
      const text = String(b.text ?? '');
      if (!okPath(b.path) || text.length > MAX_TEXT) return bad('Bad page.');
      const n = await sql`select count(*)::int as n from drift_shelf where email = ${me.email} and path <> ${b.path}`;
      if (Number(n[0]?.n ?? 0) >= MAX_SHELF) return bad('Too many pages.');
      // Not while a save for Claude is waiting: that one is newer than what the server just read.
      await sql`insert into drift_shelf (email, path, title, body, version)
        select ${me.email}, ${b.path}, ${titleOf(b.path)}, ${text}, ${await versionOf(text)}
        where not exists (select 1 from drift_sent where email = ${me.email})
        on conflict (email, path) do update set title = excluded.title, body = excluded.body, version = excluded.version, updated_at = now()`;
      return json({ ok: true });
    }
    await setupSend();
    const me = await personOf(b.token);
    if (!me) return bad('Signed out. Sign in again.', 401);
    if (me.mustChange) return bad('Pick your own password in Drift first (Settings, Account).', 403);
    if (b.action === 'state') {
      const k = await sql`select created_at from drift_send_keys where email = ${me.email}`;
      return json({ ok: true, made: k[0]?.created_at ?? null });
    }
    if (b.action === 'make') { // new links; older ones stop working at once
      const send = fresh(), pick = fresh();
      const old = await sql`select pick_hash from drift_send_keys where email = ${me.email}`;
      await sql`insert into drift_send_keys (email, send_hash, pick_hash) values (${me.email}, ${await sha(send)}, ${await sha(pick)})
        on conflict (email) do update set send_hash = excluded.send_hash, pick_hash = excluded.pick_hash, created_at = now()`;
      if (old[0]) await forgetEmpty(old[0].pick_hash);
      return json({ ok: true, send, pick });
    }
    return bad('Unknown action.');
  } catch (e: any) { return bad(e?.message ?? 'Something went wrong.', e?.status ?? 500); }
}
