// Import from other apps and export to them. Loaded only when you open Import / Export.
//  In:  markdown and text files, whole folders (an Obsidian vault), Word .docx, web pages (.html),
//       Notion export (.zip), Evernote (.enex), Google Keep (Takeout .html/.json), Bear/Simplenote/Joplin (.md/.txt),
//       OneNote (a page or section saved as .mht "Single File Web Page"; pictures come along).
//  Out: this note as Markdown, text, Word, web page; or everything as a .zip any app can open.
import TurndownService from 'turndown';
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate';
import { fs, freeName, join, dirName, baseName, stem, ext, ATTACH as ATTACH_DIR, type Entry } from './fs';

export interface InFile { rel: string; data: Uint8Array }
export interface ImportReport { notes: number; docs: number; files: number; skipped: string[] }

const td = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-', emDelimiter: '*' });
td.addRule('strike', { filter: ['del', 's'] as any, replacement: (c) => `~~${c}~~` });
td.addRule('checkbox', { filter: (n) => n.nodeName === 'INPUT' && (n as HTMLInputElement).type === 'checkbox', replacement: (_c, n) => ((n as HTMLInputElement).checked ? '[x] ' : '[ ] ') });

export function htmlToMarkdown(html: string): string {
  return td.turndown(html).replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

const safe = (s: string) => s.replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Untitled';
/** Notion adds a long id to every name ("Meeting notes 1a2b…"): take it off. */
const notionClean = (s: string) => s.replace(/ [0-9a-f]{32}(?=(\.\w+)?$)/i, '');

async function put(path: string, data: string | Uint8Array): Promise<string> {
  const target = await freeName(dirName(path), baseName(path));
  if (typeof data === 'string') await fs.writeText(target, data);
  else await fs.writeBytes(target, data);
  return target;
}

export async function importFiles(files: InFile[], into: string): Promise<ImportReport> {
  const rep: ImportReport = { notes: 0, docs: 0, files: 0, skipped: [] };
  const docSection = (dir: string) => (dir.startsWith('Notes') ? 'Docs' + dir.slice(5) : dir);
  for (const f of files) {
    const x = ext(f.rel);
    const rel = f.rel.split('/').map((p) => safe(notionClean(p))).join('/');
    const dir = join(into, dirName(rel));
    try {
      if (x === 'zip') {
        const un = unzipSync(f.data);
        const inner = Object.entries(un).filter(([n, d]) => !n.endsWith('/') && d.length).map(([n, d]) => ({ rel: n, data: d }));
        const r = await importFiles(inner, join(into, safe(stem(f.rel))));
        rep.notes += r.notes; rep.docs += r.docs; rep.files += r.files; rep.skipped.push(...r.skipped);
      } else if (x === 'md' || x === 'markdown' || x === 'txt') {
        let text = strFromU8(f.data);
        // Notion links point at "Page%20abc123.md": tidy them into [[Page]]
        text = text.replace(/\[([^\]]+)\]\(([^)]+?)%20[0-9a-f]{32}\.md\)/gi, '[[$1]]');
        await put(join(dir, `${safe(notionClean(stem(f.rel)))}.${x === 'txt' ? 'txt' : 'md'}`), text);
        rep.notes++;
      } else if (x === 'html' || x === 'htm') {
        const html = strFromU8(f.data);
        const title = /<title>([^<]*)<\/title>/i.exec(html)?.[1]?.trim();
        await put(join(dir, `${safe(title || notionClean(stem(f.rel)))}.md`), htmlToMarkdown(html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')));
        rep.notes++;
      } else if (x === 'mht' || x === 'mhtml') {
        rep.notes += await importMht(f.data, dir, stem(f.rel));
      } else if (x === 'one' || x === 'onepkg' || x === 'onetoc2') {
        rep.skipped.push(`${f.rel} (OneNote's own file: in OneNote use File > Export > Section > Single File Web Page (.mht), then import that)`);
      } else if (x === 'enex') {
        const n = await importEvernote(strFromU8(f.data), join(into, safe(stem(f.rel))));
        rep.notes += n;
      } else if (x === 'json' && /keep/i.test(f.rel) || (x === 'json' && /"textContent"|"listContent"/.test(strFromU8(f.data.slice(0, 4000))))) {
        const j = JSON.parse(strFromU8(f.data));
        const body = j.listContent ? j.listContent.map((i: any) => `- [${i.isChecked ? 'x' : ' '}] ${i.text}`).join('\n') : j.textContent ?? '';
        const labels = (j.labels ?? []).map((l: any) => l.name);
        const front = labels.length ? `---\ntags: [${labels.join(', ')}]\n---\n` : '';
        await put(join(dir, `${safe(j.title || stem(f.rel))}.md`), front + body + '\n');
        rep.notes++;
      } else if (x === 'docx') {
        const { docxToHtml } = await import('./docx');
        const html = await docxToHtml(f.data);
        await put(join(docSection(dir), `${safe(stem(f.rel))}.ddoc`), JSON.stringify({ drift: 1, html }));
        rep.docs++;
      } else if (x === 'ddoc') {
        await put(join(docSection(dir), safe(baseName(f.rel))), f.data);
        rep.docs++;
      } else if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'pdf', 'csv', 'xlsx', 'pptx'].includes(x)) {
        await put(join(dir, safe(notionClean(baseName(f.rel)))), f.data);
        rep.files++;
      } else if (!baseName(f.rel).startsWith('.')) {
        rep.skipped.push(f.rel);
      }
    } catch (e) {
      rep.skipped.push(`${f.rel} (${String((e as Error).message ?? e)})`);
    }
  }
  return rep;
}

