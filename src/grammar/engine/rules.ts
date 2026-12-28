// The checks: correctness, clarity, engagement and delivery (Wordly's rules.py, rule for rule, same order).
// Every finding has a rule id, a place in the text, a plain message and, where it is safe, a replacement.
import {
  ABSOLUTES, BASE_VERBS, CASUAL_WORDS, CLICHES, COMPARATIVES, DAYS_MONTHS, FORMAL_CONTRACTIONS, HEDGES, HELPER_VERBS,
  HOMOPHONES, INCLUSIVE, JARGON, LANGUAGES, LOWERCASE_BRANDS, NOMINALIZATION_VERBS, OVERUSED, PASSIVE_PARTICIPLES,
  REDUNDANT_ACRONYMS, WEAK_VERBS, WORDY,
} from './lexicons';
import { refine } from './extras';
import { readabilityRaw } from './scoring';
import { isUpper, type SpellEngine } from './spell';
import { splitParagraphs, splitSentences, tokenize, type Paragraph, type Sentence, type Token } from './tokenizer';
import { SEVERITY_RANK, pyRound, type Category, type CheckOptions, type Finding, type Severity } from './types';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const reCache = new Map<string, RegExp>();
/** A cached global regular expression. Use only with matchAll / match (they never keep a position). */
function re(src: string, flags = 'gi'): RegExp {
  const key = `${flags}/${src}`;
  let r = reCache.get(key);
  if (!r) reCache.set(key, (r = new RegExp(src, flags)));
  return r;
}
const each = (text: string, src: string, flags = 'gi') => text.matchAll(re(src, flags));
const count = (text: string, src: string, flags = 'gi') => (text.match(re(src, flags)) ?? []).length;
const end = (m: RegExpMatchArray) => m.index! + m[0].length;
const isLower = (s: string) => s.toLowerCase() === s && s.toUpperCase() !== s;
const capFirst = (s: string) => (s ? s.slice(0, 1).toUpperCase() + s.slice(1) : s);
const expand = (tpl: string, m: RegExpMatchArray) => tpl.replace(/\\(\d)/g, (_, d) => m[Number(d)] ?? '');

export function applyCase(source: string, target: string): string {
  if (isUpper(source) && source.length > 1) return target.toUpperCase();
  if (isUpper(source.slice(0, 1))) return target.slice(0, 1).toUpperCase() + target.slice(1);
  return target;
}

