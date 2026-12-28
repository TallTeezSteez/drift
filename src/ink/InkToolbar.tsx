// The drawing tools bar, shared by canvas mode and drawing on docs.
import {
  ArrowUpRight, Circle, Eraser, Hand, Highlighter, Minus, MousePointer2, PaintBucket, Pen, Pencil, Redo2, Square,
  Trash2, Type, Undo2,
} from 'lucide-react';
import { INK_COLORS, type Tool } from './types';

export interface InkTools { tool: Tool; color: string; size: number; fill: boolean; fontSize: number }

const TOOLS: { t: Tool; label: string; icon: React.ReactNode; canvasOnly?: boolean }[] = [
  { t: 'select', label: 'Select, move and resize (V). Drag a box around things to pick several.', icon: <MousePointer2 className="icon" /> },
  { t: 'hand', label: 'Move around the canvas (H). Or hold Space, or use the middle mouse button.', icon: <Hand className="icon" />, canvasOnly: true },
  { t: 'pen', label: 'Pen (P). Uses your stylus pressure.', icon: <Pen className="icon" /> },
  { t: 'pencil', label: 'Pencil (N): thinner, softer line', icon: <Pencil className="icon" /> },
  { t: 'highlighter', label: 'Highlighter (I)', icon: <Highlighter className="icon" /> },
  { t: 'eraser', label: "Eraser (E). Your stylus's eraser end works too.", icon: <Eraser className="icon" /> },
  { t: 'line', label: 'Line (L). Hold Shift for straight angles.', icon: <Minus className="icon" style={{ transform: 'rotate(-45deg)' }} /> },
  { t: 'arrow', label: 'Arrow (A)', icon: <ArrowUpRight className="icon" /> },
  { t: 'rect', label: 'Box (R). Hold Shift for a square.', icon: <Square className="icon" /> },
  { t: 'ellipse', label: 'Circle (O). Hold Shift for a perfect circle.', icon: <Circle className="icon" /> },
  { t: 'text', label: 'Text (T): click anywhere to type', icon: <Type className="icon" /> },
];
export const TOOL_KEYS: Record<string, Tool> = { v: 'select', h: 'hand', p: 'pen', n: 'pencil', i: 'highlighter', e: 'eraser', l: 'line', a: 'arrow', r: 'rect', o: 'ellipse', t: 'text' };

export function InkToolbar({ v, set, canvas, onUndo, onRedo, canUndo, canRedo, onClear, extra }: {
  v: InkTools;
  set(patch: Partial<InkTools>): void;
  canvas?: boolean;
  onUndo(): void;
  onRedo(): void;
  canUndo: boolean;
  canRedo: boolean;
  onClear(): void;
  extra?: React.ReactNode;
}) {
  const isShape = ['rect', 'ellipse'].includes(v.tool);
  return (
    <div className="toolbar inkbar" role="toolbar" aria-label="Drawing tools">
      {TOOLS.filter((x) => canvas || !x.canvasOnly).filter((x) => canvas || x.t !== 'text').map((x) => (
        <button key={x.t} className={`tb${v.tool === x.t ? ' on' : ''}`} title={x.label} onClick={() => set({ tool: x.t })}>{x.icon}</button>
      ))}
      <span className="sep" />
      {INK_COLORS.map((c) => (
        <button key={c} className={`inkcolor${v.color === c ? ' on' : ''}`} style={{ background: c }} title={c} onClick={() => set({ color: c })} />
      ))}
      <label className="inkcolor custom" title="Pick any color" style={{ background: INK_COLORS.includes(v.color) ? undefined : v.color }}>
        <input type="color" value={v.color} onChange={(e) => set({ color: e.target.value.toUpperCase() })} />
      </label>
      <span className="sep" />
      {v.tool === 'text' ? (
        <label className="inksize" title="Text size">Aa
          <input type="range" min={10} max={96} value={v.fontSize} onChange={(e) => set({ fontSize: Number(e.target.value) })} /><span>{v.fontSize}</span>
        </label>
      ) : (
        <label className="inksize" title={v.tool === 'eraser' ? 'Eraser size' : 'Line thickness'}>
          <span className="dot" style={{ width: Math.min(18, 3 + v.size / 2), height: Math.min(18, 3 + v.size / 2), background: v.tool === 'eraser' ? 'var(--muted)' : v.color }} />
          <input type="range" min={1} max={48} value={v.size} onChange={(e) => set({ size: Number(e.target.value) })} /><span>{v.size}</span>
        </label>
      )}
      {isShape && <button className={`tb${v.fill ? ' on' : ''}`} title="Fill shapes" onClick={() => set({ fill: !v.fill })}><PaintBucket className="icon" /></button>}
      <span className="sep" />
      <button className="tb" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={onUndo}><Undo2 className="icon" /></button>
      <button className="tb" title="Redo (Ctrl+Y)" disabled={!canRedo} onClick={onRedo}><Redo2 className="icon" /></button>
      <button className="tb" title="Erase everything (you can undo)" onClick={onClear}><Trash2 className="icon" /></button>
      <span className="grow" />
      {extra}
    </div>
  );
}
