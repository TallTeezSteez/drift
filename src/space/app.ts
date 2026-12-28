// Shared spaces in the app: one `Space` (engine.ts) for each shared space that has its folder on this computer. Loaded only when
// there is one. Everything that touches files goes through fs.ts like the rest of Drift.
import { mergeDrawings, pageOfEdge } from '../lib/edgeParts';
import { fs, dirName, baseName, freeName, type Entry } from '../lib/fs';
import { conflictName, safeName, sameStamp } from '../lib/syncSafe';
import { spaceFolders, type HubInfo, type Server, type Workspace } from '../lib/spaceFolders';
import { writeIf } from '../lib/writeIf';
import { pageSession, join as joinRoom, type Session } from '../lib/collab';
import { Space, type Status, type SpaceHost } from './engine';
import { isText } from './merge';

const STATE = '.drift-space.json';
export interface Hooks {
  /** Rename on disk and everywhere in the app (open tabs, pins, tags). */
  rename(from: string, to: string): Promise<void>;
  /** A page is about to leave: close its tab and forget it. */
  forget(path: string): void;
  live(path: string): Session | undefined;
  head(path: string, head: string): void;
  askMany(space: string, n: number, total: number): Promise<'remove' | 'restore'>;
  changed(): void;
  status(all: Record<string, Status>): void;
  /** Live typing in this folder is about to stop (sync turned off, another server): let go of its open pages first. */
  ending(home: string): void;
  /** This computer as the server: its key and addresses, or null when nothing is shared from here. */
  hub(h: HubInfo | null): void;
}
interface One { id: string; home: string; space: Space; key: string; line: string; off(): void }

/** Everything under a folder in the tree, as paths inside it. */
function inside(list: Entry[], home: string, out: { p: string; m: number; s: number }[] = []) {
  for (const e of list) if (e.dir) inside(e.children ?? [], home, out); else out.push({ p: e.path.slice(home.length + 1), m: e.modified ?? 0, s: e.size ?? 0 });
  return out;
}
const find = (list: Entry[], path: string): Entry | undefined => { for (const e of list) { if (e.path === path) return e; if (path.startsWith(`${e.path}/`)) return find(e.children ?? [], path); } return undefined; };

/** Where a shared workspace is reached and the key to it. null = not shared, its server was removed, or this computer isn't sharing. */
export function whereIs(w: Workspace, servers: Server[], hub: HubInfo | null): { urls: string[]; key: string } | null {
  const s = w.share; if (!s) return null;
  if (s.on === 'pc') return hub ? { urls: hub.addresses, key: hub.key } : null;
  if (s.on === 'guest') return s.urls?.length && s.key ? { urls: s.urls, key: s.key } : null;
  const x = servers.find((v) => v.id === s.on); return x?.url && x.key ? { urls: [x.url], key: x.key } : null;
}

export class SpaceApp {
  private all = new Map<string, One>();
  private said: Record<string, Status> = {};
  private hooks: Hooks;
  constructor(hooks: Hooks) { this.hooks = hooks; }

  /** Start what should be running, stop what shouldn't. */
  set(all: Workspace[], servers: Server[], me: { name: string; color: string }): Promise<void> { return (this.turn = this.turn.then(() => this.put(all, servers, me)).catch(() => undefined)); }
  private turn: Promise<void> = Promise.resolve();
  private hub: HubInfo | null = null;
  private async put(all: Workspace[], servers: Server[], me: { name: string; color: string }) {
    const mine = all.filter((w) => w.share?.on === 'pc');
    let why = '';
    if (mine.length || this.hub) try { this.hub = await spaceFolders.share(mine.map((w) => w.share!.room)); } catch (e) { this.hub = null; why = String((e as Error).message ?? e); }
    this.hooks.hub(this.hub);
    const want = all.flatMap((w) => { const a = whereIs(w, servers, this.hub); return a ? [{ w, a, line: JSON.stringify([w.home, w.share, a, me]) }] : []; });
    for (const [id, x] of this.all) if (!want.some((y) => y.w.id === id && y.line === x.line)) { this.hooks.ending(x.home); x.off(); x.space.stop(); this.all.delete(id); }
    for (const id of Object.keys(this.said)) if (!this.all.has(id)) delete this.said[id];
    for (const w of all) if (w.share && !want.some((y) => y.w === w)) this.said[w.id] = { on: false, left: 0, tooBig: [], people: [], known: [], owner: null, problem: w.share.on === 'pc' ? `This computer can't share right now. ${why}`.trim() : 'Its server isn\'t set up here.' };
    for (const { w: m, a, line } of want) {
      if (this.all.has(m.id)) continue;
      const home = m.home;
      const space = new Space({ urls: m.share!.on === 'pc' ? [`ws://127.0.0.1:${this.hub!.port}`] : a.urls, key: a.key, room: m.share!.room, me, name: m.name, owner: m.share!.on !== 'guest', host: this.host(home, m.name) });
      this.all.set(m.id, { id: m.id, home, space, key: a.key, line, off: space.watch((s) => { this.said = { ...this.said, [m.id]: s }; this.hooks.status(this.said); }) });
      void space.start();
    }
    this.hooks.status({ ...this.said });
  }
  stop() { for (const x of this.all.values()) { x.off(); x.space.stop(); } this.all.clear(); this.said = {}; }
  private of(path: string): One | undefined { return [...this.all.values()].find((x) => path === x.home || path.startsWith(`${x.home}/`)); }
  /** Files changed on this computer (a save, a sync, a move). No path = look at all of them. */
  poke(path?: string) { for (const x of this.all.values()) if (!path || path.startsWith(`${x.home}/`)) void x.space.poke('disk'); }
  renamed(from: string, to: string) {
    const a = this.of(from), b = this.of(to);
    if (a && a === b) a.space.renamed(from.slice(a.home.length + 1), to.slice(a.home.length + 1)); else { if (a) a.space.removed(from.slice(a.home.length + 1)); if (b) void b.space.poke('disk'); }
  }
  removed(path: string) { const x = this.of(path); if (x && path !== x.home) x.space.removed(path.slice(x.home.length + 1)); }
  isOn(path: string) { return !!this.of(path)?.space.isOn(); }
  /** Which page is in front, so the others can see where you are. */
  at(path: string | null) { for (const x of this.all.values()) x.space.at(path?.startsWith(`${x.home}/`) ? x.space.idOf(path.slice(x.home.length + 1)) : null); }

