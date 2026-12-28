// Designed templates: one content outline per template, drawn in any of six looks and four colors each.
// Looks follow the layouts that work in real résumé / document design (color header band, shaded sidebar,
// classic serif with rules, airy minimal, elegant centered serif, soft rounded cards) and Hallmark's rules:
// one accent color, a real type pairing, varied structure. Everything is plain doc HTML (docDesign.ts), so the
// result stays editable, prints in color and exports to Word. Loaded only with the template picker.
import type { PageStyle } from './page';

// ---- Colors ----------------------------------------------------------------------------------------------------
export interface Palette { id: string; name: string; a: string; d: string; s: string }
export const PALETTES: Record<string, Palette> = {
  navy: { id: 'navy', name: 'Navy', a: '#2563EB', d: '#1E3A5F', s: '#E8EEF6' },
  teal: { id: 'teal', name: 'Teal', a: '#0F766E', d: '#134E4A', s: '#E3F2EF' },
  wine: { id: 'wine', name: 'Wine', a: '#9F1239', d: '#4C0519', s: '#FBEAEF' },
  forest: { id: 'forest', name: 'Forest', a: '#4D7C0F', d: '#1F3A0B', s: '#EEF3E2' },
  plum: { id: 'plum', name: 'Plum', a: '#6D28D9', d: '#2E1065', s: '#F0EBFB' },
  gold: { id: 'gold', name: 'Gold', a: '#A16207', d: '#422006', s: '#FBF3E0' },
  slate: { id: 'slate', name: 'Slate', a: '#475569', d: '#0F172A', s: '#EEF1F5' },
  coral: { id: 'coral', name: 'Coral', a: '#C2410C', d: '#431407', s: '#FDEEE6' },
};

// ---- Looks -----------------------------------------------------------------------------------------------------
export type LookId = 'modern' | 'classic' | 'minimal' | 'bold' | 'elegant' | 'fresh';
export interface Look { id: LookId; name: string; blurb: string; palettes: string[]; head: string; body: string; size: number; line: number; after: number; margin: number }
export const LOOKS: Look[] = [
  { id: 'modern', name: 'Modern', blurb: 'Color header band, clean sans, accent lines.', palettes: ['navy', 'teal', 'coral', 'plum'], head: 'Inter', body: 'Inter', size: 10.5, line: 1.3, after: 5, margin: 0.6 },
  { id: 'classic', name: 'Classic', blurb: 'Serif, centered name, thin rules. Timeless.', palettes: ['navy', 'wine', 'forest', 'gold'], head: 'Source Serif 4', body: 'Source Serif 4', size: 11, line: 1.3, after: 5, margin: 0.8 },
  { id: 'minimal', name: 'Minimal', blurb: 'Lots of white space, quiet gray labels.', palettes: ['slate', 'navy', 'teal', 'wine'], head: 'Inter', body: 'Inter', size: 10.5, line: 1.4, after: 6, margin: 0.9 },
  { id: 'bold', name: 'Bold', blurb: 'Dark sidebar or band, big headline type.', palettes: ['teal', 'coral', 'navy', 'gold'], head: 'Oswald', body: 'Inter', size: 10.5, line: 1.3, after: 5, margin: 0.5 },
  { id: 'elegant', name: 'Elegant', blurb: 'Playfair headings, centered, fine ornaments.', palettes: ['gold', 'wine', 'forest', 'slate'], head: 'Playfair Display', body: 'Lora', size: 10.5, line: 1.4, after: 6, margin: 0.85 },
  { id: 'fresh', name: 'Fresh', blurb: 'Soft color cards, rounded tags, friendly type.', palettes: ['teal', 'coral', 'plum', 'forest'], head: 'Nunito', body: 'Nunito', size: 11, line: 1.35, after: 6, margin: 0.6 },
];
export const lookById = (id: string) => LOOKS.find((l) => l.id === id) ?? LOOKS[0];

// ---- Content outline -------------------------------------------------------------------------------------------
/** One block of a template. Tuples keep the library short. */
export type Part =
  | ['h', string]
  | ['p', string] | ['muted', string] | ['center', string]
  | ['ul', string[]] | ['ol', string[]] | ['todo', string[]]
  | ['kv', [string, string][]]
  | ['table', string[], string[][]]
  | ['note', string, string?]
  | ['tags', string[]]
  | ['sign', string[]]
  | ['quote', string]
  | ['big', string, string]
  | ['cols', Part[], Part[]]
  | ['item', string, string, string?]
  | ['gap'] | ['break'] | ['html', string];

export type Group = 'Work' | 'Trade' | 'Plan' | 'Home' | 'School' | 'Writing' | 'Creative';
export interface DesignSpec {
  id: string; name: string; group: Group; desc: string;
  title: string; subtitle?: string; kicker?: string; meta?: string[];
  /** Sidebar content (resumes and one-pagers). Bold puts it in a dark sidebar; Modern / Fresh in a side column. */
  side?: Part[];
  body: Part[];
  /** poster = centered, big title (flyers, cards, certificates). */
  feel?: 'doc' | 'poster';
  /** Look to show first. */
  look?: LookId;
}

// ---- HTML helpers ----------------------------------------------------------------------------------------------
const esc = (t: string) => t; // template text is ours; it may hold <strong>/<em>
interface SpanOpt { color?: string; font?: string; size?: number; bold?: boolean; italic?: boolean }
function S(t: string, o: SpanOpt = {}): string {
  const st = [o.font ? `font-family: '${o.font}'` : '', o.color ? `color: ${o.color}` : '', o.size ? `font-size: ${o.size}pt` : ''].filter(Boolean).join('; ');
  let x = st ? `<span style="${st}">${esc(t)}</span>` : esc(t);
  if (o.bold) x = `<strong>${x}</strong>`;
  if (o.italic) x = `<em>${x}</em>`;
  return x;
}
interface BlockOpt { block?: string; bc?: string; bf?: string; bt?: string; align?: 'center' | 'right' }
function blockAttrs(o: BlockOpt): string {
  const st = [o.bc ? `--bc: ${o.bc}` : '', o.bf ? `--bf: ${o.bf}` : '', o.bt ? `color: ${o.bt}` : '', o.align ? `text-align: ${o.align}` : ''].filter(Boolean).join('; ');
  return `${o.block ? ` data-block="${o.block}"` : ''}${st ? ` style="${st}"` : ''}`;
}
const P = (t: string, o: BlockOpt = {}) => `<p data-pstyle="noindent"${blockAttrs(o)}>${t}</p>`;
const H = (lvl: number, t: string, o: BlockOpt = {}) => `<h${lvl}${blockAttrs(o)}>${t}</h${lvl}>`;
const li = (items: string[]) => items.map((i) => `<li><p>${i}</p></li>`).join('');
interface Cell { html: string; bg?: string; valign?: 'middle'; th?: boolean }
/** A table. widths in px (content width), style = docDesign table style. */
function T(rows: Cell[][], style: string, opt: { tc?: string; widths?: number[] } = {}): string {
  const w = opt.widths;
  const col = w ? `<colgroup>${w.map((x) => `<col style="width: ${x}px">`).join('')}</colgroup>` : '';
  const body = rows.map((r) => `<tr>${r.map((c, i) => {
    const tag = c.th ? 'th' : 'td';
    const attrs = [w ? ` colwidth="${w[i]}"` : '', c.bg ? ` data-bg="${c.bg}" style="background-color: ${c.bg}${c.valign ? `; vertical-align: ${c.valign}` : ''}"` : c.valign ? ` style="vertical-align: ${c.valign}"` : '', c.valign ? ` data-valign="${c.valign}"` : ''].join('');
    return `<${tag}${attrs}>${c.html || '<p></p>'}</${tag}>`;
  }).join('')}</tr>`).join('');
  return `<table data-tstyle="${style}"${opt.tc ? ` style="--tc: ${opt.tc}"` : ''}>${col}<tbody>${body}</tbody></table>`;
}

// ---- Drawing a template in a look -----------------------------------------------------------------------------
const INK = '#1F2937';
const MUTED = '#6B7280';
const SIDEBAR = '#1F2937';

interface Ctx { look: Look; pal: Palette; width: number; light?: boolean; poster: boolean }

