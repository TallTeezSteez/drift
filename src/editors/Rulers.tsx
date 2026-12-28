// Word-style rulers for docs (View > Rulers): the top ruler sets the left and right margins, the left ruler the top
// and bottom. Drag the small markers; margins snap to 1/8 inch. The lit part of a ruler is the text area, the rest the margins.
import { useRef } from 'react';
import type { Sides } from '../lib/page';

const PX = 96; // CSS pixels per inch (the page is zoomed by its parent, so this stays 96)
const snap = (n: number) => Math.round(n * 8) / 8;

// A calm ruler: the inch is its number, a short mark at every half inch, a dot-sized one at every quarter. Margins still
// snap to 1/8 inch; the eighths just aren't drawn.
function Ticks({ length, vertical }: { length: number; vertical?: boolean }) {
  const marks = [];
  for (let i = 0; i <= length * 4; i++) {
    const at = (i / 4) * PX;
    if (i % 4 === 0) {
      if (i > 0 && i < length * 4) marks.push(<span key={i} className="rn" style={vertical ? { top: at } : { left: at }}>{i / 4}</span>);
    } else marks.push(<i key={i} className={i % 2 === 0 ? 'rt half' : 'rt'} style={vertical ? { top: at } : { left: at }} />);
  }
  return <>{marks}</>;
}

export function Rulers({ sides, zoom, onChange, w: PAGE_W = 8.5, h: PAGE_H = 11 }: { sides: Sides; zoom: number; onChange(s: Sides): void; /** The paper, in inches. */ w?: number; h?: number }) {
  const live = useRef(sides);
  live.current = sides;
  const drag = (side: keyof Sides) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const start = { x: e.clientX, y: e.clientY, v: live.current[side] };
    const perIn = PX * zoom; // screen pixels per inch at this zoom
    const move = (ev: PointerEvent) => {
      const d = side === 'left' ? (ev.clientX - start.x) / perIn : side === 'right' ? (start.x - ev.clientX) / perIn
        : side === 'top' ? (ev.clientY - start.y) / perIn : (start.y - ev.clientY) / perIn;
      const cur = live.current;
      const other = side === 'left' ? cur.right : side === 'right' ? cur.left : side === 'top' ? cur.bottom : cur.top;
      const room = (side === 'left' || side === 'right' ? PAGE_W : PAGE_H) - other - 1.5; // keep at least 1.5" of text
      const v = Math.min(room, Math.max(0, snap(start.v + d)));
      if (v !== cur[side]) onChange({ ...cur, [side]: v });
    };
    const handle = e.currentTarget as HTMLElement;
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); document.body.classList.remove('ruler-drag'); delete handle.dataset.drag; };
    document.body.classList.add('ruler-drag');
    handle.dataset.drag = '1'; // CSS draws a guide line across the page from this handle
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const title = (side: string, v: number) => `${side} margin: ${v}" (drag to change)`;
  return (
    <>
      <div className="ruler top" style={{ width: PAGE_W * PX }}>
        <Ticks length={PAGE_W} />
        <div className="rmargin" style={{ left: 0, width: sides.left * PX }} />
        <div className="rmargin" style={{ right: 0, width: sides.right * PX }} />
        <div className="rhandle h" style={{ left: sides.left * PX }} title={title('Left', sides.left)} onPointerDown={drag('left')} />
        <div className="rhandle h" style={{ left: (PAGE_W - sides.right) * PX }} title={title('Right', sides.right)} onPointerDown={drag('right')} />
      </div>
      <div className="ruler left" style={{ height: PAGE_H * PX }}>
        <Ticks length={PAGE_H} vertical />
        <div className="rmargin" style={{ top: 0, height: sides.top * PX }} />
        <div className="rmargin" style={{ bottom: 0, height: sides.bottom * PX }} />
        <div className="rhandle v" style={{ top: sides.top * PX }} title={title('Top', sides.top)} onPointerDown={drag('top')} />
        <div className="rhandle v" style={{ top: (PAGE_H - sides.bottom) * PX }} title={title('Bottom', sides.bottom)} onPointerDown={drag('bottom')} />
      </div>
    </>
  );
}