  /** Who else has this page in front of them. */
  onPage(path: string) { const x = this.of(path), id = x?.space.idOf(path.slice(x.home.length + 1)); return id ? x!.space.now().people.filter((p) => p.at === id) : []; }

  /** Step 1 of opening a page live: everything written so far is on the server, and this computer has the newest. */
  async ready(path: string): Promise<string | null> {
    const x = this.of(path);
    if (!x || !(await x.space.settle())) return null;
    return x.space.idOf(path.slice(x.home.length + 1));
  }
  /** Step 2 for a page: right away, no waiting (nothing typed can slip in between). */
  page(path: string, id: string): Session | null {
    const x = this.of(path);
    return x && isText(path) ? pageSession(x.space.doc, x.space.provider, x.space.text(id), id, /\.txt$/i.test(path) ? 'txt' : 'md', baseName(path)) : null;
  }
  /** Step 2 for a document: a room of its own, filled from the file by whoever is first. */
  document(path: string, id: string, o: { name: string; color: string }): Promise<Session> {
    const x = this.of(path)!;
    return joinRoom({ ...o, server: x.space.provider.serverUrl, key: x.key, room: `${x.space.room.replace(/^drift-space-/, 'drift-live-')}-${id}`, kind: 'ddoc', title: baseName(path), seed: true });
  }

  private host(home: string, name: string): SpaceHost {
    const abs = (p: string) => `${home}/${p}`, h = this.hooks;
    const dir = async (p: string) => { const d = dirName(abs(p)); if (!(await fs.exists(d))) await fs.mkdir(d); };
    /** Folders left empty by a file that went away go too (to the Recycle Bin), up to the space itself. */
    const sweep = async (p: string) => {
      const tree = await fs.tree();
      let d = dirName(abs(p)), top: string | null = null;
      while (d !== home && d.startsWith(`${home}/`)) { const e = find(tree, d); if (!e || inside(e.children ?? [], home).length) break; top = d; d = dirName(d); }
      if (top) await fs.trash(top);
    };
    return {
      async scan() {
        if (!(await fs.exists(home))) throw new Error(`The folder for ${name} isn't there right now.`);
        const e = find(await fs.tree(), home);
        if (!e) throw new Error(`The folder for ${name} isn't there right now.`);
        return inside(e.children ?? [], home);
      },
      readText: (p) => fs.readStamped(abs(p)),
      async readBytes(p) {
        for (let i = 0; ; i++) { const a = await fs.stamp(abs(p)), data = await fs.readBytes(abs(p)), b = await fs.stamp(abs(p)); if (sameStamp(a, b) || i > 4) return { data, stamp: b }; }
      },
      async writeText(p, text, expect) { await dir(p); return writeIf(abs(p), text, expect); },
      async writeBytes(p, data, expect) {
        await dir(p);
        // Documents, boards and tables are text inside: those get the careful write. Pictures and PDFs: look, then write.
        if (/\.(ddoc|dbase|excalidraw|dcanvas|dform|svg|json|csv|html)$/i.test(p)) { try { return await writeIf(abs(p), new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data), expect); } catch (e) { if (!(e instanceof TypeError)) throw e; } }
        const now = await fs.stamp(abs(p));
        if (expect ? !sameStamp(now, expect) : now) return 'changed';
        await fs.writeBytes(abs(p), data);
        return fs.stamp(abs(p));
      },
      async rename(a, b) { await dir(b); await h.rename(abs(a), abs(b)); await sweep(a); },
      async trash(p) { h.forget(abs(p)); await fs.trash(abs(p)); await sweep(p); },
      async keepCopy(p) { await fs.copy(abs(p), await freeName(dirName(abs(p)), conflictName(baseName(p)))); },
      merge(p, mine, theirs) {
        if (!pageOfEdge(p)) return null;
        const t = new TextDecoder(), both = mergeDrawings(t.decode(mine), t.decode(theirs));
        return both === null ? null : new TextEncoder().encode(both);
      },
      loadState: async () => ((await fs.exists(abs(STATE))) ? fs.readText(abs(STATE)) : null),
      saveState: (s) => fs.writeText(abs(STATE), s),
      live(p) { const s = h.live(abs(p)); return !s ? null : s.kind !== 'ddoc' ? 'text' : s.lead() ? 'lead' : 'follow'; },
      onHead: (p, head) => h.head(abs(p), head),
      before: async (p, text) => { try { await (await import('../lib/history')).after(abs(p), text); } catch { /* history never gets in the way */ } },
      askMany: (n, total) => h.askMany(name, n, total),
      changed: h.changed,
    };
  }
}

