// Tests for the Grammar engine: `npm run test:grammar`.
//  1. Wordly's own tests, ported.
//  2. The same answers as the original Wordly engine on ~200 sample texts (scripts/grammar/golden.json).
//  3. Drift's own parts: rewrites that keep markdown and formatting safe, the markdown guard, the fixes.
// No test framework: it builds the engine with the bundler Drift already has and uses Node's own assert.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { rolldown } from 'rolldown';

const root = join(fileURLToPath(import.meta.url), '..', '..');
const out = mkdtempSync(join(tmpdir(), 'drift-grammar-'));
async function load(entry) {
  const bundle = await rolldown({ input: join(root, entry), logLevel: 'silent' });
  const file = join(out, entry.replace(/[\\/]/g, '_').replace(/\.ts$/, '.mjs'));
  await bundle.write({ file, format: 'esm', codeSplitting: false });
  await bundle.close();
  return import(pathToFileURL(file).href);
}
const { GrammarEngine, postprocessTranscript, applyEdits } = await load('src/grammar/engine/index.ts');
const { markdownProtected, listStarts } = await load('src/grammar/markdown.ts');
const words = JSON.parse(gunzipSync(readFileSync(join(root, 'src/grammar/en.json.gz'))).toString('utf8'));
const engine = new GrammarEngine(words);

let passed = 0;
const failures = [];
function test(name, fn) {
  try { fn(); passed++; } catch (e) { failures.push(`✗ ${name}\n    ${String(e.message).split('\n').slice(0, 6).join('\n    ')}`); }
}
async function atest(name, fn) {
  try { await fn(); passed++; } catch (e) { failures.push(`✗ ${name}\n    ${String(e.message).split('\n').slice(0, 6).join('\n    ')}`); }
}
const check = (text, options = {}) => engine.check(text, options);
const ids = (text, options) => new Set(check(text, options).findings.map((f) => f.rule_id));
const hit = (text, rule, options) => check(text, options).findings.find((f) => f.rule_id === rule);
const md = (text) => ({ protect: markdownProtected(text), soft_starts: listStarts(text) });

// ------------------------------------------------------------------ 1. Wordly's tests (tests/test_engine.py)
test('spelling correction', () => {
  const r = check('This is definately wrong.');
  assert.equal(r.findings.find((f) => r.text.slice(f.start, f.end).includes('definately')).replacements[0], 'definitely');
});
test('homophone in context', () => {
  const f = hit('Their is a better way.', 'GRAM_HOMOPHONE');
  assert.deepEqual([f.start, f.end, f.replacements[0]], [0, 8, 'There is']);
});
test('a / an', () => assert.equal(hit('She ate a apple.', 'GRAM_A_AN').replacements[0], 'an apple'));
test('subject and verb', () => { assert(ids('I has a plan.').has('GRAM_SUBJECT_VERB')); assert(ids('He go to work.').has('GRAM_SUBJECT_VERB')); });
test('capitalization', () => { const a = ids('i think this works.'); assert(a.has('CAP_I') || a.has('CAP_SENTENCE')); assert(ids('this is a sentence.').has('CAP_SENTENCE')); });
test('punctuation', () => {
  assert(ids('Two  spaces.').has('PUNCT_DOUBLE_SPACE'));
  assert(ids('Space before , comma.').has('PUNCT_SPACE_BEFORE'));
  assert(ids('Missing space.After period.').has('PUNCT_MISSING_SPACE'));
});
test('wordy', () => assert.equal(hit('We did this in order to save time.', 'CLAR_WORDY').replacements[0], 'to'));
test('long sentence', () => assert(ids('This is a sentence that goes on and on, '.repeat(6) + 'and then it finally stops.').has('CLAR_LONG_SENTENCE')));
test('inclusive', () => assert(hit('The chairman will join us.', 'DEL_INCLUSIVE').replacements.join(' ').includes('chair')));
test('offsets stay inside the text', () => {
  const text = 'I has a apple and Their is a problem.';
  for (const f of check(text).findings) assert(f.start >= 0 && f.start < f.end && f.end <= text.length);
});
test('stats and tone', () => {
  const r = check('We will deliver the plan today. The team is ready and confident.');
  assert(r.stats.words > 10 && r.stats.grade && r.tone.length && r.readability.flesch_reading_ease > 0);
});
test('rewrite: concise', () => {
  const alts = engine.rewrite('We did this in order to save time.', 'concise').alternatives;
  assert(alts.some((a) => a.text.includes('to save time') && !a.text.includes('in order')));
});
test('rewrite: corrected', () => {
  const alt = engine.rewrite('I has a apple.', 'concise').alternatives.find((a) => a.label === 'Corrected');
  assert(alt.text.includes('I have') && alt.text.includes('an apple'));
});
test('personal dictionary', () => {
  assert(ids('The Zoneline unit works.').has('SPELL_MISSPELLED'));
  engine.setUser(['Zoneline'], []);
  assert(!ids('The Zoneline unit works.').has('SPELL_MISSPELLED'));
  engine.setUser([], ['SPELL_MISSPELLED']);
  assert(!ids('The Zoneline unit works.').has('SPELL_MISSPELLED'), 'an ignored rule stays quiet');
  engine.setUser([], []);
  assert(ids('The Zoneline unit works.').has('SPELL_MISSPELLED'));
});
test('spoken punctuation', () => {
  const t = postprocessTranscript('hello there period this is a test comma right question mark');
  assert(t.includes('.') && t.includes(',') && t.includes('?'));
});
test('empty text', () => { const r = check(''); assert.deepEqual(r.findings, []); assert.equal(r.stats.words, 0); });

