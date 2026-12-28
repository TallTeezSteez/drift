// The one line above a page: where it lives, its name (click to rename), and the few things you do to a page.
// "Also in" lists the other folders it shows up in. The file itself stays in one place.
import { useEffect, useRef, useState } from 'react';
import { CaseSensitive, FileText, FolderInput, History, Info, Link2, Lock, MoreHorizontal, Shapes, SlidersHorizontal, Star, Users, Volume2, X } from 'lucide-react';
import { usePageIcon } from '../lib/pageIcons';
import { dirName } from '../lib/fs';
import { openMenu, type MenuEntry } from '../ui/store';
import { isRoot, folderWords, pageName } from './bits';

interface Props {
  path: string;
  renaming: boolean;
  also: string[];
  canAlso: boolean;
  /** Page or Edgeless (an endless board with the page's words on it). null = this kind has no choice. */
  edge: boolean | null;
  onEdge(on: boolean): void;
  /** A journal page: named by its day, stays in the Journal. */
  dated?: boolean;
  fav: boolean;
  bar: boolean | null;
  state: 'saved' | 'saving' | null;
  /** Who else has this page open right now. */
  who: { name: string; color: string }[];
  sharing: boolean; // the Share box is open
  shared: boolean;
  onShare(): void;
  share(): React.ReactNode;
  folders(): string[];
  onRename(name: string | null): void;
  onFolder(dir: string): void;
  onMove(dir: string): void;
  onAlso(list: string[]): void;
  onFav(): void;
  onBar(): void;
  menu(el: HTMLElement): MenuEntry[];
  /** The page's details, worked out when the info card opens. */
  info(): { kind: string; created?: number; edited?: number; words: number | null; back: number; out: number; tags: string[] };
  onProps: (() => void) | null;
  onHistory: (() => void) | null;
  onLinks(): void;
  /** The page can't be typed in; the lock button unlocks it. */
  locked?: boolean;
  onUnlock?(): void;
  /** Read the page aloud, or pause / play when it is the one reading (null = Read aloud is off or this kind can't be read). */
  onRead?: (() => void) | null;
  /** Change the page's icon (null = this page can't have one). */
  onIcon: ((el: HTMLElement) => void) | null;
}
const when = (t?: number) => (t ? new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '–');

