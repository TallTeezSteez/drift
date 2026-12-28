/// <reference lib="webworker" />
// The Grammar engine runs here, off the main thread, so typing never waits for a check.
import { gunzipSync } from 'fflate';
import { GrammarEngine, postprocessTranscript, protectedRanges, withFindings, type CheckOptions, type CheckResult } from './engine';
import { harperLint, harperState, pickHarper, setHarperWords, startHarper, type HarperState } from './harper';
import { listStarts, markdownProtected } from './markdown';

export type Kind = 'md' | 'txt' | 'doc';
export type Request =
  | { id: number; type: 'load'; dictionary: ArrayBuffer }
  | { id: number; type: 'user'; words: string[]; ignored: string[] }
  | { id: number; type: 'check'; text: string; kind: Kind; options: CheckOptions; harper?: { picky: boolean } }
  | { id: number; type: 'rewrite'; text: string; kind: Kind; mode: string; options: CheckOptions }
  | { id: number; type: 'voice'; text: string };

/** A check result, plus where the optional second engine stands. */
export type Checked = CheckResult & { harper: HarperState };

let engine: GrammarEngine | null = null;
let ignored: string[] = [];
/** Set by the worker shell: tells the app Harper finished loading (or failed), so open pages get checked again. */
let harperDone: (() => void) | null = null;

/** The word list as shipped is gzipped JSON; some servers unpack it on the way, so accept both. */
export function parseDictionary(buf: ArrayBuffer): Record<string, number> {
  let bytes = new Uint8Array(buf);
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = gunzipSync(bytes);
  return JSON.parse(new TextDecoder().decode(bytes));
}

function withMarkdown(text: string, kind: Kind, options: CheckOptions): CheckOptions {
  if (kind === 'doc') return options;
  // A list line may start with a small letter in a note or a text file; markdown marks are only skipped in notes.
  if (kind === 'txt') return { ...options, soft_starts: listStarts(text) };
  return { ...options, protect: [...(options.protect ?? []), ...markdownProtected(text)], soft_starts: listStarts(text) };
}

async function check(req: Extract<Request, { type: 'check' }>): Promise<Checked> {
  const options = withMarkdown(req.text, req.kind, req.options);
  const base = engine!.check(req.text, options);
  // Harper only runs in the background worker: on the main thread it would make typing wait.
  if (!req.harper) return { ...base, harper: 'off' };
  if (!harperDone) return { ...base, harper: 'error' };
  if (harperState() === 'off') startHarper(harperDone);
  if (harperState() !== 'ready') return { ...base, harper: harperState() };
  try {
    const found = await harperLint(req.text, req.kind === 'md', String(options.dialect || 'en-US'), req.harper.picky);
    const add = pickHarper(found, base.findings, { categories: options.categories, ignored: [...(options.ignored_rules ?? []), ...ignored], protect: protectedRanges(req.text, options.protect) });
    return { ...withFindings(base, add, options.max_findings), harper: 'ready' };
  } catch {
    return { ...base, harper: 'error' };
  }
}

export function handle(req: Request): unknown {
  if (req.type === 'load') {
    engine = new GrammarEngine(parseDictionary(req.dictionary));
    return { words: engine.spell.size };
  }
  if (req.type === 'voice') return postprocessTranscript(req.text);
  if (!engine) throw new Error('The dictionary is still loading.');
  if (req.type === 'user') { engine.setUser(req.words, req.ignored); ignored = req.ignored; setHarperWords(req.words); return true; }
  if (req.type === 'check') return check(req);
  return engine.rewrite(req.text, req.mode, withMarkdown(req.text, req.kind, req.options));
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  harperDone = () => (self as unknown as Worker).postMessage({ event: 'harper', state: harperState() });
  self.onmessage = async (e: MessageEvent<Request>) => {
    try {
      (self as unknown as Worker).postMessage({ id: e.data.id, ok: true, result: await handle(e.data) });
    } catch (err) {
      (self as unknown as Worker).postMessage({ id: e.data.id, ok: false, error: String((err as Error)?.message ?? err) });
    }
  };
}