/** A OneNote page or section saved as .mht: the page becomes a markdown page, its pictures go in `attachments/` next to it. */
async function importMht(data: Uint8Array, dir: string, fallback: string): Promise<number> {
  const { readMht, partFor, pictureName, mhtTitle } = await import('./mhtParts');
  let raw = '';
  for (let i = 0; i < data.length; i += 0x8000) raw += String.fromCharCode(...data.subarray(i, i + 0x8000));
  const parts = readMht(raw);
  const page = parts.find((p) => p.type === 'text/html' && p.text);
  if (!page) throw new Error('no page inside');
  const doc = new DOMParser().parseFromString(page.text!, 'text/html');
  doc.querySelectorAll('script, style, link, meta, iframe, object, embed').forEach((n) => n.remove());
  const saved = new Map<object, string>();
  let n = 0;
  for (const img of [...doc.querySelectorAll('img')]) {
    const part = partFor(parts, img.getAttribute('src') ?? '');
    if (!part || !part.type.startsWith('image/')) { img.remove(); continue; }
    let name = saved.get(part);
    if (!name) {
      const path = await put(join(dir, ATTACH_DIR, safe(pictureName(part, ++n))), part.data);
      name = baseName(path); saved.set(part, name);
    }
    img.setAttribute('src', encodeURI(`${ATTACH_DIR}/${name}`));
    if (!img.getAttribute('alt')) img.setAttribute('alt', stem(name));
  }
  const title = safe(mhtTitle(page.text!, fallback));
  let body = htmlToMarkdown(doc.body?.innerHTML ?? '');
  // OneNote repeats the title and the date at the top of the page: the file name already says it.
  const lines = body.split('\n');
  if (lines[0]?.replace(/^#+\s*/, '').trim() === title) body = lines.slice(1).join('\n').replace(/^\s+/, '');
  await put(join(dir, `${title}.md`), body);
  return 1;
}

async function importEvernote(xml: string, dir: string): Promise<number> {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  let n = 0;
  for (const note of [...doc.getElementsByTagName('note')]) {
    const title = note.getElementsByTagName('title')[0]?.textContent ?? 'Untitled';
    const content = note.getElementsByTagName('content')[0]?.textContent ?? '';
    const tags = [...note.getElementsByTagName('tag')].map((t) => t.textContent ?? '').filter(Boolean);
    const created = note.getElementsByTagName('created')[0]?.textContent ?? '';
    const date = /^(\d{4})(\d{2})(\d{2})/.exec(created);
    const body = htmlToMarkdown(content.replace(/<\?xml[^>]*>|<!DOCTYPE[^>]*>/g, '').replace(/en-note/g, 'div').replace(/<en-todo checked="true"\s*\/?>/g, '[x] ').replace(/<en-todo[^>]*>/g, '[ ] ').replace(/<en-media[^>]*>/g, ''));
    const front = [tags.length ? `tags: [${tags.join(', ')}]` : '', date ? `created: ${date[1]}-${date[2]}-${date[3]}` : ''].filter(Boolean);
    await put(join(dir, `${safe(title)}.md`), (front.length ? `---\n${front.join('\n')}\n---\n` : '') + body);
    n++;
  }
  return n;
}

// ---- Export ---------------------------------------------------------------------------------------------------
function flatten(list: Entry[], out: Entry[] = []): Entry[] {
  for (const e of list) { out.push(e); if (e.children) flatten(e.children, out); }
  return out;
}

/** Everything (or one folder) as a .zip: notes stay .md, docs go out as both .ddoc and Word. */
export async function exportZip(folder: string, withWord: boolean, onProgress?: (n: number, total: number) => void): Promise<Uint8Array> {
  const all = flatten(await fs.tree()).filter((e) => !e.dir && !e.path.startsWith('.') && (!folder || e.path.startsWith(folder + '/')));
  const out: Record<string, Uint8Array> = {};
  const { docToDocx } = withWord ? await import('./docx') : { docToDocx: null as any };
  let i = 0;
  for (const f of all) {
    onProgress?.(++i, all.length);
    const data = await fs.readBytes(f.path);
    out[f.path] = data;
    if (withWord && ext(f.path) === 'ddoc') {
      try {
        const j = JSON.parse(strFromU8(data));
        const json = j.doc ?? (await htmlDoc(j.html ?? ''));
        out[f.path.replace(/\.ddoc$/, '.docx')] = await docToDocx(json, j.page ? (await import('./page')).cleanPage(j.page) : undefined);
      } catch { /* skip that one */ }
    }
  }
  out['README.txt'] = strToU8('Exported from Drift. Notes are Markdown (.md) and open in Obsidian, VS Code, Typora, Notion (Import > Markdown) and most note apps. Docs are .ddoc (Drift) plus a Word copy (.docx).\n');
  return zipSync(out, { level: 6 });
}

async function htmlDoc(html: string): Promise<any> {
  // A doc that was never edited is still HTML: build simple paragraphs for Word.
  const div = document.createElement('div');
  div.innerHTML = html;
  return { type: 'doc', content: [...div.querySelectorAll('h1,h2,h3,p,li')].map((el) => (/^H\d$/.test(el.tagName)
    ? { type: 'heading', attrs: { level: Number(el.tagName[1]) }, content: [{ type: 'text', text: el.textContent || ' ' }] }
    : { type: 'paragraph', content: el.textContent ? [{ type: 'text', text: el.textContent }] : [] })) };
}

export function standaloneHtml(title: string, bodyHtml: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title.replace(/</g, '&lt;')}</title>
<style>body{font:16px/1.6 -apple-system,'Segoe UI',sans-serif;max-width:760px;margin:40px auto;padding:0 20px;color:#222}
img{max-width:100%}pre{background:#f4f4f6;padding:10px;border-radius:6px;overflow:auto}code{background:#f1f1f3;padding:0 3px;border-radius:3px}
table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:4px 8px}blockquote{border-left:3px solid #aaa;margin:0;padding-left:12px;color:#555}</style>
</head><body>${bodyHtml}</body></html>`;
}
