// npm test: starts the connector on a throwaway notes folder and uses every tool the way an AI would.
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { promises as fsp } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Vault, cleanRel, Refused } from './vault.mjs';
import { addTools, INSTRUCTIONS } from './tools.mjs';
import { splitFrontMatter } from './front.mjs';

const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'drift-connector-'));
const put = async (rel, text) => { await fsp.mkdir(path.dirname(path.join(dir, rel)), { recursive: true }); await fsp.writeFile(path.join(dir, rel), text); };
for (const f of ['Notes', 'Docs', 'Files', 'Inbox']) await fsp.mkdir(path.join(dir, f), { recursive: true });
await put('Notes/Work/Furnace install.md', '---\ntags: [sop, hvac]\nstatus: Doing\n---\n# Furnace install\n\n## Steps\n- Set the furnace\n- Pipe the gas\n\n## Notes\nCheck the flue.\n');
await put('Notes/Groceries.md', 'Eggs, milk, bread\n');
await put('Docs/Plan.ddoc', JSON.stringify({ drift: 1, html: '<h1>Plan</h1><p>Hello <strong>there</strong></p>' }));
await put('.drift/secret.json', '{"no":"peeking"}');
await fsp.mkdir(path.join(os.tmpdir(), 'drift-outside'), { recursive: true });
await fsp.symlink(path.join(os.tmpdir(), 'drift-outside'), path.join(dir, 'Notes', 'escape')).catch(() => {});

let passed = 0;
const t = async (name, fn) => { try { await fn(); passed++; } catch (e) { console.error(`FAILED: ${name}\n`, e); process.exit(1); } };

// ---- Paths ----
await t('paths that leave the notes folder are refused', async () => {
  for (const bad of ['../x.md', '/etc/passwd', 'C:/x.md', 'Notes/../../x', '.drift/secret.json', 'Notes/.hidden/x.md', 'http://x', 'Notes/a:b.md']) assert.throws(() => cleanRel(bad), Refused, bad);
  assert.equal(cleanRel('Notes\\Work//Plan.md/'), 'Notes/Work/Plan.md');
  const v = await new Vault(dir).init();
  await assert.rejects(v.read('Notes/escape/x.md'), Refused);
});

// ---- Server (in memory, the same tools stdio.mjs serves, trash switched on halfway through, so both ways are tested) ----
const vault = await new Vault(dir).init();
const server = new McpServer({ name: 'drift', version: '1' }, { instructions: INSTRUCTIONS });
addTools(server, vault, () => {}, { get trash() { return process.env.DRIFT_CONNECTOR_TRASH === '1'; } });
const [ct, st] = InMemoryTransport.createLinkedPair();
await server.connect(st);
const client = new Client({ name: 'test', version: '1' });
await client.connect(ct);
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  const text = r.content.map((c) => c.text).join('');
  if (r.isError) { const e = new Error(text); e.refused = true; throw e; }
  try { return JSON.parse(text); } catch { return text; }
};
const refused = async (name, args, re) => { await assert.rejects(call(name, args), (e) => e.refused && (!re || re.test(e.message))); };

await t('tools are listed with read-only marks', async () => {
  const { tools } = await client.listTools();
  const names = tools.map((x) => x.name);
  for (const n of ['search', 'fetch', 'read_page', 'create_page', 'edit_page', 'trash_page', 'create_board', 'add_table_row']) assert.ok(names.includes(n), n);
  assert.equal(tools.find((x) => x.name === 'search').annotations.readOnlyHint, true);
  assert.equal(tools.find((x) => x.name === 'edit_page').annotations.readOnlyHint, false);
});

await t('search finds by name, words and tag; hidden files never show', async () => {
  assert.equal((await call('search', { query: 'furnace' })).results[0].id, 'Notes/Work/Furnace install.md');
  assert.equal((await call('search', { query: 'flue' })).results[0].id, 'Notes/Work/Furnace install.md');
  assert.equal((await call('search', { query: '#sop' })).results.length, 1);
  assert.equal((await call('search', { query: 'hello there' })).results[0].kind, 'doc');
  assert.equal((await call('search', { query: 'peeking' })).results.length, 0);
});

let ver;
await t('read_page gives text, tags, properties and a version', async () => {
  const r = await call('read_page', { path: 'Notes/Work/Furnace install.md' });
  assert.deepEqual(r.tags, ['sop', 'hvac']);
  assert.equal(r.properties.status, 'Doing');
  assert.ok(r.text.startsWith('# Furnace install'));
  ver = r.version;
  assert.match((await call('fetch', { id: 'Docs/Plan.ddoc' })).text, /Hello \*\*there\*\*/);
  await refused('read_page', { path: '.drift/secret.json' }, /hidden/);
});

