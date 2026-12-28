// Diagrams from text: a ```mermaid block in a page shows as a drawn diagram in Preview, the notebook reader, embeds and on paper.
// Loaded only from mdhtml.ts when the HTML being made has a mermaid block (and `textDiagrams` is on), so Mermaid never loads at
// startup or for pages without one. Safety: Mermaid itself never runs in Drift's page. It lives in a hidden drawing page
// (diagram-frame.html + src/diagramFrame/main.ts) whose own CSP lets nothing from outside load while it draws and measures. It runs
// with securityLevel 'strict', no HTML labels and every key that can carry CSS or an address made secure, and every picture it
// returns is cleaned again here (DOMPurify's SVG profile, its own instance; styles may only style this picture; Mermaid's own two
// animations only; no web addresses) before it goes into the page. Pure parts (finding blocks, the cache key, the boxes) are in
// textDiagramParts.ts.
import type { MermaidConfig } from 'mermaid';
import DOMPurify from 'dompurify';
import { KEEP_KEYFRAMES, Lru, brokenBox, cacheKey, diagramBox, findBlocks, fillSlots, localUrlsOnly, plainError, refuse, toSlots } from './textDiagramParts';

type Drawn = { svg: string } | { err: string };
const cache = new Lru<Drawn>(80);
const purify = DOMPurify(window);
let seq = 0;
let chain: Promise<unknown> = Promise.resolve();

// ---- The look ---------------------------------------------------------------------------------------------------------

/** The screen look's key: changes when the theme or dark / light changes. */
function screenLook(): string {
  const h = document.documentElement;
  return `${h.dataset.theme ?? ''}|${h.dataset.mode ?? ''}`;
}

let probe: HTMLElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
/** A theme variable (or a CSS color made from them) as a plain #rrggbb (see-through colors laid over `under`), which Mermaid's color math understands. */
function solid(name: string, under = '--surface'): string {
  if (!probe) {
    probe = document.createElement('span');
    probe.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;pointer-events:none';
    document.body.append(probe);
    ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  }
  const css = (v: string) => { probe!.style.backgroundColor = ''; probe!.style.backgroundColor = v.startsWith('--') ? `var(${v})` : v; return getComputedStyle(probe!).backgroundColor; };
  const c = ctx!;
  c.clearRect(0, 0, 1, 1);
  c.fillStyle = css(under);
  c.fillRect(0, 0, 1, 1);
  c.fillStyle = css(name);
  c.fillRect(0, 0, 1, 1);
  const [r, g, b] = c.getImageData(0, 0, 1, 1).data;
  return '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('');
}

function fontOf(): string {
  return getComputedStyle(document.documentElement).getPropertyValue('--font-ui').trim() || getComputedStyle(document.body).fontFamily;
}

const SCALE = ['--blue', '--green', '--peach', '--mauve', '--teal', '--yellow', '--pink', '--sky', '--lavender', '--red', '--sapphire', '--flamingo'];