export default function PageHead(p: Props) {
  const dir = dirName(p.path);
  const [edit, setEdit] = useState(false);
  const [pick, setPick] = useState<'move' | 'also' | null>(null), [info, setInfo] = useState(false);
  const done = useRef(false);
  const naming = !p.dated && (edit || p.renaming);
  const icon = usePageIcon(p.path);
  useEffect(() => { done.current = false; }, [naming, p.path]);
  useEffect(() => { setEdit(false); setPick(null); setInfo(false); }, [p.path]);
  const finish = (v: string | null) => { if (done.current) return; done.current = true; setEdit(false); p.onRename(v); };
  const words = dir === 'Inbox' ? ['Quick notes'] : isRoot(dir) && dir !== 'Files' ? [] : folderWords(dir);
  const up = (i: number) => (dir === 'Inbox' ? 'Inbox' : dir.split('/').slice(0, dir.split('/').length - (words.length - 1 - i)).join('/'));
  return (
    <header className="f-head">
      {p.edge !== null && <div className="f-view" role="group" aria-label="How this page shows">
        <button aria-pressed={!p.edge} title="Page" onClick={() => p.edge && p.onEdge(false)}><FileText className="icon" /></button>
        <button aria-pressed={p.edge} title="Edgeless: an endless board with this page on it" onClick={() => !p.edge && p.onEdge(true)}><Shapes className="icon" /></button>
      </div>}
      <nav className="f-crumbs" aria-label="Where this page lives">
        {words.map((w, i) => <span key={i}><button onClick={() => p.onFolder(up(i))}>{w}</button><i>/</i></span>)}
        {!words.length && <span><button className="f-nofolder" title="Put this page in a folder" onClick={() => setPick('move')}>Not in a folder</button><i>/</i></span>}
      </nav>
      {icon && (p.onIcon ? <button className="f-ib f-headicon" title="Change icon" onClick={(e) => p.onIcon!(e.currentTarget)}><span className="f-emo">{icon}</span></button> : <span className="f-emo">{icon}</span>)}
      {naming
        ? <input className="f-title" autoFocus aria-label="Page name" defaultValue={pageName(p.path)} onFocus={(e) => e.target.select()}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); finish(e.currentTarget.value); } if (e.key === 'Escape') finish(null); }} onBlur={(e) => finish(e.target.value)} />
        : p.dated ? <span className="f-title">{pageName(p.path)}</span> : <button className="f-title" title="Click to rename" onClick={() => setEdit(true)}>{pageName(p.path)}</button>}
      {p.also.map((d) => (
        <span key={d} className="f-also" title={`This page also shows in ${folderWords(d).join(' / ')}. The file lives in ${words.join(' / ') || 'no folder'}.`}>
          <Link2 className="icon" /><button onClick={() => p.onFolder(d)}>{folderWords(d).pop()}</button>
          <button className="f-x" title={`Stop showing it in ${folderWords(d).pop()}`} onClick={() => p.onAlso(p.also.filter((x) => x !== d))}><X className="icon" /></button>
        </span>
      ))}
      <button className={`f-ib${p.fav ? ' on' : ''}`} title={p.fav ? 'Remove from favorites' : 'Add to favorites'} aria-pressed={p.fav} onClick={p.onFav}><Star className="icon" fill={p.fav ? 'currentColor' : 'none'} /></button>
      {p.onRead && <button className="f-ib" title="Read aloud (Ctrl+Shift+Space)" aria-label="Read aloud" onClick={p.onRead}><Volume2 className="icon" /></button>}
      <span className="f-pop"><button className={`f-ib${info ? ' on' : ''}`} title="Page info" aria-expanded={info} onClick={() => setInfo(!info)}><Info className="icon" /></button>
        {info && <InfoCard {...p} onClose={() => setInfo(false)} />}</span>
      <button className="f-ib" title="More for this page" onClick={(e) => { const el = e.currentTarget, r = el.getBoundingClientRect(); openMenu({ clientX: r.left, clientY: r.bottom + 4, preventDefault() {}, stopPropagation() {} }, p.menu(el)); }}><MoreHorizontal className="icon" /></button>
      {p.locked && <button className="f-ib f-lock" title="Locked: it can't be typed in. Click to unlock." onClick={p.onUnlock}><Lock className="icon" /><span>Locked</span></button>}
      <span className="f-grow" />
      {p.state && <span className="f-saved" role="status">{p.state === 'saving' ? 'Saving' : 'Saved'}</span>}
      {p.who.length > 0 && <span className="f-who">{p.who.slice(0, 4).map((x, i) => <span key={i} className="f-face" style={{ '--sc': x.color } as React.CSSProperties} title={`${x.name} is on this page`}>{([...x.name][0] ?? '?').toUpperCase()}</span>)}</span>}
      {p.bar !== null && <button className={`f-ib${p.bar ? ' on' : ''}`} title={p.bar ? 'Hide the formatting bar' : 'Show the formatting bar'} aria-pressed={p.bar} onClick={p.onBar}><CaseSensitive className="icon" /></button>}
      {!p.dated && <span className="f-pop">
        <button className="f-ib" title="Move it, or show it in another folder too" onClick={() => setPick(pick ? null : 'move')}><FolderInput className="icon" /></button>
        {pick && <FolderPick mode={pick} canAlso={p.canAlso} here={dir} also={p.also} folders={p.folders()} onMode={setPick} onClose={() => setPick(null)}
          onPick={(d) => { setPick(null); if (pick === 'move') p.onMove(d); else p.onAlso(p.also.includes(d) ? p.also.filter((x) => x !== d) : [...p.also, d]); }} />}
      </span>}
      <span className="f-pop"><button className={`f-sharebtn${p.sharing ? ' on' : ''}`} aria-expanded={p.sharing} title={p.shared ? 'Who is in it, and invite someone' : 'Share or export this page'} onClick={p.onShare}>{p.shared && <Users className="icon" />}Share</button>{p.sharing && p.share()}</span>
    </header>
  );
}

