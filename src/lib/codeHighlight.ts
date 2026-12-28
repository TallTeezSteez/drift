// Colors code blocks on the finished page (preview, print, export, Make a doc). Loaded only when a note has a code
// block, after mdhtml.ts. Same colors as the editor: the .syn-* classes from codeTheme.ts and the shared theme.
import { highlightCode } from '@lezer/highlight';
import { codeHighlighter, langKey } from '../editors/codeTheme';
import { findLanguage } from '../editors/mdLang';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

async function colorize(code: string, info: string): Promise<string> {
  const desc = info ? findLanguage(info) : null;
  if (!desc) return esc(code);
  try {
    const support = desc.support ?? await desc.load();
    const tree = support.language.parser.parse(code);
    let out = '';
    highlightCode(code, tree, codeHighlighter,
      (text, cls) => { out += cls ? `<span class="${cls}">${esc(text)}</span>` : esc(text); },
      () => { out += '\n'; });
    return out;
  } catch {
    return esc(code);
  }
}

/** <pre><code class="language-x">…</code></pre> -> <pre class="code" data-lang="x"><code>colored…</code></pre> */
export async function highlightHtml(html: string): Promise<string> {
  const re = /<pre><code(?: class="language-([^"]*)")?>([\s\S]*?)<\/code><\/pre>/g;
  const jobs: Promise<string>[] = [];
  html.replace(re, (_m, lang: string | undefined, body: string) => {
    const info = (lang ?? '').trim();
    jobs.push(colorize(unesc(body).replace(/\n$/, ''), info).then((inner) => {
      const label = info && langKey(info) !== 'text' ? esc(info) : '';
      return `<pre class="code" data-lang="${label}"><code${info ? ` class="language-${esc(info)}"` : ''}>${inner}</code></pre>`;
    }));
    return '';
  });
  const done = await Promise.all(jobs);
  let i = 0;
  return html.replace(re, () => done[i++]);
}
