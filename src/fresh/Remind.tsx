// Reminders and repeating pages on screen (Dec 20, 2026; design: docs/superpowers/specs/2026-12-20-last-round-design.md).
// The cards that pop up when a reminder is due, the Others › Reminders page, and the Repeat this page box. Loaded only when used.
// The rules live in src/lib/remindParts.ts; App.tsx finds the reminders and does the writing.
import { useEffect, useRef, useState } from 'react';
import { AlarmClock, BellRing, Check, Clock, FileText, Repeat as RepeatIcon, X } from 'lucide-react';
import type { Reminder } from '../lib/remindParts';
import { repeatWords, type Repeat } from '../lib/repeatParts';
import { openMenu } from '../ui/store';

export interface Due { key: string; path: string; name: string; r: Reminder }
type Snooze = 10 | 60 | 'tomorrow';

const timeWords = (when: string) => {
  const d = new Date(when);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const day = new Date(d); day.setHours(0, 0, 0, 0);
  const diff = Math.round((day.getTime() - today.getTime()) / 86400000);
  const t = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  if (diff === 0) return `Today ${t}`;
  if (diff === 1) return `Tomorrow ${t}`;
  if (diff === -1) return `Yesterday ${t}`;
  return `${d.toLocaleDateString(undefined, { weekday: diff > -7 && diff < 7 ? 'short' : undefined, month: 'short', day: 'numeric', year: d.getFullYear() !== today.getFullYear() ? 'numeric' : undefined })} ${t}`;
};

/** The cards in the corner, one per reminder that came due (newest on top, five at most). */
export function RemindCards({ due, onOpen, onDone, onSnooze, onClose }: {
  due: Due[]; onOpen(d: Due): void; onDone(d: Due): void; onSnooze(d: Due, s: Snooze): void; onClose(d: Due): void;
}) {
  if (!due.length) return null;
  const more = due.length - 5;
  return (
    <div className="f-rcards" role="region" aria-label="Reminders">
      {due.slice(0, 5).map((d) => (
        <div key={d.key} className="f-rcard" role="alert">
          <div className="f-rtop"><BellRing className="icon" /><span className="f-rwhen">{timeWords(d.r.when)}</span>
            <button className="f-ib" title="Close (it stays in Reminders)" onClick={() => onClose(d)}><X className="icon" /></button></div>
          <div className="f-rtext">{d.r.text}</div>
          {d.r.line && <button className="f-rpage" onClick={() => onOpen(d)}><FileText className="icon" />{d.name}</button>}
          <div className="f-rbtns">
            <button className="btn small" onClick={() => onOpen(d)}>Open</button>
            <button className="btn small" onClick={(e) => openMenu(e, [
              { label: 'In 10 minutes', run: () => onSnooze(d, 10) },
              { label: 'In 1 hour', run: () => onSnooze(d, 60) },
              { label: 'Tomorrow morning', run: () => onSnooze(d, 'tomorrow') },
            ])}><Clock className="icon" />Snooze</button>
            <button className="btn small primary" onClick={() => onDone(d)}><Check className="icon" />Done</button>
          </div>
        </div>
      ))}
      {more > 0 && <div className="f-rmore">{more} more in Others › Reminders</div>}
    </div>
  );
}

