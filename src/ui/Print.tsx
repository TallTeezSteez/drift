// Printing. The page prints only the document (never the app around it), on white paper, with the paper size,
// margins, orientation, title, date and page numbers picked here. The system print box comes after, where
// "Microsoft Print to PDF" also makes a PDF.
import { marginsOf, pageVars, type PageStyle } from '../lib/page';
import { useEffect, useMemo, useState } from 'react';
import { Printer, X } from 'lucide-react';
import { setSettings, useSettings, type PrintOptions } from '../lib/settings';
import { printPage } from '../lib/system';
import { hasRuns, PAPERS, paperSize, sheetOf, slots, type NumStyle, type Sheet, type Slot } from '../lib/sheet';

const PAPER_IN: Record<PrintOptions['paper'], [number, number]> = { Letter: [8.5, 11], A4: [8.27, 11.69], Legal: [8.5, 14] };
const MARGIN_IN: Record<PrintOptions['margins'], number> = { narrow: 0.5, normal: 1, wide: 1.25 };

export interface PrintJob {
  title: string;
  html: string; // the document body, already rendered
  kind: 'md' | 'txt' | 'ddoc';
  /** A doc's own page settings (font, spacing, margins). They win over the print margins and text size. */
  page?: PageStyle;
}

/** A doc that set its own sheet (paper, landscape, header, footer, page number) prints with it; the choices here step aside. */
const ownSheet = (pg?: PageStyle): Sheet | null => (pg?.sheet ? sheetOf(pg) : null);

const cssText = (t: string) => `"${t.replace(/[\\"]/g, '\\$&')}"`;
/** The page number as CSS counters: "Page " counter(page) " of " counter(pages). */
const cssNum = (st: NumStyle) => `${st === 'page' || st === 'pageof' ? '"Page " ' : ''}counter(page)${st === 'of' || st === 'pageof' ? ' " of " counter(pages)' : ''}`;

/** The doc's header and footer as page-margin boxes: they sit in the middle of the top / bottom margin on every printed page. */
function runCss(sh: Sheet, pg: PageStyle): string {
  const font = `${pg.size}pt ${pg.font ? `'${pg.font.replace(/[^\w \-]/g, '')}', ` : ''}'IBM Plex Sans', 'Segoe UI', Calibri, sans-serif`;
  const sl = slots(sh);
  const boxes: string[] = [], first: string[] = [];
  const put = (edge: 'top' | 'bottom', row: Slot[]) => row.forEach((x, i) => {
    if (!x.text && !x.num) return;
    const name = `@${edge}-${['left', 'center', 'right'][i]}`;
    boxes.push(`${name} { content: ${[x.text ? cssText(x.text + (x.num ? ' ' : '')) : '', x.num ? cssNum(sh.numStyle) : ''].filter(Boolean).join(' ')}; font: ${font}; color: #1a1a1a; white-space: nowrap; }`);
    first.push(`${name} { content: none; }`);
  });
  put('top', sl.top);
  put('bottom', sl.bottom);
  return [boxes.join(' '), sh.skipFirst ? `@page :first { ${first.join(' ')} }` : ''].join('\n').replace(/^\n/, '');
}

function pageCss(o: PrintOptions, pg?: PageStyle): string {
  const m = pg ? pg.margin : MARGIN_IN[o.margins];
  const sd = pg ? marginsOf(pg) : { top: m, right: m, bottom: m, left: m };
  const sh = ownSheet(pg);
  const [w, h] = sh ? paperSize(sh) : [0, 0];
  const size = sh ? `${w}in ${h}in` : `${o.paper === 'A4' ? 'A4' : o.paper.toLowerCase()} ${o.orientation}`;
  const own = sh && pg && hasRuns(sh) ? runCss(sh, pg).split('\n') : null;
  const nums = o.pageNumbers && !own;
  const footer = nums ? `@bottom-center { content: "Page " counter(page) " of " counter(pages); font: 9pt 'IBM Plex Sans', 'Segoe UI', sans-serif; color: #666; }` : '';
  return `@page { size: ${size}; margin: ${sd.top}in ${sd.right}in ${Math.max(sd.bottom, nums ? 0.6 : 0)}in ${sd.left}in; ${footer} ${own?.[0] ?? ''} }${own?.[1] ? `\n${own[1]}` : ''}`;
}

