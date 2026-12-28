// Worked-out columns for tables (.dbase; Dec 18, 2026, the tables round; design: docs/superpowers/specs/2026-12-18-tables-round-design.md).
// Formulas, "Linked from" columns (two-way links) and rollups are worked out when the table is drawn and added to each row's
// properties, so sorting, filters, groups and totals use them like any other column. Nothing is written to pages.
// Pure: no app, no React.  npm run test:bases
import type { PropValue, Props } from '../lib/tags';
import { asText, dayOf, isoDay, parseNum, total, type TotalKind } from './baseMath';

export interface Row { path: string; name: string; props: Props; tags: string[]; modified?: number }
export interface BackLink { from: string }
export type RollKind = 'count' | 'filled' | 'sum' | 'avg' | 'min' | 'max' | 'earliest' | 'latest' | 'list' | 'checked';
export interface Rollup { via: string; prop: string; kind: RollKind }
export interface MoreConfig { formulas?: unknown; backlinks?: unknown; rollups?: unknown }

export const ROLL_LABEL: Record<RollKind, string> = {
  count: 'Count', filled: 'Count filled', sum: 'Sum', avg: 'Average', min: 'Lowest', max: 'Highest',
  earliest: 'Earliest', latest: 'Latest', list: 'List them', checked: '% checked',
};
const ROLL_KINDS = Object.keys(ROLL_LABEL) as RollKind[];
const NAME = /^[^\n\r{}[\]]{1,60}$/;

/** What the file says, checked: anything odd is left out (and stays in the file for a later Drift). */
export function cleanMore(c: MoreConfig): { formulas: Record<string, string>; backlinks: Record<string, BackLink>; rollups: Record<string, Rollup> } {
  const obj = (x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
  const formulas: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj(c.formulas))) if (NAME.test(k) && typeof v === 'string' && v.length <= 2000) formulas[k] = v;
  const backlinks: Record<string, BackLink> = {};
  for (const [k, v] of Object.entries(obj(c.backlinks))) { const f = obj(v).from; if (NAME.test(k) && typeof f === 'string' && f) backlinks[k] = { from: f }; }
  const rollups: Record<string, Rollup> = {};
  for (const [k, v] of Object.entries(obj(c.rollups))) {
    const r = obj(v);
    if (NAME.test(k) && typeof r.via === 'string' && typeof r.prop === 'string' && ROLL_KINDS.includes(r.kind as RollKind)) rollups[k] = { via: r.via, prop: r.prop, kind: r.kind as RollKind };
  }
  return { formulas, backlinks, rollups };
}

/** The page names a link property points at: `[[Name]]`, `[[Name|words]]`, or a list of them. */
export function linkNames(v: PropValue | undefined): string[] {
  const out: string[] = [];
  for (const x of Array.isArray(v) ? v : [v]) {
    if (typeof x !== 'string') continue;
    for (const m of x.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)) out.push(m[1].trim());
  }
  return out;
}
const key = (s: string) => s.trim().toLowerCase();
const stemOf = (p: string) => key(p.replace(/\.[^./]+$/, ''));

// ---------------- Formulas ----------------
// A small reader of its own: numbers, "text", true / false, columns (a plain name like price, or {Any name}), + - * / %,
// & joins text, = != < <= > >=, and / or / not, ( ), and the functions in FUNCS. Nothing else runs.

type Val = number | string | boolean | null;
type Node =
  | { t: 'lit'; v: Val }
  | { t: 'col'; name: string }
  | { t: 'un'; op: string; a: Node }
  | { t: 'bin'; op: string; a: Node; b: Node }
  | { t: 'call'; fn: string; args: Node[] };

export class FormulaError extends Error {}