function tableStyle(c: Ctx): { style: string; tc: string } {
  switch (c.look.id) {
    case 'bold': return { style: 'striped', tc: c.pal.d };
    case 'fresh': return { style: 'striped', tc: c.pal.a };
    case 'classic': return { style: 'lines', tc: c.pal.d };
    case 'minimal': return { style: 'lines', tc: '#64748B' };
    default: return { style: 'lines', tc: c.pal.a };
  }
}

function section(t: string, c: Ctx): string {
  const { pal, look } = c;
  const head = (x: string, o: SpanOpt = {}) => S(x, { font: look.head, ...o });
  if (c.light) return H(3, head(t, { color: '#FFFFFF', size: 10.5 }), { block: 'kicker', bc: '#CBD5E1' });
  switch (look.id) {
    case 'modern': return H(2, head(t, { color: pal.d, size: 13 }), { block: 'rule', bc: pal.a });
    case 'classic': return H(3, head(t, { size: 11.5 }), { block: 'caps', bc: pal.a, ...(c.poster ? { align: 'center' as const } : {}) });
    case 'minimal': return H(3, head(t, { size: 10 }), { block: 'kicker', bc: '#64748B' });
    case 'bold': return H(2, head(t.toUpperCase(), { size: 13 }), { block: 'band', bf: pal.d, bt: '#FFFFFF' });
    case 'elegant': return H(2, head(t, { size: 14, italic: false }), { block: 'center-rule', bc: pal.a });
    case 'fresh': return H(3, head(t, { size: 11 }), { block: 'pill', bc: pal.a, bf: pal.s });
  }
}

function part(p: Part, c: Ctx): string {
  const { pal, look } = c;
  const txt = c.light ? '#E5E7EB' : undefined;
  const ts = tableStyle(c);
  const center = c.poster ? { align: 'center' as const } : {};
  switch (p[0]) {
    case 'h': return section(p[1], c);
    case 'p': return P(txt ? S(p[1], { color: txt }) : p[1], center);
    case 'muted': return P(S(p[1], { color: c.light ? '#CBD5E1' : MUTED, size: look.size - 1 }), center);
    case 'center': return P(p[1], { align: 'center' });
    case 'ul': // On a dark sidebar list bullets would be dark, so use light paragraphs with a colored marker instead.
      if (c.light) return p[1].map((x) => P(`${S('▸', { color: pal.s })}  ${S(x, { color: txt })}`)).join('');
      return `<ul>${li(p[1])}</ul>`;
    case 'ol': return `<ol>${li(p[1])}</ol>`;
    case 'todo': return `<ul data-type="taskList">${p[1].map((i) => `<li data-type="taskItem" data-checked="false"><p>${i}</p></li>`).join('')}</ul>`;
    case 'kv': return T(p[1].map(([k, v]) => [{ html: `<p>${S(k, { bold: true, color: c.light ? '#fff' : pal.d })}</p>`, th: !c.light && ts.style !== 'striped' }, { html: `<p>${txt ? S(v, { color: txt }) : v}</p>` }]),
      c.light ? 'layout' : 'lines', { tc: ts.tc, widths: [Math.round(c.width * 0.34), c.width - Math.round(c.width * 0.34)] });
    case 'table': return T([p[1].map((x) => ({ html: `<p>${x}</p>`, th: true })), ...p[2].map((r) => r.map((x) => ({ html: `<p>${x}</p>` })))], ts.style, { tc: ts.tc });
    case 'note': return P(`${p[2] ? `${S(p[2], { bold: true, color: pal.a })}  ` : ''}${p[1]}`, { block: 'box', bc: pal.a, bf: pal.s });
    case 'tags': {
      if (c.light) return P(p[1].map((x) => S(x, { color: '#fff' })).join(S('  ·  ', { color: pal.s })));
      return P(p[1].join('   ·   '), { block: 'pill', bc: look.id === 'minimal' ? '#334155' : pal.d, bf: pal.s, ...center });
    }
    case 'sign': return T([p[1].map((l) => ({ html: `<p>&nbsp;</p><p data-block="rule" style="--bc: ${INK}">&nbsp;</p><p>${S(l, { color: MUTED, size: 9 })}</p>` }))], 'layout');
    case 'quote': return P(S(p[1], { font: look.head === 'Inter' || look.head === 'Nunito' ? undefined : look.head }), { block: 'quote', bc: pal.a });
    case 'big': return T([[{ html: `<p>${S(p[2], { color: c.light ? '#CBD5E1' : MUTED, size: 9 })}</p><p>${S(p[1], { font: look.head, size: 22, bold: true, color: c.light ? '#fff' : pal.d })}</p>`, bg: c.light ? undefined : pal.s }]], 'layout');
    case 'item': {
      const left = `<p>${S(p[1], { bold: true, color: c.light ? '#fff' : INK })}</p>${p[3] ? `<p>${S(p[3], { color: c.light ? '#CBD5E1' : MUTED, italic: look.id === 'classic' || look.id === 'elegant' })}</p>` : ''}`;
      const right = `<p style="text-align: right">${S(p[2], { color: c.light ? pal.s : pal.a, size: look.size - 1.5, bold: look.id !== 'classic' })}</p>`;
      const lw = Math.round(c.width * 0.72);
      return T([[{ html: left }, { html: right }]], 'layout', { widths: [lw, c.width - lw] });
    }
    case 'cols': {
      const half = Math.round(c.width / 2);
      const inner = { ...c, width: half - 14 };
      return T([[{ html: p[1].map((x) => part(x, inner)).join('') }, { html: p[2].map((x) => part(x, inner)).join('') }]], 'layout', { widths: [half, c.width - half] });
    }
    case 'gap': return '<p></p>';
    case 'break': return '<div data-type="page-break"></div>';
    case 'html': return p[1];
  }
}

function header(sp: DesignSpec, c: Ctx): string {
  const { pal, look } = c;
  const poster = c.poster;
  const titleSize = poster ? (look.id === 'bold' ? 46 : 36) : look.id === 'bold' ? 30 : look.id === 'minimal' ? 28 : 26;
  const meta = sp.meta?.length ? sp.meta.join('   ·   ') : '';
  const center = poster ? { align: 'center' as const } : {};
  switch (look.id) {
    case 'modern': {
      const inner = [
        sp.kicker ? P(S(sp.kicker, { color: pal.s }), { block: 'kicker', bc: pal.s, ...center }) : '',
        H(1, S(sp.title, { font: look.head, color: '#FFFFFF', size: titleSize, bold: true }), center),
        sp.subtitle ? P(S(sp.subtitle, { color: pal.s, size: 12 }), center) : '',
        meta ? P(S(meta, { color: '#FFFFFF', size: 9.5 }), center) : '',
      ].join('');
      return T([[{ html: inner, bg: pal.d, valign: 'middle' }]], 'layout') + (poster ? '<p></p>' : '');
    }
    case 'classic': {
      const al = { align: 'center' as const };
      return [
        sp.kicker ? P(S(sp.kicker, { size: 9 }), { block: 'caps', bc: pal.a, ...al }) : '',
        H(1, S(sp.title, { font: look.head, size: titleSize, color: pal.d }), { block: 'caps', bc: pal.d, ...al }),
        sp.subtitle ? P(S(sp.subtitle, { italic: true, size: 12, color: '#374151' }), al) : '',
        P(S(meta || '&nbsp;', { size: 9.5, color: MUTED }), { block: 'rule', bc: pal.a, ...al }),
      ].join('');
    }
    case 'minimal':
      return [
        sp.kicker ? P(S(sp.kicker), { block: 'kicker', bc: '#94A3B8', ...center }) : '',
        H(1, S(sp.title, { font: look.head, size: titleSize, color: '#0F172A' }), center),
        sp.subtitle ? P(S(sp.subtitle, { color: '#475569', size: 12 }), center) : '',
        meta ? P(S(meta, { color: '#94A3B8', size: 9.5 }), center) : '',
        P('&nbsp;', { block: 'rule', bc: '#E2E8F0' }),
      ].join('');
    case 'bold':
      return [
        H(1, S(sp.title.toUpperCase(), { font: look.head, size: titleSize, color: '#FFFFFF' }), { block: 'band', bf: pal.d, ...center }),
        sp.subtitle ? P(S(sp.subtitle.toUpperCase(), { font: look.head, size: 12 }), { block: 'pill', bc: '#FFFFFF', bf: pal.a, ...center }) : '',
        sp.kicker ? P(S(sp.kicker, { color: pal.a }), { block: 'kicker', bc: pal.a, ...center }) : '',
        meta ? P(S(meta, { color: MUTED, size: 9.5 }), center) : '',
      ].join('');
    case 'elegant': {
      const al = { align: 'center' as const };
      return [
        P(S(sp.kicker ?? '✦', { size: sp.kicker ? 9 : 14 }), { block: sp.kicker ? 'kicker' : undefined, bc: pal.a, bt: pal.a, ...al }),
        H(1, S(sp.title, { font: look.head, size: titleSize + 4, color: pal.d }), al),
        sp.subtitle ? P(S(sp.subtitle, { font: look.head, italic: true, size: 13, color: pal.a }), al) : '',
        P(S(meta || '❦', { size: 9.5 }), { block: 'center-rule', bc: pal.a, ...al }),
      ].join('');
    }
    case 'fresh': {
      const inner = [
        sp.kicker ? P(S(sp.kicker), { block: 'kicker', bc: pal.a, ...center }) : '',
        H(1, S(sp.title, { font: look.head, size: titleSize, color: pal.d, bold: true }), center),
        sp.subtitle ? P(S(sp.subtitle, { color: pal.a, size: 12, bold: true }), center) : '',
        meta ? P(S(meta, { color: '#4B5563', size: 9.5 }), center) : '',
      ].join('');
      return T([[{ html: inner, bg: pal.s, valign: 'middle' }]], 'layout');
    }
  }
}

