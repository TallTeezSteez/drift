// Read aloud, the pure parts: a page's words without its markdown symbols, and those words cut into sentences.
// No app imports, no DOM: `npm run test:read` runs these in Node.
//
// Everything keeps its place: `speakable` returns the words plus `runs`, which say where each stretch of them sits in the
// source text, so a sentence can later be found again in the editor (step 2: highlight, click to jump).

/** A stretch of the spoken text copied from the source: plain[p .. p+n) came from source[s .. s+n). */
export interface Run { p: number; s: number; n: number }
export interface Speakable { text: string; runs: Run[] }
/** A sentence: text.slice(start, end) of the spoken text. */
export interface Sentence { start: number; end: number; text: string }

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const HR = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const TABLE_RULE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const ONLY_PICTURE = /^\s*!(\[\[[^\]]*\]\]|\[[^\]]*\]\([^)]*\))\s*$/;
/** Line marks we don't say: heading #, quote >, list - * + 1., to-do [ ], callout [!note]. */
const LEAD = /^(\s*(?:>\s?)*)(#{1,6}\s+|[-*+]\s+(?:\[[ xX/-]\]\s+)?|\d{1,9}[.)]\s+(?:\[[ xX/-]\]\s+)?)?(\[![\w-]+\][+-]?\s*)?/;

class Out {
  text = '';
  runs: Run[] = [];
  /** Copies source[s .. s+t.length) (t is that text). */
  copy(t: string, s: number) {
    if (!t) return;
    const last = this.runs[this.runs.length - 1];
    if (last && last.p + last.n === this.text.length && last.s + last.n === s) last.n += t.length;
    else this.runs.push({ p: this.text.length, s, n: t.length });
    this.text += t;
  }
  /** Words that aren't in the source (a pause, a full stop after a heading); they point at source position s. */
  add(t: string, s: number) {
    if (!t) return;
    this.runs.push({ p: this.text.length, s, n: 0 });
    this.text += t;
  }
  ends(re: RegExp) { return re.test(this.text); }
}

/** Where a spot in the spoken text came from in the source (for step 2's highlight and jump). */
export function srcAt(sp: Speakable, p: number): number {
  const r = sp.runs;
  let lo = 0, hi = r.length - 1, best = 0;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (r[m].p <= p) { best = m; lo = m + 1; } else hi = m - 1;
  }
  const run = r[best];
  if (!run) return 0;
  return run.s + Math.min(Math.max(0, p - run.p), run.n);
}

