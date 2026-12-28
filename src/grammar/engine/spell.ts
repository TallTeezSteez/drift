// Spelling: Wordly's spell.py on top of the same 160,000-word frequency list (from pyspellchecker, MIT).
// The word list arrives as { word: how often it is used }.
import { BRITISH_TO_US, BUILTIN_WORDS, CONTRACTIONS, SKIP_CAPS } from './lexicons';
import { WORD_SRC } from './tokenizer';

export interface SpellHit { word: string; start: number; end: number; suggestions: string[]; reason: 'missing apostrophe' | 'dialect' | 'unknown' }

const US_TO_BRITISH: Record<string, string> = Object.fromEntries(Object.entries(BRITISH_TO_US).map(([k, v]) => [v, k]));
const SKIP = new Set(SKIP_CAPS);
const CAMEL = /^[a-z]+[A-Z][A-Za-z0-9]*$|^[A-Z][a-z]+[A-Z][A-Za-z0-9]*$/;
const PUNCT = '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~';
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

export const isUpper = (s: string) => s.toUpperCase() === s && s.toLowerCase() !== s;

export function matchCase(original: string, candidate: string): string {
  if (isUpper(original) && original.length > 1) return candidate.toUpperCase();
  if (isUpper(original.slice(0, 1))) return candidate.slice(0, 1).toUpperCase() + candidate.slice(1);
  return candidate;
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length < b.length) [a, b] = [b, a];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur.push(Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + (a[i - 1] !== b[j - 1] ? 1 : 0)));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** Levenshtein distance, giving up (returns 3) as soon as it must be more than 2. */
function within2(a: string, b: string): number {
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > 2) return 3;
  let prev = new Array<number>(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;
  for (let i = 1; i <= la; i++) {
    const cur = new Array<number>(lb + 1);
    cur[0] = i;
    let best = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const v = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + (ca !== b.charCodeAt(j - 1) ? 1 : 0));
      cur[j] = v;
      if (v < best) best = v;
    }
    if (best > 2) return 3;
    prev = cur;
  }
  return prev[lb];
}

export class SpellEngine {
  /** Built-in extra words plus the personal dictionary, lower case. */
  custom = new Set<string>(BUILTIN_WORDS);
  private base: Map<string, number>;
  private letters: Set<string>;
  private longest = 0;
  private byLength: string[][] | null = null;
  private knownCache = new Map<string, boolean>();
  private suggestCache = new Map<string, string[]>();
  private user = new Set<string>();

  constructor(words: Record<string, number>) {
    this.base = new Map(Object.entries(words));
    this.letters = new Set();
    for (const w of this.base.keys()) {
      if (w.length > this.longest) this.longest = w.length;
      for (const ch of w) this.letters.add(ch);
    }
    this.refresh();
  }

  get size(): number {
    let extra = 0;
    for (const w of this.custom) if (!this.base.has(w)) extra++;
    return this.base.size + extra + this.custom.size;
  }

  /** The personal dictionary (replaces the last one). */
  setUserWords(words: string[]): void {
    const next = new Set(words.map((w) => w.trim().toLowerCase()).filter(Boolean));
    if (next.size === this.user.size && [...next].every((w) => this.user.has(w))) return;
    this.user = next;
    this.custom = new Set([...BUILTIN_WORDS, ...next]);
    this.refresh();
  }

  private refresh(): void {
    for (const w of this.custom) {
      if (w.length > this.longest) this.longest = w.length;
      for (const ch of w) this.letters.add(ch);
    }
    this.byLength = null;
    this.knownCache.clear();
    this.suggestCache.clear();
  }

  private has(w: string): boolean { return this.base.has(w) || this.custom.has(w); }
  /** How common a word is. Custom words count one extra use, like Wordly's load_words. */
  private freq(w: string): number { return (this.base.get(w) ?? 0) + (this.custom.has(w) ? 1 : 0); }

  private shouldCheck(w: string): boolean {
    if (w.length === 1 && PUNCT.includes(w)) return false;
    if (w.length > this.longest + 3) return false;
    const low = w.toLowerCase();
    if (low === 'nan' || low === 'inf' || low === 'infinity') return true;
    if (/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(w.trim()) && w.trim() !== '') return false;
    return true;
  }

  private variants(dialect: string): Record<string, string> {
    return dialect.toUpperCase().endsWith('US') ? BRITISH_TO_US : US_TO_BRITISH;
  }

  known(word: string, dialect = 'en-US'): boolean {
    const w = word.trim();
    if (!w) return true;
    const low = w.toLowerCase();
    const key = `${dialect}|${low}`;
    const hit = this.knownCache.get(key);
    if (hit !== undefined) return hit;
    const result = this.computeKnown(low, dialect);
    this.knownCache.set(key, result);
    return result;
  }

