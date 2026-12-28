// Canvas mode: an endless page to draw, write and drop pictures on. Scroll to move around, Ctrl+scroll (or pinch)
// to zoom. Saved as a .dcanvas file (plain JSON) in your notes folder.
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Maximize, Minus, Plus, Pointer, StickyNote } from 'lucide-react';
import { InkSurface, useInkHistory, type View } from '../ink/InkSurface';
import { InkToolbar, TOOL_KEYS, type InkTools } from '../ink/InkToolbar';
import { cleanItems, newId, recolor, unionBox, type InkItem } from '../ink/types';
import { getSettings, setSettings, useSettings } from '../lib/settings';
import { isDarkTheme } from '../lib/themes';
import { detectLayout } from '../lib/layout';
import { openMenu } from '../ui/store';

export type Paper = 'dots' | 'grid' | 'lines' | 'college' | 'blank';
/** `ex` = a whiteboard (an .excalidraw file, kept as its own text). Otherwise the older ink canvas (.dcanvas). */
export interface CanvasDoc { items: InkItem[]; view: View; paper?: Paper; ex?: string }

// The whiteboard (Excalidraw) is a big part: it loads when the first board opens. Its fonts come from the app itself.
const Board = lazy(() => { (window as unknown as { EXCALIDRAW_ASSET_PATH?: string }).EXCALIDRAW_ASSET_PATH = '/excalidraw/'; return import('../whiteboard/Board'); });

export function readCanvas(raw: string): CanvasDoc {
  try {
    const j = JSON.parse(raw || '{}');
    if (j.type === 'excalidraw') return { items: [], view: { x: 0, y: 0, z: 1 }, ex: raw };
    const v = j.view && typeof j.view.z === 'number' ? j.view : { x: 0, y: 0, z: 1 };
    return { items: cleanItems(j.items), view: v, paper: ['dots', 'grid', 'lines', 'college', 'blank'].includes(j.paper) ? j.paper : 'dots' };
  } catch { return { items: [], view: { x: 0, y: 0, z: 1 } }; }
}
export const NEW_CANVAS = JSON.stringify({ drift: 1, kind: 'canvas', items: [], view: { x: 0, y: 0, z: 1 } });
export const NEW_BOARD = JSON.stringify({ type: 'excalidraw', version: 2, source: 'drift', elements: [], appState: { viewBackgroundColor: 'transparent' }, files: {} });
/** What "New whiteboard" makes: a whiteboard, or the older ink canvas when the Whiteboard add-on is switched off. [file name, text] */
export const newBoard = (): [string, string] => (getSettings().whiteboardOn ? ['Untitled whiteboard.excalidraw', NEW_BOARD] : ['Untitled canvas.dcanvas', NEW_CANVAS]);

export default function CanvasView(p: { docKey: string; doc: CanvasDoc; onChange(d: CanvasDoc): void }) {
  if (p.doc.ex === undefined) return <InkCanvas {...p} />;
  return <Suspense fallback={<div className="editorwrap" />}><Board docKey={p.docKey} text={p.doc.ex} onChange={(ex) => p.onChange({ ...p.doc, ex })} /></Suspense>;
}

