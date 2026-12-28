// Forms core: shared by Drift and Airflow Design. Master copy lives in Drift's forms-core/ (see README.md).
// Plain TypeScript only: nothing from either app may be imported here.
// A form is a small .dform JSON file. In Drift each answer is saved as its own .md file next to it,
// in "<form name> answers/", so answers stay plain files you own (readable in Obsidian).

export type QType =
  | 'short' | 'long' | 'number' | 'email' | 'phone' | 'date' | 'time'
  | 'dropdown' | 'choice' | 'checkbox' | 'yesno' | 'rating' | 'scale' | 'address' | 'grid' | 'text' | 'calc'
  | 'photo' | 'group';

type Rule = import('./logic').Rule;

export interface Question {
  id: string;
  type: QType;
  label: string;
  help?: string;
  placeholder?: string;
  required?: boolean;
  options?: string[]; // dropdown, choice, checkbox; grid = columns
  rows?: string[]; // grid rows
  other?: boolean; // choice/checkbox: add an "Other" box
  min?: number; // number, scale (low end), checkbox (pick at least)
  max?: number; // number, scale (high end), rating (stars), checkbox (pick at most), short/long (max characters)
  pattern?: string; // short: must match (regex)
  defaultValue?: string;
  showIf?: Rule; // only shows when this is true
  jumps?: Record<string, string>; // dropdown/choice/yesno/checkbox: answer → page id or '::end'
  formula?: string; // calc: e.g. {Tons} * 400
  // --- forms-core 2 (Airflow Design job forms) ---
  keep?: boolean; // keep wording: other tools read this label, so don't rename it
  check?: boolean; // yesno: a "done right?" check. Any shown check answered No makes ANY_CHECK = "No"
  either?: string; // required, but answering this other question (id) counts too ("type the model OR take the photo")
  buttons?: boolean; // choice: show answers as a row of buttons instead of a list
  items?: Question[]; // group: the questions in each copy (their showIf may point at siblings with "@id")
  countFrom?: string; // group: how many copies = the number answered here (question id); no countFrom = min copies
  prefix?: string; // group: answer keys are <prefix><n><item id>, e.g. s1n, s1sz (defaults to the group's id)
  unit?: string; // group: what one copy is called ("Run", "Damper", "Head")
  short?: string; // set on a group's copies: the wording inside the card (no "Run 2:" in front)
  // max (above) = most copies of a group
}

/** Pseudo question id: answers "No" while any shown "done right?" check is answered No. */
export const ANY_CHECK = '::anycheck';

export interface Page { id: string; title: string; desc?: string; items: Question[]; showIf?: Rule }

export interface FormDoc {
  drift: 1;
  kind: 'form';
  title: string;
  desc?: string;
  pages: Page[];
  thanks: string; // shown after Submit
  progress: boolean; // progress bar on multi-page forms
  saveAnswers: boolean; // save each answer as a file
  endings?: import('./logic').Ending[]; // different thank-you screens by answer (first match wins)
  share?: ShareInfo; // set once the form is shared by link
  // --- forms-core 2 ---
  core?: number; // format version: 2 once any of the extras below or the new question types are used
  key?: string; // short id another app knows the form by (Airflow: "hvac", "hsales"…)
  onePage?: boolean; // every page shows on one scroll as a section, one Submit at the bottom
  perSystem?: { label?: string; shared?: string[] }; // fill one copy per system ("System 2"…); shared ids are typed once for all
}

export const CORE_VERSION = 2;

export interface ShareInfo {
  id: string; // the link's id (random)
  open: boolean; // taking answers
  closesAt?: string; // ISO date-time: stops taking answers after this
  max?: number; // stop after this many answers
  password?: string; // people need it to open the form
  onePerDevice?: boolean;
  published?: string; // fingerprint of the form as last published
  lastId?: number; // newest answer already pulled into the folder
}

export type AnswerValue = string | string[] | Record<string, string> | number | null;
export type Answers = Record<string, AnswerValue>;

export interface SavedAnswer { path: string; at: number; answers: Answers; systems?: { name: string; answers: Answers }[] }

