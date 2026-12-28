// Present a page as slides (View > Present, the page toolbar's ··· menu, Ctrl+K "Present this page"; `slidesOn`).
// Loaded only when the owner presents. Every `---` line starts a new slide (no rules = each # and ## heading does);
// the page is drawn once by the same renderer as Preview and print (mdhtml.ts, DOMPurify `clean()`), then cut
// into slides, so callouts, tables, code, math, diagrams and embeds look like they do in Preview.
// Full screen like Focus mode; leaving puts the window, the cursor and the page's scroll back the way they were.
// Keys: → Space PageDown click = next, ← PageUp right-click = back, Home / End, a number + Enter, B black, O all slides, Esc leaves.
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { isTauri } from '../lib/fs';
import { isIOS } from '../lib/layout';
import { applyWindowGlass } from '../lib/system';
import { joinForRender, slideTitle, splitSlides } from '../lib/slideParts';
import { toast } from '../ui/store';
import './slides.css';

export interface Deck {
  path: string;
  /** The page's text (front matter already off). */
  text: string;
  /** Markdown -> clean HTML the way print does it (heading links as words, embeds filled in, pictures inside). */
  html(md: string): Promise<string>;
}

let showing = false;
const told = new Set<string>();

/** The rendered page cut at the slide marks: one box of nodes per slide, the first heading in each marked as its title. */
function cut(html: string): HTMLElement[] {
  const box = document.createElement('div');
  box.innerHTML = html;
  const out: HTMLElement[] = [];
  let cur = document.createElement('div');
  for (const n of [...box.childNodes]) {
    if (n instanceof Element && n.matches('div[data-slide-cut]')) { out.push(cur); cur = document.createElement('div'); } else cur.append(n);
  }
  out.push(cur);
  for (const s of out) s.querySelector('h1, h2, h3, h4, h5, h6')?.classList.add('slidetitle');
  return out;
}

/** Full screen in the app (the call Focus mode uses). Returns whether it already was, so leaving can put it back. */
async function fullScreen(on: boolean, was = false): Promise<boolean> {
  if (!isTauri || isIOS) return false;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    const w = getCurrentWindow();
    if (on) {
      const already = await w.isFullscreen();
      if (!already) await w.setFullscreen(true);
      return already;
    }
    if (!was) {
      await w.setFullscreen(false);
      await applyWindowGlass(document.documentElement.dataset.glass === 'on');
    }
  } catch { /* stays as it is */ }
  return was;
}

export async function present(deck: Deck): Promise<void> {
  if (showing) return;
  if (!/\.md$/i.test(deck.path)) { toast('Slides work on pages (.md). Open a page first.'); return; }
  showing = true;
  let slides: HTMLElement[], titles: string[];
  try {
    const split = splitSlides(deck.text);
    slides = cut(await deck.html(joinForRender(split.slides)));
    titles = slides.length === split.slides.length ? split.slides.map(slideTitle) : slides.map((s) => s.querySelector('.slidetitle')?.textContent?.trim() ?? '');
    if (split.by === 'headings' && !told.has(deck.path)) {
      told.add(deck.path);
      toast('No --- lines on this page, so each # and ## heading starts a slide.');
    }
  } catch {
    showing = false;
    toast("Couldn't show this page as slides.");
    return;
  }
  // What to put back afterwards: the cursor, and every scrolled spot in the app (the page keeps its place).
  const before = document.activeElement as HTMLElement | null;
  const scrolled = [...document.querySelectorAll<HTMLElement>('#root *')].filter((e) => e.scrollTop > 0 || e.scrollLeft > 0).map((e) => [e, e.scrollTop, e.scrollLeft] as const);
  const was = await fullScreen(true);
  const host = document.createElement('div');
  document.body.append(host);
  const flag = window as { driftPresenting?: boolean }; // App.tsx's keys and Focus's Esc step aside while this is true
  flag.driftPresenting = true;
  let left = false;
  // A crash while drawing leaves the slides the same way Esc does, so Present never gets stuck and full screen is put back.
  const root = createRoot(host, { onUncaughtError: () => { leave(); toast("The slides stopped because of a problem on this page."); } });
  const leave = () => {
    if (left) return;
    left = true;
    flag.driftPresenting = false;
    try { root.unmount(); } catch { /* already gone */ }
    host.remove();
    showing = false;
    const back = () => scrolled.forEach(([e, y, x]) => { if (e.isConnected) { e.scrollTop = y; e.scrollLeft = x; } });
    void fullScreen(false, was).then(() => { back(); setTimeout(back, 350); });
    back();
    // The cursor goes back where it was; from Ctrl+K that box is gone, so it goes into the open page instead.
    const to = before?.isConnected && before !== document.body ? before : document.querySelector<HTMLElement>('.pane.focused .cm-content, .pane.focused .preview');
    to?.focus?.({ preventScroll: true });
  };
  root.render(<Show slides={slides} titles={titles} onLeave={leave} />);
}

