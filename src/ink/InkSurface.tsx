// The drawing surface: pen, pencil, highlighter, eraser, shapes, text, select/move/resize, and (on canvases)
// pan and zoom. Works with a mouse, a touchscreen and a stylus (pressure, eraser button, palm rejection).
import { memo, useEffect, useRef, useState } from 'react';
import {
  bbox, boxesTouch, grow, hits, inBox, moveItem, newId, scaleItem, strokeOpacity, strokePath, unionBox,
  type Box, type InkItem, type PenTool, type Shape, type ShapeKind, type Stroke, type TextItem, type Tool,
} from './types';

export interface View { x: number; y: number; z: number }

export interface InkProps {
  items: InkItem[];
  commit(items: InkItem[]): void;
  tool: Tool;
  color: string;
  size: number;
  fill: boolean;
  fontSize: number;
  selected: string[];
  onSelect(ids: string[]): void;
  /** Canvas mode: pan and zoom forever. Docs: fixed to the page. */
  infinite?: boolean;
  view?: View;
  onView?(v: View): void;
  /** Docs: only catches the pointer while drawing is on. */
  active?: boolean;
  /** Tool to switch to after placing text (so you can keep drawing). */
  onTool?(t: Tool): void;
  /** Can a finger draw? false = fingers only scroll and zoom (the pen writes), like paper on a tablet. */
  fingerDraws?: boolean;
  /** Canvas background: dot grid, grid, lined, college ruled or blank. */
  paper?: 'dots' | 'grid' | 'lines' | 'college' | 'blank';
}

const ItemView = memo(function ItemView({ it }: { it: InkItem }) {
  switch (it.type) {
    case 'stroke': return <path d={strokePath(it)} fill={it.color} opacity={strokeOpacity(it.tool)} />;
    case 'shape': return <ShapeView s={it} />;
    case 'text': return (
      <foreignObject x={it.x} y={it.y} width={it.w} height={bbox(it).h + it.fontSize}>
        <div className="ink-text" style={{ color: it.color, fontSize: it.fontSize }}>{it.text || ' '}</div>
      </foreignObject>
    );
    case 'image': return <image href={it.src} x={it.x} y={it.y} width={it.w} height={it.h} preserveAspectRatio="none" />;
  }
});

function ShapeView({ s }: { s: Shape }) {
  const common = { stroke: s.color, strokeWidth: s.size, fill: s.fill ? `${s.color}40` : 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const x = Math.min(s.x1, s.x2), y = Math.min(s.y1, s.y2), w = Math.abs(s.x2 - s.x1), h = Math.abs(s.y2 - s.y1);
  if (s.kind === 'rect') return <rect x={x} y={y} width={w} height={h} rx={Math.min(8, w / 6, h / 6)} {...common} />;
  if (s.kind === 'ellipse') return <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} {...common} />;
  const ang = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
  const head = Math.max(10, s.size * 4);
  return (
    <g>
      <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} {...common} fill="none" />
      {s.kind === 'arrow' && (
        <path d={`M ${s.x2 - head * Math.cos(ang - 0.45)} ${s.y2 - head * Math.sin(ang - 0.45)} L ${s.x2} ${s.y2} L ${s.x2 - head * Math.cos(ang + 0.45)} ${s.y2 - head * Math.sin(ang + 0.45)}`} {...common} fill="none" />
      )}
    </g>
  );
}

type Gesture =
  | { kind: 'draw'; stroke: Stroke }
  | { kind: 'shape'; shape: Shape; sx: number; sy: number }
  | { kind: 'erase'; removed: Set<string> }
  | { kind: 'marquee'; sx: number; sy: number; box: Box }
  | { kind: 'move'; sx: number; sy: number; dx: number; dy: number }
  | { kind: 'scale'; ox: number; oy: number; w0: number; k: number }
  | { kind: 'pan'; sx: number; sy: number; vx: number; vy: number }
  | null;

