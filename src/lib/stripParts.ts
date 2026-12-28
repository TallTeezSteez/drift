// The page strip's math (src/ui/PageStrip.tsx): which spots of a page get a line, and the words on each line's card.
// Pure, no imports: `npm run test:links` loads it straight from Node.

/** One piece of a page in order: a heading (level 1 to 6) or a paragraph, list, table… (level 0). `at` = where it is (a line, a position). */
export interface Block { level: number; text: string; at: number }
/** One line of the strip: a bold title, a few words from under it, and how deep the heading is (0 = the top level). */
export interface Stop { title: string; body: string; depth: number; at: number }

export const MAX_STOPS = 40;
const BODY = 220; // letters on a card (three lines)

const tidy = (s: string) => s.replace(/\s+/g, ' ').trim();
const cut = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n).replace(/\s+\S*$/, '')}…`);

/** A paragraph's first sentence, or its first line, as the title; the rest goes under it. */
function split(text: string): [string, string] {
  const nl = text.trim().indexOf('\n');
  const first = nl > 0 ? text.trim().slice(0, nl) : text.trim();
  const m = /^.{8,}?[.!?:](?=\s)/.exec(first);
  const title = m ? m[0] : first;
  return [tidy(title), tidy(text.trim().slice(title.length))];
}

/** At most `max` of a list, evenly spread, always with the first and the last. */
function thin<T>(list: T[], max: number): T[] {
  if (list.length <= max) return list;
  return Array.from({ length: max }, (_, i) => list[Math.round((i * (list.length - 1)) / (max - 1))]);
}

/** The strip's lines: one per heading (1 to 4), or one per paragraph on a page with fewer than two headings.
 *  Words above the first heading get a line too. Over `max` headings: the smallest ones go first. */
export function stopsOf(blocks: Block[], max = MAX_STOPS): Stop[] {
  const isHead = (b: Block) => b.level >= 1 && b.level <= 4 && !!b.text.trim();
  let deep = 4;
  const count = () => blocks.filter((b) => isHead(b) && b.level <= deep).length;
  if (count() < 2) {
    return thin(blocks.filter((b) => b.text.trim()), max).map((b) => {
      const [title, body] = split(b.text);
      return { title: cut(title, 120), body: cut(body, BODY), depth: 0, at: b.at };
    });
  }
  const top = Math.min(...blocks.filter(isHead).map((b) => b.level));
  while (deep > top && count() > max) deep--;
  const out: (Stop & { words: string })[] = [];
  for (const b of blocks) {
    if (isHead(b) && b.level <= deep) { out.push({ title: cut(tidy(b.text), 120), body: '', words: '', depth: b.level - top, at: b.at }); continue; }
    if (!b.text.trim()) continue;
    const last = out[out.length - 1];
    if (!last) { const [title, body] = split(b.text); out.push({ title: cut(title, 120), body: '', words: body, depth: 0, at: b.at }); }
    else if (last.words.length <= BODY) last.words += ` ${b.text}`;
  }
  return thin(out, max).map(({ words, ...s }) => ({ ...s, body: cut(tidy(words), BODY) }));
}

/** The line you are at: the last spot at or above `line` on screen (tops go down the page), the first one above them all. */
export function stopAt(tops: number[], line: number): number {
  let at = 0;
  for (let i = 0; i < tops.length && tops[i] <= line; i++) at = i;
  return at;
}
