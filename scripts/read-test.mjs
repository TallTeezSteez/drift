// Read aloud: a page's words without markdown symbols, where they came from, and the sentences.  npm run test:read
// Runs the TypeScript files directly (Node 22.18+ strips the types); they import nothing. Also the phonemizer (phonemize.ts + en-us.txt.gz).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const r = await import('../src/readaloud/textParts.ts');

let n = 0;
const t = (name, f) => { f(); n++; console.log('ok  ', name); };
const say = (md, kind) => r.speakable(md, kind).text;

t('front matter, code, pictures and rules say nothing', () => {
  const md = '---\ntags: [a]\nicon: 🌊\n---\n# Plan\n\nFirst part.\n\n```js\nconst x = 1;\n```\n\n![[photo.png]]\n![a pic](attachments/a.png)\n\n---\n\nLast part.';
  assert.equal(say(md), 'Plan.\nFirst part.\nLast part.');
});
t('marks around words go, links say their words', () => {
  assert.equal(say('Some **bold**, *it*, ~~old~~, ==hi== and `code`.'), 'Some bold, it, old, hi and code.');
  assert.equal(say('See [the site](https://example.com) and [[Folder/My page]] and [[Other|that one]] and [[Page#Part]].'), 'See the site and My page and that one and Page.');
  assert.equal(say('Go to https://example.com/x?y=1 now.'), 'Go to  now.');
  assert.equal(say('snake_case stays, _this_ goes. #tag too.'), 'snake_case stays, this goes. tag too.');
  assert.equal(say('A note[^1] here.\n\n[^1]: The note.'), 'A note here.');
  assert.equal(say('First we check the [pump'), 'First we check the pump'); // picked text that cuts a link
});
t('list items, to-dos and headings are their own sentences', () => {
  const sp = say('## Shopping\n- milk\n- [ ] eggs\n1. bread');
  assert.equal(sp, 'Shopping.\nmilk.\neggs.\nbread.');
  assert.deepEqual(r.sentences(sp).map((x) => x.text), ['Shopping.', 'milk.', 'eggs.', 'bread.']);
});
t('quotes and callouts lose their marks', () => {
  assert.equal(say('> [!note] Heads up\n> Be careful.'), 'Heads up Be careful.');
});
t('tables read cell by cell, the rule line says nothing', () => {
  assert.equal(say('| Name | Size |\n| --- | --- |\n| Pump | 3 |'), 'Name, Size.\nPump, 3.');
});
t('a .txt is read just as it is', () => {
  assert.equal(say('# not a heading **x**', 'txt'), '# not a heading **x**');
});
t('every spoken spot points back at its place in the source', () => {
  const md = '---\na: 1\n---\n# Title\n\nHello **world**. See [this](http://x.y).';
  const sp = r.speakable(md);
  const w = sp.text.indexOf('world');
  assert.equal(md.slice(r.srcAt(sp, w), r.srcAt(sp, w) + 5), 'world');
  const th = sp.text.indexOf('this');
  assert.equal(md.slice(r.srcAt(sp, th), r.srcAt(sp, th) + 4), 'this');
  const ti = sp.text.indexOf('Title');
  assert.equal(md.slice(r.srcAt(sp, ti), r.srcAt(sp, ti) + 5), 'Title');
});
t('sentences: stops, abbreviations, numbers and offsets', () => {
  const text = 'Dr. Smith came at 3.5 p.m. today. Was it late? Yes! See example.com for more… And then';
  const s = r.sentences(text);
  assert.deepEqual(s.map((x) => x.text), ['Dr. Smith came at 3.5 p.m. today.', 'Was it late?', 'Yes!', 'See example.com for more…', 'And then']);
  for (const x of s) assert.equal(text.slice(x.start, x.end), x.text);
  assert.equal(r.sentences('A b.', 10)[0].start, 10);
});
t('a very long sentence is cut into parts the voice can read', () => {
  const long = Array.from({ length: 120 }, (_, i) => `word${i}`).join(' ') + ', and then ' + Array.from({ length: 40 }, (_, i) => `more${i}`).join(' ') + '.';
  const s = r.sentences(long);
  assert.ok(s.length > 1);
  for (const x of s) assert.ok(x.text.length <= r.MAX_SENTENCE, `${x.text.length}`);
  assert.equal(s.map((x) => x.text).join(' ').replace(/\s+/g, ' '), long);
});
t('blank lines end a sentence; empty bits are dropped', () => {
  assert.deepEqual(r.sentences('One line\n\nTwo line\n\n\n  \n').map((x) => x.text), ['One line', 'Two line']);
  assert.deepEqual(r.sentences('... !!! ---'), []);
});
t('sentenceAt finds the sentence for a spot', () => {
  const s = r.sentences('One. Two. Three.');
  assert.equal(r.sentenceAt(s, 0), 0);
  assert.equal(r.sentenceAt(s, 6), 1);
  assert.equal(r.sentenceAt(s, 99), 2);
});

