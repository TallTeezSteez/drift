// The words inside PDFs, Word, Excel and PowerPoint files, for Find anything (Settings > Editor, "Look inside PDFs and Office files").
// Loaded at the first search. Files are read one at a time in the background, newest first, and what was read is remembered on this
// computer (IndexedDB), so each file is only read once until it changes. Searching never waits for it: results come in as files are read.
// Read-only, nothing leaves the computer. Pure parts are in officeText.ts (npm run test:filetext).
import { fs } from './fs';
import { officeText } from './officeText';

export const CAN = /\.(pdf|docx|xlsx|pptx)$/i;
const MAX_FILE = 60 * 1024 * 1024, MAX_TEXT = 800_000;
export interface FileEntry { path: string; modified?: number; size?: number }
interface Kept { m: number; text: string }
const kept = new Map<string, Kept>();

const db = new Promise<IDBDatabase | null>((ok) => { try { const r = indexedDB.open('drift-filetext', 1); r.onupgradeneeded = () => r.result.createObjectStore('t'); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); } catch { ok(null); } });
const store = async (mode: IDBTransactionMode) => (await db)?.transaction('t', mode).objectStore('t');
const loaded = (async () => {
  const s = await store('readonly'); if (!s) return;
  await new Promise<void>((ok) => { const r = s.openCursor(); r.onsuccess = () => { const c = r.result; if (!c) return ok(); kept.set(String(c.key), c.value as Kept); c.continue(); }; r.onerror = () => ok(); });
})().catch(() => undefined);

async function pdfText(data: Uint8Array): Promise<string> {
  const { openPdf } = await import('../views/pdfjs');
  const task = openPdf(data), pages: string[] = [];
  try {
    const doc = await task.promise; let n = 0;
    for (let i = 1; i <= doc.numPages && n < MAX_TEXT; i++) {
      const page = await doc.getPage(i), c = await page.getTextContent();
      const text = c.items.map((x) => ('str' in x ? x.str + (x.hasEOL ? '\n' : '') : '')).join('');
      pages.push(text); n += text.length; page.cleanup();
    }
  } finally { void task.destroy(); }
  return pages.join('\f');
}

/** What was read from this file, if it's still that version. */
export const textOf = (f: FileEntry): string | null => { const k = kept.get(f.path); return k && k.m === (f.modified ?? 0) ? k.text : null; };

let busy = false, first = true;
/** Reads the files not read yet. Tells the window ("drift-filetext") as they come in, at most twice a second. */
export async function readAll(files: FileEntry[]): Promise<void> {
  await loaded;
  if (first) { first = false; if (kept.size) window.dispatchEvent(new Event('drift-filetext')); } // what was read before is here now
  const there = new Set(files.map((f) => f.path));
  const todo = files.filter((f) => textOf(f) === null).sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0));
  if (busy) return;
  busy = true;
  let told = Date.now();
  const tell = () => { told = Date.now(); window.dispatchEvent(new Event('drift-filetext')); };
  try {
    const s = await store('readwrite'); for (const k of [...kept.keys()]) if (!there.has(k)) { kept.delete(k); s?.delete(k); }
    for (const f of todo) {
      let text = '';
      try { if ((f.size ?? 0) <= MAX_FILE) { const data = await fs.readBytes(f.path); text = /\.pdf$/i.test(f.path) ? await pdfText(data) : officeText(f.path, data); } } catch { /* locked, damaged or with a password: found by name only */ }
      const k = { m: f.modified ?? 0, text: text.slice(0, MAX_TEXT) };
      kept.set(f.path, k); (await store('readwrite'))?.put(k, f.path);
      if (Date.now() - told > 500) tell();
      await new Promise((ok) => setTimeout(ok, 15)); // typing and scrolling come first
    }
    if (todo.length) tell();
  } finally { busy = false; }
}
/** Where a find is: "Page 12" / "Slide 3" (Word and Excel have no pages to count). */
export const whereIn = (path: string, text: string, at: number) => { const x = /\.(pdf|pptx)$/i.exec(path)?.[1].toLowerCase(); return x ? `${x === 'pdf' ? 'Page' : 'Slide'} ${text.slice(0, at).split('\f').length}: ` : ''; };
