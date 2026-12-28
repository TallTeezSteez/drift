// Diagrams from text: the pure parts (no DOM, no imports), so `npm run test:links` can check them in Node.
// The drawing itself is in textDiagrams.ts, which loads Mermaid only when a page being shown has a ```mermaid block.

/** What the markdown renderer (marked) writes for a ```mermaid block. */
export const MERMAID_PRE = '<pre><code class="language-mermaid">';
const BLOCK_RE = /<pre><code class="language-mermaid">([\s\S]*?)<\/code><\/pre>/g;

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

/** The diagram's text: line ends made the same, trailing spaces and blank lines at the ends dropped. */
export function tidySource(src: string): string {
  return src.replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+$/, '')).join('\n').replace(/^\n+|\n+$/g, '');
}

/** The ```mermaid blocks in rendered HTML, in order, as their own text. */
export function findBlocks(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(BLOCK_RE)) out.push(tidySource(unesc(m[1])));
  return out;
}

/** Each ```mermaid block swapped for an empty spot the HTML cleaner keeps; fill them with `fillSlots` after cleaning. */
export function toSlots(html: string, token: string): string {
  let i = 0;
  return html.replace(BLOCK_RE, () => `<div class="mmd-slot" data-slot="${token}-${i++}"></div>`);
}

/** Puts each block's finished box where its spot is (spots the renderer didn't make are left alone). */
export function fillSlots(html: string, token: string, boxes: string[]): string {
  const re = new RegExp(`<div class="mmd-slot" data-slot="${token}-(\\d+)"></div>`, 'g');
  return html.replace(re, (m, n: string) => boxes[Number(n)] ?? m);
}

/** Cache key: the same text in the same look is drawn once. `look` = the theme's key, or 'paper' for print. */
export function cacheKey(src: string, look: string): string {
  return `${look}\u0000${tidySource(src)}`;
}

/** Mermaid's error as one plain line the owner can act on. */
export function plainError(msg: string): string {
  const m = String(msg ?? '');
  const line = /on line (\d+)/i.exec(m)?.[1];
  if (/no diagram type detected|unknowndiagramerror/i.test(m)) return 'The first line has to say what kind of diagram it is, like flowchart LR, sequenceDiagram or gantt.';
  if (/maximum text size|max(imum)?TextSize/i.test(m)) return 'This diagram is too big to draw.';
  if (/ELK layout is not included/i.test(m)) return 'This diagram asks for the ELK layout, which Drift doesn\'t include, so it shows as text.';
  if (line) return `This diagram has a mistake on line ${line}, so it shows as text.`;
  const first = m.split('\n').map((s) => s.trim()).find(Boolean) ?? '';
  return first ? `This diagram has a mistake (${first.slice(0, 140)}), so it shows as text.` : 'This diagram has a mistake, so it shows as text.';
}

/** A box that shows a diagram. The text rides along so print and a theme change can draw it again. */
export function diagramBox(src: string, look: string, svg: string): string {
  return `<div class="mmd" data-mmd-src="${esc(src)}" data-mmd-look="${esc(look)}">${svg}</div>`;
}

/** A block with a mistake: the text as a code block plus one plain line. */
export function brokenBox(src: string, why: string): string {
  return `<div class="mmd mmd-bad"><pre class="code" data-lang="mermaid"><code>${esc(src)}</code></pre><p class="mmd-err">${esc(why)}</p></div>`;
}

/** Only `url(#…)` (markers, gradients inside the picture) may stay in a diagram's styles: nothing from the network. */
export function localUrlsOnly(css: string): string {
  return css.replace(/url\(\s*(['"]?)(?!#)[^)]*\)/gi, 'none').replace(/@import[^;]*;?/gi, '');
}

/** Mermaid's own animation names (dashed and animated edges); any other @keyframes in a picture is dropped (names are global). */
export const KEEP_KEYFRAMES = ['dash', 'edge-animation-frame'];

/** Diagram features Drift doesn't draw because they make Mermaid load something by its address. null = fine to draw. */
export function refuse(src: string): string | null {
  // Picture shapes: A@{ img: "https://…", … } (Mermaid fetches the picture to measure it).
  if (/@\{[^}]*\bimg["']?\s*:/i.test(src)) return 'Pictures from the web aren\'t drawn in diagrams, so it shows as text.';
  // Icon packs fetched by address (a config key in newer Mermaid versions).
  if (/\biconPacks\b/i.test(src)) return 'Icon packs from the web aren\'t drawn in diagrams, so it shows as text.';
  return null;
}

/** A small "last used" cache. */
export class Lru<V> {
  private m = new Map<string, V>();
  private max: number;
  constructor(max: number) { this.max = max; }
  get(k: string): V | undefined {
    const v = this.m.get(k);
    if (v !== undefined) { this.m.delete(k); this.m.set(k, v); }
    return v;
  }
  set(k: string, v: V): void {
    this.m.delete(k);
    this.m.set(k, v);
    while (this.m.size > this.max) this.m.delete(this.m.keys().next().value as string);
  }
  get size(): number { return this.m.size; }
}