// The phonemizer: English to Kokoro's sounds (Misaki symbols), no eSpeak.
const { English } = await import('../src/readaloud/phonemize.ts');
const en = new English(gunzipSync(readFileSync(new URL('../src/readaloud/en-us.txt.gz', import.meta.url))).toString('utf8'));
const ph = (x) => en.phonemize(x);
/** Every sound Kokoro's tokenizer knows. */
const KOKORO = new Set([...';:,.!?—…"()“” \u0303ʣʥʦʨᵝꭧAIOQSTWYᵊabcdefhijklmnopqrstuvwxyzɑɐɒæβɔɕçɖðʤəɚɛɜɟɡɥɨɪʝɯɰŋɳɲɴøɸθœɹɾɻʁɽʂʃʈʧʊʋʌɣɤχʎʒʔˈˌːʰʲ↓→↗↘ᵻ']);
t('phonemizer: the dictionary is loaded', () => { assert.ok(en.size > 120000, `${en.size}`); });
t('phonemizer: common words come from the dictionary', () => {
  assert.equal(ph('Hello, world.'), 'həlˈO, wˈɜɹld.');
  assert.equal(ph('The cat sat.'), 'ðə kˈæt sˈæt.');
  assert.equal(ph("Don't go!"), 'dˈOnt ɡˈO!');
});
t('phonemizer: HVAC words', () => {
  assert.equal(ph('thermostat'), 'θˈɜɹməstˌæt');
  assert.equal(ph('furnace'), 'fˈɜɹnəs');
  assert.equal(ph('Check the duct.'), 'ʧˈɛk ðə dˈʌkt.');
});
t('phonemizer: numbers, years, ordinals and symbols are said as words', () => {
  assert.equal(ph('3 units'), 'θɹˈi jˈunɪts');
  assert.equal(ph('1,250'), ph('one thousand two hundred fifty'));
  assert.equal(ph('in 1998'), ph('in nineteen ninety eight'));
  assert.equal(ph('the 21st'), ph('the twenty first'));
  assert.equal(ph('50%'), ph('fifty percent'));
  assert.equal(ph('72°F'), ph('seventy two degrees Fahrenheit'));
});
t('phonemizer: an unknown word still gets sounds (letter rules)', () => {
  const p = ph('zorblaxer');
  assert.ok(p.length >= 6 && /^z/.test(p), p);
  assert.equal(ph('R-410A'), ph('R four one oh A')); // a lone letter is said by its name
});
t('phonemizer: only sounds Kokoro knows, nothing for nothing', () => {
  for (const x of ['Hello there.', "It's 5 o'clock — isn't it?", 'Ünïcode café naïve', 'a/b <c> {d} #e @f ~g', '`code` _x_']) {
    for (const c of ph(x)) assert.ok(KOKORO.has(c), `${JSON.stringify(c)} in ${x}`);
  }
  assert.equal(ph(''), '');
  assert.equal(ph('   '), '');
});

