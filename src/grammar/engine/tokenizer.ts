// Splitting text into words, sentences and paragraphs (Wordly's tokenizer.py).
import { ABBREVIATIONS } from './lexicons';

export interface Token { text: string; start: number; end: number; kind: 'word' | 'number' | 'newline' | 'space' | 'punct' }
export interface Sentence { text: string; start: number; end: number; tokens: Token[]; words: Token[] }
export interface Paragraph { text: string; start: number; end: number; sentences: Sentence[] }

export const WORD_SRC = "[A-Za-z]+(?:['\\u2019-][A-Za-z]+)*";
const TOKEN_RE = new RegExp(`(${WORD_SRC})|(\\d+(?:[.,]\\d+)*)|(\\n)|([ \\t]+)|([^\\p{L}\\p{N}_\\s])`, 'gu');
const KINDS = ['word', 'number', 'newline', 'space', 'punct'] as const;
const ABBR = new Set(ABBREVIATIONS);

export const isSpace = (ch: string | undefined) => ch !== undefined && /\s/.test(ch);
const isAlnum = (ch: string) => /[\p{L}\p{N}]/u.test(ch);
const isDigit = (ch: string | undefined) => ch !== undefined && /\p{Nd}/u.test(ch);

export function tokenize(text: string): Token[] {
  const out: Token[] = [];
  for (const m of text.matchAll(TOKEN_RE)) {
    let kind: Token['kind'] = 'punct';
    for (let i = 0; i < 5; i++) if (m[i + 1] !== undefined) { kind = KINDS[i]; break; }
    out.push({ text: m[0], start: m.index, end: m.index + m[0].length, kind });
  }
  return out;
}

/** True when the period at dot ends a known abbreviation (Mr., e.g., p.m.), an initial, or sits inside a number. */
function isAbbreviation(text: string, dot: number): boolean {
  let start = dot - 1;
  while (start >= 0 && (isAlnum(text[start]) || text[start] === '.' || text[start] === '&')) start--;
  const word = text.slice(start + 1, dot).toLowerCase().replace(/^\.+|\.+$/g, '');
  if (!word) return false;
  if (ABBR.has(word)) return true;
  if (word.length === 1 && /\p{L}/u.test(word)) return true;
  if (dot > 0 && dot + 1 < text.length && isDigit(text[dot - 1]) && isDigit(text[dot + 1])) return true;
  return false;
}

/** The tokens that sit fully inside [start, end). Tokens are in order, so this is a binary search plus a walk. */
function tokensIn(tokens: Token[], start: number, end: number): Token[] {
  let lo = 0, hi = tokens.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (tokens[mid].start < start) lo = mid + 1; else hi = mid; }
  const out: Token[] = [];
  for (let i = lo; i < tokens.length && tokens[i].start < end; i++) if (tokens[i].end <= end) out.push(tokens[i]);
  return out;
}

const CLOSERS = '.!?"\'”’)]';

export function splitSentences(text: string, tokens?: Token[]): Sentence[] {
  const toks = tokens ?? tokenize(text);
  const raw: [number, number][] = [];
  let start = 0, i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i];
    if (ch === '.' || ch === '!' || ch === '?') {
      let j = i + 1;
      while (j < n && CLOSERS.includes(text[j])) j++;
      if (ch === '.' && isAbbreviation(text, i)) { i = j; continue; }
      if (j >= n || isSpace(text[j])) {
        let end = j;
        while (end < n && (text[end] === ' ' || text[end] === '\t')) end++;
        raw.push([start, end]);
        start = end;
        i = end;
        continue;
      }
      i = j;
      continue;
    }
    if (ch === '\n') {
      // A line break ends a sentence only when the line has text on it.
      const lineStart = text.lastIndexOf('\n', i - 1) + 1;
      if (i > lineStart && text.slice(lineStart, i).trim()) {
        raw.push([start, i + 1]);
        start = i + 1;
      }
      i++;
      continue;
    }
    i++;
  }
  if (start < n && text.slice(start).trim()) raw.push([start, n]);
  const out: Sentence[] = [];
  for (const [a, b] of raw) {
    const body = text.slice(a, b);
    const stripped = body.trim();
    if (!stripped) continue;
    const lead = body.length - body.trimStart().length;
    const trail = body.length - body.trimEnd().length;
    const s = a + lead, e = b - trail;
    const inside = tokensIn(toks, s, e);
    out.push({ text: stripped, start: s, end: e, tokens: inside, words: inside.filter((t) => t.kind === 'word') });
  }
  return out;
}

export function splitParagraphs(text: string): Paragraph[] {
  const out: Paragraph[] = [];
  let pos = 0;
  // Same pieces as Python's re.split(r"(\n\s*\n)", text): text, separator, text…
  const pieces: string[] = [];
  let last = 0;
  for (const m of text.matchAll(/\n\s*\n/g)) {
    pieces.push(text.slice(last, m.index), m[0]);
    last = m.index + m[0].length;
  }
  pieces.push(text.slice(last));
  for (const block of pieces) {
    if (!block) continue;
    if (block.trim()) {
      const lead = block.length - block.trimStart().length;
      const body = block.trim();
      out.push({ text: body, start: pos + lead, end: pos + lead + body.length, sentences: splitSentences(body) });
    }
    pos += block.length;
  }
  return out;
}

export function words(text: string): string[] {
  return text.match(new RegExp(WORD_SRC, 'g')) ?? [];
}
