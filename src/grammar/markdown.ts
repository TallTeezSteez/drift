// Markdown marks the Grammar check must leave alone: front matter, code, links, tags, math, list and heading marks.
// Only the marks are skipped; the words around them are still checked.
const LIST_MARK = /^[ \t]*(?:[-*+]|\d+[.)]|[A-Za-z]\))[ \t]+(?:\[[ xX]\][ \t]+)?/gm; // list marks (-, 1., 1), a)) and checkboxes
const PATTERNS: RegExp[] = [
  /^(```|~~~)[^\n]*\n[\s\S]*?(?:^\1[^\n]*$|(?![\s\S]))/gm, // fenced code
  /!?\[\[[^\]\n]*\]\]/g, // [[links]] and ![[embeds]]
  /!\[/g, // start of a picture
  /\]\([^)\n]*\)/g, // the address part of a link
  /\[![A-Za-z]+\][+-]?/g, // callout type: [!note]
  /\[\^[^\]\n]+\]:?/g, // footnote marks
  /<!--[\s\S]*?-->/g,
  /<\/?[A-Za-z][^>\n]*>/g, // html tags
  /\$\$[\s\S]*?\$\$/g,
  /\$[^$\n]+\$/g, // math
  /(?:^|[\s(])#[A-Za-z][\w/-]*/g, // #tags
  LIST_MARK,
  /^[ \t]*#{1,6}[ \t]+/gm, // heading marks
  /^[ \t]*(?:>[ \t]?)+/gm, // quote marks
  /^[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*(?:\|[ \t]*:?-{3,}:?[ \t]*)*\|?[ \t]*$/gm, // table rule
  /^[ \t]*(?:-{3,}|\*{3,}|_{3,})[ \t]*$/gm, // horizontal rule
  /\*\*|__|==|~~|\|/g, // bold, highlight, strike marks and table bars
];

/** Where each list item's words begin. A list item may start with a small letter ("- call the customer"). */
export function listStarts(text: string): number[] {
  return [...text.matchAll(LIST_MARK)].map((m) => m.index + m[0].length);
}

/** [start, end] pairs to leave alone. */
export function markdownProtected(text: string): [number, number][] {
  const out: [number, number][] = [];
  const front = /^---[ \t]*\n[\s\S]*?\n(?:---|\.\.\.)[ \t]*(?:\n|$)/.exec(text);
  if (front) out.push([0, front[0].length]);
  for (const re of PATTERNS) {
    for (const m of text.matchAll(re)) {
      if (m[0]) out.push([m.index, m.index + m[0].length]);
    }
  }
  return out;
}
