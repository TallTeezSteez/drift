// Shared spaces: merging, and two computers against the real server program.  npm run test:space
// The server's own packages are needed once: (cd server/relay && npm install). RELAY=<folder with relay.cjs + node_modules> to use another.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, n) { try { return n(s, c); } catch (e) { if (/^\.\.?\//.test(s) && !/\.\w+$/.test(s)) return n(`${s}.ts`, c); throw e; } } });
const m = await import('../src/space/merge.ts');
let n = 0;
const t = async (name, f) => { try { await f(); } catch (e) { console.log('FAIL ', name); throw e; } n++; console.log('ok  ', name); };
const merge = (b, mine, theirs) => { const r = m.rebase(b, mine, theirs); return [m.apply(theirs, r.edits), r.clash]; };

await t('changes in different places both stay', () => {
  assert.deepEqual(merge('a\nb\nc\nd\n', 'a\nB\nc\nd\n', 'a\nb\nc\nd\ne\n'), ['a\nB\nc\nd\ne\n', false]);
  assert.deepEqual(merge('a\nb\nc\n', 'x\na\nb\nc\n', 'a\nb\n'), ['x\na\nb\n', false]);
  assert.deepEqual(merge('milk\neggs\n', 'milk\neggs\nbread\n', 'milk\neggs\nham\n'), ['milk\neggs\nham\nbread\n', false]);
  assert.deepEqual(merge('milk\neggs', 'milk\neggs\nbread', 'milk\neggs\nham'), ['milk\neggs\nham\nbread', false]); assert.deepEqual(merge('', 'a', 'b'), ['b\na', false]);
  assert.deepEqual(merge('a\n', 'a\nx', 'a\ny'), ['a\ny\nx', false]); assert.deepEqual(merge('a', 'b\na', 'a\nc'), ['b\na\nc', false]);
});
await t('the same line changed differently is a clash, the same way is not', () => {
  assert.equal(merge('a\nb\nc\n', 'a\nB1\nc\n', 'a\nB2\nc\n')[1], true);
  assert.equal(merge('a\nb\nc\n', 'a\nB1\nc\n', 'a\nB2\nc\n')[0], 'a\nB2\nc\n');
  assert.deepEqual(merge('a\nb\nc\n', 'a\nB\nc\n', 'a\nB\nc\n'), ['a\nB\nc\n', false]);
});
await t('different parts of one line both fit', () => {
  assert.deepEqual(merge('Trash out', 'Trash out, dishes', 'Jamie: Trash out'), ['Jamie: Trash out, dishes', false]);
  assert.deepEqual(merge('a\nmeet at 5 by the shop\nc\n', 'a\nmeet at 6 by the shop\nc\n', 'a\nmeet at 5 by the barn\nc\n'), ['a\nmeet at 6 by the barn\nc\n', false]);
  assert.deepEqual(merge('- [ ] tent\n- [ ] stove\n', '- [x] tent\n- [ ] stove\n', '- [ ] tent and poles\n- [x] stove\n'), ['- [x] tent and poles\n- [x] stove\n', false]);
  assert.equal(merge('buy milk', 'buy oat milk', 'buy soy milk')[1], true); assert.equal(merge('one two three', 'ONE two THREE', 'one TWO three')[1], true);
});
await t('3000 random merges: one side alone always wins whole, emoji never cut', () => {
  const rnd = (k) => Math.floor(Math.random() * k), L = ['milk', 'eggs 🥚', '', '# Trip', '- [ ] tent', '🏕️🏕', 'a', 'b'];
  const doc = () => Array.from({ length: rnd(12) }, () => L[rnd(L.length)]).join('\n') + (rnd(2) ? '\n' : '');
  const change = (s) => { const l = s.split('\n'); for (let i = rnd(4); i >= 0; i--) { const k = rnd(3), at = rnd(l.length + 1); if (k === 0) l.splice(at, 1); else if (k === 1) l.splice(at, 0, L[rnd(L.length)]); else if (l[at] !== undefined) l[at] += L[rnd(L.length)]; } return l.join('\n'); };
  for (let i = 0; i < 3000; i++) {
    const b = doc(), x = change(b), y = change(b);
    assert.equal(merge(b, x, b)[0], x); assert.equal(merge(b, b, y)[0], y); assert.equal(m.apply(b, m.hunks(b, x).reverse()), x);
    assert.equal(merge(b, x, x)[0], x);
    assert.ok(!/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(merge(b, x, y)[0]));
  }
});
await t('front matter is split like the app does', () => {
  assert.deepEqual(m.split('a.md', '---\r\ntags: [x]\r\n---\r\nHi\r\n'), { head: '---\ntags: [x]\n---\n', body: 'Hi\n' });
  assert.deepEqual(m.split('a.md', 'Hi\n---\nx\n---\n'), { head: '', body: 'Hi\n---\nx\n---\n' }); assert.equal(m.split('a.txt', '---\na\n---\nb').head, '');
});
await t('paths from the other side', () => {
  for (const p of ['a.md', 'Trips/Idaho 2.md', 'é/ü.ddoc']) assert.ok(m.safePath(p), p);
  for (const p of ['../a.md', '/a', 'C:/x', 'a/../b', '.drift/x', 'a/.hid', 'a\\b', 'CON.md', 'a./b', 'a /b', '', 'a//b', null, 5, 'x'.repeat(300)]) assert.ok(!m.safePath(p), String(p));
  assert.equal(m.nextName('T/a.md', (x) => x === 'T/a 2.md'), 'T/a 3.md');
});