/** The words of one line, without inline marks: links say their words, pictures and web addresses say nothing. */
function inline(line: string, at: number, out: Out) {
  let i = 0, plain = '', from = 0;
  const flush = () => { out.copy(plain, at + from); plain = ''; };
  const skip = (to: number) => { flush(); i = to; from = i; };
  const keep = (t: string, s: number) => { flush(); out.copy(t, at + s); from = i; };
  const word = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);
  while (i < line.length) {
    const c = line[i], rest = line.slice(i);
    let m: RegExpExecArray | null;
    if (c === '!' && (m = /^!\[\[[^\]]*\]\]/.exec(rest) ?? /^!\[[^\]]*\]\([^)]*\)/.exec(rest))) { skip(i + m[0].length); continue; }
    if (c === '[' && (m = /^\[\[([^\]|#]*)(#[^\]|]*)?(?:\|([^\]]*))?\]\]/.exec(rest))) {
      const end = i + m[0].length;
      if (m[3] !== undefined) { const s = i + m[0].indexOf('|') + 1; i = end; keep(m[3], s); }
      else { const name = m[1].split('/').pop() ?? ''; const s = i + 2 + m[1].length - name.length; i = end; keep(name.replace(/\.(md|txt|ddoc)$/i, ''), s); }
      continue;
    }
    if (c === '[' && (m = /^\[\^[^\]]*\]/.exec(rest))) { skip(i + m[0].length); continue; } // footnote mark
    if (c === '[' && (m = /^\[([^\]]*)\]\(([^)]*)\)/.exec(rest))) { const end = i + m[0].length; i = end; keep(m[1], end - m[0].length + 1); continue; }
    if (c === '[' || c === ']') { skip(i + 1); continue; } // half a link (picked text can cut one)
    if (c === '<' && (m = /^<(https?:\/\/[^>\s]+|[^>\s@]+@[^>\s]+|\/?[a-zA-Z][^>]*|!--.*?--)>/.exec(rest))) { skip(i + m[0].length); continue; }
    if ((c === 'h' || c === 'w') && !word(line[i - 1]) && (m = /^(https?:\/\/|www\.)[^\s<>()]+/.exec(rest))) { skip(i + m[0].length); continue; }
    if (c === '`') { const n = /^`+/.exec(rest)![0].length; const close = line.indexOf('`'.repeat(n), i + n); if (close > 0) { const s = i + n; const t = line.slice(s, close); i = close + n; keep(t, s); continue; } }
    if (c === '$' && (m = /^\$[^$\s][^$]*\$/.exec(rest))) { skip(i + m[0].length); continue; } // math
    if ((c === '*' || c === '~' || c === '=') && (m = /^(\*+|~~|==)/.exec(rest))) { skip(i + m[0].length); continue; }
    if (c === '_' && (m = /^_+/.exec(rest)) && !(word(line[i - 1]) && word(line[i + m[0].length]))) { skip(i + m[0].length); continue; }
    if (c === '#' && !word(line[i - 1]) && /^#[\p{L}\p{N}_/-]/u.test(rest)) { skip(i + 1); continue; } // #tag says the word
    if (c === '\\' && i + 1 < line.length && /[\\`*_{}[\]()#+\-.!|~=<>]/.test(line[i + 1])) { flush(); from = i + 1; i += 2; continue; }
    if (c === '|') { flush(); out.add(', ', at + i); i++; from = i; continue; } // table cells
    i++;
    plain += c;
  }
  flush();
}

/**
 * The words of a page as they would be read: `kind` 'md' drops front matter, code blocks, picture lines, rules, HTML
 * comments and the marks around words; 'txt' is read as it is. Headings and list items end in a pause.
 */
export function speakable(src: string, kind: 'md' | 'txt' = 'md', opts: { frontMatter?: boolean } = {}): Speakable {
  const out = new Out();
  if (kind === 'txt') { out.copy(src, 0); return out; }
  const lines = src.split('\n');
  let at = 0, i = 0, fence: string | null = null, math = false, comment = false;
  if (opts.frontMatter !== false && /^\uFEFF?---\s*$/.test(lines[0] ?? '')) {
    const close = lines.findIndex((l, k) => k > 0 && /^(---|\.\.\.)\s*$/.test(l));
    if (close > 0) { for (; i <= close; i++) at += lines[i].length + 1; }
  }
  let blank = true;
  for (; i < lines.length; at += lines[i].length + 1, i++) {
    const raw = lines[i].replace(/\r$/, '');
    if (fence) { if (raw.trim().startsWith(fence)) fence = null; continue; }
    const f = FENCE.exec(raw);
    if (f) { fence = f[1]; continue; }
    if (math) { if (/\$\$\s*$/.test(raw)) math = false; continue; }
    const t = raw.trim();
    if (t.startsWith('$$')) { if (t === '$$' || !(t.length > 4 && t.endsWith('$$'))) math = true; continue; }
    if (comment) { if (raw.includes('-->')) comment = false; continue; }
    if (/^\s*<!--/.test(raw) && !raw.includes('-->')) { comment = true; continue; }
    if (!raw.trim()) { if (!blank) { out.add('\n', at); blank = true; } continue; }
    if (HR.test(raw) || TABLE_RULE.test(raw) || ONLY_PICTURE.test(raw) || /^\s*<!--.*-->\s*$/.test(raw) || /^\s*\[\^[^\]]+\]:/.test(raw)) continue;
    const lead = LEAD.exec(raw)!;
    let body = raw.slice(lead[0].length), off = lead[0].length;
    const before = out.text.length;
    if (!blank) out.add(out.ends(/[.!?…:]["'”’)\]]*$/) ? '\n' : ' ', at); // after a full stop a line end is a sentence end
    if (/^\s*\|/.test(body)) { // a table row: its cells, one after the other
      let first = true;
      for (const m of body.matchAll(/(?<=^|[^\\])\|([^|]*?(?:\\\|[^|]*?)*)(?=\||$)/g)) {
        const cell = m[1], lead = cell.length - cell.trimStart().length, t = cell.trim();
        if (!t) continue;
        if (!first) out.add(', ', at + off + m.index!);
        first = false;
        inline(t, at + off + m.index! + 1 + lead, out);
      }
    } else inline(body, at + off, out);
    if (!/[\p{L}\p{N}]/u.test(out.text.slice(before))) { // nothing to say on this line
      out.text = out.text.slice(0, before);
      out.runs = out.runs.filter((r) => r.p < before).map((r) => (r.p + r.n > before ? { ...r, n: before - r.p } : r));
      continue;
    }
    blank = false;
    // A heading, a list item or a table row is said as its own sentence.
    if ((lead[2] || /^\s*\|/.test(raw)) && !out.ends(/[.!?…:;,]["'”’)\]]*\s*$/)) out.add('.', at + raw.length);
    if (lead[2]?.startsWith('#')) { out.add('\n', at + raw.length); blank = true; }
  }
  const end = out.text.replace(/\s+$/, '').length;
  out.text = out.text.slice(0, end);
  out.runs = out.runs.filter((r) => r.p < end || (r.p === end && r.n === 0));
  return out;
}

const ABBR = new Set(['mr', 'mrs', 'ms', 'dr', 'prof', 'sr', 'jr', 'st', 'vs', 'etc', 'e.g', 'i.e', 'no', 'approx', 'inc', 'ltd', 'co', 'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec', 'fig', 'min', 'max']);
/** A sentence longer than this is cut at a comma or a space (the voice model reads at most ~500 sounds at once). */
export const MAX_SENTENCE = 280;

/** Cuts spoken text into sentences, each with its place in the text. Blank lines and line ends after a full stop end a sentence too. */
export function sentences(text: string, base = 0): Sentence[] {
  const out: Sentence[] = [];
  const push = (a: number, b: number) => {
    while (a < b && /\s/.test(text[a])) a++;
    while (b > a && /\s/.test(text[b - 1])) b--;
    if (b <= a || !/[\p{L}\p{N}]/u.test(text.slice(a, b))) return;
    // Too long: cut at the last comma / semicolon / dash before the limit, else the last space.
    while (b - a > MAX_SENTENCE) {
      const part = text.slice(a, a + MAX_SENTENCE);
      let cut = Math.max(part.lastIndexOf(', '), part.lastIndexOf('; '), part.lastIndexOf(' – '), part.lastIndexOf(' — '));
      if (cut < MAX_SENTENCE / 3) cut = part.lastIndexOf(' ');
      if (cut < 1) cut = MAX_SENTENCE - 1;
      out.push({ start: base + a, end: base + a + cut + 1, text: text.slice(a, a + cut + 1).trim() });
      a += cut + 1;
      while (a < b && /\s/.test(text[a])) a++;
    }
    if (b > a) out.push({ start: base + a, end: base + b, text: text.slice(a, b) });
  };
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') {
      if (text[i + 1] === '\n' || /[.!?…:]["'”’)\]]*\s*$/.test(text.slice(start, i))) { push(start, i); start = i + 1; }
      continue;
    }
    if (c !== '.' && c !== '!' && c !== '?' && c !== '…') continue;
    let j = i + 1;
    while (j < text.length && /[.!?…"'”’)\]]/.test(text[j])) j++;
    if (j < text.length && !/\s/.test(text[j])) continue; // 3.5, example.com, a.m.x
    if (c === '.') {
      const w = /([\p{L}.]+)$/u.exec(text.slice(start, i))?.[1]?.toLowerCase() ?? '';
      if (ABBR.has(w) || /^\p{L}$/u.test(w)) continue; // Dr. Smith, J. R. R. Tolkien
      const next = /\S/.exec(text.slice(j))?.[0];
      if (next && /\p{Ll}/u.test(next)) continue; // "etc. and so on"
    }
    push(start, j);
    start = j;
    i = j - 1;
  }
  push(start, text.length);
  return out;
}

/** The sentence at a spot in the text (for starting from the cursor, and for step 2's click-to-jump). */
export function sentenceAt(list: Sentence[], p: number): number {
  for (let i = 0; i < list.length; i++) if (list[i].end > p) return i;
  return Math.max(0, list.length - 1);
}

/**
 * The other way round: the first spoken spot at or after source position `s`. `p` = its place in the spoken text, `s` = where
 * that spot sits in the source (the same `s` when it is a spoken letter; later when `s` was a skipped mark or code). null = no
 * words after it. Used for Read from here and click to jump. `lean` = a spot right after a word (a click at the end of a line,
 * the cursor after a full stop) counts as that word, not the next one.
 */
export function spokenAt(sp: Speakable, s: number, lean = false): { p: number; s: number } | null {
  const r = sp.runs;
  // Runs only go forward through the source, so the last one starting at or before s is found by halving.
  let lo = 0, hi = r.length - 1, best = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (r[m].s <= s) { best = m; lo = m + 1; } else hi = m - 1;
  }
  for (let k = Math.max(0, best); k < r.length; k++) {
    const run = r[k];
    if (run.n === 0) continue; // a pause the source doesn't have
    if (s < run.s) return { p: run.p, s: run.s };
    if (s < run.s + run.n) return { p: run.p + s - run.s, s };
    if (lean && s === run.s + run.n) return { p: run.p + run.n - 1, s: s - 1 };
  }
  return null;
}

/** Where a sentence (spoken start .. end) sits in the source: from its first letter to just after its last one. */
export function srcRange(sp: Speakable, start: number, end: number): { from: number; to: number } {
  const from = srcAt(sp, start);
  // The last letter that came from the source (a full stop added after a heading has none of its own).
  let to = from;
  for (const run of sp.runs) {
    if (run.p >= end) break;
    if (run.n > 0 && run.p + run.n > start) to = run.s + Math.min(run.n, end - run.p);
  }
  return { from, to: Math.max(from, to) };
}

/**
 * A heading's section in a page: from the start of heading line `line` (1-based) to the end of the line before the next
 * heading of the same or a higher level (or the end of the page). Headings inside code blocks and front matter don't count.
 * null = that line is no heading.
 */
export function sectionOf(src: string, line: number): { from: number; to: number; level: number; title: string } | null {
  const lines = src.split('\n');
  let at = 0, fence: string | null = null, i = 0, found: { from: number; level: number; title: string } | null = null;
  if (/^\uFEFF?---\s*$/.test(lines[0] ?? '')) {
    const close = lines.findIndex((l, k) => k > 0 && /^(---|\.\.\.)\s*$/.test(l));
    if (close > 0) { for (; i <= close; i++) at += lines[i].length + 1; }
  }
  for (; i < lines.length; at += lines[i].length + 1, i++) {
    const raw = lines[i];
    if (fence) { if (raw.trim().startsWith(fence)) fence = null; continue; }
    const f = FENCE.exec(raw);
    if (f) { fence = f[1]; continue; }
    const h = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(raw.replace(/\r$/, ''));
    if (!h) continue;
    if (found && h[1].length <= found.level) return { ...found, to: Math.max(found.from, at - 1) };
    if (!found && i === line - 1) found = { from: at, level: h[1].length, title: h[2].trim() };
  }
  return found ? { ...found, to: src.length } : null;
}
