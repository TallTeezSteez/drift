// Find and replace inside docs: highlights every match, steps through them, replaces one or all.
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';

export const searchKey = new PluginKey<{ term: string; caseSensitive: boolean; index: number; results: { from: number; to: number }[] }>('drift-search');

function find(doc: PMNode, term: string, caseSensitive: boolean) {
  const results: { from: number; to: number }[] = [];
  if (!term) return results;
  const needle = caseSensitive ? term : term.toLowerCase();
  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    const hay = caseSensitive ? node.text : node.text.toLowerCase();
    for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) results.push({ from: pos + i, to: pos + i + needle.length });
  });
  return results;
}

export const DocSearch = Extension.create({
  name: 'driftSearch',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: searchKey,
        state: {
          init: () => ({ term: '', caseSensitive: false, index: 0, results: [] as { from: number; to: number }[] }),
          apply(tr, prev) {
            const meta = tr.getMeta(searchKey) as Partial<typeof prev> | undefined;
            const next = { ...prev, ...(meta ?? {}) };
            if (meta || tr.docChanged) next.results = find(tr.doc, next.term, next.caseSensitive);
            if (next.index >= next.results.length) next.index = 0;
            return next;
          },
        },
        props: {
          decorations(state) {
            const s = searchKey.getState(state);
            if (!s?.term || !s.results.length) return DecorationSet.empty;
            return DecorationSet.create(state.doc, s.results.map((r, i) => Decoration.inline(r.from, r.to, { class: i === s.index ? 'find-hit current' : 'find-hit' })));
          },
        },
      }),
    ];
  },
});

import type { Editor } from '@tiptap/core';

export function setSearch(editor: Editor, term: string, caseSensitive = false) {
  editor.view.dispatch(editor.state.tr.setMeta(searchKey, { term, caseSensitive, index: 0 }));
  goTo(editor, 0);
}
export function searchInfo(editor: Editor) {
  const s = searchKey.getState(editor.state);
  return { count: s?.results.length ?? 0, index: s?.index ?? 0 };
}
function goTo(editor: Editor, index: number) {
  const s = searchKey.getState(editor.state);
  if (!s || !s.results.length) return;
  const i = (index + s.results.length) % s.results.length;
  const r = s.results[i];
  const tr = editor.state.tr.setMeta(searchKey, { index: i }).setSelection(TextSelection.create(editor.state.doc, r.from, r.to)).scrollIntoView();
  editor.view.dispatch(tr);
}
export function searchStep(editor: Editor, dir: 1 | -1) {
  const s = searchKey.getState(editor.state);
  if (s) goTo(editor, s.index + dir);
}
export function replaceOne(editor: Editor, text: string) {
  const s = searchKey.getState(editor.state);
  if (!s || !s.results.length) return;
  const r = s.results[s.index];
  editor.view.dispatch(editor.state.tr.insertText(text, r.from, r.to));
  goTo(editor, s.index);
}
export function replaceAll(editor: Editor, text: string): number {
  const s = searchKey.getState(editor.state);
  if (!s || !s.results.length) return 0;
  let tr = editor.state.tr;
  for (const r of [...s.results].reverse()) tr = tr.insertText(text, r.from, r.to);
  editor.view.dispatch(tr);
  return s.results.length;
}
