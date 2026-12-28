// Public: the shared form page loads a form (GET) and sends answers (POST). No key; the form id is the link.
import { bad, body, cleanAnswers, db, hit, json, preflight, setup, sha, tooMany, who } from './_db.js';

export const OPTIONS = preflight;

async function load(id: string) {
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(id)) return null;
  await setup();
  const rows = await db()`select def, settings, pw_hash, (select count(*) from drift_answers where form_id = ${id}) as n from drift_forms where id = ${id}`;
  return rows[0] ?? null;
}
function closed(s: any, n: number): string {
  if (!s.open) return 'This form isn\'t taking answers right now.';
  if (s.closesAt && Date.now() > Date.parse(s.closesAt)) return 'This form closed.';
  if (s.max && n >= s.max) return 'This form already has all the answers it needs.';
  return '';
}

export async function GET(req: Request): Promise<Response> {
  try {
    const u = new URL(req.url);
    const id = u.searchParams.get('id') ?? '';
    const f = await load(id);
    if (!f) return bad('This link doesn\'t work anymore.', 404);
    if (f.pw_hash) {
      // The password comes in a header (never in the web address, so it stays out of logs). 10 wrong tries per 10 minutes.
      const pw = req.headers.get('x-form-pw') ?? '';
      if (!pw) return json({ needPassword: true, title: f.def?.title ?? '' }, 401);
      const key = `p:${id}:${await who(req, id)}`;
      if (await tooMany(key, 10, 10)) return bad('Too many wrong tries. Wait 10 minutes and try again.', 429);
      if ((await sha(`${id}:${pw}`)) !== f.pw_hash) { await hit(key); return json({ needPassword: true, title: f.def?.title ?? '' }, 401); }
    }
    const why = closed(f.settings, Number(f.n));
    return json({ def: f.def, closed: why || null, onePerDevice: !!f.settings.onePerDevice });
  } catch (e: any) { return bad(e?.message ?? 'Something went wrong.', 500); }
}

export async function POST(req: Request): Promise<Response> {
  try {
    const b = await body(req, 64_000);
    const id = String(b.id ?? '');
    const f = await load(id);
    if (!f) return bad('This link doesn\'t work anymore.', 404);
    const sender = await who(req, id);
    if (f.pw_hash) {
      const key = `p:${id}:${sender}`;
      if (await tooMany(key, 10, 10)) return bad('Too many wrong tries. Wait 10 minutes and try again.', 429);
      if ((await sha(`${id}:${typeof b.pw === 'string' ? b.pw : ''}`)) !== f.pw_hash) { await hit(key); return bad('Wrong password.', 401); }
    }
    // Spam limits: 5 answers per person per 10 minutes, 200 per form per hour.
    if (await tooMany(`a:${id}:${sender}`, 5, 10)) return bad('You\'ve sent this form a lot just now. Wait a few minutes and try again.', 429);
    if (await tooMany(`f:${id}`, 200, 60)) return bad('This form is getting too many answers right now. Try again later.', 429);
    const why = closed(f.settings, Number(f.n));
    if (why) return bad(why, 403);
    const device = typeof b.device === 'string' ? b.device.slice(0, 64) : null;
    const sql = db();
    if (f.settings.onePerDevice && device) {
      const seen = await sql`select 1 from drift_answers where form_id = ${id} and device = ${device} limit 1`;
      if (seen.length) return bad('You already answered this form.', 409);
    }
    if (!b.answers || typeof b.answers !== 'object' || Array.isArray(b.answers)) return bad('No answers.');
    // Keep only answers to questions that are really on the form, in shapes Drift knows, size-capped.
    const clean = cleanAnswers(f.def, b.answers);
    await sql`insert into drift_answers (form_id, device, data) values (${id}, ${device}, ${JSON.stringify(clean)})`;
    await hit(`a:${id}:${sender}`);
    await hit(`f:${id}`);
    return json({ ok: true });
  } catch (e: any) { return bad(e?.message ?? 'Something went wrong.', e?.status ?? 500); }
}
