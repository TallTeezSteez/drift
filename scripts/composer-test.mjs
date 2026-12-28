// Merge and split pages: joining two texts, merging front matter, pointing links at the other page, the name guess.
// npm run test:composer. Runs the TypeScript files directly (Node 22.18+ strips the types). composerParts.ts uses the real
// front matter code in tags.ts, so the small hook below lets Node find "./tags" (and what it imports) without ".ts".
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  if (/^\\.\\.?\\//.test(spec) && !/\\.[a-z]+$/i.test(spec)) return next(spec + '.ts', ctx);
  return next(spec, ctx);
}`));
const c = await import('../src/lib/composerParts.ts');
const L = await import('../src/lib/links.ts');

let n = 0;
const t = (name, f) => { f(); n++; console.log('ok  ', name); };
const md = { intoMd: true, addMd: true };

t('bodies: one blank line, the heading, then the added text, one line break at the end', () => {
  assert.equal(c.joinBodies('B text\n\n\n', '\n\nA text\n', '# A'), 'B text\n\n# A\n\nA text\n');
  assert.equal(c.joinBodies('B text', 'A text', null), 'B text\n\nA text\n');
  assert.equal(c.joinBodies('', 'A text', '# A'), '# A\n\nA text\n');
  assert.equal(c.joinBodies('B', '', '# A'), 'B\n\n# A\n');
  assert.equal(c.joinBodies('', '', null), '');
  // Indented first line of the added text keeps its indent (only blank lines at the seam go).
  assert.equal(c.joinBodies('B', '\n    code\n', null), 'B\n\n    code\n');
});
t('the other page\'s line endings win', () => {
  assert.equal(c.joinBodies('B one\r\nB two\r\n', 'A one\nA two\n', '# A'), 'B one\r\nB two\r\n\r\n# A\r\n\r\nA one\r\nA two\r\n');
  assert.equal(c.joinBodies('B\n', 'A1\r\nA2', null), 'B\n\nA1\nA2\n');
});
t('no second heading when the added page already starts with its name', () => {
  assert.equal(c.headingFor('Pump notes', '\n# Pump notes\n\ntext', true), null);
  assert.equal(c.headingFor('Pump notes', '## **Pump** notes', true), null);
  assert.equal(c.headingFor('Pump notes', '# Pump notes 2', true), '# Pump notes');
  assert.equal(c.headingFor('Pump notes', 'text', false), 'Pump notes');
});
t('merge: tags joined, the other page keeps its own property values, front matter never in the body', () => {
  const B = '---\ntags: [hvac]\nstatus: done\n---\n# B\n\nB text\n';
  const A = '---\ntags: [install, hvac]\nstatus: open\ndue: 2026-12-01\n---\nA text\n';
  const r = c.mergePages(B, A, { ...md, heading: 'A' });
  assert.deepEqual(r.tags, ['hvac', 'install']);
  assert.ok(r.raw.startsWith('---\n'));
  assert.equal((r.raw.match(/^---$/gm) ?? []).length, 2, 'one front matter block');
  assert.match(r.raw, /^status: done$/m);
  assert.match(r.raw, /^due: 2026-12-01$/m);
  assert.doesNotMatch(r.raw, /status: open/);
  assert.ok(r.raw.endsWith('# B\n\nB text\n\n# A\n\nA text\n'));
});
t('merge: nothing new for the front matter = the other page\'s block stays exactly as written', () => {
  const B = '---\nstatus:   done   # mine\nweird line\n---\nB text\n';
  const A = '---\nstatus: open\n---\nA text\n';
  assert.equal(c.mergePages(B, A, { ...md, heading: null }).raw, '---\nstatus:   done   # mine\nweird line\n---\nB text\n\nA text\n');
  assert.equal(c.mergePages('B text\n', 'A text\n', { ...md, heading: null }).raw, 'B text\n\nA text\n');
});
t('merge: the other page gets a front matter block when only this page had one', () => {
  const r = c.mergePages('B text\n', '---\ntags: [a]\nowner: Sam\n---\nA text\n', { ...md, heading: 'A' });
  assert.equal(r.raw, '---\ntags: [a]\nowner: Sam\n---\nB text\n\n# A\n\nA text\n');
});
t('merge: a BOM stays, and front matter behind it is still found (both sides)', () => {
  const B = '﻿---\ntags: [b]\n---\nB text\n';
  const A = '﻿---\ntags: [a]\n---\nA text\n';
  const r = c.mergePages(B, A, { ...md, heading: null });
  assert.equal(r.raw, '﻿---\ntags: [b, a]\n---\nB text\n\nA text\n');
  assert.ok(!r.raw.slice(1).includes('﻿'));
  assert.equal(c.mergePages('B\n', '﻿A\n', { ...md, heading: null }).raw, 'B\n\nA\n');
});
t('merge into a text file: plain heading line, tags handed back for the tag store, properties dropped', () => {
  const r = c.mergePages('B text\r\n', '---\ntags: [a]\nowner: Sam\n---\nA text\n', { intoMd: false, addMd: true, heading: 'A', addTags: ['x'] });
  assert.equal(r.raw, 'B text\r\n\r\nA\r\n\r\nA text\r\n');
  assert.deepEqual(r.tags, ['a', 'x']);
  const t2 = c.mergePages('---\nnot: front\n---\n', 'A', { intoMd: false, addMd: false, heading: null });
  assert.equal(t2.raw, '---\nnot: front\n---\n\nA\n', 'a text file\'s own text is never read as front matter');
});

// Links: a little notes folder, matched the way Drift does it (whole name first, then at a "#").
const paths = ['Notes/A.md', 'Notes/B.md', 'Notes/C# notes.md', 'Notes/Jobs/A.md', 'Notes/Other.md'];
const { targetTries: tries } = await import('../src/lib/linkParts.ts');
const find = (from) => (target) => {
  for (const tr of tries(target)) {
    const p = tr.page ? L.resolveLink(tr.page, paths, from) : null;
    if (p) return { path: p, page: tr.page };
  }
  return null;
};

t('links to the merged page point at the other page; headings and labels stay', () => {
  const text = 'See [[A]], [[a|the A page]], [[A#Setup]], [[A#Setup|setup]] and ![[A#Parts]].\n[[Other]] [[#Local]] [[C# notes]]';
  const r = c.repoint(text, find('Notes/Other.md'), 'Notes/A.md', 'B', 'Notes/B.md');
  assert.equal(r.text, 'See [[B]], [[B|the A page]], [[B#Setup]], [[B#Setup|setup]] and ![[B#Parts]].\n[[Other]] [[#Local]] [[C# notes]]');
  assert.equal(r.count, 5);
});
t('a link that reaches another page with the same name is left alone', () => {
  const r = c.repoint('[[Jobs/A]] and [[A]]', find('Notes/Other.md'), 'Notes/A.md', 'B', 'Notes/B.md');
  assert.equal(r.text, '[[Jobs/A]] and [[B]]');
  assert.equal(r.count, 1);
  const r2 = c.repoint('[[Jobs/A]] and [[A]]', find('Notes/Other.md'), 'Notes/Jobs/A.md', 'B', 'Notes/B.md');
  assert.equal(r2.text, '[[B]] and [[A]]');
});
t('markdown links and property links move too; code stays code', () => {
  const text = '---\nbook: "[[A]]"\n---\n[the page](Notes/A.md) [web](https://x.y/Notes/A.md)\n`[[A]]`\n```\n[[A]]\n```\n~~~md\n[[A]]\n~~~\n[[A]]';
  const r = c.repoint(text, find('Notes/Other.md'), 'Notes/A.md', 'New B', 'Notes/New B.md');
  assert.equal(r.text, '---\nbook: "[[New B]]"\n---\n[the page](Notes/New%20B.md) [web](https://x.y/Notes/A.md)\n`[[A]]`\n```\n[[A]]\n```\n~~~md\n[[A]]\n~~~\n[[New B]]');
  assert.equal(r.count, 3);
});
t('nothing to change = the same text back', () => {
  const s = 'No links here.\r\nOne [[Other]].';
  const r = c.repoint(s, find('Notes/B.md'), 'Notes/A.md', 'B', 'Notes/B.md');
  assert.equal(r.text, s);
  assert.equal(r.count, 0);
});

t('a link with words inside a table row ([[A\\|words]]) is re-pointed and keeps its \\|', () => {
  const r = c.repoint('| [[A\\|the A page]] | [[A#Part\\|part]] | [[Other\\|x]] |', find('Notes/Other.md'), 'Notes/A.md', 'B', 'Notes/B.md');
  assert.equal(r.text, '| [[B\\|the A page]] | [[B#Part\\|part]] | [[Other\\|x]] |');
  assert.equal(r.count, 2);
});
t('inside the merged text, links between the two pages become same-page links or words', () => {
  // A's own text: links to A and to B both now sit in B.
  const inA = c.repoint('See [[A#Part]], [[A#Part|the part]], [[A]], [[A|here]], ![[A]], ![[B#Top]], [[B]], [b](Notes/B.md), [[Other]].',
    find('Notes/A.md'), 'Notes/A.md', 'B', 'Notes/B.md', 'old');
  assert.equal(inA.text, 'See [[#Part]], [[#Part|the part]], A, here, A, [[#Top]], B, b, [[Other]].');
  // B's own text: only links to A change; B's own links stay as they were.
  const inB = c.repoint('[[A]] [[A#Part]] [[B]] [[#Mine]]', find('Notes/B.md'), 'Notes/A.md', 'B', 'Notes/B.md', 'new');
  assert.equal(inB.text, 'A [[#Part]] [[B]] [[#Mine]]');
});
t('a second try never adds the text twice', () => {
  const once = c.mergePages('B text\n', 'A text\n', { ...md, heading: 'A' }).raw;
  assert.equal(once, 'B text\n\n# A\n\nA text\n');
  assert.equal(c.mergePages(once, 'A text\n', { ...md, heading: 'A' }).raw, once);
  assert.equal(c.mergePages(once, 'A text\n', { ...md, heading: null }).raw, once, 'heading box changed between tries');
  const crlf = c.mergePages('B\r\n', 'A1\nA2\n', { ...md, heading: null }).raw;
  assert.equal(c.mergePages(crlf, 'A1\nA2\n', { ...md, heading: null }).raw, crlf);
  assert.equal(c.alreadyIn('B text\n', 'A text'), false);
  assert.equal(c.alreadyIn('B\n', ''), false);
  // Whole lines only: the end of a word is not "already there".
  assert.equal(c.alreadyIn('Step 11\n', '1'), false);
  assert.equal(c.alreadyIn('That is undone\n', 'done'), false);
  assert.equal(c.mergePages('Step 11\n', '1\n', { ...md, heading: 'A' }).raw, 'Step 11\n\n# A\n\n1\n');
  assert.equal(c.mergePages('Step 11\n', '1\n', { ...md, heading: 'A' }).already, false);
  assert.equal(c.alreadyIn('B\ndone\n', 'done'), true);
  assert.equal(c.mergePages(once, 'A text\n', { ...md, heading: 'A' }).already, true);
});
t('Split: a selection that cuts a code block in half is spotted', () => {
  assert.equal(c.cutsFence('text\n```js\nlet a = 1;\n'), true);
  assert.equal(c.cutsFence('let a = 1;\n```\nafter'), true);
  assert.equal(c.cutsFence('before\n```js\nlet a = 1;\n```\nafter'), false);
  assert.equal(c.cutsFence('~~~\ncode\n~~~'), false);
  assert.equal(c.cutsFence('Plain text with `inline` code'), false);
  assert.equal(c.cutsFence('```\na\n```\n~~~\nb'), true);
});
t('new page name: first heading, else the first few words, without markdown marks', () => {
  assert.equal(c.nameFromSelection('Some intro\n## **Wiring** the board ##\nmore'), 'Wiring the board');
  assert.equal(c.nameFromSelection('- [ ] Call the *supply house* about the coil, then the rest'), 'Call the supply house about the');
  assert.equal(c.nameFromSelection('\n\n> Quote from [[Jake|the sales manager]] here.'), 'Quote from the sales manager here');
  assert.equal(c.nameFromSelection('1. First step.'), 'First step');
  assert.equal(c.nameFromSelection('   \n'), 'New page');
  assert.equal(c.nameFromSelection('**'), 'New page');
});

console.log(`\n${n} composer checks passed`);
