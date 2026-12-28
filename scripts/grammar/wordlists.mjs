// Builds src/grammar/engine/lexicons-extra.ts from three open-source word lists (all MIT):
//   cliches 1.0.6 (Bruce Thomas) · retext-simplify 8.0.0 and hedges 2.0.1 (Titus Wormer)
// The package files are only READ as text here, never run. Get them with `npm pack <name>` and unpack each one, then:
//   node scripts/grammar/wordlists.mjs <folder holding the unpacked packages>
// Only phrases of two or more words are taken (single words like "address" or "about" flag far too much), and
// anything Wordly's own lists already have is skipped.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2];
if (!root) { console.error('Give the folder with the unpacked packages.'); process.exit(1); }
const pkg = (name) => {
  const dir = readdirSync(root).find((d) => d.startsWith(`${name}-`) && !d.endsWith('.tgz'));
  if (!dir) throw new Error(`${name} is missing in ${root}`);
  return join(root, dir, 'package');
};
const lex = readFileSync(new URL('../../src/grammar/engine/lexicons.ts', import.meta.url), 'utf8');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const words = (s) => s.trim().split(/\s+/).length;

// ---- clichés: three words or more; (his|her) and (your|my) match any owner, (\w+) any one word.
const OWNER = '(?:my|your|his|her|their|our|its|the)';
const haveCliche = new Set((lex.match(/export const CLICHES[^=]*= (\[[^\]]*\])/)?.[1].match(/"[^"]+"/g) ?? []).map((s) => s.slice(1, -1).toLowerCase()));
const cliches = [];
for (const raw of readFileSync(join(pkg('cliches'), 'glossary.js'), 'utf8').split('\n')) {
  const line = raw.trim().replace(/\\\\/g, '\\');
  if (!line || line.startsWith('#') || line.startsWith('module.exports') || line === '`;' || line === '`') continue;
  if (words(line) < 3 || haveCliche.has(line.toLowerCase())) continue;
  const plain = line.replace(/\((?:his\|her|your\|my|him\|her)\)|\(\\w\+\)/g, '');
  if (/[^A-Za-z' ,-]/.test(plain)) continue; // any other pattern: leave it out
  const src = line.split(/(\((?:his\|her|your\|my|him\|her)\)|\(\\w\+\))/).map((part) => {
    if (part === '(\\w+)') return "[A-Za-z']+";
    if (part === '(him|her)') return '(?:him|her|them|me|you|us|it)';
    if (part.startsWith('(')) return OWNER;
    return esc(part).replace(/, /g, ',? ');
  }).join('');
  cliches.push(src);
}

// ---- plain-language swaps (retext-simplify): phrases only, minus the ones that are fine in everyday writing.
const SKIP_SIMPLE = new Set(['all of', 'as to', 'it is', 'there are', 'there is', 'in addition', 'similar to', 'benefit from', 'comply with', 'failed to',
  'in between', 'is responsible for', 'it appears', 'not certain', 'not many', 'not often', 'not unless', 'not unlike', 'on the other hand',
  'on the contrary', 'provided that', 'relative to', 'your office', 'pass away', 'put simply', 'the use of', 'whether or not', 'in terms of',
  'in many cases', 'in some instances', 'combat environment', 'arrive onboard', 'the undersigned', 'has no effect', 'one particular',
  'in relation to', 'a number of', 'limited number', 'time period', 'be advised', 'as yet', 'the month of', 'it is essential', 'it is requested',
  'addressees are requested', 'in view of the above', 'is authorised to', 'interpose no objection', 'is in consonance with', 'effect modifications',
  'has a requirement for', 'provides guidance for', 'inter alia', 'null and void', 'take action to', 'should you wish', 'took advantage of',
  // the swap would not fit the sentence as it stands
  'in the event of', 'attributable to', 'as prescribed by', 'incumbent upon', 'in order that', 'in order for', 'by virtue of', 'set forth in',
  'in view of', 'is authorized to', 'in the amount of', 'accede to', 'as a means of', 'adversely impact on']);
const FIX_SIMPLE = { 'in lieu of': ['instead of'], 'pertaining to': ['about'], 'pursuant to': ['under', 'following'], 'in accordance with': ['under', 'following'] };
const haveWordy = new Set([...lex.matchAll(/^\s+\["\\\\b([^"]+?)\\\\b"/gm)].map((m) => m[1].toLowerCase()));
const simple = [];
const patterns = readFileSync(join(pkg('retext-simplify'), 'lib', 'patterns.js'), 'utf8');
for (const m of patterns.matchAll(/^ {2}(?:'([^']+)'|"([^"]+)"): \{\s*(?:omit: true,\s*)?replace: \[([^\]]*)\]/gm)) {
  const phrase = (m[1] ?? m[2]).toLowerCase();
  if (words(phrase) < 2 || SKIP_SIMPLE.has(phrase) || haveWordy.has(phrase)) continue;
  const repl = [...m[3].matchAll(/'([^']*)'|"([^"]*)"/g)].map((r) => r[1] ?? r[2]).filter(Boolean).slice(0, 3);
  if (repl.length) simple.push([phrase, FIX_SIMPLE[phrase] ?? repl]);
}

// ---- hedges: phrases only.
const SKIP_HEDGE = new Set(['at least', 'so far', 'be sure', 'look like', 'looks like', 'consistent with', 'in general', 'et cetera', 'and so forth',
  'a bit', 'almost never', 'appear to be', 'quite clearly', 'their impression', "don't know"]);
const haveHedge = new Set((lex.match(/export const HEDGES[^=]*= (\[[^\]]*\])/)?.[1].match(/"[^"]+"/g) ?? []).map((s) => s.slice(1, -1).toLowerCase()));
const hedges = [...readFileSync(join(pkg('hedges'), 'index.js'), 'utf8').matchAll(/^ {2}(?:'([^']+)'|"([^"]+)"),?$/gm)]
  .map((m) => (m[1] ?? m[2]).toLowerCase()).filter((p) => words(p) >= 2 && !SKIP_HEDGE.has(p) && !haveHedge.has(p));

const out = `// GENERATED by scripts/grammar/wordlists.mjs. Do not edit by hand.
// Extra phrase lists from open-source projects (all MIT licensed), phrases of two or more words only:
//   clichés: "cliches" 1.0.6, (c) 2021 Bruce Thomas, https://github.com/fliptopbox/cliche
//   plain-language swaps: "retext-simplify" 8.0.0, (c) 2016 Titus Wormer, https://github.com/retextjs/retext-simplify
//   hedges: "hedges" 2.0.1, (c) 2014 Titus Wormer, https://github.com/words/hedges
// Used only when the engine's "extras" option is on (it always is in Drift; the comparison with Wordly runs without).

/** Regular-expression sources, joined into one search. */
export const EXTRA_CLICHES: string[] = ${JSON.stringify(cliches)};

/** [wordy phrase, plainer choices]. */
export const EXTRA_WORDY: [string, string[]][] = ${JSON.stringify(simple)};

export const EXTRA_HEDGES: string[] = ${JSON.stringify(hedges)};
`;
writeFileSync(new URL('../../src/grammar/engine/lexicons-extra.ts', import.meta.url), out);
console.log(`clichés ${cliches.length} · plain-language swaps ${simple.length} · hedges ${hedges.length}`);