// Things that are not prose: code, links, emails, file paths, web addresses.
const PROTECTED = [/``[\s\S]*?``/g, /`[^`\n]+`/g, /https?:\/\/\S+/g, /www\.\S+/g, /\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b/g,
  /\b[A-Za-z]:\\[^\s]+/g, /\b(?:[A-Za-z0-9_-]+\.)+(?:com|org|net|io|dev|ai|app|co)\b/g];

export function protectedRanges(text: string, extra: [number, number][] = []): [number, number][] {
  const out: [number, number][] = [];
  for (const pat of PROTECTED) for (const m of text.matchAll(pat)) out.push([m.index, m.index + m[0].length]);
  for (const r of extra) out.push(r);
  return out;
}

export class CheckContext {
  tokens: Token[];
  sentences: Sentence[];
  paragraphs: Paragraph[];
  findings: Finding[] = [];
  protected: [number, number][];
  dialect: string;
  private starts: number[];

  constructor(public text: string, public options: CheckOptions, public spell: SpellEngine) {
    this.tokens = tokenize(text);
    this.sentences = splitSentences(text, this.tokens);
    this.paragraphs = splitParagraphs(text);
    this.starts = this.sentences.map((s) => s.start);
    this.protected = protectedRanges(text, options.protect);
    this.dialect = String(options.dialect || 'en-US');
  }

  add(rule_id: string, category: Category, severity: Severity, start: number, stop: number, title: string, message: string,
    replacements: string[] = [], explanation = '', confidence = 0.8, tags: string[] = []): void {
    if (start < 0 || stop <= start || stop > this.text.length) return;
    if (this.isProtected(start, stop)) return;
    const original = this.text.slice(start, stop);
    this.findings.push({
      rule_id, category, severity, start, end: stop, title, message,
      // A "fix" that is the same as the text is not a fix.
      replacements: replacements.filter((r) => r != null && r !== original),
      explanation, confidence, tags,
    });
  }

  isProtected(start: number, stop: number): boolean {
    for (const [a, b] of this.protected) if (start < b && stop > a) return true;
    return false;
  }

  sentenceAt(pos: number): Sentence | null {
    let lo = 0, hi = this.starts.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (this.starts[mid] <= pos) lo = mid + 1; else hi = mid; }
    const s = this.sentences[lo - 1];
    return s && s.start <= pos && pos <= s.end ? s : null;
  }
}

// ---------------------------------------------------------------------------------------------- correctness

function ruleCapitalization(ctx: CheckContext): void {
  const brands = new Set(LOWERCASE_BRANDS);
  const soft = new Set(ctx.options.soft_starts ?? []);
  for (const s of ctx.sentences) {
    const first = s.words[0];
    if (!first || soft.has(first.start)) continue;
    const low = first.text.toLowerCase();
    const tail = s.text.slice(first.end - s.start, first.end - s.start + 4).toLowerCase();
    if ((low === 'i' || low === 'e') && (tail.startsWith('.e.') || tail.startsWith('.g.'))) continue;
    if (isLower(first.text.slice(0, 1)) && !brands.has(low)) {
      ctx.add('CAP_SENTENCE', 'correctness', 'high', first.start, first.end, 'Capitalization',
        `Capitalize the first word of the sentence: “${capFirst(first.text)}”.`, [capFirst(first.text)],
        'Sentences begin with a capital letter.', 0.85);
    }
  }
  // A lone lowercase i.
  for (const m of each(ctx.text, "(^|[^A-Za-z'\\u2019])i(?![A-Za-z'\\u2019])", 'g')) {
    const at = m.index + m[1].length;
    if (ctx.text.slice(at + 1, at + 4).toLowerCase() === '.e.') continue;
    ctx.add('CAP_I', 'correctness', 'high', at, at + 1, 'Capitalization', 'The pronoun “I” is always capitalized.', ['I'],
      'English capitalizes the first-person pronoun.', 0.98);
  }
  // Days, months and languages. "may" and "march" are ordinary words too, so they need a date word beside them.
  for (const word of [...DAYS_MONTHS, ...LANGUAGES]) {
    if (word === 'polish') continue;
    for (const m of each(ctx.text, `\\b${word}\\b`, 'g')) {
      if (word === 'may' || word === 'march') {
        const after = /^[ \t]+\d{1,4}\b/.test(ctx.text.slice(end(m), end(m) + 6));
        const before = /\b(?:in|on|of|by|last|next|this|since|until|during|early|late|mid)[ \t]+$/i.test(ctx.text.slice(Math.max(0, m.index - 10), m.index));
        if (!after && !before) continue;
      }
      ctx.add('CAP_PROPER_NOUN', 'correctness', 'medium', m.index, end(m), 'Capitalization', `Capitalize “${capFirst(m[0])}”.`,
        [capFirst(m[0])], 'Days, months, languages, and nationalities are proper nouns.', 0.95);
    }
  }
}

function rulePunctuation(ctx: CheckContext): void {
  const t = ctx.text;
  // Two spaces inside a line (not an indent).
  for (const m of each(t, '(\\S)([ \\t]{2,})', 'g')) {
    ctx.add('PUNCT_DOUBLE_SPACE', 'correctness', 'medium', m.index + 1, end(m), 'Extra space', 'Use one space here.', [' '],
      'One space separates words in normal prose.', 0.9);
  }
  for (const m of each(t, '[ \\t]+([,.;:!?])', 'g')) {
    ctx.add('PUNCT_SPACE_BEFORE', 'correctness', 'high', m.index, end(m), 'Space before punctuation', `Remove the space before “${m[1]}”.`,
      [m[1]], 'Punctuation attaches to the word before it.', 0.95);
  }
  for (const m of each(t, '([,;:!?])([A-Za-z])', 'g')) {
    ctx.add('PUNCT_MISSING_SPACE', 'correctness', 'high', m.index, end(m), 'Missing space', `Add a space after “${m[1]}”.`,
      [`${m[1]} ${m[2]}`], 'Use a space after punctuation.', 0.9);
  }
  // A missing space after a sentence period: only "word.Next" (not file.txt, p.m., U.S., Node.js).
  for (const m of each(t, '\\.([A-Za-z])', 'g')) {
    const i = m.index;
    const fragment = t.slice(Math.max(0, i - 1), i + 3).toLowerCase();
    if (fragment.startsWith('i.e.') || fragment.startsWith('e.g.')) continue;
    const before = t.slice(Math.max(0, i - 3), i + 1).toLowerCase();
    if (['e.g.', 'i.e.', 'etc.', 'vs.', 'mr.', 'dr.', 'st.'].some((x) => before.endsWith(x))) continue;
    if (i > 0 && (t[i - 1] === '\\' || t[i - 1] === '/')) continue;
    if (!(isUpper(m[1]) && i > 0 && (isLower(t[i - 1]) || ')]"\'”’'.includes(t[i - 1])))) continue;
    ctx.add('PUNCT_MISSING_SPACE', 'correctness', 'high', i, end(m), 'Missing space', 'Add a space after the period.', [`. ${m[1]}`],
      'Use a space after a sentence period.', 0.85);
  }
  for (const m of each(t, '([!?])\\1{1,}', 'g')) {
    ctx.add('PUNCT_REPEATED', 'correctness', 'low', m.index, end(m), 'Repeated punctuation', `One “${m[1]}” is enough.`, [m[1]],
      'A single mark carries the emphasis.', 0.8);
  }
  // Two periods that are not an ellipsis.
  for (const m of each(t, '(^|[^.])\\.\\.(?!\\.)', 'g')) {
    const at = m.index + m[1].length;
    ctx.add('PUNCT_DOUBLE_PERIOD', 'correctness', 'medium', at, at + 2, 'Double period', 'Use one period, or three for an ellipsis.', ['.'],
      'Two periods are not standard punctuation.', 0.8);
  }
}

function ruleUnmatchedBrackets(ctx: CheckContext): void {
  for (const [opener, closer] of [['(', ')'], ['[', ']'], ['{', '}']]) {
    const stack: number[] = [];
    for (const m of each(ctx.text, `[${esc(opener)}${esc(closer)}]`, 'g')) {
      if (m[0] === opener) stack.push(m.index);
      else if (stack.length) stack.pop();
      else ctx.add('PUNCT_UNMATCHED', 'correctness', 'medium', m.index, end(m), 'Unmatched bracket', `“${closer}” has no matching “${opener}”.`, [],
        'Every opening bracket needs a closing bracket.', 0.8);
    }
    for (const pos of stack) {
      ctx.add('PUNCT_UNMATCHED', 'correctness', 'medium', pos, pos + 1, 'Unmatched bracket', `“${opener}” is never closed.`, [],
        'Every opening bracket needs a closing bracket.', 0.8);
    }
  }
}

function ruleSpelling(ctx: CheckContext): void {
  for (const hit of ctx.spell.checkText(ctx.text, ctx.dialect)) {
    if (hit.reason === 'missing apostrophe') {
      ctx.add('SPELL_CONTRACTION', 'correctness', 'high', hit.start, hit.end, 'Missing apostrophe', `“${hit.word}” needs an apostrophe.`,
        hit.suggestions, 'Contractions take an apostrophe.', 0.97);
      continue;
    }
    if (hit.reason === 'dialect') {
      ctx.add('SPELL_DIALECT', 'correctness', 'medium', hit.start, hit.end, 'Spelling variant', `Your dialect is set to ${ctx.dialect}.`,
        hit.suggestions, 'Match the spelling to the selected dialect.', 0.9);
      continue;
    }
    const has = hit.suggestions.length > 0;
    ctx.add('SPELL_MISSPELLED', 'correctness', has ? 'high' : 'medium', hit.start, hit.end, 'Spelling',
      has ? `“${hit.word}” may be misspelled. Did you mean “${hit.suggestions[0]}”?` : `“${hit.word}” is not in the local dictionary.`,
      hit.suggestions,
      'Checked against a bundled 160,000-word English dictionary. Add names and jargon to your personal dictionary if this is intentional.',
      has ? 0.9 : 0.75);
  }
}

function ruleRepeatedWord(ctx: CheckContext): void {
  for (const m of each(ctx.text, '\\b([A-Za-z]+)([ \\t]+\\1)\\b')) {
    const first = m[1];
    const sev: Severity = ['had', 'that'].includes(first.toLowerCase()) ? 'low' : 'high';
    ctx.add('GRAM_REPEATED_WORD', 'correctness', sev, m.index, end(m), 'Repeated word', `“${first}” appears twice in a row.`, [first],
      'Remove the duplicate word.', 0.97);
  }
}

function vowelSound(word: string): boolean {
  const low = word.toLowerCase();
  if (['hour', 'honest', 'honor', 'honour', 'heir'].some((p) => low.startsWith(p))) return true;
  if (/^(uni|use|usu|eu|one|once|ubiq|uk|ewe|ufo|u-)/.test(low)) return false;
  if (/^[AEFHILMNORSX]$/.test(word)) return true;
  return /^[aeiou]/.test(low);
}

function ruleAAn(ctx: CheckContext): void {
  for (const m of each(ctx.text, "\\b(a|an)[ \\t]+([A-Za-z][A-Za-z'-]*)")) {
    const article = m[1], word = m[2];
    // ALL-CAPS acronyms go either way (an HVAC unit, an SOP, a NASA launch).
    if (word.length > 1 && isUpper(word)) continue;
    const want = vowelSound(word) ? 'an' : 'a';
    if (article.toLowerCase() === want) continue;
    ctx.add('GRAM_A_AN', 'correctness', 'high', m.index, end(m), 'Article choice', `Use “${want}” before “${word}”.`,
      [`${applyCase(article, want)} ${word}`], 'Choose “a” before a consonant sound and “an” before a vowel sound.', 0.92);
  }
}

function thirdPerson(verb: string): string {
  const low = verb.toLowerCase();
  if (low === 'have') return 'has';
  if (low === 'do') return 'does';
  if (low === 'go') return 'goes';
  if (/(s|sh|ch|x|z|o)$/.test(low)) return `${low}es`;
  if (low.endsWith('y') && low.length > 1 && !'aeiou'.includes(low[low.length - 2])) return `${low.slice(0, -1)}ies`;
  return `${low}s`;
}

function ruleSubjectVerb(ctx: CheckContext): void {
  const t = ctx.text;
  const helpers = new Set(HELPER_VERBS);
  for (const m of each(t, `\\b(he|she|it)[ \\t]+(${BASE_VERBS.join('|')})\\b`)) {
    const subj = m[1], verb = m[2];
    // "Did he go", "let it run", "make it work" are fine: skip after a helper verb.
    const prev = /([A-Za-z']+)[ \t]+$/.exec(t.slice(Math.max(0, m.index - 24), m.index));
    if (prev && helpers.has(prev[1].toLowerCase())) continue;
    const repl = applyCase(verb, thirdPerson(verb));
    ctx.add('GRAM_SUBJECT_VERB', 'correctness', 'high', m.index, end(m), 'Subject–verb agreement', `“${subj}” takes the third-person form “${repl}”.`,
      [`${subj} ${repl}`], 'Singular third-person subjects take -s/-es in the present tense.', 0.9);
  }
  for (const [pattern, repl] of [['\\b(he|she|it)[ \\t]+are\\b', 'is'], ["\\b(he|she|it)[ \\t]+don't\\b", "doesn't"], ["\\b(he|she|it)[ \\t]+weren't\\b", "wasn't"]]) {
    for (const m of each(t, pattern)) {
      ctx.add('GRAM_SUBJECT_VERB', 'correctness', 'high', m.index, end(m), 'Subject–verb agreement', `Use “${repl}” with “${m[1]}”.`,
        [`${m[1]} ${repl}`], 'Match the verb to the subject.', 0.92);
    }
  }
  for (const m of each(t, '\\b(they|we|you)[ \\t]+(is|was)\\b')) {
    const repl = m[2].toLowerCase() === 'is' ? 'are' : 'were';
    ctx.add('GRAM_SUBJECT_VERB', 'correctness', 'high', m.index, end(m), 'Subject–verb agreement', `Use “${repl}” with “${m[1]}”.`,
      [`${m[1]} ${repl}`], 'Plural subjects take plural verbs.', 0.93);
  }
  for (const m of each(t, '\\bI[ \\t]+(is|are)\\b', 'g')) {
    ctx.add('GRAM_SUBJECT_VERB', 'correctness', 'high', m.index, end(m), 'Subject–verb agreement', 'Use “am” with “I”.', ['I am'],
      'The first-person singular form is “am”.', 0.9);
  }
  for (const m of each(t, '\\bI[ \\t]+(has|does)\\b')) {
    const repl = m[1].toLowerCase() === 'has' ? 'have' : 'do';
    ctx.add('GRAM_SUBJECT_VERB', 'correctness', 'high', m.index, end(m), 'Subject–verb agreement', `Use “${repl}” with “I”.`, [`I ${repl}`],
      'First-person singular takes the base form.', 0.9);
  }
  for (const m of each(t, '\\b(everyone|everybody|someone|somebody|nobody|each|either|neither)[ \\t]+are\\b')) {
    ctx.add('GRAM_SUBJECT_VERB', 'correctness', 'high', m.index, end(m), 'Subject–verb agreement', `“${m[1]}” is singular; use “is”.`,
      [`${m[1]} is`], 'Indefinite pronouns are grammatically singular.', 0.9);
  }
  for (const m of each(t, '\\ba number of\\b[^.!?\\n]{0,60}\\bis\\b')) {
    ctx.add('GRAM_NUMBER_OF', 'correctness', 'medium', m.index, m.index + 'a number of'.length, 'Subject–verb agreement',
      '“A number of” takes a plural verb.', [], '“A number of X are…” means several X.', 0.75);
  }
}

function ruleThereIs(ctx: CheckContext): void {
  for (const m of each(ctx.text, '\\bthere[ \\t]+(is|was)[ \\t]+(many|several|two|three|four|five|multiple|numerous|a few)\\b')) {
    const verb = m[1].toLowerCase() === 'is' ? 'are' : 'were';
    ctx.add('GRAM_THERE_IS', 'correctness', 'high', m.index, end(m), 'There is / there are', `Use “there ${verb}” with a plural quantity.`,
      [`there ${verb} ${m[2]}`], 'The verb agrees with the noun that follows.', 0.9);
  }
}

function ruleHomophones(ctx: CheckContext): void {
  for (const [pattern, repl, message, explanation, confidence] of HOMOPHONES) {
    if (confidence <= 0) continue;
    for (const m of each(ctx.text, pattern)) {
      let replacement = repl === '@peace' ? (m[1] !== 'mind' ? `piece of ${m[1]}` : 'peace of mind') : expand(repl, m);
      replacement = applyCase(m[0], replacement);
      if (replacement.toLowerCase() === m[0].toLowerCase()) continue; // already right ("peace of mind")
      ctx.add('GRAM_HOMOPHONE', 'correctness', 'high', m.index, end(m), 'Word choice', message, [replacement], explanation, confidence);
    }
  }
}

const FIXED_PHRASES: [string, string[], string][] = [
  ['\\balot\\b', ['a lot'], '“A lot” is two words.'],
  ['\\birregardless\\b', ['regardless'], '“Regardless” is the standard word.'],
  ['\\bcould care less\\b', ["couldn't care less"], "The idiom is “couldn't care less”."],
  ['\\bfor all intensive purposes\\b', ['for all intents and purposes'], 'The idiom is “intents and purposes”.'],
  ['\\bcomprised of\\b', ['composed of', 'made up of'], 'Use “composed of” or “made up of”.'],
  ['\\bdifferent than\\b', ['different from'], 'Use “different from” in standard English.'],
  ['\\btry and\\b', ['try to'], 'Use “try to” before a verb.'],
  ['\\bbetween you and I\\b', ['between you and me'], 'After a preposition, use “me”.'],
  ['\\bmore better\\b', ['better'], 'Do not double the comparative.'],
  ['\\bmost best\\b', ['best'], 'Do not double the superlative.'],
  ['\\bmore easier\\b', ['easier'], 'Do not double the comparative.'],
  ['\\bmost easiest\\b', ['easiest'], 'Do not double the superlative.'],
  ['\\bless people\\b', ['fewer people'], 'Use “fewer” with countable nouns.'],
  ['\\bless items\\b', ['fewer items'], 'Use “fewer” with countable nouns.'],
  ['\\bless mistakes\\b', ['fewer mistakes'], 'Use “fewer” with countable nouns.'],
  ['\\bamount of people\\b', ['number of people'], 'Use “number” with countable nouns.'],
  ['\\bamount of items\\b', ['number of items'], 'Use “number” with countable nouns.'],
  ['\\bthe reason is because\\b', ['the reason is that'], 'Use “the reason is that”.'],
  ['\\bhad ought to\\b', ['should'], 'Use “should”.'],
  ["\\bcan't hardly\\b", ['can hardly'], 'Avoid the double negative.'],
  ["\\bdon't have no\\b", ["don't have any"], 'Avoid the double negative.'],
  ["\\bdoesn't have no\\b", ["doesn't have any"], 'Avoid the double negative.'],
  ["\\bain't got no\\b", ["doesn't have any"], 'Avoid the double negative.'],
  ['\\bnever got no\\b', ['never got any'], 'Avoid the double negative.'],
  ['\\bplan on\\b', ['plan to'], 'Use “plan to” before a verb.'],
];

function ruleFixedPhrases(ctx: CheckContext): void {
  for (const [pattern, replacements, message] of FIXED_PHRASES) {
    for (const m of each(ctx.text, pattern)) {
      ctx.add('GRAM_PHRASE', 'correctness', 'high', m.index, end(m), 'Word choice', message, replacements.map((r) => applyCase(m[0], r)), '', 0.9);
    }
  }
}

function ruleComparatives(ctx: CheckContext): void {
  const real = new Set(COMPARATIVES);
  for (const m of each(ctx.text, '\\b(more|most|less|least)[ \\t]+([A-Za-z]+(?:er|est))\\b')) {
    if (!real.has(m[2].toLowerCase())) continue; // "more water" and "most interest" are fine
    ctx.add('GRAM_DOUBLE_COMPARATIVE', 'correctness', 'medium', m.index, end(m), 'Double comparative', `“${m[0]}” doubles the comparison.`,
      [m[2]], 'Use either the -er/-est form or more/most, not both.', 0.85);
  }
}

function rulePlurals(ctx: CheckContext): void {
  for (const m of each(ctx.text, "\\b([A-Z]{2,6})'s\\b", 'g')) {
    ctx.add('GRAM_PLURAL_APOSTROPHE', 'correctness', 'medium', m.index, end(m), 'Plural, not possessive',
      `“${m[1]}'s” is possessive; the plural is “${m[1]}s”.`, [`${m[1]}s`], 'Acronyms and years form the plural without an apostrophe.', 0.7);
  }
  for (const m of each(ctx.text, "\\bits'(?![A-Za-z0-9_])")) {
    ctx.add('GRAM_ITS_APOSTROPHE', 'correctness', 'high', m.index, end(m), 'Apostrophe', "“Its'” is never correct.", ['its', "it's"],
      "Use “its” for possession or “it's” for “it is”.", 0.92);
  }
}

