// The blocks of a markdown page, for the ⠿ handle (blockHandle.ts): find them, move them, turn them into another kind,
// duplicate and delete. Pure: lines in, lines out, no editor and no app. The file stays plain markdown.
//   npm run test:blocks

export type BlockKind = 'text' | 'heading' | 'list' | 'quote' | 'code' | 'table' | 'rule' | 'embed';
/** Lines are 0-based, `to` is the last line of the block (inclusive). */
export interface Block { from: number; to: number; kind: BlockKind }
export type TurnKind = 'text' | 'h1' | 'h2' | 'h3' | 'bullet' | 'number' | 'todo' | 'quote' | 'code';

const FENCE = /^\s{0,3}(```|~~~)/;
const ITEM = /^(\s*)([-*+]|\d+[.)])\s/;
const HEAD = /^#{1,6}\s/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const EMBED = /^\s*!\[\[[^\]]+\]\]\s*$/;
const blank = (s: string) => s.trim() === '';
const indent = (s: string) => /^\s*/.exec(s)![0].replace(/\t/g, '    ').length;

/** Where the page's own text starts: front matter at the top is not a block. */
function bodyStart(lines: string[]): number {
  if (lines[0]?.trim() !== '---') return 0;
  for (let i = 1; i < lines.length; i++) if (/^(---|\.\.\.)\s*$/.test(lines[i])) return i + 1;
  return 0;
}

/** Every block of the page, top to bottom. A list item takes its more-indented lines (its children) with it. */
export function blocksOf(lines: string[]): Block[] {
  const out: Block[] = [];
  let i = bodyStart(lines);
  while (i < lines.length) {
    const s = lines[i];
    if (blank(s)) { i++; continue; }
    const from = i;
    const f = FENCE.exec(s);
    if (f) {
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith(f[1])) i++;
      out.push({ from, to: Math.min(i, lines.length - 1), kind: 'code' });
      i++;
      continue;
    }
    if (HEAD.test(s)) { out.push({ from, to: i, kind: 'heading' }); i++; continue; }
    if (EMBED.test(s)) { out.push({ from, to: i, kind: 'embed' }); i++; continue; }
    if (RULE.test(s) && !ITEM.test(s)) { out.push({ from, to: i, kind: 'rule' }); i++; continue; }
    if (s.trimStart().startsWith('|')) {
      while (i + 1 < lines.length && lines[i + 1].trimStart().startsWith('|')) i++;
      out.push({ from, to: i, kind: 'table' }); i++; continue;
    }
    if (s.trimStart().startsWith('>')) {
      while (i + 1 < lines.length && lines[i + 1].trimStart().startsWith('>')) i++;
      out.push({ from, to: i, kind: 'quote' }); i++; continue;
    }
    const item = ITEM.exec(s);
    if (item) {
      const own = indent(s);
      // Children and wrapped lines: anything more indented, also across one blank line when the next line is still inside.
      while (i + 1 < lines.length) {
        const n = lines[i + 1];
        if (blank(n)) { const m = lines[i + 2]; if (m !== undefined && !blank(m) && indent(m) > own) { i += 2; continue; } break; }
        if (indent(n) > own) { i++; continue; }
        if (!ITEM.test(n) && !HEAD.test(n) && !FENCE.test(n) && !n.trimStart().startsWith('>') && !n.trimStart().startsWith('|') && indent(n) === own && !/^\s/.test(n) && own === 0) { i++; continue; } // a lazy wrapped line
        break;
      }
      out.push({ from, to: i, kind: 'list' }); i++; continue;
    }
    // A paragraph: until a blank line or the start of something else.
    while (i + 1 < lines.length) {
      const n = lines[i + 1];
      if (blank(n) || HEAD.test(n) || FENCE.test(n) || ITEM.test(n) || n.trimStart().startsWith('>') || n.trimStart().startsWith('|') || EMBED.test(n)) break;
      i++;
    }
    out.push({ from, to: i, kind: 'text' });
    i++;
  }
  return out;
}

/** The block a line belongs to (a blank line belongs to none). */
export const blockAtLine = (blocks: Block[], line: number): Block | null => blocks.find((b) => line >= b.from && line <= b.to) ?? null;

/** Two blocks side by side need an empty line between them, except two list items (that would make the list "loose"). */
const needGap = (a: BlockKind | null, b: BlockKind | null) => !(a === 'list' && b === 'list');

function kindAt(lines: string[], line: number): BlockKind | null {
  return blockAtLine(blocksOf(lines), line)?.kind ?? null;
}

/** Takes a block out, leaving one empty line where there were two (and none at the very top or bottom). */
function cut(lines: string[], b: Block): { rest: string[]; taken: string[] } {
  const taken = lines.slice(b.from, b.to + 1);
  const rest = [...lines.slice(0, b.from), ...lines.slice(b.to + 1)];
  const at = b.from;
  if (at < rest.length && blank(rest[at]) && (at === bodyStart(rest) || (at > 0 && blank(rest[at - 1])))) rest.splice(at, 1);
  else if (at === rest.length && at > 0 && blank(rest[at - 1])) rest.pop();
  return { rest, taken };
}

/** Puts lines in before line `at` of `lines`, adding an empty line on either side where the blocks would run together. */
function put(lines: string[], at: number, block: string[], kind: BlockKind): string[] {
  const out = [...lines];
  const prev = at - 1 >= 0 ? out[at - 1] : undefined;
  const next = out[at];
  const add: string[] = [];
  if (prev !== undefined && at > bodyStart(out) && !blank(prev) && needGap(kindAt(out, at - 1), kind)) add.push('');
  add.push(...block);
  if (next !== undefined && !blank(next) && needGap(kind, kindAt(out, at))) add.push('');
  out.splice(at, 0, ...add);
  return out;
}

/** Moves block `b` so it lands just before (or after) block `target`. Same lines back when it would not move. */
export function moveBlock(lines: string[], b: Block, target: Block, after: boolean): string[] {
  if (target.from >= b.from && target.to <= b.to) return lines;
  const land = after ? target.to + 1 : target.from;
  if (land === b.from || land === b.to + 1) return lines;
  const { rest, taken } = cut(lines, b);
  // Where the landing spot is after cutting: count the lines removed above it.
  const removed = lines.length - rest.length;
  const at = land > b.to ? land - removed : land;
  return put(rest, Math.max(0, Math.min(at, rest.length)), taken, b.kind);
}

/** A copy of the block right under it. */
export function duplicateBlock(lines: string[], b: Block): string[] {
  return put(lines, b.to + 1, lines.slice(b.from, b.to + 1), b.kind);
}

/** The block gone, with its empty line. */
export function deleteBlock(lines: string[], b: Block): string[] {
  return cut(lines, b).rest;
}

const PREFIX = /^(\s*)(#{1,6}\s+|- \[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+|>\s?)/;

/** Which Turn into choices fit a block. */
export const canTurn = (k: BlockKind) => k === 'text' || k === 'heading' || k === 'list' || k === 'quote' || k === 'code';

/** The block's own words, without its marks. A list item keeps its children as they are (returned in `rest`). */
function wordsOf(lines: string[], k: BlockKind): { words: string[]; rest: string[]; pad: string } {
  if (k === 'code') {
    const inner = lines.slice(1, FENCE.test(lines[lines.length - 1] ?? '') && lines.length > 1 ? -1 : undefined);
    return { words: inner, rest: [], pad: '' };
  }
  if (k === 'quote') return { words: lines.map((l) => l.replace(/^\s*>\s?/, '').replace(/^\[![^\]]+\][+-]?\s*/, '')).filter((l, i) => i > 0 || l !== ''), rest: [], pad: '' };
  if (k === 'list') {
    const m = PREFIX.exec(lines[0]);
    const own = indent(lines[0]);
    const first = lines[0].replace(PREFIX, '');
    let j = 1;
    const wrap: string[] = [];
    // Wrapped lines of the item itself (not its children, which start with their own mark).
    while (j < lines.length && !blank(lines[j]) && !ITEM.test(lines[j]) && indent(lines[j]) <= own + 4) { wrap.push(lines[j].trim()); j++; }
    return { words: [first, ...wrap], rest: lines.slice(j), pad: m?.[1] ?? '' };
  }
  return { words: lines.map((l, i) => (i === 0 ? l.replace(PREFIX, '') : l.trim())), rest: [], pad: '' };
}

/** The block turned into another kind. Words are kept; only the marks change. */
export function turnInto(lines: string[], b: Block, to: TurnKind): string[] {
  const own = lines.slice(b.from, b.to + 1);
  const { words, rest, pad } = wordsOf(own, b.kind);
  const one = words.join(' ').replace(/\s+/g, ' ').trim();
  let made: string[];
  switch (to) {
    case 'h1': case 'h2': case 'h3': made = [`${'#'.repeat(Number(to[1]))} ${one}`]; break;
    case 'bullet': made = [`${pad}- ${words[0] ?? ''}`, ...words.slice(1).map((w) => `${pad}  ${w}`)]; break;
    case 'todo': made = [`${pad}- [ ] ${words[0] ?? ''}`, ...words.slice(1).map((w) => `${pad}  ${w}`)]; break;
    case 'number': made = [`${pad}1. ${words[0] ?? ''}`, ...words.slice(1).map((w) => `${pad}   ${w}`)]; break;
    case 'quote': made = (words.length ? words : ['']).map((w) => `> ${w}`.trimEnd()); break;
    case 'code': made = ['```', ...words, '```']; break;
    default: made = words.length ? words : [''];
  }
  return [...lines.slice(0, b.from), ...made, ...rest, ...lines.slice(b.to + 1)];
}

/** The smallest change between two versions: lines [from, to) of the old become `insert` (so a shared page only sends that part). */
export function spanChange(a: string[], b: string[]): { from: number; to: number; insert: string[] } | null {
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  if (s === a.length && s === b.length) return null;
  let e = 0;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  return { from: s, to: a.length - e, insert: b.slice(s, b.length - e) };
}
