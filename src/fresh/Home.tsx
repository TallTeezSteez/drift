// Home in the new look: jot something, pick up where you left off (real pages, not icons), put notes away, see what's due.
import { useEffect, useMemo, useState } from 'react';
import { fs, type Entry } from '../lib/fs';
import type { Props as FileProps } from '../lib/tags';
import { ago, everyPage, KindIcon, kindName, pageName, placeOf } from './bits';
import { Jot, QuickRow, type Quick } from './Pages';

type Line = { t: 'h' | 'p' | 'li' | 'todo' | 'done'; s: string };
/** A document's blocks as plain lines: its saved outline (doc) or, for older ones, its HTML. */
export function docLines(raw: string): Line[] {
  const out: Line[] = [];
  const add = (t: Line['t'], s: string) => { const x = s.replace(/\s+/g, ' ').trim(); if (x) out.push({ t, s: x }); };
  try {
    const j = JSON.parse(raw || '{}');
    if (j.doc) {
      type N = { type?: string; text?: string; attrs?: { checked?: boolean }; content?: N[] };
      const words = (n: N): string => n.text ?? (n.type === 'hardBreak' ? ' ' : (n.content ?? []).map(words).join(''));
      const walk = (n: N, t: Line['t']) => {
        if (out.length >= 14) return;
        if (n.type === 'heading') add('h', words(n));
        else if (n.type === 'paragraph') add(t, words(n));
        else if (n.type !== 'table' && n.type !== 'ink') for (const c of n.content ?? []) walk(c, n.type === 'listItem' ? 'li' : n.type === 'taskItem' ? (n.attrs?.checked ? 'done' : 'todo') : t);
      };
      walk(j.doc, 'p');
    } else if (typeof j.html === 'string') {
      const d = new DOMParser().parseFromString(j.html, 'text/html'); // only read for its words, never shown
      d.querySelectorAll('h1, h2, h3, h4, li, p').forEach((e) => { if (out.length < 14 && !e.closest('table') && !(e.tagName === 'P' && e.closest('li'))) add(/^H/.test(e.tagName) ? 'h' : e.tagName === 'LI' ? 'li' : 'p', e.textContent ?? ''); });
    }
  } catch { /* not a document Drift can read */ }
  return out;
}
/** The first lines of a page, for its sheet on Home. */
export function firstLines(raw: string, title: string): Line[] {
  const text = raw.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
  const out: Line[] = [];
  let code = false;
  for (const l0 of text.split(/\r?\n/)) {
    const l = l0.trim();
    if (l.startsWith('```')) { code = !code; continue; }
    if (!l || code || /^(\||-{3,}|!\[|<)/.test(l)) continue;
    const m = /^(#{1,6}\s+|[-*+]\s+\[( |x|X)\]\s+|[-*+]\s+|\d+[.)]\s+|>\s*)?(.*)$/.exec(l)!;
    const s = m[3].replace(/\[\[([^\]|]+\|)?([^\]]+)\]\]/g, '$2').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/(\*\*|__|~~|==|`)/g, '').replace(/<[^>]+>/g, '').trim();
    if (s) out.push({ t: m[1]?.startsWith('#') ? 'h' : m[2] !== undefined ? (m[2] === ' ' ? 'todo' : 'done') : /^([-*+]|\d)/.test(m[1] ?? '') ? 'li' : 'p', s });
    if (out.length >= 14) break;
  }
  return title && out[0]?.s.toLowerCase() === title.toLowerCase() ? out.slice(1) : out; // the name is already on the sheet
}

const DAY = 86_400_000;
function dueWords(due: string): { text: string; late: boolean } {
  const d = new Date(`${due}T00:00:00`), now = new Date(); now.setHours(0, 0, 0, 0);
  const n = Math.round((d.getTime() - now.getTime()) / DAY);
  return { text: n < 0 ? `${-n} day${n === -1 ? '' : 's'} late` : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }), late: n <= 0 };
}

interface Props {
  tree: Entry[]; visible: ((path: string) => boolean) | null; fileProps: Record<string, FileProps>; recents: string[]; name: string;
  quick: Quick[]; suggest: string[]; folders: string[];
  onSave(t: string): void; onOpen(path: string): void; onPut(path: string, dir: string): void; onQuick(): void; extra?: React.ReactNode;
}
export default function Home(p: Props) {
  const show = (path: string) => !p.visible || p.visible(path);
  const pages = useMemo(() => everyPage(p.tree), [p.tree]);
  const by = useMemo(() => new Map(pages.map((e) => [e.path, e])), [pages]);
  const opened = p.recents.filter((r) => by.has(r) && show(r) && !r.startsWith('Inbox/'));
  const last = [...opened, ...[...pages].filter((e) => show(e.path) && !e.path.startsWith('Inbox/') && !opened.includes(e.path) && kindName(e.path) !== 'file').sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0)).map((e) => e.path)].slice(0, 7);
  const due = Object.entries(p.fileProps)
    .filter(([path, pr]) => typeof pr.due === 'string' && pr.due && by.has(path) && show(path) && pr.status !== 'Done' && pr.done !== true)
    .map(([path, pr]) => ({ path, due: pr.due as string })).filter((x) => new Date(`${x.due}T00:00:00`).getTime() - Date.now() < 14 * DAY)
    .sort((a, b) => a.due.localeCompare(b.due)).slice(0, 5);
  const h = new Date().getHours();
  return (
    <div className="editorwrap f-page f-home"><div className="f-col wide">
      <h1>{h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'}{p.name && `, ${p.name}`}</h1>
      <Jot big onSave={p.onSave} />
      {last.length > 0 && (
        <section>
          <h2>Where you left off</h2>
          <div className="f-sheets">{last.slice(0, 3).map((path) => <Sheet key={path} e={by.get(path)!} color={null} onOpen={p.onOpen} />)}</div>
          {last.length > 3 && <div className="f-more">{last.slice(3).map((path) => <button key={path} className="f-line" onClick={() => p.onOpen(path)}><KindIcon path={path} /><span>{pageName(path)}</span><small>{placeOf(path)}</small><time>{ago(by.get(path)?.modified)}</time></button>)}</div>}
        </section>
      )}
      {!last.length && <p className="f-hint">Pages you make and open show up here. Press + at the top left to start one.</p>}
      <div className={`f-two${p.quick.length && due.length ? '' : ' one'}`}>
        {due.length > 0 && <section><h2>Due soon</h2>{due.map((d) => { const w = dueWords(d.due); return <button key={d.path} className="f-line" onClick={() => p.onOpen(d.path)}><KindIcon path={d.path} /><span>{pageName(d.path)}</span><time className={w.late ? 'late' : ''}>{w.text}</time></button>; })}</section>}
        {p.quick.length > 0 && <section><h2><button onClick={p.onQuick}>To put away<i>{p.quick.length}</i></button></h2>{p.quick.slice(0, 3).map((q) => <QuickRow key={q.path} q={q} suggest={p.suggest.slice(0, 2)} folders={p.folders} onOpen={p.onOpen} onPut={p.onPut} />)}</section>}
      </div>
      {p.extra}
    </div></div>
  );
}

function Sheet({ e, color, onOpen }: { e: Entry; color: string | null; onOpen(path: string): void }) {
  const [lines, setLines] = useState<Line[] | null>(null);
  const k = kindName(e.path), readable = k === 'page' || /\.ddoc$/i.test(e.path);
  useEffect(() => {
    if (!readable) return;
    let gone = false;
    fs.readText(e.path).then((raw) => { if (!gone) setLines(/\.ddoc$/i.test(e.path) ? docLines(raw) : firstLines(raw, pageName(e.path))); }).catch(() => {});
    return () => { gone = true; };
  }, [e.path, e.modified, readable]);
  return (
    <button className="f-sheet" style={{ '--sc': color ?? 'var(--accent)' } as React.CSSProperties} onClick={() => onOpen(e.path)}>
      <span className="f-sheettop"><b>{pageName(e.path)}</b><small>{color && <i className="f-dot" />}{placeOf(e.path)}</small></span>
      {readable ? <span className="f-sheettext" aria-hidden="true">{lines?.map((l, i) => <span key={i} data-t={l.t}>{l.s}</span>)}</span> : <span className="f-sheeticon"><KindIcon path={e.path} /></span>}
      <time>{ago(e.modified)}</time>
    </button>
  );
}
