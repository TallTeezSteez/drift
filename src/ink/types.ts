// Drawing items shared by canvas mode and drawing on docs. Plain JSON, saved inside the file.
import { getStroke } from 'perfect-freehand';

export type PenTool = 'pen' | 'pencil' | 'highlighter';
export type ShapeKind = 'rect' | 'ellipse' | 'line' | 'arrow';
export type Tool = 'select' | 'hand' | PenTool | 'eraser' | ShapeKind | 'text';

export interface Stroke { id: string; type: 'stroke'; tool: PenTool; color: string; size: number; pts: [number, number, number][] }
export interface Shape { id: string; type: 'shape'; kind: ShapeKind; color: string; size: number; fill: boolean; x1: number; y1: number; x2: number; y2: number }
export interface TextItem { id: string; type: 'text'; x: number; y: number; w: number; text: string; color: string; fontSize: number }
export interface ImageItem { id: string; type: 'image'; x: number; y: number; w: number; h: number; src: string }
export type InkItem = Stroke | Shape | TextItem | ImageItem;

export interface Box { x: number; y: number; w: number; h: number }

export const newId = () => Math.random().toString(36).slice(2, 10);

const STROKE_OPTS: Record<PenTool, { thinning: number; smoothing: number; streamline: number; opacity: number; scale: number }> = {
  pen: { thinning: 0.6, smoothing: 0.5, streamline: 0.45, opacity: 1, scale: 1 },
  pencil: { thinning: 0.25, smoothing: 0.3, streamline: 0.2, opacity: 0.85, scale: 0.7 },
  highlighter: { thinning: 0, smoothing: 0.6, streamline: 0.6, opacity: 0.35, scale: 3 },
};
export const strokeOpacity = (t: PenTool) => STROKE_OPTS[t].opacity;

/** The filled outline of a stroke, as an SVG path. */
export function strokePath(s: Stroke, live = false): string {
  const o = STROKE_OPTS[s.tool];
  const pressure = s.pts.some((p) => p[2] !== 0.5 && p[2] > 0);
  const outline = getStroke(s.pts, {
    size: s.size * o.scale, thinning: o.thinning, smoothing: o.smoothing, streamline: o.streamline,
    simulatePressure: !pressure, last: !live,
    start: { cap: true }, end: { cap: true },
  });
  if (!outline.length) return '';
  const d = outline.reduce<(string | number)[]>((acc, [x0, y0], i, arr) => {
    const [x1, y1] = arr[(i + 1) % arr.length];
    acc.push(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2);
    return acc;
  }, ['M', ...outline[0], 'Q']);
  d.push('Z');
  return d.map((v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)).join(' ');
}

export function bbox(it: InkItem): Box {
  switch (it.type) {
    case 'stroke': {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y] of it.pts) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
      const pad = (it.size * STROKE_OPTS[it.tool].scale) / 2;
      return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
    }
    case 'shape': return { x: Math.min(it.x1, it.x2) - it.size, y: Math.min(it.y1, it.y2) - it.size, w: Math.abs(it.x2 - it.x1) + it.size * 2, h: Math.abs(it.y2 - it.y1) + it.size * 2 };
    case 'text': return { x: it.x, y: it.y, w: it.w, h: Math.max(it.fontSize * 1.5, it.fontSize * 1.4 * (it.text.split('\n').length + Math.floor(it.text.length / Math.max(8, it.w / (it.fontSize * 0.55))))) };
    case 'image': return { x: it.x, y: it.y, w: it.w, h: it.h };
  }
}

export function unionBox(items: InkItem[]): Box | null {
  if (!items.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const it of items) { const b = bbox(it); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export const boxesTouch = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const inBox = (x: number, y: number, b: Box) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Does a circle at (x, y) touch this item? Used by the eraser and by clicking to select. */
export function hits(it: InkItem, x: number, y: number, r: number): boolean {
  switch (it.type) {
    case 'stroke': {
      const rr = r + (it.size * STROKE_OPTS[it.tool].scale) / 2;
      if (!inBox(x, y, { ...grow(bbox(it), r) })) return false;
      for (let i = 0; i < it.pts.length; i++) {
        const a = it.pts[i], b = it.pts[i + 1] ?? a;
        if (segDist(x, y, a[0], a[1], b[0], b[1]) <= rr) return true;
      }
      return false;
    }
    case 'shape': {
      const rr = r + it.size;
      if (it.kind === 'line' || it.kind === 'arrow') return segDist(x, y, it.x1, it.y1, it.x2, it.y2) <= rr;
      const b = { x: Math.min(it.x1, it.x2), y: Math.min(it.y1, it.y2), w: Math.abs(it.x2 - it.x1), h: Math.abs(it.y2 - it.y1) };
      if (it.fill && inBox(x, y, b)) return true;
      if (it.kind === 'rect') {
        const c = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]];
        return c.some((p, i) => { const q = c[(i + 1) % 4]; return segDist(x, y, p[0], p[1], q[0], q[1]) <= rr; });
      }
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2, rx = Math.max(1, b.w / 2), ry = Math.max(1, b.h / 2);
      const d = Math.hypot((x - cx) / rx, (y - cy) / ry);
      return Math.abs(d - 1) * Math.min(rx, ry) <= rr;
    }
    default: return inBox(x, y, grow(bbox(it), r));
  }
}

export const grow = (b: Box, r: number): Box => ({ x: b.x - r, y: b.y - r, w: b.w + r * 2, h: b.h + r * 2 });

export function moveItem(it: InkItem, dx: number, dy: number): InkItem {
  switch (it.type) {
    case 'stroke': return { ...it, pts: it.pts.map(([x, y, p]) => [x + dx, y + dy, p]) };
    case 'shape': return { ...it, x1: it.x1 + dx, y1: it.y1 + dy, x2: it.x2 + dx, y2: it.y2 + dy };
    default: return { ...it, x: it.x + dx, y: it.y + dy };
  }
}

/** Scale around (ox, oy), for the resize handle. */
export function scaleItem(it: InkItem, ox: number, oy: number, k: number): InkItem {
  const sx = (x: number) => ox + (x - ox) * k, sy = (y: number) => oy + (y - oy) * k;
  switch (it.type) {
    case 'stroke': return { ...it, size: it.size * k, pts: it.pts.map(([x, y, p]) => [sx(x), sy(y), p]) };
    case 'shape': return { ...it, size: Math.max(1, it.size * k), x1: sx(it.x1), y1: sy(it.y1), x2: sx(it.x2), y2: sy(it.y2) };
    case 'text': return { ...it, x: sx(it.x), y: sy(it.y), w: it.w * k, fontSize: Math.max(6, it.fontSize * k) };
    case 'image': return { ...it, x: sx(it.x), y: sy(it.y), w: it.w * k, h: it.h * k };
  }
}

export function recolor(it: InkItem, color: string): InkItem {
  return it.type === 'image' ? it : { ...it, color };
}

/** Clean up whatever came out of a saved file. */
export function cleanItems(v: unknown): InkItem[] {
  return Array.isArray(v) ? v.filter((x) => x && typeof x === 'object' && typeof x.id === 'string' && ['stroke', 'shape', 'text', 'image'].includes(x.type)) : [];
}

/** Drawing colors: the app's own palette plus black and white. */
export const INK_COLORS = ['#CDD6F4', '#11111B', '#F38BA8', '#FAB387', '#F9E2AF', '#A6E3A1', '#94E2D5', '#89B4FA', '#CBA6F7', '#F5C2E7'];