function header(job: PrintJob, o: PrintOptions): string {
  if (!o.title && !o.date) return '';
  const date = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  return `<header class="print-head">${o.title ? `<div class="print-title">${escapeHtml(job.title)}</div>` : ''}${o.date ? `<div class="print-date">${date}</div>` : ''}</header>`;
}

import { escapeHtml } from './printRoot';

function docHtml(job: PrintJob, o: PrintOptions): string {
  // A doc prints exactly as its pages look in the editor: no extra title block (it has its own header in Page setup), and each
  // table in the same kind of box the editor puts it in, so the space around a table is the same on paper.
  if (job.page) return `<article class="print-body kind-${job.kind}">${job.html.replace(/<table/g, '<div class="tw"><table').replace(/<\/table>/g, '</table></div>')}</article>`;
  return `${header(job, o)}<article class="print-body kind-${job.kind}">${job.html}</article>`;
}

/** The print copy with its text diagrams drawn for paper (dark on white). Never fails: a problem keeps the screen drawing. */
async function paper(html: string): Promise<string> {
  if (!html.includes('data-mmd-src')) return html;
  try { return await (await import('../lib/textDiagrams')).forPaper(html); } catch { return html; }
}

/** Waits for every picture in the print copy to finish loading, so nothing prints blank. */
function imagesLoaded(root: HTMLElement): Promise<void> {
  const imgs = [...root.querySelectorAll('img')].filter((i) => !i.complete);
  return Promise.all(imgs.map((i) => new Promise<void>((res) => { i.onload = i.onerror = () => res(); setTimeout(res, 4000); }))).then(() => {});
}

/** Slides (src/views/Slides.tsx): one slide on each landscape page, on white, straight to the system print box (which also makes PDFs). */
export async function printSlides(slides: string[]): Promise<void> {
  const root = document.getElementById('print-root'), style = document.getElementById('print-page-style');
  if (!root || !style) return;
  style.textContent = '@page { size: letter landscape; margin: 0.5in; }';
  root.className = 'print-doc slides-print';
  root.removeAttribute('style');
  root.innerHTML = slides.map((h) => `<section class="print-slide">${h}</section>`).join('');
  await imagesLoaded(root);
  await new Promise((r) => setTimeout(r, 60));
  await printPage();
}

