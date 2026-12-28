// Journal: days, weeks and which pages count.  npm run test:journal
import assert from 'node:assert/strict';
const j = await import('../src/lib/journal.ts');
let n = 0;
const t = (name, f) => { f(); n++; console.log('ok  ', name); };
t('real days only', () => {
  assert.equal(j.journalDay('Notes/Journal/2026-12-16.md'), '2026-12-16');
  for (const p of ['Notes/Journal/2026-02-30.md', 'Notes/Journal/2026-12-16 2.md', 'Notes/Journal/a/2026-12-16.md', 'Docs/Journal/2026-12-16.md', 'Notes/Journal/2026-12-16.txt', 'Notes/2026-12-16.md']) assert.equal(j.journalDay(p), null, p);
  assert.equal(j.realDay('2028-02-29'), true); assert.equal(j.realDay('2026-02-29'), false); assert.equal(j.realDay('../../x'), false);
});
t('days across months, years and clock changes', () => {
  assert.equal(j.addDays('2026-12-31', 1), '2027-01-01'); assert.equal(j.addDays('2026-03-01', -1), '2026-02-28');
  let d = '2026-01-01'; for (let i = 0; i < 730; i++) { const e = j.addDays(d, 1); assert.ok(e > d); assert.equal(j.addDays(e, -1), d); d = e; } assert.equal(d, '2028-01-01');
});
t('weeks run Sunday to Saturday', () => {
  assert.deepEqual(j.weekOf('2026-12-16'), ['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']);
  assert.equal(j.weekOf('2026-12-13')[0], '2026-12-13'); assert.equal(j.weekOf('2026-12-19')[0], '2026-12-13');
});
t('the folder is only tucked away when it holds nothing but days', () => {
  const f = (...l) => ({ name: 'Journal', path: j.JOURNAL, dir: true, children: l.map((x) => ({ name: x, path: `${j.JOURNAL}/${x}`, dir: false })) });
  assert.equal(j.onlyDays(f('2026-12-16.md', '2026-12-15.md')), true); assert.equal(j.onlyDays(f('2026-12-16.md', 'Ideas.md')), false); assert.equal(j.onlyDays(f()), false);
  assert.deepEqual([...j.writtenDays([{ name: 'Notes', path: 'Notes', dir: true, children: [f('2026-12-16.md', 'Ideas.md')] }])], ['2026-12-16']);
});
console.log(`${n} groups passed`);
