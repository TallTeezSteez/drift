// Writing without symbols: what counts as a line mark, and how tables are read.  npm run test:write
import assert from 'node:assert/strict';
const p = await import('../src/editors/cleanWriteParts.ts');
let n = 0;
const t = (name, f) => { f(); n++; console.log('ok  ', name); };
const pre = (s) => { const r = p.linePrefix(s); return r && [r.kind, r.from, r.to, ...(r.done === undefined ? [] : [r.done])]; };

t('headings', () => {
  assert.deepEqual(pre('# Title'), ['head', 0, 2]); assert.deepEqual(pre('### A'), ['head', 0, 4]); assert.deepEqual(pre('# '), ['head', 0, 2]);
  assert.equal(pre('#tag'), null); assert.equal(pre('####### seven'), null); assert.equal(pre('#'), null);
});
t('bullets, tasks, quotes', () => {
  assert.deepEqual(pre('- a'), ['bullet', 0, 2]); assert.deepEqual(pre('  * a'), ['bullet', 2, 4]);
  assert.deepEqual(pre('- [ ] a'), ['task', 0, 6, false]); assert.deepEqual(pre('  - [x] a'), ['task', 2, 8, true]); assert.deepEqual(pre('1. [ ] a'), ['task', 0, 7, false]);
  assert.deepEqual(pre('> a'), ['quote', 0, 2]); assert.deepEqual(pre('> > a'), ['quote', 0, 4]);
});
t('things that only look like marks stay as typed', () => {
  for (const s of ['---', '* * *', '- - -', '1. step', '-5 degrees', 'a - b', '-', '', '**bold** start', '[ ] loose']) assert.equal(pre(s), null, s);
});
t('tables: cells, alignment, where a cell ends', () => {
  const src = '| Size | Pad |\n|:--|--:|\n| 3 ton | 36 |\n| a \\| b |';
  const { rows, align } = p.tableCells(src);
  assert.deepEqual(rows.map((r) => r.map((c) => c.text)), [['Size', 'Pad'], ['3 ton', '36'], ['a | b']]);
  assert.deepEqual(align, ['left', 'right']);
  for (const r of rows.slice(0, 2)) for (const c of r) assert.equal(src.slice(c.from, c.to), c.text);
});
t('tables without outer pipes, and empty cells', () => {
  assert.deepEqual(p.tableCells('a | b\n--|--\n1 | 2').rows.map((r) => r.map((c) => c.text)), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(p.tableCells('| a | b |\n|--|--|\n|  | 2 |').rows[1].map((c) => c.text), ['', '2']);
});
t('changing a table: one cell, a new row, a new column, taking them away', () => {
  const src = '| a | b |\n|---|--:|\n| 1 | 2 |';
  assert.equal(p.tableText(src, { cell: [1, 0, 'x | y\nz'] }), '| a | b |\n| --- | ---: |\n| x \\| y z | 2 |');
  assert.equal(p.tableText(src, { addRow: true }).split('\n').at(-1), '|  |  |');
  assert.equal(p.tableText(src, { addCol: true }), '| a | b |  |\n| --- | ---: | --- |\n| 1 | 2 |  |');
  assert.equal(p.tableText(src, { dropRow: 1 }), '| a | b |\n| --- | ---: |'); assert.equal(p.tableText(src, { dropRow: 0 }).split('\n').length, 3);
  assert.equal(p.tableText(src, { dropCol: 0 }), '| b |\n| ---: |\n| 2 |');
  const again = p.tableText(src, {}); assert.equal(p.tableText(again, {}), again);
});
t('pictures, boards and tables on a line of their own', () => {
  assert.equal(p.embedLine('![[Pad layout.excalidraw]]'), 'Pad layout.excalidraw'); assert.equal(p.embedLine(' ![a b](attachments/my%20pic.png) '), 'attachments/my pic.png');
  assert.equal(p.embedLine('![[Jobs.dbase|Jobs]]'), 'Jobs.dbase'); assert.equal(p.embedLine('![[Docs/x.drawio.svg]]'), 'Docs/x.drawio.svg');
  for (const s of ['![[Page]]', 'see ![[a.png]]', '![x](https://a.b/c.png)', '[[a.png]]', '![[clip.m4a]]', '![x](javascript:a.png)', '']) assert.equal(p.embedLine(s), null, s);
  assert.equal(p.cardLine('https://www.youtube.com/watch?v=abc'), 'https://www.youtube.com/watch?v=abc');
  assert.equal(p.cardLine('  <http://example.com/a>  '), 'http://example.com/a'); assert.equal(p.cardLine('https://example.com/x.'), 'https://example.com/x');
  for (const s of ['see https://a.com', 'https://a.com and more', '[x](https://a.com)', 'ftp://a.com', 'https://localhost', 'javascript:alert(1)', '- https://a.com', '']) assert.equal(p.cardLine(s), null, s);
});
t('cell words keep bold, italic and code; links become their words; html stays words', () => {
  assert.deepEqual(p.cellParts('**R** and `C`'), [{ text: 'R', tag: 'strong' }, { text: ' and ' }, { text: 'C', tag: 'code' }]);
  assert.deepEqual(p.cellParts('[[Furnace SOP|the SOP]]'), [{ text: 'the SOP' }]); assert.deepEqual(p.cellParts('[x](https://a.b)'), [{ text: 'x' }]);
  assert.deepEqual(p.cellParts('<img src=x>'), [{ text: '<img src=x>' }]);
});
console.log(`\n${n} groups passed`);