/** Extra systems on a per-system form (System 1 is the main answers). */
export type Systems = { name: string; answers: Answers }[];

let seq = 0;
export const qid = () => `q${Date.now().toString(36)}${(seq++).toString(36)}`;

export const TYPE_LABEL: Record<QType, string> = {
  short: 'Short answer', long: 'Paragraph', number: 'Number', email: 'Email', phone: 'Phone', date: 'Date', time: 'Time',
  dropdown: 'Dropdown', choice: 'Multiple choice', checkbox: 'Checkboxes', yesno: 'Yes / No', rating: 'Star rating',
  scale: 'Scale', address: 'Address', grid: 'Grid', text: 'Text block (no answer)', calc: 'Calculation',
  photo: 'Photo', group: 'Repeat group',
};
export const HAS_OPTIONS: QType[] = ['dropdown', 'choice', 'checkbox', 'grid'];

export function newQuestion(type: QType): Question {
  const q: Question = { id: qid(), type, label: type === 'text' ? 'Some words for the person filling this in.' : 'Untitled question' };
  if (type === 'dropdown' || type === 'choice' || type === 'checkbox') q.options = ['Option 1', 'Option 2'];
  if (type === 'grid') { q.options = ['Poor', 'OK', 'Good']; q.rows = ['Row 1', 'Row 2']; }
  if (type === 'rating') q.max = 5;
  if (type === 'scale') { q.min = 1; q.max = 10; }
  if (type === 'calc') { q.label = 'Total'; q.formula = ''; }
  if (type === 'photo') q.label = 'Photo: ';
  if (type === 'group') { q.label = 'Runs'; q.unit = 'Run'; q.max = 12; q.min = 1; q.items = [{ id: 'n', type: 'short', label: 'Room' }]; }
  return q;
}

export const NEW_FORM: FormDoc = {
  drift: 1, kind: 'form', title: 'Untitled form', desc: '',
  pages: [{ id: 'p1', title: 'Page 1', items: [{ id: 'q1', type: 'short', label: 'Your name', required: true }] }],
  thanks: 'Thanks! Your answers were sent.', progress: true, saveAnswers: true,
};

export function readForm(raw: string): FormDoc {
  try {
    const j = JSON.parse(raw || '{}');
    const pages: Page[] = Array.isArray(j.pages) && j.pages.length
      ? j.pages.map((p: any, i: number) => ({ ...p, id: String(p.id ?? `p${i + 1}`), title: String(p.title ?? `Page ${i + 1}`), desc: p.desc ?? '', items: Array.isArray(p.items) ? p.items.filter((q: any) => q && q.id && q.type) : [] }))
      : structuredClone(NEW_FORM.pages);
    return { ...NEW_FORM, ...j, drift: 1, kind: 'form', pages };
  } catch { return structuredClone(NEW_FORM); }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^[+()\-.\s\d]{7,}$/;

export function isEmpty(v: AnswerValue | undefined): boolean {
  if (v === null || v === undefined || v === '' || v === '\u0000') return true;
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === 'object') return Object.values(v).every((x) => !x);
  return false;
}

/** What's wrong with one answer, or '' if it's fine. */
export function check(q: Question, v: AnswerValue | undefined, all?: Answers): string {
  if (q.type === 'text' || q.type === 'calc' || q.type === 'group') return '';
  if (isEmpty(v)) {
    if (!q.required) return '';
    if (q.either && all && !isEmpty(all[q.either])) return '';
    if (q.type === 'photo') return q.either ? 'Add a photo or fill in the box it goes with.' : 'Add a photo.';
    return q.type === 'grid' ? 'Answer every row.' : 'This one is required.';
  }
  if (q.type === 'grid' && q.required && (q.rows ?? []).some((r) => !(v as Record<string, string>)?.[r])) return 'Answer every row.';
  if (q.type === 'address' && q.required) {
    const a = v as Record<string, string>;
    if (!a.street || !a.city) return 'Street and city are required.';
  }
  const s = typeof v === 'string' ? v : '';
  if (q.type === 'email' && !EMAIL.test(s)) return 'That doesn\'t look like an email.';
  if (q.type === 'phone' && !PHONE.test(s)) return 'That doesn\'t look like a phone number.';
  if (q.type === 'number') {
    const n = Number(s);
    if (Number.isNaN(n)) return 'Numbers only.';
    if (q.min !== undefined && n < q.min) return `At least ${q.min}.`;
    if (q.max !== undefined && n > q.max) return `At most ${q.max}.`;
  }
  if ((q.type === 'short' || q.type === 'long') && q.max && s.length > q.max) return `${q.max} characters max.`;
  if (q.type === 'short' && q.pattern) {
    try { if (!new RegExp(q.pattern).test(s)) return 'That isn\'t in the right format.'; } catch { /* bad pattern: ignore */ }
  }
  if (q.type === 'checkbox' && Array.isArray(v)) {
    if (q.min && v.length < q.min) return `Pick at least ${q.min}.`;
    if (q.max && v.length > q.max) return `Pick at most ${q.max}.`;
  }
  return '';
}