// ---- Step 2: back and forth between the words and the page, sections, docs ----
t('spokenAt: a spot in the page finds the words read there (or the next ones)', () => {
  const md = '# Title\n\nHello **world**. Then `code` ends.\n\n```js\nx = 1;\n```\n\nLast one.';
  const sp = r.speakable(md);
  const w = md.indexOf('world');
  assert.deepEqual(r.spokenAt(sp, w), { p: sp.text.indexOf('world'), s: w });
  // On a mark (**) = the words just after it.
  assert.deepEqual(r.spokenAt(sp, w - 2), { p: sp.text.indexOf('world'), s: w });
  // On the heading's # = the heading.
  assert.equal(r.spokenAt(sp, 0).p, 0);
  // Inside the code block = the next words after it, and their source spot says so.
  const inCode = md.indexOf('x = 1');
  const hit = r.spokenAt(sp, inCode);
  assert.equal(hit.s, md.indexOf('Last'));
  assert.equal(hit.p, sp.text.indexOf('Last'));
  assert.equal(r.spokenAt(sp, md.length + 5), null);
  // lean: right after the last word of a line (a click at its end) = that word, not the next line's.
  const lineEnd = md.indexOf('ends.') + 5;
  assert.equal(r.spokenAt(sp, lineEnd).s, md.indexOf('Last'));
  assert.deepEqual(r.spokenAt(sp, lineEnd, true), { p: sp.text.indexOf('ends.') + 4, s: lineEnd - 1 });
  assert.equal(r.sentences(sp.text)[r.sentenceAt(r.sentences(sp.text), r.spokenAt(sp, lineEnd, true).p)].text, 'Then code ends.');
  assert.equal(r.spokenAt({ text: '', runs: [] }, 0), null);
});
t('srcRange: each sentence covers its own words in the page, nothing after', () => {
  const md = '## Shopping\n- milk\n- [ ] eggs\n\nBuy **them** today. Then [[Other|go home]].';
  const sp = r.speakable(md);
  const got = r.sentences(sp.text).map((x) => { const g = r.srcRange(sp, x.start, x.end); return md.slice(g.from, g.to); });
  assert.deepEqual(got, ['Shopping', 'milk', 'eggs', 'Buy **them** today.', 'Then [[Other|go home]].']);
});
t('sectionOf: from the heading to the next one at the same or a higher level', () => {
  const md = '---\ntitle: x\n---\n# One\nA.\n## Two\nB.\n```\n# not a heading\n```\n### Three\nC.\n## Four\nD.\n# Five\nE.';
  const L = (n) => md.split('\n')[n - 1];
  const two = r.sectionOf(md, 6);
  assert.equal(L(6), '## Two');
  assert.equal(md.slice(two.from, two.to), '## Two\nB.\n```\n# not a heading\n```\n### Three\nC.');
  assert.equal(two.title, 'Two'); assert.equal(two.level, 2);
  const one = r.sectionOf(md, 4);
  assert.equal(md.slice(one.from, one.to), md.slice(md.indexOf('# One'), md.indexOf('\n# Five')));
  const five = r.sectionOf(md, 15);
  assert.equal(md.slice(five.from, five.to), '# Five\nE.');
  assert.equal(r.sectionOf(md, 5), null); // not a heading
  assert.equal(r.sectionOf(md, 9), null); // inside a code block
  assert.equal(r.sectionOf(md, 2), null); // front matter
  // The section's words, read with their place in the page.
  const sp = r.speakable(md.slice(two.from, two.to), 'md', { frontMatter: false });
  assert.equal(sp.text, 'Two.\nB.\nThree.\nC.');
  const c = sp.text.indexOf('C');
  assert.equal(md[two.from + r.srcAt(sp, c)], 'C');
});

