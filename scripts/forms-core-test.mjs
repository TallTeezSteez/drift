// Checks the shared form engine (forms-core) the way Airflow Design uses it. Run: npm run test:forms
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const ctx = { window: {} }; ctx.window = ctx;
vm.runInNewContext(readFileSync('forms-core/forms-core.js', 'utf8') + ';window.FormsCore = FormsCore;', ctx);
const F = ctx.FormsCore;
const form = { drift: 1, kind: 'form', title: 'Sold job', thanks: '', progress: false, saveAnswers: true, onePage: true,
  perSystem: { label: 'System', shared: ['po'] }, pages: [{ id: 'p1', title: 'Job', items: [
    { id: 'po', type: 'short', label: 'PO number', required: true },
    { id: 'mod', type: 'short', label: 'Model number', required: true, either: 'plate' },
    { id: 'plate', type: 'photo', label: 'Photo: data plate', required: true, either: 'mod' },
    { id: 'sn', type: 'number', label: 'How many new supply runs?' },
    { id: 's', type: 'group', label: 'Supply runs', unit: 'Run', countFrom: 'sn', max: 12, items: [
      { id: 'n', type: 'short', label: 'Room' },
      { id: 'g', type: 'choice', label: 'Register goes in', options: ['Ceiling', 'Floor', 'Sidewall'] },
      { id: 'c', type: 'choice', label: 'Floor color', options: ['White', 'Brown'], showIf: { conds: [{ q: '@g', op: 'is', value: 'Floor' }] } },
    ] },
  ] }, { id: 'p2', title: 'Check', items: [
    { id: 'drain', type: 'yesno', label: 'Drain done right?', check: true },
    { id: 'flue', type: 'yesno', label: 'Flue done right?', check: true },
    { id: 'nd', type: 'long', label: "What's not done", showIf: { conds: [{ q: '::anycheck', op: 'is', value: 'No' }] } },
    { id: 'eq', type: 'choice', label: 'Equipment', options: ['Furnace', 'Condenser + coil'] },
    { id: 'big', type: 'short', label: 'Big job notes', showIf: { conds: [{ q: 'sn', op: '>=', value: '3' }] } },
    { id: 'notf', type: 'short', label: 'Not furnace', showIf: { conds: [{ q: 'eq', op: 'answered, not', value: 'Furnace' }] } },
  ] }] };
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

let r = F.resolve(form, { sn: '2', s1g: 'Floor', s1c: 'Brown', s2g: 'Ceiling', s2c: 'White', s3n: 'ghost' });
ok(r.shownQ.has('s1c') && !r.shownQ.has('s2c'), 'a copy item shows only when its own sibling matches');
ok(!('s2c' in r.answers) && !('s3n' in r.answers), 'answers of hidden copies and copies past the count are dropped');
ok(r.copies.get('s').length === 2, 'two run cards for "2"');
ok(!r.shownQ.has('nd'), 'no not-done box while every check is Yes or blank');
r = F.resolve(form, { drain: 'Yes', flue: 'No' });
ok(r.shownQ.has('nd'), 'any check = No opens the not-done box');
ok(!('::anycheck' in r.answers), 'the pseudo answer is never saved');
ok(!F.resolve(form, { sn: '2' }).shownQ.has('big') && F.resolve(form, { sn: '3' }).shownQ.has('big'), '"is at least" works');
ok(!F.resolve(form, {}).shownQ.has('notf') && !F.resolve(form, { eq: 'Furnace' }).shownQ.has('notf') && F.resolve(form, { eq: 'Condenser + coil' }).shownQ.has('notf'), '"is answered and is not" needs an answer');
const q = (id) => form.pages[0].items.find((x) => x.id === id);
ok(F.check(q('mod'), '', { plate: ['a.jpg'] }) === '', 'model OR photo: the photo counts');
ok(F.check(q('mod'), '', {}) !== '', 'model OR photo: neither = missing');
ok(F.check(q('plate'), [], {}) !== '', 'photo required');
ok(F.groupCount(q('s'), { sn: '40' }) === 12, 'copies stop at max');
ok(F.answerQuestions(form).some((x) => x.id === 's12c'), 'answer ids include every possible copy');
ok(F.needsCore2(form) && !F.needsCore2({ ...form, onePage: false, perSystem: undefined, pages: [{ id: 'p', title: 'p', items: [{ id: 'a', type: 'short', label: 'A' }] }] }), 'core 2 is flagged only when used');
const file = F.answerFile(form, { po: '123', sn: '1', s1n: 'Den' }, 0, [{ name: 'System 2', answers: { po: '123', sn: '0' } }]);
ok(file.includes('## System 1') && file.includes('## System 2') && file.includes('Run 1: Room'), 'answer file has every system and run labels');
const back = F.parseAnswerFile('x.md', file);
ok(back.answers.s1n === 'Den' && back.systems[0].name === 'System 2', 'answer file reads back with systems');
ok(F.readForm(JSON.stringify(form)).pages[0].items.find((x) => x.id === 's').items.length === 3, 'readForm keeps group items');
const heads = { id: 'h', type: 'group', label: 'Heads', unit: 'Head', countFrom: 'heads', max: 4, items: [{ id: 'plate', type: 'photo', label: 'Photo: head {n} data plate' }, { id: 'mod', type: 'short', label: 'model' }] };
const hc = F.groupCopies(heads, 2);
ok(hc[2].label === 'Photo: head 2 data plate' && hc[2].short === 'Photo: head 2 data plate' && hc[3].label === 'Head 2: model' && hc[3].short === 'model', '{n} wording and card wording');
console.log(`forms-core: ${n} checks passed`);