// ---- Invites ---------------------------------------------------------------------------------------------------------------
/** u: addresses, k: key, r: room, n: the workspace's name, c: its color, b: who sent it, s: the server's name (none = it's their own computer). */
export interface Invite { u: string[]; k: string; r: string; n: string; c?: string; b?: string; s?: string }
const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
export const inviteText = (i: Invite) => `drift-space:${b64(JSON.stringify(i))}`;
export function readInvite(text: string): Invite | null {
  const m = /drift-space:([A-Za-z0-9+/=]+)/.exec(text.replace(/\s+/g, ''));
  if (!m) return null;
  try {
    const v = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0)))) as Invite;
    const u = Array.isArray(v.u) ? v.u.filter((x) => typeof x === 'string' && /^wss?:\/\/[^\s/@?#]+$/.test(x)).slice(0, 8) : [];
    return u.length && typeof v.k === 'string' && v.k.length >= 12 && /^drift-space-[a-z0-9-]{12,64}$/.test(v.r) && typeof v.n === 'string' && v.n.trim()
      ? { u, k: v.k, r: v.r, n: safeName(v.n, true).slice(0, 40) || 'Shared', c: /^var\(--[a-z]+\)$/.test(v.c ?? '') ? v.c : undefined, b: typeof v.b === 'string' ? v.b.slice(0, 40) : undefined, s: typeof v.s === 'string' ? v.s.slice(0, 40) : undefined } : null;
  } catch { return null; }
}
export function newRoom(): string {
  const part = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
  return `drift-space-${part()}-${part()}-${part()}`;
}
/** Does one of these addresses answer? null = yes, else why not in plain words. */
export async function reach(urls: string[], key: string): Promise<string | null> {
  const all = await Promise.all(urls.map((u) => checkServer(u, key)));
  return all.includes(null) ? null : all.find((x) => /key|version/.test(x ?? '')) ?? (urls.length > 1 ? 'Couldn\'t reach their computer. Drift has to be open there, and you both need to be on the same network or Tailscale.' : all[0]);
}
/** Is the server there, is the key right, and can it hold workspaces? null = all good, else what to fix in plain words. */
export function checkServer(server: string, key: string): Promise<string | null> {
  return new Promise((done) => {
    let ws: WebSocket;
    const end = (why: string | null) => { clearTimeout(t); try { ws?.close(); } catch { /* closed */ } done(why); };
    const t = setTimeout(() => end('No answer from that address. Is the server on, and is this computer on your home network or Tailscale?'), 8000);
    try { ws = new WebSocket(`${server.replace(/\/+$/, '')}/drift-space-check-check-check?key=${encodeURIComponent(key)}`); } catch { clearTimeout(t); return done('That address doesn\'t look right. It starts with ws:// like ws://192.168.1.50:1234'); }
    let opened = false;
    ws.binaryType = 'arraybuffer';
    ws.onmessage = () => end(null);
    ws.onopen = () => { opened = true; };
    ws.onclose = (e) => end(e.code === 4401 ? 'The key is wrong.' : e.code === 4403 ? 'The server is running the old version. It needs the new one for workspaces.' : opened ? 'The server closed the line.' : 'Couldn\'t reach that address. Is the server on, and is this computer on your home network or Tailscale?');
  });
}
