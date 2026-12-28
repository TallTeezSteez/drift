// Heading links and page embeds, the parts that load late (with Preview, the notebook reader, print and the
// [[Page# heading list, a rename, a heading jump). Startup only carries linkParts.ts (`targetTries`) and `resolveTarget` in links.ts.
// No imports, so `npm run test:links` loads it straight from Node.
//   [[Page#Heading]]          open Page at that heading
//   ![[Page]]                 show Page inside the page you are reading (Preview, notebook reader, print / export)
//   ![[Page#Heading]]         show just that part: the heading and what is under it, up to the next heading of the same or a higher level
// Embeds are one level deep (an embed inside an embedded page is a plain link), a page can't embed itself, and an embedded page is
// capped at about 200 kB of text. Everything shown comes out of the markdown renderer's DOMPurify clean(), or is set as plain text.

/** The text inside [[ ]]: the target (page, maybe with #heading) and the words to show after "|". */
export function splitLabel(inner: string): { target: string; label: string } {
  const i = inner.indexOf('|');
  return i < 0 ? { target: inner.trim(), label: '' } : { target: inner.slice(0, i).trim(), label: inner.slice(i + 1).trim() };
}

/** A heading's words with the markdown marks taken out (**, `, ==, ~~, links), and the characters a link can't hold. */
export function headingPlain(s: string): string {
  return s
    .replace(/\s+#+\s*$/, '') // "## Title ##" closing marks
    .replace(/!?\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2')
    .replace(/!?\[\[([^\]]*)\]\]/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~=]+/g, '')
    .replace(/[#|^[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A heading as a link sees it: `headingPlain` without capitals. */
export const headingKey = (s: string) => headingPlain(s).toLowerCase();

/** Two headings are the same heading. */
export const sameHeading = (a: string, b: string) => headingKey(a) === headingKey(b);


// ---- Pure parts (npm run test:links) ---------------------------------------------------------------------------------

export interface MdHeading { level: number; text: string; line: number } // line: 1-based, counted in the text as given

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const FRONT = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/;
export const EMBED_CAP = 200_000;
/** Pictures and audio keep their own ![[...]] handling (mdhtml.ts, media chips). */
const MEDIA = /\.(png|jpe?g|gif|webp|svg|bmp|mp3|m4a|wav|ogg|oga|webm|aac|flac|opus)$/i;

/** Lines of a markdown page with the ones inside ``` / ~~~ blocks and front matter marked. */
function scan(md: string): { lines: string[]; code: boolean[] } {
  const lines = md.split('\n');
  const code = lines.map(() => false);
  let i = 0;
  const fm = FRONT.exec(md);
  if (fm) for (const n = fm[0].replace(/\r?\n$/, '').split('\n').length; i < n; i++) code[i] = true;
  let fence = '';
  for (; i < lines.length; i++) {
    const m = FENCE.exec(lines[i]);
    if (fence) { code[i] = true; if (m && m[1][0] === fence[0] && m[1].length >= fence.length && !lines[i].trim().slice(m[1].length).trim()) fence = ''; }
    else if (m) { code[i] = true; fence = m[1]; }
  }
  return { lines, code };
}

/** The # headings of a markdown page (not the ones in code blocks or front matter). */
export function headingsOf(md: string): MdHeading[] {
  const { lines, code } = scan(md);
  const out: MdHeading[] = [];
  lines.forEach((l, i) => {
    const m = code[i] ? null : /^ {0,3}(#{1,6})[ \t]+(.+?)\s*$/.exec(l.replace(/\r$/, ''));
    if (m) out.push({ level: m[1].length, text: m[2].replace(/\s+#+$/, ''), line: i + 1 });
  });
  return out;
}

/** A page's outline (the Outline beside a page): headings 1 to 4 with plain words. `n` = which one of that name it is (0 = the first),
 *  counted over every heading, so Preview can find the same one when two have the same words. */
export function outlineOf(md: string): (MdHeading & { n: number })[] {
  const seen = new Map<string, number>();
  return headingsOf(md).map((h) => {
    const k = headingKey(h.text);
    const n = seen.get(k) ?? 0;
    seen.set(k, n + 1);
    return { ...h, text: headingPlain(h.text), n };
  }).filter((h) => h.level <= 4 && h.text);
}

/** A page in pieces for the page strip (stripParts.ts): headings, and paragraphs / lists / code with plain words. `at` = the line, 1-based. */
export function blocksOf(md: string): { level: number; text: string; at: number }[] {
  const { lines, code } = scan(md);
  const front = FRONT.exec(md)?.[0].replace(/\r?\n$/, '').split('\n').length ?? 0;
  const out: { level: number; text: string; at: number }[] = [];
  let open = false; // the last block still takes lines
  for (let i = front; i < lines.length; i++) {
    const l = lines[i].replace(/\r$/, '');
    const h = code[i] ? null : /^ {0,3}(#{1,6})[ \t]+(.+?)\s*$/.exec(l);
    if (h) { out.push({ level: h[1].length, text: headingPlain(h[2]), at: i + 1 }); open = false; continue; }
    if (!l.trim() && !code[i]) { open = false; continue; }
    if (FENCE.test(l)) continue; // the ``` lines themselves
    const words = code[i] ? l.trim() : headingPlain(l
      .replace(/^\s*(?:>\s*)*(?:[-*+]\s+|\d+[.)]\s+)?(?:\[[ xX]\]\s+)?/, '')
      .replace(/^\s*(?:[-*_]\s*){3,}$|^[\s|:-]+$/, '') // a rule, a table's |---| row
      .replace(/!\[\[[^\]]*\]\]|!\[[^\]]*\]\([^)]*\)/g, '') // pictures and embeds have no words
      .replace(/\|(?![^[]*\]\])/g, ' '));
    if (!words) continue;
    if (open) out[out.length - 1].text += `\n${words}`;
    else { out.push({ level: 0, text: words, at: i + 1 }); open = true; }
  }
  return out;
}

/** Which heading a line (1-based) sits under: the index of the last heading on or above it, or -1 above the first. */
export function headingAt(list: { line: number }[], line: number): number {
  let at = -1;
  for (let i = 0; i < list.length && list[i].line <= line; i++) at = i;
  return at;
}

/** The heading list for typing [[Page# : plain words, each once. */
export function headingChoices(list: { text: string }[]): string[] {
  return [...new Set(list.map((h) => headingPlain(h.text)).filter(Boolean))];
}

/** The line (1-based) of the heading a link asks for, or 0. */
export function findHeadingLine(md: string, heading: string): number {
  const k = headingKey(heading);
  return headingsOf(md).find((h) => headingKey(h.text) === k)?.line ?? 0;
}

/** One heading and what is under it, up to the next heading of the same or a higher level. null = no such heading. */
export function cutSection(md: string, heading: string): string | null {
  const hs = headingsOf(md);
  const k = headingKey(heading);
  const i = hs.findIndex((h) => headingKey(h.text) === k);
  if (i < 0) return null;
  const end = hs.slice(i + 1).find((h) => h.level <= hs[i].level);
  return md.split('\n').slice(hs[i].line - 1, end ? end.line - 1 : undefined).join('\n').replace(/\s+$/, '');
}

/** The same cut over a list of blocks (a doc's paragraphs and headings). */
export function cutBlocks<T extends { level: number; text: string }>(blocks: T[], heading: string): T[] | null {
  const k = headingKey(heading);
  const i = blocks.findIndex((b) => b.level > 0 && headingKey(b.text) === k);
  if (i < 0) return null;
  const j = blocks.findIndex((b, n) => n > i && b.level > 0 && b.level <= blocks[i].level);
  return blocks.slice(i, j < 0 ? undefined : j);
}

/** Markdown cut to about `n` lines with words on them (blank lines don't count), for the link preview card. */
export function firstLines(md: string, n = 15): string {
  const lines = md.split('\n');
  let seen = 0;
  for (let i = 0; i < lines.length; i++) if (lines[i].trim() && ++seen > n) return lines.slice(0, i).join('\n').replace(/\s+$/, '');
  return md;
}

const escAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** What a [[link]] shows when it has no words of its own: "Page › Heading", or just "Heading" for [[#Heading]]. */
export function linkWords(target: string): string {
  const i = target.lastIndexOf('#');
  if (i < 0 || !/\S/.test(target.slice(i + 1, i + 2))) return target;
  const page = target.slice(0, i).trim();
  const head = target.slice(i + 1).trim();
  return page ? `${page} › ${head}` : head;
}

/** Runs `fn` over the markdown outside code blocks and `inline code`, so a link written as code stays code. */
function outsideCode(md: string, fn: (s: string) => string): string {
  const { lines, code } = scan(md);
  return lines.map((l, i) => (code[i] ? l : l.split(/(`+[^`]*?`+)/).map((part, j) => (j % 2 ? part : fn(part))).join(''))).join('\n');
}

/** Markdown ready for the renderer: [[links]] become <a class="wikilink" data-target="Page#Heading">, and ![[Page]] becomes an
 *  embed spot (or, with `nested`, a plain link: embeds go one level deep). Pictures and audio are left for mdhtml.ts. */
export function prepMarkdown(md: string, nested = false): string {
  return outsideCode(md, (s) => s.replace(/(!?)\[\[([^\]\n]+)\]\]/g, (all, bang: string, inner: string) => {
    const { target, label } = splitLabel(inner);
    if (bang && MEDIA.test(target)) return all;
    if (!target) return all;
    if (bang && !nested) return `<span class="pgembed" data-embed="${escAttr(target)}"></span>`;
    return `<a class="wikilink" href="#" data-target="${escAttr(target)}">${escText(label || linkWords(target))}</a>`;
  }));
}

/** After a page is renamed: [[Old]], [[Old|x]], [[Old#Heading]] and [[Old#Heading|x]] (and ![[Old…]]) point at the new name.
 *  `keep(target)`: for a match followed by "#", the whole target ("C# notes") is asked first; true = it is another page, leave it. */
export function renameWikiLinks(text: string, oldName: string, newName: string, keep?: (target: string) => boolean): string {
  const esc = oldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(new RegExp(`\\[\\[${esc}(?=[|#\\]])`, 'gi'), (m: string, at: number) => {
    if (keep && text[at + m.length] === '#') {
      const rest = text.slice(at + 2);
      const end = rest.search(/\||\]\]|\n/);
      if (keep((end < 0 ? rest : rest.slice(0, end)).trim())) return m;
    }
    return `[[${newName}`;
  });
}

// ---- In the page ---------------------------------------------------------------------------------------------------

/** A finished page's own headings (not the ones inside embeds). */
export const pageHeadings = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6')].filter((h) => !h.closest('.pgembed-box'));

/** Scrolls a finished page (Preview, the notebook reader) to a heading. Headings inside embeds don't count.
 *  `nth` = the nth heading with those words (the Outline; links take the first). */
export function scrollToHeading(root: HTMLElement, heading: string, smooth = false, nth = 0): boolean {
  const k = headingKey(heading);
  const el = pageHeadings(root).filter((h) => headingKey(h.textContent ?? '') === k)[nth];
  if (!el) return false;
  el.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
  return true;
}

export interface EmbedHost {
  /** The page being read (it can't embed itself). */
  from: string;
  /** A target to a file and heading (resolveTarget in links.ts). */
  find(target: string): { path: string; heading: string } | null;
  /** The file's text. `stamp` = the tree's modified time; none = a page open in a tab (kept by a hash of its text). */
  read(path: string): Promise<{ text: string; stamp?: number }>;
  /** markdown -> clean HTML (mdToHtml). */
  render(md: string): Promise<string>;
  /** A board, diagram or table of pages as finished HTML (embedOut.tsx). */
  drawn?(path: string): Promise<string | null>;
  /** The tree's modified time of a saved page that is not open, known without reading it (so a cached body needs no read). */
  stamp?(path: string): number | undefined;
  /** ![[file.pdf]]: the PDF's first page as a picture address; null (PDF viewer off, or a file it can't read) = a plain link. */
  pdf?(path: string): Promise<string | null>;
}

type Block = { level: number; text: string };
const cache = new Map<string, { html?: string; blocks?: Block[] } | null>();
const KINDS = /\.(md|txt|ddoc)$/i;

/** A doc's paragraphs and headings as plain text (from the saved TipTap JSON, or its HTML). */
export function docBlocks(raw: string): Block[] {
  let j: any;
  try { j = JSON.parse(raw); } catch { return []; }
  const out: Block[] = [];
  if (j?.doc?.content) {
    const text = (n: any): string => (n.type === 'text' ? String(n.text ?? '') : n.type === 'hardBreak' ? '\n' : (n.content ?? []).map(text).join(''));
    const walk = (n: any) => {
      if (n.type === 'heading') out.push({ level: Number(n.attrs?.level) || 1, text: text(n) });
      else if (n.type === 'paragraph' || n.type === 'codeBlock') { const t = text(n); if (t.trim()) out.push({ level: 0, text: t }); }
      else (n.content ?? []).forEach(walk);
    };
    walk(j.doc);
  } else if (typeof j?.html === 'string') {
    const d = new DOMParser().parseFromString(j.html, 'text/html');
    d.body.querySelectorAll('h1, h2, h3, h4, h5, h6, p, pre').forEach((e) => {
      const t = e.textContent ?? '';
      if (/^H\d$/.test(e.tagName)) out.push({ level: Number(e.tagName[1]), text: t });
      else if (t.trim()) out.push({ level: 0, text: t });
    });
  }
  return out;
}

function link(target: string, words: string, title?: string): HTMLAnchorElement {
  const a = document.createElement('a');
  a.className = 'wikilink';
  a.href = '#';
  a.dataset.target = target;
  a.textContent = words;
  if (title) a.title = title;
  return a;
}

/** FNV-1a over the text: cheap enough to run on every Preview refresh (a 200 kB page is well under a millisecond). */
function quickHash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** What goes in the box, or null when it can't be shown (then the embed is a plain link). Kept by path + modified time.
 *  `lines`: only about that many lines with words (the link preview card, src/lib/linkPreview.ts). */
export async function body(host: EmbedHost, path: string, heading: string, lines = 0): Promise<{ html?: string; blocks?: Block[] } | null> {
  const tail = `\n${headingKey(heading)}\n${lines}`;
  // A saved page that isn't open: the tree's stamp is known up front, so a page already shown is never read again.
  const known = host.stamp?.(path);
  if (known != null && cache.has(`${path}\n${known}${tail}`)) return cache.get(`${path}\n${known}${tail}`)!;
  const got = await host.read(path);
  // Saved pages: the tree's modified time. A page open in a tab (maybe unsaved typing): its length + a quick hash of the text,
  // so typing in one pane doesn't re-render every embed of it in another.
  const key = `${path}\n${got.stamp ?? `h${got.text.length}:${quickHash(got.text)}`}${tail}`;
  if (cache.has(key)) return cache.get(key)!;
  let text = got.text;
  let out: { html?: string; blocks?: Block[] } | null;
  if (/\.ddoc$/i.test(path)) {
    let blocks: Block[] | null = docBlocks(text);
    if (heading) blocks = cutBlocks(blocks, heading);
    if (blocks && lines) blocks = blocks.slice(0, lines);
    if (blocks) { let n = 0; blocks = blocks.filter((b) => (n += b.text.length) <= EMBED_CAP); }
    out = blocks ? { blocks } : null;
  } else if (/\.txt$/i.test(path)) {
    out = heading ? null : { blocks: (lines ? firstLines(text.slice(0, EMBED_CAP), lines) : text.slice(0, EMBED_CAP)).split(/\r?\n\s*\r?\n/).filter((p) => p.trim()).map((p) => ({ level: 0, text: p })) };
  } else {
    text = text.replace(FRONT, '');
    let part = heading ? cutSection(text, heading) : text;
    if (part != null && lines) part = firstLines(part, lines);
    if (part == null) out = null;
    else {
      const cut = part.length > EMBED_CAP;
      out = { html: await host.render(prepMarkdown(cut ? part.slice(0, EMBED_CAP) : part, true) + (cut ? '\n\n*The rest of this page is too long to show here.*' : '')) };
    }
  }
  if (cache.size > 60) cache.delete(cache.keys().next().value!);
  cache.set(key, out);
  return out;
}

/** Fills every embed spot in a finished page. Runs after the page shows; never throws. */
export async function fillEmbeds(root: HTMLElement, host: EmbedHost): Promise<void> {
  // One level deep: spots inside a box that is already filled are never filled (and are taken out of embedded HTML below).
  const spots = [...root.querySelectorAll<HTMLElement>('span.pgembed[data-embed]')].filter((sp) => !sp.closest('.pgembed-box'));
  await Promise.all(spots.map(async (spot) => {
    const target = spot.dataset.embed ?? '';
    const swap = (el: HTMLElement) => {
      if (!spot.parentNode) return; // (print and export fill a box that is not on screen, so not isConnected)
      const p = spot.parentElement;
      // Alone on its line: the box takes the paragraph's place (a box inside <p> is not allowed).
      if (el.tagName === 'DIV' && p?.tagName === 'P' && p.childNodes.length === 1) p.replaceWith(el); else spot.replaceWith(el);
    };
    const asLink = (why?: string) => swap(link(target, linkWords(target), why));
    try {
      const hit = host.find(target);
      if (hit && host.pdf && /\.pdf$/i.test(hit.path)) {
        // A PDF: its first page as a picture, with the name above it (click = open the PDF).
        const pic = await host.pdf(hit.path);
        if (!pic) return asLink();
        const box = document.createElement('div');
        box.className = 'pgembed-box pgembed-pdf';
        const head = document.createElement('div');
        head.className = 'pgembed-head';
        head.append(link(target, hit.path.split('/').pop() ?? hit.path, 'Open this PDF'));
        const img = document.createElement('img');
        img.src = pic;
        img.alt = `First page of ${hit.path.split('/').pop() ?? hit.path}`;
        box.append(head, img);
        return swap(box);
      }
      if (hit && host.drawn && /\.(excalidraw|drawio\.svg|dbase)$/i.test(hit.path)) {
        const html = await host.drawn(hit.path);
        if (!html) return asLink();
        const box = document.createElement('div'); box.innerHTML = html;
        return swap(box);
      }
      if (!hit || !KINDS.test(hit.path)) return asLink();
      if (hit.path === host.from) return asLink('A page can\'t show itself inside itself');
      const got = await body(host, hit.path, hit.heading);
      if (!got) return asLink(hit.heading ? 'Couldn\'t find that heading' : undefined);
      const box = document.createElement('div');
      box.className = 'pgembed-box';
      const head = document.createElement('div');
      head.className = 'pgembed-head';
      const name = (hit.path.split('/').pop() ?? hit.path).replace(KINDS, '');
      head.append(link(target, hit.heading ? `${name} › ${hit.heading}` : name, 'Open this page'));
      const inner = document.createElement('div');
      inner.className = 'pgembed-body';
      if (got.html != null) {
        inner.innerHTML = got.html; // already cleaned by the renderer (DOMPurify)
        // An embed spot written as raw HTML in the embedded page becomes a plain link, so embeds stay one level deep.
        inner.querySelectorAll<HTMLElement>('span.pgembed').forEach((sp) => sp.replaceWith(link(sp.dataset.embed ?? '', linkWords(sp.dataset.embed ?? ''))));
      }
      else for (const b of got.blocks ?? []) {
        const el = document.createElement(b.level ? `h${Math.min(6, b.level)}` : 'p');
        el.textContent = b.text;
        inner.append(el);
      }
      box.append(head, inner);
      swap(box);
    } catch { asLink(); }
  }));
}

// ---- The app's side, kept here so it loads late (App.tsx passes a small api) -------------------------------------------

interface TreeEntry { path: string; modified?: number; children?: TreeEntry[] }
interface OpenBuffer { kind: string; text: string; doc?: unknown }

/** What App.tsx lends the embeds, the heading list and the jump. */
export interface DeepApi {
  find(target: string, from: string): { path: string; heading: string } | null;
  buffer(path: string): OpenBuffer | undefined;
  tree(): TreeEntry[];
  readText(path: string): Promise<string>;
  render(md: string): Promise<string>;
  panes(): { tabs: { id: string; path: string; kind: string; preview?: boolean }[]; active: string | null }[];
  focused(): number;
  doc(i: number): { editor(): unknown; jumpToHeading(heading: string): boolean } | null | undefined;
  md(i: number): { getText(): string; gotoLine(line: number): void } | null | undefined;
  toast(text: string): void;
  /** A board, diagram or table of pages as finished HTML (embedOut.tsx). */
  drawn?(path: string): Promise<string | null>;
}

/** Where embeds read pages from, for a page at `from`: an open .md / .txt from its buffer (what is on screen), the rest from disk. */
export function makeHost(from: string, api: DeepApi): EmbedHost {
  let stamps: Map<string, number | undefined> | null = null;
  const walk = (list: TreeEntry[], m: Map<string, number | undefined>) => { for (const e of list) { m.set(e.path, e.modified); if (e.children) walk(e.children, m); } return m; };
  return {
    from,
    find: (target) => api.find(target, from),
    stamp: (path) => { if (api.buffer(path)) return undefined; stamps ??= walk(api.tree(), new Map()); return stamps.get(path); },
    read: async (path) => {
      const b = api.buffer(path);
      if (b && (b.kind === 'md' || b.kind === 'txt')) return { text: b.text };
      stamps ??= walk(api.tree(), new Map());
      return { text: await api.readText(path), stamp: b ? undefined : stamps.get(path) };
    },
    render: api.render,
    // PDF viewer on: ![[file.pdf]] shows the first page (pdf.js loads only when a page has such an embed).
    drawn: api.drawn,
    pdf: async (path) => ((await import('./settings')).getSettings().pdfView === false ? null : (await import('../views/pdfjs')).embedPicture(path, api.tree())),
  };
}

/** For a rename: true when a link's whole target is some other page (not the one renamed). */
export const otherPage = (oldPath: string, newPath: string, api: DeepApi) => (target: string) => {
  const p = api.find(target, '')?.path;
  return !!p && p !== oldPath && p !== newPath;
};

/** Print and export of a note: links read as words and ![[Page]] embeds are filled in. */
export async function pageHtmlFor(text: string, from: string, api: DeepApi): Promise<string> {
  const box = document.createElement('div');
  box.innerHTML = await api.render(prepMarkdown(text));
  await fillEmbeds(box, makeHost(from, api));
  return box.innerHTML;
}

/** Following a link: the page (and heading) it reaches, or the name a new page would get ([[New page#Plan]] = "New page"),
 *  or null for a [[#Heading]] with no page to look in. The whole text is tried as a page name first. */
export function linkGoal(raw: string, from: string | undefined, api: DeepApi): { path: string; heading: string } | { name: string } | null {
  const hit = api.find(raw, from ?? '');
  if (hit) return hit;
  if (raw.startsWith('#')) return null;
  const i = raw.lastIndexOf('#');
  return { name: i > 0 && /\S/.test(raw.slice(i + 1, i + 2)) ? raw.slice(0, i).trim() : raw };
}

/** Typing [[Page#: the headings of that page ("" = the page being typed in; a doc lists its doc headings). null = no such page. */
export async function headingsForPage(page: string, from: string | undefined, api: DeepApi): Promise<string[] | null> {
  const path = page ? api.find(page, from ?? '')?.path : from;
  if (!path || !/\.(md|ddoc)$/i.test(path)) return null;
  const b = api.buffer(path);
  if (/\.ddoc$/i.test(path)) {
    const raw = b?.doc ? JSON.stringify(typeof b.doc === 'string' ? { html: b.doc } : { doc: b.doc }) : await api.readText(path);
    return headingChoices(docBlocks(raw).filter((x) => x.level > 0));
  }
  return headingChoices(headingsOf(b ? b.text : await api.readText(path)));
}

/** After a heading link opened a page: wait (up to 3 s) for its editor or Preview to show, then go to the heading.
 *  Not there = one toast. If he moves to another tab first, it stops quietly. */
export function jumpWhenReady(path: string, heading: string, api: DeepApi): void {
  const until = Date.now() + 3000;
  let seen = false;
  const step = () => {
    const ps = api.panes();
    const f = api.focused();
    const order = [f, ...ps.map((_, i) => i).filter((i) => i !== f)];
    const pi = order.find((i) => ps[i]?.tabs.find((t) => t.id === ps[i].active)?.path === path);
    const tab = pi == null ? undefined : ps[pi].tabs.find((t) => t.id === ps[pi].active);
    if (pi == null || !tab) { if (!seen && Date.now() < until) window.setTimeout(step, 60); return; } // gone = he moved on: no toast
    seen = true;
    const later = () => { if (Date.now() < until) window.setTimeout(step, 60); else api.toast('Couldn\'t find that heading.'); };
    const finish = (ok: boolean) => { if (!ok) api.toast('Couldn\'t find that heading.'); };
    if (tab.kind === 'ddoc') {
      const h = api.doc(pi);
      if (!h?.editor()) return later();
      let ok = false;
      try { ok = h.jumpToHeading(heading); } catch { return later(); } // the editor is made but not on screen yet
      // A doc that just opened may still be filling in: look again for a second before saying the heading isn't there.
      return ok || Date.now() > until - 2000 ? finish(ok) : later();
    }
    if (tab.kind !== 'md' && tab.kind !== 'txt') return finish(false);
    if (tab.preview) {
      const root = document.querySelectorAll<HTMLElement>('.panes > .pane')[pi]?.querySelector<HTMLElement>('.preview');
      if (root && scrollToHeading(root, heading)) return finish(true);
      return later(); // the finished page draws a moment later
    }
    const h = api.md(pi);
    const want = api.buffer(path)?.text;
    if (!h || (want != null && h.getText() !== want)) return later();
    const line = findHeadingLine(h.getText(), heading);
    if (line) h.gotoLine(line);
    finish(line > 0);
  };
  step();
}

/** After a rename: the same for a document (its links to pages, and the boards and tables shown in it). null = nothing to change. */
export function renameInDoc(doc: unknown, oldPath: string, newPath: string): unknown | null {
  const last = (p: string) => p.split('/').pop()!, bare = (p: string) => p.replace(/\.(md|ddoc|txt)$/i, '');
  const to = (raw: string): string | null => {
    const i = raw.lastIndexOf('#'), t = i > 0 ? raw.slice(0, i) : raw, tail = raw.slice(t.length), low = t.toLowerCase();
    for (const [a, b] of [[oldPath, newPath], [bare(oldPath), bare(newPath)], [last(oldPath), last(newPath)], [bare(last(oldPath)), bare(last(newPath))]]) if (low === a.toLowerCase()) return b + tail;
    return null;
  };
  let hit = false;
  const walk = (n: any): any => {
    let x = n;
    if (n?.type === 'driftEmbed') { const t = to(String(n.attrs?.target ?? '')); if (t) { hit = true; x = { ...x, attrs: { ...n.attrs, target: t } }; } }
    if (n?.marks?.some((m: any) => m.type === 'link' && /^drift:/.test(m.attrs?.href ?? ''))) x = { ...x, marks: n.marks.map((m: any) => {
      let t: string | null = null; if (m.type === 'link' && /^drift:(?!\/\/)/.test(m.attrs?.href ?? '')) try { t = to(decodeURI(m.attrs.href.slice(6))); } catch { /* not an address */ }
      if (!t) return m; hit = true; return { ...m, attrs: { ...m.attrs, href: `drift:${encodeURI(t)}` } };
    }) };
    return n?.content ? { ...x, content: n.content.map(walk) } : x;
  };
  const out = walk(doc);
  return hit ? out : null;
}