const d = await import('../src/readaloud/docText.ts');
const { Schema } = await import('prosemirror-model');
const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { group: 'block', content: 'inline*' },
    heading: { group: 'block', content: 'inline*', attrs: { level: { default: 1 } } },
    toc: { group: 'block', atom: true },
    driftEmbed: { group: 'block', atom: true },
    codeBlock: { group: 'block', content: 'text*', marks: '' },
    bulletList: { group: 'block', content: 'listItem+' },
    listItem: { content: 'paragraph+' },
    footnotes: { group: 'block', content: 'footnoteItem+' },
    footnoteItem: { content: 'inline*' },
    text: { group: 'inline' },
    hardBreak: { group: 'inline', inline: true },
    footnoteRef: { group: 'inline', inline: true, atom: true },
  },
  marks: { bold: {}, suggestDel: {} },
});
const nd = (type, ...kids) => schema.node(type, typeof kids[0] === 'object' && !kids[0].type ? kids.shift() : null, kids);
const tx = (s, ...marks) => schema.text(s, marks.map((m) => schema.mark(m)));
const sampleDoc = () => schema.node('doc', null, [
  nd('heading', { level: 1 }, tx('Plan')),
  schema.node('toc'),
  nd('paragraph', tx('Check the '), tx('pump', 'bold'), tx(' first'), schema.node('footnoteRef'), tx('. Then the fan.')),
  nd('paragraph', tx('old words', 'suggestDel'), tx('New words')),
  schema.node('driftEmbed'),
  nd('codeBlock', tx('x = 1')),
  nd('heading', { level: 2 }, tx('Parts')),
  nd('bulletList', nd('listItem', nd('paragraph', tx('filter'))), nd('listItem', nd('paragraph', tx('belt'), schema.node('hardBreak'), tx('and pulley')))),
  nd('heading', { level: 1 }, tx('Done')),
  nd('paragraph'),
  nd('footnotes', nd('footnoteItem', tx('See the manual'))),
]);
t('docs: the words of a doc, without the table of contents, embeds, code, footnote numbers or struck words', () => {
  const sp = d.docSpeakable(sampleDoc());
  assert.equal(sp.text, 'Plan.\nCheck the pump first. Then the fan.\nNew words.\nParts.\nfilter.\nbelt and pulley.\nDone.\nFootnotes.\nNote 1. See the manual.');
  assert.deepEqual(r.sentences(sp.text).map((x) => x.text), ['Plan.', 'Check the pump first.', 'Then the fan.', 'New words.', 'Parts.', 'filter.', 'belt and pulley.', 'Done.', 'Footnotes.', 'Note 1.', 'See the manual.']);
});
t('docs: every spoken spot points back at its place in the doc', () => {
  const doc = sampleDoc();
  const sp = d.docSpeakable(doc);
  for (const word of ['pump', 'first', 'Then', 'New', 'belt', 'pulley', 'manual']) {
    const p = sp.text.indexOf(word), s = r.srcAt(sp, p);
    assert.equal(doc.textBetween(s, s + word.length), word, word);
    assert.deepEqual(r.spokenAt(sp, s), { p, s }, word);
  }
  // A sentence's range in the doc covers just its words.
  const list = r.sentences(sp.text);
  const then = list.find((x) => x.text === 'Then the fan.');
  const g = r.srcRange(sp, then.start, then.end);
  assert.equal(doc.textBetween(g.from, g.to), 'Then the fan.');
});
t('docs: a section runs to the next heading at the same or a higher level', () => {
  const doc = sampleDoc();
  let plan = -1, parts = -1;
  doc.descendants((x, pos) => { if (x.type.name === 'heading' && x.textContent === 'Plan') plan = pos; if (x.type.name === 'heading' && x.textContent === 'Parts') parts = pos; });
  const a = d.docSectionOf(doc, parts);
  assert.equal(a.title, 'Parts');
  assert.equal(d.docSpeakable(doc, a.from, a.to).text, 'Parts.\nfilter.\nbelt and pulley.');
  const b = d.docSectionOf(doc, plan);
  assert.equal(d.docSpeakable(doc, b.from, b.to).text, 'Plan.\nCheck the pump first. Then the fan.\nNew words.\nParts.\nfilter.\nbelt and pulley.');
  assert.equal(d.docSectionOf(doc, plan + 1), null); // not where a heading starts
});
t('docs: picked text keeps only its words and their places', () => {
  const doc = sampleDoc();
  const sp = d.docSpeakable(doc);
  const from = r.srcAt(sp, sp.text.indexOf('pump')), to = r.srcAt(sp, sp.text.indexOf('fan')) + 3;
  const cut = d.cutSpeakable(sp, from, to);
  assert.equal(cut.text, 'pump first. Then the fan');
  const f = cut.text.indexOf('fan'), s = r.srcAt(cut, f);
  assert.equal(doc.textBetween(s, s + 3), 'fan');
  assert.equal(d.cutSpeakable(sp, 0, 0).text, '');
});

console.log(`\n${n} passed`);