/** One answer as plain words (for the answer file, the table and CSV). */
export function asText(q: Question, v: AnswerValue | undefined): string {
  if (isEmpty(v)) return '';
  if (q.type === 'photo') { const n = Array.isArray(v) ? v.length : 1; return `${n} photo${n === 1 ? '' : 's'}`; }
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'object' && v) {
    if (q.type === 'address') { const a = v as Record<string, string>; return [a.street, a.city, a.state, a.zip].filter(Boolean).join(', '); }
    return Object.entries(v).map(([k, x]) => `${k}: ${x}`).join('; ');
  }
  if (q.type === 'rating') return `${v} / ${q.max ?? 5}`;
  return String(v);
}

/** Answerable questions, with every repeat group expanded to its most copies (for ids, columns and cleaning). */
export const answerQuestions = (f: FormDoc) => f.pages.flatMap((p) => p.items.flatMap((q) => (q.type === 'group' ? groupCopies(q, q.max ?? 12) : [q]))).filter((q) => q.type !== 'text');

/** One group's questions for copies 1..n, with real ids (<prefix><k><id>) and "@sibling" rules pointed at the same copy. */
export function groupCopies(g: Question, n: number): Question[] {
  const pre = g.prefix ?? g.id;
  const out: Question[] = [];
  for (let k = 1; k <= n; k++) for (const it of g.items ?? []) {
    const id = `${pre}${k}${it.id}`;
    const fix = (x: string) => (x.startsWith('@') ? `${pre}${k}${x.slice(1)}` : x);
    // "{n}" in an item's wording = the copy number ("Photo: head {n} data plate"); otherwise the unit goes in front.
    const own = it.label.includes('{n}') ? it.label.replace(/\{n\}/g, String(k)) : '';
    out.push({
      ...it, id, label: own || `${g.unit || 'Copy'} ${k}: ${it.label}`, short: own || it.label, either: it.either ? fix(it.either) : undefined,
      showIf: it.showIf ? { ...it.showIf, conds: it.showIf.conds.map((c) => ({ ...c, q: fix(c.q) })) } : undefined,
    });
  }
  return out;
}

/** How many copies of a group show for these answers. */
export function groupCount(g: Question, a: Answers): number {
  const hi = Math.max(1, g.max ?? 12);
  if (!g.countFrom) return Math.min(hi, Math.max(0, g.min ?? 1));
  const n = Math.floor(Number(a[g.countFrom]));
  return Number.isFinite(n) ? Math.min(hi, Math.max(0, n)) : 0;
}

/** True when a form uses anything only forms-core 2 understands (older Drift builds would drop it). */
export function needsCore2(f: FormDoc): boolean {
  return !!(f.onePage || f.perSystem || f.key) || allItems(f).some((q) => q.type === 'photo' || q.type === 'group' || q.keep || q.check || q.either || q.buttons);
}
const allItems = (f: FormDoc) => f.pages.flatMap((p) => p.items.flatMap((q) => [q, ...(q.items ?? [])]));
export const JUMPS: QType[] = ['dropdown', 'choice', 'yesno', 'checkbox'];

const MARK = 'drift-answer';

