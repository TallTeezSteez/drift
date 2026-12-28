// Database math with no app parts in it: totals for the Table's bottom row and grouping for Board, Cards and List.
// Pure, so `npm run test:bases` (scripts/bases-test.mjs) runs it straight in Node. Loaded with BaseView only.
import type { PropType, PropValue } from '../lib/tags';
import type { BaseConfig, BaseRow } from './BaseView';

export type TotalKind = 'none' | 'count' | 'filled' | 'empty' | 'unique' | 'sum' | 'avg' | 'min' | 'max' | 'earliest' | 'latest';

export const TOTAL_LABEL: Record<TotalKind, string> = {
  none: 'None', count: 'Count', filled: 'Filled', empty: 'Empty', unique: 'Unique',
  sum: 'Sum', avg: 'Average', min: 'Smallest', max: 'Largest', earliest: 'Earliest', latest: 'Latest',
};

/** The totals a column of this type can show, in menu order. */
export function totalKinds(type: PropType | undefined): TotalKind[] {
  const base: TotalKind[] = ['none', 'count', 'filled', 'empty', 'unique'];
  if (type === 'number') return [...base, 'sum', 'avg', 'min', 'max'];
  if (type === 'date') return [...base, 'earliest', 'latest'];
  return base;
}

/** Does this total still make sense for the column's type right now (Sum on a column that became text: no)? */
export const fits = (kind: TotalKind | undefined, type: PropType | undefined): kind is TotalKind => !!kind && totalKinds(type).includes(kind);

export function asText(v: PropValue | undefined): string {
  if (Array.isArray(v)) return v.join(', ');
  if (v === null || v === undefined) return '';
  return String(v);
}

export const isBlank = (v: PropValue | undefined) => asText(v).trim() === '';

