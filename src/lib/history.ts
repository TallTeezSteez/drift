// Version history (Obsidian's File recovery): older copies of a page as plain files in .drift/history/<page path>/.
// Loaded lazily by the save path in App.tsx; never in the startup bundle. Nothing here may fail or slow a save: the
// callers swallow errors and only `before` (once per page per run) is waited on.
import { fs, type Version } from './fs';
import { getSettings } from './settings';
import { decide, everyMinutes, keepCurrent, keepDays, MAX_BYTES, MAX_PER_PAGE, stampName, type Newest } from './historyRules';

export const historyOn = () => getSettings().historyOn !== false;

/** What is known about each page's newest copy (filled from the file side the first time it's needed). */
const newestOf = new Map<string, NonNullable<Newest>>();
/** One history job per page at a time, in order. */
const chain = new Map<string, Promise<unknown>>();
function queue<T>(path: string, job: () => Promise<T>): Promise<T> {
  const run = (chain.get(path) ?? Promise.resolve()).catch(() => undefined).then(job);
  chain.set(path, run);
  void run.finally(() => { if (chain.get(path) === run) chain.delete(path); }).catch(() => undefined);
  return run;
}

async function newest(path: string): Promise<Newest> {
  const known = newestOf.get(path);
  if (known) return known;
  const list = await fs.historyList(path);
  if (!list.length) return null;
  const n = { at: list[0].modified, text: null, name: list[0].name };
  newestOf.set(path, n);
  return n;
}
async function fill(path: string, n: NonNullable<Newest>) {
  if (n.text === null && n.name) n.text = await fs.historyRead(path, n.name);
}
async function keep(path: string, text: string) {
  const name = await fs.historySave(path, stampName(), text);
  newestOf.set(path, { at: Date.now(), text, name });
}

/** Rule 1: before the first save of a page this run. A page with no copies yet keeps what is on disk now. */
export function before(path: string): Promise<void> {
  if (!historyOn()) return Promise.resolve();
  return queue(path, async () => {
    if (newestOf.has(path)) return;
    if (await fs.historySeed(path, stampName())) newestOf.delete(path); // listed again when next needed
  });
}

/** Rule 2: after a save. Keeps the text when the newest copy is older than the interval and different. */
export function after(path: string, text: string): Promise<void> {
  // Too big for a copy: nothing to ask the file side (big whiteboards save often).
  if (!historyOn() || text.length > MAX_BYTES) return Promise.resolve();
  return queue(path, async () => {
    const every = everyMinutes(getSettings().historyEvery) * 60_000;
    let n = await newest(path);
    let d = decide(n, text, Date.now(), every);
    if (d === 'read' && n) { await fill(path, n); d = decide(n, text, Date.now(), every); }
    if (d === 'keep') await keep(path, text);
  });
}

/** Rule 3: before a Restore, keep the current text. 'kept' / 'same' = it is in history now; 'big' = it is not (too big).
 *  Throws when the copy couldn't be written. Restore must only go ahead on 'kept' or 'same'. */
export function keepNow(path: string, text: string): Promise<'kept' | 'same' | 'big'> {
  return queue(path, () => keepCurrent({
    // Ask the disk, not the cache: "same as the newest copy" has to be true right now.
    newest: () => { newestOf.delete(path); return newest(path); },
    fill: (n) => fill(path, n),
    save: (t) => keep(path, t),
  }, text));
}

/** A page's copies, newest first. */
export const list = (path: string): Promise<Version[]> => fs.historyList(path);
export const read = (path: string, name: string): Promise<string> => fs.historyRead(path, name);
export const gone = (): Promise<string[]> => fs.historyGone();

let housekept = false;
/** Once per start (idle, after the notes list loads) and then once a day: copies past `historyKeep` days and past 100
 *  per page go (the newest of each page always stays). Runs even with history off, so old copies still age out. */
export function housekeep() {
  if (housekept) return;
  housekept = true;
  const go = () => void fs.historyPrune(keepDays(getSettings().historyKeep), MAX_PER_PAGE).catch(() => 0);
  go();
  window.setInterval(go, 24 * 60 * 60 * 1000);
}
