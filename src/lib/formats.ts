// "Save as" for file types that work on Windows, Mac and Linux: Rich Text (.rtf), OpenDocument (.odt) and e-book (.epub).
// Everything starts from the note's HTML, so notes and docs both work. Loaded only when you export.
import { zipSync, strToU8 } from 'fflate';

const parse = (html: string) => new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body;

// ---- RTF (WordPad, TextEdit, Word, LibreOffice) -------------------------------------------------------------------
const rtfText = (s: string) => s.replace(/[\\{}]/g, (c) => `\\${c}`).replace(/[^\x00-\x7f]/g, (c) => {
  const n = c.charCodeAt(0); return `\\u${n > 32767 ? n - 65536 : n}?`;
}).replace(/\t/g, '\\tab ').replace(/\r?\n/g, '\\line ');

export function htmlToRtf(html: string): Uint8Array {
  const out: string[] = [];
  const inline = (n: Node): string => {
    if (n.nodeType === 3) return rtfText(n.textContent ?? '');
    if (!(n instanceof HTMLElement)) return '';
    const kids = () => [...n.childNodes].map(inline).join('');
    switch (n.tagName) {
      case 'STRONG': case 'B': return `{\\b ${kids()}}`;
      case 'EM': case 'I': return `{\\i ${kids()}}`;
      case 'U': return `{\\ul ${kids()}}`;
      case 'S': case 'DEL': case 'STRIKE': return `{\\strike ${kids()}}`;
      case 'CODE': return `{\\f1 ${kids()}}`;
      case 'BR': return '\\line ';
      case 'SUP': return `{\\super ${kids()}}`;
      case 'SUB': return `{\\sub ${kids()}}`;
      case 'IMG': return '';
      case 'A': return kids();
      default: return kids();
    }
  };
  const block = (el: Element, indent = 0) => {
    const tag = el.tagName;
    const m = /^H([1-6])$/.exec(tag);
    if (m) { const size = [40, 32, 28, 26, 24, 24][Number(m[1]) - 1]; out.push(`{\\pard\\sb240\\sa120\\b\\fs${size} ${inline(el)}\\par}`); return; }
    if (tag === 'P' || tag === 'DIV') {
      if ([...el.children].some((c) => /^(P|DIV|UL|OL|TABLE|H\d|BLOCKQUOTE|PRE)$/.test(c.tagName))) { [...el.children].forEach((c) => block(c, indent)); return; }
      out.push(`{\\pard\\li${indent}\\sa120 ${inline(el)}\\par}`); return;
    }
    if (tag === 'UL' || tag === 'OL') {
      let i = 1;
      for (const li of [...el.children]) {
        const own = [...li.childNodes].filter((c) => !(c instanceof HTMLElement && /^(UL|OL)$/.test(c.tagName)));
        const box = li.getAttribute('data-checked');
        const mark = box != null ? (box === 'true' ? '\\u9745? ' : '\\u9744? ') : tag === 'OL' ? `${i++}.\\tab ` : '\\bullet\\tab ';
        out.push(`{\\pard\\li${indent + 360}\\fi-360\\sa60 ${mark}${own.map(inline).join('').trim()}\\par}`);
        [...li.children].filter((c) => /^(UL|OL)$/.test(c.tagName)).forEach((c) => block(c, indent + 360));
      }
      return;
    }
    if (tag === 'BLOCKQUOTE') { [...el.children].forEach((c) => block(c, indent + 720)); if (!el.children.length) out.push(`{\\pard\\li${indent + 720}\\i ${inline(el)}\\par}`); return; }
    if (tag === 'PRE') { out.push(`{\\pard\\li${indent}\\f1\\fs20 ${rtfText(el.textContent ?? '')}\\par}`); return; }
    if (tag === 'HR') { out.push('{\\pard\\brdrb\\brdrs\\brdrw10\\brsp20 \\par}'); return; }
    if (tag === 'TABLE') {
      for (const tr of el.querySelectorAll('tr')) {
        const cells = [...tr.children];
        const w = Math.floor(9000 / Math.max(1, cells.length));
        out.push(`{\\trowd\\trgaph108${cells.map((_, i) => `\\clbrdrt\\brdrs\\clbrdrl\\brdrs\\clbrdrb\\brdrs\\clbrdrr\\brdrs\\cellx${w * (i + 1)}`).join('')}`
          + cells.map((c) => `\\pard\\intbl ${c.tagName === 'TH' ? '{\\b ' : '{'}${inline(c)}}\\cell`).join('') + '\\row}');
      }
      return;
    }
    if (tag === 'IMG' || tag === 'FIGURE') return;
    out.push(`{\\pard\\li${indent}\\sa120 ${inline(el)}\\par}`);
  };
  const body = parse(html);
  for (const n of [...body.childNodes]) {
    if (n instanceof Element) block(n);
    else if (n.textContent?.trim()) out.push(`{\\pard ${rtfText(n.textContent)}\\par}`);
  }
  const doc = `{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0\\fswiss Calibri;}{\\f1\\fmodern Consolas;}}\\fs24\n${out.join('\n')}\n}`;
  return strToU8(doc);
}

