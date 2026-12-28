// Suggested edits in documents (.ddoc; Dec 20, 2026, the last round; design: docs/superpowers/specs/2026-12-20-last-round-design.md).
// With Suggest on, nothing you type or delete changes the doc for real: new words get a `suggestIns` mark and deleted words come back
// with a `suggestDel` mark (struck through), each with who and when. Accept or Reject one change, or all. Word gets real tracked
// changes (docx.ts). Loaded with the doc editor only.
import { Extension, Mark, mergeAttributes } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Mapping, ReplaceStep } from '@tiptap/pm/transform';
import type { Mark as PMMark, Node as PMNode, Slice } from '@tiptap/pm/model';

export const suggestKey = new PluginKey('drift-suggest');
const sid = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const sugAttrs = () => ({
  id: { default: null, parseHTML: (el: HTMLElement) => el.getAttribute('data-sug'), renderHTML: (a: Record<string, unknown>) => ({ 'data-sug': a.id }) },
  by: { default: 'Someone', parseHTML: (el: HTMLElement) => el.getAttribute('data-by') ?? 'Someone', renderHTML: (a: Record<string, unknown>) => ({ 'data-by': a.by }) },
  color: { default: '#89B4FA', parseHTML: (el: HTMLElement) => el.getAttribute('data-color') ?? '#89B4FA', renderHTML: (a: Record<string, unknown>) => ({ 'data-color': a.color, style: `--sc: ${safeColor(a.color)}` }) },
  at: { default: 0, parseHTML: (el: HTMLElement) => Number(el.getAttribute('data-at')) || 0, renderHTML: (a: Record<string, unknown>) => ({ 'data-at': a.at }) },
});
/** Only a plain color goes into a style (a doc can come from someone else). */
const safeColor = (c: unknown) => (typeof c === 'string' && /^(#[0-9a-f]{3,8}|var\(--[a-z]+\))$/i.test(c) ? c : 'var(--accent)');

export const SuggestIns = Mark.create({
  name: 'suggestIns',
  inclusive: false,
  addAttributes: sugAttrs,
  parseHTML: () => [{ tag: 'ins[data-sug]' }],
  renderHTML: ({ HTMLAttributes }) => ['ins', mergeAttributes(HTMLAttributes, { class: 'sugins' }), 0],
});
export const SuggestDel = Mark.create({
  name: 'suggestDel',
  inclusive: false,
  addAttributes: sugAttrs,
  parseHTML: () => [{ tag: 'del[data-sug]' }],
  renderHTML: ({ HTMLAttributes }) => ['del', mergeAttributes(HTMLAttributes, { class: 'sugdel' }), 0],
});

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    suggest: {
      setSuggesting: (on: boolean) => ReturnType;
      acceptSuggestion: (id: string) => ReturnType;
      rejectSuggestion: (id: string) => ReturnType;
      acceptAllSuggestions: () => ReturnType;
      rejectAllSuggestions: () => ReturnType;
    };
  }
}

const isSug = (m: PMMark) => m.type.name === 'suggestIns' || m.type.name === 'suggestDel';
/** What a deleted slice holds: any words at all (a join of two paragraphs has none), and whether all of them are my own new words
 *  (those really go away, nobody has to accept a change to a change). */
export function cutKind(slice: Slice, me: string): 'none' | 'mine' | 'theirs' {
  let text = false, other = false;
  slice.content.descendants((n) => {
    if (n.isText || (n.isInline && n.isLeaf)) { text = true; if (!n.marks.some((m) => m.type.name === 'suggestIns' && m.attrs.by === me)) other = true; }
    return !other;
  });
  return !text ? 'none' : other ? 'theirs' : 'mine';
}
/** A change next to `from`..`to` by the same person and kind, so a word typed letter by letter is one change (same id and time,
 *  which also lets the letters join into one piece of text). */
