// Page settings for docs: font, size, line spacing, first-line indent, margins.
export interface PageStyle {
  /** Font family name, e.g. 'Times New Roman'. Empty = the app's default. */
  font: string;
  /** Body text size in points. */
  size: number;
  /** Line spacing: 1 = single, 2 = double. */
  line: number;
  /** Indent the first line of every body paragraph by half an inch. */
  indent: boolean;
  /** Page margins in inches (all four sides, unless `sides` is set by dragging the rulers). */
  margin: number;
  /** Each side's margin in inches, set by the rulers. */
  sides?: Sides;
  /** Space after each paragraph, in points. */
  after: number;
  /** A designed page (from a designed template): shown on white paper in the app and printed in full color. */
  design?: Design;
  /** Paper size, landscape, header, footer and page number. Unchecked here: always read it through `sheetOf()` in sheet.ts. */
  sheet?: Partial<import('./sheet').Sheet>;
}

/** Look + color a designed template was made with. Shown in Page setup; turning it off goes back to a plain page. */
export interface Design { look: string; color: string }

export interface Sides { top: number; right: number; bottom: number; left: number }

/** The four margins, in inches. */
export function marginsOf(p: PageStyle): Sides {
  return p.sides ?? { top: p.margin, right: p.margin, bottom: p.margin, left: p.margin };
}

export const DEFAULT_PAGE: PageStyle = { font: '', size: 12, line: 1.15, indent: false, margin: 1, after: 8 };

export const LINE_CHOICES: [number, string][] = [[1, 'Single'], [1.15, '1.15'], [1.5, '1.5'], [2, 'Double']];

export function cleanPage(p: unknown): PageStyle {
  const o = (p && typeof p === 'object' ? p : {}) as Partial<PageStyle>;
  return {
    font: typeof o.font === 'string' ? o.font : DEFAULT_PAGE.font,
    size: typeof o.size === 'number' && o.size >= 6 && o.size <= 96 ? o.size : DEFAULT_PAGE.size,
    line: typeof o.line === 'number' && o.line >= 0.8 && o.line <= 3 ? o.line : DEFAULT_PAGE.line,
    indent: !!o.indent,
    margin: typeof o.margin === 'number' && o.margin >= 0.25 && o.margin <= 2.5 ? o.margin : DEFAULT_PAGE.margin,
    after: typeof o.after === 'number' && o.after >= 0 && o.after <= 48 ? o.after : DEFAULT_PAGE.after,
    ...(o.design && typeof o.design === 'object' && typeof o.design.look === 'string' && typeof o.design.color === 'string'
      ? { design: { look: o.design.look.slice(0, 40), color: o.design.color.slice(0, 40) } } : {}),
    ...(o.sides && (['top', 'right', 'bottom', 'left'] as const).every((k) => typeof o.sides![k] === 'number' && o.sides![k] >= 0 && o.sides![k] <= 4)
      ? { sides: { top: o.sides.top, right: o.sides.right, bottom: o.sides.bottom, left: o.sides.left } } : {}),
    ...(o.sheet && typeof o.sheet === 'object' ? { sheet: o.sheet } : {}),
  };
}

/** CSS variables for a page. Used by the editor and by printing. */
export function pageVars(p: PageStyle): Record<string, string> {
  return {
    '--pg-font': p.font ? `'${p.font}', var(--doc-font, serif)` : 'var(--doc-font, inherit)',
    '--pg-size': `${p.size}pt`,
    '--pg-line': String(p.line),
    '--pg-indent': p.indent ? '0.5in' : '0',
    '--pg-margin': `${p.margin}in`,
    '--pg-mt': `${marginsOf(p).top}in`,
    '--pg-mr': `${marginsOf(p).right}in`,
    '--pg-mb': `${marginsOf(p).bottom}in`,
    '--pg-ml': `${marginsOf(p).left}in`,
    '--pg-after': `${p.after}pt`,
  };
}

