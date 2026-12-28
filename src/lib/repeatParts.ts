// Ticking and repeating (Dec 20, 2026): ticking a to-do, the next copy of a `🔁 every …` to-do, and repeating pages.
// Split from remindParts.ts so the page scan at startup doesn't carry it; loaded with the editor's page tools and when a reminder is done.
// Pure.  npm run test:remind
const TASK = /^(\s*(?:[-*+]|\d+[.)])\s+)\[([ xX])\]\s*/;
const pad = (n: number) => String(n).padStart(2, '0');

/** The line with its to-do ticked (and `✅ today` added), or the line untouched when it isn't a to-do. */
export function tick(line: string, today: string): string {
  const t = TASK.exec(line);
  if (!t || t[2] !== ' ') return line;
  return line.replace(TASK, `${t[1]}[x] `).replace(/\s*$/, '') + (line.includes('✅') ? '' : ` ✅ ${today}`);
}

// ---------------- Repeating ----------------

export type Every = { n: number; unit: 'day' | 'weekday' | 'week' | 'month' | 'year' };
/** `🔁 every week`, `every 2 weeks`, `every weekday`, `every month`, `every year` → how far. */
export function everyOf(line: string): Every | null {
  const m = /🔁\s*every\s+(?:(\d+)\s+)?(day|weekday|week|month|year)s?\b/i.exec(line);
  if (!m) return null;
  const n = Math.max(1, Math.min(365, Number(m[1] ?? 1)));
  return { n, unit: m[2].toLowerCase() as Every['unit'] };
}

/** A date moved on by one repeat. A month from Jan 31 is the last day of February (not March 3). */
export function stepDay(day: string, e: Every): string {
  const [y, mo, d] = day.split('-').map(Number);
  const dt = new Date(y, mo - 1, d, 12);
  if (e.unit === 'day') dt.setDate(dt.getDate() + e.n);
  else if (e.unit === 'week') dt.setDate(dt.getDate() + 7 * e.n);
  else if (e.unit === 'weekday') { let left = e.n; while (left > 0) { dt.setDate(dt.getDate() + 1); if (dt.getDay() !== 0 && dt.getDay() !== 6) left--; } }
  else {
    const months = e.unit === 'year' ? 12 * e.n : e.n;
    const target = new Date(dt.getFullYear(), dt.getMonth() + months, 1, 12);
    const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(d, last));
    dt.setTime(target.getTime());
  }
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

/** The next copy of a repeating to-do that was just ticked: unticked, `✅` dropped, every date moved on (the reminder, 📅 due,
 *  ⏳ scheduled, 🛫 start). With no date in it at all, the next one gets a 📅 date one repeat from today. Null when it doesn't repeat. */
export function nextOf(line: string, today: string): string | null {
  const e = everyOf(line);
  const t = TASK.exec(line);
  if (!e || !t) return null;
  let next = line.replace(TASK, `${t[1]}[ ] `).replace(/\s*✅\s*\d{4}-\d{2}-\d{2}/g, '');
  let moved = false;
  next = next.replace(/\(@(\d{4}-\d{2}-\d{2})/g, (_, d: string) => { moved = true; return `(@${stepDay(d, e)}`; });
  next = next.replace(/(📅|⏳|🛫)\s*(\d{4}-\d{2}-\d{2})/g, (_, mark: string, d: string) => { moved = true; return `${mark} ${stepDay(d, e)}`; });
  if (!moved) next = next.replace(/\s*$/, '') + ` 📅 ${stepDay(today, e)}`;
  return next.replace(/\s+$/, '');
}

/** Ticking a to-do in `before` (one line went from [ ] to [x]) and it repeats: where to put the next copy. Null = nothing to add. */
export function repeatAfterTick(before: string, after: string, today: string): { at: number; text: string } | null {
  const a = before.split('\n'), b = after.split('\n');
  if (a.length !== b.length) return null;
  let hit = -1;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { if (hit >= 0) return null; hit = i; }
  if (hit < 0) return null;
  const was = TASK.exec(a[hit]), now = TASK.exec(b[hit]);
  if (!was || !now || was[2] !== ' ' || now[2] === ' ') return null;
  const next = nextOf(b[hit], today);
  return next ? { at: hit, text: next } : null;
}

// ---------------- Repeating pages ----------------

export interface Repeat { source: string; every: 'day' | 'weekday' | 'week' | 'month'; on: number; dir: string; last: string }
/** `.drift/repeats.json`, checked. `on` = weekday 0-6 for 'week', day of the month 1-31 for 'month'. */
export function cleanRepeats(raw: unknown): Repeat[] {
  if (!Array.isArray(raw)) return [];
  const out: Repeat[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    if (typeof o.source !== 'string' || !/\.md$/i.test(o.source) || o.source.includes('..')) continue;
    const every = o.every === 'day' || o.every === 'weekday' || o.every === 'week' || o.every === 'month' ? o.every : null;
    if (!every) continue;
    const on = Number(o.on);
    out.push({
      source: o.source, every, on: Number.isFinite(on) ? Math.round(on) : 0,
      dir: typeof o.dir === 'string' && !o.dir.includes('..') ? o.dir : o.source.split('/').slice(0, -1).join('/'),
      last: typeof o.last === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.last) ? o.last : '',
    });
  }
  return out;
}
/** Whether a day is one of the repeat's days. */
export function isRepeatDay(r: Repeat, day: string): boolean {
  const [y, m, d] = day.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12);
  if (r.every === 'day') return true;
  if (r.every === 'weekday') return dt.getDay() !== 0 && dt.getDay() !== 6;
  if (r.every === 'week') return dt.getDay() === ((r.on % 7) + 7) % 7;
  const last = new Date(y, m, 0).getDate();
  return d === Math.min(Math.max(1, r.on), last);
}
/** The newest repeat day up to today that hasn't been made yet (missed days make only the newest copy), or null. */
export function dueDay(r: Repeat, today: string): string | null {
  const [y, m, d] = today.split('-').map(Number);
  for (let i = 0; i < 62; i++) {
    const dt = new Date(y, m - 1, d - i, 12);
    const day = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
    if (r.last && day <= r.last) return null;
    if (isRepeatDay(r, day)) return day;
  }
  return null;
}
/** How a repeat reads, for the list. */
export function repeatWords(r: Repeat): string {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  if (r.every === 'day') return 'Every day';
  if (r.every === 'weekday') return 'Every weekday';
  if (r.every === 'week') return `Every ${days[((r.on % 7) + 7) % 7]}`;
  const n = Math.max(1, r.on);
  return `Every month on the ${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
}
