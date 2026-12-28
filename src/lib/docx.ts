// Word .docx in and out, with free libraries, all on this computer. Loaded only when a doc needs it.
import {
  AlignmentType, BorderStyle, DeletedTextRun, Document, ExternalHyperlink, InsertedTextRun, Footer, FootnoteReferenceRun, Header, HeadingLevel, ImageRun, LevelFormat, Packer, PageNumber, PageOrientation,
  Paragraph, ShadingType, Tab, Table, TableCell, TableRow, TabStopType, TextRun, WidthType, type IRunOptions, type ParagraphChild,
} from 'docx';
import { marginsOf, type PageStyle } from './page';
import { hasRuns, PAPERS, sheetOf, slots, type Sheet, type Slot } from './sheet';

/** Word -> HTML for the doc editor. Images come along inline. With `keepLook` (the Word exact view setting is on),
 *  the copy also keeps what mammoth drops: font sizes set on the text, left and hanging indents, and tables with no
 *  borders stay borderless (`data-tstyle="layout"`). */
export async function docxToHtml(data: Uint8Array, keepLook = false): Promise<string> {
  const mammoth = await import('mammoth/mammoth.browser');
  const arrayBuffer = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  if (!keepLook) return (await mammoth.convertToHtml({ arrayBuffer })).value;
  const res = await mammoth.convertToHtml({ arrayBuffer }, { styleMap: LOOK_MAP, transformDocument: (doc: any) => mammoth.transforms.run(markRun)(mammoth.transforms.paragraph(markPara)(doc)) });
  let borderless: boolean[] = [];
  try { borderless = await tableBorders(data); } catch { /* not a normal Word file: keep the borders */ }
  return keepLookHtml(res.value, borderless);
}

// Mammoth only keeps a run's or paragraph's look through its style map, so the look is written into a made-up style
// name (driftsz-<half points>, driftind-<half inches>, drifthang) that the map turns into a class, and the classes
// become the attributes the doc editor reads (font-size style, data-indent, data-pstyle).
const LOOK_MAP = [
  ...Array.from({ length: 200 }, (_, i) => `r[style-name='driftsz-${i + 1}'] => span.driftsz-${i + 1}`),
  ...Array.from({ length: 8 }, (_, i) => `p[style-name='driftind-${i + 1}'] => p.driftind-${i + 1}:fresh`),
  ...Array.from({ length: 8 }, (_, i) => `p[style-name='drifthang-${i}'] => p.drifthang-${i}:fresh`),
];
function markRun(r: any) {
  // Leave runs Word styles on purpose (footnote marks and the like) alone.
  if (!r.fontSize || (r.styleName && !/^strong$/i.test(r.styleName))) return r;
  const hp = Math.round(r.fontSize * 2);
  return hp >= 1 && hp <= 200 ? { ...r, styleName: `driftsz-${hp}` } : r;
}
function markPara(p: any) {
  // Headings, titles and lists keep their own mapping.
  if (p.numbering || (p.styleName && /heading|title|caption|footnote|endnote|annotation/i.test(p.styleName))) return p;
  const start = Number(p.indent?.start) || 0;
  const steps = Math.min(8, Math.round(start / 720)); // 720 twips = half an inch, the doc editor's indent step
  if (Number(p.indent?.hanging) > 0) return { ...p, styleName: `drifthang-${Math.max(0, steps - 1)}` };
  return steps > 0 ? { ...p, styleName: `driftind-${steps}` } : p;
}

/** Turns the look classes into the doc editor's own attributes. */
export function keepLookHtml(html: string, borderless: boolean[]): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  doc.querySelectorAll<HTMLElement>('[class*="drift"]').forEach((el) => {
    for (const c of [...el.classList]) {
      let m: RegExpExecArray | null;
      if ((m = /^driftsz-(\d+)$/.exec(c))) el.style.fontSize = `${Number(m[1]) / 2}pt`;
      else if ((m = /^driftind-(\d+)$/.exec(c))) el.setAttribute('data-indent', m[1]);
      else if ((m = /^drifthang-(\d+)$/.exec(c))) { el.setAttribute('data-pstyle', 'hang'); if (+m[1]) el.setAttribute('data-indent', m[1]); }
      else continue;
      el.classList.remove(c);
    }
    if (!el.classList.length) el.removeAttribute('class');
  });
  doc.querySelectorAll('table').forEach((t, i) => { if (borderless[i]) t.setAttribute('data-tstyle', 'layout'); });
  return doc.body.innerHTML;
}