// ------------------------------------------------------- 2. same answers as the original engine (golden.json)
const golden = JSON.parse(readFileSync(join(root, 'scripts/grammar/golden.json'), 'utf8'));
let compared = 0;
test(`matches Wordly on ${golden.cases.length} sample texts`, () => {
  const wrong = [];
  for (const [i, c] of golden.cases.entries()) {
    const r = check(c.text, c.options);
    const got = {
      findings: r.findings.map((f) => [f.rule_id, f.start, f.end, f.severity, f.replacements, f.message]),
      scores: r.stats.scores, overall: r.stats.overall, grade: r.stats.grade, words: r.stats.words, sentences: r.stats.sentences,
      tone: r.tone.map((t) => [t.label, t.score]),
      readability: [r.readability.flesch_reading_ease, r.readability.grade_level, r.readability.label],
    };
    compared += c.findings.length;
    for (const k of Object.keys(got)) {
      if (JSON.stringify(got[k]) !== JSON.stringify(c[k])) { wrong.push(`case ${i} (${k}): ${JSON.stringify(c.text.slice(0, 60))}`); break; }
    }
  }
  assert.equal(wrong.length, 0, `${wrong.length} texts differ:\n${wrong.slice(0, 8).join('\n')}`);
});
test('spoken punctuation matches Wordly', () => { for (const [said, want] of golden.voice) assert.equal(postprocessTranscript(said), want); });

