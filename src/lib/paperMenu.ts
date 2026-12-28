// The Paper menu's choices (loaded only when the Paper button is clicked, to keep startup small).
import type { Props } from './tags';
import type { PagePaper } from './paper';

export const PAGE_PAPERS: PagePaper[] = ['blank', 'lines', 'college', 'grid', 'dots'];
export const PAPER_LABEL: Record<PagePaper, string> = {
  blank: 'Blank', lines: 'Lined (wide ruled)', college: 'College ruled', grid: 'Grid (graph paper)', dots: 'Dot grid',
};

/** Sets the paper / handwriting on a page's properties (blank and off are simply left out of the file). */
export function withPaper(props: Props, paper: PagePaper, hand: boolean): Props {
  const p: Props = { ...props };
  if (paper === 'blank') delete p.paper; else p.paper = paper;
  if (hand) p.handwriting = true; else delete p.handwriting;
  return p;
}

/** Menu entries for the Paper button. `save` writes the new properties to the page. */
export function paperMenu(props: Props, paper: PagePaper, hand: boolean, save: (p: Props) => void, loadFont: () => void) {
  return [
    ...PAGE_PAPERS.map((pp) => ({ label: PAPER_LABEL[pp], hint: paper === pp ? '✓' : undefined, run: () => save(withPaper(props, pp, hand)) })),
    'sep' as const,
    { label: 'Handwriting font', hint: hand ? '✓' : undefined, run: () => { if (!hand) loadFont(); save(withPaper(props, paper, !hand)); } },
  ];
}
