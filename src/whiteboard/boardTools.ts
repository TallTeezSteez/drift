// Board tools on top of Excalidraw (Dec 21, 2026, the owner's ask: "draw storyboards and mind maps really efficiently"):
//   - Mind map: an idea box in the middle; Tab = a new idea branching off the picked one, Ctrl+Enter = one more next to it.
//   - Storyboard: numbered 16:9 frames ("Shot 1"...) with a notes box under each.
//   - Page card: a page from the notes folder as a card that opens it; its words are read again each time the board opens.
//   - Present: the board's frames one by one, full screen (frameOrder in boardParts.ts).
// Every shape made here is a normal Excalidraw shape (customData marks what it is), so the file stays a plain .excalidraw board.
import { convertToExcalidrawElements, CaptureUpdateAction } from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { NODE, childSpot, rootSpot, storyboard, cardText, type Box } from './boardParts';

type El = ReturnType<ExcalidrawImperativeAPI['getSceneElements']>[number];
type Any = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Colors for new shapes come from the look Drift is in (the theme's own variables), so nothing is a hand-picked color. */
const tone = (v: string, alt: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || alt;
const live = (api: ExcalidrawImperativeAPI) => api.getSceneElements().filter((e) => !e.isDeleted);
const picked = (api: ExcalidrawImperativeAPI): El[] => { const ids = api.getAppState().selectedElementIds; return live(api).filter((e) => ids[e.id]); };
const bump = (e: El, patch: Any): El => ({ ...e, ...patch, version: e.version + 1, versionNonce: Math.floor(Math.random() * 2 ** 31), updated: Date.now() } as El);
const center = (api: ExcalidrawImperativeAPI) => {
  const a = api.getAppState();
  return { x: -a.scrollX + a.width / 2 / a.zoom.value, y: -a.scrollY + a.height / 2 / a.zoom.value };
};
function put(api: ExcalidrawImperativeAPI, add: El[], change: El[] = [], select: string[] = []) {
  const changed = new Map(change.map((e) => [e.id, e]));
  const elements = [...api.getSceneElements().map((e) => changed.get(e.id) ?? e), ...add];
  api.updateScene({ elements, appState: select.length ? { selectedElementIds: Object.fromEntries(select.map((id) => [id, true])) } as never : undefined, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
}

/** A mind-map idea is a rounded box with words, marked customData.mind. */
const isIdea = (e: El | undefined): e is El => !!e && !e.isDeleted && (e as Any).customData?.mind === true;
function ideaBox(x: number, y: number, text: string, parent: string | null, root = false): El[] {
  return convertToExcalidrawElements([{
    type: 'rectangle', x, y, width: NODE.width, height: NODE.height, roundness: { type: 3 },
    strokeColor: tone(root ? '--accent' : '--muted', '#888'), backgroundColor: root ? tone('--accent-soft', 'transparent') : 'transparent', fillStyle: 'solid', strokeWidth: root ? 2 : 1,
    customData: { mind: true, parent }, label: { text, fontSize: root ? 22 : 18, strokeColor: tone('--ink', '#ddd') },
  } as never]) as unknown as El[];
}
/** A curved line from one idea to another that stays stuck to both when they move. */
function branch(from: El, to: El): { arrow: El; from: El; to: El } {
  const sx = from.x + from.width, sy = from.y + from.height / 2, ex = to.x, ey = to.y + to.height / 2;
  const [a] = convertToExcalidrawElements([{ type: 'arrow', x: sx, y: sy, points: [[0, 0], [ex - sx, ey - sy]], endArrowhead: null, strokeColor: tone('--muted', '#888'), roundness: { type: 2 }, customData: { mindLine: true } } as never]) as unknown as El[];
  const arrow = { ...a, startBinding: { elementId: from.id, focus: 0, gap: 4 }, endBinding: { elementId: to.id, focus: 0, gap: 4 } } as El;
  const add = (e: El) => bump(e, { boundElements: [...(e.boundElements ?? []), { id: arrow.id, type: 'arrow' }] });
  return { arrow, from: add(from), to: add(to) };
}

/** Toolbar: a new mind map in the middle of the view. */
export function newMindMap(api: ExcalidrawImperativeAPI) {
  const at = rootSpot(center(api));
  const els = ideaBox(at.x, at.y, 'Main idea', null, true);
  put(api, els, [], [els[0].id]);
}

/** Tab on an idea: a new branch off it. Ctrl+Enter: a new idea beside it (same parent). False = not on an idea (key left alone). */
export function addIdea(api: ExcalidrawImperativeAPI, how: 'child' | 'sibling'): boolean {
  const sel = picked(api);
  // A box's words can be picked instead of the box: go to the box.
  const all = live(api);
  const box = sel.map((e) => (e.type === 'text' && (e as Any).containerId ? all.find((x) => x.id === (e as Any).containerId) : e)).find(isIdea);
  if (!box || sel.length > 2) return false;
  const parentId = how === 'child' ? box.id : ((box as Any).customData?.parent as string | null);
  const parent = parentId ? all.find((e) => e.id === parentId) : null;
  if (how === 'sibling' && !parent) return addIdea(api, 'child'); // the main idea has no parent: branch off it
  const p = parent ?? box;
  const kids = all.filter((e) => isIdea(e) && (e as Any).customData?.parent === p.id) as Box[];
  const at = childSpot(p as Box, kids);
  const els = ideaBox(at.x, at.y, 'New idea', p.id);
  const line = branch(p, els[0]);
  put(api, [line.to, els[1], line.arrow], [line.from], [els[0].id]);
  return true;
}

/** Toolbar: a storyboard of `count` numbered frames with a notes box under each, to the right of what is on the board. */
export function newStoryboard(api: ExcalidrawImperativeAPI, count: number) {
  const all = live(api);
  const right = all.length ? Math.max(...all.map((e) => e.x + e.width)) + 120 : center(api).x - 760;
  const top = all.length ? Math.min(...all.map((e) => e.y)) : center(api).y - 300;
  const sk: Any[] = [];
  for (const p of storyboard(count, { x: Math.round(right), y: Math.round(top) })) {
    sk.push({ type: 'frame', ...p.frame, name: `Shot ${p.n}`, children: [] });
    sk.push({ type: 'rectangle', ...p.note, roundness: { type: 3 }, strokeColor: tone('--muted', '#888'), strokeStyle: 'dashed', customData: { storyNote: p.n },
      label: { text: `Shot ${p.n}: what happens`, fontSize: 16, strokeColor: tone('--ink', '#ddd'), textAlign: 'left', verticalAlign: 'top' } });
  }
  const els = convertToExcalidrawElements(sk as never) as unknown as El[];
  put(api, els);
  api.scrollToContent(els, { fitToViewport: true, animate: true, viewportZoomFactor: 0.9 });
}

/** A page card: the page's name and first lines in a box; clicking its link opens the page. */
export function addPageCard(api: ExcalidrawImperativeAPI, path: string, name: string, md: string) {
  const at = center(api);
  const [box, text] = convertToExcalidrawElements([{
    type: 'rectangle', x: Math.round(at.x - 170), y: Math.round(at.y - 110), width: 340, height: 220, roundness: { type: 3 },
    strokeColor: tone('--muted', '#888'), backgroundColor: tone('--panel', 'transparent'), fillStyle: 'solid', link: `drift:${encodeURI(path)}`, customData: { driftPage: path },
    label: { text: cardText(name, md), fontSize: 16, strokeColor: tone('--ink', '#ddd'), textAlign: 'left', verticalAlign: 'top' },
  } as never]) as unknown as El[];
  put(api, [box, text], [], [box.id]);
}

/** When a board opens: page cards get the page's words as they are now. `read` = null when the page is gone (the card is left alone). */
export async function refreshCards(api: ExcalidrawImperativeAPI, read: (path: string) => Promise<{ name: string; md: string } | null>) {
  const all = live(api);
  const change: El[] = [];
  for (const box of all.filter((e) => (e as Any).customData?.driftPage)) {
    const t = all.find((e) => e.type === 'text' && (e as Any).containerId === box.id);
    const page = await read((box as Any).customData.driftPage).catch(() => null);
    if (!t || !page) continue;
    const words = cardText(page.name, page.md);
    if ((t as Any).originalText !== words) change.push(bump(t, { text: words, originalText: words }));
  }
  if (change.length) api.updateScene({ elements: api.getSceneElements().map((e) => change.find((c) => c.id === e.id) ?? e), captureUpdate: CaptureUpdateAction.NEVER });
}

/** The frames on a board, for Present. */
export const framesOf = (api: ExcalidrawImperativeAPI) => live(api).filter((e) => e.type === 'frame') as (El & { name: string | null })[];
