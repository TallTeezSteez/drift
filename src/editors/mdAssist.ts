// Markdown helpers for the note editor:
// - autocomplete: type "/" for blocks (heading, table, checklist…), "[[" for a link to another note, "```" for a
//   code language, and markdown starts like "- [" or "|" get finished for you. Tab or Enter accepts.
// - [[note links]] are highlighted; Ctrl+click opens them (and normal links / web addresses).
import { getSettings } from '../lib/settings';
import { autocompletion, snippetCompletion, type Completion, type CompletionContext, type CompletionResult, acceptCompletion } from '@codemirror/autocomplete';
import { Decoration, EditorView, MatchDecorator, ViewPlugin, type DecorationSet, type ViewUpdate, keymap } from '@codemirror/view';
import { Prec, type Extension } from '@codemirror/state';
import { CODE_LANGS } from './codeTheme';
import '../lib/peekHook'; // link preview on hover: loads the card on the first hover over a page link

export interface AssistHooks {
  noteNames(): { label: string; detail?: string }[];
  openLink(target: string, wiki: boolean): void;
  /** Heading links on: the headings of the page typed before "#" ("" = this page). null = page not found. Off = leave out. */
  headings?(page: string): Promise<string[] | null>;
  /** Makes a board or a table of pages next to this page and gives its name, for the / menu to put in. */
  make?(kind: 'board' | 'base'): Promise<string | null>;
}

const today = () => new Date().toISOString().slice(0, 10);

