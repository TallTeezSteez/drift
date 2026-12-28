// Merge and split pages (Obsidian's Note composer): the pure parts, tested by `npm run test:composer`.
// The flow (dialogs, file calls, the order of the steps) is in src/ui/Composer.tsx; both load only when used.
import { joinFrontMatter, splitFrontMatter, type Props } from './tags';

const BOM = '﻿';

/** A file's BOM (kept as it was) and the text after it, so front matter is found behind a BOM too. */
export function unBom(raw: string): { bom: string; text: string } {
  return raw.startsWith(BOM) ? { bom: BOM, text: raw.slice(1) } : { bom: '', text: raw };
}

/** The line ending a text already uses ("\r\n" when it has any, else "\n"). */
const eolOf = (s: string) => (/\r\n/.test(s) ? '\r\n' : '\n');

/** Markdown marks off a heading or a line, for comparing and for names. */
function plain(s: string): string {
  return s.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~=]+/g, '').replace(/\s+#+\s*$/, '').replace(/\s+/g, ' ').trim();
}

/** "Add a heading with this page's name": none when the added text already starts with that heading. */
export function headingFor(name: string, add: string, md: boolean): string | null {
  const first = add.split(/\r?\n/).find((l) => l.trim());
  const m = first ? /^#{1,6}\s+(.*)$/.exec(first.trim()) : null;
  if (m && plain(m[1]).toLowerCase() === plain(name).toLowerCase()) return null;
  return md ? `# ${name}` : name;
}

/** The other page's text, then (after one blank line) the heading, then this page's text. Blank lines at the seam are
 *  tidied; the other page's line endings win; the result ends in one line break. */
export function joinBodies(into: string, add: string, heading: string | null): string {
  const eol = eolOf(into);
  const a = into.replace(/\s+$/, '');
  const b = add.replace(/^(?:[ \t]*\r?\n)+/, '').replace(/\s+$/, '').replace(/\r?\n/g, eol);
  const parts = [a, heading ?? '', b].filter((x) => x);
  return parts.length ? parts.join(eol + eol) + eol : '';
}

/** True when the last lines of `into` ARE the whole added text (a second try after a merge that stopped part way, with
 *  or without the heading): the text is never added twice, and nothing is lost because all of it is there as written.
 *  Whole lines only: "Step 11" does not end with the page "1", and "undone" does not end with the page "done". */
export function alreadyIn(into: string, add: string): boolean {
  const tail = joinBodies('', add, null).trim().replace(/\r\n/g, '\n');
  const n = into.replace(/\r\n/g, '\n').trimEnd();
  return !!tail && (n === tail || n.endsWith('\n' + tail));
}

export interface MergeOpts {
  /** The added page's name (for the heading), or null for no heading. */
  heading: string | null;
  /** The kind of each side: front matter only exists in .md. */
  intoMd: boolean;
  addMd: boolean;
  /** Tags of the added page when it can't hold them itself (.txt: they live in .drift/tags.json). */
  addTags?: string[];
}

/** Merges this page (`addRaw`) into the other page (`intoRaw`): bodies joined, front matter merged, never pasted into
 *  the body. Tags = both pages' tags; a property both pages have keeps the other page's value. A BOM stays. `tags` =
 *  the tags the other page should end up with (for a .txt, where the caller keeps them in the tag store). */
export function mergePages(intoRaw: string, addRaw: string, o: MergeOpts): { raw: string; tags: string[]; already: boolean } {
  const into = unBom(intoRaw);
  const add = unBom(addRaw);
  const A = o.addMd ? splitFrontMatter(add.text) : { front: null, body: add.text, tags: [], props: {} as Props };
  const extra = [...A.tags, ...(o.addTags ?? [])];
  const heading = o.heading === null ? null : headingFor(o.heading, A.body, o.intoMd);
  if (!o.intoMd) {
    // A text file holds only text: this page's properties have nowhere to go (its tags go to the tag store).
    const there = alreadyIn(into.text, A.body);
    return { raw: into.bom + (there ? into.text : joinBodies(into.text, A.body, heading)), tags: extra, already: there };
  }
  const B = splitFrontMatter(into.text);
  const already = alreadyIn(B.body, A.body);
  const body = already ? B.body : joinBodies(B.body, A.body, heading);
  const tags = [...new Set([...B.tags, ...extra])];
  const props: Props = { ...A.props, ...B.props };
  const same = tags.length === B.tags.length && Object.keys(props).length === Object.keys(B.props).length;
  // Nothing new for the front matter: keep the other page's block exactly as written.
  const head = same ? into.text.slice(0, into.text.length - B.body.length) : null;
  return { raw: into.bom + (head !== null ? head + body : joinFrontMatter(B.front, tags, body, props)), tags, already };
}