function tokens(src: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '"' || c === '\u201c' || c === "'") {
      const close = c === '\u201c' ? '\u201d' : c;
      let j = i + 1, s = '';
      while (j < src.length && src[j] !== close && !(close === '"' && src[j] === '\u201d')) { if (src[j] === '\\' && j + 1 < src.length) j++; s += src[j]; j++; }
      if (j >= src.length) throw new FormulaError('A piece of text is missing its closing quote.');
      out.push('"' + s); i = j + 1; continue;
    }
    if (c === '{') {
      const j = src.indexOf('}', i);
      if (j < 0) throw new FormulaError('A {column name} is missing its closing }.');
      out.push('{' + src.slice(i + 1, j).trim()); i = j + 1; continue;
    }
    const two = src.slice(i, i + 2);
    if (['<=', '>=', '!=', '<>', '==', '&&', '||'].includes(two)) { out.push(two); i += 2; continue; }
    if ('+-*/%&=<>(),!'.includes(c)) { out.push(c); i++; continue; }
    const num = /^\d+(?:\.\d+)?|^\.\d+/.exec(src.slice(i));
    if (num) { out.push('#' + num[0]); i += num[0].length; continue; }
    const word = /^[A-Za-z_][A-Za-z0-9_.-]*/.exec(src.slice(i));
    if (word) { out.push(word[0]); i += word[0].length; continue; }
    throw new FormulaError(`Drift doesn't know the sign "${c}".`);
  }
  return out;
}

export function parseFormula(src: string): Node {
  if (!src.trim()) throw new FormulaError('The formula is empty.');
  const tk = tokens(src);
  let p = 0;
  const peek = () => tk[p];
  const take = (want?: string) => {
    const t = tk[p];
    if (want !== undefined && t?.toLowerCase() !== want) throw new FormulaError(t === undefined ? `Something is missing at the end (expected "${want}").` : `Expected "${want}" but found "${shown(t)}".`);
    p++; return t;
  };
  const shown = (t: string) => (t[0] === '"' ? `"${t.slice(1)}"` : t[0] === '#' ? t.slice(1) : t[0] === '{' ? `{${t.slice(1)}}` : t);
  const isWord = (t: string | undefined, w: string) => t !== undefined && t.toLowerCase() === w;
  // or < and < not < compare < & < + - < * / % < unary
  const orExpr = (): Node => { let a = andExpr(); while (isWord(peek(), 'or') || peek() === '||') { take(); a = { t: 'bin', op: 'or', a, b: andExpr() }; } return a; };
  const andExpr = (): Node => { let a = notExpr(); while (isWord(peek(), 'and') || peek() === '&&') { take(); a = { t: 'bin', op: 'and', a, b: notExpr() }; } return a; };
  const notExpr = (): Node => { if (isWord(peek(), 'not') || peek() === '!') { take(); return { t: 'un', op: 'not', a: notExpr() }; } return cmpExpr(); };
  const cmpExpr = (): Node => {
    let a = joinExpr();
    while (['=', '==', '!=', '<>', '<', '<=', '>', '>='].includes(peek() ?? '')) {
      const op = take(); a = { t: 'bin', op: op === '==' ? '=' : op === '<>' ? '!=' : op, a, b: joinExpr() };
    }
    return a;
  };
  const joinExpr = (): Node => { let a = addExpr(); while (peek() === '&') { take(); a = { t: 'bin', op: '&', a, b: addExpr() }; } return a; };
  const addExpr = (): Node => { let a = mulExpr(); while (peek() === '+' || peek() === '-') { const op = take(); a = { t: 'bin', op, a, b: mulExpr() }; } return a; };
  const mulExpr = (): Node => { let a = unary(); while (peek() === '*' || peek() === '/' || peek() === '%') { const op = take(); a = { t: 'bin', op, a, b: unary() }; } return a; };
  const unary = (): Node => (peek() === '-' ? (take(), { t: 'un', op: '-', a: unary() }) : peek() === '+' ? (take(), unary()) : atom());
  const atom = (): Node => {
    const t = take();
    if (t === undefined) throw new FormulaError('The formula ends too soon.');
    if (t === '(') { const e = orExpr(); take(')'); return e; }
    if (t[0] === '#') return { t: 'lit', v: Number(t.slice(1)) };
    if (t[0] === '"') return { t: 'lit', v: t.slice(1) };
    if (t[0] === '{') { if (!t.slice(1)) throw new FormulaError('{ } needs a column name inside.'); return { t: 'col', name: t.slice(1) }; }
    if (/^[A-Za-z_]/.test(t)) {
      const low = t.toLowerCase();
      if (low === 'true' || low === 'yes') return { t: 'lit', v: true };
      if (low === 'false' || low === 'no') return { t: 'lit', v: false };
      if (low === 'empty' && peek() !== '(') return { t: 'lit', v: null };
      if (peek() === '(') {
        take('(');
        const fn = low === 'prop' ? 'prop' : low;
        if (!Object.hasOwn(FUNCS, fn) && fn !== 'prop') throw new FormulaError(`There is no function called "${t}".`);
        const args: Node[] = [];
        if (peek() !== ')') { args.push(orExpr()); while (peek() === ',') { take(); args.push(orExpr()); } }
        take(')');
        if (fn === 'prop') {
          if (args.length !== 1 || args[0].t !== 'lit' || typeof args[0].v !== 'string') throw new FormulaError('prop() takes one column name in quotes, like prop("Due date").');
          return { t: 'col', name: args[0].v };
        }
        const [lo, hi] = FUNCS[fn].n;
        if (args.length < lo || args.length > hi) throw new FormulaError(`${fn}() takes ${lo === hi ? lo : hi === Infinity ? `${lo} or more` : `${lo} to ${hi}`} ${hi === 1 ? 'value' : 'values'}.`);
        return { t: 'call', fn, args };
      }
      return { t: 'col', name: t };
    }
    throw new FormulaError(`"${shown(t)}" can't go there.`);
  };
  const e = orExpr();
  if (p < tk.length) throw new FormulaError(`"${shown(tk[p])}" can't go there.`);
  return e;
}