const BASIC: Completion[] = [
  snippetCompletion('# ${Heading}', { label: '/h1', detail: 'Heading 1', type: 'keyword' }),
  snippetCompletion('## ${Heading}', { label: '/h2', detail: 'Heading 2', type: 'keyword' }),
  snippetCompletion('### ${Heading}', { label: '/h3', detail: 'Heading 3', type: 'keyword' }),
  snippetCompletion('#### ${Heading}', { label: '/h4', detail: 'Heading 4', type: 'keyword' }),
  snippetCompletion('##### ${Heading}', { label: '/h5', detail: 'Heading 5', type: 'keyword' }),
  snippetCompletion('###### ${Heading}', { label: '/h6', detail: 'Heading 6', type: 'keyword' }),
  snippetCompletion('**${bold}**', { label: '/bold', detail: 'Bold  (Ctrl+B)', type: 'keyword' }),
  snippetCompletion('*${italic}*', { label: '/italic', detail: 'Italic  (Ctrl+I)', type: 'keyword' }),
  snippetCompletion('~~${crossed out}~~', { label: '/strike', detail: 'Strikethrough', type: 'keyword' }),
  snippetCompletion('==${highlighted}==', { label: '/highlight', detail: 'Highlight', type: 'keyword' }),
  snippetCompletion('<u>${underlined}</u>', { label: '/underline', detail: 'Underline', type: 'keyword' }),
  snippetCompletion('`${code}`', { label: '/inline', detail: 'Inline code', type: 'keyword' }),
  snippetCompletion('^${up}^', { label: '/sup', detail: 'Superscript  x²', type: 'keyword' }),
  snippetCompletion('~${down}~', { label: '/sub', detail: 'Subscript  H₂O', type: 'keyword' }),
  snippetCompletion('[^${1}]', { label: '/footnote', detail: 'Footnote mark (add [^1]: text at the bottom)', type: 'keyword' }),
  snippetCompletion('[^${1}]: ${footnote text}', { label: '/footnotetext', detail: 'Footnote text', type: 'keyword' }),
  snippetCompletion('$${x^2}$', { label: '/math', detail: 'Math in a line  $x^2$', type: 'keyword' }),
  snippetCompletion('$$\n${E = mc^2}\n$$\n', { label: '/mathblock', detail: 'Math block', type: 'keyword' }),
  snippetCompletion('> [!${note}]- ${Title}\n> ${}', { label: '/fold', detail: 'Foldable callout', type: 'keyword' }),
  snippetCompletion('<details>\n<summary>${Click to open}</summary>\n\n${}\n\n</details>\n', { label: '/details', detail: 'Collapsible section', type: 'keyword' }),
  snippetCompletion('%%${hidden comment}%%', { label: '/comment', detail: 'Hidden comment (not shown in preview)', type: 'keyword' }),
  snippetCompletion('![[${picture.png}]]', { label: '/embed', detail: 'Embed a picture (Obsidian style)', type: 'keyword' }),
  snippetCompletion('<kbd>${Ctrl}</kbd>', { label: '/key', detail: 'Keyboard key', type: 'keyword' }),
  snippetCompletion('#${tag}', { label: '/tag', detail: 'Inline #tag', type: 'keyword' }),
  snippetCompletion('<${https://}>', { label: '/url', detail: 'Plain web address link', type: 'keyword' }),
  snippetCompletion('  \n', { label: '/break', detail: 'Line break (two spaces, then Enter)', type: 'keyword' }),
  { label: '/escape', detail: 'Show a symbol as-is (\\* \\# \\_)', type: 'keyword', apply: '\\' } as Completion,
  snippetCompletion('- [ ] ${task}', { label: '/todo', detail: 'Checklist', type: 'keyword' }),
  snippetCompletion('- ${item}', { label: '/bullet', detail: 'Bullet list', type: 'keyword' }),
  snippetCompletion('1. ${item}', { label: '/number', detail: 'Numbered list', type: 'keyword' }),
  snippetCompletion('| ${Column 1} | ${Column 2} | ${Column 3} |\n| --- | --- | --- |\n| ${} |  |  |\n', { label: '/table', detail: 'Table', type: 'keyword' }),
  snippetCompletion('```${language}\n${}\n```', { label: '/code', detail: 'Code block', type: 'keyword' }),
  snippetCompletion('```mermaid\nflowchart LR\n  A[${Thermostat calls}] --> B{Furnace lights?}\n  B -- Yes --> C[Blower on]\n  B -- No --> D[Check the igniter]\n```\n${}',
    { label: '/diagram', detail: 'Diagram from text (flowchart starter)', type: 'keyword' }),
  snippetCompletion('> ${quote}', { label: '/quote', detail: 'Quote', type: 'keyword' }),
  snippetCompletion('> [!${note}] ${Title}\n> ${}', { label: '/callout', detail: 'Callout box (Obsidian style)', type: 'keyword' }),
  snippetCompletion('[[${note}]]', { label: '/link', detail: 'Link to a page', type: 'keyword' }),
  snippetCompletion('[${text}](https://${})', { label: '/web', detail: 'Link to a website', type: 'keyword' }),
  snippetCompletion('![${description}](${})', { label: '/image', detail: 'Picture', type: 'keyword' }),
  snippetCompletion('---\n', { label: '/line', detail: 'Divider', type: 'keyword' }),
  { label: '/date', detail: "Today's date", type: 'keyword', apply: () => today() } as Completion,
  { label: '/now', detail: 'Date and time', type: 'keyword', apply: () => new Date().toLocaleString() } as Completion,
];

/** What "/" shows before you type a letter. */
const FIRST = ['/h1', '/h2', '/h3', '/todo', '/bullet', '/number', '/table', '/board', '/pages', '/quote', '/line', '/link', '/image', '/code', '/date'];

