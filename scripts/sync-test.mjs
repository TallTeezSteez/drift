// Sync safety checks: stamps, conflict copy names and names that work on every device.  npm run test:sync
// Runs the TypeScript file directly (Node 22.18+ strips the types).
import assert from 'node:assert/strict';
const s = await import('../src/lib/syncSafe.ts');

let n = 0;
const t = (name, f) => { f(); n++; console.log('ok  ', name); };

t('an older but different stamp counts as changed', () => {
  const mine = { modified: 1_764_500_000_000, size: 120 };
  assert.equal(s.sameStamp({ modified: mine.modified - 60_000, size: 140 }, mine), false); // edit made earlier elsewhere, arrived late
  assert.equal(s.sameStamp({ modified: mine.modified - 60_000, size: 120 }, mine), false); // same size, older time
  assert.equal(s.sameStamp({ modified: mine.modified, size: 121 }, mine), false); // same time, other size
  assert.equal(s.sameStamp({ modified: mine.modified + 5, size: 120 }, mine), false); // newer
});
t('the same stamp is unchanged; a missing stamp is never "the same"', () => {
  assert.equal(s.sameStamp({ modified: 5, size: 9 }, { modified: 5, size: 9 }), true);
  assert.equal(s.sameStamp(null, { modified: 5, size: 9 }), false);
  assert.equal(s.sameStamp({ modified: 5, size: 9 }, undefined), false);
});
t('conflict name keeps the extension and looks like Syncthing\'s', () => {
  const at = new Date(2026, 10, 30, 9, 5, 7);
  assert.equal(s.conflictName('Truck list.md', at), 'Truck list.sync-conflict-20261130-090507-DRIFT.md');
  assert.equal(s.conflictName('Plan.ddoc', at), 'Plan.sync-conflict-20261130-090507-DRIFT.ddoc');
  assert.equal(s.conflictName('Wiring.drawio.svg', at), 'Wiring.drawio.sync-conflict-20261130-090507-DRIFT.svg');
  assert.equal(s.conflictName('README', at), 'README.sync-conflict-20261130-090507-DRIFT');
  const c = s.conflictName('x.txt');
  assert.match(c, /\.sync-conflict-\d{8}-\d{6}-DRIFT\.txt$/);
  assert.ok(s.isConflictName(c));
  assert.ok(!s.isConflictName('x.txt'));
});
t('safeName: bad characters become dashes', () => {
  assert.equal(s.safeName('a:b?.md'), 'a-b-.md');
  assert.equal(s.safeName('Job 12/3 <Smith> "attic" | done*'), 'Job 12-3 -Smith- -attic- - done-');
  assert.equal(s.safeName('tab\there'), 'tab-here');
  assert.ok(s.hasBadChars('a:b') && !s.hasBadChars('a-b'));
});
t('safeName: Windows device names get a _', () => {
  assert.equal(s.safeName('CON.md'), 'CON_.md');
  assert.equal(s.safeName('con'), 'con_');
  assert.equal(s.safeName('Lpt1.txt'), 'Lpt1_.txt');
  assert.equal(s.safeName('nul.tar.gz'), 'nul_.tar.gz');
  assert.equal(s.safeName('Console.md'), 'Console.md');
  assert.equal(s.safeName('COM10.md'), 'COM10.md');
});
t('safeName: a FOLDER loses dots and spaces at its end, a file stem keeps its dots', () => {
  assert.equal(s.safeName('Notes.', true), 'Notes');
  assert.equal(s.safeName('Notes . .', true), 'Notes');
  assert.equal(s.safeName('...', true), '');
  assert.equal(s.safeName('Mr. Smith.'), 'Mr. Smith.'); // + ".md" = "Mr. Smith..md", a legal file
  assert.equal(s.safeName('Notes . .'), 'Notes . .');
  assert.equal(s.safeName('  Notes  '), 'Notes');
  assert.equal(s.safeName('  Notes  ', true), 'Notes');
  assert.equal(s.safeName('a:b?', true), 'a-b-');
  assert.equal(s.safeName('CON', true), 'CON_');
  assert.equal(s.safeName('CON.', true), 'CON_');
});
t('store edit counter moves on every change', () => {
  const a = s.storeEditCount(); s.storeEdited(); s.storeEdited();
  assert.equal(s.storeEditCount(), a + 2);
});
t('safeName: a normal name is unchanged', () => {
  for (const ok of ['Truck list.md', 'Furnace v2.1 install', '2026-11-30 0905.md', 'Jamie\'s notes', 'Café menu']) assert.equal(s.safeName(ok), ok);
});
console.log(`\n${n} checks passed`);
