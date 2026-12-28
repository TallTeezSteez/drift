// "Save this to Drift", start to finish: the site's endpoints on a local Postgres, and the real server script writing into a pretend
// notes folder. Nothing leaves this computer.  npm run test:send   (needs bash, curl and php, like the server has)
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, existsSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { PGlite } from '@electric-sql/pglite';

const pg = new PGlite();
let asks = 0;
const real = globalThis.fetch;
globalThis.fetch = async (url, opt) => { // Neon's driver talks over fetch: answer it from the local database
  if (!String(url?.url ?? url).includes('neon.test')) return real(url, opt);
  asks++;
  const sent = JSON.parse(opt.body);
  const raw = Object.fromEntries([16, 20, 21, 23, 25, 1043, 1184, 1114, 3802].map((o) => [o, (v) => v]));
  const one = async (c, q) => { const r = await c.query(q.query, q.params, { rowMode: 'array', parsers: raw }); return { command: '', rowCount: r.rows.length, rowAsArray: true, rows: r.rows, fields: r.fields.map((f) => ({ name: f.name, dataTypeID: f.dataTypeID })) }; };
  try {
    const answer = sent.queries ? { results: await pg.transaction(async (c) => { const l = []; for (const q of sent.queries) l.push(await one(c, q)); return l; }) } : await one(pg, sent);
    return new Response(JSON.stringify(answer), { status: 200 });
  } catch (e) { return new Response(JSON.stringify({ message: e.message, code: e.code }), { status: 400 }); }
};
process.env.DATABASE_URL = 'postgres://u:p@ep.neon.test/db';
const out = mkdtempSync(join(tmpdir(), 'drift-send-'));
await build({ entryPoints: ['api/send.ts', 'api/mcp.ts', 'api/account.ts', 'api/_send.ts'], bundle: true, platform: 'node', format: 'esm', outdir: join(out, 'api'), outExtension: { '.js': '.mjs' }, splitting: true,
  banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" } });
const [sendApi, mcp, account, parts] = await Promise.all(['send', 'mcp', 'account', '_send'].map((n) => import(join(out, 'api', `${n}.mjs`))));
const api = { '/api/send': sendApi, '/api/mcp': mcp, '/api/account': account };
const srv = createServer(async (q, s) => {
  const chunks = []; for await (const c of q) chunks.push(c);
  const h = api[new URL(q.url, 'http://x').pathname]?.[q.method];
  if (!h) { s.writeHead(404).end(); return; }
  const r = await h(new Request(`http://127.0.0.1:${srv.address().port}${q.url}`, { method: q.method, headers: q.headers, ...(chunks.length ? { body: Buffer.concat(chunks) } : {}) }));
  s.writeHead(r.status, Object.fromEntries(r.headers)); s.end(Buffer.from(await r.arrayBuffer()));
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const site = `http://127.0.0.1:${srv.address().port}`;
const post = async (path, body, headers = {}) => { const r = await real(site + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }); const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null }; };
let n = 0;
const t = async (name, f) => { await f(); n++; console.log('ok  ', name); };

const closed = await post('/api/account', { action: 'signup', name: 'Test', email: 'x@example.com', password: 'a long password' });
assert.equal(closed.status, 403); assert.match(closed.body.error, /invite only/); // nobody signs up by themselves
process.env.DRIFT_OPEN_SIGNUP = '1';
const signup = async (email) => (await post('/api/account', { action: 'signup', name: 'Test', email, password: 'a long password' })).body.token;
const tokA = await signup('a@example.com'), tokB = await signup('b@example.com');
let A, B;
const rpc = (k, method, params, id = 1) => post(`/api/mcp?k=${k}`, { jsonrpc: '2.0', id, method, ...(params ? { params } : {}) });
const tool = async (k, name, a = {}) => (await rpc(k, 'tools/call', { name, arguments: a })).body.result;
const save = (k, a) => tool(k, 'save_to_drift', a);
const open = async (k, title) => { const r = await tool(k, 'open_from_drift', { title }); const t = r.content[0].text; return { err: !!r.isError, t, version: /^Version: (\w+)$/m.exec(t)?.[1], text: t.split('\n\n').slice(1).join('\n\n') }; };
const update = async (k, title, make) => { const o = await open(k, title); assert.ok(!o.err, o.t); return save(k, { title, text: make(o.text), version: o.version }); };

await t('links only for someone signed in', async () => {
  const no = await post('/api/send', { action: 'make', token: 'f'.repeat(64) }); assert.equal(no.status, 401, JSON.stringify(no.body));
  assert.equal((await post('/api/send', { action: 'state', token: tokA })).body.made, null);
  A = (await post('/api/send', { action: 'make', token: tokA })).body; B = (await post('/api/send', { action: 'make', token: tokB })).body;
  assert.match(A.send, /^[0-9a-f]{64}$/); assert.notEqual(A.send, A.pick);
  assert.ok((await post('/api/send', { action: 'state', token: tokA })).body.made);
  const kept = JSON.stringify((await pg.query('select * from drift_send_keys')).rows);
  assert.ok(!kept.includes(A.send) && !kept.includes(A.pick)); // only hashes are stored
});
await t('Claude can connect', async () => {
  const i = (await rpc(A.send, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'x', version: '1' } })).body.result;
  assert.equal(i.protocolVersion, '2025-06-18'); assert.ok(i.capabilities.tools);
  assert.equal((await post(`/api/mcp?k=${A.send}`, { jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
  assert.deepEqual((await rpc(A.send, 'tools/list')).body.result.tools.map((x) => x.name), ['save_to_drift', 'open_from_drift', 'list_drift_pages']);
  assert.equal((await rpc(A.send, 'nope')).body.error.code, -32601);
  assert.equal((await real(`${site}/api/mcp?k=${A.send}`)).status, 405);
});
await t('each key does only its own job', async () => {
  assert.equal((await rpc(A.pick, 'tools/list')).status, 403);
  assert.equal((await rpc('0'.repeat(64), 'tools/list')).status, 403);
  assert.equal((await rpc("x' or 1=1", 'tools/list')).status, 403);
  assert.equal((await real(`${site}/api/send`, { headers: { 'x-drift-pickup': A.send } })).status, 401);
  assert.equal((await real(`${site}/api/send`)).status, 401);
});
await t('names and folders are made safe', () => {
  assert.equal(parts.cleanFolder('../../etc'), 'etc'); assert.equal(parts.cleanFolder('Notes/Hunting'), 'Hunting');
  assert.equal(parts.cleanFolder(''), 'From Claude'); assert.equal(parts.cleanFolder('.drift/history'), 'drift/history');
  assert.equal(parts.cleanName('CON'), 'CON_'); assert.equal(parts.cleanName('..'), ''); assert.equal(parts.cleanName('a/b: c?'), 'a-b- c-');
  assert.equal(parts.pageText('Elk', '# Elk\n\nHi'), '---\nsource: Claude\n---\n\nHi\n');
  assert.equal(parts.pageText('Elk', '---\ntags: [hunt]\nsource: x\n---\n## Hi'), '---\ntags: [hunt]\nsource: Claude\n---\n\n## Hi\n');
});

// The server side: a pretend /mnt/user with a Drift folder in it.
const mnt = mkdtempSync(join(tmpdir(), 'drift-mnt-')), drift = join(mnt, 'Syncthing', 'My Drift Folder'), notes = join(drift, 'Notes');
for (const d of ['.drift', '.stfolder', 'Notes/Reference/Hunting', 'Notes/hunting', 'Notes/Home']) mkdirSync(join(drift, d), { recursive: true });
mkdirSync(join(mnt, 'Syncthing', 'Other', 'Notes'), { recursive: true });
const script = (key) => { const f = join(out, `pickup-${key.slice(0, 6)}.sh`); writeFileSync(f, readFileSync('public/drift-pickup.sh', 'utf8').replace('__KEY__', key).replace('__SITE__', site)); return f; };
const run = (key = A.pick, env = {}) => new Promise((res) => execFile('bash', [script(key)], { env: { ...process.env, no_proxy: '127.0.0.1', NO_PROXY: '127.0.0.1', SHARES: mnt, STATE: join(mnt, 'state'), ...env } }, (e, so, se) => res({ code: e?.code ?? 0, out: so, err: se })));
const read = (p) => readFileSync(join(notes, p), 'utf8');
const waiting = async () => Number((await pg.query('select count(*) as n from drift_sent')).rows[0].n);
const olds = () => { const w = []; const go = (d) => { if (existsSync(d)) for (const e of readdirSync(d, { withFileTypes: true })) e.isDirectory() ? go(join(d, e.name)) : w.push(readFileSync(join(d, e.name), 'utf8')); }; go(join(drift, '.drift/updates/Notes')); return w; };

await t('nothing waiting is quiet, and stops waking the database', async () => {
  const r = await run(); assert.equal(r.code, 0, r.err); assert.match(r.out, /Nothing waiting/);
  const before = asks; await run(); await run(); assert.equal(asks, before);
});
await t('a page goes from Claude into the notes', async () => {
  const r = await save(A.send, { title: 'Mule Deer Research', text: '# Mule Deer Research\n\nUnit 17 é ✓ `$HOME` \\ "q"', folder: 'Hunting' });
  assert.ok(r && !r.isError, JSON.stringify(r)); assert.match(r.content[0].text, /Saved "Mule Deer Research"/);
  assert.match((await run(B.pick)).out, /Nothing waiting/); // someone else's script gets nothing
  const x = await run(); assert.equal(x.code, 0, x.err); assert.match(x.out, /Saved: hunting\/Mule Deer Research.md/); // uses the folder that is there
  assert.match(read('hunting/Mule Deer Research.md'), /^---\nsource: Claude\nsaved: \d{4}-\d\d-\d\d\n---\n\nUnit 17 é ✓ `\$HOME` \\ "q"\n$/);
  assert.equal(await waiting(), 0);
});
await t('open it in a new chat, add to it, and it updates where it is', async () => {
  assert.match((await tool(A.send, 'list_drift_pages')).content[0].text, /"Mule Deer Research" \(hunting\)/);
  assert.match((await tool(B.send, 'list_drift_pages')).content[0].text, /No pages yet/); // nobody else sees it
  assert.ok((await open(B.send, 'mule deer')).err);
  // he moved it, tagged it and typed in it, in Drift
  const fs = await import('node:fs');
  writeFileSync(join(notes, 'Home', 'Mule Deer Research.md'), read('hunting/Mule Deer Research.md').replace('source: Claude', 'tags: [deer]\nsource: Claude') + '\nHis own line\n');
  fs.unlinkSync(join(notes, 'hunting', 'Mule Deer Research.md'));
  const q = await run(); assert.equal(q.code, 0, q.err + q.out);
  const o = await open(A.send, 'my mule deer'.replace('my ', '')); assert.match(o.t, /Folder: Home/); assert.match(o.text, /Unit 17 é/); assert.match(o.text, /His own line/); assert.ok(!/tags:/.test(o.text));
  const refused = await save(A.send, { title: 'Mule Deer Research', text: 'only the new bit' }); assert.ok(refused.isError); assert.match(refused.content[0].text, /open_from_drift/);
  assert.ok(!(await save(A.send, { title: 'mule deer research', text: `${o.text}\n\n## Unit 19\nNew`, version: o.version })).isError);
  assert.match((await open(A.send, 'mule deer')).text, /Unit 19/); // open again right away: already the new one
  await update(A.send, 'Mule Deer Research', (x) => `${x}\n\n## Unit 20\nMore`); // and again, before the server came by
  const x = await run(); assert.equal(x.code, 0, x.err + x.out); assert.match(x.out, /Updated: Home\/Mule Deer Research.md/); assert.ok(!/you had changed/.test(x.out), x.out);
  assert.match(read('Home/Mule Deer Research.md'), /^---\ntags: \[deer\]\nsource: Claude\nsaved: \S+\n---\n\nUnit 17[\s\S]*His own line[\s\S]*Unit 19[\s\S]*Unit 20\nMore\n$/);
  assert.equal(olds().length, 2); assert.equal(readdirSync(join(notes, 'hunting')).length, 0);
});
await t('nothing changed: the site is not asked', async () => {
  await run(); const before = asks; await run(); await run(); assert.equal(asks, before);
});
await t('he typed in the page while Claude was updating it: still one page, his version is in its history', async () => {
  const o = await open(A.send, 'Mule Deer Research');
  writeFileSync(join(notes, 'Home/Mule Deer Research.md'), read('Home/Mule Deer Research.md') + 'late edit\n');
  await save(A.send, { title: 'Mule Deer Research', text: 'Claude version', version: o.version });
  const x = await run(); assert.equal(x.code, 0, x.err); assert.match(x.out, /you had changed it too/);
  assert.deepEqual(readdirSync(join(notes, 'Home')), ['Mule Deer Research.md']);
  assert.match(read('Home/Mule Deer Research.md'), /You changed this page while Claude[\s\S]*Claude version/);
  const hist = join(drift, '.drift/updates/Notes/Home/Mule Deer Research.md'), files = readdirSync(hist);
  assert.equal(files.length, 3); assert.ok(files.every((f) => /^\d{8}-\d{6}(-\d+)?\.md$/.test(f)));
  assert.ok(files.some((f) => readFileSync(join(hist, f), 'utf8').includes('late edit')));
  const stale = await save(A.send, { title: 'Mule Deer Research', text: 'x', version: o.version }); assert.ok(stale.isError); assert.match(stale.content[0].text, /changed since/);
});
await t('a page of his own with the same name is never touched, or shown', async () => {
  writeFileSync(join(notes, 'Home', 'Camp List.md'), 'mine, private');
  await save(A.send, { title: 'Camp List', text: 'from claude', folder: 'Home' }); await run();
  assert.equal(read('Home/Camp List.md'), 'mine, private'); assert.match(read('Home/Camp List 2.md'), /from claude/);
  assert.equal((await open(A.send, 'Camp List')).text, 'from claude');
  await update(A.send, 'Camp List 2', () => 'second'); await run();
  assert.equal(read('Home/Camp List.md'), 'mine, private'); assert.match(read('Home/Camp List 2.md'), /second/); assert.ok(!existsSync(join(notes, 'Home', 'Camp List 3.md')));
  assert.ok(!JSON.stringify((await pg.query('select * from drift_shelf')).rows).includes('private'));
});
await t('pages already in Notes/Reference can be opened and updated there', async () => {
  writeFileSync(join(notes, 'Reference/Hunting/Hunting Plan.md'), '# Plan\r\nold é\r\n'); await run();
  await update(A.send, 'hunting plan', (x) => `${x}\nnew plan`); const x = await run();
  assert.match(x.out, /Updated: Reference\/Hunting\/Hunting Plan.md/); assert.ok(!/you had changed/.test(x.out), x.out); assert.match(read('Reference/Hunting/Hunting Plan.md'), /old é[\s\S]*new plan/);
});
await t('the same save twice is one page', async () => {
  await save(A.send, { title: 'Twice', text: 'same', folder: 'Home' }); assert.match((await save(A.send, { title: 'Twice', text: 'same', folder: 'Home' })).content[0].text, /exactly like this/); await run();
  assert.deepEqual(readdirSync(join(notes, 'Home')).filter((f) => f.startsWith('Twice')), ['Twice.md']);
});
await t('deleted in Drift = gone for Claude', async () => {
  (await import('node:fs')).unlinkSync(join(notes, 'Home/Twice.md')); await run();
  assert.ok((await open(A.send, 'Twice')).err);
});
await t('a hostile answer cannot leave the notes folder', async () => {
  const mail = 'a@example.com', add = (ti, fo) => pg.query('insert into drift_sent (email, title, folder, body) values ($1,$2,$3,$4)', [mail, ti, fo, 'x']);
  await save(A.send, { title: 'Good one', text: 'fine', folder: 'Home' });
  await add('../../evil', 'Home'); await add('evil', '../..'); await add('evil', '.drift'); await add('evil', '/tmp');
  symlinkSync(join(mnt, 'Syncthing', 'Other'), join(notes, 'Linked')); await add('evil', 'Linked');
  const x = await run(); assert.equal(x.code, 2); assert.ok(existsSync(join(notes, 'Home/Good one.md')));
  const all = []; const go = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) e.isDirectory() ? go(join(d, e.name)) : all.push(e.name); }; go(mnt);
  assert.ok(!all.some((f) => /evil|drift-tmp/.test(f)));
  const at = (path) => pg.query("insert into drift_sent (email, title, folder, body, path) values ($1,'Aim','Home','x',$2)", [mail, path]);
  writeFileSync(join(mnt, 'Syncthing', 'Other', 'aim.md'), '---\nsource: Claude\n---\nout'); await at('../../Other/aim.md'); await at('Linked/aim.md'); await run();
  assert.match(readFileSync(join(mnt, 'Syncthing', 'Other', 'aim.md'), 'utf8'), /out/);
  assert.equal((await post('/api/send', { action: 'page', path: '../x.md', text: 'x' }, { 'x-drift-pickup': A.pick })).status, 400);
  assert.equal((await post('/api/send', { action: 'shelf', pages: [] }, { 'x-drift-pickup': A.send })).status, 401);
  await pg.query('delete from drift_sent');
});
await t('limits: empty, too long, too many', async () => {
  assert.ok((await save(A.send, { title: 'x', text: ' ' })).isError); assert.ok((await save(A.send, { title: "...", text: "x" })).isError);
  assert.ok((await save(A.send, { title: 'x', text: 'y'.repeat(200_001) })).isError);
  await pg.query("insert into drift_hits (k) select 'send:a@example.com' from generate_series(1,60)");
  assert.match((await save(A.send, { title: 'x', text: 'y' })).content[0].text, /60 pages in an hour/);
});
await t('new links stop the old ones', async () => {
  const N = (await post('/api/send', { action: 'make', token: tokA })).body;
  assert.equal((await rpc(A.send, 'tools/list')).status, 403); assert.equal((await run(A.pick)).code, 1); assert.equal((await run(N.pick)).code, 0);
  assert.equal((await rpc(N.send, 'tools/list')).status, 200);
});
await t('no Drift folder, or two: says so and writes nothing', async () => {
  const x = await run(B.pick, { SHARES: join(mnt, 'none') }); assert.equal(x.code, 1); assert.match(x.out, /needed exactly 1/);
});
srv.close(); await pg.close();
console.log(`\n${n} checks passed`);