// ------------------------------------------------------------------------------------- 3. Drift's own parts
test('fix: "may" and "march" are ordinary words', () => {
  assert(!ids('You may go, and we march on.').has('CAP_PROPER_NOUN'));
  assert(ids('We meet in may and on tuesday.').has('CAP_PROPER_NOUN'));
});
test('fix: an HVAC unit, an SOP, 3 p.m., notes.md are fine', () => {
  const found = ids('An HVAC unit and an SOP are due at 3 p.m. in notes.md today.');
  for (const r of ['GRAM_A_AN', 'PUNCT_MISSING_SPACE', 'CAP_SENTENCE']) assert(!found.has(r), r);
});
test('fix: helper verbs ("Did he go", "let it run")', () => assert(!ids('Did he go? Let it run. Make it work.').has('GRAM_SUBJECT_VERB')));
test('fix: comma splice swaps only the comma', () => {
  const text = 'The pump is old, it is leaking.';
  const f = hit(text, 'GRAM_COMMA_SPLICE');
  assert.equal(text.slice(f.start, f.end), ',');
  assert.equal(applyEdits(text, [{ start: f.start, end: f.end, text: f.replacements[0] }]), 'The pump is old; it is leaking.');
  assert(!ids('However, we need it. In 2020, we were ready.').has('GRAM_COMMA_SPLICE'));
});
test('fix: "Maybe we should", "I do", "more water", "peace of mind", "all" are fine', () => {
  const found = ids('Maybe we should go. I do agree. We need more water and peace of mind for all of us.');
  for (const r of ['GRAM_CONFUSED_WORD', 'GRAM_SUBJECT_VERB', 'GRAM_DOUBLE_COMPARATIVE', 'GRAM_HOMOPHONE', 'DEL_ABSOLUTE']) assert(!found.has(r), r);
});
test('fix: noun-heavy phrasing keeps the tense', () => assert.equal(hit('We made a decision.', 'CLAR_NOMINALIZATION').replacements[0], 'decided'));
test('fix: the "There is…" rule works (it crashed in Wordly)', () => assert(ids('There is a way to fix it.').has('CLAR_EXPLETIVE')));
test('words in the dictionary can be ALL CAPS or apostrophe-free', () => {
  assert(ids('Check the HVAC unit and lets go.').has('ENG_ALL_CAPS'));
  engine.setUser(['HVAC', 'lets'], []);
  const after = ids('Check the HVAC unit and lets go.');
  assert(!after.has('ENG_ALL_CAPS') && !after.has('SPELL_CONTRACTION'));
  engine.setUser([], []);
});
test('positions count the way editors do (emoji before a finding)', () => {
  const text = '👍 Their is a problem.';
  const f = hit(text, 'GRAM_HOMOPHONE');
  assert.equal(text.slice(f.start, f.end), 'Their is');
});