function ruleEveryday(ctx: CheckContext): void {
  // Narrow on purpose: only the places where the two-word form is nearly always meant.
  for (const m of each(ctx.text, '\\beveryday\\b(?=[ \\t]*(?:[.,;!?]|$|\\n))')) {
    ctx.add('GRAM_CONFUSED_WORD', 'correctness', 'medium', m.index, end(m), 'Word choice', '“Every day” is the time phrase.',
      [applyCase(m[0], 'every day')], 'Check whether the one-word or two-word form fits the sentence.', 0.65);
  }
  for (const m of each(ctx.text, '\\b(?:it|he|she|this|that|there|they|we|you|I)[ \\t]+maybe(?=[ \\t]+(?:a|an|the|that|able|late|true|wrong|right|time|possible|better|necessary)\\b)')) {
    ctx.add('GRAM_CONFUSED_WORD', 'correctness', 'medium', m.index, end(m), 'Word choice', '“May be” is the verb phrase.',
      [`${m[0].slice(0, -5)}may be`], 'Check whether the one-word or two-word form fits the sentence.', 0.65);
  }
}

const FINITE = '(?:am|is|are|was|were|have|has|had|will|would|can|could|should|do|does|did|know|think|want|need|like|feel|seem|go|went|make|made|take|took|come|came|get|got)';
// Wordly's list has no "he / she / it" forms, so it never saw ", it needs". With extras they count too.
const FINITE_MORE = `${FINITE.slice(0, -1)}|knows|thinks|wants|needs|likes|feels|seems|goes|makes|takes|comes|gets|works|runs|looks|says|said|keeps|kept|ran)`;