function InfoCard(p: Props & { onClose(): void }) {
  const box = useRef<HTMLDivElement>(null), d = p.info();
  useEffect(() => {
    const off = (e: globalThis.MouseEvent) => { if (!box.current?.parentElement?.contains(e.target as Node)) p.onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') p.onClose(); };
    window.addEventListener('mousedown', off); window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('mousedown', off); window.removeEventListener('keydown', esc); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const dir = dirName(p.path), go = (f: () => void) => () => { p.onClose(); f(); };
  return (
    <div className="f-pick f-info" ref={box}>
      <dl>
        <dt>Kind</dt><dd>{d.kind}</dd>
        <dt>Lives in</dt><dd>{dir === 'Inbox' ? 'Quick notes' : isRoot(dir) && dir !== 'Files' ? 'Not in a folder' : folderWords(dir).join(' / ')}</dd>
        {p.also.length > 0 && <><dt>Also in</dt><dd>{p.also.map((x) => folderWords(x).pop()).join(', ')}</dd></>}
        <dt>Created</dt><dd>{when(d.created)}</dd>
        <dt>Edited</dt><dd>{when(d.edited)}</dd>
        {d.words !== null && <><dt>Words</dt><dd>{d.words.toLocaleString()}</dd></>}
        <dt>Links</dt><dd><button onClick={go(p.onLinks)}>{d.back} linked here · {d.out} out</button></dd>
        {d.tags.length > 0 && <><dt>Tags</dt><dd>{d.tags.map((t) => `#${t}`).join(' ')}</dd></>}
      </dl>
      {(p.onProps || p.onHistory) && <div className="f-infobtns">
        {p.onProps && <button className="btn small" onClick={go(p.onProps)}><SlidersHorizontal className="icon" />Properties</button>}
        {p.onHistory && <button className="btn small" onClick={go(p.onHistory)}><History className="icon" />Version history</button>}
      </div>}
    </div>
  );
}

/** Type a few letters, pick a folder. Used by the page line and by Quick notes. */
export function FolderPick({ mode, canAlso, here, also, folders, onMode, onPick, onClose }: {
  mode: 'move' | 'also'; canAlso: boolean; here: string; also: string[]; folders: string[];
  onMode?(m: 'move' | 'also'): void; onPick(dir: string): void; onClose(): void;
}) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = folders.filter((d) => d !== here && words.every((w) => folderWords(d).join(' ').toLowerCase().includes(w)))
    .map((d) => { const n = folderWords(d).pop()!.toLowerCase(); return { d, n: !q ? 0 : n.startsWith(words[0] ?? '') ? 0 : n.includes(words[0] ?? '') ? 1 : 2 }; })
    .sort((a, b) => a.n - b.n || Number(a.d.startsWith('Files')) - Number(b.d.startsWith('Files')) || a.d.split('/').length - b.d.split('/').length).map((x) => x.d).slice(0, 40);
  useEffect(() => {
    const off = (e: globalThis.MouseEvent) => { if (!box.current?.parentElement?.contains(e.target as Node)) onClose(); };
    window.addEventListener('mousedown', off); return () => window.removeEventListener('mousedown', off);
  }, [onClose]);
  useEffect(() => { box.current?.querySelectorAll('li')[sel]?.scrollIntoView({ block: 'nearest' }); }, [sel]);
  return (
    <div className="f-pick" ref={box}>
      {canAlso && onMode && <div className="segmented" onMouseDown={(e) => e.preventDefault()}>
        <button className={mode === 'move' ? 'on' : ''} onClick={() => onMode('move')}>Move to</button>
        <button className={mode === 'also' ? 'on' : ''} onClick={() => onMode('also')}>Also show in</button>
      </div>}
      <input autoFocus value={q} placeholder="Type a folder name" aria-label="Find a folder" onChange={(e) => { setQ(e.target.value); setSel(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, list.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
          if (e.key === 'Enter' && list[sel]) onPick(list[sel]);
          if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
        }} />
      <ul>{list.map((d, i) => { const w = folderWords(d); return (
        <li key={d} className={i === sel ? 'on' : ''} onMouseEnter={() => setSel(i)} onClick={() => onPick(d)}>
          <span>{w[w.length - 1]}</span><small>{w.slice(0, -1).join(' / ')}</small>{mode === 'also' && also.includes(d) && <b>✓</b>}
        </li>); })}
        {!list.length && <li className="none">No folder by that name.</li>}
      </ul>
    </div>
  );
}