/** Mermaid's settings for a look. The screen follows the theme; paper is Mermaid's own black-on-white 'neutral'. */
function configFor(look: string): MermaidConfig {
  const base: MermaidConfig = {
    startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true, htmlLabels: false,
    maxTextSize: 50000, fontFamily: fontOf(),
    // Always Mermaid's normal layout: ELK is left out of Drift (vite.config.ts `mermaidTrim`), and 'layout' / 'htmlLabels' are
    // secure, so a diagram's own front matter or %%{init}%% can't turn them back on.
    layout: 'dagre',
    // Also secure: every top-level key that ends up in CSS or can bring in markup (themeCSS, fonts, theme colors, the label cleaner's
    // own settings). Per-diagram font keys (sequence.messageFontFamily...) can't be made secure; the drawing page's CSP covers them.
    secure: ['secure', 'securityLevel', 'startOnLoad', 'maxTextSize', 'suppressErrorRendering', 'maxEdges', 'layout', 'htmlLabels',
      'themeCSS', 'fontFamily', 'altFontFamily', 'fontSize', 'theme', 'themeVariables', 'darkMode', 'dompurifyConfig', 'look', 'handDrawnSeed',
      'deterministicIds', 'deterministicIDSeed', 'arrowMarkerAbsolute', 'legacyMathML', 'forceLegacyMathML', 'logLevel', 'elk'],
    flowchart: { htmlLabels: false }, class: { htmlLabels: false }, gantt: { useWidth: 680 },
  };
  if (look === 'paper') return { ...base, theme: 'neutral', darkMode: false };
  const dark = document.documentElement.dataset.mode !== 'light';
  const surface = solid('--surface', '--surface');
  const ink = solid('--ink'), muted = solid('--muted'), accent = solid('--accent');
  const node = solid('--accent-soft'), alt = solid('--fill-soft'), alt2 = solid('--surface-2');
  return {
    ...base, theme: 'base', darkMode: dark,
    themeVariables: {
      darkMode: dark, fontFamily: fontOf(), fontSize: '14px', background: surface,
      primaryColor: node, primaryBorderColor: accent, primaryTextColor: ink,
      secondaryColor: alt, secondaryBorderColor: muted, secondaryTextColor: ink,
      tertiaryColor: alt2, tertiaryBorderColor: muted, tertiaryTextColor: ink,
      mainBkg: node, nodeBorder: accent, textColor: ink, titleColor: ink, lineColor: muted,
      clusterBkg: alt, clusterBorder: muted, edgeLabelBackground: surface,
      noteBkgColor: solid('--warn-soft'), noteBorderColor: solid('--warn'), noteTextColor: ink,
      actorBkg: node, actorBorder: accent, actorTextColor: ink, signalColor: ink, signalTextColor: ink,
      labelBoxBkgColor: node, labelBoxBorderColor: accent, labelTextColor: ink, loopTextColor: ink,
      sectionBkgColor: alt, altSectionBkgColor: surface, sectionBkgColor2: alt2, taskBkgColor: node, taskBorderColor: accent,
      taskTextColor: ink, taskTextLightColor: ink, taskTextOutsideColor: ink, taskTextDarkColor: ink, activeTaskBkgColor: solid('--accent-line'),
      activeTaskBorderColor: accent, doneTaskBkgColor: alt2, doneTaskBorderColor: muted, critBkgColor: solid('--err-soft'), critBorderColor: solid('--err'),
      gridColor: muted, todayLineColor: solid('--err'),
      // Timeline sections, pie slices, journey and mindmap branches: the theme's own colors, softened into the page.
      ...Object.fromEntries(SCALE.flatMap((c, i) => {
        const soft = solid(`color-mix(in srgb, var(${c}) ${dark ? 38 : 30}%, var(--surface))`);
        return [[`cScale${i}`, soft], [`cScaleLabel${i}`, ink], [`cScalePeer${i}`, solid(c)], [`pie${i + 1}`, soft]];
      })),
      pieStrokeColor: surface, pieOuterStrokeColor: muted, pieTitleTextColor: ink, pieSectionTextColor: ink, pieLegendTextColor: ink,
    },
  };
}

// ---- Drawing ---------------------------------------------------------------------------------------------------------

/** Cleans Mermaid's picture: SVG profile only, no links / pictures / foreign HTML, styles kept to this picture, a real size. */
function cleanSvg(svg: string, id: string): string {
  const frag = purify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true }, RETURN_DOM_FRAGMENT: true,
    FORBID_TAGS: ['a', 'image', 'foreignObject', 'script', 'iframe'], FORBID_ATTR: ['onclick', 'onload', 'onerror'],
  }) as DocumentFragment;
  const el = frag.querySelector('svg');
  if (!el) return '';
  // Styles: only rules that start with this picture's id (Mermaid writes them that way), so a diagram can't restyle the app.
  for (const st of el.querySelectorAll('style')) {
    let out = '';
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(localUrlsOnly(st.textContent ?? ''));
      for (const r of sheet.cssRules) {
        if (r instanceof CSSStyleRule && r.selectorText.split(',').every((s) => s.trim().startsWith(`#${id}`))) out += r.cssText + '\n';
        else if (r instanceof CSSKeyframesRule && KEEP_KEYFRAMES.includes(r.name)) out += r.cssText + '\n'; // keyframe names are global
      }
    } catch { out = ''; }
    st.textContent = out;
  }
  for (const n of el.querySelectorAll('[style]')) n.setAttribute('style', localUrlsOnly(n.getAttribute('style') ?? ''));
  for (const n of [el, ...el.querySelectorAll('*')]) {
    for (const a of [...n.attributes]) if (a.localName === 'href' && !a.value.trim().startsWith('#')) n.removeAttributeNode(a);
  }
  // Wide diagrams keep their real size (the box scrolls sideways) instead of shrinking to the page.
  const vb = el.getAttribute('viewBox')?.split(/[\s,]+/).map(Number);
  if (vb && vb.length === 4 && vb.every(Number.isFinite)) {
    el.setAttribute('width', String(Math.ceil(vb[2])));
    el.setAttribute('height', String(Math.ceil(vb[3])));
  }
  el.style.removeProperty('max-width');
  el.style.removeProperty('background-color');
  return el.outerHTML;
}