function ruleCommaSplice(ctx: CheckContext): void {
  const subject = '(?:I|you|he|she|it|we|they|this|that|there)';
  const finite = ctx.options.extras ? FINITE_MORE : FINITE;
  for (const m of each(ctx.text, `,[ \\t]+${subject}[ \\t]+${finite}\\b`)) {
    // "..., I think" is a common aside.
    if (/,[ \t]+(?:I|we)[ \t]+(?:think|believe|feel|guess|suppose)\b/i.test(m[0])) continue;
    const sentence = ctx.sentenceAt(m.index);
    if (sentence && /^(?:if|unless|when|whenever|while|although|though|because|since|after|before|once|as|given|provided)\b/i.test(sentence.text)) continue;
    // There has to be a full clause before the comma too ("However, we need" and "In 2020, we were" are fine).
    if (!sentence || !re(`\\b${finite}\\b`, 'i').test(ctx.text.slice(sentence.start, m.index))) continue;
    // With extras: a clause that opens with if / when / as / how… anywhere before the comma is not a full sentence on its own.
    if (ctx.options.extras && /\b(?:if|unless|when|whenever|while|although|though|because|since|after|before|once|as|how|what|whether|until|where|which|who)\b/i.test(ctx.text.slice(sentence.start, m.index))) continue;
    // Only the comma is marked, so a fix swaps the comma and keeps the words after it.
    ctx.add('GRAM_COMMA_SPLICE', 'correctness', 'medium', m.index, m.index + 1, 'Possible comma splice',
      'Two independent clauses are joined by only a comma.', [';', ', and'], 'Use a semicolon, a period, or a coordinating conjunction.', 0.55);
  }
}

