// Design pieces for docs, used by the designed templates and the table / paragraph menus:
// - Paragraph and heading blocks: band (filled bar), box (soft card), rule (line under), caps (spaced capitals),
//   pill (small filled tag), kicker (small label above a title), quote (big pull quote). Colors in --bc / --bf / text color.
// - Table styles: grid (default), lines (rules between rows), striped, layout (no borders: sidebars, columns, headers).
// - Cell shading (background color) and vertical alignment.
// Everything is plain attributes in the HTML, so docs stay readable, print in color and export to Word.
import { Extension } from '@tiptap/core';

export type BlockKind = 'band' | 'box' | 'rule' | 'caps' | 'pill' | 'kicker' | 'quote' | 'center-rule';
export type TableStyle = 'grid' | 'lines' | 'striped' | 'layout';

export const BLOCK_CHOICES: [BlockKind | '', string][] = [
  ['', 'Plain'], ['band', 'Color band'], ['box', 'Shaded box'], ['rule', 'Line under'], ['caps', 'Spaced capitals'],
  ['pill', 'Pill tag'], ['kicker', 'Small label'], ['quote', 'Pull quote'], ['center-rule', 'Centered with lines'],
];
export const TABLE_STYLES: [TableStyle, string][] = [['grid', 'Grid'], ['lines', 'Lines between rows'], ['striped', 'Striped rows'], ['layout', 'No borders (layout)']];

/** Swatches for cells and blocks: print-safe colors that read well on white paper. */
export const DESIGN_SWATCHES = ['#1E3A5F', '#2563EB', '#0F766E', '#15803D', '#A16207', '#C2410C', '#9F1239', '#6D28D9', '#1F2937', '#64748B',
  '#E8EEF6', '#DBEAFE', '#CCFBF1', '#DCFCE7', '#FEF3C7', '#FFEDD5', '#FFE4E6', '#EDE9FE', '#F1F5F9', '#FFFFFF'];

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    docDesign: {
      setBlock: (kind: BlockKind | null, color?: string | null, fill?: string | null, text?: string | null) => ReturnType;
      setCellBg: (color: string | null) => ReturnType;
      setCellAlign: (v: 'top' | 'middle' | 'bottom') => ReturnType;
      setTableStyle: (style: TableStyle, color?: string | null) => ReturnType;
    };
  }
}

const ok = (c: unknown): string | null => (typeof c === 'string' && /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/i.test(c.trim()) ? c.trim() : null);

/** Reads a CSS custom property (like --bc) or a plain property from an element's inline style. */
function styleVal(el: HTMLElement, prop: string): string | null {
  const v = prop.startsWith('--') ? el.style.getPropertyValue(prop) : (el.style as any)[prop];
  return ok(v);
}

export const DocDesign = Extension.create({
  name: 'docDesign',
  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading'],
        attributes: {
          block: { default: null, parseHTML: (el) => el.getAttribute('data-block'), renderHTML: (a) => (a.block ? { 'data-block': a.block } : {}) },
          bc: { default: null, parseHTML: (el) => styleVal(el, '--bc'), renderHTML: (a) => (ok(a.bc) ? { style: `--bc: ${a.bc}` } : {}) },
          bf: { default: null, parseHTML: (el) => styleVal(el, '--bf'), renderHTML: (a) => (ok(a.bf) ? { style: `--bf: ${a.bf}` } : {}) },
          bt: { default: null, parseHTML: (el) => (el.getAttribute('data-block') ? styleVal(el, 'color') : null), renderHTML: (a) => (ok(a.bt) ? { style: `color: ${a.bt}` } : {}) },
        },
      },
      {
        types: ['table'],
        attributes: {
          tstyle: { default: null, parseHTML: (el) => el.getAttribute('data-tstyle'), renderHTML: (a) => (a.tstyle && a.tstyle !== 'grid' ? { 'data-tstyle': a.tstyle } : {}) },
          tc: { default: null, parseHTML: (el) => styleVal(el, '--tc'), renderHTML: (a) => (ok(a.tc) ? { style: `--tc: ${a.tc}` } : {}) },
        },
      },
      {
        types: ['tableCell', 'tableHeader'],
        attributes: {
          bg: {
            default: null,
            parseHTML: (el) => el.getAttribute('data-bg') ?? styleVal(el, 'backgroundColor'),
            renderHTML: (a) => (ok(a.bg) ? { 'data-bg': a.bg, style: `background-color: ${a.bg}` } : {}),
          },
          valign: {
            default: null,
            parseHTML: (el) => el.getAttribute('data-valign'),
            renderHTML: (a) => (a.valign ? { 'data-valign': a.valign, style: `vertical-align: ${a.valign}` } : {}),
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      setBlock: (kind, color, fill, text) => ({ commands, editor }) => {
        const type = editor.isActive('heading') ? 'heading' : 'paragraph';
        return commands.updateAttributes(type, { block: kind, bc: kind ? color ?? null : null, bf: kind ? fill ?? null : null, bt: kind ? text ?? null : null });
      },
      setCellBg: (color) => ({ commands }) => commands.setCellAttribute('bg', color),
      setCellAlign: (v) => ({ commands }) => commands.setCellAttribute('valign', v),
      setTableStyle: (style, color) => ({ commands }) => commands.updateAttributes('table', { tstyle: style === 'grid' ? null : style, ...(color !== undefined ? { tc: color } : {}) }),
    };
  },
});
