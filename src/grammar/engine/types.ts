// Value types for the Grammar engine (Wordly, rebuilt for Drift). Field names match Wordly's own results
// (rule_id, flesch_reading_ease…) so the two can be compared side by side.

export type Category = 'correctness' | 'clarity' | 'engagement' | 'delivery';
export type Severity = 'low' | 'medium' | 'high' | 'critical';

export const SEVERITY_WEIGHT: Record<string, number> = { critical: 5, high: 3, medium: 2, low: 1 };
export const SEVERITY_RANK: Record<string, number> = { low: 0, medium: 1, high: 2, critical: 3 };
export const CATEGORIES: Category[] = ['correctness', 'clarity', 'engagement', 'delivery'];

export interface Finding {
  rule_id: string;
  category: Category;
  severity: Severity;
  /** Where it is in the text (start included, end not). */
  start: number;
  end: number;
  title: string;
  message: string;
  replacements: string[];
  explanation: string;
  confidence: number;
  tags: string[];
}

export interface ToneScore { label: string; score: number; evidence: string[] }

export interface Readability {
  flesch_reading_ease: number;
  grade_level: number;
  label: string;
  avg_sentence_length: number;
  avg_syllables_per_word: number;
}

export interface Stats {
  words: number;
  sentences: number;
  paragraphs: number;
  characters: number;
  characters_no_spaces: number;
  unique_words: number;
  reading_time_seconds: number;
  avg_sentence_length: number;
  long_sentences: number;
  counts: Record<Category, number>;
  scores: Record<Category, number>;
  overall: number;
  grade: string;
}

export interface CheckResult {
  text: string;
  findings: Finding[];
  stats: Stats;
  tone: ToneScore[];
  readability: Readability;
  levels?: ReadingLevels;
  elapsed_ms: number;
  engine: { name: string; version: string; dictionary_words: number; rules: number; local: true };
}

export type Dialect = 'en-US' | 'en-GB';
export type Formality = 'neutral' | 'formal' | 'casual';

export interface CheckOptions {
  dialect?: Dialect | string;
  categories?: string[];
  min_severity?: string;
  max_findings?: number;
  formality?: Formality | string;
  ignored_rules?: string[];
  /** Extra stretches of text to leave alone (markdown code, links, front matter…), as [start, end] pairs. */
  protect?: [number, number][];
  /** Places where a small first letter is fine (the start of a list item in a note). */
  soft_starts?: number[];
  /** Drift's own corrections, extra checks and bigger phrase lists on top of Wordly's rules (extras.ts). Off = Wordly as it was. */
  extras?: boolean;
  /** With extras: a capitalized word the dictionary doesn't know is taken as a name and left alone. False flags them all. */
  names?: boolean;
}

/** Reading level by five formulas (US school grades), and their average. Only with the extras option. */
export interface ReadingLevels { flesch_kincaid: number; gunning_fog: number; smog: number; coleman_liau: number; ari: number; average: number }

export type RewriteMode = 'concise' | 'formal' | 'casual' | 'confident' | 'simplify' | 'simplified' | 'friendly' | 'all';

export interface TextEdit { start: number; end: number; text: string }

export interface Alternative {
  label: string;
  text: string;
  changes: number;
  note: string;
  /** Word-level changes, for showing what moved. */
  diff: { op: 'replace' | 'delete' | 'insert'; before: string; after: string }[];
  /** The same changes as small replacements in the original text, so formatting around them survives. */
  edits: TextEdit[];
}

export interface RewriteResult { source: string; mode: string; alternatives: Alternative[] }

// Python-compatible rounding (Wordly rounds halves to the even number).
export function pyRound(x: number): number {
  const fl = Math.floor(x);
  const diff = x - fl;
  if (diff === 0.5) return fl % 2 === 0 ? fl : fl + 1;
  return Math.round(x);
}
export function pyRoundN(x: number, n: number): number {
  const p = 10 ** n;
  // An exact halfway case only happens for binary-friendly fractions (x.25, x.125…).
  if (Number.isInteger(x * 2 ** (n + 1))) {
    const lower = Math.floor(x * p);
    if (x * p - lower === 0.5) return (lower % 2 === 0 ? lower : lower + 1) / p;
  }
  return Number(x.toFixed(n));
}
