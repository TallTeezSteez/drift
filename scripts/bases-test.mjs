// Database math: the Table's totals row and grouping for Board, Cards and List.  npm run test:bases
// Runs the TypeScript file directly (Node 22.18+ strips the types).
import assert from 'node:assert/strict';
import { register } from 'node:module';
// baseMore.ts imports baseMath.ts as "./baseMath": let Node find it without ".ts".
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  if (/^\\.\\.?\\//.test(spec) && !/\\.[a-z]+$/i.test(spec)) return next(spec + '.ts', ctx);
  return next(spec, ctx);
}`));
const b = await import('../src/views/baseMath.ts');

let n = 0;
const t = (name, f) => { f(); n++; console.log('ok  ', name); };

t('numbers: plain, commas, dollars, minus, blank and words', () => {
  assert.equal(b.parseNum(12), 12);
  assert.equal(b.parseNum('1,200'), 1200);
  assert.equal(b.parseNum('$45'), 45);
  assert.equal(b.parseNum('$1,234.50'), 1234.5);
  assert.equal(b.parseNum(' 7 '), 7);
  assert.equal(b.parseNum('-3.5'), -3.5);
  assert.equal(b.parseNum('-$20'), -20);
  assert.equal(b.parseNum('$-20'), -20);
  assert.equal(b.parseNum('($45)'), -45);
  assert.equal(b.parseNum('.5'), 0.5);
  assert.equal(b.parseNum(''), null);
  assert.equal(b.parseNum('   '), null);
  assert.equal(b.parseNum(null), null);
  assert.equal(b.parseNum(undefined), null);
  assert.equal(b.parseNum('3 ton'), null);
  assert.equal(b.parseNum('12,00'), null); // not a real thousands comma
  assert.equal(b.parseNum('1,2345'), null);
  assert.equal(b.parseNum(true), null);
  assert.equal(b.parseNum(['1', '2']), null);
  assert.equal(b.parseNum(NaN), null);
  assert.equal(b.parseNum(Infinity), null);
});

t('dates: a day, a day with a time, and things that are not days', () => {
  assert.equal(b.parseDay('2026-12-01'), '2026-12-01');
  assert.equal(b.parseDay(' 2026-12-01 '), '2026-12-01');
  assert.equal(b.parseDay('2026-12-01T08:30'), '2026-12-01');
  assert.equal(b.parseDay('2026-12-01 08:30'), '2026-12-01');
  assert.equal(b.parseDay('2026-13-01'), null);
  assert.equal(b.parseDay('12/01/2026'), null);
  assert.equal(b.parseDay('next week'), null);
  assert.equal(b.parseDay(''), null);
  assert.equal(b.parseDay(20261201), null);
  assert.equal(b.parseDay(null), null);
});

t('dates that do not exist are not dates', () => {
  assert.equal(b.parseDay('2026-02-31'), null);
  assert.equal(b.parseDay('2026-04-31'), null);
  assert.equal(b.parseDay('2026-02-29'), null); // 2026 is not a leap year
  assert.equal(b.parseDay('2028-02-29'), '2028-02-29');
  assert.equal(b.parseDay('2026-00-10'), null);
  assert.equal(b.parseDay('2026-12-00'), null);
  assert.equal(b.parseDay('2026-12-31'), '2026-12-31');
  assert.equal(b.total('latest', ['2026-02-31', '2026-02-10']), '2026-02-10');
});

t('two minus signs are not a number: (-45), ($-45), -$-45', () => {
  assert.equal(b.parseNum('(-45)'), null);
  assert.equal(b.parseNum('( -45 )'), null);
  assert.equal(b.parseNum('($-45)'), null);
  assert.equal(b.parseNum('-$-45'), null);
  assert.equal(b.parseNum('--45'), null);
  assert.equal(b.parseNum('(45)'), -45);
  assert.equal(b.parseNum('($45)'), -45);
  assert.equal(b.total('sum', ['(-45)', '10']), '10');
});

t('a saved total only shows while it fits the column type', () => {
  assert.equal(b.fits('sum', 'number'), true);
  assert.equal(b.fits('sum', 'text'), false); // column changed from number to text: no Sum shown
  assert.equal(b.fits('avg', 'select'), false);
  assert.equal(b.fits('latest', 'date'), true);
  assert.equal(b.fits('latest', 'number'), false);
  assert.equal(b.fits('count', 'text'), true);
  assert.equal(b.fits('unique', undefined), true);
  assert.equal(b.fits(undefined, 'number'), false);
  // the saved choice itself is kept by cleanTotals (type is not checked there), so it comes back if the type does
  assert.deepEqual(b.cleanTotals({ price: 'sum' }), { price: 'sum' });
});

const mixed = [3, '1,200', '$45', '', null, undefined, 'ask Jake', ['a', 'b'], true, '2.5'];

t('count, filled, empty, unique on mixed values', () => {
  assert.equal(b.total('count', mixed), '10');
  assert.equal(b.total('filled', mixed), '7'); // 3, 1,200, $45, ask Jake, [a,b], true, 2.5
  assert.equal(b.total('empty', mixed), '3'); // '', null, undefined
  assert.equal(b.total('unique', ['Open', 'open ', 'Done', '', null, 'Done']), '2'); // case and spaces don't count
  assert.equal(b.total('unique', [['a', 'b'], ['a', 'b'], ['b']]), '2');
  assert.equal(b.total('none', mixed), '');
});

t('sum, average, smallest, largest use only the numbers', () => {
  assert.equal(b.total('sum', mixed), '1,250.5'); // 3 + 1200 + 45 + 2.5
  assert.equal(b.total('avg', mixed), '312.63'); // 1250.5 / 4 = 312.625
  assert.equal(b.total('min', mixed), '2.5');
  assert.equal(b.total('max', mixed), '1,200');
  assert.equal(b.total('sum', [-5, '2']), '-3');
});

t('money stays money when every number was written with $', () => {
  assert.equal(b.total('sum', ['$45', '$1,200', '', '-$5']), '$1,240');
  assert.equal(b.total('avg', ['$10', '$15']), '$12.5');
  assert.equal(b.total('min', ['$10', '($15)']), '-$15');
  assert.equal(b.total('sum', ['$45', 5]), '50'); // one plain number = plain
});

t('totals on empty and text-only columns', () => {
  for (const k of ['sum', 'avg', 'min', 'max', 'earliest', 'latest']) {
    assert.equal(b.total(k, []), '—', k);
    assert.equal(b.total(k, ['', null, 'words']), '—', k);
  }
  assert.equal(b.total('count', []), '0');
  assert.equal(b.total('filled', []), '0');
  assert.equal(b.total('empty', []), '0');
  assert.equal(b.total('unique', []), '0');
});

t('earliest and latest dates skip blanks and non-dates', () => {
  const days = ['2026-12-05', '', 'soon', '2026-11-30T09:00', null, '2027-01-02'];
  assert.equal(b.total('earliest', days), '2026-11-30');
  assert.equal(b.total('latest', days), '2027-01-02');
});

t('which totals each column type offers', () => {
  assert.deepEqual(b.totalKinds('text'), ['none', 'count', 'filled', 'empty', 'unique']);
  assert.deepEqual(b.totalKinds('number').slice(-4), ['sum', 'avg', 'min', 'max']);
  assert.deepEqual(b.totalKinds('date').slice(-2), ['earliest', 'latest']);
  assert.ok(!b.totalKinds('select').includes('sum'));
  assert.ok(!b.totalKinds(undefined).includes('sum'));
});

t('saved totals are checked: unknown kinds, none and junk drop out', () => {
  assert.deepEqual(b.cleanTotals({ tons: 'sum', due: 'latest', lead: 'none', x: 'explode', y: 5 }), { tons: 'sum', due: 'latest' });
  assert.deepEqual(b.cleanTotals(null), {});
  assert.deepEqual(b.cleanTotals('sum'), {});
  assert.deepEqual(b.cleanTotals(['sum']), {});
  assert.deepEqual(b.cleanTotals(JSON.parse('{"__proto__":"sum","tons":"avg"}')), { tons: 'avg' });
});

const rows = [
  { n: 'a', s: 'Done' }, { n: 'b', s: 'Scheduled' }, { n: 'c', s: '' }, { n: 'd', s: 'Waiting on parts' },
  { n: 'e', s: 'Scheduled' }, { n: 'f', s: 'Mystery' }, { n: 'g' }, { n: 'h', s: 'Another' },
];
const opts = ['Sold', 'Scheduled', 'In progress', 'Done'];

t('group order: choices in their order, then other values as they turn up, then no value', () => {
  assert.deepEqual(b.groupKeys(rows, (r) => r.s, opts), ['Scheduled', 'Done', 'Waiting on parts', 'Mystery', 'Another', '']);
  // Board keeps the empty choice columns
  assert.deepEqual(b.groupKeys(rows, (r) => r.s, opts, true), ['Sold', 'Scheduled', 'In progress', 'Done', 'Waiting on parts', 'Mystery', 'Another', '']);
  assert.deepEqual(b.groupKeys([], (r) => r.s, opts, true), [...opts, '']);
  assert.deepEqual(b.groupKeys([], (r) => r.s, opts), []);
});

t('groupRows keeps each row once, in order, inside its group', () => {
  const g = b.groupRows(rows, (r) => r.s, opts);
  assert.deepEqual(g.map((x) => [x.key, x.rows.map((r) => r.n).join('')]), [
    ['Scheduled', 'be'], ['Done', 'a'], ['Waiting on parts', 'd'], ['Mystery', 'f'], ['Another', 'h'], ['', 'cg'],
  ]);
  assert.equal(g.reduce((a, x) => a + x.rows.length, 0), rows.length);
});

t('group by a checkbox or a list groups by its words', () => {
  const g = b.groupRows([{ v: true }, { v: false }, { v: true }, { v: ['x', 'y'] }], (r) => r.v);
  assert.deepEqual(g.map((x) => [x.key, x.rows.length]), [['true', 2], ['false', 1], ['x, y', 1]]);
});

t('a few hundred rows stay quick', () => {
  const many = Array.from({ length: 5000 }, (_, i) => ({ s: `S${i % 7}`, v: `$${i}` }));
  const t0 = performance.now();
  b.groupRows(many, (r) => r.s, ['S3']);
  b.total('sum', many.map((r) => r.v));
  assert.equal(b.total('sum', many.map((r) => r.v)), '$12,497,500');
  b.total('unique', many.map((r) => r.s));
  assert.ok(performance.now() - t0 < 200);
});

t('calendar: which day a date falls on', () => {
  assert.equal(b.dayOf('2026-12-16'), '2026-12-16'); assert.equal(b.dayOf('2026-12-16T09:30'), '2026-12-16');
  for (const x of ['', null, 'soon', '2026-13-01', '2026-02-30', '12/16/2026', '2026-12-161']) assert.equal(b.dayOf(x), null, String(x));
});
t('calendar: the weeks of a month', () => {
  const dec = b.monthWeeks(2026, 11); // Dec 1, 2026 is a Tuesday
  assert.equal(dec.length, 5); assert.equal(dec[0][0], '2026-11-29'); assert.equal(dec[0][2], '2026-12-01'); assert.equal(dec[4][6], '2027-01-02');
  assert.equal(b.monthWeeks(2026, 1).length, 4); assert.equal(b.monthWeeks(2026, 7).length, 6);
  for (const w of dec) assert.equal(w.length, 7);
});

// ---- Worked-out columns (baseMore.ts): formulas, Linked from, rollups ----
const m = await import('../src/views/baseMore.ts');
const today = new Date(2026, 11, 18);
const run = (f, props = {}, name = 'Row') => m.runFormula(f, props, name, today);
t('formulas: math, text, compare, if', () => {
  assert.equal(run('price * qty', { price: '$12.50', qty: 4 }).value, 50);
  assert.equal(run('{Unit price} * 2', { 'Unit price': 3 }).value, 6);
  assert.equal(run('prop("Unit price") + 1', { 'Unit price': 3 }).value, 4);
  assert.equal(run('if(status = "Done", "✓", "")', { status: 'done' }).value, '✓');
  assert.equal(run('if(status = "Done", "✓", "")', { status: 'Open' }).value, '');
  assert.equal(run('name & " (" & status & ")"', { status: 'Open' }, 'Smith').value, 'Smith (Open)');
  assert.equal(run('"Job " + 5').value, 'Job 5');
  assert.equal(run('round(10 / 3, 2)').value, 3.33);
  assert.equal(run('2 + 3 * 4').value, 14);
  assert.equal(run('(2 + 3) * 4').value, 20);
  assert.equal(run('-2 + 5').value, 3);
  assert.equal(run('done and not late', { done: true, late: false }).value, true);
  assert.equal(run('hours > 8 or overtime', { hours: '9' }).value, true);
  assert.equal(run('empty(notes)', {}).value, true);
  assert.equal(run('max(a, b, 3)', { a: 1, b: 7 }).value, 7);
  assert.equal(run('missing + 1', {}).value, 1); // an empty column counts as 0 in math
  assert.equal(run('Price', { price: 5 }).value, 5); // names match without caring about capitals
});
t('formulas: dates', () => {
  assert.equal(run('days(due)', { due: '2026-12-25' }).value, 7);
  assert.equal(run('days(due)', { due: '2026-12-11' }).value, -7);
  assert.equal(run('daysBetween(start, end)', { start: '2026-12-01', end: '2027-01-01' }).value, 31);
  assert.equal(run('dateAdd(due, 2, "weeks")', { due: '2026-12-25' }).value, '2027-01-08');
  assert.equal(run('dateAdd(due, 1, "month")', { due: '2026-01-31' }).value, '2026-03-03');
  assert.equal(run('year(due) & "-" & month(due)', { due: '2026-12-25' }).value, '2026-12');
  assert.equal(run('today()').value, '2026-12-18');
  assert.equal(run('due < today()', { due: '2026-12-01' }).value, true);
});
t('formulas: mistakes say what is wrong, nothing runs', () => {
  assert.match(run('price *').error, /ends too soon/);
  assert.match(run('foo(1)').error, /no function called "foo"/);
  assert.match(run('"open').error, /closing quote/);
  assert.match(run('1 / 0').error, /zero/);
  assert.match(run('days(due)', {}).error, /needs a date/);
  assert.match(run('round()').error, /takes 1 to 2/);
  assert.match(run('a ; b').error, /doesn't know the sign/);
  assert.match(run('constructor.prototype', {}).error ?? 'none', /none|can't/); // a plain (missing) column name, never JS
  assert.equal(run('constructor', {}).value, null);
  assert.equal(run('__proto__', {}).value, null);
  assert.match(run('constructor(1)').error, /no function/);
  assert.match(run('toString()').error, /no function/);
});
const all = [
  { path: 'Notes/Jobs/Smith furnace.md', name: 'Smith furnace', props: { status: 'Open' }, tags: [] },
  { path: 'Notes/Jobs/Lee heat pump.md', name: 'Lee heat pump', props: {}, tags: [] },
  { path: 'Notes/Tasks/Pull permit.md', name: 'Pull permit', props: { job: '[[Smith furnace]]', hours: 2, done: true, due: '2026-12-20' }, tags: [] },
  { path: 'Notes/Tasks/Set furnace.md', name: 'Set furnace', props: { job: '[[Smith furnace|the Smith job]]', hours: '6', done: false, due: '2026-12-22' }, tags: [] },
  { path: 'Notes/Tasks/Order coil.md', name: 'Order coil', props: { job: ['[[Lee heat pump]]', '[[Smith furnace]]'], hours: 1, done: true }, tags: [] },
];
const jobs = all.slice(0, 2);
t('linked from: every page pointing here, worked out, never written', () => {
  const w = m.workOut({ backlinks: { Tasks: { from: 'job' } } }, jobs, all, today);
  assert.deepEqual(w.rows[0].props.Tasks, ['[[Order coil]]', '[[Pull permit]]', '[[Set furnace]]']);
  assert.deepEqual(w.rows[1].props.Tasks, ['[[Order coil]]']);
  assert.equal(w.kinds.Tasks, 'links');
  assert.equal(jobs[0].props.Tasks, undefined); // the pages themselves are untouched
});
t('rollups: through Linked from, or through a link property', () => {
  const cfg = {
    backlinks: { Tasks: { from: 'job' } },
    rollups: { Hours: { via: 'Tasks', prop: 'hours', kind: 'sum' }, Done: { via: 'Tasks', prop: 'done', kind: 'checked' }, Next: { via: 'Tasks', prop: 'due', kind: 'earliest' }, Count: { via: 'Tasks', prop: 'x', kind: 'count' }, Names: { via: 'Tasks', prop: 'job', kind: 'list' } },
  };
  const w = m.workOut(cfg, jobs, all, today);
  assert.equal(w.rows[0].props.Hours, 9);
  assert.equal(w.rows[0].props.Done, 67);
  assert.equal(w.rows[0].props.Next, '2026-12-20');
  assert.equal(w.rows[0].props.Count, 3);
  assert.equal(w.rows[1].props.Hours, 1);
  assert.equal(w.kinds.Hours, 'number'); assert.equal(w.kinds.Next, 'date');
  const back = m.workOut({ rollups: { 'Job status': { via: 'job', prop: 'status', kind: 'list' } } }, all.slice(2), all, today);
  assert.equal(back.rows[0].props['Job status'], 'Open');
  assert.equal(back.rows[2].props['Job status'], 'Open'); // Lee has no status, Smith is Open
});
t('formulas can use links, rollups and the formula before them', () => {
  const cfg = { backlinks: { Tasks: { from: 'job' } }, rollups: { Hours: { via: 'Tasks', prop: 'hours', kind: 'sum' } }, formulas: { Cost: 'Hours * 95', Big: 'if(Cost > 500, "Big job", "Small")' } };
  const w = m.workOut(cfg, jobs, all, today);
  assert.equal(w.rows[0].props.Cost, 855); assert.equal(w.rows[0].props.Big, 'Big job');
  assert.equal(w.rows[1].props.Big, 'Small');
  assert.equal(w.kinds.Cost, 'number'); assert.equal(w.kinds.Big, 'text');
  const bad = m.workOut({ formulas: { X: 'Hours *' } }, jobs, all, today);
  assert.match(bad.errors.X, /ends too soon/);
});
t('odd settings in a file are left out', () => {
  const c = m.cleanMore({ formulas: { ok: '1', bad: 5, '': 'x' }, backlinks: { a: { from: 3 }, b: { from: 'job' } }, rollups: { r: { via: 'a', prop: 'b', kind: 'explode' } } });
  assert.deepEqual(c.formulas, { ok: '1' }); assert.deepEqual(c.backlinks, { b: { from: 'job' } }); assert.deepEqual(c.rollups, {});
});


t('sub-items: under their parent, in the table order, loops broken, folding', () => {
  const R = (name, parent) => ({ path: `Notes/${name}.md`, name, props: parent ? { parent: `[[${parent}]]` } : {}, tags: [] });
  const rows = [R('Install'), R('Rough in', 'Install'), R('Set furnace', 'Install'), R('Run line set', 'Rough in'), R('Start up'), R('A', 'B'), R('B', 'A')];
  const out = m.nest(rows, 'parent').map((x) => `${'  '.repeat(x.depth)}${x.row.name}${x.kids ? ` (${x.kids})` : ''}`);
  assert.deepEqual(out, ['Install (2)', '  Rough in (1)', '    Run line set', '  Set furnace', 'Start up', 'A (1)', '  B']);
  const shut = m.nest(rows, 'parent', new Set(['Notes/Install.md'])).map((x) => x.row.name);
  assert.deepEqual(shut, ['Install', 'Start up', 'A', 'B']);
  assert.equal(m.nest(rows, 'nothing').length, rows.length);
});
t('row templates are checked', () => {
  const tp = m.cleanTemplates([{ name: ' Service call ', props: { status: 'To do', hours: 1, odd: { x: 1 }, list: ['a'] }, body: '## Notes\n' }, { name: '' }, 'x', { name: 'No body' }]);
  assert.deepEqual(tp, [{ name: 'Service call', props: { status: 'To do', hours: 1, list: ['a'] }, body: '## Notes\n' }, { name: 'No body', props: {}, body: '' }]);
  assert.deepEqual(m.cleanTemplates(null), []);
});

// ---- Timeline and Chart math (baseTime.ts) ----
const tm = await import('../src/views/baseTime.ts');
t('timeline: bars, moving and stretching', () => {
  assert.deepEqual(tm.barOf({ start: '2026-12-01', end: '2026-12-05' }, 'start', 'end'), { start: '2026-12-01', end: '2026-12-05' });
  assert.deepEqual(tm.barOf({ start: '2026-12-01' }, 'start', 'end'), { start: '2026-12-01', end: '2026-12-01' });
  assert.deepEqual(tm.barOf({ start: '2026-12-09', end: '2026-12-01' }, 'start', 'end'), { start: '2026-12-09', end: '2026-12-09' }); // end before start = one day
  assert.deepEqual(tm.barOf({ end: '2026-12-03' }, 'start', 'end'), { start: '2026-12-03', end: '2026-12-03' });
  assert.equal(tm.barOf({}, 'start', 'end'), null);
  const b = { start: '2026-12-28', end: '2027-01-02' };
  assert.deepEqual(tm.moved(b, 'move', 5), { start: '2027-01-02', end: '2027-01-07' });
  assert.deepEqual(tm.moved(b, 'end', -10), { start: '2026-12-28', end: '2026-12-28' }); // never shorter than one day
  assert.deepEqual(tm.moved(b, 'start', 3), { start: '2026-12-31', end: '2027-01-02' });
  assert.deepEqual(tm.moved(b, 'start', 30), { start: '2027-01-02', end: '2027-01-02' });
  assert.equal(tm.daysBetween('2027-03-13', '2027-03-15'), 2); // across the clock change
  const r = tm.rangeOf([b], '2026-12-18', 'week');
  assert.ok(r.from <= '2026-11-27'); assert.equal(new Date(r.from + 'T12:00').getDay(), 0); assert.ok(tm.addDays(r.from, r.days) > '2027-01-02');
  assert.ok(tm.marks(r.from, r.days, 'week').every((m) => new Date(tm.addDays(r.from, m.at) + 'T12:00').getDay() === 0));
});
t('chart: how many per value, sums, averages, months', () => {
  const rows = [{ props: { status: 'Open', price: 100, due: '2026-10-03' } }, { props: { status: 'Done', price: '$50', due: '2026-12-09' } }, { props: { status: 'Open', price: 30 } }, { props: {} }];
  const c = tm.cleanChart({ by: 'status' }, 'x');
  assert.deepEqual(tm.chartData(rows, c).map((d) => [d.label, d.value]), [['Open', 2], ['Done', 1], ['No value', 1]]);
  assert.deepEqual(tm.chartData(rows, { ...c, value: 'price', how: 'sum' }, [{ name: 'Done', color: 'g' }, { name: 'Open', color: 'b' }]).map((d) => [d.label, d.value, d.color]), [['Done', 50, 'g'], ['Open', 130, 'b'], ['No value', 0, undefined]]);
  assert.deepEqual(tm.chartData(rows, { ...c, value: 'price', how: 'avg' }).slice(0, 1).map((d) => d.value), [65]);
  const months = tm.chartData(rows, { ...c, by: 'due' }, [], true).map((d) => [d.label, d.value]);
  assert.deepEqual(months, [['Oct 2026', 1], ['Nov 2026', 0], ['Dec 2026', 1], ['No value', 2]]);
  assert.deepEqual(tm.cleanChart({ type: 'pie', how: 'x' }, 'status'), { type: 'bar', by: 'status', value: 'count', how: 'sum' });
  assert.deepEqual(tm.niceSteps(7), [0, 2, 4, 6, 8]); assert.deepEqual(tm.niceSteps(130), [0, 50, 100, 150]);
});
console.log(`\n${n} checks passed`);
