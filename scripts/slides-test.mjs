// Slides from a page: where a page splits (rules, not front matter, not code, not heading underlines; headings when there are
// no rules) and each slide's title.  npm run test:slides
// Runs the TypeScript file directly (Node 22.18+ strips the types); it only imports marked.
import assert from 'node:assert/strict';

const s = await import('../src/lib/slideParts.ts');

let n = 0;
const t = (name, f) => { f(); n++; console.log('ok  ', name); };

t('--- lines split the page into slides', () => {
  const r = s.splitSlides('# One\n\nHello\n\n---\n\n# Two\n\nMore\n\n---\n\n# Three\n');
  assert.equal(r.by, 'rules');
  assert.deepEqual(r.slides, ['# One\n\nHello', '# Two\n\nMore', '# Three']);
});
t('five slides, longer dashes count too, blank slides are dropped', () => {
  const r = s.splitSlides('A\n\n---\n\nB\n\n-----\n\nC\n\n---\n\n---\n\nD\n\n---\nE\n\n---\n');
  assert.deepEqual(r.slides, ['A', 'B', 'C', 'D', 'E']);
});
t('front matter is not a slide and its fences do not split', () => {
  const r = s.splitSlides('---\ntags: [a]\nstatus: draft\n---\n# Title\n\nBody\n');
  assert.equal(r.by, 'one');
  assert.deepEqual(r.slides, ['# Title\n\nBody']);
  assert.deepEqual(s.splitSlides('\uFEFF---\ntitle: x\n---\n\nA\n\n---\n\nB').slides, ['A', 'B']);
});
t('--- inside a code block never splits', () => {
  const page = 'Intro\n\n```yaml\n---\nkey: 1\n---\n```\n\n~~~\n---\n~~~\n\nEnd';
  const r = s.splitSlides(page);
  assert.equal(r.by, 'one');
  assert.equal(r.slides.length, 1);
  assert.ok(r.slides[0].includes('key: 1'));
  // With a real rule as well: the code block stays whole in its slide.
  assert.deepEqual(s.splitSlides('```\n---\n```\n\n---\n\nTwo').slides, ['```\n---\n```', 'Two']);
});
t('a --- right under a line of text is a heading underline, not a rule', () => {
  const r = s.splitSlides('Big title\n---\n\nText');
  assert.equal(r.by, 'one');
  assert.deepEqual(r.slides, ['Big title\n---\n\nText']);
});
t('--- after a list, quote or table is a rule', () => {
  assert.deepEqual(s.splitSlides('- a\n  more\n---\n> q\n---\n| a | b |\n|---|---|\n| 1 | 2 |\n---\nend').slides,
    ['- a\n  more', '> q', '| a | b |\n|---|---|\n| 1 | 2 |', 'end']);
});
t('*** and ___ are plain rules inside a slide', () => {
  assert.deepEqual(s.splitSlides('A\n\n***\n\nB\n\n___\n\nC').slides, ['A\n\n***\n\nB\n\n___\n\nC']);
});
t('no rules: split before each # and ## heading, text before the first heading is its own slide', () => {
  const r = s.splitSlides('Opening words\n\n# Part one\n\nA\n\n### Small\n\nB\n\n## Part two\n\nC\n\nPart three\n---\n\nD');
  assert.equal(r.by, 'headings');
  assert.deepEqual(r.slides, ['Opening words', '# Part one\n\nA\n\n### Small\n\nB', '## Part two\n\nC', 'Part three\n---\n\nD']);
});
t('# inside a code block is not a heading', () => {
  assert.deepEqual(s.splitSlides('# A\n\n```sh\n# comment\n```\n\n# B').slides, ['# A\n\n```sh\n# comment\n```', '# B']);
});
t('a page with neither is one slide; an empty page is one empty slide', () => {
  assert.deepEqual(s.splitSlides('Just text\n\nand more'), { slides: ['Just text\n\nand more'], by: 'one' });
  assert.deepEqual(s.splitSlides(''), { slides: [''], by: 'one' });
  assert.deepEqual(s.splitSlides('# Only one\n\nx'), { slides: ['# Only one\n\nx'], by: 'one' });
});
t('footnotes and link definitions stay in the page that is rendered', () => {
  const r = s.splitSlides('See [x][r] and fn[^1].\n\n---\n\nNext\n\n[r]: https://e.com\n[^1]: the note');
  const joined = s.joinForRender(r.slides);
  assert.ok(joined.includes('[r]: https://e.com') && joined.includes('[^1]: the note'));
  assert.equal(joined.split(s.CUT).length, 2);
});
t('Windows line ends split the same', () => {
  assert.deepEqual(s.splitSlides('A\r\n\r\n---\r\n\r\nB\r\n').slides, ['A', 'B']);
});
t('slide title: first heading in plain words', () => {
  assert.equal(s.slideTitle('Some text\n\n## The **plan** for [[Jobs#Today|today]]\n\n# Later'), 'The plan for today');
  assert.equal(s.slideTitle('Setext title\n---\n\nx'), 'Setext title');
  assert.equal(s.slideTitle('```\n# not this\n```\n\n### This one'), 'This one');
  assert.equal(s.slideTitle('# [Site](https://x.com) and `code`'), 'Site and code');
});
t('slide title: no heading = start of the first line of text', () => {
  assert.equal(s.slideTitle('Just a *line*\nsecond line'), 'Just a line');
  assert.equal(s.slideTitle('- a list only'), '');
  assert.equal(s.slideTitle(''), '');
  const long = s.slideTitle('word '.repeat(30));
  assert.ok(long.length <= 58 && long.endsWith('…'));
});

console.log(`\n${n} checks passed`);
