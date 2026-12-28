// Talks to the Grammar engine. The engine normally lives in a background worker; if a worker can't start (old
// webview, odd host) it runs right here instead, so Grammar still works.
import type { CheckOptions, RewriteResult } from './engine';
import type { HarperState } from './harper';
import type { Checked, Kind, Request } from './worker';
// The 160,000-word list. Importing it as a URL keeps it out of every bundle: it is one file, fetched when Grammar starts.
import dictionaryUrl from './en.json.gz?url';

type Pending = { resolve(v: unknown): void; reject(e: Error): void };
type Body = Request extends infer R ? (R extends { id: number } ? Omit<R, 'id'> : never) : never;

let worker: Worker | null = null;
let local: ((req: Request) => unknown) | null = null;
let nextId = 1;
const pending = new Map<number, Pending>();
let ready: Promise<{ words: number }> | null = null;
/** Called when the optional second engine (Harper) finishes loading in the worker, or fails to. */
let onHarper: ((state: HarperState) => void) | null = null;
export const watchHarper = (f: (state: HarperState) => void) => { onHarper = f; };

function send<T>(body: Body, transfer: Transferable[] = []): Promise<T> {
  const req = { ...body, id: nextId++ } as Request;
  if (local) {
    try { return Promise.resolve(local(req) as T); } catch (e) { return Promise.reject(e as Error); }
  }
  return new Promise<T>((resolve, reject) => {
    pending.set(req.id, { resolve: resolve as (v: unknown) => void, reject });
    worker!.postMessage(req, transfer);
  });
}

async function useLocal(): Promise<void> {
  worker?.terminate();
  worker = null;
  local = (await import('./worker')).handle;
  for (const p of pending.values()) p.reject(new Error('Grammar restarted.'));
  pending.clear();
}

/** Starts the engine and loads the dictionary (once). Resolves with how many words it knows. */
export function startEngine(): Promise<{ words: number }> {
  if (ready) return ready;
  ready = (async () => {
    const res = await fetch(new URL(dictionaryUrl, document.baseURI));
    if (!res.ok) throw new Error("Couldn't load the dictionary.");
    const dictionary = await res.arrayBuffer();
    try {
      worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: unknown; error?: string; event?: string; state?: HarperState }>) => {
        if (e.data.event === 'harper') { onHarper?.(e.data.state ?? 'error'); return; }
        const p = pending.get(e.data.id);
        if (!p) return;
        pending.delete(e.data.id);
        if (e.data.ok) p.resolve(e.data.result); else p.reject(new Error(e.data.error));
      };
      const failed = new Promise<never>((_, reject) => { worker!.onerror = () => reject(new Error('worker')); });
      return await Promise.race([send<{ words: number }>({ type: 'load', dictionary: dictionary.slice(0) }), failed]);
    } catch {
      await useLocal();
      return send<{ words: number }>({ type: 'load', dictionary });
    }
  })();
  ready.catch(() => { ready = null; });
  return ready;
}

export const grammarApi = {
  async setUser(words: string[], ignored: string[]): Promise<void> { await startEngine(); await send({ type: 'user', words, ignored }); },
  async check(text: string, kind: Kind, options: CheckOptions, harper?: { picky: boolean }): Promise<Checked> { await startEngine(); return send({ type: 'check', text, kind, options, harper }); },
  async rewrite(text: string, kind: Kind, mode: string, options: CheckOptions): Promise<RewriteResult> { await startEngine(); return send({ type: 'rewrite', text, kind, mode, options }); },
  async voice(text: string): Promise<string> { await startEngine(); return send({ type: 'voice', text }); },
};
