// Notebook paper for typed pages (.md): blank, lined, college ruled, grid or dot grid, and an optional
// handwriting font. Both are saved per page in the note's front matter ("paper: lined", "handwriting: true"),
// so they travel with the file and Obsidian just sees two properties.
import type { Props } from './tags';

export type PagePaper = 'blank' | 'lines' | 'college' | 'grid' | 'dots';
/** Property names Drift uses for this. Hidden from the Properties panel. */
export const PAPER_KEYS = ['paper', 'handwriting', 'also', 'icon', 'cover', 'locked']; // settings of the page itself, not shown as properties (also = the other folders it shows in; icon, cover, locked = page tools)

export function paperOf(props: Props): PagePaper {
  const v = props.paper;
  return v === 'lines' || v === 'college' || v === 'grid' || v === 'dots' ? v : 'blank';
}
export const handOf = (props: Props): boolean => props.handwriting === true;


let handLoad: Promise<unknown> | null = null;
/** Loads the handwriting font the first time a page needs it (kept out of the startup bundle). */
export function loadHandFont(): Promise<unknown> {
  return (handLoad ??= import('@fontsource/patrick-hand/400.css').catch(() => {}));
}

/** Class names for the page's editor ("paper paper-lines hand"). Starts loading the handwriting font when needed. */
export function paperClasses(props: Props): string {
  const paper = paperOf(props), hand = handOf(props);
  if (hand) void loadHandFont();
  return `${paper !== 'blank' ? ` paper paper-${paper}` : ''}${hand ? ' hand' : ''}`;
}