/** Others › Reminders: late, today, coming up, and the repeating pages. */
export function RemindersPage({ items, repeats, now, onOpen, onDone, onStop }: {
  items: Due[]; repeats: Repeat[]; now: string; onOpen(path: string): void; onDone(d: Due): void; onStop(i: number): void;
}) {
  const [showDone, setShowDone] = useState(false);
  const open = items.filter((d) => !d.r.done).sort((a, b) => a.r.when.localeCompare(b.r.when));
  const today = now.slice(0, 10);
  const late = open.filter((d) => d.r.when < now);
  const todays = open.filter((d) => d.r.when >= now && d.r.when.slice(0, 10) === today);
  const later = open.filter((d) => d.r.when.slice(0, 10) > today);
  const done = items.filter((d) => d.r.done).sort((a, b) => b.r.when.localeCompare(a.r.when)).slice(0, 50);
  const row = (d: Due) => (
    <li key={d.key} className={`f-rrow${d.r.done ? ' done' : ''}`}>
      {!d.r.done ? <button className="f-rtick" title="Done" onClick={() => onDone(d)}><Check className="icon" /></button> : <span className="f-rtick on"><Check className="icon" /></span>}
      <button className="f-rmain" onClick={() => onOpen(d.path)}>
        <span className="f-rtext">{d.r.text}</span>
        <span className="muted">{d.r.line ? d.name : 'Page reminder'}</span>
      </button>
      <span className={`f-rwhen${!d.r.done && d.r.when < now ? ' late' : ''}`}>{timeWords(d.r.when)}</span>
    </li>
  );
  const group = (title: string, list: Due[]) => (list.length ? <section><h3>{title} <span className="muted">{list.length}</span></h3><ul>{list.map(row)}</ul></section> : null);
  return (
    <div className="editorwrap f-page"><div className="f-col f-remind">
      <div className="f-listhead"><AlarmClock className="icon f-rhead" /><h1>Reminders</h1></div>
      {!open.length && !repeats.length && (
        <div className="f-hint f-rempty">
          <p>No reminders yet.</p>
          <p className="muted">Put <code>(@2026-12-21 09:00)</code> at the end of any line, like <code>- [ ] Call the Smiths (@2026-12-21 9:00)</code>.
            Add <code>🔁 every month</code> to a to-do and ticking it makes the next one.</p>
        </div>
      )}
      {group('Late', late)}
      {group('Today', todays)}
      {group('Coming up', later)}
      {repeats.length > 0 && (
        <section><h3>Repeating pages <span className="muted">{repeats.length}</span></h3>
          <ul>{repeats.map((r, i) => (
            <li key={r.source + i} className="f-rrow">
              <span className="f-rtick on"><RepeatIcon className="icon" /></span>
              <button className="f-rmain" onClick={() => onOpen(r.source)}><span className="f-rtext">{r.source.split('/').pop()!.replace(/\.md$/i, '')}</span>
                <span className="muted">{repeatWords(r)} · copies go in {r.dir || 'Notes'}{r.last ? ` · last ${r.last}` : ''}</span></button>
              <button className="btn small" onClick={() => onStop(i)}>Stop</button>
            </li>
          ))}</ul>
        </section>
      )}
      {done.length > 0 && <button className="linkbtn f-rshow" onClick={() => setShowDone((v) => !v)}>{showDone ? 'Hide' : 'Show'} done ({done.length})</button>}
      {showDone && <ul>{done.map(row)}</ul>}
    </div></div>
  );
}

/** Right-click a page › Repeat this page…: how often, and where the copies go. */
export function RepeatBox({ name, dir, folders, start, onSave, onClose }: {
  name: string; dir: string; folders: string[]; start?: Repeat; onSave(r: Omit<Repeat, 'source' | 'last'>): void; onClose(): void;
}) {
  const [every, setEvery] = useState<Repeat['every']>(start?.every ?? 'week');
  const [on, setOn] = useState(start?.on ?? (every === 'month' ? new Date().getDate() : new Date().getDay()));
  const [to, setTo] = useState(start?.dir ?? dir);
  const first = useRef<HTMLSelectElement>(null);
  useEffect(() => { first.current?.focus(); }, []);
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog f-repeatbox" role="dialog" aria-label="Repeat this page">
        <h2><RepeatIcon className="icon" /> Repeat "{name}"</h2>
        <p className="muted">On each day it repeats, Drift makes a copy named "{name} 2026-12-21" with this page's words and properties. Drift has to be open that day (a missed day is made the next time it opens).</p>
        <label className="calcrow">Every <select ref={first} value={every} onChange={(e) => { const v = e.target.value as Repeat['every']; setEvery(v); setOn(v === 'month' ? Math.min(28, new Date().getDate()) : new Date().getDay()); }}>
          <option value="day">day</option><option value="weekday">weekday (Monday to Friday)</option><option value="week">week</option><option value="month">month</option></select></label>
        {every === 'week' && <label className="calcrow">On <select value={on} onChange={(e) => setOn(Number(e.target.value))}>{days.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></label>}
        {every === 'month' && <label className="calcrow">On the <select value={on} onChange={(e) => setOn(Number(e.target.value))}>{Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}{i === 30 ? ' (or the last day)' : ''}</option>)}</select></label>}
        <label className="calcrow">Copies go in <select value={to} onChange={(e) => setTo(e.target.value)}>{[...new Set([dir, ...folders])].map((f) => <option key={f} value={f}>{f || 'Notes'}</option>)}</select></label>
        <div className="calcbtns">
          <button className="btn small" onClick={onClose}>Cancel</button>
          <button className="btn small primary" onClick={() => onSave({ every, on, dir: to })}>{start ? 'Save' : 'Repeat it'}</button>
        </div>
      </div>
    </div>
  );
}
