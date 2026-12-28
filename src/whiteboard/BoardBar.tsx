// The Drift buttons on a board (top right): Mind map, Storyboard, Page card, Present. Plus the page picker and the presenter.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { Network, Clapperboard, FileText, Play, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { fs, type Entry } from '../lib/fs';
import { addIdea, addPageCard, framesOf, newMindMap, newStoryboard, refreshCards } from './boardTools';
import { frameOrder } from './boardParts';

type Get = () => ExcalidrawImperativeAPI | null;
const nameOf = (path: string) => path.split('/').pop()!.replace(/\.md$/i, '');
/** Everything the board tools need, for any Excalidraw board (Edgeless pages and older board files alike):
 *  `bar` for renderTopRightUI, `extra` after the Excalidraw element, `onLinkOpen` for page cards, `ready()` once the API is in. */
export function useBoardTools(get: Get, wrap: React.RefObject<HTMLDivElement | null>, more?: React.ReactNode) {
  const [pick, setPick] = useState(false);
  const [show, setShow] = useState<string[] | null>(null);
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  useEffect(() => {
    if (!api) return;
    const t = setTimeout(() => void refreshCards(api, async (path) => ((await fs.exists(path)) ? { name: nameOf(path), md: await fs.readText(path) } : null)), 400);
    return () => clearTimeout(t);
  }, [api]);
  // Mind maps: Tab = a branch off the picked idea, Ctrl+Enter = one more beside it. Only while no words are being typed.
  useEffect(() => {
    const el = wrap.current;
    if (!el || !api) return;
    const key = (e: KeyboardEvent) => {
      const t = e.target as Node | null;
      if (!(t === document.body || (t && el.contains(t))) || api.getAppState().editingTextElement) return;
      const how = e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey ? 'child' : e.key === 'Enter' && (e.ctrlKey || e.metaKey) ? 'sibling' : null;
      if (how && addIdea(api, how)) { e.preventDefault(); e.stopPropagation(); }
    };
    document.addEventListener('keydown', key, true);
    return () => document.removeEventListener('keydown', key, true);
  }, [api, wrap]);
  const present = () => {
    const a = get();
    if (!a) return;
    const frames = frameOrder(framesOf(a));
    if (!frames.length) return a.setToast({ message: 'Draw a frame first (F, or the frame tool), or make a storyboard. Present shows the frames one by one.', duration: 4000, closable: true });
    setShow(frames.map((f) => f.id));
  };
  // After a toolbar click the keys go back to the board (Tab / Ctrl+Enter for the mind map).
  const run = (f: (a: ExcalidrawImperativeAPI) => void) => () => { const a = get(); if (a) f(a); wrap.current?.querySelector<HTMLElement>('.excalidraw')?.focus({ preventScroll: true }); };
  return {
    ready: () => setApi(get()),
    bar: <div className="d-bars">{more}<BoardBar onMind={run(newMindMap)} onStory={(n) => run((a) => newStoryboard(a, n))()} onPage={() => setPick(true)} onPresent={present} /></div>,
    onLinkOpen: (el: { link: string | null }, ev: { preventDefault(): void }) => {
      const link = el.link ?? '';
      if (!link.startsWith('drift:')) return; // web addresses: Excalidraw's own handling
      ev.preventDefault();
      (window as unknown as { driftPeek?: { open(t: string): void } }).driftPeek?.open(link);
    },
    extra: <>
      {pick && <PagePick onClose={() => setPick(false)} onPick={async (path) => { setPick(false); const a = get(); if (a) addPageCard(a, path, nameOf(path), await fs.readText(path).catch(() => '')); }} />}
      {show && get() && <Presenter api={get()!} ids={show} host={wrap.current} onClose={() => setShow(null)} />}
    </>,
  };
}

