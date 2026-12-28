// Focus mode add-ons for notes and text files (CodeMirror). Loaded only when Focus mode starts.
// - Dim the rest: the lines of the paragraph you're in get `cm-fcur`; CSS fades every other line.
// - Typewriter: after you type or move with the keys, the cursor line scrolls to the middle.
import { RangeSetBuilder, type Extension } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';

const cur = Decoration.line({ class: 'cm-fcur' });
const blank = (s: string) => !s.trim();

function paragraph(view: EditorView): DecorationSet {
  const { doc } = view.state;
  const line = doc.lineAt(view.state.selection.main.head);
  const b = new RangeSetBuilder<Decoration>();
  if (blank(line.text)) { b.add(line.from, line.from, cur); return b.finish(); }
  let first = line.number, last = line.number;
  // A paragraph = the lines around the cursor up to a blank line (capped so a giant block stays cheap).
  while (first > 1 && line.number - first < 400 && !blank(doc.line(first - 1).text)) first--;
  while (last < doc.lines && last - line.number < 400 && !blank(doc.line(last + 1).text)) last++;
  for (let n = first; n <= last; n++) { const l = doc.line(n); b.add(l.from, l.from, cur); }
  return b.finish();
}

const dimPlugin = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = paragraph(view); }
  update(u: ViewUpdate) { if (u.docChanged || u.selectionSet) this.decorations = paragraph(u.view); }
}, { decorations: (v) => v.decorations });

const typewriter = EditorView.updateListener.of((u) => {
  if (!u.docChanged && !u.selectionSet) return;
  // Clicking somewhere shouldn't make the page jump; typing and arrow keys should.
  if (u.transactions.some((t) => t.isUserEvent('select.pointer'))) return;
  const v = u.view;
  requestAnimationFrame(() => {
    if (!v.dom.isConnected) return;
    v.dispatch({ effects: EditorView.scrollIntoView(v.state.selection.main.head, { y: 'center' }) });
  });
});

export function focusExtension(o: { typewriter: boolean; dim: boolean }): Extension {
  return [o.dim ? dimPlugin : [], o.typewriter ? typewriter : [], EditorView.editorAttributes.of({ class: 'cm-focusmode' })];
}