// ---- XHTML helper (well-formed markup for ODT and EPUB) -----------------------------------------------------------
const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---- ODT (LibreOffice on Linux, Word, Google Docs, Pages) ---------------------------------------------------------
export function htmlToOdt(title: string, html: string): Uint8Array {
  const span = (n: Node): string => {
    if (n.nodeType === 3) return xml(n.textContent ?? '').replace(/\t/g, '<text:tab/>').replace(/ {2,}/g, (m) => ` <text:s text:c="${m.length - 1}"/>`);
    if (!(n instanceof HTMLElement)) return '';
    const kids = [...n.childNodes].map(span).join('');
    switch (n.tagName) {
      case 'STRONG': case 'B': return `<text:span text:style-name="B">${kids}</text:span>`;
      case 'EM': case 'I': return `<text:span text:style-name="I">${kids}</text:span>`;
      case 'U': return `<text:span text:style-name="U">${kids}</text:span>`;
      case 'S': case 'DEL': case 'STRIKE': return `<text:span text:style-name="S">${kids}</text:span>`;
      case 'CODE': return `<text:span text:style-name="C">${kids}</text:span>`;
      case 'BR': return '<text:line-break/>';
      case 'A': return n.getAttribute('href') ? `<text:a xlink:type="simple" xlink:href="${xml(n.getAttribute('href')!)}">${kids}</text:a>` : kids;
      case 'IMG': return '';
      default: return kids;
    }
  };
  const block = (el: Element): string => {
    const tag = el.tagName;
    const m = /^H([1-6])$/.exec(tag);
    if (m) return `<text:h text:style-name="Heading_20_${m[1]}" text:outline-level="${m[1]}">${span(el)}</text:h>`;
    if (tag === 'P' || tag === 'DIV') {
      if ([...el.children].some((c) => /^(P|DIV|UL|OL|TABLE|H\d|BLOCKQUOTE|PRE)$/.test(c.tagName))) return [...el.children].map(block).join('');
      return `<text:p text:style-name="Text_20_body">${span(el)}</text:p>`;
    }
    if (tag === 'UL' || tag === 'OL') {
      return `<text:list text:style-name="${tag === 'OL' ? 'LNum' : 'LBul'}">${[...el.children].map((li) => {
        const own = [...li.childNodes].filter((c) => !(c instanceof HTMLElement && /^(UL|OL)$/.test(c.tagName)));
        const box = li.getAttribute('data-checked'); const mark = box != null ? (box === 'true' ? '☑ ' : '☐ ') : '';
        return `<text:list-item><text:p text:style-name="Text_20_body">${mark}${own.map(span).join('').trim()}</text:p>${[...li.children].filter((c) => /^(UL|OL)$/.test(c.tagName)).map(block).join('')}</text:list-item>`;
      }).join('')}</text:list>`;
    }
    if (tag === 'BLOCKQUOTE') return el.children.length ? [...el.children].map((c) => block(c).replace(/text:style-name="Text_20_body"/g, 'text:style-name="Quote"')).join('') : `<text:p text:style-name="Quote">${span(el)}</text:p>`;
    if (tag === 'PRE') return (el.textContent ?? '').split('\n').map((l) => `<text:p text:style-name="Code">${span(document.createTextNode(l))}</text:p>`).join('');
    if (tag === 'HR') return '<text:p text:style-name="Rule"/>';
    if (tag === 'TABLE') {
      const rows = [...el.querySelectorAll('tr')]; const cols = Math.max(1, ...rows.map((r) => r.children.length));
      return `<table:table><table:table-column table:number-columns-repeated="${cols}"/>${rows.map((r) => `<table:table-row>${[...r.children].map((c) =>
        `<table:table-cell table:style-name="Cell" office:value-type="string"><text:p>${c.tagName === 'TH' ? `<text:span text:style-name="B">${span(c)}</text:span>` : span(c)}</text:p></table:table-cell>`).join('')}</table:table-row>`).join('')}</table:table>`;
    }
    if (tag === 'IMG' || tag === 'FIGURE') return '';
    return `<text:p text:style-name="Text_20_body">${span(el)}</text:p>`;
  };
  const body = parse(html);
  const inner = [...body.childNodes].map((n) => (n instanceof Element ? block(n) : n.textContent?.trim() ? `<text:p>${xml(n.textContent)}</text:p>` : '')).join('');
  const ns = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" office:version="1.3"';
  const auto = `<office:automatic-styles>
<style:style style:name="B" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>
<style:style style:name="I" style:family="text"><style:text-properties fo:font-style="italic"/></style:style>
<style:style style:name="U" style:family="text"><style:text-properties style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"/></style:style>
<style:style style:name="S" style:family="text"><style:text-properties style:text-line-through-style="solid"/></style:style>
<style:style style:name="C" style:family="text"><style:text-properties style:font-name="Consolas" fo:font-family="Consolas"/></style:style>
<style:style style:name="Cell" style:family="table-cell"><style:table-cell-properties fo:border="0.5pt solid #999999" fo:padding="0.05in"/></style:style>
<text:list-style style:name="LBul"><text:list-level-style-bullet text:level="1" text:bullet-char="•"><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" fo:text-indent="-0.25in" fo:margin-left="0.25in"/></style:list-level-properties></text:list-level-style-bullet><text:list-level-style-bullet text:level="2" text:bullet-char="◦"><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" fo:text-indent="-0.25in" fo:margin-left="0.5in"/></style:list-level-properties></text:list-level-style-bullet></text:list-style>
<text:list-style style:name="LNum"><text:list-level-style-number text:level="1" style:num-format="1" style:num-suffix="."><style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" fo:text-indent="-0.25in" fo:margin-left="0.25in"/></style:list-level-properties></text:list-level-style-number></text:list-style>
</office:automatic-styles>`;
  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${ns}>${auto}<office:body><office:text>${inner || '<text:p/>'}</office:text></office:body></office:document-content>`;
  const heads = [1, 2, 3, 4, 5, 6].map((n) => `<style:style style:name="Heading_20_${n}" style:display-name="Heading ${n}" style:family="paragraph" style:parent-style-name="Standard" style:default-outline-level="${n}"><style:paragraph-properties fo:margin-top="0.17in" fo:margin-bottom="0.08in" fo:keep-with-next="always"/><style:text-properties fo:font-size="${[20, 16, 14, 13, 12, 12][n - 1]}pt" fo:font-weight="bold"/></style:style>`).join('');
  const styles = `<?xml version="1.0" encoding="UTF-8"?><office:document-styles ${ns}><office:font-face-decls><style:font-face style:name="Calibri" svg:font-family="Calibri"/><style:font-face style:name="Consolas" svg:font-family="Consolas"/></office:font-face-decls><office:styles>
<style:default-style style:family="paragraph"><style:text-properties style:font-name="Calibri" fo:font-family="Calibri" fo:font-size="12pt"/></style:default-style>
<style:style style:name="Standard" style:family="paragraph"/>
<style:style style:name="Text_20_body" style:display-name="Text body" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-bottom="0.08in" fo:line-height="115%"/></style:style>
<style:style style:name="Quote" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:margin-left="0.4in" fo:margin-bottom="0.08in"/><style:text-properties fo:font-style="italic" fo:color="#555555"/></style:style>
<style:style style:name="Code" style:family="paragraph" style:parent-style-name="Standard"><style:text-properties style:font-name="Consolas" fo:font-family="Consolas" fo:font-size="10pt"/></style:style>
<style:style style:name="Rule" style:family="paragraph"><style:paragraph-properties fo:border-bottom="0.5pt solid #999999" fo:margin-bottom="0.1in"/></style:style>
${heads}</office:styles><office:master-styles><style:master-page style:name="Standard" style:page-layout-name="pm1"/></office:master-styles><office:automatic-styles><style:page-layout style:name="pm1"><style:page-layout-properties fo:page-width="8.5in" fo:page-height="11in" fo:margin-top="1in" fo:margin-bottom="1in" fo:margin-left="1in" fo:margin-right="1in"/></style:page-layout></office:automatic-styles></office:document-styles>`;
  const meta = `<?xml version="1.0" encoding="UTF-8"?><office:document-meta ${ns}><office:meta><dc:title>${xml(title)}</dc:title><meta:generator>Drift</meta:generator></office:meta></office:document-meta>`;
  const manifest = `<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/></manifest:manifest>`;
  return zipSync({
    mimetype: [strToU8('application/vnd.oasis.opendocument.text'), { level: 0 }],
    'content.xml': strToU8(content), 'styles.xml': strToU8(styles), 'meta.xml': strToU8(meta),
    'META-INF/manifest.xml': strToU8(manifest),
  });
}

// ---- EPUB (Apple Books, Kindle app, any e-reader) -----------------------------------------------------------------
export function htmlToEpub(title: string, html: string, author = ''): Uint8Array {
  const body = parse(html);
  body.querySelectorAll('script,style').forEach((e) => e.remove());
  const xhtml = new XMLSerializer().serializeToString(body).replace(/^<body[^>]*>|<\/body>$/g, '');
  const id = `urn:uuid:${crypto.randomUUID?.() ?? Date.now().toString(16)}`;
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const page = `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en"><head><title>${xml(title)}</title><style>body{font-family:serif;line-height:1.5}img{max-width:100%}table{border-collapse:collapse}td,th{border:1px solid #999;padding:4px}</style></head><body><h1>${xml(title)}</h1>${xhtml}</body></html>`;
  const nav = `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${xml(title)}</title></head><body><nav epub:type="toc"><ol><li><a href="text.xhtml">${xml(title)}</a></li></ol></nav></body></html>`;
  const opf = `<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">${id}</dc:identifier><dc:title>${xml(title)}</dc:title><dc:language>en</dc:language>${author ? `<dc:creator>${xml(author)}</dc:creator>` : ''}<meta property="dcterms:modified">${now}</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="text" href="text.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="text"/></spine></package>`;
  const container = `<?xml version="1.0" encoding="UTF-8"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`;
  return zipSync({
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8(container),
    'OEBPS/content.opf': strToU8(opf), 'OEBPS/nav.xhtml': strToU8(nav), 'OEBPS/text.xhtml': strToU8(page),
  });
}