/** Answers can come from strangers (shared form links), so they're written as plain text: no HTML, no markdown tricks. */
const plain = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/([\\`*_[\]#|!~=$^%])/g, '\\$1');

/** Keeps only answers to real questions, in shapes Drift knows, with a size cap (for answers pulled from the web). */
export function cleanAnswers(f: FormDoc, a: unknown): Answers {
  const out: Answers = {};
  if (!a || typeof a !== 'object' || Array.isArray(a)) return out;
  const ids = new Set(answerQuestions(f).map((q) => q.id));
  const str = (x: unknown) => (typeof x === 'string' ? x.slice(0, 10_000) : typeof x === 'number' && Number.isFinite(x) ? String(x) : null);
  for (const [k, v] of Object.entries(a as Record<string, unknown>)) {
    if (!ids.has(k)) continue;
    if (v === null || typeof v === 'string') out[k] = v === null ? null : v.slice(0, 10_000);
    else if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (Array.isArray(v)) out[k] = v.slice(0, 200).map(str).filter((x): x is string => x !== null);
    else if (typeof v === 'object') {
      const o: Record<string, string> = {};
      for (const [kk, vv] of Object.entries(v as Record<string, unknown>).slice(0, 20)) { const t = str(vv); if (t !== null) o[kk.slice(0, 40)] = t; }
      out[k] = o;
    }
  }
  return out;
}

/** The .md file for one answer: easy to read, with the raw answers tucked in a comment at the end. */
export function answerFile(f: FormDoc, a: Answers, at: number, systems?: Systems): string {
  const d = new Date(at);
  const lines = [`# ${f.title}`, '', `Submitted ${d.toLocaleString()}`, ''];
  const qs = answerQuestions(f);
  const block = (x: Answers) => { for (const q of qs) if (q.id in x) lines.push(`**${q.label}**`, '', plain(asText(q, x[q.id])).replace(/\n/g, '  \n') || '—', ''); }; // skipped questions are left out
  const extra = (systems ?? []).filter((s) => s && s.answers);
  if (extra.length) lines.push(`## ${plain(f.perSystem?.label || 'System')} 1`, '');
  block(a);
  for (const s of extra) { lines.push(`## ${plain(s.name)}`, ''); block(s.answers); }
  const raw = extra.length ? { at, answers: a, systems: extra } : { at, answers: a };
  // < and > are escaped too, so nothing in the answers can end or fake this comment.
  lines.push(`<!-- ${MARK} ${JSON.stringify(raw).replace(/--/g, '-\\u002d').replace(/</g, '\\u003c').replace(/>/g, '\\u003e')} -->`, '');
  return lines.join('\n');
}

export function parseAnswerFile(path: string, raw: string): SavedAnswer | null {
  // The real comment is the last one in the file (answer text above it can't hold one: < is escaped there).
  const all = [...raw.matchAll(new RegExp(`<!-- ${MARK} (.*) -->`, 'g'))];
  const m = all[all.length - 1];
  if (!m) return null;
  try {
    const j = JSON.parse(m[1]);
    const out: SavedAnswer = { path, at: Number(j.at) || 0, answers: j.answers ?? {} };
    if (Array.isArray(j.systems)) out.systems = j.systems.filter((x: any) => x && typeof x.answers === 'object').map((x: any) => ({ name: String(x.name ?? ''), answers: x.answers }));
    return out;
  } catch { return null; }
}

// A cell starting with = + - @ would run as a formula in Excel, so it gets a ' in front (Excel hides it).
const csvCell = (raw: string) => {
  const s = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function toCsv(f: FormDoc, rows: SavedAnswer[]): string {
  const qs = answerQuestions(f);
  const out = [['Submitted', ...qs.map((q) => q.label)].map(csvCell).join(',')];
  for (const r of rows) out.push([new Date(r.at).toLocaleString(), ...qs.map((q) => asText(q, r.answers[q.id]))].map(csvCell).join(','));
  return '﻿' + out.join('\r\n') + '\r\n'; // BOM so Excel reads it as UTF-8
}

export function stamp(at: number): string {
  const d = new Date(at);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