function InkCanvas({ docKey, doc, onChange }: { docKey: string; doc: CanvasDoc; onChange(d: CanvasDoc): void }) {
  const [tools, setTools] = useState<InkTools>(() => ({ tool: 'pen', color: isDarkTheme(getSettings().theme) ? '#CDD6F4' : '#11111B', size: 4, fill: false, fontSize: 24, ...getSettings().inkTools }));
  const [selected, setSelected] = useState<string[]>([]);
  const st = useSettings();
  const lay = detectLayout(st.layout ?? 'auto');
  const mobileish = lay !== 'desktop';
  // Tablets: write with the pen, scroll with fingers (like paper). Phones and computers: fingers draw too.
  const fingerDraws = st.fingerDraw === 'on' ? true : st.fingerDraw === 'off' ? false : lay !== 'tablet';
  const [view, setView] = useState<View>(doc.view);
  const wrap = useRef<HTMLDivElement>(null);
  const latest = useRef(doc);
  latest.current = doc;
  const hist = useInkHistory(doc.items, (items) => onChange({ ...latest.current, items }));

  // A different canvas opened in this pane: start fresh.
  useEffect(() => { setView(doc.view); setSelected([]); hist.reset(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [docKey]);
  // Remember where you were looking (saved with the canvas, a moment after you stop moving).
  useEffect(() => {
    const t = setTimeout(() => { const d = latest.current; if (d.view.x !== view.x || d.view.y !== view.y || d.view.z !== view.z) onChange({ ...d, view }); }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  const setT = (patch: Partial<InkTools>) => {
    if (patch.color && selected.length) hist.commit(doc.items.map((it) => (selected.includes(it.id) ? recolor(it, patch.color!) : it)));
    const n = { ...tools, ...patch };
    setTools(n);
    setSettings({ inkTools: n });
  };

  const zoomBy = (k: number) => {
    const el = wrap.current;
    const cx = (el?.clientWidth ?? 800) / 2, cy = (el?.clientHeight ?? 600) / 2;
    const z = Math.min(8, Math.max(0.05, view.z * k));
    setView({ z, x: cx - ((cx - view.x) / view.z) * z, y: cy - ((cy - view.y) / view.z) * z });
  };
  const fit = () => {
    const b = unionBox(doc.items);
    const el = wrap.current;
    if (!b || !el) return setView({ x: 0, y: 0, z: 1 });
    const z = Math.min(2, Math.max(0.05, Math.min((el.clientWidth - 80) / Math.max(1, b.w), (el.clientHeight - 80) / Math.max(1, b.h))));
    setView({ z, x: el.clientWidth / 2 - (b.x + b.w / 2) * z, y: el.clientHeight / 2 - (b.y + b.h / 2) * z });
  };

  async function addImage(file: File, at?: { x: number; y: number }) {
    const src = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(file); });
    const img = new Image();
    img.src = src;
    await img.decode().catch(() => {});
    const k = Math.min(1, 480 / Math.max(1, img.naturalWidth));
    const w = (img.naturalWidth || 320) * k, h = (img.naturalHeight || 240) * k;
    const el = wrap.current;
    const cx = at?.x ?? ((el?.clientWidth ?? 800) / 2 - view.x) / view.z - w / 2;
    const cy = at?.y ?? ((el?.clientHeight ?? 600) / 2 - view.y) / view.z - h / 2;
    const it: InkItem = { id: newId(), type: 'image', x: cx, y: cy, w, h, src };
    hist.commit([...latest.current.items, it]);
    setSelected([it.id]);
    setT({ tool: 'select' });
  }

  return (
    <div className="canvasview"
      onKeyDown={(e) => {
        const tag = (e.target as HTMLElement).tagName;
        if (tag === 'TEXTAREA' || tag === 'INPUT') return;
        const k = e.key.toLowerCase();
        if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.stopPropagation(); if (e.shiftKey) hist.redo(); else hist.undo(); return; }
        if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); e.stopPropagation(); hist.redo(); return; }
        if (!e.ctrlKey && !e.metaKey && !e.altKey && TOOL_KEYS[k]) setT({ tool: TOOL_KEYS[k] });
      }}
      onPaste={(e) => { const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/')); if (f) { e.preventDefault(); void addImage(f); } }}
      onDragOver={(e) => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); }}
      onDrop={(e) => {
        const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('image/'));
        if (!f) return;
        e.preventDefault();
        const r = wrap.current!.getBoundingClientRect();
        void addImage(f, { x: (e.clientX - r.left - view.x) / view.z, y: (e.clientY - r.top - view.y) / view.z });
      }}>
      <InkToolbar v={tools} set={setT} canvas onUndo={hist.undo} onRedo={hist.redo} canUndo={hist.canUndo} canRedo={hist.canRedo}
        onClear={() => { if (doc.items.length) { hist.commit([]); setSelected([]); } }}
        extra={(
          <span className="zoomctl">
            <button className="tb" title="Zoom out (Ctrl+scroll)" onClick={() => zoomBy(1 / 1.25)}><Minus className="icon" /></button>
            <button className="tb pct" title="Back to 100%" onClick={() => zoomBy(1 / view.z)}>{Math.round(view.z * 100)}%</button>
            <button className="tb" title="Zoom in (Ctrl+scroll)" onClick={() => zoomBy(1.25)}><Plus className="icon" /></button>
            <button className="tb" title="Show everything" onClick={fit}><Maximize className="icon" /></button>
            <button className="tb" title="Paper: dot grid, grid, lined, college ruled or blank" onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              openMenu({ clientX: r.left, clientY: r.bottom + 4, preventDefault() {}, stopPropagation() {} }, (['dots', 'grid', 'lines', 'college', 'blank'] as Paper[]).map((pp) => ({
                label: { dots: 'Dot grid', grid: 'Grid (graph paper)', lines: 'Lined (wide ruled)', college: 'College ruled', blank: 'Blank' }[pp], hint: (doc.paper ?? 'dots') === pp ? '✓' : undefined,
                run: () => onChange({ ...latest.current, paper: pp }),
              })));
            }}><StickyNote className="icon" /></button>
            {mobileish && (
              <button className={`tb${fingerDraws ? ' on' : ''}`} title={fingerDraws ? 'Fingers draw (tap to make fingers only scroll)' : 'Fingers scroll, the pen draws (tap to draw with a finger)'}
                onClick={() => setSettings({ fingerDraw: fingerDraws ? 'off' : 'on' })}><Pointer className="icon" /></button>
            )}
          </span>
        )} />
      <div className="canvaswrap" ref={wrap}>
        <InkSurface items={doc.items} commit={hist.commit} {...tools} infinite view={view} onView={setView}
          selected={selected} onSelect={setSelected} onTool={(t) => setT({ tool: t })} fingerDraws={fingerDraws} paper={doc.paper} />
        {!doc.items.length && <div className="canvashint">Draw, write (T) or paste a picture. Scroll to move around, Ctrl+scroll or pinch to zoom.</div>}
      </div>
    </div>
  );
}