function ruleRunOn(ctx: CheckContext): void {
  for (const s of ctx.sentences) {
    if (s.words.length < 40) continue;
    const ands = count(s.text, '\\b(and|but|so|because)\\b');
    if (ands >= 4) {
      ctx.add('GRAM_RUN_ON', 'correctness', 'medium', s.start, Math.min(s.start + 60, s.end), 'Long, run-on sentence',
        `This sentence has ${s.words.length} words and ${ands} conjunctions. Consider splitting it.`, [], 'Short sentences are easier to follow.', 0.6);
    }
  }
}

// -------------------------------------------------------------------------------------------------- clarity

function ruleWordy(ctx: CheckContext): void {
  for (const [pattern, replacements, explanation] of WORDY) {
    for (const m of each(ctx.text, pattern)) {
      ctx.add('CLAR_WORDY', 'clarity', 'medium', m.index, end(m), 'Wordy phrase', explanation, replacements.map((r) => applyCase(m[0], r)),
        'Concrete, shorter phrasing is easier to read.', 0.85);
    }
  }
}

function ruleJargon(ctx: CheckContext): void {
  for (const [pattern, replacements, message] of JARGON) {
    for (const m of each(ctx.text, pattern)) {
      ctx.add('CLAR_JARGON', 'clarity', 'low', m.index, end(m), 'Jargon', message, replacements.map((r) => applyCase(m[0], r)),
        'Plain language reaches more readers.', 0.7);
    }
  }
}

function rulePassive(ctx: CheckContext): void {
  const pattern = `\\b(is|are|was|were|be|been|being)[ \\t]+(?:\\w+ly[ \\t]+)?(${PASSIVE_PARTICIPLES.join('|')})\\b(?:[ \\t]+by[ \\t]+([^,.;!?\\n]{1,50}))?`;
  for (const m of each(ctx.text, pattern)) {
    const message = m[3] ? `“${m[0].trim()}” is passive. Lead with the actor.` : `“${m[1]} ${m[2]}” may be passive. Consider an active verb.`;
    ctx.add('CLAR_PASSIVE', 'clarity', 'low', m.index, end(m), 'Passive voice', message, [],
      'Active voice usually makes responsibility and action clearer.', 0.7);
  }
}

