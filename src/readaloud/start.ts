// Read aloud: what each way in reads, for pages / text files (CodeMirror) and docs (TipTap). App.tsx loads this on the first
// read and hands over the editor; this file works out the words, where they sit, and the follow-along mark (followCm.ts /
// followPm.ts, loaded here). Every way in ends at engine.speak().
import type { EditorView } from '@codemirror/view';
import type { Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { speak } from './engine';
import { sectionOf, sentences, speakable, spokenAt, type Speakable } from './textParts';
import { cutSpeakable, docSectionOf, docSpeakable, type DocNode } from './docText';

/**
 * 'page' = all of it, 'sel' = the picked text (else all of it), 'here' = from the cursor to the end,
 * { line } = the section under the heading on that line (pages, 1-based), { pos } = the section under the heading at that spot (docs).
 */
export type How = 'page' | 'sel' | 'here' | { line: number } | { pos: number };
interface Where { name: string; path: string }

async function go(sp: Speakable, base: number, start: number | undefined, label: string, w: Where, whole: boolean, follow: (list: ReturnType<typeof sentences>) => Promise<import('./engine').Follower | null>) {
  const list = sentences(sp.text);
  const f = list.length ? await follow(list).catch(() => null) : null;
  return speak({ text: sp.text, list, sp, start, label, path: w.path, whole, follow: f });
}

/** A page or text file in its editor. */
export async function readCm(view: EditorView, kind: 'md' | 'txt', how: How, w: Where) {
  const st = view.state, src = st.doc.toString(), sel = st.selection.main;
  const follow = (base: number) => (list: ReturnType<typeof sentences>) => import('./followCm').then((m) => m.cmFollower(view, sp, list, base));
  let sp: Speakable;
  if (how === 'sel' && !sel.empty && st.sliceDoc(sel.from, sel.to).trim()) {
    sp = speakable(st.sliceDoc(sel.from, sel.to), kind, { frontMatter: false });
    return go(sp, sel.from, undefined, 'Picked text', w, false, follow(sel.from));
  }
  if (typeof how === 'object' && 'line' in how) {
    const sec = kind === 'md' ? sectionOf(src, how.line) : null;
    if (sec) {
      sp = speakable(src.slice(sec.from, sec.to), 'md', { frontMatter: false });
      return go(sp, sec.from, undefined, sec.title || w.name, w, false, follow(sec.from));
    }
  }
  sp = speakable(src, kind);
  let start: number | undefined;
  if (how === 'here') {
    const at = spokenAt(sp, sel.head, true);
    if (!at) return speak({ text: '', label: w.name });
    start = at.p;
  }
  return go(sp, 0, start, w.name, w, true, follow(0));
}

/** Words read without an editor to follow (a page shown as Preview). */
export function readText(src: string, kind: 'md' | 'txt', how: How, w: Where) {
  const sec = typeof how === 'object' && 'line' in how && kind === 'md' ? sectionOf(src, how.line) : null;
  const sp = sec ? speakable(src.slice(sec.from, sec.to), 'md', { frontMatter: false }) : speakable(src, kind);
  return speak({ text: sp.text, sp, label: sec?.title || w.name, path: w.path, whole: !sec });
}

/** A document in its editor. */
export async function readDoc(editor: Editor, how: How, w: Where) {
  const doc = editor.state.doc as PMNode, sel = editor.state.selection;
  const node = doc as unknown as DocNode;
  let sp: Speakable, label = w.name, whole = true, start: number | undefined;
  if (how === 'sel' && !sel.empty && doc.textBetween(sel.from, sel.to, ' ').trim()) {
    sp = cutSpeakable(docSpeakable(node), sel.from, sel.to);
    label = 'Picked text'; whole = false;
  } else if (typeof how === 'object' && 'pos' in how && docSectionOf(node, how.pos)) {
    const sec = docSectionOf(node, how.pos)!;
    sp = docSpeakable(node, sec.from, sec.to);
    label = sec.title || w.name; whole = false;
  } else {
    sp = docSpeakable(node);
    if (how === 'here') {
      const at = spokenAt(sp, sel.head, true);
      if (!at) return speak({ text: '', label: w.name });
      start = at.p;
    }
  }
  return go(sp, 0, start, label, w, whole, (list) => import('./followPm').then((m) => m.pmFollower(editor, sp, list)));
}
