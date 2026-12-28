// What's on a whiteboard or diagram, as a small picture. Used by the library cards and by boards shown inside a page.
import { ext } from '../lib/fs';

/** A small picture of what is on a whiteboard or diagram, for its library card. Whiteboard: its shapes, lines and words redrawn
 *  as a plain SVG from the file (the real editor is far too heavy to load for a card). Diagram: the file is already a picture.
 *  Nothing from the file is put in as HTML: numbers and colors go in as attributes, a diagram goes in as an <img>. */
const num = (v: unknown, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);
const hue = (v: unknown, d: string) => (typeof v === 'string' && /^(#[0-9a-f]{3,8}|[a-z]+)$/i.test(v) ? v : d);
export function boardPicture(file: string, raw: string): React.ReactNode {
  if (/\.drawio\.svg$/i.test(file)) {
    if (raw.length > 2_000_000 || /^<svg[^>]*width="1"[^>]*>\s*<\/svg>\s*$/.test(raw.trim())) return null; // nothing drawn yet
    return <img alt="" draggable={false} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(raw)}`} />;
  }
  if (ext(file) !== 'excalidraw') return null;
  let els: Record<string, unknown>[] = [];
  try { const j = JSON.parse(raw); els = (Array.isArray(j.elements) ? j.elements : []).filter((e: Record<string, unknown>) => e && !e.isDeleted).slice(0, 600); } catch { return null; }
  if (!els.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const pts = (e: Record<string, unknown>): [number, number][] => (Array.isArray(e.points) ? (e.points as unknown[]).slice(0, 400).map((p) => [num(e.x) + num((p as number[])?.[0]), num(e.y) + num((p as number[])?.[1])] as [number, number]) : []);
  for (const e of els) {
    const ps = pts(e);
    const box: [number, number][] = ps.length ? ps : [[num(e.x), num(e.y)], [num(e.x) + num(e.width), num(e.y) + num(e.height)]];
    for (const [x, y] of box) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  }
  const w = Math.max(40, x1 - x0), h = Math.max(40, y1 - y0), pad = Math.max(w, h) * 0.06, sw = Math.max(w, h) / 160;
  return (
    <svg viewBox={`${x0 - pad} ${y0 - pad} ${w + pad * 2} ${h + pad * 2}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {els.map((e, i) => {
        const stroke = hue(e.strokeColor, '#1e1e1e'), fill = e.backgroundColor === 'transparent' ? 'none' : hue(e.backgroundColor, 'none');
        const x = num(e.x), y = num(e.y), ew = num(e.width), eh = num(e.height), t = e.type;
        const line = Math.max(sw, num(e.strokeWidth, 1) * 1.2);
        if (t === 'rectangle' || t === 'frame' || t === 'image' || t === 'embeddable') return <rect key={i} x={x} y={y} width={Math.abs(ew)} height={Math.abs(eh)} rx={e.roundness ? Math.min(Math.abs(ew), Math.abs(eh)) * 0.12 : 0} fill={fill} stroke={stroke} strokeWidth={line} />;
        if (t === 'ellipse') return <ellipse key={i} cx={x + ew / 2} cy={y + eh / 2} rx={Math.abs(ew) / 2} ry={Math.abs(eh) / 2} fill={fill} stroke={stroke} strokeWidth={line} />;
        if (t === 'diamond') return <polygon key={i} points={`${x + ew / 2},${y} ${x + ew},${y + eh / 2} ${x + ew / 2},${y + eh} ${x},${y + eh / 2}`} fill={fill} stroke={stroke} strokeWidth={line} />;
        if (t === 'line' || t === 'arrow' || t === 'freedraw') return <polyline key={i} points={pts(e).map((p) => p.join(',')).join(' ')} fill="none" stroke={stroke} strokeWidth={line} strokeLinecap="round" strokeLinejoin="round" />;
        if (t === 'text' && typeof e.text === 'string') {
          const fs2 = Math.max(4, num(e.fontSize, 20));
          return <text key={i} x={x} y={y + fs2 * 0.85} fontSize={fs2} fill={stroke} fontFamily="sans-serif">{e.text.split('\n').slice(0, 6).map((l, n) => <tspan key={n} x={x} dy={n ? fs2 * 1.25 : 0}>{l.slice(0, 80)}</tspan>)}</text>;
        }
        return null;
      })}
    </svg>
  );
}
