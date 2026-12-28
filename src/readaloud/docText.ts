// Read aloud for documents (.ddoc, TipTap): the words of a doc as they are read, each stretch pointing back at its place in
// the ProseMirror doc (`runs[].s` = a doc position), so the sentence being read can be marked and a click can jump.
// Pure: it only walks the node tree it is given (`npm run test:read` builds real ProseMirror nodes for it).
//
// Left out: the table of contents block, embeds (boards, tables), pictures, audio clips, code blocks, page breaks, the small
// footnote numbers in the text, and words struck through as suggested deletions. Footnotes are read at the very end of the
// doc (that is where the notes list sits), after the words "Footnotes.", each as "Note 1. ...".
import type { Run, Speakable } from './textParts';

/** The bits of a ProseMirror node this needs (so the file imports nothing). */
export interface DocNode {
  type: { name: string };
  isText: boolean;
  isTextblock: boolean;
  text?: string | null;
  marks: readonly { type: { name: string } }[];
  attrs: Record<string, unknown>;
  nodeSize: number;
  textContent: string;
  forEach(f: (child: DocNode, offset: number, index: number) => void): void;
  descendants(f: (node: DocNode, pos: number) => boolean | void): void;
}

const SKIP = new Set(['toc', 'driftEmbed', 'image', 'audioClip', 'codeBlock', 'pageBreak', 'horizontalRule', 'footnoteRef', 'hardBreak']);
const END = /[.!?…:]["'”’)\]]*\s*$/;

/** The words of a doc, or of the blocks starting in from .. to (a section). */
export function docSpeakable(doc: DocNode, from = 0, to = Infinity): Speakable {
  let text = '';
  const runs: Run[] = [];
  const copy = (t: string, s: number) => {
    if (!t) return;
    const last = runs[runs.length - 1];
    if (last && last.n > 0 && last.p + last.n === text.length && last.s + last.n === s) last.n += t.length;
    else runs.push({ p: text.length, s, n: t.length });
    text += t;
  };
  const add = (t: string, s: number) => { runs.push({ p: text.length, s, n: 0 }); text += t; };
  let notes = 0;
  doc.descendants((node, pos) => {
    const name = node.type.name;
    if (SKIP.has(name)) return false;
    if (!node.isTextblock) return true;
    if (pos < from || pos >= to) return false;
    const before = text.length, runsBefore = runs.length;
    if (text) add('\n', pos);
    if (name === 'footnoteItem') {
      if (++notes === 1) add('Footnotes.\n', pos);
      add(`Note ${notes}. `, pos + 1);
    }
    let spoke = false;
    node.forEach((child, off) => {
      const at = pos + 1 + off;
      if (child.isText) {
        if (child.marks.some((m) => m.type.name === 'suggestDel')) return;
        const t = child.text ?? '';
        if (/[\p{L}\p{N}]/u.test(t)) spoke = true;
        copy(t, at);
      } else if (child.type.name === 'hardBreak') add(' ', at);
    });
    if (!spoke) { // nothing to say in this block
      text = text.slice(0, before);
      runs.length = runsBefore;
      return false;
    }
    // Every block is its own sentence: one that ends without a stop (a heading, a list item, a cell) gets one.
    if (!END.test(text)) add('.', pos + node.nodeSize - 1);
    return false;
  });
  return { text, runs };
}

/** Where a heading's section starts and ends in a doc: up to the next heading of the same or a higher level. */
export function docSectionOf(doc: DocNode, headPos: number): { from: number; to: number; title: string } | null {
  let found: { from: number; level: number; title: string } | null = null, to = Infinity;
  doc.descendants((node, pos) => {
    if (to !== Infinity) return false;
    if (node.type.name === 'heading') {
      const level = Number(node.attrs.level) || 1;
      if (found && level <= found.level) to = pos;
      else if (!found && pos === headPos) found = { from: pos, level, title: node.textContent.trim() };
      return false;
    }
    return !node.isTextblock && node.type.name !== 'footnotes';
  });
  const f = found as { from: number; title: string } | null; // set inside the walk, which TypeScript can't see
  return f ? { from: f.from, to, title: f.title } : null;
}

/** Only the words that came from source positions from .. to (picked text in a doc), each still pointing at its place. */
export function cutSpeakable(sp: Speakable, from: number, to: number): Speakable {
  let text = '';
  const runs: Run[] = [];
  for (let k = 0; k < sp.runs.length; k++) {
    const r = sp.runs[k];
    if (r.n === 0) { // a pause or added word: kept between picked words only
      const end = k + 1 < sp.runs.length ? sp.runs[k + 1].p : sp.text.length;
      if (text && r.s >= from && r.s <= to) { runs.push({ p: text.length, s: r.s, n: 0 }); text += sp.text.slice(r.p, end); }
      continue;
    }
    const a = Math.max(from, r.s), b = Math.min(to, r.s + r.n);
    if (b <= a) continue;
    runs.push({ p: text.length, s: a, n: b - a });
    text += sp.text.slice(r.p + a - r.s, r.p + b - r.s);
  }
  return { text, runs };
}
