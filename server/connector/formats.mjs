// Drift's file kinds, read as plain text for an AI and written back the way Drift writes them.
// .md / .txt = plain text. .ddoc = { drift: 1, html } (TipTap HTML). .dbase = a table over the pages in a folder.
// .excalidraw = a whiteboard (Excalidraw's own file). .dform = a form (read only here).
import crypto from 'node:crypto';
import { Marked } from 'marked';

// ---- Markdown to doc HTML ---------------------------------------------------------------------------------------
// HTML the AI typed is never passed on: it is shown as text. Links keep only http(s), mailto and drift: addresses.
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const md = new Marked({ gfm: true, breaks: false });
md.use({
  renderer: {
    html: ({ text }) => esc(text),
    link({ href, tokens }) {
      const words = this.parser.parseInline(tokens);
      return /^(https?:|mailto:|drift:)/i.test(href ?? '') ? `<a href="${esc(href)}">${words}</a>` : words;
    },
    image: ({ text }) => esc(text ?? ''),
  },
});
export const mdToHtml = (text) => md.parse(String(text ?? ''), { async: false }).trim();

// ---- Doc HTML to plain markdown (good enough to read and quote) -------------------------------------------------
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ', apos: "'" };
const unesc = (s) => s.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+|#39);/gi, (m, e) => (ENT[e.toLowerCase()] ?? (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : m)));
export function htmlToText(html) {
  let s = String(html ?? '');
  s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '');
  s = s.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, n, t) => `\n\n${'#'.repeat(Number(n))} ${t}\n\n`);
  s = s.replace(/<li[^>]*data-checked="true"[^>]*>/gi, '\n- [x] ').replace(/<li[^>]*data-checked="false"[^>]*>/gi, '\n- [ ] ');
  s = s.replace(/<li[^>]*>/gi, '\n- ').replace(/<\/li>/gi, '');
  s = s.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**').replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*');
  s = s.replace(/<a [^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)');
  s = s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|blockquote|ul|ol|table|tr|pre|section)>/gi, '\n\n').replace(/<\/t[dh]>/gi, ' | ');
  s = s.replace(/<[^>]+>/g, '');
  return unesc(s).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function readDoc(text) {
  const d = JSON.parse(text);
  if (!d || typeof d.html !== 'string') throw new Error('Not a Drift doc.');
  return d;
}
export const newDoc = (markdown, tags) => JSON.stringify({ drift: 1, html: mdToHtml(markdown), ...(tags?.length ? { tags } : {}) });

// ---- Whiteboards ---------------------------------------------------------------------------------------------------
const rid = () => crypto.randomBytes(8).toString('base64url').slice(0, 10);
const seed = () => crypto.randomInt(1, 2 ** 31 - 1);
const COLORS = { blue: ['#1971c2', '#a5d8ff'], green: ['#2f9e44', '#b2f2bb'], red: ['#e03131', '#ffc9c9'], yellow: ['#f08c00', '#ffec99'], purple: ['#6741d9', '#d0bfff'], gray: ['#495057', '#e9ecef'], none: ['#1e1e1e', 'transparent'] };
const base = (type, x, y, w, h, color) => ({
  id: rid(), type, x, y, width: w, height: h, angle: 0, strokeColor: (COLORS[color] ?? COLORS.none)[0], backgroundColor: (COLORS[color] ?? COLORS.none)[1],
  fillStyle: 'solid', strokeWidth: 2, strokeStyle: 'solid', roughness: 1, opacity: 100, groupIds: [], frameId: null,
  roundness: type === 'rectangle' ? { type: 3 } : type === 'arrow' ? { type: 2 } : null, seed: seed(), version: 1, versionNonce: seed(), isDeleted: false,
  boundElements: [], updated: Date.now(), link: null, locked: false,
});
const textEl = (x, y, w, h, words, containerId, size = 20) => ({
  ...base('text', x, y, w, h, 'none'), text: words, originalText: words, fontSize: size, fontFamily: 5, textAlign: containerId ? 'center' : 'left',
  verticalAlign: containerId ? 'middle' : 'top', containerId: containerId ?? null, autoResize: true, lineHeight: 1.25, backgroundColor: 'transparent',
});
const lines = (s) => String(s).split('\n');
const textSize = (s, size = 20) => ({ w: Math.max(...lines(s).map((l) => l.length), 1) * size * 0.55, h: lines(s).length * size * 1.25 });

