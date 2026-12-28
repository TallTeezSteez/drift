// Math for the table's Timeline and Chart views (Dec 18, 2026, the tables round). Pure.  npm run test:bases
import type { PropValue, Props } from '../lib/tags';
import { asText, dayOf, parseNum } from './baseMath';

export type Scale = 'day' | 'week' | 'month';
export const SCALE_PX: Record<Scale, number> = { day: 36, week: 14, month: 5 }; // width of one day

const DAY = 86400000;
const utc = (d: string) => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y, m - 1, dd); };
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => iso(utc(d) + n * DAY);
export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / DAY);

/** A row's bar: from its start day to its end day (inclusive). No end, or an end before the start = one day. */
export function barOf(props: Props, startBy: string, endBy: string): { start: string; end: string } | null {
  const s = dayOf(props[startBy]);
  if (!s) { const e = endBy ? dayOf(props[endBy]) : null; return e ? { start: e, end: e } : null; }
  const e = endBy ? dayOf(props[endBy]) : null;
  return { start: s, end: e && e >= s ? e : s };
}

/** The days the timeline shows: every bar and today, with a little room on both sides, starting on a Sunday. */
export function rangeOf(bars: { start: string; end: string }[], today: string, scale: Scale): { from: string; days: number } {
  let lo = today, hi = today;
  for (const b of bars) { if (b.start < lo) lo = b.start; if (b.end > hi) hi = b.end; }
  const pad = scale === 'day' ? 7 : scale === 'week' ? 21 : 60;
  let from = addDays(lo, -pad);
  const dow = new Date(utc(from)).getUTCDay();
  from = addDays(from, -dow);
  if (scale === 'month') from = from.slice(0, 8) + '01';
  const to = addDays(hi, pad * 2);
  return { from, days: Math.min(daysBetween(from, to) + 1, 3660) };
}

/** Moving a bar by `n` days (drag the middle), or one end of it (drag an edge). Returns the new start and end. */
export function moved(bar: { start: string; end: string }, part: 'move' | 'start' | 'end', n: number): { start: string; end: string } {
  if (part === 'move') return { start: addDays(bar.start, n), end: addDays(bar.end, n) };
  if (part === 'start') { const s = addDays(bar.start, n); return { start: s > bar.end ? bar.end : s, end: bar.end }; }
  const e = addDays(bar.end, n);
  return { start: bar.start, end: e < bar.start ? bar.start : e };
}

/** The header marks: where each day / week / month starts, with its words. */
export function marks(from: string, days: number, scale: Scale): { at: number; text: string; big: boolean }[] {
  const out: { at: number; text: string; big: boolean }[] = [];
  const mon = (d: string) => new Date(utc(d)).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
  for (let i = 0; i < days; i++) {
    const d = addDays(from, i), dd = Number(d.slice(8));
    const dow = new Date(utc(d)).getUTCDay();
    if (scale === 'day') out.push({ at: i, text: dd === 1 || i === 0 ? `${mon(d)} ${dd}` : String(dd), big: dd === 1 || i === 0 });
    else if (scale === 'week' && dow === 0) out.push({ at: i, text: `${mon(d)} ${dd}`, big: dd <= 7 });
    else if (scale === 'month' && dd === 1) out.push({ at: i, text: d.slice(5, 7) === '01' || i === 0 ? `${mon(d)} ${d.slice(0, 4)}` : mon(d), big: d.slice(5, 7) === '01' });
  }
  return out;
}

// ---------------- Charts ----------------

export type ChartType = 'bar' | 'line' | 'donut';
export interface ChartConfig { type: ChartType; by: string; value: string; how: 'sum' | 'avg' }
/** What the file says, checked; missing parts get sensible ones. */
export function cleanChart(raw: unknown, fallbackBy: string): ChartConfig {
  const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    type: o.type === 'line' || o.type === 'donut' ? o.type : 'bar',
    by: typeof o.by === 'string' && o.by ? o.by : fallbackBy,
    value: typeof o.value === 'string' && o.value ? o.value : 'count',
    how: o.how === 'avg' ? 'avg' : 'sum',
  };
}

/** The chart's bars (or slices, or points): one per value of `by` (a date gives one per month), with how many pages or the sum /
 *  average of a number column. Choices keep their own order and colors; dates go in time order; the rest biggest first. */
export function chartData(rows: { props: Props }[], c: ChartConfig, opts: { name: string; color: string }[] = [], isDate = false): { label: string; value: number; color?: string }[] {
  const groups = new Map<string, number[]>();
  const keyOf = (v: PropValue | undefined): string[] => {
    if (isDate) { const d = dayOf(v); return [d ? d.slice(0, 7) : '']; }
    if (Array.isArray(v)) return v.length ? v.map((x) => asText(x)) : [''];
    if (v === true || v === 'true') return ['Yes'];
    if (v === false || v === 'false') return ['No'];
    return [asText(v).trim()];
  };
  for (const r of rows) {
    const val = c.value === 'count' ? 1 : parseNum(r.props[c.value]);
    for (const k of keyOf(r.props[c.by])) {
      const l = groups.get(k) ?? [];
      if (val !== null) l.push(val);
      groups.set(k, l);
    }
  }
  const valueOf = (l: number[]) => (c.value === 'count' ? l.length : !l.length ? 0 : c.how === 'avg' ? l.reduce((a, b) => a + b, 0) / l.length : l.reduce((a, b) => a + b, 0));
  let out = [...groups.entries()].map(([label, l]) => ({ label, value: Math.round(valueOf(l) * 100) / 100, color: opts.find((o) => o.name === label)?.color }));
  const order = opts.map((o) => o.name);
  if (isDate) {
    // Every month between the first and last, so gaps show as zero.
    const months = out.map((x) => x.label).filter(Boolean).sort();
    if (months.length) {
      const all: string[] = [];
      for (let [y, m] = months[0].split('-').map(Number); `${y}-${String(m).padStart(2, '0')}` <= months[months.length - 1] && all.length < 240; m === 12 ? (y++, (m = 1)) : m++) all.push(`${y}-${String(m).padStart(2, '0')}`);
      out = [...all.map((k) => out.find((x) => x.label === k) ?? { label: k, value: 0, color: undefined }), ...out.filter((x) => !x.label)];
    }
  } else if (order.length) out.sort((a, b) => (order.indexOf(a.label) + 1 || 999) - (order.indexOf(b.label) + 1 || 999) || b.value - a.value);
  else out.sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  // Empty goes last; a month label reads "Dec 2026".
  out = [...out.filter((x) => x.label), ...out.filter((x) => !x.label)];
  return out.map((x) => ({ ...x, label: x.label ? (isDate ? new Date(Date.UTC(+x.label.slice(0, 4), +x.label.slice(5, 7) - 1, 1)).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }) : x.label) : 'No value' }));
}

/** Round numbers for a chart's side: 0 … a top just over the biggest value, in 4 or 5 steps. */
export function niceSteps(max: number): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / 4, mag = 10 ** Math.floor(Math.log10(raw)), f = raw / mag;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
  const out: number[] = [];
  for (let v = 0; v < max + step * 0.999 && out.length < 12; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}
