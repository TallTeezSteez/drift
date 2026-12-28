// Heading links and page embeds: splitting targets, matching headings, cutting out a section, the rename rewrite.  npm run test:links
// Runs the TypeScript files directly (Node 22.18+ strips the types); neither file imports anything.
import assert from 'node:assert/strict';

const p = await import('../src/lib/linkParts.ts');
const d = await import('../src/lib/deepLinks.ts');
const k = await import('../src/lib/peekParts.ts');
const lp = await import('../src/lib/linksParts.ts');
const dl = await import('../src/lib/driftLinkParts.ts');
const sp = await import('../src/lib/stripParts.ts');

let n = 0;
const t = (name, f) => { f(); n++; console.log('ok  ', name); };

t('label splits off after the first |', () => {
  assert.deepEqual(d.splitLabel('Page#Heading|words to show'), { target: 'Page#Heading', label: 'words to show' });
  assert.deepEqual(d.splitLabel(' Page '), { target: 'Page', label: '' });
  assert.deepEqual(d.splitLabel('#Same page|x|y'), { target: '#Same page', label: 'x|y' });
});
t('targets: whole name first, then split at # from the right', () => {
  assert.deepEqual(p.targetTries('Page'), [{ page: 'Page', heading: '' }]);
  assert.deepEqual(p.targetTries('Page#Second part'), [{ page: 'Page#Second part', heading: '' }, { page: 'Page', heading: 'Second part' }]);
  assert.deepEqual(p.targetTries('#Second part'), [{ page: '', heading: 'Second part' }]);
  // A page whose own name has a "#": the whole name is tried first, so [[C# notes]] finds "C# notes".
  assert.deepEqual(p.targetTries('C# notes')[0], { page: 'C# notes', heading: '' });
  assert.deepEqual(p.targetTries('C# notes#Setup').slice(0, 2), [{ page: 'C# notes#Setup', heading: '' }, { page: 'C# notes', heading: 'Setup' }]);
  // Obsidian's nested path A#B#C: the heading is the last part.
  assert.deepEqual(p.targetTries('A#B#C').at(-1), { page: 'A', heading: 'C' });
  assert.deepEqual(p.targetTries('C#'), [{ page: 'C#', heading: '' }]); // "C#" is a name, not a heading link
  assert.deepEqual(p.targetTries(''), []);
});
t('headings match without capitals, extra spaces or markdown marks', () => {
  assert.ok(d.sameHeading('Second part', '  second   PART '));
  assert.ok(d.sameHeading('**Second** part', 'Second part'));
  assert.ok(d.sameHeading('The `npm` step', 'The npm step'));
  assert.ok(d.sameHeading('See [the guide](https://x.y) now', 'See the guide now'));
  assert.ok(d.sameHeading('Linked [[Other page|other]] here', 'Linked other here'));
  assert.ok(d.sameHeading('Done ##', 'Done'));
  assert.ok(d.sameHeading('==Hot== ~~tip~~', 'hot tip'));
  assert.ok(!d.sameHeading('Second part', 'Second parts'));
  assert.equal(d.headingPlain('**Bold** `code`'), 'Bold code');
});
t('headings of a page skip code blocks and front matter', () => {
  const md = '---\ntitle: x\n---\n# Top\ntext\n```\n# not a heading\n```\n## Second part\nmore\n~~~\n## nope\n~~~\n### Deep ###\n';
  assert.deepEqual(d.headingsOf(md).map((h) => [h.level, h.text, h.line]), [[1, 'Top', 4], [2, 'Second part', 9], [3, 'Deep', 14]]);
  assert.equal(d.findHeadingLine(md, 'second PART'), 9);
  assert.equal(d.findHeadingLine(md, 'not a heading'), 0);
  assert.deepEqual(d.headingChoices([{ text: '**A**' }, { text: 'A' }, { text: 'B' }]), ['A', 'B']);
});
t('page outline: headings 1 to 4, plain words, which one of that name', () => {
  const md = '---\ntitle: x\n---\n# Plan\n```\n## not this\n```\n## **Parts** list\ntext\n##### Too deep\n### Steps\n## Parts list\n#### Four\n';
  assert.deepEqual(d.outlineOf(md).map((h) => [h.level, h.text, h.line, h.n]),
    [[1, 'Plan', 4, 0], [2, 'Parts list', 8, 0], [3, 'Steps', 11, 0], [2, 'Parts list', 12, 1], [4, 'Four', 13, 0]]);
  assert.deepEqual(d.outlineOf('no headings\n#hashtag\n'), []);
});
t('page strip: a page in pieces, plain words, no front matter', () => {
  const md = '---\nicon: x\n---\nIntro **one**\nmore\n\n# Plan\n- [ ] Call [[Bob|him]]\n- two\n```js\n\n# code\n```\n---\n![[pic.png]]\n\n| a | b |\n|---|---|\n| c | d |\n';
  assert.deepEqual(d.blocksOf(md).map((b) => [b.level, b.text, b.at]),
    [[0, 'Intro one\nmore', 4], [1, 'Plan', 7], [0, 'Call him\ntwo\n# code', 8], [0, 'a b\nc d', 17]]);
  assert.deepEqual(d.blocksOf(''), []);
});
t('page strip: one line per heading, with the words under it', () => {
  const st = sp.stopsOf(d.blocksOf('Hello there.\n\n## One\nfirst words\n\nmore\n##### tiny\n### Two\n## Three\nend\n'));
  assert.deepEqual(st.map((x) => [x.title, x.body, x.depth, x.at]),
    [['Hello there.', '', 0, 1], ['One', 'first words more tiny', 0, 3], ['Two', '', 1, 8], ['Three', 'end', 0, 9]]);
});
t('page strip: paragraphs when there are no headings, never over the cap', () => {
  const st = sp.stopsOf(d.blocksOf('# Title\n\nA first sentence. The rest of it.\n\nLine one\nline two\n'));
  assert.deepEqual(st.map((x) => [x.title, x.body]), [['Title', ''], ['A first sentence.', 'The rest of it.'], ['Line one', 'line two']]);
  const many = sp.stopsOf(Array.from({ length: 500 }, (_, i) => ({ level: 0, text: `p${i}`, at: i })));
  assert.equal(many.length, sp.MAX_STOPS); assert.equal(many[0].at, 0); assert.equal(many.at(-1).at, 499);
  // Too many headings: the small ones go, the big ones all stay.
  const heads = sp.stopsOf(Array.from({ length: 100 }, (_, i) => ({ level: i % 5 ? 3 : 1, text: `h${i}`, at: i })));
  assert.equal(heads.length, 20); assert.ok(heads.every((x) => x.depth === 0));
  const long = sp.stopsOf([{ level: 1, text: 'A', at: 0 }, { level: 0, text: 'word '.repeat(500), at: 1 }, { level: 1, text: 'B', at: 2 }]);
  assert.ok(long[0].body.length <= 221 && long[0].body.endsWith('…'));
});
t('page strip: the line you are at', () => {
  assert.equal(sp.stopAt([50, 200, 400], 10), 0);
  assert.equal(sp.stopAt([-300, 90, 400], 120), 1);
  assert.equal(sp.stopAt([-300, -200, -100], 120), 2);
});
t('the heading a line sits under', () => {
  const list = [{ line: 4 }, { line: 8 }, { line: 11 }];
  assert.equal(d.headingAt(list, 1), -1); // above the first heading
  assert.equal(d.headingAt(list, 4), 0); // on the heading line itself
  assert.equal(d.headingAt(list, 10), 1);
  assert.equal(d.headingAt(list, 11), 2);
  assert.equal(d.headingAt(list, 999), 2);
  assert.equal(d.headingAt([], 5), -1);
});
t('a section runs to the next heading of the same or a higher level', () => {
  const md = '# Page\nintro\n## First\none\n## Second part\ntwo\n### Inside\nthree\n## Third\nfour\n# Next top\n';
  assert.equal(d.cutSection(md, 'Second part'), '## Second part\ntwo\n### Inside\nthree');
  assert.equal(d.cutSection(md, 'inside'), '### Inside\nthree');
  assert.equal(d.cutSection(md, 'Page'), '# Page\nintro\n## First\none\n## Second part\ntwo\n### Inside\nthree\n## Third\nfour');
  assert.equal(d.cutSection(md, 'Next top'), '# Next top');
  assert.equal(d.cutSection(md, 'Missing'), null);
  const blocks = [{ level: 1, text: 'A' }, { level: 0, text: 'a' }, { level: 2, text: 'B' }, { level: 0, text: 'b' }, { level: 1, text: 'C' }];
  assert.deepEqual(d.cutBlocks(blocks, 'b').map((x) => x.text), ['B', 'b']);
  assert.deepEqual(d.cutBlocks(blocks, 'a').map((x) => x.text), ['A', 'a', 'B', 'b']);
  assert.equal(d.cutBlocks(blocks, 'zzz'), null);
});
t('rename keeps the heading and the label', () => {
  const before = 'See [[Other]], [[Other#Second part]], [[other#Second part|the part]], [[Other|o]] and ![[Other#Second part]]. Not [[Other page]] or [[Another]].';
  assert.equal(d.renameWikiLinks(before, 'Other', 'Renamed $1'),
    'See [[Renamed $1]], [[Renamed $1#Second part]], [[Renamed $1#Second part|the part]], [[Renamed $1|o]] and ![[Renamed $1#Second part]]. Not [[Other page]] or [[Another]].');
  assert.equal(d.renameWikiLinks('[[C++ (notes)#x]]', 'C++ (notes)', 'Cpp'), '[[Cpp#x]]');
});
t('rename leaves a different page whose name starts with the old name and "#"', () => {
  // Pages "C" (renamed to D) and "C# notes": keep() says the whole target is another page.
  const others = new Set(['c# notes']);
  const keep = (target) => others.has(target.toLowerCase());
  assert.equal(d.renameWikiLinks('[[C]] and [[C# notes]] and [[C#Setup]]', 'C', 'D', keep), '[[D]] and [[C# notes]] and [[D#Setup]]');
  assert.equal(d.renameWikiLinks('[[C# notes|n]] [[c#Setup|s]] ![[C# notes]]', 'C', 'D', keep), '[[C# notes|n]] [[D#Setup|s]] ![[C# notes]]');
  // Without keep (heading links off) it is the old rewrite.
  assert.equal(d.renameWikiLinks('[[C]] and [[C# notes]]', 'C', 'D'), '[[D]] and [[D# notes]]');
});
t('markdown gets links with their heading and embed spots; code stays code', () => {
  const out = d.prepMarkdown('Go [[Other#Second part]] or [[Other#Second part|there]] or [[#Top]].\n\n![[Other]]\n\n![[pic.png|300]] `[[Other]]`\n```\n![[Other]]\n```');
  assert.match(out, /<a class="wikilink" href="#" data-target="Other#Second part">Other › Second part<\/a>/);
  assert.match(out, /data-target="Other#Second part">there<\/a>/);
  assert.match(out, /data-target="#Top">Top<\/a>/);
  assert.match(out, /<span class="pgembed" data-embed="Other"><\/span>/);
  assert.match(out, /!\[\[pic\.png\|300\]\] `\[\[Other\]\]`\n```\n!\[\[Other\]\]\n```$/);
  // One level deep: inside an embedded page an embed is a plain link.
  assert.equal(d.prepMarkdown('![[Other#Part]]', true), '<a class="wikilink" href="#" data-target="Other#Part">Other › Part</a>');
  // Words and names are escaped.
  assert.equal(d.prepMarkdown('[[a"<b>|<i>x</i>]]'), '<a class="wikilink" href="#" data-target="a&quot;&lt;b&gt;">&lt;i&gt;x&lt;/i&gt;</a>');
  assert.equal(d.linkWords('C#'), 'C#');
});
t('link preview: which links get a card', () => {
  assert.equal(k.peekTarget('Other page'), 'Other page');
  assert.equal(k.peekTarget('drift:Notes/Jobs/Smith%20job.md'), 'Notes/Jobs/Smith job.md');
  assert.equal(k.peekTarget('drift:Docs/Plan.ddoc'), 'Docs/Plan.ddoc');
  for (const no of ['https://x.y', 'http://x', 'mailto:a@b.c', 'www.x.y', 'updraft:meeting/1', 'drift:updraft:dictation/5', '#', '', null,
    'drift:Files/Books/x.epub#epubcfi(/6/2)', 'javascript:alert(1)']) assert.equal(k.peekTarget(no), null, String(no));
});
t('link preview: what the card shows for each kind', () => {
  assert.deepEqual(k.peekPlan('Smith job', 'Notes/Jobs/Smith job.md'), { show: 'text', name: 'Smith job', folder: 'Notes › Jobs', kind: '' });
  assert.equal(k.peekPlan('x', 'Docs/Plan.ddoc').show, 'text');
  assert.equal(k.peekPlan('x', 'todo.txt').folder, '');
  assert.deepEqual(k.peekPlan('Wiring', 'Docs/Diagrams/Wiring.drawio.svg'), { show: 'kind', name: 'Wiring', folder: 'Docs › Diagrams', kind: 'Diagram' });
  assert.equal(k.peekPlan('b', 'Docs/Board.excalidraw').kind, 'Whiteboard');
  assert.equal(k.peekPlan('f', 'Docs/Forms/Install.dform').kind, 'Form');
  assert.equal(k.peekPlan('d', 'Docs/Jobs.dbase').kind, 'Database');
  assert.equal(k.peekPlan('p', 'Files/Manual.pdf').kind, 'PDF');
  assert.equal(k.peekPlan('z', 'Files/a.zip').kind, 'File');
  assert.deepEqual(k.peekPlan('New page#Plan', null), { show: 'missing', name: 'New page', folder: '', kind: '' });
  assert.equal(k.peekPlan('Jobs/Later', null).name, 'Later');
});
t('link preview: the card stays in the window', () => {
  const view = { w: 1200, h: 800 };
  const card = { w: 420, h: 320 };
  // Room below: under the link, lined up with its left edge.
  assert.deepEqual(k.placeCard({ left: 100, top: 100, right: 160, bottom: 120 }, card, view), { left: 100, top: 126, w: 420, h: 320, above: false });
  // No room below: above the link.
  assert.deepEqual(k.placeCard({ left: 100, top: 700, right: 160, bottom: 720 }, card, view), { left: 100, top: 374, w: 420, h: 320, above: true });
  // Near the right edge: pulled left so it fits.
  assert.equal(k.placeCard({ left: 1100, top: 100, right: 1150, bottom: 120 }, card, view).left, 772);
  // Not enough room either way: the bigger side, shorter (it scrolls inside).
  const tight = k.placeCard({ left: 10, top: 150, right: 60, bottom: 170 }, card, { w: 1200, h: 360 });
  assert.equal(tight.above, false); assert.equal(tight.top, 176); assert.equal(tight.h, 360 - 8 - 176);
  // A narrow window: never wider than the window.
  assert.equal(k.placeCard({ left: 0, top: 0, right: 10, bottom: 10 }, card, { w: 300, h: 800 }).w, 284);
  // Beside a menu row: to the right, or to the left when there's no room.
  assert.deepEqual(k.placeCard({ left: 200, top: 300, right: 400, bottom: 330 }, card, view, true), { left: 406, top: 300, w: 420, h: 320, above: false });
  assert.equal(k.placeCard({ left: 700, top: 300, right: 900, bottom: 330 }, card, view, true).left, 274);
  assert.equal(k.placeCard({ left: 200, top: 700, right: 400, bottom: 730 }, card, view, true).top, 472);
});
t('link preview: the [[link]] under the mouse in a note', () => {
  const line = 'See [[Other#Second part|the part]] and ![[Pic page]] and [[C# notes]].';
  assert.deepEqual(k.wikiAt(line, 6, true), { target: 'Other#Second part', from: 4, to: 34 });
  assert.equal(k.wikiAt(line, 6, false).target, 'Other');
  assert.equal(k.wikiAt(line, 42, true).target, 'Pic page');
  assert.equal(k.wikiAt(line, 60, true).target, 'C# notes');
  assert.equal(k.wikiAt(line, 1, true), null);
});
t('link preview: the card shows about 15 lines with words', () => {
  const md = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join('\n\n');
  const cut = d.firstLines(md, 15);
  assert.equal(cut.split('\n').filter((l) => l.trim()).length, 15);
  assert.ok(cut.endsWith('line 15'));
  assert.equal(d.firstLines('a\nb', 15), 'a\nb');
});
t('links panel: mentions are whole words, any capitals, never in links, code, tags or addresses', () => {
  const md = [
    'The Boiler room has a boiler in it.',            // 1: two mentions
    'Boilers and reboiler and boiler_room are not.', // 2: none (not whole words)
    'Linked [[Boiler]] and [[Other|the boiler]] and [boiler](Notes/Boiler.md).', // 3: none (links)
    'Code `boiler` and <span title="boiler">x</span> and #boiler tag.', // 4: none
    'See https://x.com/boiler and www.boiler.com and me@boiler.com.', // 5: none
    '```',
    'boiler in a code block',                        // 7: none
    '```',
    'Last: BOILER.',                                 // 9: one
  ].join('\n');
  const got = lp.findMentions(md, 'Boiler');
  assert.deepEqual(got.map((m) => [m.line, m.col, m.text, m.nth]), [[1, 4, 'Boiler', 0], [1, 22, 'boiler', 1], [9, 6, 'BOILER', 0]]);
  // Names of a few words match across extra spaces; names under 3 letters are skipped.
  assert.equal(lp.findMentions('Call the smith  job crew.', 'Smith job').length, 1);
  assert.deepEqual(lp.findMentions('An AB test, ab.', 'AB'), []);
  assert.equal(lp.findMentions('The C# notes page', 'C# notes').length, 1);
  assert.equal(lp.MIN_NAME, 3);
});
t('links panel: front matter is split off the way the editor does', () => {
  assert.deepEqual(lp.bodyOf('---\ntags: [a]\n---\nBoiler here'), { front: '---\ntags: [a]\n---\n', body: 'Boiler here' });
  assert.deepEqual(lp.bodyOf('No front matter'), { front: '', body: 'No front matter' });
});
t('links panel: Link it changes only that one mention', () => {
  const md = 'One boiler here.\nBoiler and boiler again.\nOne boiler here.';
  const ms = lp.findMentions(md, 'Boiler');
  // The second mention on line 2: only it becomes a link (words kept as written).
  assert.equal(lp.linkMention(md, ms[2], 'Boiler', 'Boiler'), 'One boiler here.\nBoiler and [[Boiler|boiler]] again.\nOne boiler here.');
  // Same words as the name: a plain [[link]].
  assert.equal(lp.linkMention(md, ms[1], 'Boiler', 'Boiler'), 'One boiler here.\n[[Boiler]] and boiler again.\nOne boiler here.');
  // Two pages share the name: the link carries the path.
  assert.equal(lp.mentionLink('Notes/Jobs/Boiler', 'Boiler'), '[[Notes/Jobs/Boiler|Boiler]]');
  // The page moved on since the mention was found: found again by its line (two lines added above).
  assert.equal(lp.linkMention('New\nlines\n' + md, ms[3], 'Boiler', 'Boiler'), 'New\nlines\nOne boiler here.\nBoiler and boiler again.\nOne [[Boiler|boiler]] here.');
  // Gone (already linked, or the line changed): null, nothing written.
  assert.equal(lp.linkMention('One [[Boiler|boiler]] here.', ms[0], 'Boiler', 'Boiler'), null);
  assert.equal(lp.linkMention('Something else', ms[0], 'Boiler', 'Boiler'), null);
});
t('links panel: the line a backlink sits in', () => {
  const md = 'Intro\n- Check the [[Boiler#Venting|vent]] first\n```\n[[Boiler]] in code\n```\nAlso [the unit](Notes/Boiler.md) and [[Other]].\n![[Boiler]]';
  const here = (t) => /^(Notes\/)?Boiler(\.md)?(#.*)?$/.test(t);
  assert.deepEqual(lp.linkedLines(md, here), [{ line: 2, text: '- Check the [[Boiler#Venting|vent]] first' }, { line: 6, text: 'Also [the unit](Notes/Boiler.md) and [[Other]].' }, { line: 7, text: '![[Boiler]]' }]);
  const doc = { type: 'doc', content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Plain' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'See ' }, { type: 'text', text: 'the boiler', marks: [{ type: 'link', attrs: { href: 'drift:Notes/Boiler.md' } }] }, { type: 'text', text: ' now' }] },
  ] };
  assert.deepEqual(lp.docLinkedLines(doc, here), [{ line: 0, text: 'See the boiler now' }]);
  assert.equal(lp.around('short line'), 'short line');
  const long = 'a '.repeat(150) + 'Boiler' + ' b'.repeat(150);
  const cut = lp.around(long, 300, 60);
  assert.ok(cut.startsWith('…') && cut.endsWith('…') && cut.includes('Boiler') && cut.length <= 62);
  assert.deepEqual(lp.aroundSpot('The boiler and  the Boiler.', 20, 6), ['The boiler and the ', 'Boiler', '.']);
  const [x, y, z] = lp.aroundSpot(long, 300, 6, 60);
  assert.equal(y, 'Boiler'); assert.ok(x.startsWith('…') && z.endsWith('…'));
});
t('links panel: Link it only on pages that read cleanly (no U+FFFD from a lossy read)', () => {
  assert.equal(lp.readClean('Café boiler'), true);
  assert.equal(lp.readClean('Caf� boiler'), false);
});
t('links panel: a byte order mark keeps the front matter out and stays in the file', () => {
  const raw = '﻿---\ntitle: Boiler notes\n---\nThe boiler.\n';
  const { front, body } = lp.bodyOf(raw);
  assert.equal(front, '﻿---\ntitle: Boiler notes\n---\n');
  assert.equal(body, 'The boiler.\n');
  const ms = lp.findMentions(body, 'Boiler');
  assert.equal(ms.length, 1);
  assert.equal(front + lp.linkMention(body, ms[0], 'Boiler', 'Boiler'), '﻿---\ntitle: Boiler notes\n---\nThe [[Boiler|boiler]].\n');
  // An open page whose front matter tags.ts didn't split (it starts with the mark): never listed in the front matter.
  assert.deepEqual(lp.findMentions(raw, 'Boiler').map((m) => m.line), [4]);
  // CRLF too.
  assert.equal(lp.bodyOf('﻿---\r\ntitle: Boiler\r\n---\r\nx').body, 'x');
});
t('links panel: a mention in a table row is linked without a |', () => {
  const md = '| Part | Where |\n|---|---|\n| boiler | basement |\n| Boiler | attic |';
  const ms = lp.findMentions(md, 'Boiler');
  assert.deepEqual(ms.map((m) => [m.line, m.table]), [[3, true], [4, true]]);
  assert.equal(lp.linkMention(md, ms[0], 'Boiler', 'Boiler').split('\n')[2], '| [[boiler]] | basement |');
  assert.equal(lp.linkMention(md, ms[1], 'Boiler', 'Boiler').split('\n')[3], '| [[Boiler]] | attic |');
  // Two pages called Boiler: the link would need the path and a |, so it isn't offered.
  assert.equal(lp.mentionLink('Notes/Jobs/Boiler', 'boiler', true), null);
  assert.equal(lp.linkMention(md, ms[0], 'Boiler', 'Notes/Jobs/Boiler'), null);
  // Spacing that differs: the page's own name.
  assert.equal(lp.mentionLink('Smith job', 'smith  job', true), '[[Smith job]]');
  // A | inside a [[link|alias]] or code doesn't make a line a table row.
  assert.equal(lp.findMentions('See [[Other|o]] and the boiler and `a|b`.', 'Boiler')[0].table, false);
});
t('links panel: not mentions: bare domains, indented code, comments, math', () => {
  assert.deepEqual(lp.findMentions('Foo boiler.com bar and sub.boiler.co.uk/x too.', 'Boiler'), []);
  assert.equal(lp.findMentions('The boiler. Next the Boiler.', 'Boiler').length, 2); // a full stop is not a domain
  assert.deepEqual(lp.findMentions('Text\n\n    boiler in indented code\n    more boiler\n\nboiler', 'Boiler').map((m) => m.line), [6]);
  // A list item's indented second line is text, not code.
  assert.deepEqual(lp.findMentions('- first\n\n    the boiler again', 'Boiler').map((m) => m.line), [3]);
  assert.deepEqual(lp.findMentions('a <!-- the\nboiler note --> b boiler', 'Boiler').map((m) => [m.line, m.col]), [[2, 18]]);
  assert.deepEqual(lp.findMentions('$$\nboiler\n$$\nInline $boiler + x$ and $5 and $10 boiler', 'Boiler').map((m) => [m.line, m.col]), [[4, 35]]);
});
// ---- Links into Drift (drift://) ---------------------------------------------------------------------------------
t('drift links: building one encodes spaces, #, &, unicode and brackets, keeps / readable', () => {
  assert.equal(dl.pageLink('Notes/Install SOPs/Gas piping.md'), 'drift://open?page=Notes/Install%20SOPs/Gas%20piping.md');
  assert.equal(dl.pageLink('Notes/C# & D.md', 'Step 1 & 2'), 'drift://open?page=Notes/C%23%20%26%20D.md&heading=Step%201%20%26%202');
  assert.equal(dl.pageLink('Notes/Café (old) 100%.md'), 'drift://open?page=Notes/Caf%C3%A9%20%28old%29%20100%25.md');
  assert.equal(dl.pageLink('Notes/a+b=c?.md'), 'drift://open?page=Notes/a%2Bb%3Dc%3F.md');
  // Every one reads back to the same path and heading.
  for (const [p, h] of [['Notes/Install SOPs/Gas piping.md', ''], ['Notes/C# & D.md', 'Step 1 & 2'], ['Docs/Ünïcödé 日本 ✓.ddoc', 'Größe'], ['Notes/a+b=c?.md', "it's (x)!*"], ['Inbox/2026-11-30 0912.md', '']]) {
    assert.deepEqual(dl.readLink(dl.pageLink(p, h)), { do: 'open', page: p, heading: h });
  }
});
t('drift links: the three actions read, + is a space, case of the action and a trailing / do not matter', () => {
  assert.deepEqual(dl.readLink('drift://search?q=flue+pipe'), { do: 'search', q: 'flue pipe' });
  assert.deepEqual(dl.readLink('DRIFT://Search/?q=flue%20pipe'), { do: 'search', q: 'flue pipe' });
  assert.deepEqual(dl.readLink('drift://new?name=Call%20back.md&text=Line%201%0D%0ALine%202'), { do: 'new', name: 'Call back', text: 'Line 1\nLine 2' });
  assert.deepEqual(dl.readLink('drift://new?text=just%20text'), { do: 'new', name: '', text: 'just text' });
  assert.deepEqual(dl.readLink('drift://open?page=Notes/a.md&vault=x'), { do: 'open', page: 'Notes/a.md', heading: '' }); // unknown parts do nothing
  assert.deepEqual(dl.readLink('drift://open?page=Notes\\Sub\\a.md'), { do: 'open', page: 'Notes/Sub/a.md', heading: '' });
  assert.equal(dl.readLink('drift://open?page=Notes/C#.md').page, 'Notes/C');
  const inv = 'drift-share:' + Buffer.from(JSON.stringify({ s: 'wss://x.ts.net:8443', k: 'k'.repeat(32), r: 'drift-abcde-fghij-kmnpq' })).toString('base64');
  assert.deepEqual(dl.readLink(`drift://join?invite=${encodeURIComponent(inv)}`), { do: 'join', invite: inv }); // an unencoded # starts the fragment; the list lookup then refuses it
});
t('drift links: unknown actions, missing parts and other schemes are refused', () => {
  for (const raw of ['drift://delete?page=Notes/a.md', 'drift://run?cmd=calc', 'drift://settings?driftLinks=false', 'drift://?page=Notes/a.md', 'drift://open',
    'drift://open?page=', 'drift://open?heading=x', 'drift://search', 'drift://search?q=%20', 'drift://new', 'drift://new?name=&text=%20%0A',
    'drift:Notes/a.md', 'drift://join', 'drift://join?invite=drift-share:short', 'drift://join?invite=drift-share:abc%3Cscript%3Eabcdefghijklmnopqrstuvwxyz', 'drift://join?invite=hello', 'https://evil.example/?page=Notes/a.md', 'file:///C:/Windows/notepad.exe', 'javascript:alert(1)', '', 42, null, undefined, {}]) {
    assert.ok('bad' in dl.readLink(raw), String(raw));
  }
});
t('drift links: .., absolute paths, drive letters, shares, hidden folders and : are refused', () => {
  for (const page of ['../secret.md', 'Notes/../../x.md', 'Notes/./a.md', '/etc/passwd', '\\\\server\\share\\a.md', '//server/share/a.md', 'C:/Windows/win.ini',
    'C:\\Users\\x\\a.md', 'c:a.md', '~/a.md', '.drift/settings.json', 'Notes/.hidden/a.md', 'ext:C:/a.md', '::home', 'Notes//a.md', 'Notes/a.md/',
    'Notes/a\u0000.md', 'file:a.md']) {
    const enc = encodeURIComponent(page);
    assert.deepEqual(dl.readLink(`drift://open?page=${enc}`), { bad: dl.NOT_HERE }, page);
  }
  // An encoded .. is still .. (decoded once); "%252e%252e" stays the literal name "%2e%2e", which the folder list then refuses.
  assert.deepEqual(dl.readLink('drift://open?page=Notes/%2e%2e/x.md'), { bad: dl.NOT_HERE });
  assert.deepEqual(dl.readLink('drift://open?page=Notes/a.md&heading=a%0Ab'), { bad: dl.NOT_HERE });
});
t('drift links: repeated keys, bad % codes, control characters and very long input are refused', () => {
  assert.ok('bad' in dl.readLink('drift://open?page=Notes/a.md&page=../x.md'));
  assert.ok('bad' in dl.readLink('drift://search?q=a&q=b'));
  assert.ok('bad' in dl.readLink('drift://open?page=Notes/%E0%A4%A.md'));
  assert.ok('bad' in dl.readLink('drift://search?q=a%00b'));
  assert.ok('bad' in dl.readLink('drift://new?name=a%07&text=x'));
  assert.ok('bad' in dl.readLink('drift://new?text=a%1Bb')); // escape codes
  assert.ok(!('bad' in dl.readLink('drift://new?text=a%09b%0Ac'))); // tabs and line breaks are fine in a note
  assert.ok('bad' in dl.readLink(`drift://search?q=${'a'.repeat(dl.CAPS.link)}`));
  assert.ok('bad' in dl.readLink(`drift://search?q=${'a'.repeat(dl.CAPS.q + 1)}`));
  assert.ok('bad' in dl.readLink(`drift://new?name=${'a'.repeat(dl.CAPS.name + 1)}&text=x`));
  assert.ok('bad' in dl.readLink(`drift://open?page=Notes/${'a'.repeat(dl.CAPS.page)}.md`));
  assert.ok('bad' in dl.readLink(`drift://open?page=Notes/a.md&heading=${'h'.repeat(dl.CAPS.heading + 1)}`));
  // 20 kB of note text at most, counted in UTF-8 bytes (é = 2 bytes)
  assert.ok(!('bad' in dl.readLink(`drift://new?text=${'a'.repeat(dl.CAPS.text)}`)));
  assert.ok('bad' in dl.readLink(`drift://new?text=${'a'.repeat(dl.CAPS.text + 1)}`));
  assert.ok('bad' in dl.readLink(`drift://new?text=${encodeURIComponent('é'.repeat(dl.CAPS.text / 2 + 1))}`));
  // A huge link is refused quickly, not parsed
  const t0 = Date.now(); dl.readLink('drift://open?' + 'a=b&'.repeat(500_000)); assert.ok(Date.now() - t0 < 50);
});
t('drift links: more than 5 in 10 seconds are dropped, told once, and it opens again after a quiet spell', () => {
  const g = dl.burstGate();
  assert.deepEqual([0, 100, 200, 300, 400].map(g), ['ok', 'ok', 'ok', 'ok', 'ok']);
  assert.deepEqual([500, 600, 700].map(g), ['tell', 'drop', 'drop']);
  assert.equal(g(9_000), 'drop'); // a steady flood stays shut out
  assert.equal(g(30_000), 'ok'); // quiet for 10 s: open again
  assert.deepEqual([30_100, 30_200, 30_300, 30_400].map(g), ['ok', 'ok', 'ok', 'ok']);
  assert.equal(g(30_500), 'tell'); // and it tells once more for a new burst
  const slow = dl.burstGate();
  for (let i = 0; i < 20; i++) assert.equal(slow(i * 2_500), 'ok'); // one every 2.5 s never trips it
});
t('drift links: the confirm box shows the first lines only', () => {
  assert.equal(dl.firstLines('a\nb\nc\nd\ne'), 'a / b / c / d');
  assert.equal(dl.firstLines('x'.repeat(400)).length, 301);
});
console.log(`\n${n} checks passed`);
