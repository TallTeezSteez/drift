// Reminders and repeating to-dos, read from a page's plain text (Dec 20, 2026; design: docs/superpowers/specs/2026-12-20-last-round-design.md).
//   `- [ ] Call the Smiths (@2026-12-21 09:00)`  = a reminder (the Obsidian Reminder plugin's format)
//   `remind: 2026-12-21 09:00` in front matter    = a reminder for the whole page
//   `- [ ] Change the filter 📅 2027-01-01 🔁 every month` = ticking it adds the next one (the Obsidian Tasks plugin's format)
// Pure, and small on purpose: the page scan at startup reads lines through `remindersIn`.  npm run test:remind
import type { Props } from './tags';

export interface Reminder {
  /** The whole line as it is in the file (used to find it again: line numbers move). Empty for a page's own reminder. */
  line: string;
  /** Words to show: the line without its marks. */
  text: string;
  /** Local time, `YYYY-MM-DDTHH:mm`. */
  when: string;
  done: boolean;
}

const AT = /\(@(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}):(\d{2})(?:\s*([ap])\.?m\.?)?)?\)/i;
const TASK = /^(\s*(?:[-*+]|\d+[.)])\s+)\[([ xX])\]\s*/;

const pad = (n: number) => String(n).padStart(2, '0');
export const localStamp = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** `2026-12-21`, `2026-12-21 9:00`, `2026-12-21 9:00 pm`, `2026-12-21T21:00` → `2026-12-21T21:00` (no time = `dflt`). */
export function whenOf(day: string, h?: string, m?: string, ap?: string, dflt = '09:00'): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const [y, mo, d] = day.split('-').map(Number);
  const test = new Date(y, mo - 1, d);
  if (test.getMonth() !== mo - 1 || test.getDate() !== d) return null;
  if (h === undefined) return `${day}T${dflt}`;
  let hh = Number(h);
  const mm = Number(m ?? 0);
  if (ap) { const pm = ap.toLowerCase() === 'p'; if (hh === 12) hh = pm ? 12 : 0; else if (pm) hh += 12; }
  if (hh > 23 || mm > 59) return null;
  return `${day}T${pad(hh)}:${pad(mm)}`;
}

/** Every reminder in a page's text (front matter not included). Lines in code blocks don't count. */
export function remindersIn(body: string, dflt = '09:00'): Reminder[] {
  if (!body.includes('(@')) return [];
  const out: Reminder[] = [];
  let fence: string | null = null;
  for (const line of body.split('\n')) {
    const f = /^\s{0,3}(```|~~~)/.exec(line);
    if (f) { fence = fence === null ? f[1] : fence === f[1] ? null : fence; continue; }
    if (fence !== null) continue;
    const m = AT.exec(line);
    if (!m) continue;
    const when = whenOf(m[1], m[2], m[3], m[4], dflt);
    if (!when) continue;
    const task = TASK.exec(line);
    const text = line.replace(TASK, '').replace(/^\s*(?:[-*+]|\d+[.)]|#+|>)\s+/, '').replace(AT, '').replace(/\s*(?:📅|⏳|🛫|✅)\s*\d{4}-\d{2}-\d{2}/g, '').replace(/\s*🔁\s*every[^📅⏳🛫✅]*/i, '').replace(/\s+/g, ' ').trim();
    out.push({ line, text: text || 'Reminder', when, done: !!task && task[2] !== ' ' });
  }
  return out;
}

/** A page's own reminder from its front matter (`remind: 2026-12-21 09:00`). */
export function pageReminder(props: Props, name: string, dflt = '09:00'): Reminder | null {
  const v = props.remind;
  if (typeof v !== 'string') return null;
  const m = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}):(\d{2})(?:\s*([ap])\.?m\.?)?)?$/i.exec(v.trim());
  const when = m && whenOf(m[1], m[2], m[3], m[4], dflt);
  return when ? { line: '', text: name, when, done: false } : null;
}

/** A key that stays the same for one reminder, so it pops up once (and a snooze sticks to it). */
export const keyOf = (path: string, r: Reminder) => `${path}\u0000${r.line || '(page)'}\u0000${r.when}`;