const num = (v: Val, what = 'a number'): number => {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v === null || v === '') return 0;
  const n = parseNum(v);
  if (n === null) throw new FormulaError(`"${v}" isn't ${what}.`);
  return n;
};
const text = (v: Val) => (v === null ? '' : typeof v === 'number' ? String(Math.round(v * 1e9) / 1e9) : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : v);
const truthy = (v: Val) => !(v === null || v === false || v === 0 || v === '' || v === 'false' || v === 'No');
const day = (v: Val, fn: string): Date => {
  const d = dayOf(v);
  if (!d) throw new FormulaError(`${fn}() needs a date like 2026-12-31${v === null || v === '' ? ' (this one is empty)' : `, not "${text(v)}"`}.`);
  const [y, m, dd] = d.split('-').map(Number);
  return new Date(y, m - 1, dd);
};
const DAY = 86400000;
const between = (a: Date, b: Date) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / DAY);

interface Fn { n: [number, number]; help: string; f(a: Val[], today: Date): Val }
export const FUNCS: Record<string, Fn> = {
  if: { n: [2, 3], help: 'if(test, then, else)', f: () => null }, // worked out lazily in evalNode
  round: { n: [1, 2], help: 'round(number, places)', f: ([x, d]) => { const k = 10 ** Math.max(0, Math.min(10, d === undefined ? 0 : num(d))); return Math.round(num(x) * k) / k; } },
  floor: { n: [1, 1], help: 'floor(number)', f: ([x]) => Math.floor(num(x)) },
  ceil: { n: [1, 1], help: 'ceil(number)', f: ([x]) => Math.ceil(num(x)) },
  abs: { n: [1, 1], help: 'abs(number)', f: ([x]) => Math.abs(num(x)) },
  min: { n: [1, Infinity], help: 'min(a, b, …)', f: (a) => { const ns = a.filter((x) => x !== null && x !== '').map((x) => num(x)); return ns.length ? Math.min(...ns) : null; } },
  max: { n: [1, Infinity], help: 'max(a, b, …)', f: (a) => { const ns = a.filter((x) => x !== null && x !== '').map((x) => num(x)); return ns.length ? Math.max(...ns) : null; } },
  sum: { n: [1, Infinity], help: 'sum(a, b, …)', f: (a) => a.reduce<number>((s, x) => s + num(x), 0) },
  avg: { n: [1, Infinity], help: 'avg(a, b, …)', f: (a) => { const ns = a.filter((x) => x !== null && x !== '').map((x) => num(x)); return ns.length ? ns.reduce((s, x) => s + x, 0) / ns.length : null; } },
  len: { n: [1, 1], help: 'len(text)', f: ([x]) => text(x).length },
  upper: { n: [1, 1], help: 'upper(text)', f: ([x]) => text(x).toUpperCase() },
  lower: { n: [1, 1], help: 'lower(text)', f: ([x]) => text(x).toLowerCase() },
  trim: { n: [1, 1], help: 'trim(text)', f: ([x]) => text(x).trim() },
  concat: { n: [1, Infinity], help: 'concat(a, b, …)', f: (a) => a.map(text).join('') },
  contains: { n: [2, 2], help: 'contains(text, part)', f: ([x, y]) => text(x).toLowerCase().includes(text(y).toLowerCase()) },
  replace: { n: [3, 3], help: 'replace(text, find, with)', f: ([x, y, z]) => text(x).split(text(y)).join(text(z)) },
  left: { n: [2, 2], help: 'left(text, count)', f: ([x, n]) => text(x).slice(0, Math.max(0, num(n))) },
  right: { n: [2, 2], help: 'right(text, count)', f: ([x, n]) => { const k = Math.max(0, num(n)); return k ? text(x).slice(-k) : ''; } },
  empty: { n: [1, 1], help: 'empty(value)', f: ([x]) => x === null || text(x).trim() === '' },
  number: { n: [1, 1], help: 'number(text)', f: ([x]) => (x === null || x === '' ? null : num(x)) },
  text: { n: [1, 1], help: 'text(value)', f: ([x]) => text(x) },
  format: { n: [1, 2], help: 'format(number, places)', f: ([x, d]) => num(x).toLocaleString(undefined, { minimumFractionDigits: d === undefined ? 0 : num(d), maximumFractionDigits: d === undefined ? 2 : num(d) }) },
  today: { n: [0, 0], help: 'today()', f: (_, t) => isoDay(t) },
  days: { n: [1, 1], help: 'days(date): days from today (past = minus)', f: ([x], t) => between(t, day(x, 'days')) },
  daysbetween: { n: [2, 2], help: 'daysBetween(start, end)', f: ([a, b]) => between(day(a, 'daysBetween'), day(b, 'daysBetween')) },
  dateadd: { n: [2, 3], help: 'dateAdd(date, count, "days" | "weeks" | "months" | "years")', f: ([x, n, u]) => {
    const d = day(x, 'dateAdd'), k = num(n), unit = text(u ?? 'days').toLowerCase().replace(/s$/, '');
    if (unit === 'day') d.setDate(d.getDate() + k); else if (unit === 'week') d.setDate(d.getDate() + 7 * k);
    else if (unit === 'month') d.setMonth(d.getMonth() + k); else if (unit === 'year') d.setFullYear(d.getFullYear() + k);
    else throw new FormulaError('dateAdd() counts in "days", "weeks", "months" or "years".');
    return isoDay(d);
  } },
  year: { n: [1, 1], help: 'year(date)', f: ([x]) => day(x, 'year').getFullYear() },
  month: { n: [1, 1], help: 'month(date)', f: ([x]) => day(x, 'month').getMonth() + 1 },
  weekday: { n: [1, 1], help: 'weekday(date)', f: ([x]) => day(x, 'weekday').toLocaleDateString('en-US', { weekday: 'long' }) },
};
/** The functions, for the formula box's help line. */
export const FUNC_HELP = Object.values(FUNCS).map((f) => f.help);