const NOTE = `---
tags: [work, hvac]
---
# Install notes

Their is a problem, see [the doc](https://example.com/a?b=c) and [[Pump Log|teh log]].

- [ ] call the customer about \`modle-x2\`
- it is important to note that we need to make a decision in order to move on!

> [!note] dont forget
\`\`\`js
const teh = 1; // i has a apple
\`\`\`
#todo I think maybe it works.
`;
test('markdown: front matter, code, links and tags are left alone', () => {
  const r = check(NOTE, md(NOTE));
  const flagged = r.findings.map((f) => NOTE.slice(f.start, f.end));
  for (const bad of ['hvac', 'modle', 'teh', 'apple', 'todo', 'js', 'https']) assert(!flagged.some((t) => t.includes(bad)), `flagged ${bad}`);
  assert(flagged.includes('Their is') && flagged.includes('dont'));
});
test('markdown: a list item may start with a small letter', () => {
  const r = check(NOTE, md(NOTE));
  const caps = r.findings.filter((f) => f.rule_id === 'CAP_SENTENCE').map((f) => NOTE.slice(f.start, f.end));
  assert(!caps.includes('call') && !caps.includes('it'), caps.join());
});
test('rewrite: markdown structure survives every mode', () => {
  const keep = ['---\ntags: [work, hvac]\n---', '# Install notes', '](https://example.com/a?b=c)', '[[Pump Log|teh log]]', '- [ ] ', '`modle-x2`', '> [!note]',
    '```js\nconst teh = 1; // i has a apple\n```', '#todo'];
  for (const mode of ['concise', 'formal', 'casual', 'confident', 'simplify', 'friendly', 'all']) {
    for (const alt of engine.rewrite(NOTE, mode, md(NOTE)).alternatives) {
      for (const piece of keep) assert(alt.text.includes(piece), `${mode} / ${alt.label} lost ${JSON.stringify(piece)}`);
      assert.equal(alt.text.split('\n').length, NOTE.split('\n').length, `${mode} / ${alt.label} changed the line count`);
      assert.equal(applyEdits(NOTE, alt.edits), alt.text, 'the edits rebuild the text');
    }
  }
});
test('rewrite: concise tidies up after itself', () => {
  const one = (t, label = 'Concise') => engine.rewrite(t, 'concise').alternatives.find((a) => a.label === label)?.text;
  assert.equal(one('It is important to note that the pump failed.'), 'The pump failed.');
  assert.equal(one('We have a large number of parts, it is important to note that we should start.'), 'We have many parts, we should start.');
  assert.equal(one('I think we should go e.g. at 3 p.m. to the U.S. office.'), 'We should go e.g. at 3 p.m. to the U.S. office.');
});
test('rewrite: the other modes', () => {
  const one = (t, mode, label) => engine.rewrite(t, mode).alternatives.find((a) => a.label === label)?.text;
  assert.equal(one("We don't have a lot of parts!", 'formal', 'Formal'), 'We do not have many parts.');
  assert.equal(one('We do not know. However, it is fine.', 'casual', 'Casual'), "We don't know. But, it's fine.");
  assert.equal(one('I think we should replace it. Perhaps it is old.', 'confident', 'Confident'), 'We should replace it. It is old.');
  assert.equal(one('We utilize approximately ten units.', 'simplified', 'Simplified'), 'We use about ten units.');
  assert.equal(one('I need the report. Can you send me it?', 'friendly', 'Friendly'), "I'd appreciate the report. Could you send me it?");
  assert.equal(one('Send me the invoice.', 'friendly', 'Friendly'), 'Could you send me the invoice.');
});
// ------------------------------------------------------------------ 4. Drift's own layer (the "extras" option)
const X = { extras: true };
const xids = (text, o = {}) => new Set(check(text, { ...X, ...o }).findings.map((f) => f.rule_id));
const xhit = (text, rule, o = {}) => check(text, { ...X, ...o }).findings.find((f) => f.rule_id === rule);
const xfix = (text, rule, o) => { const f = xhit(text, rule, o); return f ? `${text.slice(f.start, f.end)} -> ${f.replacements[0] ?? ''}` : null; };
test('extras are off unless asked for (Wordly stays Wordly)', () => {
  assert(ids('We plan on going Friday.').has('GRAM_PHRASE'));
  assert(!ids("He didn't went home.").has('GRAM_VERB_FORM'));
  assert.equal(check('Short text here.').levels, undefined);
});
test('extras: wrong findings are taken back', () => {
  assert(!xids('We plan on going Friday.').has('GRAM_PHRASE'));
  assert(!xids("The HVAC's filter is dirty.").has('GRAM_PLURAL_APOSTROPHE'));
  assert(!xids("The HVAC's filter is dirty.").has('SPELL_MISSPELLED'));
  assert.equal(xfix("Two HVAC's are down.", 'GRAM_PLURAL_APOSTROPHE'), "HVAC's -> HVACs");
  for (const t of ['I use .NET daily.', 'Nice work :) see you.', 'Wait ... what happened?', 'See ![a picture](x.png) here.']) assert(!xids(t).has('PUNCT_SPACE_BEFORE'), t);
  assert(xids('Space before , comma.').has('PUNCT_SPACE_BEFORE'));
  assert(!xids('Nice work :) see you.').has('PUNCT_UNMATCHED'));
  assert(!xids('Do this:\na) first thing\nb) second thing').has('PUNCT_UNMATCHED'));
  assert(xids('This (is not closed.').has('PUNCT_UNMATCHED'));
  assert(!xids('The HVAC unit is new.').has('ENG_ALL_CAPS'));
  assert(!xids('It runs at 60 Hz or 2.4 GHz and uses 3 kWh.').has('SPELL_MISSPELLED'));
  assert(xids('This is VERY important.').has('ENG_ALL_CAPS'));
});
test('extras: names are left alone, typos with a capital are not', () => {
  const flagged = (t, o) => check(t, { ...X, ...o }).findings.filter((f) => f.rule_id === 'SPELL_MISSPELLED').map((f) => t.slice(f.start, f.end));
  assert.deepEqual(flagged('I asked Zorie about the Lennox unit in Lehi.'), []);
  assert.deepEqual(flagged('We Recieved the part.'), ['Recieved']);
  assert.deepEqual(flagged('Thermostate is broken.'), ['Thermostate']);
  assert.deepEqual(flagged('Zorie called. I told Zorie to wait.'), []); // seen mid-sentence, so the first one is a name too
  assert.deepEqual(flagged('I asked Zorie about the Lennox unit.', { names: false }), ['Zorie', 'Lennox']);
  assert.deepEqual(flagged('the recieved part'), ['recieved']);
});
test('extras: verb forms', () => {
  assert.equal(xfix("He didn't went to the job.", 'GRAM_VERB_FORM'), "didn't went -> didn't go");
  assert.equal(xfix('We are going to replaced the coil.', 'GRAM_VERB_FORM'), 'going to replaced -> going to replace');
  assert.equal(xfix('I should have went earlier.', 'GRAM_VERB_FORM'), 'have went -> have gone');
  assert.equal(xfix('They have already ran the line.', 'GRAM_VERB_FORM'), 'have already ran -> have already run');
  assert.equal(xfix('I seen it yesterday.', 'GRAM_VERB_FORM'), 'I seen -> I saw');
  assert.equal(xfix('We want to used the lift.', 'GRAM_VERB_FORM'), 'want to used -> want to use');
  for (const t of ['Have you seen it?', 'I had to saw the pipe.', 'I need to seed the lawn.', 'We need to proceed.', 'I could feed the dog.', 'We have gone home.',
    'He would need a ladder.', 'I have to speed up.', "I've seen it.", 'They had run the line.']) assert(!xids(t).has('GRAM_VERB_FORM'), t);
});
test('extras: plural subject with a singular verb', () => {
  assert.equal(xfix('The parts is late.', 'GRAM_SUBJECT_VERB'), 'The parts is -> The parts are');
  assert.equal(xfix('These filters was dirty.', 'GRAM_SUBJECT_VERB'), 'These filters was -> These filters were');
  assert.equal(xfix('We left because the ducts has leaks.', 'GRAM_SUBJECT_VERB'), 'the ducts has -> the ducts have');
  for (const t of ['One of the parts is late.', 'What the customer wants is simple.', 'The news is good.', 'The boss is here.', 'The gas is off.', 'The upstairs is hot.',
    'The series has ended.', 'The analysis is done.', 'The price of the units is high.', 'The lens is dirty.']) assert(!xids(t).has('GRAM_SUBJECT_VERB'), t);
});
test('extras: me and him', () => {
  assert.equal(xfix('Me and Zorie went to the store.', 'GRAM_PRONOUN'), 'Me and Zorie -> Zorie and I');
  assert.equal(xfix('Her and I talked.', 'GRAM_PRONOUN'), 'Her and I -> She and I');
  assert.equal(xfix('Him and me fixed it.', 'GRAM_PRONOUN'), 'Him and me -> He and I');
  assert.equal(xfix('He came with Tanner and I.', 'GRAM_PRONOUN'), 'with Tanner and I -> with Tanner and me');
  for (const t of ['He gave it to me and Zorie went home.', 'I went with Tanner and I liked it.', 'She called me and him.']) assert(!xids(t).has('GRAM_PRONOUN'), t);
});
test('extras: mixed-up phrases, doubled commas, he / she / it comma splices', () => {
  assert.equal(xfix('We are suppose to finish today.', 'GRAM_PHRASE'), 'are suppose to -> are supposed to');
  assert.equal(xfix('It is a mute point.', 'GRAM_PHRASE'), 'mute point -> moot point');
  assert.equal(xfix('It works,, mostly.', 'PUNCT_REPEATED'), ',, -> ,');
  assert(xids('It was hot, it needs a new coil.').has('GRAM_COMMA_SPLICE'));
  assert(!ids('It was hot, it needs a new coil.').has('GRAM_COMMA_SPLICE'));
});
test('extras: bigger phrase lists (open-source, phrases only)', () => {
  assert(xhit('We went back to the drawing board.', 'ENG_CLICHE'));
  assert.equal(xfix('It works with the exception of the duct.', 'CLAR_WORDY'), 'with the exception of -> except for');
  assert(xhit('In my opinion it is fine.', 'ENG_HEDGE'));
  const r = check('The unit sits in close proximity to the wall.', X).findings.filter((f) => f.rule_id === 'CLAR_WORDY');
  assert.equal(r.length, 1, 'one finding, the wider one');
});
test('extras: reading level by five formulas', () => {
  const easy = check('The cat sat. The dog ran. We had fun. It was a good day.', X).levels;
  const hard = check('Notwithstanding considerable organizational complexity, the implementation methodology necessitates comprehensive interdepartmental collaboration and systematic evaluation of operational parameters.', X).levels;
  for (const k of ['flesch_kincaid', 'gunning_fog', 'smog', 'coleman_liau', 'ari', 'average']) assert(easy[k] >= 1 && easy[k] <= 20 && hard[k] > easy[k], k);
});
test('extras: nothing new on clean, ordinary writing', () => {
  const clean = "We replaced the furnace on Tuesday. The crew ran the new line set and pulled a vacuum. The homeowner asked about the warranty, so I sent her the paperwork. "
    + "Everything passed inspection. We'll come back next week to check the airflow and the static pressure. If the numbers look good, we can close the job.";
  const picky = new Set(['ENG_SENTENCE_VARIETY']);
  assert.deepEqual(check(clean, X).findings.filter((f) => !picky.has(f.rule_id)).map((f) => `${f.rule_id}:${clean.slice(f.start, f.end)}`), []);
});
test('lists: "a)" marks and soft starts', () => {
  const t = 'Steps:\n1) call the customer\na) bring the ladder\n- check the filter';
  assert(!ids(t, md(t)).has('CAP_SENTENCE'));
});