/** Where a link points: the page it reaches, and how much of the written target is the page part (the rest, like
 *  "#Heading", stays as written). Null = not a page link (or a page that isn't there). */
export type Find = (target: string) => { path: string; page: string } | null;

/** Runs `fn` over the text outside ``` / ~~~ blocks and `inline code`, so a link written as code stays code. */
function outsideCode(md: string, fn: (s: string) => string): string {
  let fence = '';
  return md.split('\n').map((line) => {
    const f = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fence) { if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = ''; return line; }
    if (f) { fence = f[1]; return line; }
    return line.split(/(`+[^`]*?`+)/).map((part, j) => (j % 2 ? part : fn(part))).join('');
  }).join('\n');
}

/** Points every link that reaches `oldPath` at the other page: [[Old]], [[Old|words]], [[Old\|words]] (a link in a table row,
 *  the `\|` stays), [[Old#Heading]] (the heading stays: its text is in the other page now), ![[Old…]], and
 *  [words](Notes/Old.md). Labels stay as written. [[#Heading]] (same page) is left alone. `count` = links changed.
 *  `self` = this text ends up inside `newPath` (the merged text), so a link to the page it sits in would point at itself:
 *  [[Old#H]] becomes [[#H]] and a plain [[Old]] / ![[Old]] / [words](Old.md) becomes its words. 'old' = the merged page's
 *  own text (links to either page count), 'new' = the other page's text (only links to the merged page; its own links stay). */
export function repoint(text: string, find: Find, oldPath: string, newName: string, newPath: string, self?: 'old' | 'new'): { text: string; count: number } {
  let count = 0;
  const mine = (p: string) => p === oldPath || (self === 'old' && p === newPath);
  const out = outsideCode(text, (s) => s
    .replace(/(!?)\[\[([^\]\n]+)\]\]/g, (all, bang: string, inner: string) => {
      const bar = inner.indexOf('|');
      let target = (bar < 0 ? inner : inner.slice(0, bar)).trim();
      const esc = bar > 0 && target.endsWith('\\'); // [[Page\|words]]: Obsidian's way inside a table row
      if (esc) target = target.slice(0, -1).trim();
      if (!target || target.startsWith('#')) return all;
      const hit = find(target);
      if (!hit || !mine(hit.path)) return all;
      count++;
      const rest = target.slice(hit.page.length);
      const label = bar < 0 ? '' : inner.slice(bar + 1);
      if (self) return rest.trim().startsWith('#') ? `[[${rest.trim()}${bar < 0 ? '' : `${esc ? '\\' : ''}|${label}`}]]` : label || target;
      return `${bang}[[${newName}${rest}${esc ? '\\' : ''}${bar < 0 ? '' : `|${label}`}]]`;
    })
    .replace(/(!?)\[([^\]\n]*)\]\(([^)\s]+)\)/g, (all, bang: string, words: string, href: string) => {
      if (/^(https?:|mailto:|www\.|data:|#)/i.test(href)) return all;
      let t = href;
      try { t = decodeURI(href); } catch { return all; }
      const hit = find(t);
      if (!hit || !mine(hit.path) || hit.page !== t) return all;
      count++;
      return self ? words : `${bang}[${words}](${encodeURI(newPath)})`;
    }));
  return { text: out, count };
}

/** Lines that open or close a code block (``` or ~~~) in a selection: an odd count = the selection cuts a block in half. */
export function cutsFence(sel: string): boolean {
  return sel.split(/\r?\n/).filter((l) => /^\s{0,3}(`{3,}|~{3,})/.test(l)).length % 2 === 1;
}

/** The name box's first guess for "Move to a new page": the selection's first heading, else its first few words. */
export function nameFromSelection(sel: string): string {
  const lines = sel.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const h = lines.map((l) => /^#{1,6}\s+(.+)$/.exec(l)).find(Boolean);
  if (h) { const t = plain(h[1]); if (t) return t.slice(0, 80).trim(); }
  const first = plain((lines[0] ?? '').replace(/^(?:>\s*)+/, '').replace(/^(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, ''));
  const words = first.split(' ').filter(Boolean).slice(0, 6).join(' ').replace(/[.,;:!?]+$/, '');
  return (words.length > 60 ? words.slice(0, 60).replace(/\s+\S*$/, '') : words).trim() || 'New page';
}