function near(doc: PMNode, from: number, to: number, kind: string, me: string): { id: string; at: number } | null {
  const look = (n: PMNode | null | undefined) => n?.marks.find((m) => m.type.name === kind && m.attrs.by === me);
  const m = look(doc.resolve(Math.max(0, Math.min(from, doc.content.size))).nodeBefore) ?? look(doc.resolve(Math.max(0, Math.min(to, doc.content.size))).nodeAfter);
  return m ? { id: String(m.attrs.id), at: Number(m.attrs.at) || 0 } : null;
}
const skipTr = (tr: Transaction) => !!(tr.getMeta(suggestKey) || tr.getMeta('preventUpdate') || tr.getMeta('y-sync$') || tr.getMeta('history$')
  || tr.getMeta('appendedTransaction') || tr.getMeta('addToHistory') === false);

export interface SuggestOptions { me: () => { name: string; color: string } }

export const Suggest = Extension.create<SuggestOptions, { on: boolean }>({
  name: 'suggest',
  addOptions: () => ({ me: () => ({ name: 'Me', color: '#89B4FA' }) }),
  addStorage: () => ({ on: false }),
  addCommands() {
    return {
      setSuggesting: (on: boolean) => () => { this.storage.on = on; return true; },
      acceptSuggestion: (id: string) => ({ state, dispatch }) => settle(state, dispatch, (m) => m.attrs.id === id, true),
      rejectSuggestion: (id: string) => ({ state, dispatch }) => settle(state, dispatch, (m) => m.attrs.id === id, false),
      acceptAllSuggestions: () => ({ state, dispatch }) => settle(state, dispatch, () => true, true),
      rejectAllSuggestions: () => ({ state, dispatch }) => settle(state, dispatch, () => true, false),
    };
  },
  addProseMirrorPlugins() {
    const ext = this;
    return [new Plugin({
      key: suggestKey,
      appendTransaction(trs, old, state) {
        if (!ext.storage.on) return null;
        const me = ext.options.me();
        const ins = state.schema.marks.suggestIns, del = state.schema.marks.suggestDel;
        if (!ins || !del) return null;
        const fix = state.tr;
        const at = Date.now();
        let changed = false;
        trs.forEach((tr, ti) => {
          if (!tr.docChanged || skipTr(tr)) return;
          // From the end of this transaction to the state now (later transactions in the same batch).
          const later = new Mapping();
          for (const t of trs.slice(ti + 1)) later.appendMapping(t.mapping);
          const toNow = (p: number, assoc: number) => fix.mapping.map(later.map(p, assoc), assoc);
          const news: [number, number][] = [];
          const gone: { at: number; slice: Slice; back: boolean }[] = [];
          tr.steps.forEach((step, i) => {
            if (!(step instanceof ReplaceStep)) return; // marks, wraps and lifts aren't word changes
            const s = step as unknown as { from: number; to: number; slice: Slice };
            const before = tr.docs[i];
            if (s.from === 0 && s.to === before.content.size) return; // the whole doc swapped (a reload), never a suggestion
            const rest = tr.mapping.slice(i + 1);
            if (s.slice.size) news.push([rest.map(s.from, 1), rest.map(s.from + s.slice.size, -1)]);
            if (s.to > s.from) {
              const slice = before.slice(s.from, s.to);
              if (cutKind(slice, me.name) === 'theirs') {
                const sel = (i === 0 ? old : null)?.selection;
                gone.push({ at: rest.map(s.from, -1), slice, back: !!sel && sel.empty && sel.head === s.to && !s.slice.size });
              }
            }
          });
          // Deleted words come back, struck through, where they were (before any new words typed over them).
          for (const g of gone) {
            const p = toNow(g.at, -1);
            const n0 = fix.steps.length;
            try { fix.replace(p, p, g.slice); } catch { continue; }
            const m = fix.mapping.slice(n0);
            const a = m.map(p, -1), b = m.map(p, 1);
            if (b <= a) continue;
            const n = near(fix.doc, a, b, 'suggestDel', me.name) ?? { id: sid(), at };
            fix.addMark(a, b, del.create({ id: n.id, by: me.name, color: me.color, at: n.at }));
            // Backspace leaves the cursor before what it struck out, so the next Backspace goes on to the letter before.
            if (g.back) fix.setSelection(TextSelection.create(fix.doc, a));
            else if (fix.selection.empty && fix.selection.from === a) fix.setSelection(TextSelection.create(fix.doc, b));
            changed = true;
          }
          for (const [x, y] of news) {
            const a = toNow(x, 1), b = toNow(y, -1);
            if (b <= a) continue;
            // Typing right where you struck words out makes one change of them: "changed X to Y".
            const n = near(fix.doc, a, b, 'suggestIns', me.name) ?? near(fix.doc, a, b, 'suggestDel', me.name) ?? { id: sid(), at };
            fix.removeMark(a, b, del); // typed inside struck words: new words are never struck themselves
            fix.addMark(a, b, ins.create({ id: n.id, by: me.name, color: me.color, at: n.at }));
            changed = true;
          }
        });
        if (!changed) return null;
        fix.setMeta(suggestKey, true);
        return fix;
      },
    })];
  },
});

