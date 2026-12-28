// Journal: the week across the top (dots = days you wrote), one page a day under it. A day without a page shows a box
// to write in; the file is only made when you save something, so looking around never leaves empty pages behind.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import type { Entry } from '../lib/fs';
import type { Props as FileProps } from '../lib/tags';
import { addDays, dayDate, dayWords, isoDay, journalDay, weekOf } from '../lib/journal';
import { everyPage, KindIcon, pageName, placeOf } from './bits';
import { Jot } from './Pages';

const month = (y: number, m: number) => { const first = isoDay(new Date(y, m, 1)), lead = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate(); return Array.from({ length: Math.ceil((lead + days) / 7) * 7 }, (_, i) => addDays(first, i - lead)); };
const monthWords = (d: string) => dayDate(d).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

export function DayBar({ day, written, onDay }: { day: string; written: Set<string>; onDay(day: string): void }) {
  const today = isoDay(new Date());
  const [at, setAt] = useState(day); // the week showing; follows the open day
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { setAt(day); setOpen(false); }, [day]);
  useEffect(() => {
    if (!open) return;
    const off = (e: globalThis.MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    window.addEventListener('mousedown', off); window.addEventListener('keydown', esc, true);
    return () => { window.removeEventListener('mousedown', off); window.removeEventListener('keydown', esc, true); };
  }, [open]);
  const week = weekOf(at), d0 = dayDate(at);
  const name = (d: string) => `${dayWords(d)}${written.has(d) ? ', has a page' : ''}`;
  const cls = (d: string) => `${d === day ? 'on' : ''}${d === today ? ' today' : ''}${written.has(d) ? ' has' : ''}`;
  const step = (n: number) => setAt(open ? isoDay(new Date(d0.getFullYear(), d0.getMonth() + n, 1, 12)) : addDays(at, n * 7));
  return (
    <div className="f-daysbox"><div className="f-days" ref={box}>
      <button className="f-month" aria-expanded={open} title="Show the whole month" onClick={() => setOpen(!open)}>{monthWords(at)}<ChevronDown className="icon" /></button>
      <button className="f-ib" title={open ? 'Month before' : 'Week before'} onClick={() => step(-1)}><ChevronLeft className="icon" /></button>
      <div className="f-week" role="group" aria-label="Days">
        {week.map((d) => <button key={d} className={cls(d)} aria-label={name(d)} aria-current={d === day ? 'date' : undefined} onClick={() => onDay(d)}><small>{dayDate(d).toLocaleDateString(undefined, { weekday: 'short' })}</small><b>{Number(d.slice(8))}</b></button>)}
      </div>
      <button className="f-ib" title={open ? 'Month after' : 'Week after'} onClick={() => step(1)}><ChevronRight className="icon" /></button>
      <button className="f-today" disabled={day === today && week.includes(today)} onClick={() => { setAt(today); onDay(today); }}>Today</button>
      {open && (
        <div className="f-monthbox" role="group" aria-label={monthWords(at)}>
          {week.map((d) => <i key={d}>{dayDate(d).toLocaleDateString(undefined, { weekday: 'narrow' })}</i>)}
          {month(d0.getFullYear(), d0.getMonth()).map((d) => <button key={d} className={`${cls(d)}${d.slice(0, 7) === at.slice(0, 7) ? '' : ' out'}`} aria-label={name(d)} onClick={() => { setOpen(false); onDay(d); }}>{Number(d.slice(8))}</button>)}
        </div>
      )}
    </div></div>
  );
}

/** A day with no page yet. */
export default function Journal(p: {
  day: string; tree: Entry[]; written: Set<string>; visible: ((path: string) => boolean) | null; fileProps: Record<string, FileProps>;
  onDay(day: string): void; onWrite(day: string, text: string): void; onOpen(path: string): void;
}) {
  const today = isoDay(new Date());
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => { wrap.current?.querySelector('textarea')?.focus(); }, [p.day]);
  const pages = useMemo(() => everyPage(p.tree).filter((e) => !journalDay(e.path) && (!p.visible || p.visible(e.path))), [p.tree, p.visible]);
  const due = pages.filter((e) => { const x = p.fileProps[e.path]; return typeof x?.due === 'string' && x.due.slice(0, 10) === p.day && x.status !== 'Done' && x.done !== true; });
  const edited = pages.filter((e) => e.modified && isoDay(new Date(e.modified)) === p.day).sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0)).slice(0, 8);
  const list = (title: string, l: Entry[]) => l.length > 0 && <section><h2>{title}</h2>{l.map((e) => <button key={e.path} className="f-line" onClick={() => p.onOpen(e.path)}><KindIcon path={e.path} /><span>{pageName(e.path)}</span><small>{placeOf(e.path)}</small></button>)}</section>;
  return (
    <>
      <header className="f-head"><span className="f-title">Journal</span></header>
      <DayBar day={p.day} written={p.written} onDay={p.onDay} />
      <div className="editorwrap f-page" ref={wrap}><div className="f-col">
        <h1>{dayWords(p.day)}</h1>
        <Jot key={p.day} big label={p.day === today ? 'Write about today' : 'Write about this day'} button="Start page" onSave={(t) => p.onWrite(p.day, t)} />
        {list(p.day < today ? 'Was due' : 'Due', due)}
        {list('Pages you worked on', edited)}
      </div></div>
    </>
  );
}
