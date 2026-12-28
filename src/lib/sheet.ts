// A doc's sheet: paper size, portrait / landscape, and what repeats on every page (header, footer, page number).
// Saved inside the doc's page settings as `page.sheet`. Everything that uses it goes through `sheetOf()`, which checks
// every value, because a .ddoc can come from someone else. Only late-loading parts import this file (the doc editor,
// print, Word export), so it adds nothing to startup.
import type { PageStyle } from './page';

export type Paper = 'letter' | 'legal' | 'tabloid' | 'a4' | 'a5';
export type Spot = 'left' | 'center' | 'right';
/** Where the page number goes: top or bottom + left / center / right. Empty = no page number. */
export type NumAt = '' | 'tl' | 'tc' | 'tr' | 'bl' | 'bc' | 'br';
export type NumStyle = '1' | 'page' | 'of' | 'pageof';

export interface Sheet {
  paper: Paper;
  landscape: boolean;
  /** Text at the top of every page, and which side it sits on. */
  head: string;
  headAt: Spot;
  /** Text at the bottom of every page. */
  foot: string;
  footAt: Spot;
  num: NumAt;
  numStyle: NumStyle;
  /** Nothing on page 1 (a title page). */
  skipFirst: boolean;
}

/** Name, width and height in inches (portrait). */
export const PAPERS: Record<Paper, [string, number, number]> = {
  letter: ['Letter (8.5 x 11 in)', 8.5, 11],
  legal: ['Legal (8.5 x 14 in)', 8.5, 14],
  tabloid: ['Tabloid (11 x 17 in)', 11, 17],
  a4: ['A4 (210 x 297 mm)', 210 / 25.4, 297 / 25.4],
  a5: ['A5 (148 x 210 mm)', 148 / 25.4, 210 / 25.4],
};
export const NUM_SPOTS: [NumAt, string][] = [['', 'None'], ['tl', 'Top left'], ['tc', 'Top center'], ['tr', 'Top right'], ['bl', 'Bottom left'], ['bc', 'Bottom center'], ['br', 'Bottom right']];
export const NUM_STYLES: [NumStyle, string][] = [['1', '1'], ['page', 'Page 1'], ['of', '1 of 5'], ['pageof', 'Page 1 of 5']];
export const SPOTS: Spot[] = ['left', 'center', 'right'];

export const DEFAULT_SHEET: Sheet = { paper: 'letter', landscape: false, head: '', headAt: 'left', foot: '', footAt: 'left', num: '', numStyle: '1', skipFirst: false };

const line = (v: unknown) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 120) : '');
const pick = <T extends string>(v: unknown, ok: readonly T[], or: T): T => (ok.includes(v as T) ? (v as T) : or);

/** The doc's sheet with every value checked. A doc that never set one gets Letter, portrait, nothing repeating. */
export function sheetOf(p?: PageStyle): Sheet {
  const o = (p?.sheet && typeof p.sheet === 'object' ? p.sheet : {}) as Record<string, unknown>;
  return {
    paper: pick(o.paper, Object.keys(PAPERS) as Paper[], 'letter'),
    landscape: o.landscape === true,
    head: line(o.head),
    headAt: pick(o.headAt, SPOTS, 'left'),
    foot: line(o.foot),
    footAt: pick(o.footAt, SPOTS, 'left'),
    num: pick(o.num, NUM_SPOTS.map((x) => x[0]), ''),
    numStyle: pick(o.numStyle, NUM_STYLES.map((x) => x[0]), '1'),
    skipFirst: o.skipFirst === true,
  };
}

/** Width and height in inches, turned for landscape. */
export function paperSize(s: Sheet): [number, number] {
  const [, w, h] = PAPERS[s.paper];
  return s.landscape ? [h, w] : [w, h];
}

/** True when something repeats on the pages. */
export const hasRuns = (s: Sheet) => !!(s.head.trim() || s.foot.trim() || s.num);

/** One slot's parts. `num` = a page number follows the text ("Taylor 1"). */
export interface Slot { text: string; num: boolean }
const none = (): Slot => ({ text: '', num: false });

/** What sits left, center and right at the top and at the bottom of every page. */
export function slots(s: Sheet): { top: [Slot, Slot, Slot]; bottom: [Slot, Slot, Slot] } {
  const top: [Slot, Slot, Slot] = [none(), none(), none()], bottom: [Slot, Slot, Slot] = [none(), none(), none()];
  if (s.head.trim()) top[SPOTS.indexOf(s.headAt)].text = s.head.trim();
  if (s.foot.trim()) bottom[SPOTS.indexOf(s.footAt)].text = s.foot.trim();
  if (s.num) (s.num[0] === 't' ? top : bottom)['lcr'.indexOf(s.num[1])].num = true;
  return { top, bottom };
}

/** The page number as words: "3", "Page 3", "3 of 9", "Page 3 of 9". */
export function numText(style: NumStyle, page: number, pages: number): string {
  return `${style === 'page' || style === 'pageof' ? 'Page ' : ''}${page}${style === 'of' || style === 'pageof' ? ` of ${pages}` : ''}`;
}

/** The finished words for one page: [left, center, right] at the top and at the bottom. All empty on a skipped first page. */
export function runs(s: Sheet, page: number, pages: number): { top: string[]; bottom: string[] } {
  const sl = slots(s);
  const say = (x: Slot) => (s.skipFirst && page === 1 ? '' : [x.text, x.num ? numText(s.numStyle, page, pages) : ''].filter(Boolean).join(' '));
  return { top: sl.top.map(say), bottom: sl.bottom.map(say) };
}

/** CSS variables for the editor: the page's width. */
export function sheetVars(s: Sheet): Record<string, string> {
  return { '--pg-w': `${paperSize(s)[0]}in` };
}
