// Drift's own layer on top of Wordly's rules. It runs only when the "extras" option is on (always, inside Drift), so
// the rules next door stay a straight copy of Wordly and can still be compared with it answer for answer.
// Three jobs: (1) take back findings Wordly gets wrong, (2) add checks it doesn't have, (3) bigger phrase lists.
import { EXTRA_CLICHES, EXTRA_HEDGES, EXTRA_WORDY } from './lexicons-extra';
import { BASE_VERBS } from './lexicons';
import type { CheckContext } from './rules';
import type { Token } from './tokenizer';
import type { Finding } from './types';

const isUp = (s: string) => s.toUpperCase() === s && s.toLowerCase() !== s;
/** Give `target` the capitals of `source` (ALL CAPS, or a leading capital). */
function like(source: string, target: string): string {
  if (isUp(source) && source.length > 1) return target.toUpperCase();
  if (isUp(source.slice(0, 1))) return target.slice(0, 1).toUpperCase() + target.slice(1);
  return target;
}
const cap = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1);

// ---------------------------------------------------------------------------------------------- where we are

/** The token before this place that is not a space, or null at the very start. */
function before(ctx: CheckContext, pos: number): Token | null {
  const t = ctx.tokens;
  let lo = 0, hi = t.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (t[mid].start < pos) lo = mid + 1; else hi = mid; }
  for (let i = lo - 1; i >= 0; i--) if (t[i].kind !== 'space') return t[i];
  return null;
}
/** In the middle of a sentence: right after a word, a number, or a comma-like mark. */
function midSentence(ctx: CheckContext, pos: number): boolean {
  const p = before(ctx, pos);
  return !!p && (p.kind === 'word' || p.kind === 'number' || ',;&/'.includes(p.text));
}
/** At the start of a sentence or a line (also after a list mark, a heading mark or an opening quote). */
function atStart(ctx: CheckContext, pos: number): boolean {
  const p = before(ctx, pos);
  return !p || p.kind === 'newline' || '.!?:-*#>"“('.includes(p.text);
}

// ---------------------------------------------------------------------------------------------- 1. take back

