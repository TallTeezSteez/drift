// Pane layout picker (Settings > Look > Pane layouts). Windows Snap style: little pictures of ready-made layouts.
// Loaded only when opened (right-click the split button, or View > Panes and layout).
import { useEffect, useRef } from 'react';
import * as PT from '../lib/paneTree';

const { leaf: l, split: s } = PT;
const A = l('a'), B = l('b'), C = l('c'), D = l('d');

/** Ready-made layouts. Panes fill the slots a, b, c, d in pane order. */
export const PRESETS: { n: number; name: string; tree: PT.PNode }[] = [
  { n: 2, name: 'Halves, side by side', tree: s('row', [A, B]) },
  { n: 2, name: 'Halves, stacked', tree: s('col', [A, B]) },
  { n: 2, name: 'Two thirds + one third', tree: s('row', [A, B], [2, 1]) },
  { n: 2, name: 'One third + two thirds', tree: s('row', [A, B], [1, 2]) },
  { n: 3, name: 'Thirds, side by side', tree: s('row', [A, B, C]) },
  { n: 3, name: 'Thirds, stacked', tree: s('col', [A, B, C]) },
  { n: 3, name: 'Big left, two on the right', tree: s('row', [A, s('col', [B, C])]) },
  { n: 3, name: 'Two on the left, big right', tree: s('row', [s('col', [A, B]), C]) },
  { n: 3, name: 'Big top, two below', tree: s('col', [A, s('row', [B, C])]) },
  { n: 3, name: 'Two on top, big bottom', tree: s('col', [s('row', [A, B]), C]) },
  { n: 3, name: 'Wide middle', tree: s('row', [A, B, C], [1, 2, 1]) },
  { n: 4, name: 'Quarters', tree: s('col', [s('row', [A, B]), s('row', [C, D])]) },
  { n: 4, name: 'Four side by side', tree: s('row', [A, B, C, D]) },
  { n: 4, name: 'Four stacked', tree: s('col', [A, B, C, D]) },
  { n: 4, name: 'Big left, three on the right', tree: s('row', [A, s('col', [B, C, D])]) },
  { n: 4, name: 'Big top, three below', tree: s('col', [A, s('row', [B, C, D])], [3, 2]) },
];

/** Same layout: same shape and (nearly) the same shares, ignoring which pane is where. */
function sameLayout(a: PT.PNode, b: PT.PNode): boolean {
  if (a.k === 'p' || b.k === 'p') return a.k === b.k;
  if (a.dir !== b.dir || a.kids.length !== b.kids.length) return false;
  const ta = a.sizes.reduce((x, y) => x + y, 0), tb = b.sizes.reduce((x, y) => x + y, 0);
  return a.kids.every((c, i) => Math.abs(a.sizes[i] / ta - b.sizes[i] / tb) < 0.04 && sameLayout(c, b.kids[i]));
}

function Thumb({ tree }: { tree: PT.PNode }) {
  const g = PT.place(tree, 3);
  return (
    <span className="lp-thumb">
      {PT.ids(tree).map((id) => <span key={id} className="lp-cell" style={PT.boxVars(g.panes.get(id)) as React.CSSProperties} />)}
    </span>
  );
}

export default function LayoutPicker({ at, current, panes, max, onPick, onAction, onClose }: {
  at: { x: number; y: number };
  current: PT.PNode;
  panes: number;
  max: number;
  onPick(tree: PT.PNode): void;
  onAction(a: 'right' | 'down' | 'even' | 'close'): void;
  onClose(): void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const away = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) closeRef.current(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); } };
    const timer = setTimeout(() => window.addEventListener('pointerdown', away), 0);
    window.addEventListener('keydown', esc, true);
    ref.current?.querySelector<HTMLElement>('.lp-item.on, .lp-item')?.focus();
    return () => { clearTimeout(timer); window.removeEventListener('pointerdown', away); window.removeEventListener('keydown', esc, true); };
  }, []);
  // Keep it on the screen.
  const w = 404, left = Math.max(8, Math.min(at.x, window.innerWidth - w - 8)), top = Math.max(8, Math.min(at.y, window.innerHeight - 470));
  const act = (a: 'right' | 'down' | 'even' | 'close') => () => { onAction(a); onClose(); };
  return (
    <div ref={ref} className="layoutpicker" style={{ left, top, width: w }} role="dialog" aria-label="Pane layouts">
      {[2, 3, 4].filter((n) => n <= max).map((n) => (
        <div key={n} className="lp-group">
          <div className="lp-head">{n} panes{n > panes ? <span> · adds {n - panes} empty</span> : n < panes ? <span> · tabs move into the last pane</span> : null}</div>
          <div className="lp-row">
            {PRESETS.filter((p) => p.n === n).map((p) => (
              <button key={p.name} className={`lp-item${sameLayout(p.tree, current) ? ' on' : ''}`} title={p.name} aria-label={p.name}
                onClick={() => { onPick(p.tree); onClose(); }}><Thumb tree={p.tree} /></button>
            ))}
          </div>
        </div>
      ))}
      <div className="lp-actions">
        <button className="btn" disabled={panes >= max} onClick={act('right')}>Split right</button>
        <button className="btn" disabled={panes >= max} onClick={act('down')}>Split down</button>
        <button className="btn" disabled={panes < 2} onClick={act('even')}>Same size</button>
        <button className="btn" disabled={panes < 2} onClick={act('close')}>Close pane</button>
      </div>
      <div className="lp-tip">Tip: drag the ⠿ grip on a pane onto another pane to swap them.</div>
    </div>
  );
}