test('speed: a long note checks fast', () => {
  const long = golden.cases.slice(2, 60).map((c) => c.text).join('\n\n').repeat(3);
  check(long);
  const t0 = performance.now();
  const r = check(long);
  const ms = performance.now() - t0;
  assert(ms < 1500, `${Math.round(ms)} ms for ${r.stats.words} words`);
  console.log(`  (${r.stats.words.toLocaleString()} words checked in ${Math.round(ms)} ms)`);
});

// ------------------------------------------------------------------ Fix common typos as you type
const { fixWord, inCode } = await load('src/grammar/engine/autocorrect.ts');
test('autocorrect: only slips with one right answer', () => {
  const fixes = { teh: 'the', Teh: 'The', TEH: 'THE', dont: "don't", Didnt: "Didn't", recieve: 'receive', i: 'I', "i'm": "I'm", im: "I'm", THe: 'The', WHen: 'When', alot: 'a lot', thermostate: 'thermostat' };
  for (const [typo, fix] of Object.entries(fixes)) assert.equal(fixWord(typo, ' '), fix, typo);
  // Left alone: real words, short forms, units, names, and anything in your dictionary.
  for (const w of ['the', 'wont', 'cant', 'its', 'lets', 'were', 'well', 'IDs', 'PCs', 'GHz', 'MWh', 'HVAC', 'McDonald', 'IM', 'Zorie', 'ot', 'si', 'OK', 'I']) assert.equal(fixWord(w, ' '), null, w);
  assert.equal(fixWord('i', '.'), null, '"i.e." is on its way');
  assert.equal(fixWord('teh', ' ', (w) => w === 'teh'), null, 'in the dictionary');
});
test('autocorrect: stays out of code, links and properties', () => {
  for (const before of ['Run `teh', 'See https://example.com/teh', 'Link [[teh', '```js\nconst teh', '---\ntitle: teh', '    teh', '[text](teh']) assert(inCode(before), before);
  for (const before of ['We saw teh', 'Use `code` and teh', '```js\nx\n```\nteh', '---\ntitle: x\n---\nteh']) assert(!inCode(before), before);
});