/** Builds a template's HTML and page settings in a look + palette. */
export function render(sp: DesignSpec, lookId: string, palId?: string): { html: string; page: PageStyle } {
  const look = lookById(lookId);
  const pal = PALETTES[palId && look.palettes.includes(palId) ? palId : look.palettes[0]];
  const width = Math.round((8.5 - 2 * look.margin) * 96);
  const poster = sp.feel === 'poster';
  const c: Ctx = { look, pal, width, poster };
  const body = (parts: Part[], cx: Ctx) => parts.map((p) => part(p, cx)).join('');
  let html: string;

  if (sp.side?.length && look.id === 'bold') {
    // Dark sidebar with the name on top; main column on the right.
    const sw = Math.round(width * 0.34);
    const sideCtx: Ctx = { ...c, width: sw - 40, light: true };
    const side = [
      H(1, S(sp.title.toUpperCase(), { font: look.head, size: 24, color: '#FFFFFF' })),
      sp.subtitle ? P(S(sp.subtitle, { color: pal.s, size: 11, bold: true })) : '',
      sp.meta?.length ? sp.meta.map((m) => P(S(m, { color: '#E5E7EB', size: 9 }))).join('') : '',
      body(sp.side, sideCtx),
    ].join('');
    const mainCtx: Ctx = { ...c, width: width - sw - 24 };
    html = T([[{ html: side, bg: pal.id === 'gold' ? SIDEBAR : pal.d }, { html: body(sp.body, mainCtx) }]], 'layout', { widths: [sw, width - sw] });
  } else if (sp.side?.length && (look.id === 'modern' || look.id === 'fresh')) {
    const sw = Math.round(width * 0.33);
    const mainCtx: Ctx = { ...c, width: width - sw - 28 };
    const sideCtx: Ctx = { ...c, width: sw - (look.id === 'fresh' ? 40 : 14) };
    const cols = look.id === 'fresh'
      ? T([[{ html: body(sp.body, mainCtx) }, { html: body(sp.side, sideCtx), bg: pal.s }]], 'layout', { widths: [width - sw, sw] })
      : T([[{ html: body(sp.body, mainCtx) }, { html: body(sp.side, sideCtx) }]], 'layout', { widths: [width - sw, sw] });
    html = header(sp, c) + '<p></p>' + cols;
  } else if (poster) {
    // Posters, cards and certificates: spread out down the page.
    const gap = '<p></p>';
    html = gap + gap + header(sp, c) + gap + sp.body.map((p) => part(p, c)).join(gap) + gap;
  } else {
    html = header(sp, c) + body(sp.body, c) + (sp.side ? body(sp.side, c) : '');
  }
  const page: PageStyle = {
    font: look.body, size: poster ? look.size + 3 : look.size, line: poster ? 1.5 : look.line, indent: false, margin: look.margin, after: look.after,
    design: { look: look.id, color: pal.id },
  };
  return { html, page };
}

// ---- The library -----------------------------------------------------------------------------------------------
const lorem = 'Write a short paragraph here. Keep it to two or three sentences and lead with the point.';
const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const empty = (cols: number, rows: number, first?: string[]) => Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, i) => (i === 0 && first ? first[r] ?? '' : '')));

const CONTACT = ['City, ST', '(555) 123-4567', 'you@email.com', 'linkedin.com/in/you'];

