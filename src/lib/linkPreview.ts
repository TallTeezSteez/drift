// Link preview on hover (Nov 30, 2026; `linkPreview`, on unless switched off; Settings > Editor). Obsidian calls it Page preview.
// Rest the mouse on a link to another page for a moment and a small card shows the start of that page (or, for [[Page#Heading]],
// that part). Click the card to open it. It goes when the pointer leaves the link and the card, on Escape, any key, scroll or a click.
// The startup bundle only carries `window.driftPeek` (App.tsx); peekHook.ts (in mdAssist's late chunk) loads this file on the first
// hover over a page link and hands over.
// The card's text comes from the page embed renderer (deepLinks.ts `body`): DOMPurify clean(), 200 kB cap, section cut, plain text
// for .txt / .ddoc, cached by path + modified time (or a hash of an open page's text), so a page is never read twice for it.
// Never takes the cursor: the card can't be focused and a press on it keeps the editor's focus.
import { EditorView } from '@codemirror/view';
import { body, makeHost, type DeepApi } from './deepLinks';
import { peekPlan, peekTarget, placeCard, wikiAt } from './peekParts';
import { getSettings } from './settings';
import './linkPreview.css';

export interface PeekApp { api: DeepApi; open(target: string, from: string): unknown }

/** Anything that can be a page link: Preview / reader links, the notes editor's [[links]], doc links, the reader's old links,
 *  rows in the "linked here" menu. */
export const PEEK = 'a.wikilink[data-target], a[data-wiki], .md-wikilink, .ProseMirror a[href^="drift:"], [data-peek]';
const WAIT = 450;
const LEAVE = 220;

interface Hit { key: unknown; at: number; target: string; path?: string; from: string; el: HTMLElement; side: boolean }

let get: () => PeekApp;
let card: HTMLDivElement | null = null;
let shown: Hit | null = null;
let waiting: Hit | null = null;
let showT = 0;
let hideT = 0;
let quiet: { x: number; y: number } | null = null; // after a key: nothing until the mouse really moves
let last = { x: 0, y: 0 };
let run = 0;
let loading: Hit | null = null; // the link whose card is being read right now (between the wait and the card showing)

const on = () => getSettings().linkPreview !== false;

/** The page a pane shows, for links written relative to it. */
function pagePath(el: Element, app: PeekApp): string {
  const art = el.closest<HTMLElement>('article[data-path]');
  if (art?.dataset.path) return art.dataset.path;
  const pane = el.closest('.panes > .pane');
  if (!pane) return '';
  const i = [...document.querySelectorAll('.panes > .pane')].indexOf(pane);
  const p = app.api.panes()[i];
  return p?.tabs.find((t) => t.id === p.active)?.path ?? '';
}

/** The link under the pointer, or null. */
function hitAt(t: Element, x: number): Hit | null {
  const el = t.closest<HTMLElement>(PEEK);
  if (!el) return null;
  const app = get();
  const from = pagePath(el, app);
  const deep = getSettings().deepLinks !== false;
  if (el.dataset.peek) return { key: el, at: 0, target: el.dataset.peek, path: el.dataset.peek, from, el, side: true };
  if (el.classList.contains('md-wikilink')) {
    // The notes editor: the [[link]] around this spot in the line (the mark can be split into pieces by other highlighting).
    const view = EditorView.findFromDOM(el.closest('.cm-editor') as HTMLElement);
    if (!view) return null;
    let pos: number;
    try { pos = view.posAtDOM(el); } catch { return null; }
    const line = view.state.doc.lineAt(pos);
    const near = view.posAtCoords({ x, y: el.getBoundingClientRect().top + 2 }) ?? pos;
    const w = wikiAt(line.text, Math.max(pos, Math.min(near, line.to)) - line.from, deep);
    const target = w && peekTarget(w.target);
    return target ? { key: view, at: line.from + w!.from, target, from, el, side: false } : null;
  }
  const raw = el.dataset.target ?? el.dataset.wiki ?? el.getAttribute('href');
  const target = peekTarget(raw);
  return target ? { key: el, at: 0, target: deep || el.dataset.target == null ? target : target.split('#')[0], from, el, side: false } : null;
}

const same = (a: Hit | null, b: Hit | null) => !!a && !!b && a.key === b.key && a.at === b.at;

function hide() {
  clearTimeout(showT); clearTimeout(hideT);
  waiting = null; shown = null; loading = null; run++;
  card?.remove();
}

function hideSoon() {
  clearTimeout(hideT);
  hideT = window.setTimeout(hide, LEAVE);
}

function mk<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

