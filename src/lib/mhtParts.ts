// OneNote import (Dec 21, 2026; the owner asked for it): OneNote saves a page or a whole section as a "Single File Web Page" (.mht / .mhtml),
// which is a web page and its pictures packed in one mail-style file. This reads that pack. Pure: no app imports (npm run test:onenote).

export interface MhtPart { type: string; location: string; cid: string; name: string; data: Uint8Array; text?: string }

const latin = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);
function fromB64(s: string): Uint8Array {
  const clean = s.replace(/[^A-Za-z0-9+/=]/g, '');
  const bin = atob(clean.slice(0, clean.length - (clean.length % 4)));
  return latin(bin);
}
function fromQp(s: string): Uint8Array {
  const out: number[] = [];
  const t = s.replace(/=\r?\n/g, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '=' && /^[0-9A-Fa-f]{2}$/.test(t.slice(i + 1, i + 3))) { out.push(parseInt(t.slice(i + 1, i + 3), 16)); i += 2; }
    else out.push(t.charCodeAt(i) & 0xff);
  }
  return Uint8Array.from(out);
}
function headers(block: string): Record<string, string> {
  const h: Record<string, string> = {};
  for (const line of block.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) h[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  return h;
}
const param = (v: string, key: string) => new RegExp(`${key}\\s*=\\s*(?:"([^"]*)"|([^;\\s]+))`, 'i').exec(v)?.slice(1).find((x) => x !== undefined) ?? '';
function decodeText(data: Uint8Array, charset: string): string {
  try { return new TextDecoder(charset || 'utf-8').decode(data); } catch { return new TextDecoder('utf-8').decode(data); }
}

/** The parts of an .mht file (read as Latin-1, one char per byte). Text parts carry `text`. Empty when it isn't one. */
export function readMht(raw: string): MhtPart[] {
  const split = /\r?\n\r?\n/.exec(raw);
  if (!split) return [];
  const top = headers(raw.slice(0, split.index));
  const boundary = param(top['content-type'] ?? '', 'boundary');
  const bodies = boundary ? raw.split(`--${boundary}`).slice(1).filter((p) => !p.startsWith('--')) : [raw];
  const out: MhtPart[] = [];
  for (const p of bodies) {
    const s = p.replace(/^\r?\n/, '');
    const m = /\r?\n\r?\n/.exec(s);
    const h = boundary ? (m ? headers(s.slice(0, m.index)) : {}) : top;
    const body = boundary ? (m ? s.slice(m.index + m[0].length) : '') : raw.slice(split.index + split[0].length);
    const ct = h['content-type'] ?? 'text/plain', type = ct.split(';')[0].trim().toLowerCase();
    const enc = (h['content-transfer-encoding'] ?? '').toLowerCase();
    const data = enc === 'base64' ? fromB64(body) : enc === 'quoted-printable' ? fromQp(body) : latin(body);
    const location = h['content-location'] ?? '', cid = (h['content-id'] ?? '').replace(/^<|>$/g, '');
    const name = param(h['content-disposition'] ?? '', 'filename') || param(ct, 'name') || location.split(/[\\/]/).pop()?.split(/[?#]/)[0] || '';
    const part: MhtPart = { type, location, cid, name, data };
    if (type.startsWith('text/')) part.text = decodeText(data, param(ct, 'charset'));
    out.push(part);
  }
  return out;
}

/** The part a picture's `src` in the page points at: same address, `cid:`, or the same file name at the end. */
export function partFor(parts: MhtPart[], src: string): MhtPart | undefined {
  const s = src.trim();
  if (/^cid:/i.test(s)) return parts.find((p) => p.cid === s.slice(4));
  const exact = parts.find((p) => p.location && p.location === s);
  if (exact) return exact;
  let tail = s.split(/[\\/]/).pop()?.split(/[?#]/)[0] ?? '';
  try { tail = decodeURIComponent(tail); } catch { /* keep as is */ }
  return tail ? parts.find((p) => !p.type.startsWith('text/') && (p.location.split(/[\\/]/).pop() === tail || p.name === tail)) : undefined;
}

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/bmp': 'bmp', 'image/svg+xml': 'svg' };
/** A file name for a picture part (its own, or "picture n.<ext>"). */
export function pictureName(p: MhtPart, n: number): string {
  const ext = EXT[p.type] ?? (p.name.split('.').pop() || 'png');
  const own = p.name.replace(/[\\/:*?"<>|]/g, '-').trim();
  return own && /\.[a-z0-9]{2,4}$/i.test(own) ? own : `picture ${n}.${ext}`;
}

/** OneNote puts the page title in <title>, or the first big line: the name for the page. */
export function mhtTitle(html: string, fallback: string): string {
  const t = /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1]?.replace(/\s+/g, ' ').trim();
  return t || fallback;
}
