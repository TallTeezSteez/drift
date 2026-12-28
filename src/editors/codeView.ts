// Code blocks in the note editor: each ``` block sits in its own dark box with a monospace font and its language
// written small at the top right, so code is easy to pick out and read. Only the lines on screen are looked at.
import { syntaxTree } from '@codemirror/language';
import { RangeSetBuilder } from '@codemirror/state';
import { Decoration, ViewPlugin, type DecorationSet, type EditorView, type ViewUpdate } from '@codemirror/view';

function build(view: EditorView): DecorationSet {
  const b = new RangeSetBuilder<Decoration>();
  const { state } = view;
  const tree = syntaxTree(state);
  let lastLine = -1; // blocks can show up in two visible ranges; never add a line twice
  for (const { from, to } of view.visibleRanges) {
    tree.iterate({
      from, to,
      enter: (node) => {
        if (node.name !== 'FencedCode' && node.name !== 'CodeBlock') return;
        const first = state.doc.lineAt(node.from).number;
        const last = state.doc.lineAt(Math.max(node.from, node.to - 1)).number;
        let lang = '';
        if (node.name === 'FencedCode') {
          const info = node.node.getChild('CodeInfo');
          if (info) lang = state.sliceDoc(info.from, info.to).trim().split(/\s/)[0] ?? '';
        }
        for (let n = Math.max(first, lastLine + 1); n <= last; n++) {
          const line = state.doc.line(n);
          if (line.to < from && n !== first) continue;
          if (line.from > to) break;
          const cls = `cm-codeblock${n === first ? ' cm-codeblock-start' : ''}${n === last ? ' cm-codeblock-end' : ''}`;
          b.add(line.from, line.from, Decoration.line({ class: cls, attributes: n === first && lang ? { 'data-lang': lang } : {} }));
          lastLine = n;
        }
        return false;
      },
    });
  }
  return b.finish();
}

export const codeBlocks = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = build(view); }
  update(u: ViewUpdate) {
    if (u.docChanged || u.viewportChanged || syntaxTree(u.state) !== syntaxTree(u.startState)) this.decorations = build(u.view);
  }
}, { decorations: (v) => v.decorations });