export function InkSurface(p: InkProps) {
  const host = useRef<HTMLDivElement>(null);
  const [g, setG] = useState<Gesture>(null);
  const gRef = useRef<Gesture>(null);
  const setGesture = (x: Gesture) => { gRef.current = x; setG(x); };
  const [editing, setEditing] = useState<TextItem | null>(null);
  const penSeen = useRef(false);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; z: number; cx: number; cy: number; vx: number; vy: number } | null>(null);
  const space = useRef(false);
  const view = p.view ?? { x: 0, y: 0, z: 1 };
  const live = useRef(p);
  live.current = p;

  /** Pointer position in drawing units (handles CSS zoom on docs and pan/zoom on canvases). */
  const toWorld = (cx: number, cy: number) => {
    const el = host.current!;
    const r = el.getBoundingClientRect();
    const css = el.clientWidth ? r.width / el.clientWidth : 1;
    const lx = (cx - r.left) / css, ly = (cy - r.top) / css;
    const v = live.current.view ?? { x: 0, y: 0, z: 1 };
    return { x: (lx - v.x) / v.z, y: (ly - v.y) / v.z, lx, ly };
  };

  const selItems = p.items.filter((it) => p.selected.includes(it.id));
  const selBox = unionBox(selItems);

  function down(e: React.PointerEvent) {
    if (e.pointerType === 'pen') penSeen.current = true;
    const pt = toWorld(e.clientX, e.clientY);
    // Touch: with a pen around, fingers pan and pinch (palm rejection). Two fingers always pan/zoom.
    if (e.pointerType === 'touch') {
      touches.current.set(e.pointerId, { x: pt.lx, y: pt.ly });
      if (touches.current.size >= 2 && p.infinite) {
        const [a, b] = [...touches.current.values()];
        pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), z: view.z, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, vx: view.x, vy: view.y };
        setGesture(null);
        return;
      }
      if (penSeen.current || p.fingerDraws === false) {
        if (p.infinite) { host.current?.setPointerCapture(e.pointerId); setGesture({ kind: 'pan', sx: pt.lx, sy: pt.ly, vx: view.x, vy: view.y }); }
        return;
      }
    }
    if (editing) return;
    const wantsPan = p.infinite && (e.button === 1 || p.tool === 'hand' || space.current);
    if (e.button !== 0 && !wantsPan && !(e.pointerType === 'pen' && e.button === 5)) return;
    e.preventDefault();
    host.current?.focus({ preventScroll: true });
    host.current?.setPointerCapture(e.pointerId);
    if (wantsPan) return setGesture({ kind: 'pan', sx: pt.lx, sy: pt.ly, vx: view.x, vy: view.y });
    const eraserTip = e.pointerType === 'pen' && (e.button === 5 || (e.buttons & 32) !== 0);
    const tool: Tool = eraserTip ? 'eraser' : p.tool;
    const pressure = e.pointerType === 'pen' ? e.pressure || 0.5 : 0.5;
    if (tool === 'pen' || tool === 'pencil' || tool === 'highlighter') {
      p.onSelect([]);
      return setGesture({ kind: 'draw', stroke: { id: newId(), type: 'stroke', tool: tool as PenTool, color: p.color, size: p.size, pts: [[pt.x, pt.y, pressure]] } });
    }
    if (tool === 'eraser') {
      const removed = new Set(p.items.filter((it) => hits(it, pt.x, pt.y, p.size / view.z)).map((it) => it.id));
      return setGesture({ kind: 'erase', removed });
    }
    if (tool === 'rect' || tool === 'ellipse' || tool === 'line' || tool === 'arrow') {
      p.onSelect([]);
      return setGesture({ kind: 'shape', sx: pt.x, sy: pt.y, shape: { id: newId(), type: 'shape', kind: tool as ShapeKind, color: p.color, size: Math.max(1, p.size / 2), fill: p.fill, x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y } });
    }
    if (tool === 'text') {
      const hit = [...p.items].reverse().find((it) => it.type === 'text' && hits(it, pt.x, pt.y, 2)) as TextItem | undefined;
      setEditing(hit ?? { id: newId(), type: 'text', x: pt.x, y: pt.y - p.fontSize * 0.7, w: 280, text: '', color: p.color, fontSize: p.fontSize });
      return;
    }
    // Select tool: resize handle, drag the selection, click an item, or draw a box around items.
    const r = 8 / view.z;
    if (selBox && Math.hypot(pt.x - (selBox.x + selBox.w), pt.y - (selBox.y + selBox.h)) <= r * 1.5) {
      return setGesture({ kind: 'scale', ox: selBox.x, oy: selBox.y, w0: Math.max(1, selBox.w), k: 1 });
    }
    if (selBox && inBox(pt.x, pt.y, grow(selBox, r))) return setGesture({ kind: 'move', sx: pt.x, sy: pt.y, dx: 0, dy: 0 });
    const hit = [...p.items].reverse().find((it) => hits(it, pt.x, pt.y, r));
    if (hit) {
      p.onSelect(e.shiftKey ? [...new Set([...p.selected, hit.id])] : [hit.id]);
      return setGesture({ kind: 'move', sx: pt.x, sy: pt.y, dx: 0, dy: 0 });
    }
    if (!e.shiftKey) p.onSelect([]);
    setGesture({ kind: 'marquee', sx: pt.x, sy: pt.y, box: { x: pt.x, y: pt.y, w: 0, h: 0 } });
  }

  function move(e: React.PointerEvent) {
    const pt = toWorld(e.clientX, e.clientY);
    if (e.pointerType === 'touch' && touches.current.has(e.pointerId)) {
      touches.current.set(e.pointerId, { x: pt.lx, y: pt.ly });
      if (pinch.current && touches.current.size >= 2 && p.onView) {
        const [a, b] = [...touches.current.values()];
        const pc = pinch.current;
        const z = clampZ(pc.z * Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pc.d));
        const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
        const wx = (pc.cx - pc.vx) / pc.z, wy = (pc.cy - pc.vy) / pc.z;
        p.onView({ z, x: cx - wx * z, y: cy - wy * z });
        return;
      }
    }
    const cur = gRef.current;
    if (!cur) return;
    switch (cur.kind) {
      case 'draw': {
        const evs = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? [e.nativeEvent];
        const pts = [...cur.stroke.pts];
        for (const ev of evs) { const w = toWorld(ev.clientX, ev.clientY); pts.push([w.x, w.y, ev.pointerType === 'pen' ? ev.pressure || 0.5 : 0.5]); }
        setGesture({ kind: 'draw', stroke: { ...cur.stroke, pts } });
        break;
      }
      case 'shape': {
        let x2 = pt.x, y2 = pt.y;
        if (e.shiftKey) {
          if (cur.shape.kind === 'rect' || cur.shape.kind === 'ellipse') { const d = Math.max(Math.abs(x2 - cur.sx), Math.abs(y2 - cur.sy)); x2 = cur.sx + Math.sign(x2 - cur.sx || 1) * d; y2 = cur.sy + Math.sign(y2 - cur.sy || 1) * d; }
          else { const a = Math.round(Math.atan2(y2 - cur.sy, x2 - cur.sx) / (Math.PI / 4)) * (Math.PI / 4); const l = Math.hypot(x2 - cur.sx, y2 - cur.sy); x2 = cur.sx + Math.cos(a) * l; y2 = cur.sy + Math.sin(a) * l; }
        }
        setGesture({ ...cur, shape: { ...cur.shape, x2, y2 } });
        break;
      }
      case 'erase': {
        const r = p.size / view.z;
        const removed = new Set(cur.removed);
        for (const it of p.items) if (!removed.has(it.id) && hits(it, pt.x, pt.y, r)) removed.add(it.id);
        if (removed.size !== cur.removed.size) setGesture({ kind: 'erase', removed });
        break;
      }
      case 'marquee': setGesture({ ...cur, box: { x: Math.min(cur.sx, pt.x), y: Math.min(cur.sy, pt.y), w: Math.abs(pt.x - cur.sx), h: Math.abs(pt.y - cur.sy) } }); break;
      case 'move': setGesture({ ...cur, dx: pt.x - cur.sx, dy: pt.y - cur.sy }); break;
      case 'scale': setGesture({ ...cur, k: Math.max(0.05, (pt.x - cur.ox) / cur.w0) }); break;
      case 'pan': p.onView?.({ ...view, x: cur.vx + (pt.lx - cur.sx), y: cur.vy + (pt.ly - cur.sy) }); break;
    }
  }

  function up(e: React.PointerEvent) {
    touches.current.delete(e.pointerId);
    if (touches.current.size < 2) pinch.current = null;
    const cur = gRef.current;
    setGesture(null);
    if (!cur) return;
    const items = live.current.items;
    switch (cur.kind) {
      case 'draw': if (cur.stroke.pts.length) p.commit([...items, cur.stroke]); break;
      case 'shape': if (Math.hypot(cur.shape.x2 - cur.shape.x1, cur.shape.y2 - cur.shape.y1) > 3) p.commit([...items, cur.shape]); break;
      case 'erase': if (cur.removed.size) p.commit(items.filter((it) => !cur.removed.has(it.id))); break;
      case 'marquee': {
        const ids = items.filter((it) => boxesTouch(bbox(it), cur.box)).map((it) => it.id);
        p.onSelect(e.shiftKey ? [...new Set([...p.selected, ...ids])] : ids);
        break;
      }
      case 'move': if (cur.dx || cur.dy) p.commit(items.map((it) => (p.selected.includes(it.id) ? moveItem(it, cur.dx, cur.dy) : it))); break;
      case 'scale': if (cur.k !== 1) p.commit(items.map((it) => (p.selected.includes(it.id) ? scaleItem(it, cur.ox, cur.oy, cur.k) : it))); break;
    }
  }

  // Wheel: scroll pans the canvas; Ctrl+wheel (or a trackpad pinch) zooms around the pointer.
  useEffect(() => {
    const el = host.current;
    if (!el || !p.infinite) return;
    const onWheel = (e: WheelEvent) => {
      const v = live.current.view ?? { x: 0, y: 0, z: 1 };
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const { lx, ly } = toWorld(e.clientX, e.clientY);
        const z = clampZ(v.z * Math.exp(-e.deltaY * 0.0025));
        live.current.onView?.({ z, x: lx - ((lx - v.x) / v.z) * z, y: ly - ((ly - v.y) / v.z) * z });
      } else live.current.onView?.({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.infinite]);

  function key(e: React.KeyboardEvent) {
    if (editing) return;
    if (e.key === ' ') { space.current = true; return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && p.selected.length) {
      e.preventDefault(); e.stopPropagation();
      p.commit(p.items.filter((it) => !p.selected.includes(it.id)));
      p.onSelect([]);
    }
    if (e.key === 'Escape') p.onSelect([]);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && p.tool === 'select') { e.preventDefault(); e.stopPropagation(); p.onSelect(p.items.map((it) => it.id)); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && p.selected.length) {
      e.preventDefault(); e.stopPropagation();
      const copies = p.items.filter((it) => p.selected.includes(it.id)).map((it) => ({ ...moveItem(it, 24, 24), id: newId() }));
      p.commit([...p.items, ...copies]);
      p.onSelect(copies.map((c) => c.id));
    }
  }

  function finishText(t: TextItem | null) {
    setEditing(null);
    if (!t) return;
    const exists = p.items.some((it) => it.id === t.id);
    const text = t.text.replace(/\s+$/, '');
    if (!text) { if (exists) p.commit(p.items.filter((it) => it.id !== t.id)); return; }
    p.commit(exists ? p.items.map((it) => (it.id === t.id ? { ...t, text } : it)) : [...p.items, { ...t, text }]);
  }

  // What's on screen right now (with the gesture in progress applied).
  const removed = g?.kind === 'erase' ? g.removed : null;
  const shown = p.items.map((it) => {
    if (removed?.has(it.id)) return null;
    if (editing && it.id === editing.id) return null;
    if (g?.kind === 'move' && p.selected.includes(it.id)) return moveItem(it, g.dx, g.dy);
    if (g?.kind === 'scale' && p.selected.includes(it.id)) return scaleItem(it, g.ox, g.oy, g.k);
    return it;
  });
  const liveSel = g?.kind === 'move' && selBox ? { ...selBox, x: selBox.x + g.dx, y: selBox.y + g.dy }
    : g?.kind === 'scale' && selBox ? { ...selBox, w: selBox.w * g.k, h: selBox.h * g.k } : selBox;
  const cursor = p.tool === 'hand' || g?.kind === 'pan' ? (g?.kind === 'pan' ? 'grabbing' : 'grab')
    : p.tool === 'select' ? 'default' : p.tool === 'text' ? 'text' : p.tool === 'eraser' ? 'cell' : 'crosshair';

  return (
    <div ref={host} className={`ink${p.infinite ? ' infinite' : ''}${p.active === false ? ' passive' : ''}`} tabIndex={-1}
      style={{ cursor, touchAction: 'none' }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onKeyDown={key} onKeyUp={(e) => { if (e.key === ' ') space.current = false; }}
      onDoubleClick={(e) => {
        const pt = toWorld(e.clientX, e.clientY);
        const hit = [...p.items].reverse().find((it) => it.type === 'text' && hits(it, pt.x, pt.y, 4)) as TextItem | undefined;
        if (hit) { p.onSelect([]); setEditing(hit); }
      }}>
      {p.infinite && (p.paper ?? 'dots') !== 'blank' && (
        <div className={`ink-grid paper-${p.paper ?? 'dots'}`} style={{ backgroundSize: `${(p.paper === 'lines' ? 32 : p.paper === 'college' ? 26 : 24) * view.z}px ${(p.paper === 'lines' ? 32 : p.paper === 'college' ? 26 : 24) * view.z}px`, backgroundPosition: `${view.x}px ${view.y}px` }} />
      )}
      <svg className="ink-svg">
        <g transform={`translate(${view.x} ${view.y}) scale(${view.z})`}>
          {shown.map((it) => (it ? <ItemView key={it.id} it={it} /> : null))}
          {g?.kind === 'draw' && <path d={strokePath(g.stroke, true)} fill={g.stroke.color} opacity={strokeOpacity(g.stroke.tool)} />}
          {g?.kind === 'shape' && <ShapeView s={g.shape} />}
          {g?.kind === 'marquee' && <rect className="ink-marquee" x={g.box.x} y={g.box.y} width={g.box.w} height={g.box.h} strokeWidth={1 / view.z} />}
          {liveSel && p.tool === 'select' && (
            <g>
              <rect className="ink-selbox" x={liveSel.x - 4 / view.z} y={liveSel.y - 4 / view.z} width={liveSel.w + 8 / view.z} height={liveSel.h + 8 / view.z} strokeWidth={1.5 / view.z} />
              <circle className="ink-handle" cx={liveSel.x + liveSel.w} cy={liveSel.y + liveSel.h} r={6 / view.z} strokeWidth={1.5 / view.z} />
            </g>
          )}
        </g>
      </svg>
      {editing && (
        <textarea className="ink-edit" autoFocus defaultValue={editing.text}
          style={{
            left: editing.x * view.z + view.x, top: editing.y * view.z + view.y, width: editing.w * view.z,
            fontSize: editing.fontSize * view.z, color: editing.color,
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') (e.target as HTMLTextAreaElement).blur(); }}
          onBlur={(e) => finishText({ ...editing, text: e.target.value })} />
      )}
    </div>
  );
}

const clampZ = (z: number) => Math.min(8, Math.max(0.05, z));

/** Undo/redo for a drawing: keeps the last 200 steps while the file is open. */
export function useInkHistory(items: InkItem[], save: (items: InkItem[]) => void) {
  const undo = useRef<InkItem[][]>([]);
  const redo = useRef<InkItem[][]>([]);
  const [, force] = useState(0);
  const cur = useRef(items);
  cur.current = items;
  return {
    commit(next: InkItem[]) { undo.current.push(cur.current); if (undo.current.length > 200) undo.current.shift(); redo.current = []; save(next); force((n) => n + 1); },
    undo() { const prev = undo.current.pop(); if (!prev) return; redo.current.push(cur.current); save(prev); force((n) => n + 1); },
    redo() { const next = redo.current.pop(); if (!next) return; undo.current.push(cur.current); save(next); force((n) => n + 1); },
    canUndo: undo.current.length > 0,
    canRedo: redo.current.length > 0,
    reset() { undo.current = []; redo.current = []; },
  };
}
