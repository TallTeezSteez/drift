// What Grammar remembers about how you write: the personal dictionary, the rules you turned off, word packs, pages
// that are not checked, and the suggestions you dismissed. It all lives in the notes folder (.drift/grammar.json), so
// it follows you between computers, the same way Typing Coach results do.
import { fs } from '../lib/fs';

export const GRAMMAR_FILE = '.drift/grammar.json';
export interface GrammarUser {
  words: string[];
  ignored_rules: string[];
  /** Word packs that are on ("hvac"). */
  packs: string[];
  /** Pages Grammar leaves alone, by path. */
  skip: string[];
  /** Scan pages (tagged scan, left alone by default) that the owner turned checking back on for, by path. */
  check: string[];
  /** Dismissed suggestions per page: path -> fingerprints. They stay dismissed until the words change. */
  dismissed: Record<string, string[]>;
}

/** No file grows without end: the newest of each are kept. */
const MAX_PER_PAGE = 150;
const MAX_PAGES = 300;

let state: GrammarUser = { words: [], ignored_rules: [], packs: [], skip: [], check: [], dismissed: {} };
let loaded: Promise<GrammarUser> | null = null;
const subs = new Set<() => void>();
const clean = (list: unknown): string[] => (Array.isArray(list) ? [...new Set(list.map((x) => String(x).trim()).filter(Boolean))] : []);
function cleanDismissed(v: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [path, list] of Object.entries(v as Record<string, unknown>).slice(-MAX_PAGES)) {
    const prints = clean(list).slice(-MAX_PER_PAGE);
    if (prints.length) out[path] = prints;
  }
  return out;
}

export function loadUser(): Promise<GrammarUser> {
  return (loaded ??= (async () => {
    try {
      if (await fs.exists(GRAMMAR_FILE)) {
        const j = JSON.parse(await fs.readText(GRAMMAR_FILE));
        state = { words: clean(j.words), ignored_rules: clean(j.ignored_rules), packs: clean(j.packs), skip: clean(j.skip), check: clean(j.check), dismissed: cleanDismissed(j.dismissed) };
      }
    } catch { /* a broken file just means an empty dictionary */ }
    return state;
  })());
}

let writing: Promise<void> = Promise.resolve();
/** quiet: nothing the checker cares about changed (a dismissal), so nobody is told to check again. */
function save(next: GrammarUser, quiet = false): Promise<void> {
  state = { ...next, words: [...next.words].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })), ignored_rules: [...next.ignored_rules].sort() };
  if (!quiet) subs.forEach((f) => f());
  // One write at a time, always with the newest state, so quick clicks can't land out of order.
  writing = writing.catch(() => {}).then(async () => {
    if (!(await fs.exists('.drift'))) await fs.mkdir('.drift');
    await fs.writeText(GRAMMAR_FILE, JSON.stringify(state, null, 2) + '\n');
  });
  return writing;
}

export const getUser = () => state;
export const onUserChange = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** Adds one word or many (a pasted list: anything that is not part of a word splits them). Returns how many were new. */
export async function addWords(text: string): Promise<number> {
  const have = new Set(state.words.map((x) => x.toLowerCase()));
  const fresh: string[] = [];
  for (const w of text.split(/[^A-Za-z0-9'\u2019-]+/).map((x) => x.replace(/^['\u2019-]+|['\u2019-]+$/g, ''))) {
    if (w.length < 2 || !/[A-Za-z]/.test(w) || have.has(w.toLowerCase())) continue;
    have.add(w.toLowerCase());
    fresh.push(w);
  }
  if (fresh.length) await save({ ...state, words: [...state.words, ...fresh] });
  return fresh.length;
}
export const addWord = (word: string) => addWords(word).then(() => {});
export const removeWord = (word: string) => save({ ...state, words: state.words.filter((x) => x.toLowerCase() !== word.trim().toLowerCase()) });
export const ignoreRule = (id: string) => (state.ignored_rules.includes(id) ? Promise.resolve() : save({ ...state, ignored_rules: [...state.ignored_rules, id] }));
export const restoreRule = (id: string) => save({ ...state, ignored_rules: state.ignored_rules.filter((x) => x !== id) });
export const setPack = (id: string, on: boolean) => save({ ...state, packs: on ? [...new Set([...state.packs, id])] : state.packs.filter((x) => x !== id) });

export const isSkipped = (path: string) => state.skip.includes(path);
export const isChecked = (path: string) => state.check.includes(path);
export const setChecked = (path: string, on: boolean) => save({ ...state, check: on ? [...new Set([...state.check, path])] : state.check.filter((x) => x !== path) });
export const setSkipped = (path: string, on: boolean) => save({ ...state, skip: on ? [...new Set([...state.skip, path])] : state.skip.filter((x) => x !== path) });

export const dismissedFor = (path: string): string[] => state.dismissed[path] ?? [];
export function addDismissed(path: string, print: string): Promise<void> {
  const list = dismissedFor(path);
  if (list.includes(print)) return Promise.resolve();
  const dismissed = { ...state.dismissed };
  delete dismissed[path]; // back in at the end: the newest pages are the ones kept
  dismissed[path] = [...list, print].slice(-MAX_PER_PAGE);
  for (const old of Object.keys(dismissed).slice(0, Math.max(0, Object.keys(dismissed).length - MAX_PAGES))) delete dismissed[old];
  return save({ ...state, dismissed }, true);
}
export function clearDismissed(path: string): Promise<void> {
  if (!state.dismissed[path]) return Promise.resolve();
  const dismissed = { ...state.dismissed };
  delete dismissed[path];
  return save({ ...state, dismissed }, true);
}