/** A column's value inside a formula: numbers stay numbers, a checkbox is true / false, a list is its words joined. */
function fromProp(v: PropValue | undefined): Val {
  if (v === undefined || v === null) return null;
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  if (Array.isArray(v)) return v.map((x) => linkNames(x)[0] ?? x).join(', ');
  if (v === 'true') return true;
  if (v === 'false') return false;
  const l = linkNames(v);
  return l.length === 1 && v.trim().startsWith('[[') ? l[0] : v;
}

function evalNode(n: Node, col: (name: string) => Val, today: Date, depth = 0): Val {
  if (depth > 200) throw new FormulaError('The formula is too deep.');
  const go = (x: Node) => evalNode(x, col, today, depth + 1);
  switch (n.t) {
    case 'lit': return n.v;
    case 'col': return col(n.name);
    case 'un': { const a = go(n.a); return n.op === 'not' ? !truthy(a) : -num(a); }
    case 'call':
      if (n.fn === 'if') return truthy(go(n.args[0])) ? go(n.args[1]) : n.args[2] ? go(n.args[2]) : null;
      return FUNCS[n.fn].f(n.args.map(go), today);
    case 'bin': {
      if (n.op === 'and') return truthy(go(n.a)) && truthy(go(n.b));
      if (n.op === 'or') return truthy(go(n.a)) || truthy(go(n.b));
      const a = go(n.a), b = go(n.b);
      switch (n.op) {
        case '&': return text(a) + text(b);
        case '+': {
          // Text + anything joins (like most spreadsheets do with &); numbers add.
          if ((typeof a === 'string' && parseNum(a) === null && a !== '') || (typeof b === 'string' && parseNum(b) === null && b !== '')) return text(a) + text(b);
          return num(a) + num(b);
        }
        case '-': return num(a) - num(b);
        case '*': return num(a) * num(b);
        case '/': { const d = num(b); if (d === 0) throw new FormulaError('Dividing by zero.'); return num(a) / d; }
        case '%': { const d = num(b); if (d === 0) throw new FormulaError('Dividing by zero.'); return num(a) % d; }
        case '=': case '!=': case '<': case '<=': case '>': case '>=': {
          const both = (x: Val) => (typeof x === 'number' ? x : typeof x === 'string' && parseNum(x) !== null && !dayOf(x) ? parseNum(x) : null);
          const na = both(a), nb = both(b);
          let c: number;
          if (na !== null && nb !== null) c = na - nb;
          else if (typeof a === 'boolean' || typeof b === 'boolean') c = Number(truthy(a)) - Number(truthy(b));
          else c = text(a).toLowerCase().localeCompare(text(b).toLowerCase(), undefined, { numeric: true });
          return n.op === '=' ? c === 0 : n.op === '!=' ? c !== 0 : n.op === '<' ? c < 0 : n.op === '<=' ? c <= 0 : n.op === '>' ? c > 0 : c >= 0;
        }
      }
    }
  }
  return null;
}

