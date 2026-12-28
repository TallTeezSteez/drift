// Sharing a form by link: talks to the Drift Forms site (forms-web + api/, on Vercel, answers in Neon).
// Drift publishes the form, then pulls new answers into the folder as .md files (the folder stays the real copy).
import { getSettings } from '../lib/settings';
import type { Answers, FormDoc, ShareInfo } from './types';

export interface ServerAnswer { id: number; at: number; answers: Answers }

const base = () => (getSettings().formsServer ?? '').trim().replace(/\/+$/, '');
export const shareReady = () => !!base() && !!getSettings().formsKey;
export const shareLink = (s: ShareInfo) => `${base()}/f/${s.id}`;

export function newShareId(): string {
  const b = crypto.getRandomValues(new Uint8Array(9));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_');
}

/** A fingerprint of the form, to show "changes not published yet". */
export function fingerprint(f: FormDoc): string {
  const { share, ...rest } = f;
  const s = JSON.stringify({ rest, s: share && { ...share, published: undefined, lastId: undefined } });
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!base()) throw new Error('Set the forms web address first (Share tab).');
  let res: Response;
  try {
    res = await fetch(base() + path, { ...init, headers: { 'content-type': 'application/json', 'x-drift-key': getSettings().formsKey ?? '', ...(init.headers ?? {}) } });
  } catch { throw new Error('Can\'t reach the forms site. Check the address and your internet.'); }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || `The forms site said ${res.status}.`);
  return j as T;
}

export const testServer = () => call<{ ok: boolean }>('/api/forms?ping=1', { method: 'POST', body: JSON.stringify({ action: 'ping' }) });

/** Sends the form and its share settings; the person filling it in only ever sees what's sent here. */
export async function publish(f: FormDoc): Promise<void> {
  const s = f.share!;
  const { share, ...def } = f;
  void share;
  await call('/api/forms', {
    method: 'POST',
    body: JSON.stringify({
      action: 'publish', id: s.id, def,
      settings: { open: s.open, closesAt: s.closesAt || null, max: s.max || null, password: s.password || null, onePerDevice: !!s.onePerDevice },
    }),
  });
}

export async function pull(s: ShareInfo): Promise<ServerAnswer[]> {
  const j = await call<{ answers: ServerAnswer[] }>('/api/forms', { method: 'POST', body: JSON.stringify({ action: 'answers', id: s.id, since: s.lastId ?? 0 }) });
  return j.answers ?? [];
}

export async function unpublish(s: ShareInfo): Promise<void> {
  await call('/api/forms', { method: 'POST', body: JSON.stringify({ action: 'unpublish', id: s.id }) });
}
