// Forms flow logic: show-if rules, answer jumps, endings, {piping} and calculated fields.
import { ANY_CHECK, asText, groupCopies, groupCount, isEmpty, type AnswerValue, type Answers, type FormDoc, type Page, type Question } from './types';

export type Op = 'is' | 'is not' | 'contains' | 'answered' | 'empty' | '>' | '<' | '>=' | '<=' | 'answered, not';
export interface Cond { q: string; op: Op; value?: string }
export interface Rule { any?: boolean; conds: Cond[] } // any = OR, otherwise AND
export interface Ending { id: string; message: string; showIf?: Rule }

export const OPS: { op: Op; label: string; needs: boolean }[] = [
  { op: 'is', label: 'is', needs: true },
  { op: 'is not', label: 'is not', needs: true },
  { op: 'contains', label: 'contains', needs: true },
  { op: '>', label: 'is more than', needs: true },
  { op: '<', label: 'is less than', needs: true },
  { op: '>=', label: 'is at least', needs: true },
  { op: '<=', label: 'is at most', needs: true },
  { op: 'answered, not', label: 'is answered and is not', needs: true },
  { op: 'answered', label: 'is answered', needs: false },
  { op: 'empty', label: 'is blank', needs: false },
];
export const END = '::end';
/** Ops that compare numbers (not offered for pick-from-a-list questions). */
export const NUM_OPS: Op[] = ['>', '<', '>=', '<='];
/** The pseudo question rules use for "any done-right check is No". */
export const ANY_CHECK_Q: Question = { id: ANY_CHECK, type: 'yesno', label: 'Any "done right?" check' };

function testCond(c: Cond, v: AnswerValue | undefined, q: Question | undefined): boolean {
  const want = (c.value ?? '').trim().toLowerCase();
  const list = Array.isArray(v) ? v.map((x) => x.toLowerCase()) : null;
  const text = (q ? asText(q, v) : typeof v === 'string' ? v : '').toLowerCase();
  const raw = typeof v === 'string' || typeof v === 'number' ? String(v).toLowerCase() : text;
  switch (c.op) {
    case 'answered': return !isEmpty(v);
    case 'empty': return isEmpty(v);
    case 'is': return list ? list.includes(want) : raw === want;
    case 'is not': return list ? !list.includes(want) : raw !== want;
    case 'contains': return text.includes(want);
    case 'answered, not': return !isEmpty(v) && (list ? !list.includes(want) : raw !== want);
    case '>': case '<': case '>=': case '<=': {
      const a = Number(raw), b = Number(want);
      if (isEmpty(v) || Number.isNaN(a) || Number.isNaN(b)) return false;
      return c.op === '>' ? a > b : c.op === '<' ? a < b : c.op === '>=' ? a >= b : a <= b;
    }
  }
}

export function testRule(r: Rule | undefined, a: Answers, byId: Map<string, Question>): boolean {
  const conds = (r?.conds ?? []).filter((c) => c.q && byId.has(c.q)); // rules on a deleted question are ignored
  if (!conds.length) return true;
  const hit = (c: Cond) => testCond(c, a[c.q], byId.get(c.q));
  return r!.any ? conds.some(hit) : conds.every(hit);
}

export const allQuestions = (f: FormDoc) => f.pages.flatMap((p) => p.items);
/** Every question rules can point at: top level, each group's copies (up to its max) and the any-check pseudo question. */
export function ruleQuestions(f: FormDoc): Question[] {
  const out: Question[] = [];
  for (const q of allQuestions(f)) { out.push(q); if (q.type === 'group') out.push(...groupCopies(q, q.max ?? 12)); }
  if (out.some((q) => q.check)) out.push(ANY_CHECK_Q);
  return out;
}

/** Numbers and + - * / ( ) % only, after {Label} fields are swapped for their numbers. */
export function calc(formula: string, a: Answers, f: FormDoc): string {
  let bad = false;
  const expr = (formula ?? '').replace(/\{([^}]+)\}/g, (_, name: string) => {
    const q = findByName(f, name);
    const n = q ? Number(asNumber(a[q.id])) : NaN;
    if (Number.isNaN(n)) { bad = true; return '0'; }
    return `(${n})`;
  });
  if (bad || !expr.trim() || !/^[\d\s+\-*/().%]+$/.test(expr)) return '';
  try {
    // eslint-disable-next-line no-new-func
    const n = Function(`"use strict";return (${expr});`)() as number;
    if (typeof n !== 'number' || !Number.isFinite(n)) return '';
    return String(Math.round(n * 100) / 100);
  } catch { return ''; }
}
function asNumber(v: AnswerValue | undefined): string {
  if (Array.isArray(v)) return String(v.length);
  return typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[$,\s]/g, '') : '';
}
function findByName(f: FormDoc, name: string): Question | undefined {
  const n = name.trim().toLowerCase();
  return allQuestions(f).find((q) => q.id === name.trim() || q.label.trim().toLowerCase() === n);
}