/** One formula for one row: the value, or the error in words. `cols` = the row's properties (worked-out ones included). */
export function runFormula(src: string | Node, cols: Props, name: string, today = new Date()): { value: PropValue; error?: string } {
  try {
    const tree = typeof src === 'string' ? parseFormula(src) : src;
    const look = (k: string): Val => {
      const low = k.toLowerCase();
      if (low === 'name' || low === 'title') return name;
      const hit = Object.hasOwn(cols, k) ? k : Object.keys(cols).find((x) => x.toLowerCase() === low);
      return hit === undefined ? null : fromProp(cols[hit]);
    };
    const v = evalNode(tree, look, today);
    if (typeof v === 'number' && !Number.isFinite(v)) return { value: null, error: 'The answer is too big.' };
    return { value: typeof v === 'number' ? Math.round(v * 1e9) / 1e9 : v };
  } catch (e) {
    return { value: null, error: e instanceof FormulaError ? e.message : 'The formula could not be worked out.' };
  }
}

// ---------------- Links both ways, rollups, and the whole table ----------------

export interface Worked {
  /** Every row with its worked-out columns added to `props`. */
  rows: Row[];
  /** Formula mistakes: column -> what's wrong (from the first row that went wrong). */
  errors: Record<string, string>;
  /** What kind of value each worked-out column holds, for totals and the cell look. */
  kinds: Record<string, 'number' | 'date' | 'text' | 'links' | 'checkbox'>;
}

