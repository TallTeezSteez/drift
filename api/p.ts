// Public: a published page, read-only, at /p/<id> (vercel.json rewrite). The HTML was cleaned in Drift; on top of that the
// page runs with a sandbox and a policy that allows no scripts, frames or forms, and nothing from other sites but pictures.
import { db, setupPages } from './_db.js';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'content-security-policy': "default-src 'none'; img-src data: https:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; sandbox allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex, nofollow',
  'cache-control': 'public, max-age=60',
};
const page = (title: string, inner: string, when?: Date) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${esc(title)}</title>
<style>
:root { color-scheme: light dark; --ink: #1d2433; --muted: #5d6677; --line: #dfe3ea; --paper: #fbfbf9; --code: #f0f1f4; --link: #2f5fb3; }
@media (prefers-color-scheme: dark) { :root { --ink: #e3e6ee; --muted: #9aa3b5; --line: #2c3240; --paper: #15181f; --code: #1f2430; --link: #8fb4f5; } }
* { box-sizing: border-box; }
body { margin: 0; background: var(--paper); color: var(--ink); font: 17px/1.65 Georgia, 'Source Serif 4', 'Times New Roman', serif; }
main { max-width: 720px; margin: 0 auto; padding: 56px 24px 40px; }
h1, h2, h3, h4 { font-family: system-ui, 'Segoe UI', sans-serif; line-height: 1.25; margin: 1.6em 0 0.5em; }
h1:first-child { margin-top: 0; }
a { color: var(--link); }
img, svg { max-width: 100%; height: auto; }
pre, code { font-family: ui-monospace, Consolas, monospace; font-size: 0.88em; background: var(--code); border-radius: 6px; }
code { padding: 0.1em 0.35em; } pre { padding: 12px 14px; overflow: auto; } pre code { padding: 0; background: none; }
blockquote { margin: 1em 0; padding: 0.2em 1em; border-left: 3px solid var(--line); color: var(--muted); }
table { border-collapse: collapse; width: 100%; font-size: 0.92em; } th, td { border: 1px solid var(--line); padding: 6px 10px; text-align: left; }
hr { border: 0; border-top: 1px solid var(--line); margin: 2em 0; }
footer { max-width: 720px; margin: 0 auto; padding: 0 24px 48px; color: var(--muted); font: 13px system-ui, sans-serif; }
</style></head>
<body><main>${inner}</main>${when ? `<footer>Updated ${esc(when.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }))}</footer>` : ''}</body></html>`;

export async function GET(req: Request): Promise<Response> {
  const id = new URL(req.url).searchParams.get('id') ?? '';
  const gone = () => new Response(page('Not found', '<h1>This page isn\'t here</h1><p>It was taken down, or the link is wrong.</p>'), { status: 404, headers: { ...HEADERS, 'cache-control': 'no-store' } });
  if (!/^[A-Za-z0-9_-]{12,40}$/.test(id)) return gone();
  try {
    await setupPages();
    const rows = await db()`select title, html, updated_at from drift_pages where id = ${id}`;
    const r = rows[0];
    if (!r) return gone();
    return new Response(page(String(r.title), String(r.html), new Date(r.updated_at)), { headers: HEADERS });
  } catch {
    return new Response(page('Try again', '<h1>Something went wrong</h1><p>Try again in a minute.</p>'), { status: 500, headers: { ...HEADERS, 'cache-control': 'no-store' } });
  }
}