/** Every type "Save as" offers, in menu order. */
export const FORMATS = [
  { id: 'md', label: 'Markdown (.md)', hint: 'Obsidian, Notion, VS Code, GitHub' },
  { id: 'txt', label: 'Plain text (.txt)', hint: 'Notepad, TextEdit, anything' },
  { id: 'docx', label: 'Word (.docx)', hint: 'Word, Google Docs, Pages' },
  { id: 'odt', label: 'OpenDocument (.odt)', hint: 'LibreOffice (Linux), Word, Google Docs' },
  { id: 'rtf', label: 'Rich Text (.rtf)', hint: 'WordPad, TextEdit, any word processor' },
  { id: 'html', label: 'Web page (.html)', hint: 'Any browser, email' },
  { id: 'pdf', label: 'PDF', hint: 'Opens the print box: pick Save as PDF' },
  { id: 'epub', label: 'E-book (.epub)', hint: 'Apple Books, e-readers, Kindle app' },
] as const;
export type FormatId = (typeof FORMATS)[number]['id'];

/** Turns note HTML into the doc format the Word exporter reads (for notes that aren't docs yet). */
export async function htmlToDocJson(html: string): Promise<unknown> {
  const [{ generateJSON }, { default: StarterKit }, { TableKit }, { TaskItem, TaskList }, { default: Image }] = await Promise.all([
    import('@tiptap/core'), import('@tiptap/starter-kit'), import('@tiptap/extension-table'), import('@tiptap/extension-list'), import('@tiptap/extension-image'),
  ]);
  return generateJSON(html, [StarterKit, TableKit, TaskList, TaskItem.configure({ nested: true }), Image]);
}
