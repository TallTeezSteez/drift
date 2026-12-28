// A table's Timeline view (Dec 18, 2026, the tables round): each page is a bar from its start date to its end date.
// Drag a bar to move it, drag an end to stretch it; a page with no dates gets them by clicking its row. Math in baseTime.ts.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { BaseRow } from './BaseView';
import { addDays, barOf, daysBetween, marks, moved, rangeOf, SCALE_PX, type Scale } from './baseTime';
import { isoDay } from './baseMath';

type Drag = { path: string; part: 'move' | 'start' | 'end'; x: number; bar: { start: string; end: string }; n: number };

export default function Timeline({ rows, startBy, endBy, scale, colorOf, onOpen, onSet }: {
  rows: BaseRow[]; startBy: string; endBy: string; scale: Scale; colorOf(r: BaseRow): string | undefined;
  onOpen(path: string): void; onSet(path: string, bar: { start: string; end: string }): void;
}) {
  const today = isoDay(new Date());
  const px = SCALE_PX[scale];
  const bars = useMemo(() => rows.map((r) => ({ r, bar: barOf(r.props, startBy, endBy) })), [rows, startBy, endBy]);
  const placed = bars.filter((b) => b.bar);
  const loose = bars.filter((b) => !b.bar);
  const { from, days } = useMemo(() => rangeOf(placed.map((b) => b.bar!), today, scale), [placed, today, scale]);
  const head = useMemo(() => marks(from, days, scale), [from, days, scale]);
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);

  // Start with today in view, a little in from the left.
  useLayoutEffect(() => {
    const el = box.current;
    if (el) el.scrollLeft = Math.max(0, daysBetween(from, today) * px - 160);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scale, startBy]);

  useEffect(() => {
    if (!drag) return;
    const moveTo = (e: PointerEvent) => setDrag((d) => (d ? { ...d, n: Math.round((e.clientX - d.x) / px) } : d));
    const up = () => {
      setDrag((d) => {
        if (d && d.n) onSet(d.path, moved(d.bar, d.part, d.n));
        return null;
      });
    };
    window.addEventListener('pointermove', moveTo);
    window.addEventListener('pointerup', up, { once: true });
    return () => { window.removeEventListener('pointermove', moveTo); window.removeEventListener('pointerup', up); };
  }, [drag, px, onSet]);

  const start = (e: React.PointerEvent, path: string, bar: { start: string; end: string }, part: Drag['part']) => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    setDrag({ path, part, x: e.clientX, bar, n: 0 });
  };
  const width = days * px;
  const at = (d: string) => daysBetween(from, d) * px;
  const fmt = (d: string) => new Date(d + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  return (
    <div className={`tl${drag ? ' dragging' : ''}`} ref={box} style={{ '--tlw': `${width}px`, '--px': `${px}px` } as React.CSSProperties}>
      <div className="tlhead">
        <div className="tlname tlcorner">{rows.length} {rows.length === 1 ? 'page' : 'pages'}</div>
        <div className="tltrack">
          {head.map((m) => <span key={m.at} className={`tlmark${m.big ? ' big' : ''}`} style={{ left: m.at * px }}>{m.text}</span>)}
        </div>
      </div>
      <div className="tlbody">
        <span className="tltoday" style={{ left: `calc(var(--tlname) + ${at(today) + px / 2}px)` }} title="Today" />
        {placed.map(({ r, bar }) => {
          const live = drag && drag.path === r.path ? moved(drag.bar, drag.part, drag.n) : bar!;
          const len = daysBetween(live.start, live.end) + 1;
          return (
            <div key={r.path} className="tlrow">
              <button className="tlname" onClick={() => onOpen(r.path)} title={r.path}>{r.name}</button>
              <div className="tltrack">
                <div className="tlbar" style={{ left: at(live.start), width: Math.max(px, len * px), '--bc': colorOf(r) ?? 'var(--accent)' } as React.CSSProperties}
                  onPointerDown={(e) => start(e, r.path, bar!, 'move')} onDoubleClick={() => onOpen(r.path)}
                  title={`${r.name}: ${fmt(live.start)}${len > 1 ? ` – ${fmt(live.end)}` : ''} (${len} ${len === 1 ? 'day' : 'days'}). Drag to move, drag an end to change it.`}>
                  <span className="tlgrab l" onPointerDown={(e) => start(e, r.path, bar!, 'start')} />
                  <span className="tlbarname">{r.name}</span>
                  <span className="tlgrab r" onPointerDown={(e) => start(e, r.path, bar!, 'end')} />
                </div>
              </div>
            </div>
          );
        })}
        {loose.length > 0 && <div className="tlloosehead">No dates yet: click a row's line to start it on that day</div>}
        {loose.map(({ r }) => (
          <div key={r.path} className="tlrow loose">
            <button className="tlname" onClick={() => onOpen(r.path)} title={r.path}>{r.name}</button>
            <div className="tltrack" onClick={(e) => {
              const left = (e.currentTarget as HTMLElement).getBoundingClientRect().left;
              const d = addDays(from, Math.floor((e.clientX - left) / px));
              onSet(r.path, { start: d, end: d });
            }} />
          </div>
        ))}
        {!rows.length && <div className="emptytree">No pages match. Change the folder, tag or filters above.</div>}
      </div>
    </div>
  );
}
