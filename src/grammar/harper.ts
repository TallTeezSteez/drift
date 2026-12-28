// Harper: a second, open-source grammar engine (Automattic/harper, Apache-2.0) with about 900 more checks, as an
// optional deeper pass. It is a WebAssembly module (20 MB), so it is fetched and started only when
// Settings > Grammar > "Deeper check (Harper)" is on, and it lives in the Grammar worker next to Wordly's engine.
// Like Wordly it runs on this computer only. Spelling stays with Wordly (it knows the personal dictionary, the word
// packs and names); Harper adds grammar findings where Wordly found nothing.
import type { Category, Finding, Severity } from './engine';

export type HarperState = 'off' | 'loading' | 'ready' | 'error';
type Linter = import('harper.js').LocalLinter;

/** Harper rules Drift leaves off: Wordly already covers them, or they nag in everyday notes. */
const OFF = ['SpellCheck', 'SentenceCapitalization', 'UseTitleCase', 'LongSentences', 'Spaces', 'NoFrenchSpaces', 'OxfordComma', 'NoOxfordComma',
  'UseEllipsisCharacter', 'EllipsisLength', 'Dashes', 'NumericRangeEnDash', 'UnclosedQuotes', 'FootInchMinuteSecondSymbols', 'SplitWords',
  'SpelledNumbers', 'ExpandTimeShorthands', 'ExpandMemoryShorthands', 'CapitalizePersonalPronouns', 'RepeatedWords', 'AvoidCurses',
  // Wordly's a / an knows acronyms are read by letter ("an HVAC unit"); Harper's does not.
  'AnA',
  // Wrong too often on a sweep of real documents ("plugin" -> "plug in", "word lists" -> "wordlists", "a relay on" -> "rely on").
  'OrthographicConsistency', 'CompoundNouns', 'OpenCompounds', 'PhrasalVerbAsCompoundNoun', 'DisjointPrefixes', 'GoogleNames', 'TransposedSpace',
  'MassNouns', 'MissingPreposition', 'MissingDeterminer', 'RelayOnForRely', 'MergeWords'];

/** Harper's kinds of findings, in Drift's four groups. */
const KIND: Record<string, [Category, Severity]> = {
  Spelling: ['correctness', 'high'], Typo: ['correctness', 'high'], Grammar: ['correctness', 'high'], Agreement: ['correctness', 'high'],
  BoundaryError: ['correctness', 'high'], Malapropism: ['correctness', 'high'], Eggcorn: ['correctness', 'high'], Capitalization: ['correctness', 'medium'],
  Punctuation: ['correctness', 'medium'], Usage: ['correctness', 'medium'], WordOrder: ['correctness', 'medium'], Nonstandard: ['correctness', 'medium'],
  Miscellaneous: ['correctness', 'medium'], Repetition: ['correctness', 'medium'], Formatting: ['correctness', 'low'],
  Redundancy: ['clarity', 'medium'], WordChoice: ['clarity', 'medium'], Readability: ['clarity', 'low'],
  Style: ['engagement', 'low'], Enhancement: ['engagement', 'low'], Regionalism: ['delivery', 'low'],
};
/** Style advice: only shown when "How much to flag" is Everything. */
const PICKY = new Set(['Style', 'Enhancement', 'Readability', 'Regionalism']);

let linter: Promise<Linter> | null = null;
let state: HarperState = 'off';
let words: string[] = [];
let wordsSent = '';
let dialect = '';
let notes: Record<string, string> = {};

export const harperState = (): HarperState => state;