function rollup(kind: RollKind, values: (PropValue | undefined)[]): PropValue {
  switch (kind) {
    case 'list': return [...new Set(values.flatMap((v) => (Array.isArray(v) ? v : [v])).map((v) => linkNames(v as PropValue)[0] ?? asText(v as PropValue)).filter((s) => s.trim()))].join(', ');
    case 'checked': {
      if (!values.length) return null;
      const yes = values.filter((v) => v === true || v === 'true').length;
      return Math.round((yes / values.length) * 100);
    }
    case 'earliest': case 'latest': {
      const ds = values.map((v) => dayOf(v)).filter((d): d is string => !!d).sort();
      return ds.length ? (kind === 'earliest' ? ds[0] : ds[ds.length - 1]) : null;
    }
    default: {
      const t = total(kind as TotalKind, values);
      const n = t === '' ? null : parseNum(t.replace(/,/g, ''));
      return n;
    }
  }
}

/** All of a table's worked-out columns, for `rows` (the pages the table shows) using `all` (every page, for links). */
export function workOut(config: MoreConfig, rows: Row[], all: Row[], today = new Date()): Worked {
  const { formulas, backlinks, rollups } = cleanMore(config);
  const errors: Record<string, string> = {};
  const kinds: Worked['kinds'] = {};
  if (!Object.keys(formulas).length && !Object.keys(backlinks).length && !Object.keys(rollups).length) return { rows, errors, kinds };

  // Pages by name and by path stem, for links.
  const byName = new Map<string, Row[]>();
  for (const r of all) {
    for (const k of new Set([key(r.name), stemOf(r.path)])) { const l = byName.get(k); if (l) l.push(r); else byName.set(k, [r]); }
  }
  const target = (n: string) => byName.get(key(n))?.[0] ?? byName.get(key(n.split('/').pop() ?? n))?.[0];
  // Linked from: who points here through `from`. Built once per property.
  const incoming = new Map<string, Map<Row, Row[]>>();
  const into = (from: string) => {
    let m = incoming.get(from);
    if (!m) {
      m = new Map();
      for (const r of all) for (const n of linkNames(r.props[from])) { const t = target(n); if (t && t !== r) { const l = m.get(t); if (l) { if (!l.includes(r)) l.push(r); } else m.set(t, [r]); } }
      incoming.set(from, m);
    }
    return m;
  };
  const rowOf = new Map(all.map((r) => [r.path, r]));

  const out = rows.map((r) => {
    const me = rowOf.get(r.path) ?? r;
    const props: Props = { ...r.props };
    for (const [name, b] of Object.entries(backlinks)) {
      props[name] = (into(b.from).get(me) ?? []).map((x) => `[[${x.name}]]`).sort((a, z) => a.localeCompare(z, undefined, { numeric: true }));
      kinds[name] = 'links';
    }
    for (const [name, ru] of Object.entries(rollups)) {
      // Through a "Linked from" column of this table, or through one of the row's own link properties.
      const via = backlinks[ru.via] ? (into(backlinks[ru.via].from).get(me) ?? []) : linkNames(r.props[ru.via]).map(target).filter((x): x is Row => !!x);
      const seen = [...new Set(via)];
      props[name] = ru.kind === 'count' ? seen.length : rollup(ru.kind, seen.map((x) => x.props[ru.prop]));
      kinds[name] = ru.kind === 'list' ? 'text' : ru.kind === 'earliest' || ru.kind === 'latest' ? 'date' : 'number';
    }
    return { ...r, props };
  });

  // Formulas last, in the file's order, so one can use the one before it (and any link or rollup column).
  const trees = Object.entries(formulas).map(([name, src]) => {
    try { return { name, tree: parseFormula(src) as Node | null }; } catch (e) { errors[name] = (e as Error).message; return { name, tree: null }; }
  });
  const seenKinds: Record<string, Set<string>> = {};
  for (const r of out) {
    for (const { name, tree } of trees) {
      if (!tree) { r.props[name] = null; continue; }
      const got = runFormula(tree, r.props, r.name, today);
      r.props[name] = got.value;
      if (got.error && !errors[name]) errors[name] = `${r.name}: ${got.error}`;
      const v = got.value;
      if (v !== null && v !== '') (seenKinds[name] ??= new Set()).add(typeof v === 'number' ? 'number' : typeof v === 'boolean' ? 'checkbox' : dayOf(v) && String(v).length === 10 ? 'date' : 'text');
    }
  }
  for (const { name } of trees) {
    const s = seenKinds[name];
    kinds[name] = s && s.size === 1 ? ([...s][0] as Worked['kinds'][string]) : 'text';
  }
  return { rows: out, errors, kinds };
}

