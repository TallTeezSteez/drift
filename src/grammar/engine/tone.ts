// Tone labels from plain word lists (Wordly's tone.py). No model: every label comes with the words that earned it.
import { TONE_LEXICON } from './lexicons';
import { pyRound, type Finding, type ToneScore } from './types';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const CUES: [string, [string, RegExp][]][] = Object.entries(TONE_LEXICON).map(([label, cues]) => [
  label, cues.map((cue) => [cue, new RegExp(`\\b${esc(cue)}\\b`, 'g')] as [string, RegExp]),
]);
const CONTRACTIONS = /\b(?:can't|won't|don't|isn't|aren't|didn't|doesn't|it's|we're|they're|you're|I'm|I've|we've)\b/gi;
const HEDGES = /\b(?:i think|i believe|maybe|perhaps|sort of|kind of|somewhat|possibly|arguably)\b/gi;
const count = (text: string, re: RegExp) => (text.match(re) ?? []).length;
const top5 = (list: string[]) => [...new Set(list)].sort().slice(0, 5);

export function analyzeTone(text: string, findings: Finding[]): ToneScore[] {
  const low = text.toLowerCase();
  const words = low.match(/[A-Za-z']+/g) ?? [];
  const wordCount = Math.max(1, words.length);
  const scores: ToneScore[] = [];
  for (const [label, cues] of CUES) {
    const hits: string[] = [];
    let total = 0;
    for (const [cue, re] of cues) {
      const n = count(low, re);
      if (n) { total += n; hits.push(cue); }
    }
    if (!total) continue;
    const rate = (total / wordCount) * 100;
    scores.push({ label, score: pyRound(30 + Math.min(60, rate * 9)), evidence: top5(hits) });
  }

  // Signals from how it is written, not which words.
  const contractions = count(text, CONTRACTIONS);
  const hedges = count(text, HEDGES);
  const exclamations = text.split('!').length - 1;
  if (contractions >= Math.max(1, Math.floor(wordCount / 80))) scores.push({ label: 'Casual', score: Math.min(95, 40 + contractions * 6), evidence: ['contractions'] });
  if (hedges === 0 && wordCount > 25) scores.push({ label: 'Confident', score: Math.min(95, 55 + Math.floor(words.length / 40)), evidence: ['no hedges'] });
  if (exclamations >= 2) scores.push({ label: 'Friendly', score: Math.min(90, 45 + exclamations * 8), evidence: ['exclamation marks'] });
  const formal = findings.filter((f) => f.rule_id === 'DEL_CONTRACTION' || f.rule_id === 'DEL_CASUAL').length;
  if (formal) scores.push({ label: 'Formal', score: Math.min(90, 45 + formal * 8), evidence: ['register notes'] });

  const merged = new Map<string, ToneScore>();
  for (const s of scores) {
    const old = merged.get(s.label);
    merged.set(s.label, old ? { label: s.label, score: Math.max(old.score, s.score), evidence: top5([...old.evidence, ...s.evidence]) } : s);
  }
  // Highest first; equal scores keep the order they were found in.
  const ordered = [...merged.values()].sort((a, b) => b.score - a.score);
  if (!ordered.length) return [{ label: 'Neutral', score: 50, evidence: ['no strong tone cues'] }];
  const top = ordered.slice(0, 3);
  if (top[0].score < 40) return [{ label: 'Neutral', score: 50, evidence: ['balanced wording'] }];
  return top;
}