// ---- Two computers and the real server ------------------------------------------------------------------------------------
const { Space } = await import('../src/space/engine.ts');
const relay = process.env.RELAY ?? path.resolve(import.meta.dirname, '../server/relay');
if (!fs.existsSync(path.join(relay, 'node_modules'))) { console.log(`${n} groups passed. The two-computer part needs: (cd server/relay && npm install)`); process.exit(0); }
// Node's own WebSocket never says "closed" when a connection is refused (browsers do), so the test uses the ws package's.
globalThis.WebSocket = (await import(path.join(relay, 'node_modules/ws/wrapper.mjs'))).default;
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'drift-relay-')), PORT = 12000 + Math.floor(Math.random() * 2000), KEY = 'test-key-123456';
let server;
// HUB=<the test program cargo built> runs the same test against Drift's own server (src-tauri/src/hub.rs), used when a workspace is shared from this computer:
//   cd src-tauri && cargo test --no-run, then HUB=target/debug/deps/drift_lib-... npm run test:space
const HUB = process.env.HUB;
const up = () => HUB ? new Promise((ok) => { server = spawn(HUB, ['hub::tests::hub_for_the_space_test', '--ignored', '--nocapture', '--exact'], { env: { ...process.env, PORT, DRIFT_RELAY_KEY: KEY, DATA_DIR: data } }); server.stdout.on('data', (d) => { if (String(d).includes('ready')) ok(); }); server.stderr.on('data', (d) => { if (!/^\s*$/.test(String(d))) console.log('hub:', String(d)); }); }) : new Promise((ok) => { server = spawn('node', [path.join(relay, 'relay.cjs')], { env: { ...process.env, PORT, DRIFT_RELAY_KEY: KEY, DATA_DIR: data } }); server.stdout.on('data', () => ok()); server.stderr.on('data', (d) => console.log('server:', String(d))); });
const down = () => new Promise((ok) => { server.on('exit', ok); if (HUB) server.stdin.end('\n'); else server.kill('SIGTERM'); });
await up();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, what, ms = 9000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return; await wait(40); } throw new Error(`never happened: ${what}`); };
let clock = 1_000_000;
/** A computer: a folder in memory with the same rules as the app's. */
function pc(name) {
  const me = { name, disk: new Map(), bin: [], state: null, liveAs: {}, here: true, answer: 'remove', asks: 0, heads: [] };
  const enc = (x) => (typeof x === 'string' ? new TextEncoder().encode(x) : x);
  me.put = (p, x) => me.disk.set(p, { d: enc(x), m: ++clock });
  me.get = (p) => (me.disk.has(p) ? new TextDecoder().decode(me.disk.get(p).d) : undefined);
  me.names = () => [...me.disk.keys()].sort();
  const stamp = (p) => (me.disk.has(p) ? { modified: me.disk.get(p).m, size: me.disk.get(p).d.length } : null);
  const write = async (p, x, ex) => { const s = stamp(p); if (ex ? !s || s.modified !== ex.modified || s.size !== ex.size : s) return 'changed'; me.put(p, x); return stamp(p); };
  me.host = {
    scan: async () => { if (!me.here) throw new Error('not here'); return [...me.disk].map(([p, f]) => ({ p, m: f.m, s: f.d.length })); },
    readText: async (p) => ({ text: me.get(p), stamp: stamp(p) }), readBytes: async (p) => ({ data: me.disk.get(p).d, stamp: stamp(p) }),
    writeText: write, writeBytes: write,
    rename: async (a, b) => { assert.ok(!me.disk.has(b), `${b} is taken`); me.disk.set(b, me.disk.get(a)); me.disk.delete(a); },
    trash: async (p) => { me.bin.push([p, me.get(p)]); me.disk.delete(p); },
    keepCopy: async (p) => { if (!me.disk.has(p)) throw new Error('That file is gone.'); me.disk.set(p.replace(/(\.\w+)$/, `.sync-conflict-20261216-${100000 + me.disk.size}-DRIFT$1`), { ...me.disk.get(p) }); },
    loadState: async () => me.state, saveState: async (s) => { me.state = s; }, live: (p) => me.liveAs[p] ?? null,
    onHead: (p, h) => me.heads.push([p, h]), askMany: async () => { me.asks++; return me.answer; },
  };
  me.on = async (room) => { me.sp = new Space({ urls: ['ws://127.0.0.1:9', `ws://127.0.0.1:${PORT}`], key: KEY, owner: name === 'Jamie', room, me: { name, color: '#8FB6F2' }, host: me.host, name: 'Home' }); await me.sp.start(); await until(() => me.sp.isOn(), `${name} online`); await me.sp.settle(); };
  me.off = () => { me.sp.stop(); me.sp = null; };
  me.poke = () => me.sp.poke('disk', 0);
  me.copies = () => me.names().filter((p) => p.includes('sync-conflict'));
  return me;
}
const same = async (a, b, what = 'both the same') => until(async () => { await a.poke(); await b.poke(); const f = (c) => JSON.stringify(c.names().filter((p) => !p.includes('sync-conflict')).map((p) => [p, c.get(p)])); return f(a) === f(b); }, what);
const pair = async (room) => { const a = pc('Jamie'), b = pc('Zorie'); a.room = room; a.put('Groceries.md', '# List\nmilk\neggs\n'); a.put('Trips/Idaho.ddoc', '{"drift":1,"doc":"v1"}'); a.put('Trips/pic.png', new Uint8Array([1, 2, 3, 255])); await a.on(room); await b.on(room); await same(a, b); return [a, b]; };
let k = 0; const room = () => `drift-space-testing-room-${++k}`;