/** Keeps the tense of the verb being replaced: "made a decision" becomes "decided", not "decide". */
function inflect(verb: string, lead: string): string {
  const l = lead.toLowerCase();
  if (['made', 'provided', 'gave', 'took', 'had', 'did', 'conducted', 'performed'].includes(l)) {
    if (verb === 'understand') return 'understood';
    if (verb === 'commit') return 'committed';
    if (verb.endsWith('e')) return `${verb}d`;
    if (verb.endsWith('y') && !'aeiou'.includes(verb[verb.length - 2])) return `${verb.slice(0, -1)}ied`;
    return `${verb}ed`;
  }
  if (['makes', 'provides', 'gives', 'takes', 'has', 'does', 'conducts', 'performs'].includes(l)) return thirdPerson(verb);
  if (['making', 'providing', 'giving', 'taking', 'having', 'doing'].includes(l)) {
    if (verb === 'commit') return 'committing';
    if (verb.endsWith('e') && !verb.endsWith('ee')) return `${verb.slice(0, -1)}ing`;
    return `${verb}ing`;
  }
  return verb;
}

function ruleNominalization(ctx: CheckContext): void {
  const verbs = '(make|makes|made|making|provide|provides|provided|providing|give|gives|gave|giving|take|takes|took|taking|have|has|had|having|do|does|did|doing|conduct|conducts|conducted|perform|performs|performed)';
  for (const m of each(ctx.text, `\\b${verbs}[ \\t]+(?:(?:an|a|the)[ \\t]+)?([A-Za-z]+)\\b`)) {
    const base = Object.prototype.hasOwnProperty.call(NOMINALIZATION_VERBS, m[2].toLowerCase()) ? NOMINALIZATION_VERBS[m[2].toLowerCase()] : null;
    if (!base) continue;
    const verb = applyCase(m[1], inflect(base, m[1]));
    ctx.add('CLAR_NOMINALIZATION', 'clarity', 'medium', m.index, end(m), 'Noun-heavy phrasing', `Consider the verb “${verb}” instead of “${m[0]}”.`,
      [verb], 'Turning nouns back into verbs often shortens the sentence.', 0.65);
  }
}

function ruleLongSentence(ctx: CheckContext): void {
  for (const s of ctx.sentences) {
    if (s.words.length > 32) {
      ctx.add('CLAR_LONG_SENTENCE', 'clarity', 'medium', s.start, s.end, 'Long sentence',
        `This sentence is ${s.words.length} words long. Consider splitting it.`, [], 'Aim for roughly 15–25 words per sentence.', 0.8);
    }
  }
}

function ruleLongParagraph(ctx: CheckContext): void {
  for (const p of ctx.paragraphs) {
    const n = count(p.text, '[A-Za-z]+', 'g');
    if (n > 150) {
      ctx.add('CLAR_LONG_PARAGRAPH', 'clarity', 'low', p.start, Math.min(p.start + 80, p.end), 'Long paragraph',
        `This paragraph is ${n} words. Consider breaking it up.`, [], 'Shorter paragraphs are easier to scan.', 0.7, ['document']);
    }
  }
}

function ruleExpletive(ctx: CheckContext): void {
  for (const m of each(ctx.text, '(^|[.!?]\\s+)(There|It)[ \\t]+(is|are|was|were)\\b')) {
    ctx.add('CLAR_EXPLETIVE', 'clarity', 'low', m.index + m[1].length, end(m), 'Delayed subject', `“${m[2]} ${m[3]}” delays the real subject.`, [],
      'Lead with the actor or the thing that matters.', 0.55);
  }
}

function ruleAdverbOveruse(ctx: CheckContext): void {
  const fine = new Set(['only', 'early', 'family', 'likely', 'friendly', 'reply', 'apply', 'supply', 'rely', 'ally']);
  for (const s of ctx.sentences) {
    const adverbs = s.words.filter((t) => t.text.toLowerCase().endsWith('ly') && t.text.length > 4 && !fine.has(t.text.toLowerCase()));
    if (adverbs.length >= 3) {
      ctx.add('CLAR_ADVERB', 'clarity', 'low', adverbs[0].start, adverbs[0].end, 'Adverb-heavy sentence',
        `This sentence uses ${adverbs.length} -ly adverbs. A stronger verb may say it better.`, [], 'Adverbs often prop up a weak verb.', 0.6);
    }
  }
}

function ruleRedundantAcronym(ctx: CheckContext): void {
  for (const [pattern, replacement] of REDUNDANT_ACRONYMS) {
    for (const m of each(ctx.text, pattern)) {
      ctx.add('CLAR_REDUNDANT', 'clarity', 'medium', m.index, end(m), 'Redundant acronym', `“${m[0]}” repeats what the acronym already means.`,
        [replacement], 'The acronym already includes the final word.', 0.9);
    }
  }
}

function ruleDoubleHedge(ctx: CheckContext): void {
  for (const m of each(ctx.text, '\\b(might|may|could|would)[ \\t]+(possibly|perhaps|maybe|potentially|conceivably)\\b')) {
    ctx.add('CLAR_DOUBLE_HEDGE', 'clarity', 'low', m.index, end(m), 'Double hedge', 'Two hedges weaken the claim.', [m[1]],
      'Choose one hedge, or state the claim directly.', 0.7);
  }
}

function ruleReadability(ctx: CheckContext): void {
  const metrics = readabilityRaw(ctx.text);
  if (metrics.grade_level > 15 && ctx.sentences.length) {
    let longest = ctx.sentences[0];
    for (const s of ctx.sentences) if (s.words.length > longest.words.length) longest = s;
    ctx.add('CLAR_READABILITY', 'clarity', 'low', longest.start, longest.end, 'Dense reading level',
      `The text reads at about grade ${pyRound(metrics.grade_level)}. Consider plainer words and shorter sentences.`, [],
      'Aim for grade 8–12 for general business writing.', 0.65);
  }
}

// ----------------------------------------------------------------------------------------------- engagement

