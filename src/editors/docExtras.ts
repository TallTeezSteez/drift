// Extra doc features for templates: paragraph indent styles and page breaks.
import { Extension, Mark, Node, mergeAttributes } from '@tiptap/core';

export type ParaStyle = 'normal' | 'noindent' | 'hang' | 'title' | 'subtitle';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    paraStyle: { setParaStyle: (style: ParaStyle) => ReturnType };
    pageBreak: { setPageBreak: () => ReturnType };
  }
}

/** data-pstyle on paragraphs: "noindent" skips the first-line indent, "hang" is a hanging indent (works cited),
 *  "title" and "subtitle" are the doc's big title and the line under it (in the Style list; not headings, so not in the outline). */
export const ParaStyleExt = Extension.create({
  name: 'paraStyle',
  addGlobalAttributes() {
    return [{
      types: ['paragraph'],
      attributes: {
        pstyle: {
          default: null,
          parseHTML: (el) => el.getAttribute('data-pstyle'),
          renderHTML: (a) => (a.pstyle ? { 'data-pstyle': a.pstyle } : {}),
        },
      },
    }];
  },
  addCommands() {
    return {
      setParaStyle: (style) => ({ commands }) => commands.updateAttributes('paragraph', { pstyle: style === 'normal' ? null : style }),
    };
  },
});

/** A page break: a new page starts here when printed or exported to Word. */
export const PageBreak = Node.create({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  selectable: true,
  parseHTML: () => [{ tag: 'div[data-type="page-break"]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'page-break', class: 'pagebreak' })],
  addCommands() {
    return { setPageBreak: () => ({ commands }) => commands.insertContent({ type: this.name }) };
  },
  addKeyboardShortcuts() {
    return { 'Mod-Enter': () => this.editor.commands.setPageBreak() };
  },
});

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    blockIndent: { indent: () => ReturnType; outdent: () => ReturnType };
  }
}

/**
 * Indent / outdent (toolbar, Tab and Shift+Tab). In a list it moves the item in or out a level; anywhere else it
 * moves the whole paragraph or heading by half an inch (up to 8 steps).
 */
export const BlockIndent = Extension.create({
  name: 'blockIndent',
  addGlobalAttributes() {
    return [{
      types: ['paragraph', 'heading'],
      attributes: {
        indent: {
          default: 0,
          parseHTML: (el) => Number(el.getAttribute('data-indent')) || 0,
          renderHTML: (a) => (a.indent ? { 'data-indent': a.indent, style: `margin-left: ${a.indent * 0.5}in` } : {}),
        },
      },
    }];
  },
  addCommands() {
    const step = (d: number) => ({ editor, tr, state, dispatch }: any) => {
      if (editor.isActive('listItem')) return d > 0 ? editor.commands.sinkListItem('listItem') : editor.commands.liftListItem('listItem');
      if (editor.isActive('taskItem')) return d > 0 ? editor.commands.sinkListItem('taskItem') : editor.commands.liftListItem('taskItem');
      let changed = false;
      state.doc.nodesBetween(state.selection.from, state.selection.to, (node: any, pos: number) => {
        if (node.type.name !== 'paragraph' && node.type.name !== 'heading') return;
        const next = Math.max(0, Math.min(8, (node.attrs.indent || 0) + d));
        if (next !== (node.attrs.indent || 0)) { tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next }); changed = true; }
        return false;
      });
      if (changed && dispatch) dispatch(tr);
      return changed;
    };
    return { indent: () => step(1), outdent: () => step(-1) };
  },
  addKeyboardShortcuts() {
    // Tables keep Tab for moving between cells.
    return {
      Tab: () => (this.editor.isActive('table') ? false : this.editor.commands.indent()),
      'Shift-Tab': () => (this.editor.isActive('table') ? false : this.editor.commands.outdent()),
    };
  },
});

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    audioClip: { insertAudioClip: (attrs: { src: string; name: string }) => ReturnType };
  }
}

/** An audio clip in a doc: a play chip with a waveform. `src` is the file, relative to the doc. */
export const AudioClip = Node.create<{ load(src: string): Promise<string> }>({
  name: 'audioClip',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  draggable: true,
  addOptions: () => ({ load: async () => { throw new Error('no loader'); } }),
  addAttributes: () => ({ src: { default: '' }, name: { default: 'Audio' } }),
  parseHTML: () => [{ tag: 'span[data-type="audio-clip"]', getAttrs: (el) => ({ src: (el as HTMLElement).getAttribute('data-src'), name: (el as HTMLElement).getAttribute('data-name') }) }],
  renderHTML: ({ node }) => ['span', { 'data-type': 'audio-clip', 'data-src': node.attrs.src, 'data-name': node.attrs.name, class: 'audio-print' }, `🔊 ${node.attrs.name}`],
  addNodeView() {
    return ({ node }) => {
      // Loaded on demand so the chip code stays out of the startup bundle.
      const dom = document.createElement('span');
      dom.className = 'audioclip-host';
      void import('../ui/mediaChip').then(({ audioChip }) => dom.appendChild(audioChip(node.attrs.name, () => this.options.load(node.attrs.src))));
      return { dom };
    };
  },
  addCommands() {
    return { insertAudioClip: (attrs) => ({ commands }) => commands.insertContent({ type: this.name, attrs }) };
  },
});

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    commentMark: { setComment: (id: string) => ReturnType; removeComment: (id: string) => ReturnType };
  }
}

/** Highlight for commented text. The comments themselves live beside the doc (src/ui/Comments.tsx). */
export const CommentMark = Mark.create({
  name: 'comment',
  inclusive: false,
  excludes: '',
  addAttributes: () => ({ id: { default: null, parseHTML: (el) => el.getAttribute('data-comment'), renderHTML: (a) => ({ 'data-comment': a.id }) } }),
  parseHTML: () => [{ tag: 'span[data-comment]' }],
  renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { class: 'cmark' }), 0],
  addCommands() {
    return {
      setComment: (id) => ({ commands }) => commands.setMark(this.name, { id }),
      removeComment: (id) => ({ tr, state, dispatch }) => {
        state.doc.descendants((node, pos) => {
          const m = node.marks.find((x) => x.type.name === this.name && x.attrs.id === id);
          if (m) tr.removeMark(pos, pos + node.nodeSize, m);
        });
        if (dispatch) dispatch(tr);
        return true;
      },
    };
  },
});
