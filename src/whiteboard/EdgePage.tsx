// A page as an endless board (Edgeless): the page's own editor sits on a card, with drawings around it and over it.
//
// Three layers: dots, the card with the real editor (App.tsx hands it in as children, the same one Page view uses), and Excalidraw
// on top with a see-through background. A see-through box in the drawing (CARD in lib/edgeParts.ts) stands for the card, so it is picked,
// moved, resized and pointed at with arrows like any shape; the card is drawn where that box is. Double-click the card (or Enter) and the
// mouse and keys go through to the editor; click beside it or press Esc to get back to the board.
// The words are saved by the page. The drawing is saved by App.tsx `saveEdge` into the file next to it, only once something is drawn.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CaptureUpdateAction, Excalidraw, MainMenu, newElementWith, restoreElements } from '@excalidraw/excalidraw';
import { Type } from 'lucide-react';
import { CARD, CARD_W, LOOK, cardElement, cardSpot, isCopy, lookOff, mergeShapes, readEdge, worthKeeping, worthSaving, type El } from '../lib/edgeParts';
import { boardLibrary, mode, saveLibrary, useBoardTheme } from './Board';
import { useBoardTools } from './BoardBar';
import '@excalidraw/excalidraw/index.css';
import './board.css';
import './edge.css';

type Api = Parameters<NonNullable<React.ComponentProps<typeof Excalidraw>['excalidrawAPI']>>[0];
type State = ReturnType<Api['getAppState']>;

/** Where you were looking, per page, on this computer. */
const VIEWS = 'drift-edge-view';
type View = { x: number; y: number; z: number };
const views = (): Record<string, View> => { try { return JSON.parse(localStorage.getItem(VIEWS) ?? '{}') ?? {}; } catch { return {}; } };
const keepView = (path: string, v: View) => { const all = views(); delete all[path]; try { localStorage.setItem(VIEWS, JSON.stringify(Object.fromEntries([...Object.entries(all).slice(-199), [path, v]]))); } catch { /* full */ } };