function ruleRepeatedStarts(ctx: CheckContext): void {
  if (ctx.sentences.length < 3) return;
  const firsts = ctx.sentences.map((s) => s.words[0]?.text ?? '').filter(Boolean).map((w) => w.toLowerCase());
  for (let i = 2; i < firsts.length; i++) {
    if (firsts[i] && firsts[i] === firsts[i - 1] && firsts[i] === firsts[i - 2]) {
      const s = ctx.sentences[i];
      const word = s.words[0]?.text ?? '';
      ctx.add('ENG_REPEATED_START', 'engagement', 'low', s.start, s.start + word.length, 'Repetitive sentence opening',
        `Three sentences in a row start with “${word}”.`, [], 'Varied openings keep the reader moving.', 0.7);
      break;
    }
  }
}

function ruleOverused(ctx: CheckContext): void {
  const counts = new Map<string, Token[]>();
  for (const t of ctx.tokens) {
    if (t.kind !== 'word') continue;
    const low = t.text.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(OVERUSED, low)) counts.set(low, [...(counts.get(low) ?? []), t]);
  }
  for (const [low, hits] of counts) {
    if (hits.length < OVERUSED[low] + 1) continue;
    ctx.add('ENG_OVERUSED', 'engagement', 'low', hits[0].start, hits[0].end, 'Overused word',
      `“${hits[0].text}” appears ${hits.length} times. Consider a more specific word.`, [], 'Specific words carry more weight than filler intensifiers.', 0.6);
  }
}

function ruleCliches(ctx: CheckContext): void {
  for (const phrase of CLICHES) {
    for (const m of each(ctx.text, `\\b${esc(phrase)}\\b`)) {
      ctx.add('ENG_CLICHE', 'engagement', 'low', m.index, end(m), 'Cliché', `“${m[0]}” is a well-worn phrase.`, [], 'Fresh phrasing sounds more considered.', 0.75);
    }
  }
}

function ruleWeakVerbs(ctx: CheckContext): void {
  const words = ctx.tokens.filter((t) => t.kind === 'word');
  if (words.length < 40) return;
  const weakSet = new Set(WEAK_VERBS);
  const weak = words.filter((t) => weakSet.has(t.text.toLowerCase()));
  if (weak.length / words.length < 0.12) return;
  ctx.add('ENG_WEAK_VERBS', 'engagement', 'low', weak[0].start, weak[0].end, 'Weak verbs',
    `About ${pyRound((weak.length / words.length) * 100)}% of words are forms of “be”, “get”, “make”, or “do”.`, [],
    'Precise action verbs make writing more vivid.', 0.65, ['document']);
}

function ruleExclamation(ctx: CheckContext): void {
  const hits = [...each(ctx.text, '!', 'g')];
  if (hits.length <= Math.max(1, Math.floor(ctx.sentences.length / 5))) return;
  for (const m of hits.slice(1)) {
    ctx.add('ENG_EXCLAMATION', 'engagement', 'low', m.index, end(m), 'Exclamation mark', 'Multiple exclamation marks can feel shouty.', ['.'],
      'Let the sentence carry the emphasis.', 0.6);
  }
}

const CAPS_OK = new Set(['API', 'APIS', 'SDK', 'HTML', 'CSS', 'JSON', 'HTTP', 'HTTPS', 'URL', 'URLS', 'NASA', 'FBI', 'CIA', 'USA', 'UK', 'EU', 'CEO',
  'CTO', 'CFO', 'COO', 'ASAP', 'RSVP', 'FYI', 'FAQ', 'FAQS', 'TODO', 'NOTE', 'WARNING']);

function ruleAllCaps(ctx: CheckContext): void {
  for (const m of each(ctx.text, '\\b[A-Z]{4,}\\b', 'g')) {
    const word = m[0];
    if (CAPS_OK.has(word)) continue;
    if (ctx.spell.custom.has(word.toLowerCase())) continue; // in the personal dictionary: written that way on purpose
    ctx.add('ENG_ALL_CAPS', 'engagement', 'low', m.index, end(m), 'All caps', `“${word}” is in all caps inside running text.`,
      [word.slice(0, 1) + word.slice(1).toLowerCase()], 'All caps reads as shouting.', 0.7);
  }
}

function ruleHedges(ctx: CheckContext): void {
  for (const phrase of HEDGES) {
    for (const m of each(ctx.text, `\\b${esc(phrase)}\\b`)) {
      ctx.add('ENG_HEDGE', 'engagement', 'low', m.index, end(m), 'Hedge', `“${m[0]}” weakens the statement.`, [],
        'If you have evidence, state the claim directly.', 0.65);
    }
  }
}

function ruleSentenceVariety(ctx: CheckContext): void {
  if (ctx.sentences.length < 5) return;
  const lengths = ctx.sentences.map((s) => s.words.length);
  let sum = 0;
  for (const x of lengths) sum += x;
  const mean = sum / lengths.length;
  let sq = 0;
  for (const x of lengths) sq += (x - mean) ** 2;
  if ((sq / lengths.length) ** 0.5 < 3.5) {
    const s = ctx.sentences[0];
    ctx.add('ENG_SENTENCE_VARIETY', 'engagement', 'low', s.start, s.end, 'Uniform sentence length', 'Most sentences are about the same length.', [],
      'Mix short and long sentences for rhythm.', 0.6, ['document']);
  }
}

// ------------------------------------------------------------------------------------------------- delivery

function ruleInclusive(ctx: CheckContext): void {
  for (const [pattern, replacements, message] of INCLUSIVE) {
    for (const m of each(ctx.text, pattern)) {
      ctx.add('DEL_INCLUSIVE', 'delivery', 'medium', m.index, end(m), 'Inclusive language', message, replacements.map((r) => applyCase(m[0], r)),
        'Neutral, specific language includes more readers.', 0.8);
    }
  }
}