/** "Thanks, {Your name}" → "Thanks, Jamie". */
export function pipe(text: string, a: Answers, f: FormDoc): string {
  if (!text || !text.includes('{')) return text;
  return text.replace(/\{([^}]+)\}/g, (m, name: string) => {
    const q = findByName(f, name);
    return q ? asText(q, a[q.id]) || '…' : m;
  });
}

/**
 * Works out what's showing right now: answers of hidden questions are dropped (in order, so a question that
 * depends on a hidden one hides too), and calculated fields are filled in.
 */
export function resolve(f: FormDoc, input: Answers) {
  const byId = new Map(ruleQuestions(f).map((q) => [q.id, q]));
  const a: Answers = {};
  const shownQ = new Set<string>();
  const shownP = new Set<string>();
  /** Each group's showing copies, in order: what the fill screen draws as one card per copy. */
  const copies = new Map<string, { k: number; qs: Question[] }[]>();
  const one = (q: Question) => {
    if (!testRule(q.showIf, a, byId)) return false;
    shownQ.add(q.id);
    if (q.type === 'calc') a[q.id] = calc(q.formula ?? '', a, f) || null;
    else if (input[q.id] !== undefined) a[q.id] = input[q.id];
    if (q.check && a[q.id] === 'No') a[ANY_CHECK] = 'No'; // the not-done box after it can show
    return true;
  };
  for (const p of f.pages) {
    const pageOn = testRule(p.showIf, a, byId);
    if (!pageOn) continue;
    for (const q of p.items) {
      if (q.type !== 'group') { one(q); continue; }
      if (!testRule(q.showIf, a, byId)) continue;
      shownQ.add(q.id);
      const n = groupCount(q, a), per = (q.items ?? []).length, list: { k: number; qs: Question[] }[] = [];
      const all = groupCopies(q, n);
      for (let k = 1; k <= n; k++) list.push({ k, qs: all.slice((k - 1) * per, k * per).filter(one) });
      copies.set(q.id, list);
    }
    if (p.items.some((q) => shownQ.has(q.id))) shownP.add(p.id);
  }
  delete a[ANY_CHECK]; // only for rules, never saved
  return { answers: a, shownQ, shownP, byId, copies };
}

/** The questions to check and save for one page: groups give their showing copies. */
export function pageQuestions(p: Page, r: ReturnType<typeof resolve>): Question[] {
  return p.items.filter((q) => r.shownQ.has(q.id)).flatMap((q) => (q.type === 'group' ? (r.copies.get(q.id) ?? []).flatMap((c) => c.qs) : [q]));
}

/** Where to go after a page: an answer jump if one fires (last one on the page wins), else the next showing page. */
export function nextPage(f: FormDoc, from: Page, a: Answers, shownP: Set<string>, shownQ: Set<string>): string {
  let target = '';
  for (const q of from.items) {
    if (!shownQ.has(q.id) || !q.jumps) continue;
    const v = a[q.id];
    const keys = Array.isArray(v) ? v : typeof v === 'string' ? [v] : [];
    for (const k of keys) if (q.jumps[k]) target = q.jumps[k];
  }
  if (target === END) return END;
  const i = f.pages.indexOf(from);
  if (target) {
    const j = f.pages.findIndex((p) => p.id === target);
    if (j > i) { // only forward; a hidden target means "the next showing page after it"
      for (let k = j; k < f.pages.length; k++) if (shownP.has(f.pages[k].id)) return f.pages[k].id;
      return END;
    }
  }
  for (let k = i + 1; k < f.pages.length; k++) if (shownP.has(f.pages[k].id)) return f.pages[k].id;
  return END;
}

export function ending(f: FormDoc, a: Answers): string {
  const byId = new Map(ruleQuestions(f).map((q) => [q.id, q]));
  const e = (f.endings ?? []).find((x) => (x.showIf?.conds.length ?? 0) > 0 && testRule(x.showIf, a, byId));
  return pipe(e?.message || f.thanks || 'Thanks!', a, f);
}

/** Short words for a rule, for the builder ("Shows if System type is Heat pump"). */
export function ruleText(r: Rule | undefined, byId: Map<string, Question>): string {
  const conds = (r?.conds ?? []).filter((c) => c.q);
  return conds.map((c) => {
    const q = byId.get(c.q);
    const op = OPS.find((o) => o.op === c.op);
    return `${q?.label ?? '(deleted question)'} ${op?.label ?? c.op}${op?.needs ? ` "${c.value ?? ''}"` : ''}`;
  }).join(r?.any ? ' OR ' : ' AND ');
}
