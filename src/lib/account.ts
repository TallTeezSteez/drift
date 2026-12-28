// Drift accounts, the app side (loaded only by Settings › Account and sharing). Talks to the Drift site's api/account.ts.
// The sign-in token lives in Drift's settings on this computer (never in the notes folder) and goes only to the Drift site.
import { DRIFT_SITE, getSettings, setSettings } from './settings';

export interface Person { email: string; name: string }
export const siteOf = () => ((getSettings().formsServer ?? '').trim() || DRIFT_SITE).replace(/\/+$/, '');

async function call<T>(action: string, data: Record<string, unknown> = {}, withKey = false): Promise<T> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (withKey) headers['x-drift-key'] = getSettings().formsKey ?? '';
  let res: Response;
  try { res = await fetch(`${siteOf()}/api/account`, { method: 'POST', headers, body: JSON.stringify({ action, ...data }) }); }
  catch { throw new Error('Couldn\'t reach the Drift site. Check the internet connection.'); }
  const out = await res.json().catch(() => ({}));
  if (res.status === 401 && data.token) setSettings({ account: undefined }); // the sign-in ended (password changed elsewhere, removed)
  if (!res.ok) throw new Error(out.error || `The Drift site said ${res.status}.`);
  return out as T;
}

export async function signIn(email: string, password: string): Promise<void> {
  const r = await call<{ token: string; email: string; name: string; mustChange: boolean }>('signin', { email, password });
  const s = getSettings();
  setSettings({ account: { token: r.token, email: r.email, name: r.name, mustChange: r.mustChange }, ...(s.shareName?.trim() ? {} : { shareName: r.name }) });
}
/** Make a new account and sign in with it on this computer. */
export async function signUp(name: string, email: string, password: string): Promise<void> {
  const r = await call<{ token: string; email: string; name: string; mustChange: boolean }>('signup', { name, email, password });
  const s = getSettings();
  setSettings({ account: { token: r.token, email: r.email, name: r.name, mustChange: false }, ...(s.shareName?.trim() ? {} : { shareName: r.name }) });
}
const token = () => getSettings().account?.token ?? '';
export async function signOut(): Promise<void> {
  try { await call('signout', { token: token() }); } catch { /* signed out here either way */ }
  setSettings({ account: undefined });
}
export async function changePassword(old: string, password: string): Promise<void> {
  await call('password', { token: token(), old, password });
  const a = getSettings().account;
  if (a) setSettings({ account: { ...a, mustChange: false } });
}
export const people = async () => (await call<{ people: Person[] }>('people', { token: token() })).people;
/** The owner's Drift only (it holds the site key): who has an account, add or reset someone, remove someone. */
export const ownerPeople = async () => (await call<{ people: Person[] }>('owner-people', {}, true)).people;
export const addPerson = (name: string, email: string, password: string) => call('add', { name, email, password }, true);
export const removePerson = (email: string) => call('remove', { email }, true);

/** Live pages shared by name (step 2). `claim` marks a page as this person's when it first goes live. */
export interface Share { room: string; title: string; kind: string; by: string }
export const claim = (room: string, title: string, kind: string) => call('claim', { token: token(), room, title, kind });
export const shareTo = async (to: string, room: string, title: string, kind: string) => (await call<{ name: string }>('share', { token: token(), to, room, title, kind })).name;
export const inbox = async () => (await call<{ shares: Share[] }>('inbox', { token: token() })).shares;
export const seen = (room: string) => call('seen', { token: token(), room });
