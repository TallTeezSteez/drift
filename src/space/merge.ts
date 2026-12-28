// Shared spaces, pure part: two people changed the same page while one was offline. What changed on this computer (base -> mine)
// is moved onto how the page is now (base -> theirs), line by line. Nothing here touches files. Tests: npm run test:space.

/** Replace base characters [from, to) with `text`. */
export interface Hunk { from: number; to: number; text: string }

const lines = (s: string) => s.match(/[^\n]*\n|[^\n]+$/g) ?? [];

/** What changed from a to b, as whole-line pieces in order (a huge, very different page is one big piece). */
export function hunks(a: string, b: string): Hunk[] {
  if (a === b) return [];
  const A = lines(a), B = lines(b);
  let s = 0; while (s < A.length && s < B.length && A[s] === B[s]) s++;
  let ea = A.length, eb = B.length; while (ea > s && eb > s && A[ea - 1] === B[eb - 1]) { ea--; eb--; }
  const X = A.slice(s, ea), Y = B.slice(s, eb), n = X.length, m = Y.length;
  const at: number[] = [0]; for (const l of A) at.push(at[at.length - 1] + l.length);
  const same: [number, number][] = [];
  if (n && m && n * m <= 6_000_000) {
    // Longest list of lines both have, in order. L[i][j] = how many from i, j on.
    const w = m + 1, L = new Uint16Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i * w + j] = X[i] === Y[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
    for (let i = 0, j = 0; i < n && j < m;) if (X[i] === Y[j]) same.push([i++, j++]); else if (L[(i + 1) * w + j] >= L[i * w + j + 1]) i++; else j++;
  }
  const out: Hunk[] = [];
  let i = 0, j = 0;
  for (const [x, y] of [...same, [n, m] as [number, number]]) {
    if (x > i || y > j) out.push({ from: at[s + i], to: at[s + x], text: Y.slice(j, y).join('') });
    i = x + 1; j = y + 1;
  }
  return out;
}

/** Only the characters that really changed, so a live cursor nearby doesn't jump. */
function tight(h: Hunk, base: string): Hunk {
  const old = base.slice(h.from, h.to);
  let s = 0; while (s < old.length && s < h.text.length && old[s] === h.text[s]) s++;
  let e = 0; while (e < old.length - s && e < h.text.length - s && old[old.length - 1 - e] === h.text[h.text.length - 1 - e]) e++;
  // Never cut a character that takes two units (an emoji) in half.
  const half = (c: number) => c >= 0xd800 && c <= 0xdfff;
  if (s && half(old.charCodeAt(s - 1)) && half(old.charCodeAt(s))) s--;
  if (s && half(h.text.charCodeAt(s - 1)) && half(h.text.charCodeAt(s))) s--;
  if (e && half(old.charCodeAt(old.length - e)) && half(old.charCodeAt(old.length - e - 1))) e--;
  return { from: h.from + s, to: h.to - e, text: h.text.slice(s, h.text.length - e) };
}

const crosses = (h: Hunk, t: Hunk) => (t.from < h.to && t.to > h.from) || (t.from === t.to && t.from > h.from && t.from < h.to) || (h.from === h.to && h.from > t.from && h.from < t.to);
/** We both changed the same lines, but different parts of them (one at the front, one at the end): then both changes fit.
 *  Each side's change is taken as one piece, and the two pieces may not overlap or even touch, else it stays a clash. */
function within(base: string, a: Hunk[], b: Hunk[]): [Hunk[], Hunk[]] {
  for (const start of a) {
    const A = new Set([start]), B = new Set<Hunk>();
    for (let n = 0; n !== A.size + B.size;) { n = A.size + B.size; for (const t of b) if ([...A].some((h) => crosses(h, t))) B.add(t); for (const h of a) if ([...B].some((t) => crosses(h, t))) A.add(h); }
    if (!B.size) continue;
    const from = Math.min(...[...A, ...B].map((x) => x.from)), to = Math.max(...[...A, ...B].map((x) => x.to));
    const one = (l: Set<Hunk>) => { let x = base.slice(from, to); for (const h of [...l].sort((p, q) => q.from - p.from)) x = x.slice(0, h.from - from) + h.text + x.slice(h.to - from); return tight({ from, to, text: x }, base); };
    const m = one(A), t = one(B);
    if (m.to < t.from || t.to < m.from) return within(base, [...a.filter((h) => !A.has(h)), m].sort((p, q) => p.from - q.from), [...b.filter((h) => !B.has(h)), t].sort((p, q) => p.from - q.from));
  }
  return [a, b];
}

/** My changes as edits on their text, last one first (so each can be applied as it is). `clash` = we both changed the same lines
 *  in different ways: theirs stays and those of mine are left out, so the caller must keep my version as a copy. */
export function rebase(base: string, mine: string, theirs: string): { edits: Hunk[]; clash: boolean } {
  // A last line without an ending counts as a whole line, so two people adding at the bottom get two lines, not one glued together.
  const ended = (s: string) => !s || s.endsWith('\n'), full = (s: string) => (ended(s) ? s : `${s}\n`);
  const [a, b] = within(full(base), hunks(full(base), full(mine)), hunks(full(base), full(theirs)));
  let clash = false, out = full(theirs);
  for (const h of [...a].reverse()) {
    if (b.some((t) => t.from === h.from && t.to === h.to && t.text === h.text)) continue; // we both did the same
    if (b.some((t) => crosses(h, t))) { clash = true; continue; }
    let by = 0;
    for (const t of b) if (t.to <= h.from) by += t.text.length - (t.to - t.from);
    out = out.slice(0, h.from + by) + h.text + out.slice(h.to + by);
  }
  if (out.endsWith('\n') && !(ended(mine) !== ended(base) ? ended(mine) : ended(theirs))) out = out.slice(0, -1);
  return { edits: hunks(theirs, out).map((h) => tight(h, theirs)).reverse(), clash };
}
export const apply = (s: string, edits: Hunk[]) => edits.reduce((t, e) => t.slice(0, e.from) + e.text + t.slice(e.to), s);

/** A page's file as its front matter (exact) and its text. The same split as splitFrontMatter in lib/tags.ts. */
export function split(path: string, raw: string): { head: string; body: string } {
  const t = raw.replace(/\r\n?/g, '\n'), m = /\.txt$/i.test(path) ? null : /^---\n([\s\S]*?)\n---[ \t]*(\n|$)/.exec(t);
  return m ? { head: m[0], body: t.slice(m[0].length) } : { head: '', body: t };
}

const DEVICE = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
/** A path from the other person is only ever used when it's plainly a file inside the space. */
export function safePath(p: unknown): p is string {
  if (typeof p !== 'string' || !p || p.length > 220) return false;
  // eslint-disable-next-line no-control-regex
  return p.split('/').every((s) => !!s && s.trim() === s && !s.startsWith('.') && !s.endsWith('.') && !/[\\:*?"<>|\u0000-\u001f]/.test(s) && !DEVICE.test(s));
}
export const isText = (p: string) => /\.(md|markdown|txt)$/i.test(p);
/** "Trips/Idaho.md" -> "Trips/Idaho 2.md", the first one nobody uses. */
export function nextName(p: string, taken: (p: string) => boolean): string {
  const m = /^(.*?)(\.[^./]+)?$/.exec(p)!;
  for (let n = 2; ; n++) { const t = `${m[1]} ${n}${m[2] ?? ''}`; if (!taken(t)) return t; }
}