export function BoardBar(p: { onMind(): void; onStory(n: number): void; onPage(): void; onPresent(): void }) {
  const [story, setStory] = useState(false);
  return (
    <div className="d-boardbar">
      <button title="Mind map: a main idea in the middle. Pick an idea and press Tab for a branch, Ctrl+Enter for one beside it, Enter to type." onClick={p.onMind}><Network className="icon" /><span>Mind map</span></button>
      <span className="d-bpop">
        <button title="Storyboard: numbered frames with notes under each" aria-expanded={story} onClick={() => setStory(!story)}><Clapperboard className="icon" /><span>Storyboard</span></button>
        {story && <span className="d-bmenu" role="menu">
          {[4, 6, 9, 12].map((n) => <button key={n} role="menuitem" onClick={() => { setStory(false); p.onStory(n); }}>{n} shots</button>)}
        </span>}
      </span>
      <button title="Put a page on the board as a card that opens it" onClick={p.onPage}><FileText className="icon" /><span>Page</span></button>
      <button title="Present: show the board's frames one by one, full screen" onClick={p.onPresent}><Play className="icon" /><span>Present</span></button>
    </div>
  );
}

const pagesIn = (list: Entry[], out: string[] = []): string[] => {
  for (const e of list) {
    if (e.name.startsWith('.')) continue;
    if (e.dir) pagesIn(e.children ?? [], out); else if (/\.md$/i.test(e.name)) out.push(e.path);
  }
  return out;
};

export function PagePick(p: { onPick(path: string): void; onClose(): void }) {
  const [all, setAll] = useState<string[]>([]);
  const [q, setQ] = useState('');
  useEffect(() => { void fs.tree().then((t) => setAll(pagesIn(t).sort((a, b) => a.localeCompare(b)))).catch(() => setAll([])); }, []);
  const hits = useMemo(() => { const w = q.trim().toLowerCase(); return (w ? all.filter((x) => x.toLowerCase().includes(w)) : all).slice(0, 60); }, [all, q]);
  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) p.onClose(); }}>
      <div className="dialog d-pagepick" role="dialog" aria-label="Put a page on the board">
        <input autoFocus placeholder="Find a page…" value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) p.onPick(hits[0]); if (e.key === 'Escape') p.onClose(); }} />
        <div className="d-pagelist">
          {hits.map((x) => <button key={x} onClick={() => p.onPick(x)}><FileText className="icon" /><span>{x.split('/').pop()!.replace(/\.md$/i, '')}</span><i>{x.split('/').slice(0, -1).join(' / ')}</i></button>)}
          {!hits.length && <div className="d-none">No pages found.</div>}
        </div>
      </div>
    </div>
  );
}

/** Full screen, one frame at a time. ← / → / Space / PageUp / PageDown step, Esc leaves. The board is put back as it was. */
export function Presenter(p: { api: ExcalidrawImperativeAPI; ids: string[]; host: HTMLElement | null; onClose(): void }) {
  const [i, setI] = useState(0);
  const before = useRef(p.api.getAppState());
  useEffect(() => {
    const a = before.current;
    p.api.updateScene({ appState: { zenModeEnabled: true, viewModeEnabled: true, selectedElementIds: {} } as never });
    void p.host?.requestFullscreen?.().catch(() => undefined);
    const out = () => { if (!document.fullscreenElement) p.onClose(); };
    document.addEventListener('fullscreenchange', out);
    return () => {
      document.removeEventListener('fullscreenchange', out);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      p.api.updateScene({ appState: { zenModeEnabled: a.zenModeEnabled, viewModeEnabled: a.viewModeEnabled, scrollX: a.scrollX, scrollY: a.scrollY, zoom: a.zoom } as never });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const f = p.api.getSceneElements().find((e) => e.id === p.ids[i]);
    if (f) setTimeout(() => p.api.scrollToContent(f, { fitToViewport: true, viewportZoomFactor: 0.95, animate: true, duration: 300 }), 60);
  }, [i, p.api, p.ids]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const next = ['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key), back = ['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key);
      if (e.key === 'Escape') p.onClose();
      else if (next) setI((n) => Math.min(p.ids.length - 1, n + 1));
      else if (back) setI((n) => Math.max(0, n - 1));
      else return;
      e.preventDefault(); e.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [p]);
  return (
    <div className="d-present">
      <button title="Back (←)" disabled={i === 0} onClick={() => setI(i - 1)}><ChevronLeft className="icon" /></button>
      <span>{i + 1} / {p.ids.length}</span>
      <button title="Next (→)" disabled={i >= p.ids.length - 1} onClick={() => setI(i + 1)}><ChevronRight className="icon" /></button>
      <button title="Stop presenting (Esc)" onClick={p.onClose}><X className="icon" /></button>
    </div>
  );
}