/** Accept (keep new words, drop struck ones) or reject (the other way round) the changes `pick` chooses. */
function settle(state: EditorState, dispatch: ((tr: Transaction) => void) | undefined, pick: (m: PMMark) => boolean, accept: boolean): boolean {
  const tr = state.tr;
  const cut: [number, number][] = [];
  let any = false;
  state.doc.descendants((node, pos) => {
    if (!node.isInline) return true;
    for (const m of node.marks) {
      if (!isSug(m) || !pick(m)) continue;
      any = true;
      const drop = (m.type.name === 'suggestIns') !== accept;
      if (drop) cut.push([pos, pos + node.nodeSize]);
      else tr.removeMark(pos, pos + node.nodeSize, m);
    }
    return false;
  });
  if (!any) return false;
  // Join touching pieces, then cut from the end so earlier places don't move.
  cut.sort((a, b) => a[0] - b[0]);
  const joined: [number, number][] = [];
  for (const c of cut) { const l = joined[joined.length - 1]; if (l && c[0] <= l[1]) l[1] = Math.max(l[1], c[1]); else joined.push([...c]); }
  for (const [a, b] of joined.reverse()) tr.delete(tr.mapping.map(a), tr.mapping.map(b));
  if (dispatch) dispatch(tr.setMeta(suggestKey, true).scrollIntoView());
  return true;
}

export interface Suggestion { id: string; kind: 'add' | 'cut'; by: string; color: string; at: number; text: string; from: number; to: number }
/** Every change waiting in the doc, in reading order (one row per id and kind). */
export function suggestionsOf(doc: PMNode): Suggestion[] {
  const map = new Map<string, Suggestion>();
  doc.descendants((node, pos) => {
    if (!node.isInline) return true;
    for (const m of node.marks) {
      if (!isSug(m)) continue;
      const kind = m.type.name === 'suggestIns' ? 'add' : 'cut';
      const k = `${m.attrs.id}:${kind}`;
      const s = map.get(k);
      const text = node.isText ? node.text ?? '' : '▪';
      if (s) { s.text += text; s.to = pos + node.nodeSize; }
      else map.set(k, { id: String(m.attrs.id), kind, by: String(m.attrs.by), color: safeColor(m.attrs.color), at: Number(m.attrs.at) || 0, text, from: pos, to: pos + node.nodeSize });
    }
    return false;
  });
  return [...map.values()].sort((a, b) => a.from - b.from);
}
/** The id of the change under the cursor, if any (cheap: looks only at the letters on each side). */
export function suggestionIdAt(state: EditorState): string | null {
  const { $from } = state.selection;
  const m = [...($from.nodeAfter?.marks ?? []), ...($from.nodeBefore?.marks ?? [])].find(isSug);
  return m ? String(m.attrs.id) : null;
}