/** Names of every worked-out column, in order: links, rollups, formulas. */
export function workedNames(config: MoreConfig): string[] {
  const { formulas, backlinks, rollups } = cleanMore(config);
  return [...Object.keys(backlinks), ...Object.keys(rollups), ...Object.keys(formulas)];
}

// ---------------- Sub-items ----------------

/** The table's rows with sub-items under their parent: a row whose `subBy` link points at another row of the table goes right
 *  under it (keeping the table's order among brothers and sisters), one step further in. A loop (A under B under A) is broken
 *  by leaving the first one met at the top. `shut` = parents whose sub-items are folded away. */
export function nest<R extends Row>(rows: R[], subBy: string, shut: Set<string> = new Set()): { row: R; depth: number; kids: number }[] {
  const byName = new Map<string, R>();
  for (const r of rows) { const k = key(r.name); if (!byName.has(k)) byName.set(k, r); const s = stemOf(r.path); if (!byName.has(s)) byName.set(s, r); }
  const parentOf = new Map<R, R>();
  for (const r of rows) {
    const n = linkNames(r.props[subBy])[0];
    const p = n ? byName.get(key(n)) ?? byName.get(key(n.split('/').pop() ?? n)) : undefined;
    if (p && p !== r) parentOf.set(r, p);
  }
  // Break loops: walk up from each row; if it comes back to itself, cut its own link.
  for (const r of rows) {
    const seen = new Set<R>([r]);
    for (let p = parentOf.get(r); p; p = parentOf.get(p)) { if (seen.has(p)) { parentOf.delete(r); break; } seen.add(p); }
  }
  const kids = new Map<R | null, R[]>();
  for (const r of rows) { const p = parentOf.get(r) ?? null; const l = kids.get(p); if (l) l.push(r); else kids.set(p, [r]); }
  const out: { row: R; depth: number; kids: number }[] = [];
  const walk = (p: R | null, depth: number) => {
    for (const r of kids.get(p) ?? []) {
      const k = kids.get(r)?.length ?? 0;
      out.push({ row: r, depth, kids: k });
      if (k && !shut.has(r.path)) walk(r, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

// ---------------- Row templates ----------------

export interface RowTemplate { name: string; props: Props; body: string }
/** The table's templates, checked (a file may hold anything). */
export function cleanTemplates(raw: unknown): RowTemplate[] {
  if (!Array.isArray(raw)) return [];
  const out: RowTemplate[] = [];
  for (const t of raw) {
    if (!t || typeof t !== 'object') continue;
    const o = t as Record<string, unknown>;
    if (typeof o.name !== 'string' || !o.name.trim() || o.name.length > 80) continue;
    const props: Props = {};
    if (o.props && typeof o.props === 'object' && !Array.isArray(o.props)) {
      for (const [k, v] of Object.entries(o.props as Record<string, unknown>)) {
        if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' || v === null) props[k] = v as PropValue;
        else if (Array.isArray(v) && v.every((x) => typeof x === 'string')) props[k] = v as string[];
      }
    }
    out.push({ name: o.name.trim(), props, body: typeof o.body === 'string' ? o.body.slice(0, 200000) : '' });
  }
  return out.slice(0, 50);
}
