// pdf.js (pdfjs-dist, Apache-2.0), loaded only when a PDF is shown: the PDF tab (PdfView.tsx) or a ![[file.pdf]] embed.
// Everything it reads comes from the app itself: the worker file (bundled by Vite) and the files under /pdfjs/ (character
// maps, symbol fonts, image decoders, color profile; served / copied by `pdfAssets` in vite.config.ts). Never a CDN.
//
// Safety: a PDF can come from anyone. pdf.js 6 never evaluates code from a font or a function, scripts inside a PDF never
// run (no scripting sandbox is loaded, no annotation layer with scripting), XFA forms are off, and the file is only read.
import * as pdfjs from 'pdfjs-dist';
import { fs } from '../lib/fs';

type Entry = { path: string; modified?: number; children?: Entry[] };
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export { pdfjs };
export type { PDFDocumentProxy, PDFPageProxy, PageViewport, RenderTask } from 'pdfjs-dist';

const own = (dir: string) => new URL(`${import.meta.env.BASE_URL}pdfjs/${dir}/`, location.href).href;

/** Opens a PDF from its bytes. The bytes are copied first: pdf.js hands its copy to the worker, and the caller keeps its own. */
export function openPdf(data: Uint8Array) {
  return pdfjs.getDocument({
    data: data.slice(),
    cMapUrl: own('cmaps'), cMapPacked: true,
    standardFontDataUrl: own('standard_fonts'),
    wasmUrl: own('wasm'),
    iccUrl: own('iccs'),
    enableXfa: false,
    verbosity: 0,
  });
}

/** The first page as a picture (a JPEG data address), for ![[file.pdf]] in Preview and print. null = not a PDF it can read. */
export async function firstPagePicture(data: Uint8Array, width = 640): Promise<string | null> {
  const task = openPdf(data);
  try {
    const doc = await task.promise;
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    // `width` px wide, but a very tall (or very thin) first page is shrunk to at most 4 widths tall and 4 million pixels.
    let scale = Math.min(width / base.width, (width * 4) / base.height);
    if (base.width * base.height * scale * scale > 4_000_000) scale = Math.sqrt(4_000_000 / (base.width * base.height));
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(vp.width));
    canvas.height = Math.max(1, Math.round(vp.height));
    await page.render({ canvas, viewport: vp }).promise;
    const url = canvas.toDataURL('image/jpeg', 0.88);
    canvas.width = canvas.height = 0;
    // A canvas the browser couldn't make gives "data:," : then the embed falls back to the name as a link.
    return url.length > 100 ? url : null;
  } catch {
    return null;
  } finally {
    void task.destroy();
  }
}

/** First-page pictures already made, by path + modified time (Preview redraws often; the PDF is read once). */
const pictures = new Map<string, Promise<string | null>>();
const modified = (list: Entry[], path: string): number | undefined => {
  for (const e of list) { if (e.path === path) return e.modified; if (e.children && path.startsWith(`${e.path}/`)) return modified(e.children, path); }
  return undefined;
};
/** ![[file.pdf]] in Preview, the notebook reader and print: the first page of a PDF in the notes folder. */
export function embedPicture(path: string, tree: Entry[]): Promise<string | null> {
  const key = `${path}|${modified(tree, path) ?? ''}`;
  let p = pictures.get(key);
  if (!p) {
    p = fs.readBytes(path).then((b) => firstPagePicture(b), () => null);
    pictures.set(key, p);
    if (pictures.size > 24) pictures.delete(pictures.keys().next().value!);
  }
  return p;
}
