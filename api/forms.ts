// Drift-only actions (need the key): ping, publish, answers, unpublish.
import { bad, body, db, json, preflight, setup, sha } from './_db.js';

export const OPTIONS = preflight;

export async function POST(req: Request): Promise<Response> {
  const want = process.env.DRIFT_FORMS_KEY;
  if (!want) return bad('The forms site has no key yet (DRIFT_FORMS_KEY is missing in Vercel).', 500);
  const got = req.headers.get('x-drift-key') ?? '';
  if ((await sha(got)) !== (await sha(want))) return bad('Wrong key. Check the key in the Share tab.', 401);
  try {
    const b = await body(req);
    await setup();
    const sql = db();
    const id = String(b.id ?? '');
    if (b.action === 'ping') return json({ ok: true });
    if (!/^[A-Za-z0-9_-]{6,40}$/.test(id)) return bad('Bad form id.');
    if (b.action === 'publish') {
      const s = b.settings ?? {};
      const settings = { open: !!s.open, closesAt: s.closesAt || null, max: Number(s.max) || null, onePerDevice: !!s.onePerDevice };
      const pw = s.password ? await sha(`${id}:${s.password}`) : null;
      await sql`insert into drift_forms (id, def, settings, pw_hash) values (${id}, ${JSON.stringify(b.def)}, ${JSON.stringify(settings)}, ${pw})
        on conflict (id) do update set def = excluded.def, settings = excluded.settings, pw_hash = excluded.pw_hash, updated_at = now()`;
      return json({ ok: true });
    }
    if (b.action === 'answers') {
      const since = Number(b.since) || 0;
      const rows = await sql`select id, extract(epoch from at) * 1000 as at, data from drift_answers where form_id = ${id} and id > ${since} order by id limit 500`;
      return json({ answers: rows.map((r: any) => ({ id: Number(r.id), at: Math.round(Number(r.at)), answers: r.data })) });
    }
    if (b.action === 'unpublish') {
      await sql`delete from drift_forms where id = ${id}`;
      return json({ ok: true });
    }
    return bad('Unknown action.');
  } catch (e: any) {
    return bad(e?.message ?? 'Something went wrong.', e?.status ?? 500);
  }
}
