// Markdown -> HTML for preview, print, export and "Make a doc". Loaded on demand.
// Everything GitHub and Obsidian markdown can do: headings 1-6, bold, italic, strikethrough, ==highlight==,
// ^superscript^, ~subscript~, `code`, code blocks, quotes, > [!note] callouts, lists, - [ ] checklists, tables,
// links, [[wikilinks]] (done by the caller), images and ![[embeds]], footnotes [^1], $math$ and $$math$$,
// %%comments%% (hidden), horizontal lines, and plain HTML like <details>, <kbd>, <u>.
import { Marked, type TokenizerAndRendererExtension } from 'marked';
import markedFootnote from 'marked-footnote';
import DOMPurify from 'dompurify';
import { getSettings } from './settings';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const highlight: TokenizerAndRendererExtension = {
  name: 'highlight', level: 'inline',
  start: (src) => src.indexOf('=='),
  tokenizer(src) {
    const m = /^==(?=\S)([\s\S]*?\S)==/.exec(src);
    if (m) return { type: 'highlight', raw: m[0], tokens: this.lexer.inlineTokens(m[1]) };
  },
  renderer(t) { return `<mark>${this.parser.parseInline(t.tokens ?? [])}</mark>`; },
};

const sup: TokenizerAndRendererExtension = {
  name: 'sup', level: 'inline',
  start: (src) => src.indexOf('^'),
  tokenizer(src) {
    const m = /^\^(?!\[)([^\s^]+)\^/.exec(src);
    if (m) return { type: 'sup', raw: m[0], text: m[1] };
  },
  renderer: (t) => `<sup>${esc(t.text)}</sup>`,
};

const sub: TokenizerAndRendererExtension = {
  name: 'sub', level: 'inline',
  start: (src) => { const i = src.search(/(?<!~)~(?!~)/); return i < 0 ? undefined : i; },
  tokenizer(src) {
    const m = /^~(?!~)([^\s~]+)~(?!~)/.exec(src);
    if (m) return { type: 'sub', raw: m[0], text: m[1] };
  },
  renderer: (t) => `<sub>${esc(t.text)}</sub>`,
};

const comment: TokenizerAndRendererExtension = {
  name: 'comment', level: 'inline',
  start: (src) => src.indexOf('%%'),
  tokenizer(src) {
    const m = /^%%[\s\S]*?%%/.exec(src);
    if (m) return { type: 'comment', raw: m[0] };
  },
  renderer: () => '',
};

// Math: kept as marked-up placeholders, then KaTeX draws them (loaded only when a note has math).
const mathBlock: TokenizerAndRendererExtension = {
  name: 'mathBlock', level: 'block',
  start: (src) => src.indexOf('$$'),
  tokenizer(src) {
    const m = /^\$\$([\s\S]+?)\$\$(?:\n|$)/.exec(src);
    if (m) return { type: 'mathBlock', raw: m[0], text: m[1].trim() };
  },
  renderer: (t) => `<div class="math" data-display="1">${esc(t.text)}</div>`,
};
const mathInline: TokenizerAndRendererExtension = {
  name: 'mathInline', level: 'inline',
  start: (src) => src.indexOf('$'),
  tokenizer(src) {
    const m = /^\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/.exec(src);
    if (m) return { type: 'mathInline', raw: m[0], text: m[1] };
  },
  renderer: (t) => `<span class="math">${esc(t.text)}</span>`,
};

const CALLOUT_ICON: Record<string, string> = {
  note: 'ℹ️', info: 'ℹ️', tip: '💡', hint: '💡', important: '❗', warning: '⚠️', caution: '⚠️', danger: '⛔', error: '⛔',
  bug: '🐞', example: '📋', quote: '❝', success: '✅', check: '✅', done: '✅', question: '❓', help: '❓', faq: '❓',
  todo: '☑️', abstract: '📄', summary: '📄', tldr: '📄', failure: '❌', fail: '❌', missing: '❌',
};

const EXT = [mathBlock, mathInline, highlight, sup, sub, comment];
// Callout bodies are drawn with a second parser, so the main one's footnote list isn't reset.
const inner = new Marked({ gfm: true, breaks: false });
inner.use({ extensions: EXT });
const md = new Marked({ gfm: true, breaks: false });
md.use(markedFootnote({ description: 'Footnotes' }));
md.use({ extensions: EXT });
md.use({
  renderer: {
    // > [!note] Title   (Obsidian and GitHub callouts). Add - or + after ] to make it foldable.
    blockquote(t) {
      const first = t.tokens[0];
      const m = first?.type === 'paragraph' ? /^\[!(\w+)\]([-+]?)[ \t]*([^\n]*)\n?/.exec(first.raw) : null;
      if (!m) return false;
      const kind = m[1].toLowerCase();
      const title = m[3] || kind[0].toUpperCase() + kind.slice(1);
      const rest = t.raw.replace(/^>\s?\[![^\n]*\n?/, '').replace(/^>\s?/gm, '');
      const body = rest.trim() ? (inner.parse(rest, { async: false }) as string) : '';
      const head = `<span class="callout-icon">${CALLOUT_ICON[kind] ?? 'ℹ️'}</span> ${esc(title)}`;
      if (m[2]) return `<details class="callout" data-callout="${kind}"${m[2] === '+' ? ' open' : ''}><summary class="callout-title">${head}</summary>${body}</details>`;
      return `<div class="callout" data-callout="${kind}"><div class="callout-title">${head}</div>${body}</div>`;
    },
  },
});

/** ![[picture.png]] and ![[picture.png|300]] -> normal markdown images. */
function embeds(src: string): string {
  return src.replace(/!\[\[([^\]|\n]+?\.(?:png|jpe?g|gif|webp|svg|bmp))(?:\|(\d+))?\]\]/gi,
    (_m, file: string, w?: string) => { const u = encodeURI(file.trim()).replace(/\(/g, '%28').replace(/\)/g, '%29'); return w ? `<img src="${u}" width="${w}" alt="">` : `![](${u})`; });
}

export async function render(src: string): Promise<string> {
  let html = md.parse(embeds(src), { async: false }) as string;
  if (html.includes('class="math"')) html = await drawMath(html);
  // ```mermaid blocks become drawn diagrams (textDiagrams.ts and Mermaid load only when a page has one; Settings > Editor).
  let diagrams: { fill(clean: string): string } | null = null;
  if (html.includes('<pre><code class="language-mermaid">') && getSettings().textDiagrams !== false) {
    try { const d = await (await import('./textDiagrams')).drawAll(html); html = d.html; diagrams = d; } catch { /* stays a code block */ }
  }
  if (html.includes('<pre><code')) html = await (await import('./codeHighlight')).highlightHtml(html); // code colors, loaded only when needed
  return diagrams ? diagrams.fill(clean(html)) : clean(html);
}

// Notes can come from other people (shared notes, imports, form answers), so the HTML is cleaned before it's shown:
// no scripts, frames, forms, styles blocks or page-level tags. Normal note HTML (<details>, <kbd>, <u>, tables,
// checkboxes, images, KaTeX math) stays.
const FORBID_TAGS = ['script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed', 'form', 'button', 'textarea', 'select', 'option', 'meta', 'link', 'base', 'template'];
function clean(html: string): string {
  return DOMPurify.sanitize(html, { FORBID_TAGS, FORBID_ATTR: ['formaction', 'action', 'srcset', 'ping'], ALLOW_UNKNOWN_PROTOCOLS: false });
}

async function drawMath(html: string): Promise<string> {
  const [{ default: katex }] = await Promise.all([import('katex'), import('katex/dist/katex.min.css')]);
  const un = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const draw = (tex: string, display: boolean) => {
    try { return katex.renderToString(un(tex), { displayMode: display, throwOnError: false, output: 'html' }); } catch { return esc(tex); }
  };
  return html
    .replace(/<div class="math" data-display="1">([\s\S]*?)<\/div>/g, (_m, t: string) => `<div class="math-block">${draw(t, true)}</div>`)
    .replace(/<span class="math">([\s\S]*?)<\/span>/g, (_m, t: string) => draw(t, false));
}
