// Rewrites without a model: concise, formal, casual, confident, simplified, friendly, plus a corrected version.
// Same word lists and modes as Wordly's rewrite.py. What is different on purpose: Drift works one line of prose at a
// time and never touches code, links or markdown marks, and every rewrite comes back as small edits (not a whole new
// text), so formatting, line breaks and indents survive.
import { CASUALIZE, FILLERS, FORMALIZE, FORMAL_CONTRACTIONS, JARGON, REWRITE_HEDGES, SIMPLE_WORDS, WORDY } from './lexicons';
import { protectedRanges } from './rules';
import type { Alternative, Finding, TextEdit } from './types';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cap = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1);
const startsUpper = (s: string) => /^[A-Z]/.test(s);
const reCache = new Map<string, RegExp>();
const rx = (src: string, flags: string) => {
  const k = `${flags}/${src}`;
  let r = reCache.get(k);
  if (!r) reCache.set(k, (r = new RegExp(src, flags)));
  return r;
};

type Counted = [text: string, changes: number];

/**
 * Replaces every match. A replacement of "" removes the words and tidies up after itself: no double space, no space
 * left before a comma, and the next word takes the capital if the removed words opened a sentence.
 */
function sub(text: string, pattern: string, flags: string, repl: (m: RegExpMatchArray) => string): Counted {
  let out = '';
  let last = 0;
  let n = 0;
  let capNext = false;
  const push = (piece: string) => {
    if (capNext && piece) { piece = piece.replace(/^(\s*)([a-z])/, (_, s, c) => s + c.toUpperCase()); capNext = false; }
    out += piece;
  };
  for (const m of text.matchAll(rx(pattern, flags))) {
    if (m.index < last) continue;
    push(text.slice(last, m.index));
    const r = repl(m);
    n++;
    last = m.index + m[0].length;
    if (r) { push(r); continue; }
    const opensSentence = !out.trim() || /[.!?]\s*$/.test(out);
    if (opensSentence) {
      while (last < text.length && /[ \t]/.test(text[last])) last++;
      if (startsUpper(m[0])) capNext = true;
    } else if (/[ \t]$/.test(out)) {
      while (last < text.length && /[ \t]/.test(text[last])) last++;
      const rest = text.slice(last, last + 1);
      if ('.;:!?'.includes(rest) && rest) out = out.replace(/,?[ \t]+$/, ''); // "It works, really." -> "It works."
      else if (rest === ',' || rest === ')') out = out.replace(/[ \t]+$/, '');
    }
  }
  push(text.slice(last));
  return [out, n];
}

function applyWordy(text: string, jargon: boolean): Counted {
  let n = 0;
  for (const [pattern, replacements] of WORDY) {
    const r = replacements[0] ?? '';
    const [t, c] = sub(text, pattern, 'gi', (m) => (r && startsUpper(m[0]) ? cap(r) : r));
    text = t; n += c;
  }
  if (jargon) {
    for (const [pattern, replacements] of JARGON) {
      const [t, c] = sub(text, pattern, 'gi', (m) => (startsUpper(m[0]) ? cap(replacements[0]) : replacements[0]));
      text = t; n += c;
    }
  }
  return [text, n];
}

function stripAll(text: string, patterns: string[]): Counted {
  let n = 0;
  for (const p of patterns) {
    const [t, c] = sub(text, p, 'gi', () => '');
    text = t; n += c;
  }
  return [text, n];
}

function replaceMap(text: string, mapping: Record<string, string>): Counted {
  let n = 0;
  const keys = Object.keys(mapping).sort((a, b) => b.length - a.length);
  for (const src of keys) {
    const flags = ['I', "I'm", "I've", "I'd"].includes(src) ? 'g' : 'gi';
    const [t, c] = sub(text, `\\b${esc(src)}\\b`, flags, (m) => (startsUpper(m[0]) ? cap(mapping[src]) : mapping[src]));
    text = t; n += c;
  }
  return [text, n];
}