function complete(hooks: AssistHooks) {
  return (ctx: CompletionContext): CompletionResult | null | Promise<CompletionResult | null> => {
    const line = ctx.state.doc.lineAt(ctx.pos);
    const before = line.text.slice(0, ctx.pos - line.from);

    // [[ -> notes
    const wiki = /\[\[([^\]\n]*)$/.exec(before);
    if (wiki) {
      const from = ctx.pos - wiki[1].length;
      const after = ctx.state.sliceDoc(ctx.pos, ctx.pos + 2);
      const notes: CompletionResult = {
        from,
        options: hooks.noteNames().map((n) => ({ label: n.label, detail: n.detail, type: 'text', apply: after === ']]' ? n.label : `${n.label}]]` })),
        // Heading links on: typing "#" (or "|") asks again, so the heading list shows the moment "#" is typed.
        validFor: hooks.headings ? /^[^\]\n#|]*$/ : /^[^\]\n]*$/,
      };
      // [[Page# -> that page's headings (heading links on); a page name with "#" in it still gets the notes list.
      const hash = wiki[1].lastIndexOf('#');
      if (hash >= 0 && !wiki[1].includes('|') && hooks.headings) {
        const typed = wiki[1].length - hash - 1;
        return hooks.headings(wiki[1].slice(0, hash).trim()).then((list) => (list === null ? notes : {
          from: ctx.pos - typed,
          options: list.map((h) => ({ label: h, type: 'text', detail: 'heading', apply: after === ']]' ? h : `${h}]]` })),
          validFor: /^[^\]\n#|]*$/,
        }), () => notes);
      }
      return notes;
    }
    // ``` -> languages
    const fence = /^\s*```([\w#+.-]*)$/.exec(before);
    if (fence) {
      // Language list, then the cursor lands inside the new block. Typing "c#", "c++" or "vb.net" works too.
      const closed = /^\s*```/.test(ctx.state.doc.lines > line.number ? ctx.state.doc.line(line.number + 1).text : '');
      return {
        from: ctx.pos - fence[1].length,
        options: CODE_LANGS.map((l) => snippetCompletion(closed ? l.label : `${l.label}\n\${}\n\`\`\``, { label: l.label, detail: l.name, type: 'constant' })),
        validFor: /^[\w#+.-]*$/,
      };
    }
    // / -> blocks (at the start of a line or after a space)
    const slash = /(?:^|\s)(\/\w*)$/.exec(before);
    if (slash) {
      // Plain names. Just "/" = the dozen used most, in order; letters look through all of them, by name and by short word.
      const w = slash[1].slice(1).toLowerCase();
      const plain = (b: Completion) => ({ ...b, displayLabel: (b.detail ?? b.label).replace(/ {2}.*$|\s*\([^)]*\)$/g, ''), detail: undefined });
      const hit = (b: Completion) => { const d = (b.detail ?? '').toLowerCase(); return b.label.startsWith(`/${w}`) ? (FIRST.includes(b.label) ? -1 : 0) : d.startsWith(w) ? 1 : d.split(/\W+/).some((x) => x.startsWith(w)) ? 2 : 9; };
      const made = (kind: 'board' | 'base') => (view: EditorView, _c: Completion, from: number, to: number) => {
        view.dispatch({ changes: { from, to }, userEvent: 'input' });
        void hooks.make?.(kind).then((name) => {
          if (!name || !view.dom.isConnected) return;
          const l = view.state.doc.lineAt(Math.min(from, view.state.doc.length));
          const text = `${l.length ? '\n' : ''}![[${name}]]\n`, at = l.to;
          view.dispatch({ changes: { from: at, insert: text }, selection: { anchor: at + text.length }, userEvent: 'input.newblock' });
          view.focus();
        });
      };
      // Writing without symbols: an empty table, drawn, with its first box ready to type in (cleanWrite.ts). Off = the text one to fill in.
      const grid = (view: EditorView, _c: Completion, from: number, to: number) => {
        const l = view.state.doc.lineAt(from), alone = l.from === from;
        const up = alone && l.number > 1 && view.state.doc.line(l.number - 1).length > 0;
        const text = `${!alone || up ? (alone ? '\n' : '\n\n') : ''}|  |  |  |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |\n\n`;
        view.dispatch({ changes: { from, to, insert: text }, selection: { anchor: from + text.length }, userEvent: 'input.newtable' });
      };
      const base = getSettings().cleanWrite === false ? BASIC : BASIC.map((b) => (b.label === '/table' ? { ...b, apply: grid } : b));
      const BLOCKS = hooks.make ? [...base, { label: '/board', detail: 'Board to draw on', apply: made('board') }, { label: '/pages', detail: 'Table of pages', apply: made('base') }] : base;
      const options = w ? BLOCKS.map((b) => ({ b, n: hit(b) })).filter((x) => x.n < 9).sort((a, b) => a.n - b.n).map((x) => plain(x.b)) : FIRST.flatMap((l) => BLOCKS.find((b) => b.label === l) ?? []).map(plain);
      return { from: ctx.pos - slash[1].length, options, filter: false };
    }
    // Finish common markdown starts
    if (/^\s*[-*] \[$/.test(before)) return { from: ctx.pos - 1, options: [{ label: '[ ] ', detail: 'checkbox', apply: '[ ] ' }, { label: '[x] ', detail: 'done', apply: '[x] ' }] };
    if (/^\|$/.test(before.trim()) && before.trim() === '|') return { from: ctx.pos - 1, options: [BASIC.find((b) => b.label === '/table')!].map((b) => ({ ...b, label: '| table |' })) };
    if (/^>\s?\[!$/.test(before.trim())) return { from: ctx.pos, options: ['note', 'tip', 'warning', 'important', 'todo'].map((k) => ({ label: k, apply: `${k}] ` })) };
    return null;
  };
}

// [[note]] highlighting
const wikiMatcher = new MatchDecorator({
  regexp: /\[\[([^\]\n]+)\]\]/g,
  decoration: () => Decoration.mark({ class: 'md-wikilink', attributes: { title: 'Ctrl+click to open' } }),
});
const wikiPlugin = ViewPlugin.fromClass(class {
  decorations: DecorationSet;
  constructor(view: EditorView) { this.decorations = wikiMatcher.createDeco(view); }
  update(u: ViewUpdate) { this.decorations = wikiMatcher.updateDeco(u, this.decorations); }
}, { decorations: (v) => v.decorations });

function linkAt(view: EditorView, pos: number, deep: boolean): { target: string; wiki: boolean } | null {
  const line = view.state.doc.lineAt(pos);
  const off = pos - line.from;
  // Heading links on: the whole target ("Page#Heading", "#Heading"); off: the page name only, as before.
  for (const m of line.text.matchAll(deep ? /\[\[([^\]|\n]+)[^\]\n]*\]\]/g : /\[\[([^\]|#\n]+)[^\]\n]*\]\]/g)) if (off >= m.index! && off <= m.index! + m[0].length) return { target: m[1].trim(), wiki: true };
  for (const m of line.text.matchAll(/\[[^\]\n]*\]\(([^)\s]+)\)/g)) if (off >= m.index! && off <= m.index! + m[0].length) return { target: m[1], wiki: false };
  for (const m of line.text.matchAll(/https?:\/\/[^\s)>\]]+/g)) if (off >= m.index! && off <= m.index! + m[0].length) return { target: m[0], wiki: false };
  return null;
}