function Show({ slides, titles, onLeave }: { slides: HTMLElement[]; titles: string[]; onLeave(): void }) {
  const n = slides.length;
  const [at, setAt] = useState(0);
  const [black, setBlack] = useState(false);
  const [grid, setGrid] = useState(false);
  const [typed, setTyped] = useState('');
  const [bar, setBar] = useState(true);
  const me = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const go = (k: number) => { setAt(Math.max(0, Math.min(n - 1, k))); setBlack(false); };

  // Draw the slide (a copy of its nodes) and start it at the top.
  useEffect(() => {
    body.current?.replaceChildren(...[...slides[at].childNodes].map((c) => c.cloneNode(true)));
    if (page.current) page.current.scrollTop = 0;
  }, [at, slides]);

  // Take the keyboard from the page underneath, so nothing typed lands in it.
  useEffect(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    me.current?.focus({ preventScroll: true });
  }, []);

  // The button strip shows while the mouse moves, then hides (so does the pointer).
  useEffect(() => {
    let t = 0;
    const show = () => { setBar(true); clearTimeout(t); t = window.setTimeout(() => setBar(false), 2500); };
    show();
    window.addEventListener('mousemove', show);
    return () => { clearTimeout(t); window.removeEventListener('mousemove', show); };
  }, []);

  // Keys. Every key stops here while presenting: the app's shortcuts and the page underneath never see them.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      e.preventDefault();
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key;
      if (/^[0-9]$/.test(key)) { setTyped((x) => (x + key).replace(/^0+/, '').slice(0, 4)); return; }
      if (key === 'Backspace' && typed) { setTyped(typed.slice(0, -1)); return; }
      if (key === 'Enter' && typed) { go(Number(typed) - 1); setTyped(''); setGrid(false); return; }
      if (key === 'Escape') {
        if (typed) setTyped(''); else if (grid) setGrid(false); else if (black) setBlack(false); else onLeave();
        return;
      }
      setTyped('');
      const low = key.toLowerCase();
      if (low === 'b' || key === '.') { setBlack((b) => !b); return; }
      if (low === 'o') { setGrid((g) => !g); setBlack(false); return; }
      if (['ArrowRight', ' ', 'PageDown', 'n'].includes(key) || (key === 'Enter' && !grid)) go(at + 1);
      else if (['ArrowLeft', 'PageUp', 'p', 'Backspace'].includes(key)) go(at - 1);
      else if (key === 'Home') go(0);
      else if (key === 'End') go(n - 1);
      else if (key === 'Enter') setGrid(false);
      else if ((key === 'ArrowDown' || key === 'ArrowUp') && grid) go(at + (key === 'ArrowDown' ? 1 : -1));
      else if (key === 'ArrowDown' || key === 'ArrowUp') page.current?.scrollBy({ top: (key === 'ArrowDown' ? 1 : -1) * page.current.clientHeight * 0.2 });
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  });

  const click = (e: React.MouseEvent) => {
    e.stopPropagation();
    const el = e.target as HTMLElement;
    if (el.closest('.slbar, summary')) return; // buttons, and foldable parts open in place
    e.preventDefault(); // a link on a slide never takes the window somewhere else
    if (black) setBlack(false); else go(at + 1);
  };
  const back = (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); if (!grid) go(at - 1); };
  const print = async (pdf: boolean) => {
    if (pdf) toast('In the print box, pick "Microsoft Print to PDF" (on a Mac: PDF, bottom left) to save the slides as a PDF.');
    (await import('../ui/Print')).printSlides(slides.map((s) => s.innerHTML));
  };
  const btn = (label: string, title: string, fn: () => void) => <button className="btn" title={title} onClick={fn}>{label}</button>;

  return (
    <div ref={me} className={`slides${bar ? '' : ' idle'}`} tabIndex={-1} role="dialog" aria-label="Slides" onClick={click} onContextMenu={back} onMouseDown={(e) => e.stopPropagation()}>
      <div ref={page} className="slide"><div ref={body} className="slidebody preview" /></div>
      {grid && (
        <div className="slgrid" onClick={(e) => e.stopPropagation()}>
          {slides.map((s, k) => (
            <button key={k} className={`slthumb${k === at ? ' on' : ''}`} onClick={() => { go(k); setGrid(false); }}>
              <div className="slmini"><div className="slide"><div className="slidebody preview" ref={(el) => { if (el && !el.firstChild) el.append(...[...s.childNodes].map((c) => c.cloneNode(true))); }} /></div></div>
              <span>{k + 1}. {titles[k] || `Slide ${k + 1}`}</span>
            </button>
          ))}
        </div>
      )}
      {black && <div className="slblack" />}
      <div className={`slbar${bar && !black ? ' on' : ''}`}>
        {btn(grid ? 'Back to the slide' : 'All slides', 'All slides (O)', () => setGrid((g) => !g))}
        {btn('Print slides', 'One slide on each page, landscape', () => void print(false))}
        {btn('Save as PDF', 'One slide on each page, landscape', () => void print(true))}
        {btn('Exit', 'Leave the slides (Esc)', onLeave)}
      </div>
      {!black && <div className="slcount">{typed ? `Go to ${typed}` : `${at + 1} / ${n}`}</div>}
    </div>
  );
}