export const DESIGNS: DesignSpec[] = [
  // ---- Work: resumes -------------------------------------------------------------------------------------------
  {
    id: 'resume-sidebar', name: 'Resume · Sidebar', group: 'Work', look: 'bold',
    desc: 'Name, contact and skills in a side column; experience gets the room.',
    title: 'Jordan Avery', subtitle: 'Operations Manager', meta: CONTACT,
    side: [
      ['h', 'Skills'], ['ul', ['Team leadership', 'Scheduling and dispatch', 'Budgets and purchasing', 'Quality control', 'Onboarding and training']],
      ['h', 'Certifications'], ['ul', ['Forklift operator', 'First aid and CPR', 'Lean Six Sigma Green Belt']],
      ['h', 'Tools'], ['tags', ['Inventory software', 'Spreadsheets', 'Shared calendar']],
    ],
    body: [
      ['h', 'Profile'], ['p', 'Hands-on manager with a background in warehousing. I build teams that ship right the first time, on schedule and on budget.'],
      ['h', 'Experience'],
      ['item', 'Warehouse Manager · Company Name', '2021 – Now', 'City, ST'],
      ['ul', ['Lead three shifts across two buildings.', 'Cut packing errors 30% with a standard checklist.', 'Set up a faster receiving process with suppliers.']],
      ['item', 'Shift Lead · Company Name', '2017 – 2021', 'City, ST'],
      ['ul', ['Ran a ten-person shift; 900+ orders a day.', 'Trained eight new hires.']],
      ['h', 'Education'], ['item', 'Certificate or Degree · School Name', '2014'],
    ],
  },
  {
    id: 'resume-executive', name: 'Resume · Executive', group: 'Work', look: 'classic',
    desc: 'Summary, key wins up top, then a clean career history.',
    title: 'Jordan Avery', subtitle: 'Director of Operations', meta: CONTACT,
    body: [
      ['h', 'Summary'], ['p', 'Operations leader who grows teams and margins at the same time. Known for clear standards, steady crews and on-time delivery.'],
      ['h', 'Key results'], ['cols', [['big', '30%', 'Fewer callbacks']], [['big', '$1.2M', 'Annual savings']]],
      ['h', 'Experience'],
      ['item', 'Director of Operations · Company', '2021 – Now', 'City, ST'],
      ['ul', ['Own scheduling, purchasing and field quality for 40 staff.', 'Launched a training program that doubled first-year retention.']],
      ['item', 'Operations Manager · Company', '2016 – 2021', 'City, ST'],
      ['ul', ['Opened a second branch; profitable in 9 months.']],
      ['h', 'Education'], ['item', 'B.S. Business Management · University', '2015'],
      ['h', 'Skills'], ['tags', ['Leadership', 'P&L', 'Process design', 'Hiring', 'Vendor management']],
    ],
  },
  {
    id: 'resume-skills', name: 'Resume · Skills first', group: 'Work', look: 'modern',
    desc: 'Skills and certifications lead. Great for trades and career changes.',
    title: 'Jordan Avery', subtitle: 'HVAC Technician', meta: CONTACT,
    side: [['h', 'Certifications'], ['ul', ['EPA 608 Universal', 'NATE Core', 'OSHA 10']], ['h', 'Languages'], ['p', 'English, Spanish']],
    body: [
      ['h', 'Skills'], ['tags', ['Furnaces', 'Heat pumps', 'Mini-splits', 'Brazing', 'Controls', 'Diagnostics']],
      ['h', 'Highlights'], ['ul', ['Installed 400+ systems with zero failed inspections.', 'Customer rating 4.9 / 5 over 300 reviews.']],
      ['h', 'Experience'], ['item', 'Technician · Company', '2019 – Now'], ['ul', ['Service and install on residential systems.']],
      ['item', 'Apprentice · Company', '2017 – 2019'], ['ul', ['Learned install and start-up under a lead.']],
    ],
  },
  {
    id: 'resume-timeline', name: 'Resume · Timeline', group: 'Work', look: 'minimal',
    desc: 'Dates down the side like a timeline. Calm and easy to scan.',
    title: 'Jordan Avery', kicker: 'Resume', subtitle: 'Project Coordinator', meta: CONTACT,
    body: [
      ['h', 'About'], ['p', 'Organized coordinator who keeps projects moving and people informed.'],
      ['h', 'Experience'],
      ['table', ['When', 'Role', 'What I did'], [['2022 – Now', '<strong>Project Coordinator</strong><br>Company', 'Ran schedules for 120 jobs a month.'], ['2019 – 2022', '<strong>Office Lead</strong><br>Company', 'Set up the job tracking board.'], ['2017 – 2019', '<strong>Assistant</strong><br>Company', 'Customer calls and invoices.']]],
      ['h', 'Education'], ['item', 'A.A.S. Business · College', '2017'],
      ['h', 'Skills'], ['tags', ['Scheduling', 'Excel', 'Customer service', 'Reporting']],
    ],
  },
  {
    id: 'resume-first', name: 'Resume · First job', group: 'Work', look: 'fresh',
    desc: 'For students and first jobs: projects, school and volunteer work.',
    title: 'Jordan Avery', subtitle: 'Seeking an apprenticeship', meta: CONTACT,
    side: [['h', 'Skills'], ['ul', ['Hand and power tools', 'Reliable and on time', 'Basic electrical']], ['h', 'Interests'], ['p', 'Hunting, rebuilding engines, hiking']],
    body: [
      ['h', 'Goal'], ['p', 'Start a career in the trades with a team that trains well.'],
      ['h', 'Education'], ['item', 'High School Diploma · School', '2026'], ['ul', ['Shop class, two years', 'Honor roll']],
      ['h', 'Experience'], ['item', 'Crew Member · Store', '2024 – Now'], ['ul', ['Opened and closed the store.']],
      ['h', 'Volunteer'], ['item', 'Habitat for Humanity', '2025'], ['ul', ['Framing and drywall on two homes.']],
    ],
  },
  {
    id: 'cover-letter', name: 'Cover letter', group: 'Work', look: 'modern',
    desc: 'One-page cover letter that matches the resumes.',
    title: 'Jordan Avery', subtitle: 'Operations Manager', meta: CONTACT,
    body: [
      ['gap'], ['p', '{{date}}'], ['p', 'Hiring Manager<br>Company Name<br>City, ST'], ['p', 'Dear Hiring Manager,'],
      ['p', 'I’m applying for the <strong>[Job Title]</strong> role. In one sentence: who you are and why you fit this job.'],
      ['p', 'Your best example: a problem, what you did, and the result, with a number if you have one.'],
      ['p', 'Why this company, and a thank-you. I’d welcome the chance to talk.'],
      ['p', 'Sincerely,'], ['gap'], ['p', '<strong>Jordan Avery</strong>'],
    ],
  },
  // ---- Work: letters and business -------------------------------------------------------------------------------
  {
    id: 'letterhead', name: 'Letterhead letter', group: 'Work', look: 'classic',
    desc: 'Business letter on your company letterhead.',
    title: 'Company Name', kicker: 'Est. 2026', meta: ['123 Main St, City, ST', '(555) 123-4567', 'company.com'],
    body: [
      ['gap'], ['p', '{{date}}'], ['p', 'Recipient Name<br>Title<br>Company<br>Street Address<br>City, ST ZIP'],
      ['p', 'Dear Mr./Ms. Last Name:'], ['p', 'Opening: why you are writing.'], ['p', 'Middle: the details.'], ['p', 'Closing: what happens next, and thanks.'],
      ['p', 'Sincerely,'], ['gap'], ['p', 'Your Name<br>Your Title'],
    ],
  },
  {
    id: 'memo', name: 'Memo', group: 'Work', look: 'modern',
    desc: 'To / From / Date / Subject, then the message.',
    title: 'Memo', kicker: 'Internal',
    body: [
      ['kv', [['To', 'Name'], ['From', 'Your Name'], ['Date', '{{date}}'], ['Subject', 'Topic in a few words']]],
      ['h', 'Purpose'], ['p', 'One or two sentences on why you are writing.'],
      ['h', 'Details'], ['ul', ['Point one', 'Point two', 'Point three']],
      ['note', 'What you need from the reader, and by when.', 'Action'],
    ],
  },
  {
    id: 'agenda', name: 'Meeting agenda', group: 'Work', look: 'fresh',
    desc: 'Time-boxed agenda with owners and a goal for the meeting.',
    title: 'Team Meeting', subtitle: 'Agenda', meta: ['{{date}}', '9:00 AM', 'Conference room'],
    body: [
      ['note', 'What we need to leave this meeting with.', 'Goal'],
      ['h', 'Agenda'], ['table', ['Time', 'Topic', 'Owner'], [['9:00', 'Wins from last week', ''], ['9:10', 'Schedule and staffing', ''], ['9:25', 'Safety topic', ''], ['9:40', 'Open floor', '']]],
      ['h', 'Before the meeting'], ['todo', ['Read the weekly numbers', 'Bring one problem to solve']],
    ],
  },
  {
    id: 'minutes', name: 'Meeting minutes', group: 'Work', look: 'minimal',
    desc: 'Attendees, notes, decisions and action items with owners.',
    title: 'Meeting Notes', kicker: 'Minutes', meta: ['{{date}}'],
    body: [
      ['kv', [['Attendees', ''], ['Absent', ''], ['Note taker', '']]],
      ['h', 'Notes'], ['ul', ['', '']], ['h', 'Decisions'], ['ul', ['']],
      ['h', 'Action items'], ['table', ['Action', 'Owner', 'Due'], empty(3, 3)],
    ],
  },
  {
    id: 'status', name: 'Status report', group: 'Work', look: 'modern',
    desc: 'Weekly or monthly status: health, wins, risks, next steps.',
    title: 'Status Report', kicker: 'Weekly update', meta: ['Project name', 'Week of {{date}}', 'Prepared by Your Name'],
    body: [
      ['cols', [['big', 'On track', 'Overall']], [['big', '72%', 'Complete']]],
      ['h', 'Wins'], ['ul', ['', '']], ['h', 'In progress'], ['table', ['Item', 'Owner', 'Status', 'Due'], empty(4, 3)],
      ['h', 'Risks and blockers'], ['note', 'What could slow us down, and what we’re doing about it.'],
      ['h', 'Next week'], ['todo', ['', '']],
    ],
  },
  {
    id: 'proposal', name: 'Project proposal', group: 'Work', look: 'elegant',
    desc: 'Problem, solution, scope, timeline, budget and sign-off.',
    title: 'Project Proposal', subtitle: 'Prepared for Client Name', meta: ['{{date}}', 'Your Company'],
    body: [
      ['h', 'The problem'], ['p', lorem], ['h', 'Our solution'], ['p', lorem],
      ['h', 'Scope'], ['ul', ['What’s included', 'What’s included', 'What’s not included']],
      ['h', 'Timeline'], ['table', ['Phase', 'What happens', 'When'], [['1', 'Kickoff and plan', 'Week 1'], ['2', 'Build', 'Weeks 2–4'], ['3', 'Review and hand-off', 'Week 5']]],
      ['h', 'Investment'], ['big', '$0,000', 'Total'],
      ['h', 'Next steps'], ['p', 'Sign below and we’ll schedule the kickoff.'], ['sign', ['Client signature', 'Date']],
    ],
  },
  {
    id: 'one-pager', name: 'One-pager', group: 'Work', look: 'bold',
    desc: 'One page that sells an idea: the pitch, numbers and the ask.',
    title: 'Big Idea', subtitle: 'One-page summary', meta: ['Your Name', '{{date}}'],
    side: [['h', 'At a glance'], ['big', '3×', 'Faster'], ['big', '$40K', 'Saved a year'], ['h', 'Contact'], ['p', 'you@email.com']],
    body: [
      ['h', 'The pitch'], ['p', 'Say the idea in two sentences. What it is and why it matters.'],
      ['h', 'The problem'], ['p', lorem], ['h', 'How it works'], ['ol', ['Step one', 'Step two', 'Step three']],
      ['h', 'The ask'], ['note', 'What you need, from whom, and by when.'],
    ],
  },
  {
    id: 'invoice', name: 'Invoice', group: 'Work', look: 'modern',
    desc: 'Bill to, line items, totals and payment terms.',
    title: 'Invoice', kicker: 'Your Company', meta: ['Invoice #0001', 'Date {{date}}', 'Due in 30 days'],
    body: [
      ['cols', [['h', 'Bill to'], ['p', 'Client Name<br>Street Address<br>City, ST ZIP']], [['h', 'From'], ['p', 'Your Company<br>Street Address<br>City, ST ZIP']]],
      ['table', ['Description', 'Qty', 'Rate', 'Amount'], [['Service or product', '1', '$0.00', '$0.00'], ['', '', '', ''], ['', '', '', '']]],
      ['cols', [['muted', 'Thank you for your business.']], [['kv', [['Subtotal', '$0.00'], ['Tax', '$0.00'], ['Total due', '<strong>$0.00</strong>']]]]],
      ['h', 'Payment'], ['p', 'Check, card or bank transfer. Make checks payable to Your Company.'],
    ],
  },
  {
    id: 'sop', name: 'Standard procedure (SOP)', group: 'Work', look: 'minimal',
    desc: 'Purpose, scope, tools, numbered steps, safety notes and sign-off.',
    title: 'Procedure Name', kicker: 'Standard Operating Procedure', meta: ['SOP-001', 'Rev 1', '{{date}}'],
    body: [
      ['kv', [['Purpose', 'Why this procedure exists.'], ['Applies to', 'Who and which jobs.'], ['Owner', 'Name']]],
      ['h', 'Tools and materials'], ['ul', ['', '']],
      ['note', 'Safety: what to check before starting.', 'Safety'],
      ['h', 'Steps'], ['ol', ['First step.', 'Second step.', 'Third step.', 'Check your work.']],
      ['h', 'Sign-off'], ['sign', ['Reviewed by', 'Date']],
    ],
  },
  {
    id: 'press', name: 'Press release', group: 'Work', look: 'classic',
    desc: 'Standard news release: headline, dateline, quote, boilerplate.',
    title: 'Headline That Says the News', kicker: 'For immediate release', subtitle: 'A one-line subhead with the key detail',
    body: [
      ['p', '<strong>CITY, ST, {{date}}</strong> — The first paragraph says who, what, when, where and why.'],
      ['p', 'Second paragraph: the details and why it matters to readers.'],
      ['quote', '“A short quote from a leader that adds a human view.” — Name, Title'],
      ['h', 'About the company'], ['p', 'Two sentences about who you are.'],
      ['h', 'Media contact'], ['p', 'Name · phone · email'], ['center', '###'],
    ],
  },
  {
    id: 'job-post', name: 'Job description', group: 'Work', look: 'fresh',
    desc: 'Role summary, what you’ll do, what we need, pay and how to apply.',
    title: 'Lead Installer', kicker: 'We’re hiring', meta: ['Full time', 'City, ST', '$00 – $00 / hr'],
    body: [
      ['p', 'One paragraph on the role and the team.'],
      ['h', 'What you’ll do'], ['ul', ['', '', '']], ['h', 'What you bring'], ['ul', ['', '']],
      ['h', 'Benefits'], ['tags', ['Health', '401(k)', 'Paid time off', 'Company truck']],
      ['note', 'Send your resume to jobs@company.com.', 'How to apply'],
    ],
  },
  {
    id: 'review', name: 'Performance review', group: 'Work', look: 'modern',
    desc: 'Ratings, strengths, growth areas and goals for next period.',
    title: 'Performance Review', meta: ['Employee name', 'Review period', 'Reviewer'],
    body: [
      ['table', ['Area', 'Rating (1–5)', 'Comments'], [['Quality of work', '', ''], ['Safety', '', ''], ['Teamwork', '', ''], ['Reliability', '', ''], ['Customer care', '', '']]],
      ['cols', [['h', 'Strengths'], ['ul', ['', '']]], [['h', 'Growth areas'], ['ul', ['', '']]]],
      ['h', 'Goals for next period'], ['todo', ['', '']],
      ['sign', ['Employee', 'Reviewer', 'Date']],
    ],
  },
  // ---- Trade -----------------------------------------------------------------------------------------------------
  {
    id: 'install-checklist', name: 'Install checklist', group: 'Trade', look: 'modern',
    desc: 'Furnace + coil + condenser or heat pump: before, during and after, with sign-off.',
    title: 'Install Checklist', kicker: 'Field form', meta: ['Job #', 'Lead', '{{date}}'],
    body: [
      ['kv', [['Customer', ''], ['Address', ''], ['Equipment', 'Furnace / coil / condenser / heat pump'], ['Model + serial', ''], ['Refrigerant', 'R-32']]],
      ['cols', [['h', 'Before we start'], ['todo', ['Walkthrough with customer', 'Floor protection down', 'Power and gas off, tagged', 'Photos of old system']]],
        [['h', 'Install'], ['todo', ['Set and level equipment', 'Braze with nitrogen flowing', 'Pressure test 30 min', 'Vacuum under 500 microns', 'Electrical and low voltage', 'Condensate and safety switch', 'Venting and gas leak check']]]],
      ['h', 'Start-up readings'], ['table', ['Reading', 'Value', 'Reading', 'Value'], [['Static pressure', '', 'Superheat', ''], ['Temp split', '', 'Subcool', ''], ['Gas pressure', '', 'Amps', '']]],
      ['h', 'Finish'], ['todo', ['Thermostat set up and explained', 'Area cleaned, old equipment hauled', 'Registration and warranty', 'Customer walkthrough']],
      ['sign', ['Customer signature', 'Lead signature', 'Date']],
    ],
  },
  {
    id: 'service-report', name: 'Service report', group: 'Trade', look: 'bold',
    desc: 'Concern, what we found, what we did, readings and recommendations.',
    title: 'Service Report', subtitle: 'Your Company', meta: ['(555) 123-4567', 'company.com'],
    body: [
      ['kv', [['Customer', ''], ['Address', ''], ['Date', '{{date}}'], ['Technician', ''], ['System', '']]],
      ['h', 'Customer concern'], ['p', ''], ['h', 'What we found'], ['ul', ['', '']], ['h', 'What we did'], ['ul', ['', '']],
      ['h', 'Readings'], ['table', ['Reading', 'Before', 'After'], [['Static pressure', '', ''], ['Temp split', '', ''], ['Amps', '', '']]],
      ['note', 'What we recommend next, and why.', 'Recommendations'], ['sign', ['Customer', 'Technician']],
    ],
  },
  {
    id: 'quote', name: 'Estimate / quote', group: 'Trade', look: 'modern',
    desc: 'Good / better / best options, line items and a signature line.',
    title: 'Estimate', kicker: 'Your Company', meta: ['Estimate #0001', '{{date}}', 'Valid 30 days'],
    body: [
      ['cols', [['h', 'Prepared for'], ['p', 'Customer Name<br>Address']], [['h', 'Prepared by'], ['p', 'Your Name<br>(555) 123-4567']]],
      ['h', 'Scope of work'], ['ul', ['Remove and haul away old equipment', 'Install new system and line set', 'Start-up, test and walkthrough']],
      ['h', 'Options'], ['table', ['', 'Good', 'Better', 'Best'], [['Equipment', '', '', ''], ['Efficiency', '', '', ''], ['Warranty', '', '', ''], ['<strong>Price</strong>', '$', '$', '$']]],
      ['note', 'Financing available. Ask about monthly payments.', 'Good to know'],
      ['sign', ['Accepted by', 'Date']],
    ],
  },
  {
    id: 'work-order', name: 'Work order', group: 'Trade', look: 'minimal',
    desc: 'Job sheet for the crew: job info, tasks, parts used and time.',
    title: 'Work Order', kicker: 'Job sheet', meta: ['WO #', '{{date}}'],
    body: [
      ['kv', [['Customer', ''], ['Address', ''], ['Phone', ''], ['Crew', '']]],
      ['h', 'Tasks'], ['todo', ['', '', '']],
      ['h', 'Parts used'], ['table', ['Part', 'Qty', 'Notes'], empty(3, 4)],
      ['h', 'Time'], ['table', ['Tech', 'In', 'Out', 'Hours'], empty(4, 2)],
      ['sign', ['Completed by', 'Customer']],
    ],
  },
  {
    id: 'welcome-letter', name: 'Customer welcome letter', group: 'Trade', look: 'elegant',
    desc: 'Thank-you letter left with the customer after an install.',
    title: 'Thank You', subtitle: 'for choosing Your Company', meta: ['{{date}}'],
    body: [
      ['p', 'Dear Customer Name,'],
      ['p', 'Thank you for trusting us with your new system. Here’s what to expect and who to call.'],
      ['h', 'Your system'], ['kv', [['Installed', '{{date}}'], ['Equipment', ''], ['Warranty', '10-year parts, 1-year labor']]],
      ['h', 'Keep it running'], ['ul', ['Change the filter every 1–3 months.', 'Keep 2 feet clear around the outdoor unit.', 'Book a tune-up every spring and fall.']],
      ['p', 'Questions any time: (555) 123-4567.'], ['p', 'Warm regards,<br>The Team at Your Company'],
    ],
  },
  {
    id: 'warranty', name: 'Warranty card', group: 'Trade', look: 'classic', feel: 'poster',
    desc: 'Certificate-style warranty for the customer’s records.',
    title: 'Certificate of Warranty', kicker: 'Your Company', subtitle: 'This system is covered as listed below',
    body: [
      ['kv', [['Customer', ''], ['Address', ''], ['Install date', '{{date}}'], ['Equipment / serials', ''], ['Parts', '10 years'], ['Labor', '1 year']]],
      ['muted', 'Registration must be completed within 60 days of install. Keep this card with your home records.'],
      ['sign', ['Authorized by', 'Date']],
    ],
  },
  {
    id: 'toolbox-talk', name: 'Toolbox talk', group: 'Trade', look: 'bold',
    desc: 'Five-minute crew safety talk with attendance sign-in.',
    title: 'Toolbox Talk', subtitle: 'Safety first', meta: ['{{date}}', 'Led by ____'],
    body: [
      ['h', 'Topic'], ['p', ''], ['h', 'Why it matters'], ['p', ''], ['h', 'Key points'], ['ol', ['', '', '']],
      ['note', 'What could go wrong on today’s job, and how we stop it.', 'Today'],
      ['h', 'Attendance'], ['table', ['Name', 'Signature'], empty(2, 6)],
    ],
  },
  {
    id: 'site-walk', name: 'Site walkthrough', group: 'Trade', look: 'fresh',
    desc: 'Access, existing equipment, electrical, venting and photos to take.',
    title: 'Site Walkthrough', meta: ['{{date}}', 'Address'],
    body: [
      ['cols', [['h', 'Access'], ['kv', [['Attic / crawl / basement', ''], ['Parking', ''], ['Pets / gate code', '']]]],
        [['h', 'Existing'], ['kv', [['Furnace / AH', ''], ['Coil', ''], ['Condenser', ''], ['Thermostat', '']]]]],
      ['h', 'Electrical'], ['p', ''], ['h', 'Duct and venting'], ['p', ''], ['h', 'Gas'], ['p', ''],
      ['h', 'Photos to take'], ['todo', ['Data plates', 'Disconnect and panel', 'Venting', 'Line set path', 'Pad location']],
    ],
  },
  {
    id: 'training', name: 'Training sheet', group: 'Trade', look: 'modern',
    desc: 'Skill sign-off sheet for a new installer.',
    title: 'Installer Training', kicker: 'Skill sign-off', meta: ['Trainee', 'Trainer', 'Start date'],
    body: [
      ['table', ['Skill', 'Shown', 'Practiced', 'Signed off'], [['Brazing with nitrogen', '', '', ''], ['Pressure test and vacuum', '', '', ''], ['Low voltage wiring', '', '', ''], ['Venting', '', '', ''], ['Start-up and readings', '', '', ''], ['Customer walkthrough', '', '', '']]],
      ['h', 'Notes'], ['p', ''], ['sign', ['Trainee', 'Trainer']],
    ],
  },
  // ---- Plan ------------------------------------------------------------------------------------------------------
  {
    id: 'weekly', name: 'Weekly planner', group: 'Plan', look: 'fresh',
    desc: 'Top 3, every day at a glance, notes and wins.',
    title: 'This Week', subtitle: 'Week of {{date}}',
    body: [
      ['h', 'Top 3'], ['todo', ['', '', '']],
      ['table', ['Day', 'Plan', 'Done'], days.map((d) => [`<strong>${d}</strong>`, '', ''])],
      ['cols', [['h', 'Notes'], ['p', '']], [['h', 'Wins'], ['ul', ['']]]],
    ],
  },
  {
    id: 'goals', name: 'Monthly goals', group: 'Plan', look: 'elegant',
    desc: 'Goals by area, habits to track and a look back at month end.',
    title: 'Monthly Goals', subtitle: '{{month}}',
    body: [
      ['table', ['Area', 'Goal', 'First step'], [['Work', '', ''], ['Health', '', ''], ['Home', '', ''], ['Money', '', ''], ['Fun', '', '']]],
      ['h', 'Habits'], ['table', ['Habit', 'Wk 1', 'Wk 2', 'Wk 3', 'Wk 4'], empty(5, 4)],
      ['h', 'Month in review'], ['quote', 'What went well, and what I’ll change next month.'],
    ],
  },
  {
    id: 'project-plan', name: 'Project plan', group: 'Plan', look: 'modern',
    desc: 'Goal, scope, milestones, risks and owners.',
    title: 'Project Plan', kicker: 'Plan', meta: ['Owner', 'Start {{date}}', 'Finish'],
    body: [
      ['note', 'What does done look like?', 'Goal'],
      ['cols', [['h', 'In scope'], ['ul', ['', '']]], [['h', 'Out of scope'], ['ul', ['', '']]]],
      ['h', 'Milestones'], ['table', ['Milestone', 'Owner', 'Due', 'Status'], empty(4, 4)],
      ['h', 'Risks'], ['table', ['Risk', 'Plan'], empty(2, 2)], ['h', 'Next steps'], ['todo', ['', '']],
    ],
  },
  {
    id: 'trip', name: 'Trip itinerary', group: 'Plan', look: 'elegant',
    desc: 'Bookings, day by day, packing and budget.',
    title: 'Our Trip', subtitle: 'Destination', meta: ['Dates'],
    body: [
      ['h', 'Bookings'], ['table', ['What', 'Confirmation', 'When'], [['Flight', '', ''], ['Hotel', '', ''], ['Car', '', '']]],
      ['h', 'Day by day'], ['table', ['Day', 'Morning', 'Afternoon', 'Evening'], empty(4, 4, ['Day 1', 'Day 2', 'Day 3', 'Day 4'])],
      ['cols', [['h', 'Packing'], ['todo', ['ID / passport', 'Chargers', 'Meds', '']]], [['h', 'Budget'], ['kv', [['Planned', '$'], ['Spent', '$']]]]],
    ],
  },
  {
    id: 'hunt', name: 'Hunting trip plan', group: 'Plan', look: 'bold',
    desc: 'Unit, tags, camp, gear, glassing spots and a daily log.',
    title: 'Hunt Plan', subtitle: 'Species · Unit', meta: ['Dates', 'Camp'],
    body: [
      ['kv', [['Species / unit', ''], ['Tag / license', ''], ['Dates', ''], ['Camp', ''], ['Who', '']]],
      ['h', 'Glassing spots'], ['table', ['Spot', 'Coordinates', 'Notes'], empty(3, 3)],
      ['cols', [['h', 'Gear'], ['todo', ['Rifle / bow + ammo', 'Optics', 'Pack + game bags', 'Water filter', 'First aid', 'inReach / maps']]], [['h', 'Plan B'], ['p', 'If the weather or pressure changes…']]],
      ['h', 'Daily log'], ['table', ['Day', 'Weather', 'Seen', 'Notes'], empty(4, 4, ['1', '2', '3', '4'])],
    ],
  },
  {
    id: 'event', name: 'Event plan', group: 'Plan', look: 'fresh',
    desc: 'Party or work event: guests, timeline, food and to-dos.',
    title: 'Event Plan', subtitle: 'Event name', meta: ['Date', 'Place', 'Budget $'],
    body: [
      ['h', 'Guests'], ['table', ['Name', 'RSVP', 'Bringing'], empty(3, 4)],
      ['h', 'Timeline'], ['table', ['Time', 'What happens'], empty(2, 4)],
      ['cols', [['h', 'Food and drinks'], ['ul', ['', '']]], [['h', 'To do'], ['todo', ['', '', '']]]],
    ],
  },
  {
    id: 'budget', name: 'Monthly budget', group: 'Plan', look: 'minimal',
    desc: 'Income, bills, spending and savings with a plan vs. actual.',
    title: 'Monthly Budget', kicker: '{{month}}',
    body: [
      ['cols', [['big', '$0', 'Income']], [['big', '$0', 'Left to budget']]],
      ['h', 'Bills'], ['table', ['Bill', 'Due', 'Planned', 'Actual'], [['Mortgage / rent', '', '', ''], ['Utilities', '', '', ''], ['Phone / internet', '', '', ''], ['Insurance', '', '', ''], ['Car', '', '', '']]],
      ['h', 'Spending'], ['table', ['Category', 'Planned', 'Actual'], [['Groceries', '', ''], ['Gas', '', ''], ['Eating out', '', ''], ['Fun', '', '']]],
      ['h', 'Savings'], ['table', ['Goal', 'This month', 'Total'], empty(3, 2)],
    ],
  },
  {
    id: 'habits', name: 'Habit tracker', group: 'Plan', look: 'fresh',
    desc: 'Track up to eight habits, day by day, for a week.',
    title: 'Habit Tracker', subtitle: 'Week of {{date}}',
    body: [
      ['table', ['Habit', ...days.map((d) => d.slice(0, 3))], empty(8, 8)],
      ['note', 'Small wins count. Mark a dot for every day you did it.', 'Tip'],
    ],
  },
  {
    id: 'packing', name: 'Packing list', group: 'Plan', look: 'modern',
    desc: 'Clothes, gear, toiletries and the don’t-forget list.',
    title: 'Packing List', kicker: 'Trip', meta: ['Where', 'Nights'],
    body: [
      ['cols', [['h', 'Clothes'], ['todo', ['Shirts', 'Pants', 'Jacket', 'Shoes', 'Socks']], ['h', 'Toiletries'], ['todo', ['Toothbrush', 'Meds', 'Sunscreen']]],
        [['h', 'Gear'], ['todo', ['Chargers', 'Headlamp', 'Water bottle', 'Daypack']], ['h', 'Don’t forget'], ['todo', ['ID / wallet', 'Keys', 'Tickets']]]],
    ],
  },
  // ---- Home ------------------------------------------------------------------------------------------------------
  {
    id: 'recipe', name: 'Recipe card', group: 'Home', look: 'elegant',
    desc: 'Ingredients, steps, time and servings.',
    title: 'Recipe Name', subtitle: 'A short line about the dish', meta: ['Serves 4', 'Prep 15 min', 'Cook 30 min'],
    body: [['cols', [['h', 'Ingredients'], ['todo', ['', '', '', '', '']]], [['h', 'Steps'], ['ol', ['', '', '', '']]]], ['note', 'Swaps, tips and what to serve it with.', 'Notes']],
  },
  {
    id: 'meal-plan', name: 'Meal plan', group: 'Home', look: 'fresh',
    desc: 'A week of meals with a grocery list on the side.',
    title: 'Meal Plan', subtitle: 'Week of {{date}}',
    side: [['h', 'Groceries'], ['todo', ['Produce', 'Meat', 'Dairy', 'Pantry', '']]],
    body: [['table', ['Day', 'Breakfast', 'Lunch', 'Dinner'], days.map((d) => [`<strong>${d.slice(0, 3)}</strong>`, '', '', ''])]],
  },
  {
    id: 'home-log', name: 'Home maintenance log', group: 'Home', look: 'modern',
    desc: 'Monthly and seasonal jobs plus a service history.',
    title: 'Home Maintenance', kicker: 'Log',
    body: [
      ['h', 'Every month'], ['todo', ['Check furnace filter', 'Test smoke + CO detectors', 'Clean sink disposal']],
      ['h', 'Every season'], ['table', ['Spring', 'Summer', 'Fall', 'Winter'], [['AC tune-up', 'Clean condenser', 'Furnace tune-up', 'Check pipes'], ['Gutters', 'Deck', 'Winterize hose bibs', 'Snow gear']]],
      ['h', 'Service history'], ['table', ['Date', 'What', 'Who', 'Cost'], empty(4, 4)],
    ],
  },
  {
    id: 'journal', name: 'Daily journal', group: 'Home', look: 'elegant',
    desc: 'Grateful for, today’s focus and how it went.',
    title: '{{date}}', kicker: 'Journal',
    body: [['h', 'Grateful for'], ['ol', ['', '', '']], ['h', 'Today’s focus'], ['p', ''], ['h', 'How it went'], ['p', ''], ['quote', 'One line to remember today by.']],
  },
  {
    id: 'grocery', name: 'Grocery list', group: 'Home', look: 'fresh',
    desc: 'Grouped by aisle so the trip is quick.',
    title: 'Grocery List', subtitle: '{{date}}',
    body: [['cols', [['h', 'Produce'], ['todo', ['', '', '']], ['h', 'Meat'], ['todo', ['', '']], ['h', 'Dairy'], ['todo', ['', '']]], [['h', 'Pantry'], ['todo', ['', '', '']], ['h', 'Frozen'], ['todo', ['', '']], ['h', 'Other'], ['todo', ['', '']]]]],
  },
  {
    id: 'chores', name: 'Chore chart', group: 'Home', look: 'bold',
    desc: 'Who does what, each day of the week.',
    title: 'Chore Chart', subtitle: 'Week of {{date}}',
    body: [['table', ['Chore', 'Who', ...days.map((d) => d.slice(0, 3))], [['Dishes', '', '', '', '', '', '', '', ''], ['Trash', '', '', '', '', '', '', '', ''], ['Laundry', '', '', '', '', '', '', '', ''], ['Feed pets', '', '', '', '', '', '', '', ''], ['Vacuum', '', '', '', '', '', '', '', '']]]],
  },
  {
    id: 'moving', name: 'Moving checklist', group: 'Home', look: 'minimal',
    desc: 'Eight weeks out to move-in day.',
    title: 'Moving Checklist', kicker: 'Moving',
    body: [
      ['h', '8 weeks out'], ['todo', ['Get moving quotes', 'Start decluttering']], ['h', '4 weeks out'], ['todo', ['Book movers or truck', 'Change address', 'Transfer utilities']],
      ['h', '1 week out'], ['todo', ['Pack everything but essentials', 'Confirm movers']], ['h', 'Moving day'], ['todo', ['Final walkthrough', 'Meter readings', 'Keys handed over']],
    ],
  },
  {
    id: 'contacts', name: 'Emergency contacts', group: 'Home', look: 'bold',
    desc: 'Fridge sheet: who to call, shutoffs and important info.',
    title: 'Emergency Info', subtitle: 'Keep on the fridge',
    body: [
      ['note', 'Emergency: call 911', 'First'],
      ['h', 'People'], ['table', ['Who', 'Phone', 'Notes'], [['', '', ''], ['', '', ''], ['Doctor', '', ''], ['Vet', '', '']]],
      ['h', 'House'], ['kv', [['Water shutoff', ''], ['Gas shutoff', ''], ['Breaker panel', ''], ['HVAC company', '']]],
    ],
  },
  // ---- School (designed; the strict formats stay plain) ------------------------------------------------------------
  {
    id: 'study-guide', name: 'Study guide', group: 'School', look: 'fresh',
    desc: 'Key terms, big ideas, practice questions and what to review.',
    title: 'Study Guide', subtitle: 'Course · Chapter', meta: ['Test date'],
    body: [
      ['h', 'Big ideas'], ['ol', ['', '', '']], ['h', 'Key terms'], ['table', ['Term', 'Meaning'], empty(2, 4)],
      ['h', 'Practice questions'], ['ol', ['', '']], ['note', 'What to review the night before.', 'Review'],
    ],
  },
  {
    id: 'cornell', name: 'Cornell notes', group: 'School', look: 'minimal',
    desc: 'Cues on the left, notes on the right, summary at the bottom.',
    title: 'Class Notes', kicker: 'Course', meta: ['Topic', '{{date}}'],
    body: [
      ['html', T([[{ html: '<p><strong>Cues / questions</strong></p><p></p><p></p><p></p>', bg: '#F1F5F9' }, { html: '<p><strong>Notes</strong></p><p></p><p></p><p></p><p></p><p></p>' }]], 'layout', { widths: [200, 466] })],
      ['h', 'Summary'], ['note', 'Sum up the lesson in two or three sentences.'],
    ],
  },
  {
    id: 'book-report', name: 'Book report', group: 'School', look: 'classic',
    desc: 'Summary, characters, theme and your opinion.',
    title: 'Book Title', kicker: 'Book report', subtitle: 'by Author Name', meta: ['Your Name', '{{date}}'],
    body: [['h', 'Summary'], ['p', ''], ['h', 'Main characters'], ['table', ['Character', 'Who they are'], empty(2, 3)], ['h', 'Theme'], ['p', ''], ['h', 'My opinion'], ['p', ''], ['quote', 'A favorite line from the book.']],
  },
  {
    id: 'presentation', name: 'Presentation outline', group: 'School', look: 'modern',
    desc: 'Hook, three points with support, and a strong close.',
    title: 'Presentation Title', kicker: 'Outline', meta: ['Speaker', 'Length: 5 min'],
    body: [['h', 'Hook'], ['p', ''], ['h', 'Point 1'], ['ul', ['', '']], ['h', 'Point 2'], ['ul', ['', '']], ['h', 'Point 3'], ['ul', ['', '']], ['h', 'Close'], ['note', 'The one thing people should remember.']],
  },
  // ---- Writing ---------------------------------------------------------------------------------------------------
  {
    id: 'blog', name: 'Blog post', group: 'Writing', look: 'elegant',
    desc: 'Headline, intro, sections and a call to action.',
    title: 'Headline Goes Here', kicker: 'Category', subtitle: 'A subhead that makes people want to read on', meta: ['By Your Name', '{{date}}', '5 min read'],
    body: [['p', 'Open with a hook: a question, a moment or a surprising fact.'], ['h', 'First point'], ['p', lorem], ['quote', 'Pull out one great line here.'], ['h', 'Second point'], ['p', lorem], ['h', 'Wrap-up'], ['p', 'What should the reader do next?']],
  },
  {
    id: 'story-plan', name: 'Story planner', group: 'Writing', look: 'classic',
    desc: 'Premise, characters, setting and a three-act outline.',
    title: 'Story Title', kicker: 'Story planner', subtitle: 'Genre · Length',
    body: [['note', 'One sentence: who wants what, and what stands in the way.', 'Premise'], ['h', 'Characters'], ['table', ['Name', 'Wants', 'Fears'], empty(3, 3)], ['h', 'Setting'], ['p', ''], ['h', 'Outline'], ['table', ['Act', 'What happens'], [['1 · Setup', ''], ['2 · Conflict', ''], ['3 · Resolution', '']]]],
  },
  // ---- Creative --------------------------------------------------------------------------------------------------
  {
    id: 'newsletter', name: 'Newsletter', group: 'Creative', look: 'classic',
    desc: 'Masthead, lead story, two columns of news and a sign-off.',
    title: 'The Weekly', kicker: 'Issue 1 · {{date}}', subtitle: 'News from the team',
    body: [
      ['h', 'Lead story'], ['p', 'Start with the most interesting thing that happened.'], ['p', lorem],
      ['cols', [['h', 'Shout-outs'], ['ul', ['', '']]], [['h', 'Coming up'], ['ul', ['', '']]]],
      ['quote', 'Quote of the week.'], ['center', '— See you next week'],
    ],
  },
  {
    id: 'flyer', name: 'Event flyer', group: 'Creative', look: 'bold', feel: 'poster',
    desc: 'Big headline, the details and a call to action.',
    title: 'Big Headline', subtitle: 'Saturday · 6 PM', kicker: 'You’re invited',
    body: [['gap'], ['p', 'One or two lines about why people should come.'], ['tags', ['Free food', 'Prizes', 'Bring a friend']], ['gap'], ['big', 'Location name', 'Where'], ['center', '<strong>RSVP:</strong> phone or email']],
  },
  {
    id: 'poster', name: 'Announcement poster', group: 'Creative', look: 'modern', feel: 'poster',
    desc: 'A clean poster for the break room or job board.',
    title: 'Announcement', kicker: 'Heads up', subtitle: 'The one-line message',
    body: [['gap'], ['p', 'Two or three lines of detail: what, when, who it affects.'], ['gap'], ['tags', ['Date', 'Time', 'Place']], ['gap'], ['muted', 'Questions? Talk to Name.']],
  },
  {
    id: 'brochure', name: 'Brochure', group: 'Creative', look: 'fresh',
    desc: 'Two-column brochure: about, services, why us and contact.',
    title: 'Your Company', subtitle: 'Tagline that says what you do', meta: ['(555) 123-4567', 'company.com'],
    body: [
      ['cols', [['h', 'About us'], ['p', lorem], ['h', 'Why us'], ['ul', ['Licensed and insured', 'Upfront pricing', 'Clean, on-time crews']]],
        [['h', 'Services'], ['ul', ['Service one', 'Service two', 'Service three', 'Service four']], ['quote', '“Customer quote goes here.” — Name']]],
      ['note', 'Call today for a free estimate.', 'Get started'],
    ],
  },
  {
    id: 'certificate', name: 'Certificate', group: 'Creative', look: 'elegant', feel: 'poster',
    desc: 'Award or completion certificate.',
    title: 'Certificate of Achievement', kicker: 'This certifies that',
    body: [['gap'], ['center', '<span style="font-family: \'Playfair Display\'; font-size: 28pt">Recipient Name</span>'], ['center', 'has successfully completed'], ['center', '<strong>Program or Award Name</strong>'], ['center', 'on {{date}}'], ['gap'], ['sign', ['Signature', 'Date']]],
  },
  {
    id: 'invitation', name: 'Invitation', group: 'Creative', look: 'elegant', feel: 'poster',
    desc: 'Party, shower or dinner invitation.',
    title: 'You’re Invited', kicker: 'Join us', subtitle: 'to celebrate Name',
    body: [['gap'], ['center', '<strong>Saturday, Month Day</strong>'], ['center', '6:00 in the evening'], ['center', 'Place name · Address'], ['gap'], ['center', 'Kindly reply by Month Day'], ['muted', 'Phone or email']],
  },
  {
    id: 'thank-you', name: 'Thank-you card', group: 'Creative', look: 'fresh', feel: 'poster',
    desc: 'A short, warm thank-you note.',
    title: 'Thank You!', subtitle: 'It meant a lot',
    body: [['gap'], ['p', 'Dear Name,'], ['p', 'Write two or three sentences about what they did and why it mattered to you.'], ['p', 'With thanks,<br>Your Name']],
  },
  {
    id: 'menu', name: 'Menu', group: 'Creative', look: 'classic', feel: 'poster',
    desc: 'Dinner party or event menu.',
    title: 'Dinner Menu', kicker: 'Saturday Evening', subtitle: 'Place or host',
    body: [['h', 'To start'], ['center', '<strong>Dish name</strong><br>short description'], ['h', 'Main'], ['center', '<strong>Dish name</strong><br>short description'], ['h', 'Dessert'], ['center', '<strong>Dish name</strong><br>short description']],
  },
  {
    id: 'brainstorm', name: 'Brainstorm', group: 'Creative', look: 'fresh',
    desc: 'Question, every idea, best three and what to try first.',
    title: 'Brainstorm', subtitle: 'What are we solving?',
    body: [['h', 'Every idea'], ['ul', ['', '', '', '']], ['cols', [['h', 'Best three'], ['ol', ['', '', '']]], [['h', 'Try first'], ['todo', ['']]]]],
  },
];

export const DESIGN_GROUPS: Group[] = ['Work', 'Trade', 'Plan', 'Home', 'School', 'Writing', 'Creative'];

/** Fills date placeholders in designed templates ({{month}} too). */
export function fillDesign(html: string, now = new Date()): string {
  const full = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return html.replace(/\{\{month\}\}/g, `${full[now.getMonth()]} ${now.getFullYear()}`);
}