export function markdownAssist(hooks: () => AssistHooks): Extension {
  const h: AssistHooks = { noteNames: () => hooks().noteNames(), openLink: (t, w) => hooks().openLink(t, w), make: (k) => hooks().make?.(k) ?? Promise.resolve(null) };
  // Asked each time, so switching heading links off in Settings takes effect at once.
  const complete1 = complete({ ...h, get headings() { return hooks().headings; } } as AssistHooks);
  return [
    autocompletion({ override: [complete1], icons: false, defaultKeymap: true, activateOnTyping: true }),
    Prec.highest(keymap.of([{ key: 'Tab', run: acceptCompletion }])),
    wikiPlugin,
    EditorView.domEventHandlers({
      mousedown(e, view) {
        // Writing without symbols: a link is just its words, so a plain click opens it (arrow keys get you inside to change it).
        const plain = e.button === 0 && !e.shiftKey && !e.altKey && getSettings().cleanWrite !== false && !!(e.target as HTMLElement).closest?.('.md-wikilink');
        if (!(e.ctrlKey || e.metaKey) && !plain) return false;
        const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
        if (pos === null) return false;
        const link = linkAt(view, pos, !!hooks().headings);
        if (!link) return false;
        e.preventDefault();
        h.openLink(link.target, link.wiki);
        return true;
      },
    }),
  ];
}

// Bracket closing rides along, so CodeMirror's autocomplete package stays out of the startup bundle (MarkdownEditor loads this file late).
export { closeBrackets } from '@codemirror/autocomplete';
