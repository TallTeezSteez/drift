// Version history rules: when a copy is kept, names, times.  npm run test:history
// Runs the TypeScript file directly (Node 22.18+ strips the types). The file work is tested by `cargo test` (history.rs).
import assert from 'node:assert/strict';
const h = await import('../src/lib/historyRules.ts');

let n = 0;
const t = (name, f) => { f(); n++; console.log('ok  ', name); };
const MIN = 60_000;

t('no copy yet: keep the text just saved', () => {
  assert.equal(h.decide(null, 'hello', 1_000_000, 5 * MIN), 'keep');
});
t('newest copy younger than the interval: wait', () => {
  const now = 10 * MIN;
  assert.equal(h.decide({ at: now - 4 * MIN, text: 'old' }, 'new', now, 5 * MIN), 'wait');
  assert.equal(h.decide({ at: now - 30_000, text: null }, 'new', now, MIN), 'wait');
});
t('interval passed: keep if different, skip if identical', () => {
  const now = 10 * MIN;
  assert.equal(h.decide({ at: now - 5 * MIN, text: 'old' }, 'new', now, 5 * MIN), 'keep');
  assert.equal(h.decide({ at: now - 6 * MIN, text: 'same' }, 'same', now, 5 * MIN), 'same');
  assert.equal(h.decide({ at: now - 6 * MIN, text: null }, 'x', now, 5 * MIN), 'read'); // read the newest copy first
});
t('over 2 MB: never', () => {
  const big = 'x'.repeat(h.MAX_BYTES + 1);
  assert.equal(h.decide(null, big, 0, MIN), 'big');
  assert.equal(h.decideNow(null, big), 'big');
  assert.equal(h.decide(null, 'x'.repeat(h.MAX_BYTES), 0, MIN), 'keep');
});
t('before a Restore: keep the current text whatever the time, unless it is the newest copy', () => {
  assert.equal(h.decideNow(null, 'now'), 'keep');
  assert.equal(h.decideNow({ at: Date.now(), text: 'before' }, 'now'), 'keep');
  assert.equal(h.decideNow({ at: Date.now(), text: 'now' }, 'now'), 'same');
  assert.equal(h.decideNow({ at: Date.now(), text: null }, 'now'), 'read');
});
t('settings: only the offered choices, else the defaults', () => {
  assert.deepEqual([1, 5, 15, 30].map(h.everyMinutes), [1, 5, 15, 30]);
  assert.equal(h.everyMinutes(undefined), 5);
  assert.equal(h.everyMinutes(0), 5);
  assert.equal(h.everyMinutes('15'), 5);
  assert.deepEqual([3, 7, 14, 30].map(h.keepDays), [3, 7, 14, 30]);
  assert.equal(h.keepDays(undefined), 7);
  assert.equal(h.keepDays(-1), 7);
  assert.equal(h.MAX_PER_PAGE, 100);
});
t('copy names are UTC, and read back to the same moment', () => {
  const at = new Date(Date.UTC(2026, 10, 30, 9, 5, 7));
  assert.equal(h.stampName(at), '20261130-090507');
  assert.equal(h.nameTime('20261130-090507.md').getTime(), at.getTime());
  assert.equal(h.nameTime('20261130-090507-2.ddoc').getTime(), at.getTime());
  assert.equal(h.nameTime('Truck list.md'), null);
  assert.equal(h.nameTime('20261130-090507'), null);
  assert.match(h.stampName(), /^\d{8}-\d{6}$/);
  // Round trip for any moment, whatever this computer's time zone is.
  for (const ms of [0, 1_764_500_000_000, Date.now()]) {
    const d = new Date(Math.floor(ms / 1000) * 1000);
    assert.equal(h.nameTime(`${h.stampName(d)}.md`).getTime(), d.getTime());
  }
});
t('UTC names keep "newest = last name" across a daylight-saving fall-back', () => {
  // US fall-back 2026-11-01: 1:30 AM local happens twice. In UTC the later copy always sorts after the earlier one.
  const first = new Date(Date.UTC(2026, 10, 1, 5, 30)); // 1:30 AM CDT
  const second = new Date(Date.UTC(2026, 10, 1, 6, 15)); // 1:15 AM CST, an hour later but earlier on the clock
  assert.ok(h.stampName(second) > h.stampName(first));
});
t('"x minutes ago"', () => {
  const now = Date.UTC(2026, 10, 30, 12);
  assert.equal(h.ago(now - 10_000, now), 'just now');
  assert.equal(h.ago(now - MIN, now), '1 minute ago');
  assert.equal(h.ago(now - 5 * MIN, now), '5 minutes ago');
  assert.equal(h.ago(now - 60 * MIN, now), '1 hour ago');
  assert.equal(h.ago(now - 25 * 60 * MIN, now), 'yesterday');
  assert.equal(h.ago(now - 4 * 24 * 60 * MIN, now), '4 days ago');
  assert.equal(h.ago(now + 5000, now), 'just now'); // clock a little ahead
});
t('Open as a new page: a name next to the page, extension kept', () => {
  const at = new Date(2026, 10, 30, 10, 15);
  assert.equal(h.versionFileName('Notes/Truck list.md', at), 'Truck list (version 2026-11-30 1015).md');
  assert.equal(h.versionFileName('Docs/Plan.ddoc', at), 'Plan (version 2026-11-30 1015).ddoc');
  assert.equal(h.versionFileName('Docs/Diagrams/Wiring.drawio.svg', at), 'Wiring (version 2026-11-30 1015).drawio.svg');
  assert.equal(h.versionFileName('Files/README', at), 'README (version 2026-11-30 1015)');
  assert.ok(!/[<>:"|?*]/.test(h.versionFileName('Notes/a.md', at)));
});
// keepCurrent (Restore's "keep the text right now first"): Restore may only go ahead on 'kept' or 'same'.
const io = (newest, opts = {}) => {
  const saved = [];
  return { saved, io: {
    newest: async () => { if (opts.listFails) throw new Error('list failed'); return newest; },
    fill: async (n) => { if (opts.readFails) throw new Error('read failed'); n.text = opts.text ?? ''; },
    save: async (t) => { if (opts.saveFails) throw new Error('disk full'); saved.push(t); },
  } };
};
const tests = [
  ['keepCurrent: no copies yet = a copy is written, "kept"', async () => { const x = io(null); assert.equal(await h.keepCurrent(x.io, 'now'), 'kept'); assert.deepEqual(x.saved, ['now']); }],
  ['keepCurrent: different from the newest = "kept", even right after another copy', async () => { const x = io({ at: Date.now(), text: 'before' }); assert.equal(await h.keepCurrent(x.io, 'now'), 'kept'); assert.deepEqual(x.saved, ['now']); }],
  ['keepCurrent: identical to the newest copy (read from disk) = "same", nothing written', async () => { const x = io({ at: 1, text: null, name: 'a' }, { text: 'now' }); assert.equal(await h.keepCurrent(x.io, 'now'), 'same'); assert.deepEqual(x.saved, []); }],
  ['keepCurrent: over 2 MB = "big", nothing written (Restore must stop)', async () => { const x = io(null); assert.equal(await h.keepCurrent(x.io, 'x'.repeat(h.MAX_BYTES + 1)), 'big'); assert.deepEqual(x.saved, []); }],
  ['keepCurrent: the copy fails to write = throws (Restore must stop)', async () => { await assert.rejects(h.keepCurrent(io(null, { saveFails: true }).io, 'now'), /disk full/); }],
  ['keepCurrent: the list fails = throws', async () => { await assert.rejects(h.keepCurrent(io(null, { listFails: true }).io, 'now'), /list failed/); }],
  ['keepCurrent: the newest copy can\'t be read = throws, never "same"', async () => { await assert.rejects(h.keepCurrent(io({ at: 1, text: null, name: 'a' }, { readFails: true }).io, 'now'), /read failed/); }],
];
for (const [name, f] of tests) { await f(); n++; console.log('ok  ', name); }
console.log(`\n${n} checks passed`);