export function PrintDialog({ job, onClose }: { job: PrintJob; onClose(): void }) {
  const o = useSettings().print;
  const set = (patch: Partial<PrintOptions>) => setSettings({ print: { ...o, ...patch } });
  const [printing, setPrinting] = useState(false);
  const sh = ownSheet(job.page);
  const [w, h] = PAPER_IN[o.paper];
  const [pw, ph] = sh ? paperSize(sh) : o.orientation === 'portrait' ? [w, h] : [h, w];
  const fromDoc = <span className="muted">(from the doc's Page setup)</span>;
  const scale = 300 / (pw * 96); // preview sheet is 300px wide
  const made = useMemo(() => docHtml(job, o), [job, o]);
  // Diagrams from text are drawn again dark on white for paper (textDiagrams.ts is already loaded when the page has one).
  const [html, setHtml] = useState(made);
  useEffect(() => {
    setHtml(made);
    if (!made.includes('data-mmd-src')) return;
    let live = true;
    void paper(made).then((h) => { if (live) setHtml(h); });
    return () => { live = false; };
  }, [made]);
  const pg = job.page;
  const docClass = `print-doc${o.keepColors || job.page?.design ? ' keep-colors' : ''}${job.page?.design ? ' dz' : ''}${pg ? ' paged' : ''}${pg?.indent ? ' indented' : ''}`;
  const docVars: Record<string, string> = pg ? pageVars(pg) : {};
  const fontSize = `${((pg ? pg.size : 11) * o.scale) / 100}pt`;

  async function go() {
    setPrinting(true);
    const root = document.getElementById('print-root')!;
    const style = document.getElementById('print-page-style')!;
    style.textContent = pageCss(o, job.page);
    root.className = docClass;
    root.removeAttribute('style');
    for (const [k, v] of Object.entries(docVars)) root.style.setProperty(k, v);
    root.style.fontSize = fontSize;
    root.innerHTML = await paper(made);
    await imagesLoaded(root);
    onClose();
    await new Promise((r) => setTimeout(r, 60));
    await printPage();
    setPrinting(false);
  }

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void go(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const row = (label: string, el: React.ReactNode) => <div className="field"><label>{label}</label>{el}</div>;
  return (
    <div className="scrim" onMouseDown={onClose}>
      <div className="dialog printdlg" onMouseDown={(e) => e.stopPropagation()}>
        <header><Printer className="icon" />Print “{job.title}”<span className="grow" /><button className="iconbtn" title="Close" onClick={onClose}><X className="icon" /></button></header>
        <div className="printcols">
          <div className="printopts">
            {sh ? row('Paper', <span className="muted">{PAPERS[sh.paper][0].split(' (')[0]}, {sh.landscape ? 'landscape' : 'portrait'} {fromDoc}</span>) : <>
              {row('Paper', <select value={o.paper} onChange={(e) => set({ paper: e.target.value as PrintOptions['paper'] })}>
                <option>Letter</option><option>A4</option><option>Legal</option></select>)}
              {row('Layout', <select value={o.orientation} onChange={(e) => set({ orientation: e.target.value as PrintOptions['orientation'] })}>
                <option value="portrait">Portrait</option><option value="landscape">Landscape</option></select>)}
            </>}
            {pg ? row('Margins', <span className="muted">{pg.sides ? 'Custom' : `${pg.margin}"`} (from the doc's Page setup)</span>) : row('Margins', <select value={o.margins} onChange={(e) => set({ margins: e.target.value as PrintOptions['margins'] })}>
              <option value="narrow">Narrow (0.5 in)</option><option value="normal">Normal (1 in)</option><option value="wide">Wide (1.25 in)</option></select>)}
            {row('Text size', <select value={o.scale} onChange={(e) => set({ scale: Number(e.target.value) })}>
              {[80, 90, 100, 110, 125, 150].map((n) => <option key={n} value={n}>{n}%</option>)}</select>)}
            {!pg && row('Title at the top', <label className="toggle"><input type="checkbox" checked={o.title} onChange={(e) => set({ title: e.target.checked })} /><span /></label>)}
            {!pg && row("Today's date", <label className="toggle"><input type="checkbox" checked={o.date} onChange={(e) => set({ date: e.target.checked })} /><span /></label>)}
            {sh && hasRuns(sh) ? row('Header and footer', fromDoc)
              : row('Page numbers', <label className="toggle"><input type="checkbox" checked={o.pageNumbers} onChange={(e) => set({ pageNumbers: e.target.checked })} /><span /></label>)}
            {row('Print text colors', <label className="toggle"><input type="checkbox" checked={o.keepColors} onChange={(e) => set({ keepColors: e.target.checked })} /><span /></label>)}
            <p className="muted" style={{ margin: '12px 0 0' }}>Next, pick your printer in the Windows print box. To make a PDF, pick “Microsoft Print to PDF”.</p>
          </div>
          <div className="printpreview">
            <div className="sheet" style={{ width: 300, height: ph * 96 * scale }}>
              <div
                className={docClass}
                style={{
                  ...docVars, width: pw * 96, minHeight: ph * 96, transform: `scale(${scale})`, transformOrigin: 'top left',
                  padding: pg ? `${marginsOf(pg).top}in ${marginsOf(pg).right}in ${marginsOf(pg).bottom}in ${marginsOf(pg).left}in` : `${MARGIN_IN[o.margins]}in`, fontSize,
                } as React.CSSProperties}
                dangerouslySetInnerHTML={{ __html: html }}
              />
            </div>
            <div className="muted" style={{ textAlign: 'center', marginTop: 6 }}>First page preview · {sh ? `${PAPERS[sh.paper][0].split(' (')[0]} ${sh.landscape ? 'landscape' : 'portrait'}` : `${o.paper} ${o.orientation}`}</div>
          </div>
        </div>
        <footer><span className="grow" /><button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" autoFocus disabled={printing} onClick={() => void go()}><Printer className="icon" />Print…</button></footer>
      </div>
    </div>
  );
}

