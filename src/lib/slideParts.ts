// Slides from a page (src/views/Slides.tsx): where a page splits into slides, and each slide's title. The page is read by
// the same markdown reader Preview uses (marked), so only a real rule splits: a `---` inside a code block, the front
// matter fence, or the line under "Title\n---" (that makes a heading) never does.  npm run test:slides
import { Lexer, type Token } from 'marked';

const FRONT = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/;
/** A rule made of dashes only (`---`, `-----`). `***` and `___` stay plain lines in a slide. */
const DASHES = /^ {0,3}-{3,}[ \t]*$/;
/** Where one slide ends and the next starts, in the page that is rendered (raw HTML, so it comes through as one block). */
export const CUT = '<div data-slide-cut></div>';

export interface Split {
  /** Each slide's markdown, in order (blank ones left out). */
  slides: string[];
  /** 'rules' = split at --- lines, 'headings' = no rules, so split before each # and ## heading, 'one' = one slide. */
  by: 'rules' | 'headings' | 'one';
}

const tokens = (md: string): Token[] => new Lexer({ gfm: true }).lex(md);
const isRule = (t: Token) => t.type === 'hr' && DASHES.test(t.raw.trim());

/** Splits a page into slides. Front matter (if the text still has it) is left out. */
export function splitSlides(page: string): Split {
  const md = page.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(FRONT, '');
  const toks = tokens(md);
  // The pieces must add up to the page; if a future reader ever drops a bit, show the page as one slide rather than lose text.
  if (toks.map((t) => t.raw).join('') !== md) return { slides: [md.trim()], by: 'one' };
  const byRules = toks.some(isRule);
  const cut = byRules ? isRule : (t: Token) => t.type === 'heading' && (t as Token & { depth: number }).depth <= 2;
  const slides: string[] = [];
  let curr = '';
  for (const t of toks) {
    if (cut(t)) {
      slides.push(curr);
      curr = byRules ? '' : t.raw; // a rule goes away; a heading starts the next slide
    } else curr += t.raw;
  }
  slides.push(curr);
  const kept = slides.map((s) => s.replace(/^\s*\n/, '').replace(/\s+$/, '')).filter((s) => s.trim());
  const by = byRules ? 'rules' : kept.length > 1 ? 'headings' : 'one';
  return { slides: kept.length ? kept : [''], by };
}

/** Plain words from a line of markdown: links show their words, marks go. */
export function plain(s: string): string {
  return s
    .replace(/!?\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/!?\[\[([^\]]+)\]\]/g, (_m, t: string) => t.replace(/#/g, ' '))
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '').replace(/(\*\*|__|~~|==|[*_`~^])/g, '')
    .replace(/\s+/g, ' ').trim();
}

/** A slide's title: its first heading, or else the start of its first line of text ('' = nothing to show). */
export function slideTitle(md: string): string {
  const toks = tokens(md);
  const h = toks.find((t) => t.type === 'heading') as (Token & { text: string }) | undefined;
  if (h) return plain(h.text);
  const p = toks.find((t) => t.type === 'paragraph') as (Token & { text: string }) | undefined;
  const line = p ? plain(p.text.split('\n')[0]) : '';
  return line.length > 60 ? `${line.slice(0, 57).trimEnd()}…` : line;
}

/** The page again with a cut between the slides: rendered in one go, so footnotes, link definitions and numbering still work. */
export const joinForRender = (slides: string[]) => slides.join(`\n\n${CUT}\n\n`);