/** For each table in the Word file (in order, nested ones included): true when nothing draws a border on it —
 *  not the table, not its table style (or the styles it's based on), not any of its cells. */
export async function tableBorders(data: Uint8Array): Promise<boolean[]> {
  const { unzipSync, strFromU8 } = await import('fflate');
  const files = unzipSync(data, { filter: (f) => f.name === 'word/document.xml' || f.name === 'word/styles.xml' });
  const parse = (name: string) => files[name] ? new DOMParser().parseFromString(strFromU8(files[name]), 'application/xml') : null;
  const body = parse('word/document.xml');
  const styles = parse('word/styles.xml');
  if (!body) return [];
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const kids = (el: Element | null | undefined, name: string) => (el ? [...el.children].filter((c) => c.localName === name) : []);
  const val = (el: Element) => el.getAttributeNS(W, 'val') ?? el.getAttribute('w:val') ?? '';
  const drawn = (borders: Element | undefined) => !!borders && [...borders.children].some((b) => !['nil', 'none', ''].includes(val(b)));
  const styleById = new Map<string, Element>();
  for (const st of styles ? [...styles.getElementsByTagNameNS(W, 'style')] : []) styleById.set(st.getAttributeNS(W, 'styleId') ?? '', st);
  const styleDraws = (id: string, seen = new Set<string>()): boolean => {
    const st = styleById.get(id);
    if (!st || seen.has(id)) return false;
    seen.add(id);
    if (drawn(kids(kids(st, 'tblPr')[0], 'tblBorders')[0]) || drawn(kids(kids(st, 'tcPr')[0], 'tcBorders')[0])) return true;
    const base = kids(st, 'basedOn')[0];
    return base ? styleDraws(val(base), seen) : false;
  };
  return [...body.getElementsByTagNameNS(W, 'tbl')].map((tbl) => {
    const pr = kids(tbl, 'tblPr')[0];
    const own = kids(pr, 'tblBorders')[0];
    if (own) return !drawn(own) && !cellsDraw(tbl);
    const style = kids(pr, 'tblStyle')[0];
    if (style && styleDraws(val(style))) return false;
    return !cellsDraw(tbl);
  });
  function cellsDraw(tbl: Element): boolean {
    for (const tr of kids(tbl, 'tr')) for (const tc of kids(tr, 'tc')) if (drawn(kids(kids(tc, 'tcPr')[0], 'tcBorders')[0])) return true;
    return false;
  }
}

// ---- TipTap JSON -> .docx ----------------------------------------------------------------------------------------
interface PMNode {
  type: string;
  attrs?: Record<string, any>;
  content?: PMNode[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, any> }[];
}

const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6];
const ALIGN: Record<string, (typeof AlignmentType)[keyof typeof AlignmentType]> = {
  left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED,
};