await t('create_page never replaces: a taken name gets a number', async () => {
  const a = await call('create_page', { folder: 'Notes', title: 'Groceries', content: 'More' });
  assert.equal(a.made, 'Notes/Groceries 2.md');
  assert.equal(await fsp.readFile(path.join(dir, 'Notes/Groceries.md'), 'utf8'), 'Eggs, milk, bread\n');
  const d = await call('create_page', { folder: 'Docs/Proposals', title: 'Bid', content: '# Bid\n\nPrice: **$5**\n\n<script>x</script>', kind: 'doc', tags: ['bid'] });
  const doc = JSON.parse(await fsp.readFile(path.join(dir, d.made), 'utf8'));
  assert.ok(doc.html.includes('<strong>$5</strong>') && !doc.html.includes('<script>'));
  const p = await call('create_page', { folder: 'Notes/New book/1 Start', title: 'Hi', content: 'x', tags: ['a b'], properties: { status: 'Todo' } });
  const s = splitFrontMatter(await fsp.readFile(path.join(dir, p.made), 'utf8'));
  assert.deepEqual(s.tags, ['a-b']); assert.equal(s.props.status, 'Todo');
  await refused('create_page', { folder: 'Notes', title: 'x', content: 'x', properties: { 'bad\nkey': 1 } });
});

await t('edit_page keeps a Version history copy and refuses stale versions', async () => {
  const r = await call('edit_page', { path: 'Notes/Work/Furnace install.md', version: ver, how: 'under_heading', heading: 'Steps', text: '- Start it up' });
  const now = await fsp.readFile(path.join(dir, 'Notes/Work/Furnace install.md'), 'utf8');
  assert.match(now, /- Pipe the gas\n- Start it up\n\n## Notes/);
  assert.match(now, /^---\ntags: \[sop, hvac\]/);
  const kept = await fsp.readdir(path.join(dir, '.drift/history/Notes/Work/Furnace install.md'));
  assert.equal(kept.length, 1);
  await refused('edit_page', { path: 'Notes/Work/Furnace install.md', version: ver, how: 'append', text: 'late' }, /changed since/);
  await call('edit_page', { path: 'Notes/Work/Furnace install.md', version: r.version, how: 'replace_text', find: 'Check the flue.', text: 'Check the flue and the drain.' });
  await refused('edit_page', { path: 'Notes/Work/Furnace install.md', how: 'replace_text', find: 'nothing like this', text: 'x' });
  const v = await call('list_versions', { path: 'Notes/Work/Furnace install.md' });
  assert.equal(v.length, 2);
  assert.match(await call('read_version', { path: 'Notes/Work/Furnace install.md', version_name: v[1].version_name }), /Check the flue\./);
  await call('edit_page', { path: 'Docs/Plan.ddoc', how: 'append', text: 'More words' });
  assert.match(JSON.parse(await fsp.readFile(path.join(dir, 'Docs/Plan.ddoc'), 'utf8')).html, /<p>More words<\/p>$/);
});

await t('set_properties adds and removes tags and properties', async () => {
  await call('set_properties', { path: 'Notes/Work/Furnace install.md', properties: { status: null, due: '2026-12-24' }, add_tags: ['done'], remove_tags: ['hvac'] });
  const s = splitFrontMatter(await fsp.readFile(path.join(dir, 'Notes/Work/Furnace install.md'), 'utf8'));
  assert.deepEqual(s.tags, ['sop', 'done']); assert.equal(s.props.due, '2026-12-24'); assert.equal(s.props.status, undefined);
});

await t('quick notes and journal', async () => {
  const q = await call('quick_note', { text: 'Call the supply house' });
  assert.match(q.made, /^Inbox\/\d{4}-\d{2}-\d{2} \d{4}\.md$/);
  await call('journal', { day: '2026-12-20', text: 'First' });
  await call('journal', { day: '2026-12-20', text: 'Second' });
  assert.equal(await fsp.readFile(path.join(dir, 'Notes/Journal/2026-12-20.md'), 'utf8'), 'First\n\nSecond\n');
});

await t('tables: make one, add rows, read them back', async () => {
  const tb = await call('create_table', { folder: 'Docs', name: 'Jobs', rows_folder: 'Notes/Jobs', tag: 'job', columns: ['status', 'customer'], view: 'board' });
  await call('add_table_row', { table: tb.made, name: 'Smith furnace', properties: { status: 'Scheduled', customer: 'Smith' } });
  await call('add_table_row', { table: tb.made, name: 'Lee AC', properties: { status: 'Done' } });
  await put('Notes/Jobs/Not a job.md', 'no tag\n');
  const r = await call('read_page', { path: tb.made });
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows.find((x) => x.name === 'Smith furnace').customer, 'Smith');
});

