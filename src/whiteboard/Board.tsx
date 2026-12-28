// Whiteboard: the real Excalidraw editor (MIT) as one Drift tab. Shapes, arrows that stick to shapes, text inside shapes,
// groups, align, layers, frames, shape libraries, hand-drawn or clean lines, pictures, PNG / SVG export.
// A board is a plain `.excalidraw` file in the notes folder (the same file excalidraw.com and Obsidian's Excalidraw plugin
// read). Loaded only when a board opens (lazy, from views/CanvasView.tsx).
//
// Nothing here reaches the network: fonts are served by the app itself (vite.config.ts copies them to /excalidraw/fonts),
// the library browser link and the "Excalidraw+" / social links are left out of the menu.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { Excalidraw, MainMenu, serializeAsJSON, serializeLibraryAsJSON } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import './board.css';
import { fs } from '../lib/fs';
import { isHvac } from './hvacIds';
import { useBoardTools } from './BoardBar';

/** Shapes saved to "My library" in any board (kept in the notes folder, so they travel with it). */
const LIB = '.drift/whiteboard-library.excalidrawlib';

export const mode = (): 'light' | 'dark' => (document.documentElement.dataset.mode === 'light' ? 'light' : 'dark');

/** Follows Drift's look (dark / light) while a board is open. */
export function useBoardTheme() {
  const [theme, setTheme] = useState(mode);
  useEffect(() => {
    const mo = new MutationObserver(() => setTheme(mode()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode'] });
    return () => mo.disconnect();
  }, []);
  return theme;
}
/** The library: The owner's own saved shapes, plus the HVAC wiring shapes (built fresh each time, so an improved part shows up
 *  without touching his file; his copy of them is skipped so nothing doubles). */
export function boardLibrary() {
  const mine = fs.readText(LIB).then((t) => ((JSON.parse(t).libraryItems ?? []) as { id?: unknown }[]).filter((i) => !isHvac(i.id))).catch(() => []);
  // The parts are measured as they are built, so their fonts have to be in first (or labels come out clipped).
  const fonts = new Promise((r) => setTimeout(r, 300)).then(() => Promise.all(['12px Nunito', '20px Excalifont'].map((f) => document.fonts.load(f, 'Aa1')))).catch(() => {});
  return Promise.all([mine, fonts.then(() => import('./hvac')).then((m) => m.hvacLibrary()).catch(() => [])]).then(([a, b]) => [...a, ...b]) as never;
}
export const saveLibrary = (items: readonly { id: string }[]) => { void fs.writeText(LIB, serializeLibraryAsJSON(items.filter((i) => !isHvac(i.id)) as never)).catch(() => {}); };

export default function Board({ docKey, text, onChange }: { docKey: string; text: string; onChange(text: string): void }) {
  const theme = useBoardTheme();
  const last = useRef(text);
  const timer = useRef(0);
  const cb = useRef(onChange);
  cb.current = onChange;
  const api = useRef<ExcalidrawImperativeAPI | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const tools = useBoardTools(() => api.current, wrap);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  // Read once per board. The fonts are fetched right away too: left alone, the handwriting font loads with the first word typed,
  // and that word is measured in a stand-in font and comes out clipped.
  // A file that isn't a board (or is empty) opens as an empty board; the file is only rewritten
  // once something is drawn.
  const initial = useMemo(() => {
    let j: { elements?: unknown; appState?: Record<string, unknown>; files?: unknown } = {};
    try { j = JSON.parse(text || '{}') ?? {}; } catch { /* empty board */ }
    return { elements: Array.isArray(j.elements) ? j.elements : [], appState: { ...(j.appState ?? {}), theme: mode(), defaultSidebarDockedPreference: true /* the library stays open while parts are dragged out of it */ }, files: j.files ?? {}, libraryItems: boardLibrary(), scrollToContent: !j.appState } as never;
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, [docKey]);

  return (
    <div className="editorwrap board" data-nogrammar ref={wrap}>
      <Excalidraw
        key={docKey}
        excalidrawAPI={(a) => { const first = !api.current; api.current = a; if (first) tools.ready(); }}
        renderTopRightUI={() => tools.bar}
        onLinkOpen={tools.onLinkOpen}
        initialData={initial}
        theme={theme}
        UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, toggleTheme: false } }}
        onChange={(elements, appState, files) => {
          // This fires on every pointer move. Write the file's text a moment after things settle, and only if it changed.
          if (timer.current) clearTimeout(timer.current);
          timer.current = window.setTimeout(() => {
            timer.current = 0;
            const next = serializeAsJSON(elements, appState, files, 'local');
            if (next !== last.current) { last.current = next; cb.current(next); }
          }, 350);
        }}
        onLibraryChange={saveLibrary}
      >
        <MainMenu>
          <MainMenu.DefaultItems.SaveAsImage />
          <MainMenu.DefaultItems.SearchMenu />
          <MainMenu.DefaultItems.Help />
          <MainMenu.DefaultItems.ClearCanvas />
          <MainMenu.Separator />
          <MainMenu.DefaultItems.ChangeCanvasBackground />
        </MainMenu>
      </Excalidraw>
      {tools.extra}
    </div>
  );
}
