// Drift-only (needs the key): publish a page to the web, or take it down. The page is sent as finished, cleaned HTML
// (Drift renders it the way it prints); /p/<id> shows it read-only with no scripts at all (api/p.ts).
import { bad, body, db, json, preflight, setupPages, sha } from './_db.js';

export const OPTIONS = preflight;

export async function POST(req: Request): Promise<Response> {
  const want = process.env.DRIFT_FORMS_KEY;
  if (!want) return bad('The Drift site has no key yet (DRIFT_FORMS_KEY is missing in Vercel).', 500);
  const got = req.headers.get('x-drift-key') ?? '';
  if ((await sha(got)) !== (await sha(want))) return bad('Wrong key. Check the key in Settings › Connections.', 401);
  try {
    const b = await body(req, 3_500_000); // pictures come inside the page, so allow a few MB
    const id = String(b.id ?? '');
    if (b.action === 'ping') return json({ ok: true });
    if (!/^[A-Za-z0-9_-]{12,40}$/.test(id)) return bad('Bad page id.');
    await setupPages();
    const sql = db();
    if (b.action === 'publish') {
      const title = String(b.title ?? '').slice(0, 300) || 'Untitled';
      const html = String(b.html ?? '');
      if (!html) return bad('The page is empty.');
      await sql`insert into drift_pages (id, title, html) values (${id}, ${title}, ${html})
        on conflict (id) do update set title = excluded.title, html = excluded.html, updated_at = now()`;
      return json({ ok: true });
    }
    if (b.action === 'unpublish') {
      await sql`delete from drift_pages where id = ${id}`;
      return json({ ok: true });
    }
    return bad('Unknown action.');
  } catch (e: any) {
    return bad(e?.message ?? 'Something went wrong.', e?.status ?? 500);
  }
}
