// Reminders and repeating to-dos read from plain text (remindParts.ts).  npm run test:remind
import assert from 'node:assert/strict';
const r = { ...(await import('../src/lib/remindParts.ts')), ...(await import('../src/lib/repeatParts.ts')) };
let n = 0;
const t = (name, f) => { f(); n++; console.log('ok  ', name); };
t('finds reminders on lines', () => {
  const body = '# Jobs\n- [ ] Call the Smiths (@2026-12-21 09:00)\n- [x] Order coil (@2026-12-19)\nPlain line (@2026-12-22 2:30 pm)\n```\n- [ ] not this (@2026-12-21)\n```\nbad (@2026-02-30)';
  const got = r.remindersIn(body);
  assert.deepEqual(got.map((x) => [x.text, x.when, x.done]), [
    ['Call the Smiths', '2026-12-21T09:00', false], ['Order coil', '2026-12-19T09:00', true], ['Plain line', '2026-12-22T14:30', false]]);
  assert.equal(got[0].line, '- [ ] Call the Smiths (@2026-12-21 09:00)');
  assert.deepEqual(r.remindersIn('nothing here'), []);
  assert.equal(r.remindersIn('- [ ] x (@2026-12-21)', '07:30')[0].when, '2026-12-21T07:30');
  assert.equal(r.remindersIn('- [ ] x (@2026-12-21 12:15 am)')[0].when, '2026-12-21T00:15');
  assert.equal(r.remindersIn('- [ ] Filter 📅 2027-01-01 🔁 every month (@2026-12-31)')[0].text, 'Filter');
});
t('a page reminder from front matter', () => {
  assert.deepEqual(r.pageReminder({ remind: '2026-12-21 9:00 pm' }, 'Smith job'), { line: '', text: 'Smith job', when: '2026-12-21T21:00', done: false });
  assert.equal(r.pageReminder({ remind: 'soon' }, 'x'), null);
  assert.equal(r.pageReminder({}, 'x'), null);
});
t('ticking a to-do', () => {
  assert.equal(r.tick('- [ ] Call (@2026-12-21)', '2026-12-21'), '- [x] Call (@2026-12-21) ✅ 2026-12-21');
  assert.equal(r.tick('  1. [ ] Nested', '2026-12-21'), '  1. [x] Nested ✅ 2026-12-21');
  assert.equal(r.tick('Not a to-do (@2026-12-21)', '2026-12-21'), 'Not a to-do (@2026-12-21)');
});
t('repeats move dates on', () => {
  assert.deepEqual(r.everyOf('x 🔁 every 2 weeks'), { n: 2, unit: 'week' });
  assert.equal(r.everyOf('x every week'), null); // needs the 🔁 mark
  assert.equal(r.stepDay('2026-01-31', { n: 1, unit: 'month' }), '2026-02-28');
  assert.equal(r.stepDay('2028-02-29', { n: 1, unit: 'year' }), '2029-02-28');
  assert.equal(r.stepDay('2026-12-18', { n: 1, unit: 'weekday' }), '2026-12-21'); // Friday → Monday
  assert.equal(r.stepDay('2026-12-28', { n: 1, unit: 'week' }), '2027-01-04');
  assert.equal(r.nextOf('- [x] Change filter 📅 2026-12-01 🔁 every month (@2026-12-01 08:00) ✅ 2026-12-02', '2026-12-02'),
    '- [ ] Change filter 📅 2027-01-01 🔁 every month (@2027-01-01 08:00)');
  assert.equal(r.nextOf('- [x] Water plants 🔁 every 3 days', '2026-12-20'), '- [ ] Water plants 🔁 every 3 days 📅 2026-12-23');
  assert.equal(r.nextOf('- [x] No repeat', '2026-12-20'), null);
});
t('a tick on a repeating line adds the next one above it', () => {
  const before = 'A\n- [ ] Filter 📅 2026-12-01 🔁 every month\nB';
  const after = 'A\n- [x] Filter 📅 2026-12-01 🔁 every month\nB';
  assert.deepEqual(r.repeatAfterTick(before, after, '2026-12-02'), { at: 1, text: '- [ ] Filter 📅 2027-01-01 🔁 every month' });
  assert.equal(r.repeatAfterTick(after, before, '2026-12-02'), null); // unticking adds nothing
  assert.equal(r.repeatAfterTick('- [ ] x', '- [x] x', '2026-12-02'), null);
  assert.equal(r.repeatAfterTick('a\nb', 'a\nc', '2026-12-02'), null);
});
t('repeating pages: which day is due, missed days make one copy', () => {
  const [mon] = r.cleanRepeats([{ source: 'Notes/Weekly review.md', every: 'week', on: 1, last: '2026-12-07' }]);
  assert.equal(mon.dir, 'Notes');
  assert.equal(r.dueDay(mon, '2026-12-13'), null); // last made the 7th, next Monday is the 14th
  assert.equal(r.dueDay(mon, '2026-12-14'), '2026-12-14');
  assert.equal(r.dueDay(mon, '2026-12-23'), '2026-12-21'); // missed the 14th and 21st: only the newest
  assert.equal(r.dueDay({ ...mon, last: '2026-12-21' }, '2026-12-23'), null);
  const end = r.cleanRepeats([{ source: 'Notes/Bills.md', every: 'month', on: 31 }])[0];
  assert.equal(r.dueDay(end, '2027-02-28'), '2027-02-28'); // the 31st = the last day in a short month
  assert.equal(r.dueDay(r.cleanRepeats([{ source: 'a.md', every: 'weekday' }])[0], '2026-12-20'), '2026-12-18'); // Sunday → Friday
  assert.deepEqual(r.cleanRepeats([{ source: '../x.md', every: 'day' }, { source: 'a.txt', every: 'day' }, { source: 'a.md', every: 'hourly' }]), []);
  assert.equal(r.repeatWords(mon), 'Every Monday'); assert.equal(r.repeatWords(end), 'Every month on the 31st');
});
console.log(`\n${n} checks passed`);