// ---- The drawing page ------------------------------------------------------------------------------------------------

interface FrameApi { draw(id: string, src: string, config: string): Promise<{ svg?: string; error?: string }> }
let frame: Promise<FrameApi> | null = null;
/** The hidden drawing page, made on the first diagram and kept. Same origin; its own CSP is in diagram-frame.html. */
function drawingPage(): Promise<FrameApi> {
  frame ??= new Promise<FrameApi>((resolve, reject) => {
    const f = document.createElement('iframe');
    f.src = '/diagram-frame.html';
    f.title = 'Diagram drawing page';
    f.tabIndex = -1;
    f.setAttribute('aria-hidden', 'true');
    // Laid out (Mermaid measures text) but never seen or clicked.
    f.style.cssText = 'position:fixed;left:-20000px;top:0;width:900px;height:600px;border:0;visibility:hidden;pointer-events:none';
    const give = setTimeout(() => reject(new Error('The diagram drawing page did not start')), 20000);
    f.onload = () => {
      clearTimeout(give);
      const api = (f.contentWindow as unknown as { driftDiagram?: FrameApi } | null)?.driftDiagram;
      if (api) resolve(api); else reject(new Error('The diagram drawing page did not start'));
    };
    document.body.append(f);
  }).catch((e) => { frame = null; throw e; });
  return frame;
}

/** Draws one diagram in the drawing page (one at a time), cleans it and keeps it by text and look. */
function draw(src: string, look: string): Promise<Drawn> {
  const key = cacheKey(src, look);
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit);
  const job = chain.then(async (): Promise<Drawn> => {
    const again = cache.get(key);
    if (again) return again;
    const why = refuse(src);
    let got: Drawn;
    if (why) got = { err: why };
    else {
      const id = `drift-mmd-${++seq}`;
      try {
        const res = await (await drawingPage()).draw(id, src, JSON.stringify(configFor(look)));
        if (res.svg) { const clean = cleanSvg(res.svg, id); got = clean ? { svg: clean } : { err: plainError('') }; }
        else got = { err: plainError(res.error ?? '') };
      } catch (e) {
        got = { err: plainError(e instanceof Error ? e.message : String(e)) };
      }
    }
    cache.set(key, got);
    return got;
  });
  chain = job.catch(() => undefined);
  return job;
}

const boxFor = (src: string, look: string, d: Drawn) => ('svg' in d ? diagramBox(src, look, d.svg) : brokenBox(src, d.err));

/**
 * Called by mdhtml.ts before the HTML is cleaned: draws every mermaid block (cached by its text) and swaps it for an empty
 * spot. `fill` puts the finished boxes in after cleaning (the page's cleaner doesn't allow the pictures' own <style>).
 */
export async function drawAll(html: string): Promise<{ html: string; fill(clean: string): string }> {
  watchTheme();
  const look = screenLook();
  const blocks = findBlocks(html);
  const boxes = await Promise.all(blocks.map(async (src) => boxFor(src, look, await draw(src, look))));
  const token = Math.random().toString(36).slice(2, 10);
  return { html: toSlots(html, token), fill: (clean) => fillSlots(clean, token, boxes) };
}

/** Print: every diagram in this HTML drawn again dark on white. */
export async function forPaper(html: string): Promise<string> {
  if (!html.includes('data-mmd-src')) return html;
  const t = document.createElement('template');
  t.innerHTML = html;
  await Promise.all([...t.content.querySelectorAll<HTMLElement>('.mmd[data-mmd-src]')].map(async (box) => {
    const src = box.dataset.mmdSrc ?? '';
    const d = await draw(src, 'paper');
    const tmp = document.createElement('template');
    tmp.innerHTML = boxFor(src, 'paper', d);
    box.replaceWith(tmp.content);
  }));
  return t.innerHTML;
}

// ---- Theme changes: diagrams on screen are drawn again in the new colors ------------------------------------------------

let watching = false;
function watchTheme(): void {
  if (watching) return;
  watching = true;
  let timer = 0;
  new MutationObserver(() => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      const look = screenLook();
      document.querySelectorAll<HTMLElement>('.mmd[data-mmd-src]').forEach(async (box) => {
        if (box.dataset.mmdLook === look || box.closest('#print-root, .print-doc')) return;
        const src = box.dataset.mmdSrc ?? '';
        const d = await draw(src, look);
        if (!('svg' in d) || !box.isConnected) return;
        box.innerHTML = d.svg;
        box.dataset.mmdLook = look;
      });
    }, 60);
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-mode'] });
}