/** Turns simple items ("a box that says X", "an arrow from A to B") into Excalidraw elements, placed after `start`. */
export function boardElements(items, links, start = { x: 0, y: 0 }) {
  const els = [], byKey = new Map();
  items.forEach((it, i) => {
    const words = String(it.text ?? '').slice(0, 2000);
    const shape = it.shape ?? 'box';
    const t = textSize(words);
    const w = it.width ?? (shape === 'text' ? t.w : Math.max(160, t.w + 40));
    const h = it.height ?? (shape === 'text' ? t.h : Math.max(70, t.h + 30));
    const x = it.x ?? start.x + (i % 4) * 260, y = it.y ?? start.y + Math.floor(i / 4) * 170;
    if (shape === 'text') {
      const te = textEl(x, y, w, h, words, null, it.size ?? 20);
      els.push(te); byKey.set(it.key ?? `#${i}`, te); return;
    }
    const type = shape === 'circle' ? 'ellipse' : shape === 'diamond' ? 'diamond' : 'rectangle';
    const box = base(type, x, y, w, h, it.color ?? (shape === 'note' ? 'yellow' : 'blue'));
    els.push(box);
    if (words) {
      const te = textEl(x + 10, y + (h - t.h) / 2, w - 20, t.h, words, box.id);
      box.boundElements.push({ type: 'text', id: te.id });
      els.push(te);
    }
    byKey.set(it.key ?? `#${i}`, box);
  });
  for (const l of links ?? []) {
    const a = byKey.get(l.from), b = byKey.get(l.to);
    if (!a || !b) continue;
    const ax = a.x + a.width / 2, ay = a.y + a.height / 2, bx = b.x + b.width / 2, by = b.y + b.height / 2;
    // From the edge of one shape to the edge of the other (on the line between their middles).
    const edge = (e, dx, dy) => { const s = Math.min(e.width / 2 / Math.abs(dx || 1e-9), e.height / 2 / Math.abs(dy || 1e-9)); return Math.min(s, 1); };
    const dx = bx - ax, dy = by - ay, sa = edge(a, dx, dy), sb = edge(b, dx, dy);
    const x1 = ax + dx * sa, y1 = ay + dy * sa, x2 = bx - dx * sb, y2 = by - dy * sb;
    const ar = { ...base('arrow', x1, y1, Math.abs(x2 - x1), Math.abs(y2 - y1), 'none'), points: [[0, 0], [x2 - x1, y2 - y1]], lastCommittedPoint: null,
      startBinding: { elementId: a.id, focus: 0, gap: 6 }, endBinding: { elementId: b.id, focus: 0, gap: 6 }, startArrowhead: null, endArrowhead: 'arrow', elbowed: false };
    a.boundElements.push({ type: 'arrow', id: ar.id }); b.boundElements.push({ type: 'arrow', id: ar.id });
    els.push(ar);
    if (l.label) {
      const t = textSize(l.label, 16), te = textEl(x1 + (x2 - x1) / 2 - t.w / 2, y1 + (y2 - y1) / 2 - t.h / 2, t.w, t.h, String(l.label).slice(0, 200), ar.id, 16);
      ar.boundElements.push({ type: 'text', id: te.id });
      els.push(te);
    }
  }
  return els;
}
export const newBoard = (elements) => JSON.stringify({ type: 'excalidraw', version: 2, source: 'drift', elements, appState: { viewBackgroundColor: 'transparent' }, files: {} }, null, 2);
export function readBoard(text) {
  const b = JSON.parse(text);
  if (!b || !Array.isArray(b.elements)) throw new Error('Not a whiteboard.');
  return b;
}
/** What is on a board, in words. */
export function boardText(b) {
  const live = b.elements.filter((e) => !e.isDeleted);
  const words = live.filter((e) => e.type === 'text' && e.text).map((e) => `- ${e.text.replace(/\n/g, ' / ')}`);
  const shapes = {};
  for (const e of live) if (e.type !== 'text') shapes[e.type] = (shapes[e.type] ?? 0) + 1;
  const count = Object.entries(shapes).map(([k, n]) => `${n} ${k}${n > 1 ? 's' : ''}`).join(', ');
  return `Whiteboard with ${live.length} parts${count ? ` (${count})` : ''}.\n\nWords on it:\n${words.join('\n') || '(none)'}`;
}
/** Bottom of what is on the board, so new things go below it. */
export function below(b) {
  const live = b.elements.filter((e) => !e.isDeleted);
  if (!live.length) return { x: 0, y: 0 };
  return { x: Math.min(...live.map((e) => e.x)), y: Math.max(...live.map((e) => e.y + (e.height ?? 0))) + 120 };
}

// ---- Tables (.dbase) ---------------------------------------------------------------------------------------------
export const NEW_TABLE = { drift: 1, folder: 'Notes', tag: '', view: 'table', columns: ['status', 'due', 'category'], sort: { key: 'name', dir: 1 }, groupBy: '', filters: [] };
export function readTable(text) {
  const c = JSON.parse(text);
  if (!c || c.drift !== 1 || typeof c.folder !== 'string' || !Array.isArray(c.columns)) throw new Error('Not a Drift table.');
  return c;
}
/** The pages a table shows: .md and .ddoc pages under its folder (any depth) that have its tag (when it has one). */
export const inTable = (cfg, path, tags) => (!cfg.folder || path.startsWith(cfg.folder + '/')) && (!cfg.tag || tags.includes(cfg.tag));

// ---- Forms ---------------------------------------------------------------------------------------------------------
export function formText(text) {
  const f = JSON.parse(text);
  const qs = [];
  for (const p of f.pages ?? []) {
    qs.push(`\n## ${p.title || 'Page'}`);
    for (const q of p.items ?? []) qs.push(`- ${q.label ?? q.id} (${q.type ?? 'question'}${q.required ? ', required' : ''}${q.options?.length ? `: ${q.options.join(' / ')}` : ''})`);
  }
  return `Form "${f.title ?? ''}"${f.desc ? `: ${f.desc}` : ''}\n\nQuestions:\n${qs.join('\n') || '(none found)'}`;
}