  private computeKnown(low: string, dialect: string): boolean {
    if (this.has(low)) return true;
    if (own(this.variants(dialect), low)) return true;
    // Possessives and simple endings of known words.
    for (const suffix of ["'s", '’s']) if (low.endsWith(suffix) && this.has(low.slice(0, -2))) return true;
    const endings: [string, string][] = [['ies', 'y'], ['es', ''], ['s', ''], ['ed', ''], ['ing', ''], ['er', ''], ['est', ''], ['ly', '']];
    for (const [suffix, repl] of endings) {
      if (low.endsWith(suffix) && low.length > suffix.length + 2) {
        const stem = low.slice(0, -suffix.length) + repl;
        if (this.has(stem)) return true;
        if (this.has(stem + 'e')) return true;
      }
    }
    if (low.includes('-')) return low.split('-').filter(Boolean).every((part) => this.has(part));
    return false;
  }

  /** Every string one edit away: a letter dropped, two swapped, one changed, one added. */
  private edits1(word: string): Set<string> {
    const out = new Set<string>();
    const n = word.length;
    for (let i = 0; i <= n; i++) {
      const L = word.slice(0, i), R = word.slice(i);
      if (R) out.add(L + R.slice(1));
      if (R.length > 1) out.add(L + R[1] + R[0] + R.slice(2));
      for (const c of this.letters) {
        if (R) out.add(L + c + R.slice(1));
        out.add(L + c + R);
      }
    }
    return out;
  }

  /** The most used real word one edit away (a letter dropped, added or changed, or two swapped), if it is used at least `min` times. */
  closeCommon(word: string, min: number): string | null {
    const low = word.toLowerCase();
    let best: string | null = null, top = min - 1;
    for (const e of this.edits1(low)) {
      const f = this.base.get(e) ?? 0;
      if (f > top && e !== low) { top = f; best = e; }
    }
    return best;
  }

  private lengthBuckets(): string[][] {
    if (this.byLength) return this.byLength;
    const buckets: string[][] = [];
    const add = (w: string) => { (buckets[w.length] ??= []).push(w); };
    for (const w of this.base.keys()) add(w);
    for (const w of this.custom) if (!this.base.has(w)) add(w);
    return (this.byLength = buckets);
  }

  /** Real words close to this one. Same answer as pyspellchecker's candidates(): one edit away, else two. */
  private candidates(low: string): string[] {
    if (!this.shouldCheck(low)) return [];
    const near: string[] = [];
    for (const e of this.edits1(low)) if (e !== low && this.has(e) && this.shouldCheck(e)) near.push(e);
    if (near.length) return near;
    const far: string[] = [];
    const buckets = this.lengthBuckets();
    for (let len = Math.max(1, low.length - 2); len <= low.length + 2; len++) {
      const bucket = buckets[len];
      if (!bucket) continue;
      for (const w of bucket) if (within2(low, w) === 2 && this.shouldCheck(w)) far.push(w);
    }
    return far;
  }

  suggest(word: string, limit = 4): string[] {
    const low = word.toLowerCase();
    const cached = this.suggestCache.get(low);
    let ranked: string[];
    if (cached) ranked = cached;
    else {
      const scored: [number, string][] = [];
      for (const cand of this.candidates(low)) {
        const dist = levenshtein(low, cand);
        if (dist > 2) continue;
        let score = dist * 10 - Math.min(this.freq(cand), 100000) / 20000.0;
        if (cand.slice(0, 1) === low.slice(0, 1)) score -= 1.2;
        if (Math.abs(cand.length - low.length) > 2) score += 2;
        scored.push([score, cand]);
      }
      scored.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
      ranked = scored.map((s) => s[1]);
      this.suggestCache.set(low, ranked);
    }
    return ranked.slice(0, limit).map((c) => matchCase(word, c));
  }

  dialectIssue(word: string, dialect: string): string | null {
    const v = this.variants(dialect);
    const low = word.toLowerCase();
    return own(v, low) ? v[low] : null;
  }

  checkText(text: string, dialect = 'en-US'): SpellHit[] {
    const hits: SpellHit[] = [];
    for (const m of text.matchAll(new RegExp(WORD_SRC, 'g'))) {
      const raw = m[0];
      const low = raw.toLowerCase();
      const start = m.index, end = m.index + raw.length;
      if (raw.length < 2 && low !== 'a' && low !== 'i') continue;
      if (SKIP.has(raw) || (isUpper(raw) && raw.length <= 5)) continue;
      if (CAMEL.test(raw)) continue;
      if (own(CONTRACTIONS, low)) {
        // A word in the personal dictionary is spelled that way on purpose ("wed", "lets").
        if (this.user.has(low)) continue;
        hits.push({ word: raw, start, end, suggestions: [CONTRACTIONS[low]], reason: 'missing apostrophe' });
        continue;
      }
      const variant = this.dialectIssue(raw, dialect);
      if (variant) { hits.push({ word: raw, start, end, suggestions: [variant], reason: 'dialect' }); continue; }
      if (this.known(raw, dialect)) continue;
      if (raw.includes('-') && raw.split('-').filter(Boolean).every((p) => this.known(p, dialect))) continue;
      hits.push({ word: raw, start, end, suggestions: this.suggest(raw), reason: 'unknown' });
    }
    return hits;
  }
}