function ruleAbsolutes(ctx: CheckContext): void {
  for (const m of each(ctx.text, `\\b(${ABSOLUTES.join('|')})\\b`)) {
    // "must" is often a real requirement, and "all", "every", "none" are ordinary words.
    if (['must', 'all', 'every', 'none'].includes(m[1].toLowerCase())) continue;
    ctx.add('DEL_ABSOLUTE', 'delivery', 'low', m.index, end(m), 'Absolute claim', `“${m[1]}” leaves little room for nuance.`, [],
      'Soften the claim when the evidence is not absolute.', 0.5);
  }
}

function ruleApology(ctx: CheckContext): void {
  const patterns: [string, string][] = [
    ['\\bsorry to bother you\\b', 'Consider stating the request directly.'],
    ['\\bsorry for the delay\\b', 'Acknowledge briefly, then move to the update.'],
    ['\\bjust wanted to\\b', '“Just” minimizes the request unnecessarily.'],
    ['\\bI just\\b', '“Just” can weaken an otherwise clear statement.'],
    ['\\bapologies for\\b', 'Keep the apology short and specific.'],
  ];
  for (const [pattern, message] of patterns) {
    for (const m of each(ctx.text, pattern)) {
      ctx.add('DEL_APOLOGY', 'delivery', 'low', m.index, end(m), 'Over-apologizing', message, [], 'Direct, respectful phrasing often lands better.', 0.55);
    }
  }
}

function ruleFormality(ctx: CheckContext): void {
  const target = String(ctx.options.formality ?? 'neutral').toLowerCase();
  if (target === 'formal') {
    for (const [word, expanded] of Object.entries(FORMAL_CONTRACTIONS)) {
      for (const m of each(ctx.text, `\\b${esc(word)}\\b`, 'g')) {
        ctx.add('DEL_CONTRACTION', 'delivery', 'low', m.index, end(m), 'Contraction in formal writing', `Consider “${expanded}”.`, [expanded],
          'Expanded forms read as more formal.', 0.6);
      }
    }
  } else if (target === 'casual') {
    for (const [word, simpler] of Object.entries(CASUAL_WORDS)) {
      for (const m of each(ctx.text, `\\b${esc(word)}\\b`)) {
        ctx.add('DEL_CASUAL', 'delivery', 'low', m.index, end(m), 'Formal word in casual writing', `Consider “${simpler}”.`, [applyCase(m[0], simpler)],
          'Match the register to a relaxed audience.', 0.5);
      }
    }
  }
}

// --------------------------------------------------------------------------------------------------- runner

export const ALL_RULES: ((ctx: CheckContext) => void)[] = [
  ruleCapitalization, rulePunctuation, ruleUnmatchedBrackets, ruleSpelling, ruleRepeatedWord, ruleAAn, ruleSubjectVerb, ruleThereIs,
  ruleHomophones, ruleFixedPhrases, ruleComparatives, rulePlurals, ruleEveryday, ruleCommaSplice, ruleRunOn, ruleWordy, ruleJargon,
  rulePassive, ruleNominalization, ruleLongSentence, ruleLongParagraph, ruleExpletive, ruleAdverbOveruse, ruleRedundantAcronym,
  ruleDoubleHedge, ruleReadability, ruleRepeatedStarts, ruleOverused, ruleCliches, ruleWeakVerbs, ruleExclamation, ruleAllCaps,
  ruleHedges, ruleSentenceVariety, ruleInclusive, ruleAbsolutes, ruleApology, ruleFormality,
];

export function runRules(text: string, options: CheckOptions, spell: SpellEngine): Finding[] {
  const ctx = new CheckContext(text, options, spell);
  for (const rule of ALL_RULES) {
    try { rule(ctx); } catch { /* one broken rule must never take the whole check down */ }
  }
  if (options.extras) {
    try { refine(ctx); } catch { /* same promise for Drift's own additions */ }
  }
  let findings = dedupe(ctx.findings);
  if (options.categories?.length) {
    const allowed = new Set(options.categories.map((c) => String(c).toLowerCase()));
    findings = findings.filter((f) => allowed.has(f.category));
  }
  const floor = SEVERITY_RANK[String(options.min_severity ?? 'low').toLowerCase()];
  if (floor !== undefined) findings = findings.filter((f) => (SEVERITY_RANK[f.severity] ?? 0) >= floor);
  if (options.ignored_rules?.length) {
    const ignored = new Set(options.ignored_rules.map(String));
    findings = findings.filter((f) => !ignored.has(f.rule_id));
  }
  findings.sort((a, b) => a.start - b.start || (SEVERITY_RANK[b.severity] ?? 0) - (SEVERITY_RANK[a.severity] ?? 0)
    || (a.rule_id < b.rule_id ? -1 : a.rule_id > b.rule_id ? 1 : 0));
  return findings.slice(0, Math.trunc(options.max_findings || 200));
}

function dedupe(findings: Finding[]): Finding[] {
  const seen = new Set<string>();
  const seenSame = new Set<string>();
  const out: Finding[] = [];
  for (const f of findings) {
    const key = `${f.rule_id}|${f.start}|${f.end}`;
    if (seen.has(key)) continue;
    const same = `${f.start}|${f.end}|${JSON.stringify(f.replacements)}`;
    if (seenSame.has(same)) continue;
    seen.add(key);
    seenSame.add(same);
    out.push(f);
  }
  // A spelling hit and a word-choice hit on the same words: keep the word-choice one, it looked at the context.
  const bySpan = new Map<string, Finding[]>();
  for (const f of out) bySpan.set(`${f.start}|${f.end}`, [...(bySpan.get(`${f.start}|${f.end}`) ?? []), f]);
  const drop = new Set<Finding>();
  for (const group of bySpan.values()) {
    if (group.length > 1 && group.some((f) => f.rule_id.startsWith('GRAM_'))) {
      for (const f of group) if (f.rule_id === 'SPELL_MISSPELLED') drop.add(f);
    }
  }
  return out.filter((f) => !drop.has(f));
}