/** A number from a property: 12, "1,200", "$45", "-3.5", " 7 ". Blank, words, lists and checkboxes are not numbers. */
export function parseNum(v: PropValue | undefined): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  let s = v.trim();
  if (!s) return null;
  let neg = false, paren = false;
  if (/^\(.*\)$/.test(s)) { neg = paren = true; s = s.slice(1, -1).trim(); } // (45) = -45, the way money is written
  if (s.startsWith('-')) { if (paren) return null; neg = true; s = s.slice(1).trim(); } // (-45) is no way to write a number
  s = s.replace(/^\$\s*/, '');
  if (s.startsWith('-')) { if (neg) return null; neg = true; s = s.slice(1).trim(); } // $-45 (but not -$-45 or ($-45))
  if (!/^(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$|^\.\d+$/.test(s)) return null;
  const n = Number(s.replace(/,/g, ''));
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

/** A date property's day as YYYY-MM-DD (a time after it is fine), or null. */
export function parseDay(v: PropValue | undefined): string | null {
  if (typeof v !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/.exec(v.trim());
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || new Date(Date.UTC(y, mo - 1, d)).getUTCDate() !== d) return null; // no Feb 31
  return `${m[1]}-${m[2]}-${m[3]}`;
}

const fmt = (n: number, money: boolean) => {
  const t = Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
  return (n < 0 ? '-' : '') + (money ? '$' : '') + t;
};

/** The total for one column, as the words to show. '' = nothing to show (None). '—' = no values it could use. */
export function total(kind: TotalKind, values: (PropValue | undefined)[]): string {
  switch (kind) {
    case 'none': return '';
    case 'count': return String(values.length);
    case 'filled': return String(values.filter((v) => !isBlank(v)).length);
    case 'empty': return String(values.filter(isBlank).length);
    case 'unique': return String(new Set(values.filter((v) => !isBlank(v)).map((v) => asText(v).trim().toLowerCase())).size);
    case 'sum': case 'avg': case 'min': case 'max': {
      const nums: number[] = [];
      let money = true;
      for (const v of values) {
        const n = parseNum(v);
        if (n === null) continue;
        nums.push(n);
        if (!(typeof v === 'string' && /^\(?-?\s*\$/.test(v.trim()))) money = false;
      }
      if (!nums.length) return '—';
      const r = kind === 'sum' ? nums.reduce((a, b) => a + b, 0)
        : kind === 'avg' ? nums.reduce((a, b) => a + b, 0) / nums.length
        : kind === 'min' ? nums.reduce((a, b) => (b < a ? b : a)) : nums.reduce((a, b) => (b > a ? b : a));
      return fmt(r, money);
    }
    case 'earliest': case 'latest': {
      const days = values.map(parseDay).filter((d): d is string => !!d).sort();
      if (!days.length) return '—';
      return kind === 'earliest' ? days[0] : days[days.length - 1];
    }
  }
  return '';
}

/** A saved totals map, checked: only kinds this Drift knows survive (a file from anywhere may hold anything). Whether a kind
 *  still fits the column's type is checked when showing (`fits`), so a column changed back to Number gets its Sum back. */
export function cleanTotals(raw: unknown): Record<string, TotalKind> {
  const out: Record<string, TotalKind> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (k !== '__proto__' && typeof v === 'string' && Object.hasOwn(TOTAL_LABEL, v) && v !== 'none') out[k] = v as TotalKind;
  return out;
}

/**
 * Groups in the order Board shows them: the property's choices first (in their own order), then any other values in the
 * order they first turn up, then '' (no value) last. `keepEmpty` = keep choices nobody uses (Board's empty columns).
 */
export function groupKeys<R>(rows: R[], value: (r: R) => PropValue | undefined, options: string[] = [], keepEmpty = false): string[] {
  const seen = new Set(rows.map((r) => asText(value(r))));
  const extra = [...seen].filter((v) => v && !options.includes(v));
  const all = [...options, ...extra, ''];
  return keepEmpty ? all : all.filter((g) => seen.has(g));
}

/** Rows split into groups (same order as `groupKeys`); rows keep their order inside a group. */
export function groupRows<R>(rows: R[], value: (r: R) => PropValue | undefined, options: string[] = []): { key: string; rows: R[] }[] {
  const by = new Map<string, R[]>();
  for (const r of rows) { const k = asText(value(r)); (by.get(k) ?? by.set(k, []).get(k)!).push(r); }
  return groupKeys(rows, value, options).map((key) => ({ key, rows: by.get(key) ?? [] }));
}

// ---- Calendar (Dec 16, 2026) ----------------------------------------------------------------------------------------
const two = (n: number) => String(n).padStart(2, '0');
/** The day a date property falls on, as 2026-12-16, or null. Takes "2026-12-16" and anything that starts that way. */
export const dayOf = (v: unknown): string | null => { const m = /^(\d{4})-(\d{2})-(\d{2})(?!\d)/.exec(asText(v as never)); return m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= new Date(+m[1], +m[2], 0).getDate() ? m[0] : null; };
export const isoDay = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
/** The weeks a month shows, Sunday to Saturday, as days like 2026-12-16 (with the few days before and after that fill them up). */
export function monthWeeks(year: number, month: number): string[][] {
  const first = new Date(year, month, 1), days = new Date(year, month + 1, 0).getDate(), lead = first.getDay();
  return Array.from({ length: Math.ceil((lead + days) / 7) }, (_, w) => Array.from({ length: 7 }, (_, d) => isoDay(new Date(year, month, 1 - lead + w * 7 + d))));
}

export function cmp(a: PropValue, b: PropValue) {
  if (a === null || a === undefined || a === '') return 1;
  if (b === null || b === undefined || b === '') return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return asText(a).localeCompare(asText(b), undefined, { numeric: true });
}
/** The pages a table shows, in its order: its folder, its tag, its filters, its sorting. */
/** The pages a table draws from: its folder and its tag (before filters and sorting). */
export const sourceOf = (config: BaseConfig, rows: BaseRow[]) => rows.filter((r) => (!config.folder || r.path.startsWith(config.folder + '/')) && (!config.tag || r.tags.includes(config.tag)));
export function rowsOf(config: BaseConfig, rows: BaseRow[]): BaseRow[] {
  let list = sourceOf(config, rows);
  for (const f of config.filters) {
    list = list.filter((r) => {
      const v = r.props[f.key];
      const t = asText(v).toLowerCase();
      const want = f.value.toLowerCase();
      switch (f.op) {
        case 'is': return t === want;
        case 'is not': return t !== want;
        case 'has': return t.includes(want);
        case 'empty': return !t;
        case 'not empty': return !!t;
        case 'before': return !!t && t < want;
        case 'after': return !!t && t > want;
      }
      return true;
    });
  }
  const k = config.sort.key;
  return [...list].sort((a, b) => config.sort.dir * (k === 'name' ? a.name.localeCompare(b.name, undefined, { numeric: true }) : k === 'modified' ? (a.modified ?? 0) - (b.modified ?? 0) : cmp(a.props[k], b.props[k])));
}