/** Sentences over 30 words are cut in two at a ", and", ";", ", but" or "because" near the middle. */
function splitLongSentences(text: string): Counted {
  let n = 0;
  const parts = text.split(/([.!?]\s+)/); // sentence, stop + space, sentence…
  const out: string[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    const stop = parts[i + 1] ?? '';
    const sentence = parts[i] + stop.slice(0, 1);
    const tail = stop.slice(1);
    const wordCount = (sentence.match(/[A-Za-z']+/g) ?? []).length;
    let done = sentence;
    if (wordCount > 30) {
      for (const pattern of [/,\s+and\s+/g, /;\s+/g, /,\s+but\s+/g, /\s+because\s+/g]) {
        const matches = [...sentence.matchAll(pattern)];
        if (!matches.length) continue;
        const mid = sentence.length / 2;
        let best = matches[0];
        for (const m of matches) if (Math.abs(m.index - mid) < Math.abs(best.index - mid)) best = m;
        if (!(0.25 * sentence.length < best.index && best.index < 0.8 * sentence.length)) continue;
        let left = sentence.slice(0, best.index).trimEnd();
        const right = sentence.slice(best.index + best[0].length).trimStart();
        if (!left || !right) continue;
        if (!/[.!?]$/.test(left)) left += '.';
        done = `${left} ${cap(right)}`;
        n++;
        break;
      }
    }
    out.push(done + tail);
  }
  return [out.join(''), n];
}

// ------------------------------------------------------------------------------------------------ word diff

const PIECE = /\s+|[A-Za-z0-9'’-]+|[^\sA-Za-z0-9]/g;

/** The smallest set of replacements that turns `a` into `b`, word by word. Offsets are positions in `a`. */
export function diffEdits(a: string, b: string): TextEdit[] {
  if (a === b) return [];
  const x = a.match(PIECE) ?? [];
  const y = b.match(PIECE) ?? [];
  let head = 0;
  while (head < x.length && head < y.length && x[head] === y[head]) head++;
  let tx = x.length, ty = y.length;
  while (tx > head && ty > head && x[tx - 1] === y[ty - 1]) { tx--; ty--; }
  const n = tx - head, m = ty - head;
  const offset = (k: number) => { let o = 0; for (let i = 0; i < k; i++) o += x[i].length; return o; };
  if (n * m > 400_000) return [{ start: offset(head), end: offset(tx), text: y.slice(head, ty).join('') }];
  // Longest common run of pieces in the middle part.
  const w = m + 1;
  const table = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i * w + j] = x[head + i] === y[head + j] ? table[(i + 1) * w + j + 1] + 1 : Math.max(table[(i + 1) * w + j], table[i * w + j + 1]);
    }
  }
  const edits: TextEdit[] = [];
  let i = 0, j = 0, pos = offset(head);
  let open = false;
  const cur = (): TextEdit => {
    if (!open) { edits.push({ start: pos, end: pos, text: '' }); open = true; }
    return edits[edits.length - 1];
  };
  while (i < n || j < m) {
    if (i < n && j < m && x[head + i] === y[head + j]) { open = false; pos += x[head + i].length; i++; j++; }
    else if (j < m && (i === n || table[i * w + j + 1] >= table[(i + 1) * w + j])) { cur().text += y[head + j]; j++; }
    else { const e = cur(); pos += x[head + i].length; e.end = pos; i++; }
  }
  return edits;
}

export function applyEdits(text: string, edits: TextEdit[]): string {
  let out = '';
  let last = 0;
  for (const e of [...edits].sort((p, q) => p.start - q.start)) {
    if (e.start < last) continue;
    out += text.slice(last, e.start) + e.text;
    last = e.end;
  }
  return out + text.slice(last);
}

/** The changes for showing: edits with only a space between them read better as one ("It is … that we" -> "We"). */
function diffList(text: string, edits: TextEdit[]): Alternative['diff'] {
  const groups: { start: number; end: number; after: string }[] = [];
  for (const e of [...edits].sort((a, b) => a.start - b.start)) {
    const last = groups[groups.length - 1];
    const gap = last ? text.slice(last.end, e.start) : '';
    if (last && /^[ \t]*$/.test(gap)) { last.after += gap + e.text; last.end = e.end; }
    else groups.push({ start: e.start, end: e.end, after: e.text });
  }
  return groups.map((g) => {
    const before = text.slice(g.start, g.end).trim();
    const after = g.after.replace(/[ \t]+/g, ' ').trim();
    return { op: !before ? 'insert' : !after ? 'delete' : 'replace', before, after } as Alternative['diff'][number];
  }).filter((d) => d.before || d.after);
}

// ------------------------------------------------------------------------------------------------- rewrites

/** The stretches of plain prose: one per line, with code, links and other protected parts cut out. */
function proseSegments(text: string, protect: [number, number][]): [number, number][] {
  const blocked = protectedRanges(text, protect).sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  const push = (a: number, b: number) => {
    while (a < b && /\s/.test(text[a])) a++;
    while (b > a && /\s/.test(text[b - 1])) b--;
    if (b > a) out.push([a, b]);
  };
  let k = 0;
  let lineStart = 0;
  while (lineStart <= text.length) {
    let lineEnd = text.indexOf('\n', lineStart);
    if (lineEnd < 0) lineEnd = text.length;
    let at = lineStart;
    while (k < blocked.length && blocked[k][1] <= at) k++;
    for (let q = k; q < blocked.length && blocked[q][0] < lineEnd; q++) {
      if (blocked[q][0] > at) push(at, Math.min(blocked[q][0], lineEnd));
      at = Math.max(at, Math.min(blocked[q][1], lineEnd));
    }
    if (at < lineEnd) push(at, lineEnd);
    lineStart = lineEnd + 1;
  }
  return out;
}

/** The first replacement of each correctness finding, skipping any that overlap. */
export function fixEdits(text: string, findings: Finding[]): TextEdit[] {
  const usable = findings.filter((f) => f.replacements.length && f.start < f.end && f.end <= text.length)
    .sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
  const out: TextEdit[] = [];
  let cursor = 0;
  for (const f of usable) {
    if (f.start < cursor) continue;
    out.push({ start: f.start, end: f.end, text: f.replacements[0] });
    cursor = f.end;
  }
  return out;
}

export function rewrite(text: string, modeIn: string, findings: Finding[] = [], protect: [number, number][] = []): Alternative[] {
  let mode = (modeIn || 'concise').toLowerCase();
  if (mode === 'simplified') mode = 'simplify';
  const segments = proseSegments(text, protect);
  const alternatives: Alternative[] = [];
  const add = (label: string, note: string, edits: TextEdit[], changes: number) => {
    if (!edits.length) return;
    alternatives.push({ label, text: applyEdits(text, edits), changes, note, diff: diffList(text, edits), edits });
  };
  /** Runs one rewrite over every line of prose and collects the edits. */
  const perSegment = (label: string, note: string, f: (s: string) => Counted, extra = 0) => {
    const edits: TextEdit[] = [];
    let changes = 0;
    for (const [a, b] of segments) {
      const core = text.slice(a, b);
      const [next, n] = f(core);
      changes += n;
      if (next !== core) for (const e of diffEdits(core, next)) edits.push({ start: a + e.start, end: a + e.end, text: e.text });
    }
    if (changes) add(label, note, edits, changes + extra);
  };

  const correctness = fixEdits(text, findings.filter((f) => f.category === 'correctness'));
  add('Corrected', 'Applied the safest grammar and spelling fixes.', correctness, correctness.length);

  if (['concise', 'tighten', 'clarity', 'simplify', 'all'].includes(mode)) {
    perSegment('Concise', 'Removed wordy phrases, fillers, and long clauses.', (s) => {
      const [a, n1] = applyWordy(s, mode === 'simplify' || mode === 'all');
      const [b, n2] = stripAll(a, FILLERS);
      const [c, n3] = splitLongSentences(b);
      return [c, n1 + n2 + n3];
    });
  }
  if (mode === 'formal' || mode === 'all') {
    perSegment('Formal', 'Expanded contractions and chose a more formal register.', (s) => {
      const [a, n1] = replaceMap(s, FORMAL_CONTRACTIONS);
      const [b, n2] = replaceMap(a, FORMALIZE);
      return [n1 + n2 ? b.replace(/!+/g, '.') : b, n1 + n2];
    }, 1);
  }
  if (mode === 'casual' || mode === 'all') {
    perSegment('Casual', 'Used contractions and plainer connectors.', (s) => {
      const [a, n1] = replaceMap(s, CASUALIZE);
      const [b, n2] = replaceMap(a, { therefore: 'so', however: 'but' });
      return [b, n1 + n2];
    });
  }
  if (mode === 'confident' || mode === 'all') {
    perSegment('Confident', 'Removed hedges so the claim reads directly.', (s) => stripAll(s, REWRITE_HEDGES));
  }
  if (mode === 'simplify' || mode === 'all') {
    perSegment('Simplified', 'Replaced complex words and split long sentences.', (s) => {
      const [a, n1] = replaceMap(s, SIMPLE_WORDS);
      const [b, n2] = splitLongSentences(a);
      return [b, n1 + n2];
    });
  }
  if (mode === 'friendly' || mode === 'all') {
    perSegment('Friendly', 'Softened direct requests with warmer phrasing.', (s) => {
      const [a, n1] = replaceMap(s, { 'I want': "I'd like", 'can you': 'could you', 'you must': 'please', 'I need': "I'd appreciate" });
      // "Send me the file" becomes a question, unless it already is one ("Could you send me…").
      let n2 = 0;
      const b = a.replace(/\bsend me\b/gi, (m: string, at: number) => {
        if (/\b(?:could|can|would|will) you\s+$|\bplease\s+$/i.test(a.slice(Math.max(0, at - 12), at))) return m;
        n2++;
        return startsUpper(m) ? 'Could you send me' : 'could you send me';
      });
      return [b, n1 + n2];
    });
  }

  // Same text twice: keep the first label.
  const seen = new Set<string>();
  return alternatives.filter((alt) => {
    const key = alt.text.trim();
    if (!key || key === text.trim() || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