function hex(c?: string): string | undefined {
  if (!c) return undefined;
  const m = /^#?([0-9a-f]{6})$/i.exec(c.trim());
  if (m) return m[1];
  const rgb = /rgba?\((\d+),\s*(\d+),\s*(\d+)/i.exec(c);
  if (rgb) return [rgb[1], rgb[2], rgb[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('');
  return undefined;
}
function pt(size?: string): number | undefined {
  if (!size) return undefined;
  const n = parseFloat(size);
  if (!n) return undefined;
  return Math.round((size.endsWith('px') ? n * 0.75 : n) * 2); // docx wants half-points
}

/** Tracked-change numbers in the Word file being written (each must be different). */
let changeId = 0;
function runs(nodes: PMNode[] = [], extra: Partial<IRunOptions> = {}): ParagraphChild[] {
  const out: ParagraphChild[] = [];
  for (const n of nodes) {
    if (n.type === 'hardBreak') { out.push(new TextRun({ text: '', break: 1 })); continue; }
    if (n.type === 'footnoteRef') { const i = noteIds.indexOf(n.attrs?.id); if (i >= 0) out.push(new FootnoteReferenceRun(i + 1)); continue; }
    if (n.type === 'image') { const img = imageRun(n); if (img) out.push(img); continue; }
    if (n.type !== 'text') continue;
    const o: any = { text: n.text ?? '', ...extra };
    let link: string | undefined;
    for (const m of n.marks ?? []) {
      if (m.type === 'bold') o.bold = true;
      if (m.type === 'italic') o.italics = true;
      if (m.type === 'underline') o.underline = {};
      if (m.type === 'strike') o.strike = true;
      if (m.type === 'code') o.font = 'Consolas';
      if (m.type === 'superscript') o.superScript = true;
      if (m.type === 'subscript') o.subScript = true;
      if (m.type === 'highlight') o.shading = { type: ShadingType.CLEAR, fill: hex(m.attrs?.color) ?? 'FFF59D', color: 'auto' };
      if (m.type === 'textStyle') {
        if (m.attrs?.color) o.color = hex(m.attrs.color);
        if (m.attrs?.fontFamily) o.font = String(m.attrs.fontFamily).split(',')[0].replace(/['"]/g, '').trim();
        if (m.attrs?.fontSize) o.size = pt(m.attrs.fontSize);
      }
      if (m.type === 'link') link = m.attrs?.href;
    }
    // Suggested edits (docSuggest.ts) become Word's own tracked changes, with who and when.
    const sug = (n.marks ?? []).find((m) => m.type === 'suggestDel') ?? (n.marks ?? []).find((m) => m.type === 'suggestIns');
    if (sug) {
      const at = Number(sug.attrs?.at);
      const who = { id: ++changeId, author: String(sug.attrs?.by || 'Drift'), date: new Date(at > 0 ? at : Date.now()).toISOString().replace(/\.\d+Z$/, 'Z') };
      out.push(sug.type === 'suggestDel' ? new DeletedTextRun({ ...o, ...who }) : new InsertedTextRun({ ...o, ...who }));
      continue;
    }
    const run = new TextRun(link ? { ...o, style: 'Hyperlink' } : o);
    out.push(link ? new ExternalHyperlink({ link, children: [run] }) : run);
  }
  return out;
}

function imageRun(n: PMNode): ImageRun | null {
  const src: string = n.attrs?.src ?? '';
  const m = /^data:image\/(png|jpe?g|gif|bmp);base64,(.+)$/i.exec(src);
  if (!m) return null;
  const bin = atob(m[2]);
  const data = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
  const w = Number(n.attrs?.width) || 480;
  const h = Number(n.attrs?.height) || Math.round(w * 0.66);
  const type = m[1].toLowerCase().startsWith('jp') ? 'jpg' : (m[1].toLowerCase() as 'png' | 'gif' | 'bmp');
  return new ImageRun({ type, data, transformation: { width: Math.min(w, 600), height: Math.min(h, 600 * (h / w)) } });
}

let firstIndent = false; // set from the page settings for one export
let noteIds: string[] = []; // footnote ids in the order their numbers appear in the text
let baseSize = 24; // body text size in half-points
let textTwips = 9360; // the text area's width (for the table of contents' page-number tab)
let breakNext = false; // a page break before the next block

function indentFor(n: PMNode, listLevel: number, align?: string) {
  const ps = n.attrs?.pstyle as string | undefined;
  if (ps === 'hang') return { indent: { left: 720, hanging: 720 } };
  if (listLevel >= 0 || ps === 'noindent' || ps === 'title' || ps === 'subtitle' || (align && align !== AlignmentType.LEFT && align !== AlignmentType.JUSTIFIED)) return {};
  return firstIndent ? { indent: { firstLine: 720 } } : {};
}
/** Line spacing set on this paragraph itself (docTools.ts). Word counts 240 as one line. */
const lineOf = (n: PMNode) => (n.attrs?.line ? { spacing: { line: Math.round(Number(n.attrs.line) * 240) } } : {});
function takeBreak() { const b = breakNext; breakNext = false; return b ? { pageBreakBefore: true } : {}; }

const NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const NO_BORDERS = { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE };

/** Design blocks (docDesign.ts) -> Word paragraph shading, borders and run options. */
function blockLook(n: PMNode): { para: Record<string, any>; run: Partial<IRunOptions> } {
  const a = n.attrs ?? {};
  const bc = hex(a.bc), bf = hex(a.bf), bt = hex(a.bt);
  const run: any = bt ? { color: bt } : {};
  switch (a.block) {
    case 'band': return { para: { shading: { type: ShadingType.CLEAR, fill: bf ?? bc ?? '1E3A5F', color: 'auto' } }, run };
    case 'box': case 'pill': return { para: { shading: { type: ShadingType.CLEAR, fill: bf ?? 'F1F5F9', color: 'auto' } }, run: { ...run, ...(a.block === 'pill' && bc ? { color: bc, bold: true } : {}) } };
    case 'rule': return { para: { border: { bottom: { style: BorderStyle.SINGLE, size: 10, color: bc ?? '333333', space: 2 } } }, run };
    case 'center-rule': return { para: { alignment: AlignmentType.CENTER }, run: { ...run, ...(bc ? { color: bc } : {}) } };
    case 'caps': case 'kicker': return { para: {}, run: { ...run, allCaps: true, characterSpacing: 40, ...(bc ? { color: bc } : {}), ...(a.block === 'kicker' ? { bold: true } : {}) } };
    case 'quote': return { para: { border: { left: { style: BorderStyle.SINGLE, size: 18, color: bc ?? '999999', space: 8 } } }, run: { ...run, italics: true } };
    default: return { para: {}, run };
  }
}

function table(n: PMNode): Table {
  const ts = n.attrs?.tstyle as string | undefined;
  const tc = hex(n.attrs?.tc) ?? '334155';
  const line = { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' };
  const rows = (n.content ?? []).map((r, ri) => new TableRow({
    children: (r.content ?? []).map((cell) => {
      const head = cell.type === 'tableHeader';
      const bg = hex(cell.attrs?.bg);
      const fill = bg ?? (ts === 'striped' ? (head ? tc : ri % 2 === 1 ? 'F3F5F8' : undefined) : ts ? undefined : head ? 'EEEEEE' : undefined);
      return new TableCell({
        children: (() => { const b = blocks(cell.content, -1, false, true, head && ts === 'striped' && !bg ? { color: 'FFFFFF' } : {}); return b.length ? b : [new Paragraph('')]; })() as Paragraph[],
        columnSpan: cell.attrs?.colspan ?? 1, rowSpan: cell.attrs?.rowspan ?? 1,
        ...(fill ? { shading: { type: ShadingType.CLEAR, fill, color: 'auto' } } : {}),
        ...(cell.attrs?.valign === 'middle' ? { verticalAlign: 'center' as const } : {}),
        ...(Array.isArray(cell.attrs?.colwidth) && cell.attrs.colwidth[0] ? { width: { size: Math.round(cell.attrs.colwidth[0] * 15), type: WidthType.DXA } } : {}),
        ...(bg && ts === 'layout' ? { margins: { top: 200, bottom: 200, left: 220, right: 220 } } : {}),
      });
    }),
  }));
  const borders = ts === 'layout' || ts === 'striped' ? NO_BORDERS
    : ts === 'lines' ? { ...NO_BORDERS, bottom: line, insideHorizontal: line, top: { style: BorderStyle.SINGLE, size: 8, color: tc } }
    : undefined;
  return new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE }, ...(borders ? { borders } : {}) });
}

function blocks(nodes: PMNode[] = [], listLevel = -1, ordered = false, inCell = false, runExtra: Partial<IRunOptions> = {}): (Paragraph | Table)[] {
  const out: (Paragraph | Table)[] = [];
  for (const n of nodes) {
    const align = ALIGN[n.attrs?.textAlign as string];
    switch (n.type) {
      case 'pageBreak':
        breakNext = true;
        break;
      case 'table':
        out.push(table(n));
        break;
      case 'columns': { // side by side (docColumns.ts): a table with no borders, one cell per column, equal widths
        const cols = n.content ?? [];
        const w = Math.floor(textTwips / Math.max(1, cols.length));
        out.push(new Table({
          width: { size: 100, type: WidthType.PERCENTAGE }, borders: NO_BORDERS, columnWidths: cols.map(() => w),
          rows: [new TableRow({ children: cols.map((col) => new TableCell({
            width: { size: w, type: WidthType.DXA }, margins: { left: 120, right: 120 },
            children: (() => { const b = blocks(col.content, -1, false, true); return b.length ? b : [new Paragraph('')]; })() as Paragraph[],
          })) })],
        }));
        break;
      }
      case 'footnotes': // the notes go out as real Word footnotes (docToDocx)
        break;
      case 'toc': {
        // The finished rows come from the editor (DocEditor's getJSON): text, a dotted tab, the page.
        const rows: { level: number; text: string; page: number }[] = Array.isArray(n.attrs?.entries) ? n.attrs.entries : [];
        const top = Math.min(3, ...rows.map((r) => r.level));
        out.push(new Paragraph({ children: [new TextRun({ text: 'Contents', bold: true, size: Math.round(baseSize * 1.15) })], spacing: { after: 120 }, ...takeBreak() }));
        for (const r of rows) out.push(new Paragraph({
          indent: { left: (r.level - top) * 360 }, spacing: { after: 40, line: 276 },
          tabStops: [{ type: TabStopType.RIGHT, position: textTwips, leader: 'dot' }],
          children: [new TextRun(r.text), ...(r.page ? [new TextRun({ children: [new Tab(), String(r.page)] })] : [])],
        }));
        break;
      }
      case 'paragraph': {
        const lk = blockLook(n);
        const big = n.attrs?.pstyle === 'title' ? { heading: HeadingLevel.TITLE } : {};
        if (n.attrs?.pstyle === 'subtitle') lk.run = { ...lk.run, size: Math.round(baseSize * 1.25), color: '595959' };
        out.push(new Paragraph({
          ...big, ...lk.para, children: runs(n.content, { ...runExtra, ...lk.run }), alignment: align ?? lk.para.alignment, ...(inCell ? {} : indentFor(n, listLevel, align)), ...lineOf(n), ...takeBreak(),
          ...(listLevel >= 0 ? (ordered ? { numbering: { reference: 'num', level: listLevel } } : { bullet: { level: listLevel } }) : {}),
        }));
        break;
      }
      case 'heading': {
        const lk = blockLook(n);
        out.push(new Paragraph({ ...lk.para, children: runs(n.content, { ...runExtra, ...lk.run }), heading: HEADINGS[(n.attrs?.level ?? 1) - 1], alignment: align, ...lineOf(n), ...takeBreak() }));
        break;
      }
      case 'bulletList':
      case 'taskList':
        for (const li of n.content ?? []) out.push(...blocks(li.content, listLevel + 1, false));
        break;
      case 'orderedList':
        for (const li of n.content ?? []) out.push(...blocks(li.content, listLevel + 1, true));
        break;
      case 'blockquote':
        for (const p of blocks(n.content, listLevel, ordered)) out.push(p);
        break;
      case 'codeBlock':
        for (const line of (n.content?.map((c) => c.text ?? '').join('') ?? '').split('\n')) {
          out.push(new Paragraph({ children: [new TextRun({ text: line, font: 'Consolas' })] }));
        }
        break;
      case 'horizontalRule':
        out.push(new Paragraph({ border: { bottom: { style: 'single', size: 6, color: 'AAAAAA', space: 1 } }, children: [] }));
        break;
      case 'image': {
        const img = imageRun(n);
        if (img) out.push(new Paragraph({ children: [img], alignment: AlignmentType.CENTER }));
        break;
      }
      default:
        if (n.content) out.push(...blocks(n.content, listLevel, ordered));
    }
  }
  return out;
}

/** The doc's header or footer as one Word paragraph: left, then a centered tab stop, then a right one. Page numbers are Word fields. */
function runLine(sh: Sheet, row: Slot[], textWidth: number): Paragraph {
  const num = (): (string | Tab | (typeof PageNumber)[keyof typeof PageNumber])[] => [
    ...(sh.numStyle === 'page' || sh.numStyle === 'pageof' ? ['Page '] : []), PageNumber.CURRENT,
    ...(sh.numStyle === 'of' || sh.numStyle === 'pageof' ? [' of ', PageNumber.TOTAL_PAGES] : []),
  ];
  const part = (x: Slot, tab: boolean) => new TextRun({ children: [...(tab ? [new Tab()] : []), ...(x.text ? [x.text + (x.num ? ' ' : '')] : []), ...(x.num ? num() : [])] });
  return new Paragraph({
    tabStops: [{ type: TabStopType.CENTER, position: Math.round(textWidth / 2) }, { type: TabStopType.RIGHT, position: Math.round(textWidth) }],
    children: [part(row[0], false), part(row[1], true), part(row[2], true)],
  });
}

export async function docToDocx(json: PMNode, page?: PageStyle): Promise<Uint8Array> {
  const sh = page?.sheet ? sheetOf(page) : null;
  const sd = page ? marginsOf(page) : null;
  // Word wants the portrait size plus "landscape"; it turns the sheet itself.
  const [, pw, ph] = sh ? PAPERS[sh.paper] : ['', 8.5, 11];
  const textWidth = ((sh?.landscape ? ph : pw) - (sd ? sd.left + sd.right : 2)) * 1440;
  const sl = sh && hasRuns(sh) ? slots(sh) : null;
  const used = (row: Slot[]) => row.some((x) => x.text || x.num);
  baseSize = Math.round((page?.size ?? 12) * 2);
  textTwips = Math.round(textWidth);
  // Footnotes: the numbers in the text, in order, and each one's note from the list at the end of the doc.
  noteIds = [];
  changeId = 1000; // well clear of the numbers Word gives bookmarks and comments
  const noteText = new Map<string, PMNode[]>();
  const scan = (n: PMNode) => {
    if (n.type === 'footnoteRef' && n.attrs?.id && !noteIds.includes(n.attrs.id)) noteIds.push(n.attrs.id);
    else if (n.type === 'footnoteItem') noteText.set(n.attrs?.id, n.content ?? []);
    else n.content?.forEach(scan);
  };
  scan(json);
  const ids = [...noteIds];
  firstIndent = !!page?.indent;
  breakNext = false;
  const doc = new Document({
    creator: 'Drift',
    ...(ids.length ? { footnotes: Object.fromEntries(ids.map((id, i) => [i + 1, { children: [new Paragraph({ children: runs(noteText.get(id)) })] }])) } : {}),
    ...(page ? {
      styles: {
        default: {
          document: {
            run: { ...(page.font ? { font: page.font } : {}), size: Math.round(page.size * 2) },
            paragraph: { spacing: { line: Math.round(page.line * 240), after: Math.round(page.after * 20) } },
          },
        },
      },
    } : {}),
    numbering: {
      config: [{
        reference: 'num',
        levels: [0, 1, 2, 3].map((level) => ({
          level, format: LevelFormat.DECIMAL, text: `%${level + 1}.`, alignment: AlignmentType.START,
          style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
        })),
      }],
    },
    sections: [{
      properties: page && sd ? {
        page: {
          margin: { top: sd.top * 1440, bottom: sd.bottom * 1440, left: sd.left * 1440, right: sd.right * 1440, header: Math.round(sd.top * 720), footer: Math.round(sd.bottom * 720) },
          ...(sh ? { size: { width: Math.round(pw * 1440), height: Math.round(ph * 1440), orientation: sh.landscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT } } : {}),
        },
        ...(sl && sh?.skipFirst ? { titlePage: true } : {}),
      } : {},
      ...(sl && sh && used(sl.top) ? { headers: { default: new Header({ children: [runLine(sh, sl.top, textWidth)] }), ...(sh.skipFirst ? { first: new Header({ children: [new Paragraph('')] }) } : {}) } } : {}),
      ...(sl && sh && used(sl.bottom) ? { footers: { default: new Footer({ children: [runLine(sh, sl.bottom, textWidth)] }), ...(sh.skipFirst ? { first: new Footer({ children: [new Paragraph('')] }) } : {}) } } : {}),
      children: blocks(json.content),
    }],
  });
  const blob = await Packer.toBlob(doc);
  return new Uint8Array(await blob.arrayBuffer());
}

