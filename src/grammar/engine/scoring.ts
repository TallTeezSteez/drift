// Readability, the four category scores and the summary numbers (Wordly's scoring.py).
import { WORD_SRC, isSpace } from './tokenizer';
import { CATEGORIES, SEVERITY_WEIGHT, pyRound, pyRoundN, type Category, type Finding, type Readability, type ReadingLevels, type Stats } from './types';

const wordList = (text: string) => text.match(new RegExp(WORD_SRC, 'g')) ?? [];

function syllables(word: string): number {
  const w = word.toLowerCase().replace(/^['’]+|['’]+$/g, '');
  if (!w) return 0;
  if (/^\d+$/.test(w)) return Math.max(1, Math.floor(w.length / 3));
  let count = (w.match(/[aeiouy]+/g) ?? []).length;
  if (w.endsWith('e') && !w.endsWith('le') && !w.endsWith('ee') && !w.endsWith('ye') && count > 1) count--;
  if (w.endsWith('le') && w.length > 2 && !'aeiouy'.includes(w[w.length - 3])) count++;
  return Math.max(1, count);
}

/** Unrounded readability numbers (the rules use these). */
export function readabilityRaw(text: string): Readability {
  const words = wordList(text);
  const sentences = Math.max(1, (text.match(/[.!?]+(?:\s|$)|\n{2,}/g) ?? []).length);
  if (!words.length) return { flesch_reading_ease: 100, grade_level: 1, label: 'Very easy', avg_sentence_length: 0, avg_syllables_per_word: 0 };
  let syl = 0;
  for (const w of words) syl += syllables(w);
  const asl = words.length / sentences;
  const asw = syl / words.length;
  const ease = Math.max(0, Math.min(100, 206.835 - 1.015 * asl - 84.6 * asw));
  const grade = Math.max(1, Math.min(20, 0.39 * asl + 11.8 * asw - 15.59));
  const label = ease >= 90 ? 'Very easy' : ease >= 80 ? 'Easy' : ease >= 70 ? 'Fairly easy' : ease >= 60 ? 'Plain English'
    : ease >= 50 ? 'Fairly difficult' : ease >= 30 ? 'Difficult' : 'Very difficult';
  return { flesch_reading_ease: ease, grade_level: grade, label, avg_sentence_length: asl, avg_syllables_per_word: asw };
}

export function readabilityMetrics(text: string): Readability {
  const r = readabilityRaw(text);
  return {
    flesch_reading_ease: pyRoundN(r.flesch_reading_ease, 1),
    grade_level: pyRoundN(r.grade_level, 1),
    label: r.label,
    avg_sentence_length: pyRoundN(r.avg_sentence_length, 1),
    avg_syllables_per_word: pyRoundN(r.avg_syllables_per_word, 2),
  };
}

/** Reading level by five well-known formulas. They disagree a little on purpose (each counts something different), so the
 *  average is the number to show. Not part of Wordly; only used with the extras option. */
export function readingLevels(text: string): ReadingLevels {
  const words = wordList(text);
  const n = words.length;
  if (!n) return { flesch_kincaid: 1, gunning_fog: 1, smog: 1, coleman_liau: 1, ari: 1, average: 1 };
  const sentences = Math.max(1, (text.match(/[.!?]+(?:\s|$)|\n{2,}/g) ?? []).length);
  let syl = 0, hard = 0, letters = 0;
  for (const w of words) {
    const k = syllables(w);
    syl += k;
    if (k >= 3) hard++;
    letters += w.replace(/[^A-Za-z]/g, '').length;
  }
  const clamp = (x: number) => Math.round(Math.max(1, Math.min(20, x)) * 10) / 10;
  const asl = n / sentences;
  const out = {
    flesch_kincaid: clamp(0.39 * asl + 11.8 * (syl / n) - 15.59),
    gunning_fog: clamp(0.4 * (asl + (100 * hard) / n)),
    smog: clamp(1.043 * Math.sqrt((hard * 30) / sentences) + 3.1291),
    coleman_liau: clamp(0.0588 * ((letters / n) * 100) - 0.296 * ((sentences / n) * 100) - 15.8),
    ari: clamp(4.71 * (letters / n) + 0.5 * asl - 21.43),
  };
  return { ...out, average: clamp((out.flesch_kincaid + out.gunning_fog + out.smog + out.coleman_liau + out.ari) / 5) };
}

/** Python's re.split(r"(?<=[.!?])\s+", text), and with paragraphs=true also splitting on blank lines. */
export function splitAfterStops(text: string, paragraphs = false): string[] {
  const out: string[] = [];
  let last = 0, i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i];
    if (i > 0 && isSpace(ch) && '.!?'.includes(text[i - 1])) {
      let j = i;
      while (j < n && isSpace(text[j])) j++;
      out.push(text.slice(last, i));
      last = i = j;
      continue;
    }
    if (paragraphs && ch === '\n' && text[i + 1] === '\n') {
      let j = i;
      while (j < n && text[j] === '\n') j++;
      out.push(text.slice(last, i));
      last = i = j;
      continue;
    }
    i++;
  }
  out.push(text.slice(last));
  return out;
}

const grade = (score: number) => (score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 70 ? 'C' : score >= 60 ? 'D' : 'F');

export function buildStats(text: string, findings: Finding[], paragraphs: number): Stats {
  const words = wordList(text);
  const wordCount = words.length;
  const sentences = Math.max(1, splitAfterStops(text, true).filter((s) => s.trim()).length);
  const unique = new Set(words.map((w) => w.toLowerCase())).size;
  const counts = { correctness: 0, clarity: 0, engagement: 0, delivery: 0 } as Record<Category, number>;
  const weights = { correctness: 0, clarity: 0, engagement: 0, delivery: 0 } as Record<Category, number>;
  for (const f of findings) {
    counts[f.category] = (counts[f.category] ?? 0) + 1;
    weights[f.category] = (weights[f.category] ?? 0) + (SEVERITY_WEIGHT[f.severity] ?? 1);
  }
  let longSentences = 0;
  for (const s of splitAfterStops(text)) if (wordList(s).length > 30) longSentences++;

  const factors: Record<Category, number> = { correctness: 3.0, clarity: 2.2, engagement: 1.6, delivery: 1.2 };
  const scores = {} as Record<Category, number>;
  for (const c of CATEGORIES) {
    const rate = (weights[c] / Math.max(wordCount, 75)) * 100;
    const penalty = Math.min(80.0, rate * factors[c]);
    scores[c] = c === 'delivery' && counts[c] === 0 ? 100 : pyRound(Math.max(15, 100 - penalty));
  }
  const overall = pyRound(scores.correctness * 0.45 + scores.clarity * 0.22 + scores.engagement * 0.18 + scores.delivery * 0.15);
  return {
    words: wordCount,
    sentences,
    paragraphs,
    characters: [...text].length,
    characters_no_spaces: [...text.replace(/\s/g, '')].length,
    unique_words: unique,
    reading_time_seconds: wordCount ? Math.max(1, pyRound((wordCount / 200) * 60)) : 0,
    avg_sentence_length: sentences ? pyRoundN(wordCount / sentences, 1) : 0,
    long_sentences: longSentences,
    counts,
    scores,
    overall,
    grade: grade(overall),
  };
}
