// Word "exact layout" files (what scanner apps and PDF-to-Word converters make): a full-page picture
// behind the text, and every line of text a paragraph pinned to an exact spot with w:framePr, its letters stretched
// with w:w. docx-preview skips all three, so this reads them from the file itself and writes them onto
// docx-preview's parsed document before it is drawn. Only used by DocxView (lazy).
import { strFromU8, unzipSync } from 'fflate';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';

/** One node of docx-preview's parsed document (only the parts used here). */
interface DNode { type?: string; text?: string; className?: string; cssStyle?: Record<string, string>; children?: DNode[] }

const twip = (v: string | null) => (v && /^-?\d+$/.test(v) ? Number(v) / 20 : null); // points
const emu = (v: string | null | undefined) => (v && /^-?\d+$/.test(v.trim()) ? Number(v.trim()) / 12700 : null); // points
const attr = (el: Element, name: string) => el.getAttributeNS(W, name) ?? el.getAttribute(`w:${name}`);
const kids = (el: Element | null | undefined, ns: string, name: string) => (el ? [...el.children].filter((c) => c.namespaceURI === ns && c.localName === name) : []);

function walk(n: DNode, type: string, out: DNode[]): DNode[] {
  if (n.type === type) out.push(n);
  for (const c of n.children ?? []) walk(c, type, out);
  return out;
}
const textOf = (n: DNode): string => (n.type === 'text' ? n.text ?? '' : (n.children ?? []).map(textOf).join(''));
const xmlText = (p: Element) => [...p.getElementsByTagNameNS(W, 't')].map((t) => t.textContent ?? '').join('');

/** Adds frames, letter stretch and behind-text pictures to `doc` (docx-preview's WordDocument). Returns true when the
 *  file has any of them, so the caller can add the page CSS they need. Never throws: a file it can't read is drawn as is. */
export function applyExactLayout(doc: { documentPart?: { body?: DNode } }, data: Uint8Array): boolean {
  try {
    const body = doc.documentPart?.body;
    if (!body) return false;
    const files = unzipSync(data, { filter: (f) => f.name === 'word/document.xml' });
    if (!files['word/document.xml']) return false;
    const xml = new DOMParser().parseFromString(strFromU8(files['word/document.xml']), 'application/xml');
    let found = false;

    // ---- Paragraphs pinned with w:framePr (matched to docx-preview's paragraphs in order, by their text) ----
    const xmlParas = [...xml.getElementsByTagNameNS(W, 'p')];
    const modelParas = walk(body, 'paragraph', []);
    let m = 0;
    for (const p of xmlParas) {
      const text = xmlText(p);
      let at = m;
      while (at < modelParas.length && textOf(modelParas[at]) !== text) at++;
      if (at >= modelParas.length) continue; // not drawn by docx-preview (a text box, a header…): leave it
      const mp = modelParas[at];
      m = at + 1;
      const fr = kids(kids(p, W, 'pPr')[0], W, 'framePr')[0];
      // Only frames measured from the page's corner (scanners' and converters'); other frames keep docx-preview's flow.
      if (fr && attr(fr, 'hAnchor') === 'page' && attr(fr, 'vAnchor') === 'page' && !attr(fr, 'dropCap')) {
        const x = twip(attr(fr, 'x'));
        const y = twip(attr(fr, 'y'));
        const w = twip(attr(fr, 'w'));
        if (x !== null && y !== null) {
          found = true;
          mp.cssStyle = {
            ...mp.cssStyle, position: 'absolute', left: `${x}pt`, top: `${y}pt`, margin: '0', 'text-indent': '0',
            'white-space': 'nowrap', ...(w ? { width: `${w}pt` } : {}),
          };
        }
      }
      // Letter stretch (w:w, a percent) on each run, in order.
      const runs = [...p.getElementsByTagNameNS(W, 'r')];
      const modelRuns = walk(mp, 'run', []);
      runs.forEach((r, i) => {
        const ww = kids(kids(r, W, 'rPr')[0], W, 'w')[0];
        const pct = ww ? Number(attr(ww, 'val')) : NaN;
        if (!modelRuns[i] || !Number.isFinite(pct) || pct <= 0 || pct === 100) return;
        found = true;
        modelRuns[i].cssStyle = { ...modelRuns[i].cssStyle, display: 'inline-block', transform: `scaleX(${pct / 100})`, 'transform-origin': '0 50%' };
      });
    }

    // ---- Pictures behind the text (wp:anchor behindDoc="1"), matched to docx-preview's drawings in order ----
    const xmlDrawings = [...xml.getElementsByTagNameNS(W, 'drawing')];
    const modelDrawings = walk(body, 'drawing', []);
    if (xmlDrawings.length === modelDrawings.length) {
      xmlDrawings.forEach((d, i) => {
        const a = kids(d, WP, 'anchor')[0];
        if (!a || !['1', 'true'].includes(a.getAttribute('behindDoc') ?? '')) return;
        const ext = kids(a, WP, 'extent')[0];
        const off = (name: string) => emu(kids(kids(a, WP, name)[0], WP, 'posOffset')[0]?.textContent);
        const from = (name: string) => kids(a, WP, name)[0]?.getAttribute('relativeFrom') ?? 'page';
        // Only placements docx-preview can't do and this can: measured from the page's own corner.
        if (from('positionH') !== 'page' || from('positionV') !== 'page') return;
        found = true;
        const md = modelDrawings[i];
        md.className = [md.className, 'drift-behind'].filter(Boolean).join(' ');
        md.cssStyle = {
          ...md.cssStyle, left: `${off('positionH') ?? 0}pt`, top: `${off('positionV') ?? 0}pt`,
          width: `${emu(ext?.getAttribute('cx')) ?? 0}pt`, height: `${emu(ext?.getAttribute('cy')) ?? 0}pt`,
        };
      });
    }
    return found;
  } catch {
    return false;
  }
}

/** Page CSS for files that use the above: a page is the frame for its pinned lines, and a behind-text picture sits
 *  under them (but above the white page). */
export const EXACT_CSS = 'section.docx{position:relative;z-index:0}'
  + '.drift-behind{position:absolute!important;display:block!important;z-index:-1;pointer-events:none}'
  + '.drift-behind img{display:block;width:100%;height:100%}';
