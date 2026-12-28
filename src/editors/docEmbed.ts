// A board, a diagram or a table of pages inside a document. The file itself stays its own page next to the doc; the doc only holds
// its name. What shows is drawn by the app (src/fresh/PageEmbed.tsx), the same way as in a page. Print and Word: lib/embedOut.tsx.
import { Node, mergeAttributes } from '@tiptap/core';

declare module '@tiptap/core' { interface Commands<ReturnType> { driftEmbed: { insertEmbed: (target: string) => ReturnType } } }
export const DocEmbed = Node.create<{ mount(el: HTMLElement, target: string): () => void }>({
  name: 'driftEmbed', group: 'block', atom: true, selectable: true,
  addOptions: () => ({ mount: () => () => undefined }),
  addAttributes: () => ({ target: { default: '', parseHTML: (el) => el.getAttribute('data-target') ?? '', renderHTML: (a) => ({ 'data-target': a.target }) } }),
  parseHTML: () => [{ tag: 'div[data-type="drift-embed"]' }],
  renderHTML: ({ node, HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'drift-embed' }), String(node.attrs.target)],
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('div'); dom.className = 'cw-embed docembed'; dom.contentEditable = 'false';
      const off = this.options.mount(dom, String(node.attrs.target));
      return { dom, ignoreMutation: () => true, stopEvent: (e) => (e.target as HTMLElement) !== dom, destroy: off, update: (n) => n.type === node.type && n.attrs.target === node.attrs.target };
    };
  },
  addCommands() { return { insertEmbed: (target) => ({ commands }) => commands.insertContent([{ type: this.name, attrs: { target } }, { type: 'paragraph' }]) }; },
});