/** Starts loading Harper (once). `done` is called when it is ready, or when it could not start. */
export function startHarper(done: () => void, binaryUrl?: string): void {
  if (linter) return;
  state = 'loading';
  linter = (async () => {
    const { LocalLinter, createBinaryModuleFromUrl } = await import('harper.js');
    // The "slim" build (no Typst support) is one file; the full build would fetch two.
    const url = binaryUrl ?? new URL('../../node_modules/harper.js/dist/harper_wasm_slim_bg.wasm', import.meta.url).href;
    const l = new LocalLinter({ binary: createBinaryModuleFromUrl(url, 'slim') });
    await l.setup();
    const config = await l.getDefaultLintConfig();
    for (const rule of OFF) if (rule in config) config[rule] = false;
    await l.setLintConfig(config);
    notes = await l.getLintDescriptions();
    return l;
  })();
  linter.then(() => { state = 'ready'; done(); }, () => { state = 'error'; done(); });
}

/** The personal dictionary and word packs, so Harper's word-based rules know them too. */
export function setHarperWords(list: string[]): void { words = list; }

/** `like this` in Harper's messages becomes “like this”. */
const tidy = (s: string) => s.replace(/`([^`]+)`/g, '“$1”');
const title = (kind: string) => kind.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase()).replace(/ ([A-Z])/g, (_, c: string) => ` ${c.toLowerCase()}`);

/** Everything Harper finds in this text, as Drift findings. Resolves to [] while Harper is not ready. */
export async function harperLint(text: string, markdown: boolean, wantDialect: string, picky: boolean): Promise<Finding[]> {
  if (state !== 'ready' || !linter) return [];
  const l = await linter;
  if (wantDialect !== dialect) {
    const { Dialect } = await import('harper.js');
    await l.setDialect(wantDialect.toUpperCase().endsWith('GB') ? Dialect.British : Dialect.American);
    dialect = wantDialect;
  }
  const key = words.join('\n');
  if (key !== wordsSent) {
    await l.clearWords();
    if (words.length) await l.importWords(words);
    wordsSent = key;
  }
  const { SuggestionKind } = await import('harper.js');
  const groups = await l.organizedLints(text, { language: markdown ? 'markdown' : 'plaintext' });
  const out: Finding[] = [];
  for (const [rule, lints] of Object.entries(groups)) {
    for (const lint of lints) {
      try {
        const span = lint.span();
        const kind = lint.lint_kind();
        const [category, severity] = KIND[kind] ?? ['correctness', 'medium'];
        if (span.end <= span.start || span.end > text.length || (PICKY.has(kind) && !picky)) continue;
        const found = text.slice(span.start, span.end);
        const fixes: string[] = [];
        for (const s of lint.suggestions()) {
          const t = s.get_replacement_text();
          const fix = s.kind() === SuggestionKind.Remove ? '' : s.kind() === SuggestionKind.InsertAfter ? found + t : t;
          if (fix !== found && !fixes.includes(fix) && fixes.length < 3) fixes.push(fix);
          s.free();
        }
        out.push({
          rule_id: `HARPER_${rule}`, category, severity, start: span.start, end: span.end, title: title(kind), message: tidy(lint.message()),
          replacements: fixes, explanation: notes[rule] ? tidy(notes[rule]) : '', confidence: 0.8, tags: ['harper'],
        });
      } finally { lint.free(); }
    }
  }
  return out;
}

/** Which of Harper's findings to add to Wordly's: allowed kinds, not ignored, outside protected text, and not on top of
 *  something Wordly already found (Wordly looked at the dictionary and the markdown, so it goes first). */
export function pickHarper(extra: Finding[], base: Finding[], opts: { categories?: string[]; ignored: string[]; protect: [number, number][] }): Finding[] {
  const kinds = opts.categories?.length ? new Set(opts.categories) : null;
  const ignored = new Set(opts.ignored);
  const blockers = base.filter((f) => f.category === 'correctness' || f.end - f.start < 40);
  const seen = new Set<string>();
  return extra.filter((h) => {
    if ((kinds && !kinds.has(h.category)) || ignored.has(h.rule_id)) return false;
    if (opts.protect.some(([a, b]) => h.start < b && h.end > a)) return false;
    if (blockers.some((f) => h.start < f.end && h.end > f.start)) return false;
    const k = `${h.start}|${h.end}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