const NAME = /^[A-Z][a-z]+(?:['’-][A-Za-z]+)*$/;
const bare = (w: string) => w.replace(/['’]s$/, '');

/** Capitalized words the dictionary doesn't know that show up mid-sentence: almost always names. */
function namesIn(ctx: CheckContext): Set<string> {
  const out = new Set<string>();
  for (const t of ctx.tokens) {
    if (t.kind === 'word' && NAME.test(t.text) && midSentence(ctx, t.start) && !ctx.spell.known(t.text, ctx.dialect)) out.add(bare(t.text));
  }
  return out;
}

function looksPlural(ctx: CheckContext, f: Finding): boolean {
  const next = /^[ \t]+(are|were|have|aren't|weren't|don't|haven't)\b/i.test(ctx.text.slice(f.end, f.end + 12));
  const prev = /\b(?:two|three|four|five|six|seven|eight|nine|ten|many|several|few|these|those|all|some|both|multiple|more|most|other|\d+)[ \t]+$/i
    .test(ctx.text.slice(Math.max(0, f.start - 12), f.start));
  return next || prev;
}

function keep(ctx: CheckContext, f: Finding, names: () => Set<string>): boolean {
  const t = ctx.text;
  const word = t.slice(f.start, f.end);
  // "plan on going" is fine, and "plan to going" (the suggested fix) is not.
  if (f.rule_id === 'GRAM_PHRASE' && /^plan on$/i.test(word)) return false;
  // "the HVAC's filter" owns something. Only a plural in disguise ("two HVAC's", "the HVAC's are") is wrong.
  if (f.rule_id === 'GRAM_PLURAL_APOSTROPHE') return looksPlural(ctx, f);
  if (f.rule_id === 'PUNCT_SPACE_BEFORE') {
    const mark = t[f.end - 1], after = t[f.end] ?? '';
    if (mark === '.' && /[A-Za-z0-9.]/.test(after)) return false; // .NET, .5, .gitignore, and " ..."
    if ((mark === ':' || mark === ';') && /[-()[\]DPpOo3/\\|']/.test(after)) return false; // :) ;-) :P and table lines
    if (mark === '!' && /[=[A-Za-z]/.test(after)) return false; // != and ![picture]
    if (mark === '?' && /[.?:]/.test(after)) return false;
  }
  // An acronym that owns something ("HVAC's") is not a spelling mistake, and one the dictionary doesn't know is not shouting.
  if (f.rule_id === 'SPELL_MISSPELLED' && /^[A-Z]{2,6}['\u2019]s$/.test(word)) return false;
  if (f.rule_id === 'ENG_ALL_CAPS' && !ctx.spell.known(word.toLowerCase(), ctx.dialect)) return false;
  // Units written the standard way are not misspelled.
  if (f.rule_id === 'SPELL_MISSPELLED' && /^(?:[kMGT]?Hz|[kMG]?Wh|[kMG]W|dB[A-Za-z]?|m[AVL]|k[gWV]|[kMGT]B|psi[ag]?|kPa|MPa|mph|rpm|gpm|cfm)$/.test(word)) return false;
  if (f.rule_id === 'PUNCT_UNMATCHED' && (word === ')' || word === '(')) {
    if (/[:;]-?$/.test(t.slice(Math.max(0, f.start - 2), f.start))) return false; // :) ;-(
    if (word === ')' && /(?:^|\n)[ \t]*(?:\d{1,3}|[A-Za-z])$/.test(t.slice(Math.max(0, f.start - 8), f.start))) return false; // 1) a) list marks
  }
  if (f.rule_id === 'SPELL_MISSPELLED' && ctx.options.names !== false && NAME.test(word)) {
    const w = bare(word);
    if (midSentence(ctx, f.start)) return !!ctx.spell.closeCommon(w, 5000); // "Recieved" still gets caught, "Zorie" doesn't
    return !(names().has(w) || !f.replacements.length);
  }
  return true;
}

// ---------------------------------------------------------------------------------------------- 2. new checks

const VERBS = new Set([...BASE_VERBS, 'ask', 'call', 'check', 'clean', 'close', 'finish', 'fix', 'help', 'install', 'order', 'pick', 'pull', 'push', 'replace',
  'schedule', 'start', 'talk', 'test', 'try', 'turn', 'use', 'work', 'charge', 'seal', 'wire', 'mount', 'hang', 'measure', 'quote', 'bid', 'price',
  'return', 'drop', 'load', 'unload', 'email', 'text', 'answer', 'explain', 'happen', 'decide', 'agree', 'plan', 'cancel', 'confirm', 'complete',
  'receive', 'deliver', 'ship', 'remove', 'repair', 'inspect', 'approve', 'sign', 'train', 'hire', 'fire', 'review', 'update', 'change', 'pass', 'fail',
  'notice', 'mention', 'arrive', 'show', 'cover', 'require', 'need', 'want', 'like', 'look', 'seem', 'stop', 'wait', 'walk', 'move', 'open', 'play',
  'stay', 'learn', 'reach', 'offer', 'add', 'allow', 'follow', 'create', 'expect', 'remember', 'consider', 'continue', 'include', 'provide', 'appear',
  'believe', 'watch', 'kill', 'live', 'love', 'serve', 'remain', 'apply', 'reply', 'carry', 'copy', 'worry', 'hurry', 'empty', 'braze', 'vacuum']);
/** Simple past forms that people put where the plain verb belongs ("didn't went"). */
const PAST: Record<string, string> = { went: 'go', came: 'come', did: 'do', had: 'have', took: 'take', made: 'make', got: 'get', gave: 'give', knew: 'know',
  told: 'tell', found: 'find', thought: 'think', ran: 'run', said: 'say', bought: 'buy', brought: 'bring', sold: 'sell', sent: 'send', kept: 'keep',
  heard: 'hear', paid: 'pay', built: 'build', wrote: 'write', drove: 'drive', broke: 'break', spoke: 'speak', ate: 'eat', fell: 'fall', began: 'begin',
  forgot: 'forget', chose: 'choose', meant: 'mean', met: 'meet', stood: 'stand', understood: 'understand', threw: 'throw', grew: 'grow', flew: 'fly',
  caught: 'catch', taught: 'teach', saw: 'see' };
/** Plain verbs that happen to end in -ed. */
const ED_VERBS = new Set(['need', 'seed', 'feed', 'speed', 'bleed', 'breed', 'weed', 'heed', 'exceed', 'proceed', 'succeed', 'embed', 'shed', 'wed', 'shred', 'sled', 'bed']);

function baseOf(wordIn: string, helper: string): string | null {
  const w = wordIn.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(PAST, w)) {
    // "had to saw the pipe" and "could saw" are real; only "didn't saw" is surely wrong.
    if (w === 'saw' && !/^d(?:id|o|oes)/i.test(helper)) return null;
    return PAST[w];
  }
  if (!w.endsWith('ed') || w.length < 4 || ED_VERBS.has(w)) return null;
  const stem = w.slice(0, -2);
  const tries = [stem, w.slice(0, -1), stem.endsWith('i') ? `${stem.slice(0, -1)}y` : '', /(.)\1$/.test(stem) ? stem.slice(0, -1) : ''];
  return tries.find((c) => c && VERBS.has(c)) ?? null;
}

const HELPERS = "didn't|did not|doesn't|does not|don't|do not|couldn't|wouldn't|shouldn't|can't|cannot|won't|could|would|should|must|going to|have to|has to|had to|need to|needs to|want to|wants to|supposed to|able to|trying to|tried to";

function verbForm(ctx: CheckContext): void {
  const t = ctx.text;
  for (const m of t.matchAll(new RegExp(`\\b(${HELPERS})[ \\t]+([A-Za-z]+)\\b`, 'gi'))) {
    const base = baseOf(m[2], m[1]);
    if (!base) continue;
    // "could used cars be sold" style readings are rare; "would have went" belongs to the next check.
    ctx.add('GRAM_VERB_FORM', 'correctness', 'high', m.index, m.index + m[0].length, 'Verb form', `After “${m[1].toLowerCase()}”, use “${base}”.`,
      [`${m[1]} ${like(m[2], base)}`], 'These helpers take the plain form of the verb: “didn’t go”, “going to replace”.', 0.88);
  }
  const part: Record<string, string> = { went: 'gone', came: 'come', ran: 'run', took: 'taken', gave: 'given', ate: 'eaten', wrote: 'written', drove: 'driven',
    spoke: 'spoken', broke: 'broken', chose: 'chosen', froze: 'frozen', began: 'begun', drank: 'drunk', rang: 'rung', sang: 'sung', swam: 'swum',
    threw: 'thrown', knew: 'known', grew: 'grown', flew: 'flown', wore: 'worn', tore: 'torn', fell: 'fallen', did: 'done' };
  const have = "(?:\\b(?:have|has|had|having|haven't|hasn't|hadn't)|['’]ve)";
  for (const m of t.matchAll(new RegExp(`(${have}(?:[ \\t]+(?:never|not|just|already|always|ever|also|only))?)[ \\t]+(${Object.keys(part).join('|')})\\b`, 'gi'))) {
    const fix = part[m[2].toLowerCase()];
    ctx.add('GRAM_VERB_FORM', 'correctness', 'high', m.index, m.index + m[0].length, 'Verb form', `After “have”, use “${fix}”.`,
      [`${m[1]} ${like(m[2], fix)}`], '“Have”, “has” and “had” take the past participle: “have gone”, “had run”.', 0.9);
  }
  for (const m of t.matchAll(/\b(I|we|you|they|he|she)[ \t]+seen\b/g)) {
    if (/(?:\b(?:have|has|had|haven't|hasn't|hadn't|having|be|been|being|is|are|was|were|am|get|gets|got)|['’](?:ve|d|s|re))[ \t]+$/i.test(t.slice(Math.max(0, m.index - 12), m.index))) continue;
    ctx.add('GRAM_VERB_FORM', 'correctness', 'high', m.index, m.index + m[0].length, 'Verb form', 'Use “saw”, or “have seen”.', [`${m[1]} saw`, `${m[1]} have seen`],
      '“Seen” needs a helper: “I saw it” or “I have seen it”.', 0.85);
  }
}

/** Words that end in s but are one thing ("the news is"). */
const ONE_THING = new Set(['news', 'series', 'species', 'means', 'headquarters', 'measles', 'mumps', 'diabetes', 'rabies', 'shingles', 'lens', 'summons',
  'corps', 'yes', 'upstairs', 'downstairs', 'outdoors', 'indoors', 'whereabouts', 'works', 'gallows', 'crossroads', 'shambles', 'contents', 'premises',
  'customs', 'always', 'perhaps', 'sometimes', 'besides', 'afterwards', 'towards', 'states', 'blues', 'barracks', 'innings', 'thanks', 'savings', 'its',
  'hers', 'ours', 'yours', 'theirs', 'others', 'christmas', 'texas', 'kansas']);

function isPlural(ctx: CheckContext, word: string): boolean {
  if (word.length < 4 || !word.endsWith('s') || /(?:ss|us|is|as|os|ics)$/.test(word) || ONE_THING.has(word)) return false;
  const one = word.endsWith('ies') ? `${word.slice(0, -3)}y` : /(?:ch|sh|x|z|s)es$/.test(word) ? word.slice(0, -2) : word.slice(0, -1);
  return one.length > 2 && ctx.spell.known(one, ctx.dialect);
}

function pluralSubject(ctx: CheckContext): void {
  const swap: Record<string, string> = { is: 'are', was: 'were', has: 'have', "doesn't": "don't", "isn't": "aren't", "wasn't": "weren't", "hasn't": "haven't" };
  for (const m of ctx.text.matchAll(/\b(the|these|those)[ \t]+([a-z]+s)[ \t]+(is|was|has|doesn't|isn't|wasn't|hasn't)\b/gi)) {
    // Only where the subject opens the sentence: "one of the units is" and "what the customer wants is" are right.
    const p = before(ctx, m.index);
    const opens = atStart(ctx, m.index) || (!!p && p.kind === 'word' && /^(?:and|but|because|so|if|when|while|since|although|though|then)$/i.test(p.text));
    if (!opens || !/^[a-z]+$/.test(m[2])) continue;
    if (m[1].toLowerCase() === 'the' ? !isPlural(ctx, m[2]) : (m[2].length < 4 || /(?:ss|us|is)$/.test(m[2]))) continue;
    const fix = swap[m[3].toLowerCase()];
    ctx.add('GRAM_SUBJECT_VERB', 'correctness', 'medium', m.index, m.index + m[0].length, 'Subject–verb agreement', `“${m[2]}” is more than one; use “${fix}”.`,
      [`${m[1]} ${m[2]} ${fix}`], 'Plural subjects take plural verbs.', 0.8);
  }
}

const SUBJECT: Record<string, string> = { me: 'I', him: 'he', her: 'she', them: 'they', us: 'we' };

function pronounCase(ctx: CheckContext): void {
  const t = ctx.text;
  // "Me and Sam went" at the start of a sentence, with a verb coming.
  for (const m of t.matchAll(/\b(Me|Him|Her)[ \t]+and[ \t]+(I|me|him|her|them|[A-Z][a-z]+|(?:my|the|our)[ \t]+[a-z]+)(?=[ \t]+[a-z])/g)) {
    if (!atStart(ctx, m.index)) continue;
    const a = m[1].toLowerCase(), b = m[2];
    const other = SUBJECT[b.toLowerCase()] ?? b;
    const fix = a === 'me' || other === 'I' ? `${a === 'me' ? other : SUBJECT[a]} and I` : `${SUBJECT[a]} and ${other}`;
    if (fix.toLowerCase() === m[0].toLowerCase()) continue;
    ctx.add('GRAM_PRONOUN', 'correctness', 'medium', m.index, m.index + m[0].length, 'Pronoun', `As the subject, use “${cap(fix)}”.`, [cap(fix)],
      'Try it with one person at a time: “I went”, not “me went”.', 0.82);
  }
  // "with Sam and I." at the end of a clause.
  for (const m of t.matchAll(/\b(with|for|from|at)[ \t]+([A-Za-z]+)[ \t]+and[ \t]+I(?=[ \t]*(?:[.,;!?]|$|\n))/gm)) {
    ctx.add('GRAM_PRONOUN', 'correctness', 'medium', m.index, m.index + m[0].length, 'Pronoun', `After “${m[1].toLowerCase()}”, use “me”.`,
      [`${m[0].slice(0, -1)}me`], 'Try it with one person: “with me”, not “with I”.', 0.82);
  }
}

/** Mixed-up phrases Wordly's list doesn't have. [pattern, the right phrase, note] */
const PHRASES: [string, string[], string][] = [
  ["\\b(am|is|are|was|were|'m|'s|'re)[ \\t]+suppose to\\b", ['\\1 supposed to'], 'The phrase is “supposed to”.'],
  ['\\bper say\\b', ['per se'], 'The phrase is “per se”.'],
  ['\\bnip (it|this|that) in the butt\\b', ['nip \\1 in the bud'], 'The phrase is “nip it in the bud”.'],
  ['\\bone in the same\\b', ['one and the same'], 'The phrase is “one and the same”.'],
  ['\\bcase and point\\b', ['case in point'], 'The phrase is “case in point”.'],
  ['\\bpeaked (my|your|his|her|our|their) interest\\b', ['piqued \\1 interest'], 'Interest is “piqued”.'],
  ['\\bsneak peak\\b', ['sneak peek'], 'A quick look is a “peek”.'],
  ['\\bbaited breath\\b', ['bated breath'], 'The phrase is “bated breath”.'],
  ['\\bfree reign\\b', ['free rein'], 'The phrase is “free rein”.'],
  ['\\btow the line\\b', ['toe the line'], 'The phrase is “toe the line”.'],
  ['\\bdeep[- ]seeded\\b', ['deep-seated'], 'The word is “deep-seated”.'],
  ['\\bwet (my|your|his|her|our|their) appetite\\b', ['whet \\1 appetite'], 'An appetite is “whetted”.'],
  ['\\bmute point\\b', ['moot point'], 'The phrase is “moot point”.'],
  ['\\bby in large\\b', ['by and large'], 'The phrase is “by and large”.'],
  ['\\bdo diligence\\b', ['due diligence'], 'The phrase is “due diligence”.'],
  ['\\bfirst come,? first serve\\b', ['first come, first served'], 'The phrase is “first come, first served”.'],
  ['\\bon accident\\b', ['by accident'], 'The usual phrase is “by accident”.'],
  ['\\ball of the sudden\\b', ['all of a sudden'], 'The phrase is “all of a sudden”.'],
  ['\\b(be|being|been|am|is|are|was|were)[ \\t]+apart of\\b', ['\\1 a part of'], '“A part of” means belonging to; “apart” means separate.'],
  ['\\bin regards to\\b', ['regarding', 'about'], 'Use “regarding” or “about”.'],
  ['\\bwith regards to\\b', ['regarding', 'about'], 'Use “regarding” or “about”.'],
  ['\\bsupposably\\b', ['supposedly'], 'The word is “supposedly”.'],
  ['\\bundoubtably\\b', ['undoubtedly'], 'The word is “undoubtedly”.'],
  ['\\bworse[- ]case scenario\\b', ['worst-case scenario'], 'The phrase is “worst-case scenario”.'],
  ['\\bmind as well\\b', ['might as well'], 'The phrase is “might as well”.'],
  ['\\bslight of hand\\b', ['sleight of hand'], 'The phrase is “sleight of hand”.'],
  ['\\bescape goat\\b', ['scapegoat'], 'The word is “scapegoat”.'],
  ['\\bshoe[- ]in\\b', ['shoo-in'], 'The word is “shoo-in”.'],
  ['\\bextract revenge\\b', ['exact revenge'], 'The phrase is “exact revenge”.'],
  ['\\bhunger pains\\b', ['hunger pangs'], 'The phrase is “hunger pangs”.'],
];

function phrases(ctx: CheckContext): void {
  for (const [pattern, fixes, note] of PHRASES) {
    for (const m of ctx.text.matchAll(new RegExp(pattern, 'gi'))) {
      const out = fixes.map((r) => like(m[0], r.replace(/\\(\d)/g, (_, d) => m[Number(d)] ?? '')));
      ctx.add('GRAM_PHRASE', 'correctness', 'high', m.index, m.index + m[0].length, 'Word choice', note, out, '', 0.9);
    }
  }
  for (const m of ctx.text.matchAll(/([,;])[ \t]*\1/g)) {
    ctx.add('PUNCT_REPEATED', 'correctness', 'medium', m.index, m.index + m[0].length, 'Repeated punctuation', `One “${m[1]}” is enough.`, [m[1]], '', 0.9);
  }
}

// ---------------------------------------------------------------------------------------------- 3. bigger lists

let clicheRe: RegExp | null = null;

function lists(ctx: CheckContext): void {
  const t = ctx.text;
  clicheRe ??= new RegExp(`\\b(?:${EXTRA_CLICHES.join('|')})\\b`, 'gi');
  for (const m of t.matchAll(clicheRe)) {
    ctx.add('ENG_CLICHE', 'engagement', 'low', m.index, m.index + m[0].length, 'Cliché', `“${m[0]}” is a well-worn phrase.`, [], 'Fresh phrasing sounds more considered.', 0.75);
  }
  const low = t.toLowerCase();
  for (const [phrase, fixes] of EXTRA_WORDY) {
    for (let i = low.indexOf(phrase); i >= 0; i = low.indexOf(phrase, i + 1)) {
      if (/[a-z]/.test(low[i - 1] ?? '') || /[a-z]/.test(low[i + phrase.length] ?? '')) continue;
      const found = t.slice(i, i + phrase.length);
      ctx.add('CLAR_WORDY', 'clarity', 'medium', i, i + phrase.length, 'Wordy phrase', `“${fixes[0]}” says the same in fewer words.`,
        fixes.map((r) => like(found, r)), 'Concrete, shorter phrasing is easier to read.', 0.8);
    }
  }
  for (const phrase of EXTRA_HEDGES) {
    for (let i = low.indexOf(phrase); i >= 0; i = low.indexOf(phrase, i + 1)) {
      if (/[a-z]/.test(low[i - 1] ?? '') || /[a-z]/.test(low[i + phrase.length] ?? '')) continue;
      ctx.add('ENG_HEDGE', 'engagement', 'low', i, i + phrase.length, 'Hedge', `“${t.slice(i, i + phrase.length)}” weakens the statement.`, [],
        'If you have evidence, state the claim directly.', 0.65);
    }
  }
}

const EXTRA_RULES = [verbForm, pluralSubject, pronounCase, phrases, lists];
/** How many checks this layer adds (for the "rules" count). */
export const EXTRA_COUNT = EXTRA_RULES.length;

export function refine(ctx: CheckContext): void {
  let cache: Set<string> | null = null;
  const names = () => (cache ??= namesIn(ctx));
  ctx.findings = ctx.findings.filter((f) => keep(ctx, f, names));
  for (const rule of EXTRA_RULES) {
    try { rule(ctx); } catch { /* one broken check must never take the others down */ }
  }
  // A wider finding from this layer beats a narrower one inside it ("in close proximity" over "close proximity").
  const wordy = ctx.findings.filter((f) => f.rule_id === 'CLAR_WORDY' || f.rule_id === 'ENG_CLICHE' || f.rule_id === 'ENG_HEDGE');
  const inside = new Set(wordy.filter((a) => wordy.some((b) => b !== a && b.rule_id === a.rule_id && b.start <= a.start && b.end >= a.end && b.end - b.start > a.end - a.start)));
  if (inside.size) ctx.findings = ctx.findings.filter((f) => !inside.has(f));
}
