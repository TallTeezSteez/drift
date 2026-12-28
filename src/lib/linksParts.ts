// Links panel, the pure parts (npm run test:links): mentions of a page's name that aren't links yet, turning one into a
// [[link]], and the line a link sits in. No imports, so the test loads this file straight from Node. The panel itself is
// src/ui/LinksPanel.tsx (lazy).

/** line: 1-based; col / len: where in the line; nth: which mention in that line; same: how many lines above have exactly this text;
 *  table: the line has a | outside links and code (a table row), so the link must not carry one. */
export interface Mention { line: number; col: number; len: number; text: string; lineText: string; nth: number; same: number; table: boolean }
export interface Spot { line: number; text: string }

// Front matter, also after a byte order mark (Obsidian strips it; tags.ts's split doesn't, so an open page can still start with it).
const FRONT = /^\uFEFF?---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
/** Spots in a line that are never a mention: [[links]], [text](address), `code`, <tags>, web and mail addresses, bare domains
 *  (boiler.com), #tags. */
const SKIP = /!?\[\[[^\]\n]*\]\]|!?\[[^\]\n]*\]\([^)\n]*\)|(`+)[^`\n]*?\1|<[^>\n]*>|\b(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w-]+\.[\w.]+|\b[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b\S*|#[\w/-]+/g;
/** Spans that can run over several lines and are never mentions: <!-- comments -->, $$ math $$, $math$ (Obsidian's rule: no space
 *  just inside the $ signs, no digit right after the closing one, so "$5 and $10" stays text). */
const MASK = /<!--[\s\S]*?(?:-->|$)|\$\$[\s\S]*?(?:\$\$|$)|\$(?=[^\s$])[^$\n]*?[^\s$\\]\$(?!\d)|\$[^\s$\d]\$(?!\d)/g;
const WORD = /[\p{L}\p{N}_]/u;
export const MIN_NAME = 3;

/** A page as the editor sees it: the front matter split off (Drift's own split, so line numbers match the open page). A byte
 *  order mark stays in `front`, so writing `front + body` back keeps it. */
export function bodyOf(raw: string): { front: string; body: string } {
  const m = FRONT.exec(raw);
  return m ? { front: m[0], body: raw.slice(m[0].length) } : { front: '', body: raw };
}

/** False when the file didn't read cleanly as UTF-8 (the read put U+FFFD in place of bytes it couldn't read): writing that text
 *  back would replace those characters for good, so Link it leaves such a page alone. */
export const readClean = (raw: string) => !raw.includes('\uFFFD');

/** The text with comments and math blanked out (same length, newlines kept), so line and column numbers still match. */
function masked(md: string): string {
  return md.replace(MASK, (m) => m.replace(/[^\n]/g, ' '));
}

/** Each line of a markdown page, null for lines that are code (``` / ~~~ blocks, 4-space indented blocks after a blank line, not
 *  inside a list) or front matter left at the top of an open page that starts with a byte order mark. */
function proseLines(md: string): (string | null)[] {
  let fence = '';
  let front = md.startsWith('\uFEFF---');
  let prevBlank = true, inIndent = false, inList = false;
  return md.split('\n').map((l, i) => {
    if (front) { if (i > 0 && /^---[ \t]*\r?$/.test(l)) front = false; return null; }
    const m = FENCE.exec(l);
    if (fence) { if (m && m[1][0] === fence[0] && m[1].length >= fence.length && !l.trim().slice(m[1].length).trim()) fence = ''; return null; }
    if (m) { fence = m[1]; prevBlank = false; inIndent = false; return null; }
    const blank = !l.trim();
    const indented = /^( {4}|\t)/.test(l);
    if (!blank && !indented) { inList = /^\s{0,3}([-*+]|\d+[.)])\s/.test(l); inIndent = false; }
    if (indented && !blank && !inList && (prevBlank || inIndent)) { inIndent = true; prevBlank = false; return null; }
    if (!blank) inIndent = false;
    prevBlank = blank;
    return l;
  });
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Where a page's name is written as plain words: whole words, any capitals, never inside a link, code, a tag, an address, a
 *  comment or math. `md` is the page without its front matter. Names under 3 letters give nothing (too many false hits). */
export function findMentions(md: string, name: string): Mention[] {
  const n = name.trim();
  if (n.length < MIN_NAME) return [];
  const want = new RegExp(n.split(/\s+/).map(esc).join('[ \\t]+'), 'giu');
  const low = n.toLowerCase().split(/\s+/)[0];
  const out: Mention[] = [];
  const seen = new Map<string, number>();
  const lines = md.split('\n');
  proseLines(masked(md)).forEach((ml, i) => {
    const l = lines[i];
    const same = seen.get(l) ?? 0;
    seen.set(l, same + 1);
    if (ml === null || !ml.toLowerCase().includes(low)) return;
    const skip: [number, number][] = [];
    for (const m of ml.matchAll(SKIP)) skip.push([m.index!, m.index! + m[0].length]);
    let rest = ml;
    for (const [x, y] of skip) rest = rest.slice(0, x) + ' '.repeat(y - x) + rest.slice(y);
    const table = rest.includes('|');
    let nth = 0;
    for (const m of ml.matchAll(want)) {
      const a = m.index!, b = a + m[0].length;
      if (WORD.test(ml[a - 1] ?? '') || WORD.test(ml[b] ?? '')) continue;
      if (skip.some(([x, y]) => a < y && b > x)) continue;
      out.push({ line: i + 1, col: a, len: m[0].length, text: l.slice(a, b), lineText: l, nth: nth++, same, table });
    }
  });
  return out;
}

/** The [[link]] that replaces a mention: just the name when the words are the same, else [[target|words as written]].
 *  In a table row a | would split the cell (and Obsidian's \| isn't read by Drift's own link finder), so there it is the
 *  words themselves as the link, [[boiler]] (pages match without capitals, in Drift and Obsidian), or the page's name when the
 *  words differ in more than capitals; null when two pages share the name (the link would need the path plus a |). */
export function mentionLink(target: string, words: string, table = false): string | null {
  const shown = target.split('/').pop()!;
  if (table) return target !== shown ? null : words.toLowerCase() === shown.toLowerCase() ? `[[${words}]]` : `[[${shown}]]`;
  return words === shown && target === shown ? `[[${target}]]` : `[[${target}|${words}]]`;
}

/** Turns that one mention into a link. The page may have changed since it was found: the mention is looked up again
 *  (same line text, same place in that line; of several such lines the same one counting from the top, else the nearest),
 *  and null = it isn't there any more. Nothing else changes. */
export function linkMention(md: string, m: Mention, name: string, target: string): string | null {
  const now = findMentions(md, name).filter((x) => x.lineText === m.lineText && x.nth === m.nth);
  if (!now.length) return null;
  const hit = now.find((x) => x.same === m.same) ?? now.reduce((a, b) => (Math.abs(b.line - m.line) < Math.abs(a.line - m.line) ? b : a));
  const link = mentionLink(target, hit.text, hit.table);
  if (link === null) return null;
  const lines = md.split('\n');
  const l = lines[hit.line - 1];
  lines[hit.line - 1] = l.slice(0, hit.col) + link + l.slice(hit.col + hit.len);
  return lines.join('\n');
}

/** Link targets written in one line: [[Page]], [[Page#Heading|words]], ![[Page]], [words](Notes/Page.md). */
export function targetsIn(line: string): string[] {
  const out: string[] = [];
  for (const m of line.matchAll(/!?\[\[([^\]|\n]+)(?:\|[^\]\n]*)?\]\]/g)) out.push(m[1].trim());
  for (const m of line.matchAll(/\[[^\]\n]*\]\(([^)\s]+)\)/g)) if (!/^(https?:|mailto:|www\.|data:|#)/i.test(m[1])) { try { out.push(decodeURI(m[1])); } catch { out.push(m[1]); } }
  return out;
}

/** The lines of a markdown page (without front matter) holding a link that `isHere` says points to this page. */
export function linkedLines(md: string, isHere: (target: string) => boolean): Spot[] {
  const out: Spot[] = [];
  proseLines(md).forEach((l, i) => {
    if (l !== null && (l.includes('[[') || l.includes('](')) && targetsIn(l).some(isHere)) out.push({ line: i + 1, text: l.trim() });
  });
  return out;
}

/** The paragraphs of a doc (.ddoc JSON) holding a drift: link that `isHere` says points to this page. */
export function docLinkedLines(doc: unknown, isHere: (target: string) => boolean): Spot[] {
  const out: Spot[] = [];
  const walk = (n: any) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n.content) && n.content.some((c: any) => c?.type === 'text')) {
      const hit = n.content.some((c: any) => (c?.marks ?? []).some((k: any) => k?.type === 'link' && typeof k.attrs?.href === 'string'
        && k.attrs.href.startsWith('drift:') && isHere((() => { try { return decodeURI(k.attrs.href.slice(6)); } catch { return k.attrs.href.slice(6); } })())));
      if (hit) out.push({ line: 0, text: n.content.map((c: any) => c?.text ?? '').join('').trim() });
      return;
    }
    if (Array.isArray(n.content)) n.content.forEach(walk);
  };
  walk(doc);
  return out;
}

/** A long line cut to about `max` characters around `at`, with … where it was cut. */
export function around(line: string, at = 0, max = 160): string {
  const t = line.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const start = Math.max(0, Math.min(at - Math.floor(max / 3), t.length - max));
  return (start ? '…' : '') + t.slice(start, start + max).trim() + (start + max < t.length ? '…' : '');
}

/** The same cut for a mention, in three parts so the panel can mark the words (all shown as text). */
export function aroundSpot(line: string, col: number, len: number, max = 160): [string, string, string] {
  const mark = '\u0000';
  const cut = around(line.slice(0, col) + mark + line.slice(col, col + len) + mark + line.slice(col + len), col, max + 2);
  const [a, b, c] = cut.split(mark);
  return c === undefined ? [cut.split(mark).join(''), '', ''] : [a, b, c];
}