// ------------------------------------------------------------------ 5. Harper, the optional deeper check
const harperWasm = join(root, 'node_modules/harper.js/dist/harper_wasm_slim_bg.wasm');
if (existsSync(harperWasm)) {
  const H = await load('src/grammar/harper.ts');
  const { withFindings, protectedRanges } = await load('src/grammar/engine/index.ts');
  await new Promise((done) => H.startHarper(done, pathToFileURL(harperWasm).href));
  const both = async (text, { markdown = false, picky = false, options = {} } = {}) => {
    const o = { extras: true, ...options, ...(markdown ? md(text) : {}) };
    const base = check(text, o);
    const add = H.pickHarper(await H.harperLint(text, markdown, 'en-US', picky), base.findings, { categories: o.categories, ignored: o.ignored_rules ?? [], protect: protectedRanges(text, o.protect) });
    return withFindings(base, add, 300);
  };
  const said = (r) => r.findings.filter((f) => f.tags.includes('harper')).map((f) => `${f.rule_id}:${r.text.slice(f.start, f.end)}>${f.replacements[0] ?? ''}`);
  await atest('harper: starts, and adds what Wordly misses', async () => {
    assert.equal(H.harperState(), 'ready');
    const r = await both('We need to discuss about the plan before lunch.');
    assert.deepEqual(said(r), ['HARPER_Discuss:discuss about>discuss']);
    assert.equal(r.findings.find((f) => f.tags.includes('harper')).message, '“About” is redundant');
    assert(r.stats.counts.correctness >= 1 && r.stats.overall < check('We need to discuss the plan before lunch.', { extras: true }).stats.overall, 'the score counts it');
  });
  await atest('harper: never doubles up on Wordly, and leaves spelling to Wordly', async () => {
    const r = await both("Their is a problem. I asked Zorie about the Lennox unit. She didn't went home.");
    assert.deepEqual(said(r), []);
    assert(r.findings.some((f) => f.rule_id === 'GRAM_HOMOPHONE') && r.findings.some((f) => f.rule_id === 'GRAM_VERB_FORM'));
  });
  await atest('harper: markdown, code, links and tags stay untouched', async () => {
    const t = '---\ntags: [work, hvac]\n---\n# install notes\n\nSee [[Job 1234]] and #hvac/install. Run `discuss about` here.\n\n- [ ] call the customer about the 6" pipe\n\n```js\nconst a = discuss about;\n```\n';
    assert.deepEqual(said(await both(t, { markdown: true })), []);
  });
  await atest('harper: the level, the kinds and "Ignore rule" all apply', async () => {
    const t = 'We need to discuss about the plan before lunch.';
    assert.deepEqual(said(await both(t, { options: { ignored_rules: ['HARPER_Discuss'] } })), []);
    assert.deepEqual(said(await both(t, { options: { categories: ['clarity'] } })), []);
    const style = async (picky) => (await H.harperLint('It was very very good and stuff, you know, at the end of the day.', false, 'en-US', picky)).map((f) => f.category);
    assert(!(await style(false)).includes('engagement'));
  });
  await atest('harper: knows the personal dictionary and the word packs', async () => {
    H.setHarperWords(['lineset', 'minisplit']);
    assert.deepEqual((await H.harperLint('The lineset on the minisplit is kinked.', false, 'en-US', true)).map((f) => f.rule_id), []);
  });
  await atest('harper: speed', async () => {
    const long = golden.cases.slice(2, 60).map((c) => c.text).join('\n\n').repeat(3);
    await H.harperLint(long, false, 'en-US', false);
    const t0 = performance.now();
    const n = (await H.harperLint(long, false, 'en-US', false)).length;
    const ms = performance.now() - t0;
    assert(ms < 3000, `${Math.round(ms)} ms`);
    console.log(`  (Harper: the same long note in ${Math.round(ms)} ms, ${n} findings before merging)`);
  });
} else console.log('  (Harper tests skipped: harper.js is not installed)');

rmSync(out, { recursive: true, force: true });
console.log(`\nGrammar engine: ${passed} passed, ${failures.length} failed (${compared.toLocaleString()} findings compared with Wordly).`);
if (failures.length) { console.log(failures.join('\n')); process.exit(1); }
