// Print for the PDF viewer. Like every print in Drift it goes through the hidden #print-root (src/ui/printRoot.tsx), so only
// the PDF's own pages print, never the app. Each page is drawn at 150 dpi as a picture and printed on paper of the page's own
// size (named @page rules, so a PDF that mixes Letter and landscape pages keeps both). The print box options (margins, text
// size, title) are for notes and docs and don't apply here, so Print.tsx's dialog is skipped and the system print box shows.
import { printPage } from '../lib/system';
import type { PDFDocumentProxy } from './pdfjs';

const DPI = 150;
/** Picture addresses of the last print; given back when the next one starts (the print box may still be reading them). */
let lastUrls: string[] = [];

/** Empties the print copy if it is this viewer's, and frees its pictures. */
export function clearPrint(): void {
  const root = document.getElementById('print-root');
  if (root?.classList.contains('pdf-print')) { root.replaceChildren(); root.className = ''; }
  for (const u of lastUrls) URL.revokeObjectURL(u);
  lastUrls = [];
}

export async function printPdf(doc: PDFDocumentProxy, progress: (done: number, total: number) => void, stopped: () => boolean): Promise<void> {
  clearPrint();
  const sheets: { url: string; w: number; h: number }[] = [];
  const urls: string[] = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      if (stopped()) return;
      progress(i, doc.numPages);
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: DPI / 72 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      await page.render({ canvas, viewport: vp, intent: 'print' }).promise;
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.92));
      canvas.width = canvas.height = 0;
      page.cleanup();
      if (!blob) continue;
      const url = URL.createObjectURL(blob);
      urls.push(url);
      sheets.push({ url, w: base.width, h: base.height });
    }
    if (stopped() || !sheets.length) return;
    const root = document.getElementById('print-root');
    const style = document.getElementById('print-page-style');
    if (!root || !style) return;
    const kinds = new Map<string, string>();
    for (const s of sheets) { const k = `${s.w.toFixed(2)}pt ${s.h.toFixed(2)}pt`; if (!kinds.has(k)) kinds.set(k, `pdfsheet${kinds.size}`); }
    const first = sheets[0];
    style.textContent = `@page { size: ${first.w.toFixed(2)}pt ${first.h.toFixed(2)}pt; margin: 0; }\n`
      + [...kinds].map(([size, name]) => `@page ${name} { size: ${size}; margin: 0; }`).join('\n');
    root.className = 'pdf-print';
    root.removeAttribute('style');
    root.replaceChildren(...sheets.map((s) => {
      const img = document.createElement('img');
      img.src = s.url;
      img.alt = '';
      img.style.width = `${s.w.toFixed(2)}pt`;
      // A hair shorter than the paper, so rounding never pushes a blank page out.
      img.style.height = `${(s.h - 0.5).toFixed(2)}pt`;
      img.style.setProperty('page', kinds.get(`${s.w.toFixed(2)}pt ${s.h.toFixed(2)}pt`)!);
      return img;
    }));
    await Promise.all([...root.querySelectorAll('img')].map((im) => im.decode().catch(() => {})));
    lastUrls = urls.splice(0);
    // When the print box closes the print copy is emptied and its pictures freed (also when the tab closes, or at the next print).
    window.addEventListener('afterprint', clearPrint, { once: true });
    await new Promise((r) => setTimeout(r, 60));
    await printPage();
  } finally {
    for (const u of urls) URL.revokeObjectURL(u); // only the ones not handed to the print copy (stopped or failed)
  }
}
