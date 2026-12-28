// Blocks of a page for the ⠿ handle: find, move, turn into, duplicate, delete.  npm run test:blocks
import assert from 'node:assert/strict';
const b = await import('../src/editors/blockParts.ts');
let n = 0;
const t = (name, f) => { f(); n++; console.log('ok  ', name); };
const L = (s) => s.split('\n');
const J = (l) => l.join('\n');
const at = (s, line) => b.blockAtLine(b.blocksOf(L(s)), line);
const move = (s, from, to, after) => J(b.moveBlock(L(s), at(s, from), at(s, to), after));

t('finds the blocks', () => {
  const s = '---\ntags: [a]\n---\n# Title\nSome words\nmore words\n\n- one\n  - child\n- two\n\n> quote\n> more\n\n```js\nx\n\n```\n| a | b |\n|---|---|\n\n![[x.excalidraw]]\n---';
  assert.deepEqual(b.blocksOf(L(s)).map((x) => `${x.kind}:${x.from}-${x.to}`),
    ['heading:3-3', 'text:4-5', 'list:7-8', 'list:9-9', 'quote:11-12', 'code:14-17', 'table:18-19', 'embed:21-21', 'rule:22-22']);
  assert.equal(at(s, 6), null); // a blank line is no block
  assert.equal(at(s, 1), null); // front matter is no block
});
t('a list item takes its children, also across one empty line', () => {
  assert.deepEqual(b.blocksOf(L('- a\n  - b\n\n  more of a\n- c')).map((x) => `${x.from}-${x.to}`), ['0-3', '4-4']);
});
t('moves paragraphs with one empty line between them', () => {
  assert.equal(move('A\n\nB\n\nC', 4, 0, false), 'C\n\nA\n\nB');
  assert.equal(move('A\n\nB\n\nC', 0, 4, true), 'B\n\nC\n\nA');
  assert.equal(move('A\n\nB\n\nC', 0, 4, false), 'B\n\nA\n\nC');
  assert.equal(move('A\n\nB\n\nC', 0, 2, true), 'B\n\nA\n\nC');
  assert.equal(move('A\n\nB\n\nC\n', 4, 2, false), 'A\n\nC\n\nB\n');
});
t('list items move without making the list loose', () => {
  assert.equal(move('- a\n- b\n- c', 2, 0, false), '- c\n- a\n- b');
  assert.equal(move('- a\n  - kid\n- b', 0, 2, true), '- b\n- a\n  - kid');
  assert.equal(move('Intro\n\n- a\n- b', 0, 3, true), '- a\n- b\n\nIntro');
});
t('no move onto itself or next to itself', () => {
  for (const [f, to, a] of [[0, 0, false], [2, 0, true], [2, 4, false]]) assert.equal(move('A\n\nB\n\nC', f, to, a), 'A\n\nB\n\nC');
});
t('front matter stays on top', () => {
  assert.equal(move('---\nx: 1\n---\nA\n\nB', 5, 3, false), '---\nx: 1\n---\nB\n\nA');
  assert.equal(move('---\nx: 1\n---\n\nA\n\nB', 4, 6, true), '---\nx: 1\n---\n\nB\n\nA'); // his empty line under the front matter stays
});
t('turn into keeps the words', () => {
  const turn = (s, line, k) => J(b.turnInto(L(s), at(s, line), k));
  assert.equal(turn('Hello there', 0, 'h2'), '## Hello there');
  assert.equal(turn('## Hello', 0, 'text'), 'Hello');
  assert.equal(turn('Hello\nworld', 0, 'bullet'), '- Hello\n  world');
  assert.equal(turn('- [x] done', 0, 'number'), '1. done');
  assert.equal(turn('  - a\n    - kid', 0, 'todo'), '  - [ ] a\n    - kid');
  assert.equal(turn('> a\n> b', 0, 'text'), 'a\nb');
  assert.equal(turn('a\nb', 0, 'code'), '```\na\nb\n```');
  assert.equal(turn('```py\nx = 1\n```', 0, 'quote'), '> x = 1');
  assert.equal(turn('> [!note] Title\n> body', 0, 'text'), 'Title\nbody');
});
t('duplicate and delete', () => {
  assert.equal(J(b.duplicateBlock(L('A\n\nB'), at('A\n\nB', 0))), 'A\n\nA\n\nB');
  assert.equal(J(b.duplicateBlock(L('- a\n- b'), at('- a\n- b', 0))), '- a\n- a\n- b');
  assert.equal(J(b.deleteBlock(L('A\n\nB\n\nC'), at('A\n\nB\n\nC', 2))), 'A\n\nC');
  assert.equal(J(b.deleteBlock(L('A\n\nB'), at('A\n\nB', 2))), 'A');
  assert.equal(J(b.deleteBlock(L('A\n\nB\n'), at('A\n\nB\n', 0))), 'B\n');
});
t('only the changed lines are sent', () => {
  assert.deepEqual(b.spanChange(['a', 'b', 'c', 'd'], ['a', 'c', 'b', 'd']), { from: 1, to: 3, insert: ['c', 'b'] });
  assert.equal(b.spanChange(['a'], ['a']), null);
  assert.deepEqual(b.spanChange(['a', 'b'], ['a']), { from: 1, to: 2, insert: [] });
});
console.log(`${n} groups passed`);
