// A table's pages on a month calendar, placed by a date property. Drag a page to another day to change its date; + on a day makes a page for it.
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import type { BaseRow } from './BaseView';
import { dayOf, isoDay, monthWeeks } from './baseMath';

const SHOWN = 4; // pages on a day before "2 more"
export default function Calendar({ rows, dateBy, colorOf, onOpen, onMove, onNew }: {
  rows: BaseRow[]; dateBy: string; colorOf(r: BaseRow): string | undefined; onOpen(path: string): void; onMove(path: string, day: string | null): void; onNew(day: string): void;
}) {
  const today = isoDay(new Date());
  const [at, setAt] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [open, setOpen] = useState<string | null>(null); // the day showing all its pages
  const [loose, setLoose] = useState(false); // pages with no date, folded away until asked for
  const [over, setOver] = useState<string | null>(null);
  const weeks = useMemo(() => monthWeeks(at.y, at.m), [at]);
  const { days, none } = useMemo(() => {
    const days = new Map<string, BaseRow[]>(), none: BaseRow[] = [];
    for (const r of rows) { const d = dayOf(r.props[dateBy]); if (d) days.set(d, [...(days.get(d) ?? []), r]); else none.push(r); }
    return { days, none };
  }, [rows, dateBy]);
  const go = (n: number) => { setOpen(null); setAt(({ y, m }) => { const d = new Date(y, m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; }); };
  const month = `${at.y}-${String(at.m + 1).padStart(2, '0')}`;
  const item = (r: BaseRow) => <button key={r.path} className="calitem" draggable title={r.name} style={{ '--cc': colorOf(r) ?? 'var(--accent)' } as React.CSSProperties}
    onDragStart={(e) => { e.dataTransfer.setData('text/drift-card', r.path); e.dataTransfer.effectAllowed = 'move'; }} onClick={() => onOpen(r.path)}>{r.name}</button>;
  const spot = (key: string, day: string | null) => ({
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes('text/drift-card')) { e.preventDefault(); if (over !== key) setOver(key); } },
    onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); },
    onDrop: (e: React.DragEvent) => { const path = e.dataTransfer.getData('text/drift-card'); setOver(null); if (path) { e.preventDefault(); e.stopPropagation(); onMove(path, day); } },
  });
  return (
    <div className="cal">
      <div className="calhead">
        <h3>{new Date(at.y, at.m, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h3>
        <button className="iconbtn" title="Month before" onClick={() => go(-1)}><ChevronLeft className="icon" /></button>
        <button className="iconbtn" title="Month after" onClick={() => go(1)}><ChevronRight className="icon" /></button>
        {!today.startsWith(month) && <button className="btn small" onClick={() => { const d = new Date(); setAt({ y: d.getFullYear(), m: d.getMonth() }); }}>Today</button>}
      </div>
      <div className="calgrid" role="grid">
        {weeks[0].map((d) => <div key={d} className="calday" role="columnheader">{new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}</div>)}
        {weeks.flat().map((d) => {
          const list = days.get(d) ?? [], all = open === d;
          return (
            <div key={d} role="gridcell" className={`calcell${d.startsWith(month) ? '' : ' out'}${d === today ? ' today' : ''}${over === d ? ' over' : ''}`} {...spot(d, d)}>
              <div className="calnum"><span>{Number(d.slice(8))}</span><button title="New page for this day" onClick={() => onNew(d)}><Plus className="icon" /></button></div>
              {(all ? list : list.slice(0, list.length > SHOWN ? SHOWN - 1 : SHOWN)).map(item)}
              {list.length > SHOWN && <button className="calmore" onClick={() => setOpen(all ? null : d)}>{all ? 'Show less' : `${list.length - SHOWN + 1} more`}</button>}
            </div>
          );
        })}
      </div>
      {none.length > 0 && <div className={`calnone${over === 'none' ? ' over' : ''}`} {...spot('none', null)}><button className="calmore" aria-expanded={loose} onClick={() => setLoose(!loose)}>{loose ? 'Hide' : `${none.length} with`} no {dateBy} date</button>{loose && none.slice(0, 60).map(item)}{loose && none.length > 60 && <span>and {none.length - 60} more</span>}</div>}
    </div>
  );
}