async function show(h: Hit) {
  const me = ++run;
  loading = h;
  const app = get();
  const hit = h.path ? { path: h.path, heading: '' } : app.api.find(h.target, h.from);
  const plan = peekPlan(h.target, hit?.path ?? null);
  const c = mk('div', 'peekcard');
  c.setAttribute('role', 'tooltip');
  const head = mk('div', 'peekhead');
  if (plan.folder) head.append(mk('div', 'peekcrumb', plan.folder));
  head.append(mk('div', 'peekname', hit?.heading ? `${plan.name} › ${hit.heading}` : plan.name));
  c.append(head);
  const inner = mk('div', 'peekbody preview');
  if (plan.show === 'missing') inner.append(mk('p', 'peeknote', 'Not made yet. Click the link to make it.'));
  else if (plan.show === 'kind') inner.append(mk('p', 'peeknote', plan.kind));
  else {
    const host = makeHost(h.from, app.api);
    let got = await body(host, hit!.path, hit!.heading, 15).catch(() => null);
    if (hit!.heading && !got) {
      inner.append(mk('p', 'peeknote', 'Couldn\'t find that heading. The page starts:'));
      got = await body(host, hit!.path, '', 15).catch(() => null);
    }
    if (me !== run) return;
    if (got?.html != null) {
      const box = document.createElement('div');
      box.innerHTML = got.html; // already cleaned by the renderer (DOMPurify)
      box.querySelectorAll('span.pgembed').forEach((s) => s.remove());
      inner.append(...box.childNodes);
    } else if (got?.blocks?.length) {
      for (const b of got.blocks) inner.append(mk(b.level ? `h${Math.min(6, b.level)}` as 'h1' : 'p', '', b.text));
    } else inner.append(mk('p', 'peeknote', 'Nothing written yet.'));
  }
  if (me !== run) return;
  if (!h.el.isConnected) { loading = null; return; }
  c.append(inner);
  // A press on the card keeps the editor's cursor; a click opens the page (a missing one asks to make it, like the link).
  c.addEventListener('mousedown', (e) => e.preventDefault());
  c.addEventListener('click', (e) => { e.preventDefault(); const t = h.path ?? h.target; const f = h.from; hide(); get().open(t, f); });
  c.addEventListener('pointerenter', () => clearTimeout(hideT));
  c.addEventListener('pointerleave', hideSoon);
  card?.remove();
  card = c;
  c.style.visibility = 'hidden';
  document.body.append(c);
  // In the browser preview the app size is a CSS zoom on <html>: work in the page's own px (the app's window zoom needs nothing).
  const z = Number(document.documentElement.style.zoom) || 1;
  const r = h.el.getBoundingClientRect();
  const a = { left: r.left / z, top: r.top / z, right: r.right / z, bottom: r.bottom / z };
  const p = placeCard(a, { w: c.offsetWidth, h: c.offsetHeight }, { w: window.innerWidth / z, h: window.innerHeight / z }, h.side);
  Object.assign(c.style, { left: `${p.left}px`, top: `${p.top}px`, maxHeight: `${p.h}px`, visibility: '' });
  if (p.above) c.dataset.above = '';
  shown = h;
  loading = null;
}

/** Drops a card that is still being read (the pointer has moved on), so it can't pop up late. */
function dropLoading() { if (loading) { loading = null; run++; } }

function over(e: PointerEvent) {
  if (e.pointerType !== 'mouse' || e.buttons || !on()) return;
  const t = e.target as Element;
  if (card?.contains(t)) return;
  if (quiet && Math.abs(e.clientX - quiet.x) + Math.abs(e.clientY - quiet.y) < 3) return;
  quiet = null;
  const h = typeof t.closest === 'function' ? hitAt(t, e.clientX) : null;
  if (loading && !same(h, loading)) dropLoading();
  if (same(h, shown)) { clearTimeout(hideT); return; }
  if (same(h, waiting) || (h && same(h, loading))) return;
  clearTimeout(showT);
  waiting = h;
  if (!h) { if (shown) hideSoon(); return; }
  showT = window.setTimeout(() => { waiting = null; if (shown) { card?.remove(); shown = null; } void show(h); }, WAIT);
}

function out(e: PointerEvent) {
  if (!shown && !waiting && !loading) return; // nothing to take down: no work at all (also when the setting is off)
  const to = e.relatedTarget as Element | null;
  if (to && (card?.contains(to) || (typeof to.closest === 'function' && same(hitAt(to, last.x), shown ?? waiting ?? loading)))) return;
  dropLoading();
  if (waiting) { clearTimeout(showT); waiting = null; }
  if (shown) hideSoon();
}

/** Called once by App.tsx's hook, with the hover that woke it. */
export function start(app: () => PeekApp, first: PointerEvent) {
  get = app;
  document.addEventListener('pointerover', over, true);
  document.addEventListener('pointerout', out, true);
  document.addEventListener('pointermove', (e) => { last = { x: e.clientX, y: e.clientY }; }, { capture: true, passive: true });
  document.addEventListener('pointerdown', (e) => { if (!card?.contains(e.target as Node)) hide(); }, true);
  window.addEventListener('keydown', (e) => {
    const had = !!shown;
    if (shown || waiting) hide();
    quiet = { ...last };
    if (had && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); }
  }, true);
  // Scrolling (or a wheel over a page that has nowhere to scroll) hides it; the card itself scrolls inside.
  const away = (e: Event) => { if (!card?.contains(e.target as Node)) hide(); };
  window.addEventListener('scroll', away, true);
  window.addEventListener('wheel', away, { capture: true, passive: true });
  window.addEventListener('blur', hide);
  last = { x: first.clientX, y: first.clientY };
  over(first);
}