await t('whiteboards: make one with arrows, add to it, read its words', async () => {
  const b = await call('create_board', { name: 'Wiring', items: [{ key: 'r', text: 'R (24V)' }, { key: 'w', text: 'W heat', color: 'red' }, { text: 'Thermostat', shape: 'text' }], arrows: [{ from: 'r', to: 'w', label: 'jumper' }] });
  const file = JSON.parse(await fsp.readFile(path.join(dir, b.made), 'utf8'));
  assert.equal(file.type, 'excalidraw');
  const arrow = file.elements.find((e) => e.type === 'arrow');
  assert.ok(arrow.startBinding.elementId && arrow.endBinding.elementId);
  const box = file.elements.find((e) => e.id === arrow.startBinding.elementId);
  assert.ok(box.boundElements.some((x) => x.id === arrow.id) && box.boundElements.some((x) => x.type === 'text'));
  await call('add_to_board', { path: b.made, items: [{ text: 'C common' }] });
  assert.match((await call('read_page', { path: b.made })).text, /C common/);
});

await t('move and trash: fixed folders stay, nothing is lost, trash restores', async () => {
  await refused('move_page', { path: 'Notes', new_name: 'Stuff' }, /fixed/);
  await refused('move_page', { path: 'Notes/Groceries 2.md', new_name: 'Groceries' }, /already there/);
  const m = await call('move_page', { path: 'Notes/Groceries 2.md', to_folder: 'Notes/Home', new_name: 'Shopping' });
  assert.equal(m.now, 'Notes/Home/Shopping.md');
  await put('Notes/Home/Shopping.md.excalidraw', '{}');
  await refused('trash_page', { path: 'Notes/Home/Shopping.md' }, /switched off/);
  process.env.DRIFT_CONNECTOR_TRASH = '1';
  await refused('trash_page', { path: 'Inbox' }, /fixed/);
  await refused('trash_page', { path: 'inbox' }, /fixed/);
  const tr = await call('trash_page', { path: 'Notes/Home/Shopping.md' });
  assert.ok(!(await vault.exists('Notes/Home/Shopping.md')) && !(await vault.exists('Notes/Home/Shopping.md.excalidraw')));
  const list = await call('list_trash');
  assert.ok(list.some((x) => x.id === tr.trash_id && x.from === 'Notes/Home/Shopping.md'));
  assert.equal((await call('restore_from_trash', { trash_id: tr.trash_id })).restored, 'Notes/Home/Shopping.md');
  assert.equal(await fsp.readFile(path.join(dir, 'Notes/Home/Shopping.md'), 'utf8'), 'More\n');
  assert.ok(await vault.exists('Notes/Home/Shopping.md.excalidraw'), 'the Edgeless drawing came back too');
});

await t('review fixes: odd text, list properties, shared and locked pages, versions, shortcuts, letter case, keys', async () => {
  await fsp.writeFile(path.join(dir, 'Notes/Old.txt'), Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]));
  await refused('edit_page', { path: 'Notes/Old.txt', how: 'append', text: 'x' }, /UTF-8/);
  assert.deepEqual([...(await fsp.readFile(path.join(dir, 'Notes/Old.txt')))], [0x63, 0x61, 0x66, 0xe9, 0x0a]);
  await put('Notes/People.md', '---\nstatus: Doing\nowners:\n  - bob\n  - amy\n---\nHi\n');
  await call('set_properties', { path: 'Notes/People.md', properties: { owners: null } });
  assert.equal(await fsp.readFile(path.join(dir, 'Notes/People.md'), 'utf8'), '---\nstatus: Doing\n---\nHi\n');
  await put('Notes/Locked.md', '---\nlocked: true\n---\nKeep\n');
  await refused('edit_page', { path: 'Notes/Locked.md', how: 'append', text: 'x' }, /locked/);
  await put('.drift/shared.json', JSON.stringify({ 'Notes/People.md': { room: 'r1' } }));
  await refused('edit_page', { path: 'Notes/People.md', how: 'append', text: 'x' }, /shared live/);
  await refused('edit_page', { path: 'Notes/Groceries.md', how: 'replace_all', text: 'x' }, /version/);
  await fsp.symlink(path.join(dir, '.drift'), path.join(dir, 'Notes', 'dot')).catch(() => {});
  await refused('read_page', { path: 'Notes/dot/shared.json' }, /shortcuts/);
  assert.equal((await call('create_page', { folder: 'Notes', title: 'groceries', content: 'x' })).made, 'Notes/groceries 2.md');
});

await t('listing', async () => {
  const l = await call('list_folder', { path: 'Notes', depth: 1 });
  assert.ok(l.items.some((x) => x.path === 'Notes/Work/'));
  assert.ok(!(await call('list_folder', {})).items.some((x) => x.path.startsWith('.drift')));
  assert.ok((await call('list_tags')).some((x) => x.tag === 'sop'));
  assert.ok((await call('list_recent', { limit: 3 })).length === 3);
});

await client.close();
await server.close();
await fsp.rm(dir, { recursive: true, force: true });
console.log(`Drift connector: all ${passed} checks passed.`);
