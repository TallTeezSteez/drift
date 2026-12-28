// The Grammar engine's front door (Wordly's engine.py). Plain TypeScript with no imports from the app, so it runs
// in a background worker and in the tests. Nothing here talks to the network.
import { rewrite } from './rewrite';
import { ALL_RULES, runRules } from './rules';
import { buildStats, readabilityMetrics, readingLevels } from './scoring';
import { SpellEngine } from './spell';
import { analyzeTone } from './tone';
import { SEVERITY_RANK, type CheckOptions, type CheckResult, type Finding, type RewriteResult } from './types';

export const VERSION = '1.0.0';
export * from './types';
export { postprocessTranscript } from './voice';
export { applyEdits } from './rewrite';
export { protectedRanges } from './rules';

/** A result with more findings added (from a second engine): put in order, and the scores and tone worked out again. */
export function withFindings(result: CheckResult, extra: Finding[], max = 200): CheckResult {
  if (!extra.length) return result;
  const findings = [...result.findings, ...extra]
    .sort((a, b) => a.start - b.start || (SEVERITY_RANK[b.severity] ?? 0) - (SEVERITY_RANK[a.severity] ?? 0) || (a.rule_id < b.rule_id ? -1 : a.rule_id > b.rule_id ? 1 : 0))
    .slice(0, Math.trunc(max || 200));
  return { ...result, findings, tone: analyzeTone(result.text, findings), stats: buildStats(result.text, findings, result.stats.paragraphs) };
}

export class GrammarEngine {
  readonly spell: SpellEngine;
  private ignored: string[] = [];

  /** words: the frequency list ({ word: count }) from src/grammar/en.json.gz. */
  constructor(words: Record<string, number>) {
    this.spell = new SpellEngine(words);
  }

  /** The personal dictionary and the ignored rules (from .drift/grammar.json). */
  setUser(words: string[], ignoredRules: string[]): void {
    this.spell.setUserWords(words);
    this.ignored = [...ignoredRules].sort();
  }

  check(textIn: string, options: CheckOptions = {}): CheckResult {
    const started = performance.now();
    const text = textIn || '';
    const merged: CheckOptions = { ...options, ignored_rules: [...new Set([...(options.ignored_rules ?? []), ...this.ignored])] };
    const findings = runRules(text, merged, this.spell);
    const tone = analyzeTone(text, findings);
    const stats = buildStats(text, findings, Math.max(1, text.split('\n\n').filter((p) => p.trim()).length));
    return {
      text, findings, stats, tone,
      readability: readabilityMetrics(text),
      ...(merged.extras ? { levels: readingLevels(text) } : {}),
      elapsed_ms: Math.round((performance.now() - started) * 10) / 10,
      engine: { name: 'wordly', version: VERSION, dictionary_words: this.spell.size, rules: ALL_RULES.length, local: true },
    };
  }

  rewrite(text: string, mode = 'concise', options: CheckOptions = {}): RewriteResult {
    const result = this.check(text, options);
    return { source: text, mode, alternatives: rewrite(text, mode, result.findings, options.protect) };
  }
}