export default function EdgePage({ path, drawing, words, onDraw, children }: {
  path: string;
  /** The drawing file's text, '' when there is none yet. */
  drawing: string;
  /** The page has words (an empty page is an empty board, with no card in the way). */
  words: boolean;
  onDraw(text: string): void;
  children: React.ReactNode;
}) {
  const theme = useBoardTheme();
  const [edit, setEdit] = useState(false), [show, setShow] = useState(words);
  const wrap = useRef<HTMLDivElement>(null), card = useRef<HTMLDivElement>(null), dots = useRef<HTMLDivElement>(null), api = useRef<Api | null>(null);
  const cb = useRef(onDraw); cb.current = onDraw;
  const wordsBtn = <button className="edge-words" title={words ? 'Go to the page’s words and write' : 'Write on this page'} onClick={() => goWrite()}><Type className="icon" />{words ? 'Page text' : 'Write'}</button>;
  const tools = useBoardTools(() => api.current as never, wrap, wordsBtn);
  const live = useRef({ edit, words }); live.current = { edit, words };
  const timer = useRef(0), viewTimer = useRef(0), seen = useRef(0);

  const first = useMemo(() => readEdge(drawing), [path]); // eslint-disable-line react-hooks/exhaustive-deps
  /** What counts as a change: everything but the card's height, which only follows its words. */
  const signOf = (els: readonly El[], files: object) => JSON.stringify([els.filter((e) => !e.isDeleted && !isCopy(e)).map((e) => (e.id === CARD ? [e.x, e.y, e.width, e.boundElements] : e)), Object.keys(files)]);
  const sign = useRef<string | null>(null);

  const initial = useMemo(() => () => {
    const has = first.elements.some((e) => e.id === CARD);
    const els = has || !words ? first.elements : [cardElement(cardSpot(first.elements)), ...first.elements];
    const w = wrap.current?.clientWidth || 1000, at = views()[path], c = els.find((e) => e.id === CARD);
    const z = at?.z ?? Math.min(1, Math.max(0.4, (w - 80) / (c?.width ?? CARD_W)));
    const look = at ?? (c ? { x: w / z / 2 - (c.x + (c.width ?? CARD_W) / 2), y: 110 / z - c.y, z } : null);
    return {
      elements: restoreElements(els as never, null), files: first.files, libraryItems: boardLibrary(), scrollToContent: !look && els.length > 0,
      appState: { theme: mode(), viewBackgroundColor: 'transparent', defaultSidebarDockedPreference: true, currentItemFontFamily: 6, currentItemRoughness: 0, ...(look ? { scrollX: look.x, scrollY: look.y, zoom: { value: look.z } } : {}) },
    } as never;
  }, [path]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Puts the card and the dots where the board is looking. Straight to the page's styles: this runs on every move. */
  const place = (els: readonly El[], s: State) => {
    const z = s.zoom.value, c = els.find((e) => e.id === CARD && !e.isDeleted), d = dots.current, k = card.current;
    if (d) { let step = 20 * z; while (step < 12) step *= 2; d.style.backgroundSize = `${step}px ${step}px`; d.style.backgroundPosition = `${s.scrollX * z}px ${s.scrollY * z}px`; }
    if (k) {
      k.style.visibility = c ? '' : 'hidden';
      if (c) { k.style.width = `${c.width}px`; k.style.transform = `translate(${(c.x + s.scrollX) * z}px, ${(c.y + s.scrollY) * z}px) scale(${z})`; }
    }
    // Long pages only draw the lines near the screen: tell the editor that what's in sight moved.
    if (!seen.current) seen.current = requestAnimationFrame(() => { seen.current = 0; window.dispatchEvent(new Event('scroll')); });
  };
  const put = (els: readonly El[]) => api.current?.updateScene({ elements: els as never, captureUpdate: CaptureUpdateAction.NEVER });

  const changed = (all: readonly El[], s: State, files: object) => {
    place(all, s);
    clearTimeout(viewTimer.current);
    viewTimer.current = window.setTimeout(() => keepView(path, { x: s.scrollX, y: s.scrollY, z: s.zoom.value }), 500);
    const c = all.find((e) => e.id === CARD), picked = Object.keys(s.selectedElementIds);
    wrap.current?.toggleAttribute('data-card', picked.length === 1 && picked[0] === CARD);
    // The card can't be deleted, filled, turned or copied by accident: its words belong to the page. While the text tool or the eraser is
    // out it's locked, so words typed on it are their own (not stuck to it) and the eraser goes over it.
    const tool = s.activeTool.type, lock = tool === 'text' || tool === 'eraser';
    const busy = !!s.newElement || s.isResizing || s.isRotating || s.selectedElementsAreBeingDragged;
    const want = live.current.words || live.current.edit;
    if (!busy && ((c && want && (lookOff(c) || !!c.locked !== lock)) || (c && !c.isDeleted && !want) || all.some((e) => isCopy(e) && !e.isDeleted))) {
      const next = all.map((e) => (isCopy(e) ? newElementWith(e as never, { isDeleted: true } as never) : e.id !== CARD ? e : newElementWith(e as never, (want ? { ...LOOK, groupIds: [], locked: lock } : { isDeleted: true }) as never)));
      queueMicrotask(() => put(next as never));
      return;
    }
    if (sign.current === null) { sign.current = signOf(all, files); return; } // the first one is how it was opened
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = 0;
      const now = signOf(all, files);
      if (now === sign.current || (!drawingRef.current && !worthSaving(all))) return;
      sign.current = now;
      const keep = all.filter((e) => worthKeeping(e, Date.now())).map((e) => (e.id === CARD ? { ...e, ...LOOK } : e)), used = new Set(keep.map((e) => e.fileId));
      const text = JSON.stringify({ type: 'excalidraw', version: 2, source: 'drift', elements: keep, appState: { viewBackgroundColor: 'transparent' }, files: Object.fromEntries(Object.entries(files).filter(([id]) => used.has(id))) }, null, 2);
      last.current = text; cb.current(text);
    }, 350);
  };
  // Somebody else drew on it (or this page on another computer): their shapes come in next to yours, shape by shape. No reopening, so
  // what you have picked, your undo and where you're looking stay.
  const last = useRef(drawing);
  useEffect(() => {
    const a = api.current;
    if (!a || drawing === last.current) return;
    last.current = drawing;
    const theirs = readEdge(drawing);
    a.addFiles(Object.values(theirs.files) as never);
    sign.current = signOf(theirs.elements, theirs.files); // anything here they don't have yet counts as a change, and goes out
    put(restoreElements(mergeShapes(a.getSceneElementsIncludingDeleted() as unknown as El[], theirs.elements) as never, null) as never);
  }, [drawing]); // eslint-disable-line react-hooks/exhaustive-deps
  const drawingRef = useRef(drawing); drawingRef.current = drawing;
  useEffect(() => () => { clearTimeout(timer.current); clearTimeout(viewTimer.current); cancelAnimationFrame(seen.current); }, []);

  /** Makes sure the card is there, and gives it back. */
  const ensure = (): El | undefined => {
    const a = api.current; if (!a) return;
    const all = a.getSceneElementsIncludingDeleted() as unknown as El[], c = all.find((e) => e.id === CARD);
    if (c && !c.isDeleted) return c;
    const next = c ? (newElementWith(c as never, { ...LOOK } as never) as unknown as El) : (restoreElements([cardElement(cardSpot(all))] as never, null)[0] as unknown as El);
    put([next, ...all.filter((e) => e.id !== CARD)]);
    return next;
  };
  // Words arrived (typed in Page view, synced, pasted) on a page that had none: the card comes in.
  useEffect(() => { if (words || edit) { setShow(true); ensure(); } else if (api.current) { setShow(false); const a = api.current; changed(a.getSceneElementsIncludingDeleted() as never, a.getAppState(), a.getFiles()); } }, [words, edit]); // eslint-disable-line react-hooks/exhaustive-deps
  // The box grows with its words.
  useLayoutEffect(() => {
    const k = card.current; if (!k) return;
    const fit = () => {
      const a = api.current, h = k.offsetHeight; if (!a || !h) return;
      const all = a.getSceneElementsIncludingDeleted() as unknown as El[], c = all.find((e) => e.id === CARD && !e.isDeleted);
      if (c && Math.abs((c.height ?? 0) - h) > 1 && !a.getAppState().isResizing) put(all.map((e) => (e === c ? newElementWith(e as never, { height: h } as never) : e)) as never);
    };
    const ro = new ResizeObserver(fit); ro.observe(k);
    const up = () => setTimeout(fit, 60); // pulled taller by hand: back to the height of its words
    window.addEventListener('pointerup', up);
    return () => { ro.disconnect(); window.removeEventListener('pointerup', up); };
  }, [show]); // eslint-disable-line react-hooks/exhaustive-deps

  const board = () => wrap.current?.querySelector<HTMLElement>('.excalidraw.excalidraw-container, .excalidraw-container');
  const write = (at?: { x: number; y: number }) => {
    ensure(); setShow(true); setEdit(true);
    api.current?.updateScene({ appState: { selectedElementIds: {} } as never, captureUpdate: CaptureUpdateAction.NEVER });
    setTimeout(() => {
      const box = card.current; if (!box) return;
      const el = at && (document.elementFromPoint(at.x, at.y) as HTMLElement | null);
      if (el && box.contains(el) && el.closest('.cm-content')) for (const type of ['mousedown', 'mouseup']) el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, button: 0, detail: 1 }));
      box.querySelector<HTMLElement>('.cm-content')?.focus({ preventScroll: true });
    }, 30);
  };
  const done = () => { setEdit(false); (document.activeElement as HTMLElement | null)?.blur(); board()?.focus({ preventScroll: true }); };
  /** The button: to the page's words, wherever the board is looking. */
  const goWrite = () => { const c = ensure(); if (c) api.current?.scrollToContent(c as never, { fitToViewport: false, animate: false }); const a = api.current; if (a && c) { const z = Math.min(1, Math.max(0.5, a.getAppState().zoom.value)), w = wrap.current!.clientWidth; a.updateScene({ appState: { zoom: { value: z } as never, scrollX: w / z / 2 - (c.x + (c.width ?? CARD_W) / 2), scrollY: 110 / z - c.y }, captureUpdate: CaptureUpdateAction.NEVER }); } write(); };
  const overCard = (x: number, y: number) => { const r = card.current?.getBoundingClientRect(); return !!r && show && card.current!.style.visibility !== 'hidden' && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; };
  const onCanvas = (t: EventTarget) => (t as HTMLElement).tagName === 'CANVAS';

  // While you write, the wheel still moves the board.
  useEffect(() => {
    const w = wrap.current; if (!edit || !w) return;
    const go = (e: WheelEvent) => {
      if (!e.isTrusted || (e.target as HTMLElement).closest('.excalidraw')) return;
      e.preventDefault(); e.stopPropagation();
      w.querySelector('canvas.interactive')?.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX: e.deltaX, deltaY: e.deltaY, deltaMode: e.deltaMode, clientX: e.clientX, clientY: e.clientY, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey }));
    };
    w.addEventListener('wheel', go, { passive: false });
    return () => w.removeEventListener('wheel', go);
  }, [edit]);

  return (
    <div className="editorwrap board edge" ref={wrap} data-nogrammar data-edit={edit ? '' : undefined}
      onDoubleClickCapture={(e) => { if (!edit && onCanvas(e.target) && api.current?.getAppState().activeTool.type === 'selection' && overCard(e.clientX, e.clientY)) { e.stopPropagation(); write({ x: e.clientX, y: e.clientY }); } }}
      onPointerDownCapture={(e) => { if (edit && !card.current?.contains(e.target as Node)) done(); }}
      onKeyDownCapture={(e) => { if (!edit && e.key === 'Enter' && !e.ctrlKey && !e.metaKey && wrap.current?.hasAttribute('data-card') && !(e.target as HTMLElement).closest('input, textarea')) { e.preventDefault(); e.stopPropagation(); write(); } }}
      onKeyDown={(e) => { if (edit && e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); done(); } }}>
      <div className="edge-dots" ref={dots} />
      <div className="edge-card" ref={card} style={{ visibility: 'hidden' }} inert={!edit}>{show && children}</div>
      <div className="edge-top">
        <Excalidraw
          key={path}
          excalidrawAPI={(a) => { const first = !api.current; api.current = a; if (first) tools.ready(); if (first) setTimeout(() => { if (!document.activeElement || document.activeElement === document.body || document.activeElement.closest('.f-view')) board()?.focus({ preventScroll: true }); }, 50); }} // never out of the name box
          initialData={initial}
          theme={theme}
          UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, toggleTheme: false, changeViewBackgroundColor: false } }}
          renderTopRightUI={() => tools.bar}
          onLinkOpen={tools.onLinkOpen as never}
          onChange={(els, s, files) => changed(els as unknown as El[], s, files)}
          onLibraryChange={saveLibrary as never}
        >
          <MainMenu>
            <MainMenu.DefaultItems.SaveAsImage />
            <MainMenu.DefaultItems.SearchMenu />
            <MainMenu.DefaultItems.Help />
            <MainMenu.DefaultItems.ClearCanvas />
          </MainMenu>
        </Excalidraw>
      </div>
      {tools.extra}
    </div>
  );
}