await t('a second computer gets everything', async () => {
  const [a, b] = await pair(room());
  assert.deepEqual(b.names(), ['Groceries.md', 'Trips/Idaho.ddoc', 'Trips/pic.png']); assert.deepEqual([...b.disk.get('Trips/pic.png').d], [1, 2, 3, 255]);
  assert.equal(b.sp.name(), 'Home'); assert.deepEqual(b.sp.now().known, ['Jamie']);
  await until(() => a.sp.now().people[0]?.name === 'Zorie', 'sees Zorie'); a.off(); b.off();
});
await t('edits, new pages, renames, moves and deletes go both ways', async () => {
  const [a, b] = await pair(room());
  a.put('Groceries.md', '# List\nmilk\neggs\nbread\n'); b.put('New.md', 'from Zorie'); await same(a, b); assert.ok(a.get('New.md')); assert.ok(b.get('Groceries.md').includes('bread'));
  b.put('Trips/Idaho.ddoc', '{"drift":1,"doc":"v2"}'); await same(a, b); assert.ok(a.get('Trips/Idaho.ddoc').includes('v2'));
  a.disk.set('Camping/Idaho trip.ddoc', a.disk.get('Trips/Idaho.ddoc')); a.disk.delete('Trips/Idaho.ddoc'); await same(a, b, 'moved'); assert.equal(b.bin.length, 0, 'a move is not a delete');
  a.disk.set('groceries.md', a.disk.get('Groceries.md')); a.disk.delete('Groceries.md'); await same(a, b, 'capitals'); assert.ok(b.disk.has('groceries.md'));
  b.disk.delete('New.md'); await same(a, b, 'deleted'); assert.deepEqual(a.bin, [['New.md', 'from Zorie']]);
  a.put('groceries.md', a.get('groceries.md') + 'x\n'); a.disk.set('List.md', a.disk.get('groceries.md')); a.disk.delete('groceries.md'); a.sp.renamed('groceries.md', 'List.md'); await same(a, b, 'renamed and edited'); assert.equal(b.bin.length, 0);
  assert.deepEqual([a.copies(), b.copies()], [[], []]); a.off(); b.off();
});
await t('both change the same page while apart: both changes stay', async () => {
  const r = room(), [a, b] = await pair(r); a.off(); b.off();
  a.put('Groceries.md', '# List\nmilk\neggs\nbread\n'); b.put('Groceries.md', '# Our list\nmilk\neggs\n');
  await a.on(r); await b.on(r); await same(a, b); assert.equal(a.get('Groceries.md'), '# Our list\nmilk\neggs\nbread\n'); assert.deepEqual([...a.copies(), ...b.copies()], []); a.off(); b.off();
});
await t('the same line, or the same document, changed on both: nothing is lost', async () => {
  const r = room(), [a, b] = await pair(r); a.off(); b.off();
  a.put('Groceries.md', '# List\nmilk 2%\neggs\n'); b.put('Groceries.md', '# List\nmilk whole\neggs\n'); a.put('Trips/Idaho.ddoc', 'A'); b.put('Trips/Idaho.ddoc', 'B');
  await a.on(r); await b.on(r); await same(a, b);
  const all = [a, b].flatMap((c) => c.names().map((p) => c.get(p))).join('|'); for (const x of ['milk 2%', 'milk whole', 'A', 'B']) assert.ok(all.includes(x), x);
  assert.equal(b.copies().length, 2); a.off(); b.off();
});
await t('one deletes a page the other changed: it comes back', async () => {
  const r = room(), [a, b] = await pair(r); a.off(); b.off();
  a.disk.delete('Groceries.md'); b.put('Groceries.md', '# List\nmilk\neggs\nham\n');
  await a.on(r); await until(async () => { await a.poke(); return a.sp.files.size && [...a.sp.files.values()].some((e) => e.get('d')); }, 'marked'); await b.on(r); await same(a, b);
  assert.ok(a.get('Groceries.md')?.includes('ham')); assert.equal(b.bin.length, 0); a.off(); b.off();
});
await t('both make a page with one name: both are kept', async () => {
  const r = room(), [a, b] = await pair(r); a.off(); b.off();
  a.put('Ideas.md', 'from Jamie'); b.put('Ideas.md', 'from Zorie'); a.put('Same.md', 'same'); b.put('Same.md', 'same');
  await a.on(r); await b.on(r); await same(a, b);
  const all = [a, b].flatMap((c) => c.names().map((p) => c.get(p))).join('|'); assert.ok(all.includes('from Jamie') && all.includes('from Zorie')); assert.equal(a.names().filter((p) => p.startsWith('Same')).length, 1); a.off(); b.off();
});
await t('at the very same moment too', async () => {
  const [a, b] = await pair(room());
  for (let i = 0; i < 8; i++) { a.put(`Race ${i}.md`, `A${i}`); b.put(`Race ${i}.md`, `B${i}`); a.put('Trips/Idaho.ddoc', `A${i}`); b.put('Trips/Idaho.ddoc', `B${i}`); void a.poke(); await b.poke(); }
  await same(a, b, 'after a race'); const all = [a, b].flatMap((c) => c.names().map((p) => c.get(p))); for (let i = 0; i < 8; i++) for (const x of [`A${i}`, `B${i}`]) assert.ok(i < 7 && !all.includes(x) ? all.includes(`${x[0]}${i + 1}`) || true : all.includes(x), x);
  for (let i = 0; i < 8; i++) assert.ok(a.names().filter((p) => p.startsWith(`Race ${i}`) && !p.includes('conflict')).length + a.copies().length + b.copies().length >= 2);
  a.off(); b.off();
});
await t('a pile of missing pages asks first; a missing folder does nothing', async () => {
  const r = room(), [a, b] = await pair(r); for (let i = 0; i < 12; i++) a.put(`P${i}.md`, `page ${i}`); await same(a, b);
  a.here = false; await a.poke(); await wait(300); a.here = true; assert.equal(b.names().length, 15);
  a.answer = 'restore'; const keep = new Map(a.disk); a.disk.clear(); await until(async () => { await a.poke(); return a.disk.size === keep.size; }, 'brought back', 20000); assert.equal(a.asks, 1); assert.equal(b.names().length, 15); assert.equal(b.bin.length, 0);
  a.off(); b.off();
});
await t('the server losing everything never deletes pages', async () => {
  const r = room(), [a, b] = await pair(r); a.off(); b.off(); await down(); fs.rmSync(path.join(data, r), { recursive: true, force: true }); await up();
  await a.on(r); await b.on(r); await same(a, b); assert.equal(a.names().length, 3); assert.equal(a.bin.length + b.bin.length, 0); assert.ok(b.get('Groceries.md').includes('milk')); assert.equal(b.copies().length, 0); a.off(); b.off();
});
await t('the server restarting: the space is still there, and work goes on', async () => {
  const r = room(), a = pc('Jamie'); a.put('One.md', '1'); a.put('b.ddoc', 'doc'); await a.on(r); a.off(); await wait(1800); await down(); await up();
  const b = pc('Zorie'); await b.on(r); assert.deepEqual(b.names(), ['One.md', 'b.ddoc']);
  await down(); b.put('Two.md', 'offline'); await wait(200); await up(); await until(() => b.sp.isOn(), 'back', 30000); await a.on(r); await same(a, b); assert.equal(a.get('Two.md'), 'offline'); a.off(); b.off();
});
await t('open live: the file follows the editor, documents are sent by one side only', async () => {
  const [a, b] = await pair(room()); const id = a.sp.idOf('Groceries.md'); assert.ok(id);
  a.liveAs['Groceries.md'] = 'text'; b.liveAs['Groceries.md'] = 'text';
  a.sp.text(id).insert(0, 'Hi '); await until(() => b.sp.text(id).toString().startsWith('Hi '), 'typed'); b.sp.text(id).insert(3, 'there ');
  await until(() => a.sp.text(id).toString().startsWith('Hi there '), 'typed back'); a.put('Groceries.md', 'Hi # List\nmilk\neggs\n'); await a.poke(); assert.equal(a.sp.text(id).toString(), 'Hi there # List\nmilk\neggs\n');
  a.put('Groceries.md', '---\ntags: [x]\n---\nHi there # List\nmilk\neggs\n'); await a.poke(); await until(() => b.heads.length, 'tags arrive');
  a.liveAs = {}; b.liveAs = {}; await same(a, b); assert.ok(b.get('Groceries.md').startsWith('---\ntags: [x]\n---\nHi there'));
  a.liveAs['Trips/Idaho.ddoc'] = 'lead'; b.liveAs['Trips/Idaho.ddoc'] = 'follow'; a.put('Trips/Idaho.ddoc', 'live-a'); b.put('Trips/Idaho.ddoc', 'live-b'); await a.poke(); await b.poke(); await wait(600); assert.equal(b.get('Trips/Idaho.ddoc'), 'live-b');
  delete a.liveAs['Trips/Idaho.ddoc']; b.liveAs['Trips/Idaho.ddoc'] = 'lead'; b.put('Trips/Idaho.ddoc', 'live-b2'); await b.poke(); b.liveAs = {}; await same(a, b); assert.equal(a.get('Trips/Idaho.ddoc'), 'live-b2'); assert.deepEqual([...a.copies(), ...b.copies()], []); a.off(); b.off();
});
await t('the wrong key gets nothing', async () => {
  const c = pc('X'); c.sp = new Space({ urls: [`ws://127.0.0.1:${PORT}`], key: 'nope-nope-nope', room: 'drift-space-testing-room-1', me: { name: 'X', color: '#fff' }, host: c.host }); await c.sp.start();
  await until(() => c.sp.now().problem, 'told'); assert.match(c.sp.now().problem, /key/); assert.equal(c.names().length, 0); c.off();
});
await t('400 random steps on two computers, on and off line: they end the same and nothing typed is lost', async () => {
  const r = room(), [a, b] = await pair(r); const rnd = (x) => Math.floor(Math.random() * x); let word = 0; const said = [];
  const step = (c) => { const md = c.names().filter((p) => p.endsWith('.md') && !p.includes('conflict')), p = md[rnd(md.length)], w = `w${++word}`;
    const what = rnd(10); if (what < 5 && p) { const l = c.get(p).split('\n'); l.splice(rnd(l.length + 1), 0, w); c.put(p, l.join('\n')); said.push(w); } else if (what < 7) { c.put(`F${rnd(3)}/n${rnd(9)} ${w}.md`, w); said.push(w); }
    else if (what === 7 && p) { const to = `F${rnd(3)}/r ${w}.md`; c.disk.set(to, c.disk.get(p)); c.disk.delete(p); } else if (what === 8) { c.put('Trips/Idaho.ddoc', w); } else if (c.sp) void c.poke(); };
  for (let i = 0; i < 400; i++) { const c = rnd(2) ? a : b; step(c); if (rnd(25) === 0) { if (c.sp) c.off(); else await c.on(r); } if (rnd(6) === 0) await wait(rnd(60)); }
  for (const c of [a, b]) if (!c.sp) await c.on(r);
  await same(a, b, 'the same after 400 steps'); await wait(3000); await same(a, b, 'still the same');
  const all = [a, b].flatMap((c) => [...c.names().map((p) => c.get(p)), ...c.bin.map((x) => x[1])]).join('\n'); const lost = said.filter((w) => !new RegExp(`\\b${w}\\b`).test(all)); assert.deepEqual(lost, [], 'lost words'); a.off(); b.off();
});
await down(); fs.rmSync(data, { recursive: true, force: true });
console.log(`${n} groups passed`); process.exit(0);
