// Boards, diagrams and tables of pages that sit inside a page or document, for print, Preview and Word: a board becomes a picture,
// a table becomes an ordinary table. Loaded only then.
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { boardPicture } from '../views/boardPicture';
import { asText, rowsOf } from '../views/baseMath';
import type { BaseConfig, BaseRow } from '../views/BaseView';
import { escapeHtml } from '../ui/printRoot';

export interface OutHost { find(target: string): string | null; read(path: string): Promise<string>; rows(): BaseRow[] }
const DRAWN = /\.(excalidraw|drawio\.svg)$/i;
export const canOut = (path: string) => DRAWN.test(path) || /\.dbase$/i.test(path);
const nameOf = (p: string) => (p.split('/').pop() ?? p).replace(/\.(excalidraw|drawio\.svg|dbase)$/i, '');

async function picture(path: string, raw: string): Promise<{ src: string; w: number; h: number } | null> {
  const box = document.createElement('div'), root = createRoot(box);
  try {
    flushSync(() => root.render(boardPicture(path, raw)));
    const svg = box.querySelector('svg'), img = box.querySelector('img');
    let src = img?.src ?? '', w = 0, h = 0;
    if (svg) { const [, , vw, vh] = svg.getAttribute('viewBox')!.split(' ').map(Number); w = vw; h = vh; svg.setAttribute('width', String(vw)); svg.setAttribute('height', String(vh)); src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`; }
    if (!src) return null;
    const pic = new Image(); pic.src = src; await pic.decode();
    w ||= pic.naturalWidth || 800; h ||= pic.naturalHeight || 500;
    const k = Math.min(1600 / w, 2000 / h, 3), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(pic, 0, 0, c.width, c.height);
    const show = Math.min(600, w); return { src: c.toDataURL('image/png'), w: Math.round(show), h: Math.round((show * h) / w) };
  } catch { return null; } finally { root.unmount(); }
}
function cells(raw: string, host: OutHost): string[][] {
  const c = JSON.parse(raw) as BaseConfig, rows = rowsOf(c, host.rows()).slice(0, 2000);
  const head = (k: string) => k.charAt(0).toUpperCase() + k.slice(1);
  return [['Name', ...c.columns.map(head)], ...rows.map((r) => [r.name, ...c.columns.map((k) => (k === 'tags' ? r.tags.join(', ') : asText(r.props[k])))])];
}
/** Finished HTML for one, or null when it isn't one of these or can't be read. Everything from a file is escaped. */
export async function outHtml(path: string, host: OutHost): Promise<string | null> {
  if (!canOut(path)) return null;
  try {
    const raw = await host.read(path);
    if (DRAWN.test(path)) { const p = await picture(path, raw); return p ? `<p><img src="${p.src}" width="${p.w}" height="${p.h}" alt="${escapeHtml(nameOf(path))}"></p>` : `<p>${escapeHtml(nameOf(path))}</p>`; }
    const [h, ...rows] = cells(raw, host);
    return `<table><thead><tr>${h.map((x) => `<th>${escapeHtml(x)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((x) => `<td>${escapeHtml(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  } catch { return null; }
}
/** A document's HTML with its spots filled (print, PDF, the other file types). */
export async function fillDocHtml(html: string, host: OutHost): Promise<string> {
  if (!html.includes('drift-embed')) return html;
  const t = document.createElement('template'); t.innerHTML = html;
  for (const el of t.content.querySelectorAll<HTMLElement>('div[data-type="drift-embed"]')) { const p = host.find(el.dataset.target ?? ''), x = p && (await outHtml(p, host)); const n = document.createElement('template'); n.innerHTML = x || ''; el.replaceWith(n.content); }
  return t.innerHTML;
}
interface J { type: string; attrs?: Record<string, unknown>; content?: J[]; text?: string }
/** A document's content with its spots filled (Word). */
export async function fillDocJson(doc: J, host: OutHost): Promise<J> {
  if (!doc?.content) return doc;
  const out: J[] = [];
  for (const n of doc.content) {
    if (n.type !== 'driftEmbed') { out.push(await fillDocJson(n, host)); continue; }
    const p = host.find(String(n.attrs?.target ?? '')); if (!p) continue;
    const para = (text: string): J => ({ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] });
    try {
      const raw = await host.read(p);
      if (DRAWN.test(p)) { const x = await picture(p, raw); out.push(x ? { type: 'image', attrs: { src: x.src, width: x.w, height: x.h } } : para(nameOf(p))); } else out.push({ type: 'table', content: cells(raw, host).map((r, i) => ({ type: 'tableRow', content: r.map((c) => ({ type: i ? 'tableCell' : 'tableHeader', content: [para(c)] })) })) });
    } catch { out.push(para(nameOf(p))); }
  }
  return { ...doc, content: out };
}
