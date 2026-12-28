// A shared space: keeps the space's folder on this computer in step with the server (server/relay), both ways.
//
// What the server holds (one Yjs document, room "drift-space-..."): `files` = id -> { p: path, k: 't' | 'b', f: front matter,
// h: fingerprint of the whole file, was: fingerprints before it, d: deleted at, by, at }, and the words of every page ('t') as the
// shared text `t:<id>`. Documents, boards, tables and pictures ('b') are whole files (files.ts).
//
// What this computer remembers (`State`, a hidden file in the folder): for each id, what was on disk the last time both sides
// agreed (for a page the words, else the fingerprint). Every round: 1. disk -> server: whatever differs from that memory was done
// here. 2. server -> disk: whatever differs from it was done elsewhere.
//
// Never lose anything:
//  - A file that isn't in the server's list is sent again, never deleted. Only an explicit "deleted" mark deletes, and then it goes
//    to the Recycle Bin. A page someone changed is brought back instead of deleted.
//  - The same lines changed on both sides, or the same document: the version here is kept as a conflict copy.
//  - Files are only written if they're still exactly what Drift last saw. Many gone at once = ask first. No folder = do nothing.
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { fastest, Files, fingerprint, MAX_FILE } from './files';
import { apply, isText, nextName, rebase, safePath, split } from './merge';

export interface Stamp { modified: number; size: number }
export interface DiskFile { p: string; m: number; s: number }
export interface SpaceHost {
  /** Every file in the space's folder. Throws when the folder isn't there. */
  scan(): Promise<DiskFile[]>;
  readText(p: string): Promise<{ text: string; stamp: Stamp | null }>;
  readBytes(p: string): Promise<{ data: Uint8Array; stamp: Stamp | null }>;
  /** Write only if the file is still `expect` (null = nothing there yet). 'changed' = nothing was written. */
  writeText(p: string, text: string, expect: Stamp | null): Promise<Stamp | null | 'changed'>;
  writeBytes(p: string, data: Uint8Array, expect: Stamp | null): Promise<Stamp | null | 'changed'>;
  rename(from: string, to: string): Promise<void>;
  trash(p: string): Promise<void>;
  /** Copies a file next to itself under a conflict name. */
  keepCopy(p: string): Promise<void>;
  /** Two versions of one file put together, or null when that can't be done for this kind (then both are kept). */
  merge?(p: string, mine: Uint8Array, theirs: Uint8Array): Uint8Array | null;
  loadState(): Promise<string | null>;
  saveState(s: string): Promise<void>;
  /** Open with live typing: 'text' = a page, 'lead' / 'follow' = a document (one computer sends it, the rest follow). */
  live(p: string): 'text' | 'lead' | 'follow' | null;
  /** The other person changed the tags or properties of a page that's open live. */
  onHead?(p: string, head: string): void;
  /** Before a page's words are replaced from outside (version history). Never fails. */
  before?(p: string, text: string): Promise<void>;
  /** A lot of pages are gone from the folder. Take them away from everyone, or bring them back? */
  askMany(n: number, total: number): Promise<'remove' | 'restore'>;
  changed?(): void;
}
interface Kept { p: string; m: number; s: number; t?: string; f?: string; h?: string; mine?: boolean; fo?: boolean }
interface State { v: 1; room: string; files: Record<string, Kept> }
export interface Status { on: boolean; left: number; problem: string | null; tooBig: string[]; people: { name: string; color: string; at: string | null }[]; known: string[]; owner: string | null }
type Info = Y.Map<unknown>;

const lower = (p: string) => p.toLowerCase();
const isCopy = (p: string) => /\.sync-conflict-/i.test(p);
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
const ORIGIN = 'space-disk';

export class Space {
  readonly doc = new Y.Doc();
  readonly provider: WebsocketProvider;
  readonly files: Y.Map<Info>;
  private store: Files;
  private state: State;
  private disk: Map<string, DiskFile> | null = null;
  private ready = false;
  private ended = false;
  private urls: string[];
  private key: string;
  private reached = false;
  private choosing = false;
  private running: Promise<void> | null = null;
  private again: 'no' | 'net' | 'disk' = 'no';
  private timer: ReturnType<typeof setTimeout> | null = null;
  private goneSince = new Map<string, number>();
  private asked = false;
  private status: Status = { on: false, left: 0, problem: null, tooBig: [], people: [], known: [], owner: null };
  private subs = new Set<(s: Status) => void>();
  private lastSaved = '';
  readonly room: string;
  private host: SpaceHost;
  private me: { name: string; color: string };

  constructor(o: { urls: string[]; key: string; room: string; me: { name: string; color: string }; host: SpaceHost; name?: string; owner?: boolean }) {
    this.room = o.room; this.host = o.host; this.me = o.me;
    this.files = this.doc.getMap('files');
    this.state = { v: 1, room: o.room, files: {} };
    this.urls = o.urls.map((u) => u.replace(/\/+$/, '')); this.key = o.key;
    this.store = new Files(() => this.provider.serverUrl, o.room, o.key);
    this.provider = new WebsocketProvider(this.urls[0], o.room, this.doc, { params: { key: o.key }, maxBackoffTime: 15_000, disableBc: true, connect: false });
    this.provider.awareness.setLocalStateField('user', { name: o.me.name, color: o.me.color, colorLight: `${o.me.color}33` });
    this.provider.on('sync', (ok: boolean) => {
      this.ready = ok;
      if (!ok) return;
      this.reached = true;
      const meta = this.doc.getMap('meta'); if (o.owner && !meta.get('owner')) meta.set('owner', o.me.name);
      if (!meta.get('name') && o.name) meta.set('name', o.name);
      const people = this.doc.getMap('people'); if (people.get(o.me.name) === undefined) people.set(o.me.name, Date.now());
      this.tell({ on: true, problem: null });
      void this.poke('disk', 0);
    });
    this.provider.on('status', (e: { status: string }) => { if (e.status !== 'connected') { this.ready = false; this.tell({ on: false }); } });
    this.provider.on('connection-close', (e: CloseEvent | null) => {
      const why = e?.code === 4401 ? 'The key is wrong.' : e?.code === 4403 ? 'That server needs its new version for workspaces.' : e?.code === 4404 ? 'This workspace isn\'t shared there any more.' : e?.code === 4500 ? 'The server can\'t read this workspace. Nothing was changed here.' : null;
      this.ready = false; this.tell({ on: false, ...(why ? { problem: why } : {}) });
      if (!this.reached) void this.choose(); // not at that address (any more): look at the others
      this.reached = false;
    });
    this.provider.awareness.on('change', () => this.tell({}));
    this.doc.on('update', (_u: Uint8Array, from: unknown) => { if (from !== ORIGIN) void this.poke('net', 400); });
  }
  async start() {
    try { const s = JSON.parse((await this.host.loadState()) ?? 'null'); if (s?.v === 1 && s.room === this.room && s.files) this.state = s; } catch { /* no memory yet: everything is compared fresh */ }
    await this.choose();
    if (!this.ended) this.provider.connect();
  }
  /** Someone's computer has more than one address (at home, over Tailscale): use the one that answers. */
  private async choose() {
    if (this.urls.length < 2 || this.choosing) return;
    this.choosing = true;
    const u = await fastest(this.urls, this.key);
    if (u && !this.ended) this.provider.serverUrl = u;
    this.choosing = false;
  }
  stop() { this.ended = true; this.ready = false; if (this.timer) clearTimeout(this.timer); this.store.close(); this.provider.destroy(); this.doc.destroy(); this.subs.clear(); }

  // ---- What the app asks ------------------------------------------------------------------------------------------------
  watch(f: (s: Status) => void) { this.subs.add(f); f(this.status); return () => { this.subs.delete(f); }; }
  now() { return this.status; }
  private tell(s: Partial<Status>) {
    const people = [...this.provider.awareness.getStates().entries()].filter(([id, st]) => id !== this.doc.clientID && st.user).map(([, st]) => ({ name: String(st.user.name).slice(0, 60), color: /^#[0-9a-f]{6}$/i.test(st.user.color) ? st.user.color : '#8FB6F2', at: typeof st.page === 'string' ? st.page : null }));
    const known = [...this.doc.getMap('people').keys()].filter((n) => n !== this.me.name);
    const owner = this.doc.getMap('meta').get('owner');
    const next = { ...this.status, ...s, people, known, owner: typeof owner === 'string' ? owner : null };
    if (JSON.stringify(next) === JSON.stringify(this.status)) return;
    this.status = next;
    for (const f of this.subs) f(next);
  }
  name(): string | null { const n = this.doc.getMap('meta').get('name'); return typeof n === 'string' ? n : null; }
  /** The id of a page in step with the server, or null. */
  idOf(p: string): string | null { return Object.entries(this.state.files).find(([id, f]) => f.p === p && this.live(id))?.[0] ?? null; }
  private live(id: string) { const e = this.files.get(id); return !!e && !e.get('d'); }
  text(id: string) { return this.doc.getText(`t:${id}`); }
  /** Which page this person is on, for the others. */
  at(id: string | null) { this.provider.awareness.setLocalStateField('page', id); }
  isOn() { return this.ready; }
  /** Runs a round now and waits for it. */
  async settle(): Promise<boolean> { if (!this.ready) return false; await this.poke('disk', 0); await this.running; return this.ready; }

  /** Drift itself renamed or moved something inside the space: the others get a rename, even if it's edited right after. */
  renamed(from: string, to: string) {
    for (const [id, f] of Object.entries(this.state.files)) {
      if (f.p !== from && !f.p.startsWith(from + '/')) continue;
      const p = to + f.p.slice(from.length), e = this.files.get(id);
      f.p = p;
      if (e && !e.get('d')) this.edit(() => { e.set('p', p); this.touch(e); });
    }
    void this.poke('disk');
  }
  /** Drift moved something to the Recycle Bin, after asking: it goes for everyone. */
  removed(path: string) {
    for (const [id, f] of Object.entries(this.state.files)) {
      if (f.p !== path && !f.p.startsWith(path + '/')) continue;
      const e = this.files.get(id);
      if (e) this.edit(() => { e.set('d', Date.now()); this.touch(e); });
      delete this.state.files[id];
    }
    void this.poke('disk');
  }

  /** Something changed on disk ('disk') or on the server ('net'): do a round soon. Rounds never overlap. */
  async poke(what: 'disk' | 'net', wait = 150): Promise<void> {
    if (this.ended) return;
    if (what === 'disk' || this.again === 'no') this.again = what;
    if (wait) { this.timer ??= setTimeout(() => { this.timer = null; void this.go(); }, wait); return; }
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    await this.go();
  }
  private go(): Promise<void> {
    return (this.running ??= (async () => {
      await Promise.resolve(); // or a round with nothing to do would end before `running` is set, and block every round after it
      try {
        while (this.again !== 'no' && this.ready && !this.ended) {
          const scan = this.again === 'disk' || !this.disk; this.again = 'no';
          await this.round(scan);
        }
      } catch (e) { if (!this.ended) { this.tell({ problem: String((e as Error).message ?? e) }); setTimeout(() => void this.poke('disk'), 5000); } } finally { this.running = null; if (this.again !== 'no' && this.ready && !this.ended) void this.poke(this.again, 50); }
    })());
  }

  // ---- One round ----------------------------------------------------------------------------------------------------------
  private async round(scan: boolean) {
    if (scan) {
      const list = await this.host.scan();
      this.disk = new Map(list.filter((f) => !isCopy(f.p) && safePath(f.p)).map((f) => [f.p, f]));
      await this.fromDisk();
    }
    if (!this.ready) return;
    this.sortOutNames();
    await this.toDisk();
    await this.remember();
    this.tell({ left: 0, problem: null });
  }
  private async remember() {
    const s = JSON.stringify(this.state);
    if (s !== this.lastSaved) { await this.host.saveState(s); this.lastSaved = s; }
  }
  private edit(f: () => void) { this.doc.transact(f, ORIGIN); }
  private touch(e: Info) { e.set('by', this.me.name); e.set('at', Date.now()); }

  private async fromDisk() {
    const disk = this.disk!, st = this.state.files;
    const mine = new Map(Object.entries(st).map(([id, f]) => [f.p, id]));
    const fresh = [...disk.values()].filter((f) => !mine.has(f.p));
    const missing = new Map(Object.entries(st).filter(([, f]) => !disk.has(f.p)));
    const big: string[] = [];
    // 1. New here: renamed (same words somewhere else, or only the capitals changed), already on the server, or really new.
    for (const f of fresh) {
      if (!this.ready) return;
      if (f.s > MAX_FILE) { big.push(f.p); continue; }
      const t = isText(f.p) && f.s < 2_000_000;
      const { body, head, data, h, stamp } = await this.read(f.p, t);
      let id = [...missing].find(([, m]) => lower(m.p) === lower(f.p))?.[0] ?? [...missing].find(([, m]) => (t ? m.t !== undefined && m.t === body && (m.f ?? '') === head && (body + head).trim() !== '' : m.h !== undefined && m.h === h))?.[0];
      if (id && this.live(id)) {
        const e = this.files.get(id)!, same = st[id];
        missing.delete(id); this.goneSince.delete(id);
        if (e.get('p') === same.p) this.edit(() => { e.set('p', f.p); this.touch(e); }); // else the other person renamed it too: theirs wins below
        st[id] = { ...same, p: f.p, m: 0, s: 0 };
        continue;
      }
      id = [...this.files.entries()].find(([x, e]) => !e.get('d') && !st[x] && typeof e.get('p') === 'string' && lower(e.get('p') as string) === lower(f.p))?.[0];
      if (id) {
        // It's on the server under the same name (joined again, or both made it). Same = fine. Different = keep this one as a copy.
        const e = this.files.get(id)!, kind = e.get('k');
        const same = kind === 't' ? t && this.text(id).toString() === body && (e.get('f') ?? '') === head : h !== undefined && e.get('h') === h;
        if (!same) await this.host.keepCopy(f.p);
        st[id] = { p: f.p, m: stamp?.modified ?? f.m, s: stamp?.size ?? f.s, ...(kind === 't' ? { t: t ? body : undefined, f: head } : { h: h ?? 'x' }) };
        if (kind === 't' && !t) st[id].t = '';
        continue;
      }
      id = newId();
      if (!t) await this.store.put(h!, data!);
      if (!this.ready) return;
      this.edit(() => {
        const e: Info = new Y.Map();
        e.set('p', f.p); e.set('k', t ? 't' : 'b'); this.touch(e);
        if (t) { e.set('f', head); if (body) this.text(id!).insert(0, body!); } else { e.set('h', h); e.set('was', []); }
        this.files.set(id!, e);
      });
      st[id] = { p: f.p, m: stamp?.modified ?? f.m, s: stamp?.size ?? f.s, ...(t ? { t: body, f: head } : { h, mine: true }) };
    }
    // 2. Gone here: only after it's been gone for a moment (a save swaps the file), and never a pile of them without asking.
    const gone: string[] = [], now = Date.now();
    for (const [id] of missing) {
      if (!this.live(id)) { if (!this.files.has(id)) delete st[id]; continue; } // not on the server: nothing to delete there
      const since = this.goneSince.get(id);
      if (since === undefined) { this.goneSince.set(id, now); setTimeout(() => void this.poke('disk'), 2500); } else if (now - since >= 2000) gone.push(id);
    }
    for (const id of this.goneSince.keys()) if (!missing.has(id)) this.goneSince.delete(id);
    if (gone.length) {
      const total = Object.keys(st).length;
      let remove = true;
      if (gone.length > 5 && gone.length * 3 > total) {
        if (this.asked) remove = false; else { this.asked = true; try { remove = (await this.host.askMany(gone.length, total)) === 'remove'; } finally { this.asked = false; } }
      }
      for (const id of gone) {
        this.goneSince.delete(id);
        // The other person changed it since: it comes back instead.
        const e0 = this.files.get(id)!, f = st[id], newer = e0.get('k') === 't' ? this.text(id).toString() !== (f.t ?? '') : e0.get('h') !== f.h;
        if (remove && !newer) this.edit(() => { const e = this.files.get(id); e?.set('d', Date.now()); if (e) this.touch(e); });
        delete st[id]; // not removed = it's fetched again below
      }
    }
    // 3. Changed here.
    for (const [id, f] of Object.entries(st)) {
      const d = disk.get(f.p), e = this.files.get(id);
      if (!d || !this.ready) continue;
      if (!e) { delete st[id]; void this.poke('disk'); continue; } // the server doesn't know it: send it again as new
      if (d.m === f.m && d.s === f.s) continue;
      if (d.s > MAX_FILE) { big.push(f.p); continue; }
      if (e.get('k') === 't') {
        const { body, head, stamp } = await this.read(f.p, true);
        const was = f.t ?? '', live = this.host.live(f.p) === 'text';
        const back = !!e.get('d') && (body !== was || head !== (f.f ?? ''));
        let clash = false;
        // While a page is open live its words come from the editor directly; the file only follows.
        const r = live || body === was ? null : rebase(was, body!, this.text(id).toString());
        if (r || head !== (f.f ?? '') || back) this.edit(() => {
          if (r) { const y = this.text(id); for (const x of r.edits) { if (x.to > x.from) y.delete(x.from, x.to - x.from); if (x.text) y.insert(x.from, x.text); } clash = r.clash; }
          if (head !== (f.f ?? '')) e.set('f', head);
          if (back) e.delete('d');
          this.touch(e);
        });
        if (clash) await this.host.keepCopy(f.p);
        Object.assign(f, { t: body, f: head, m: stamp?.modified ?? d.m, s: stamp?.size ?? d.s });
      } else {
        const { data, h, stamp } = await this.read(f.p, false);
        const live = this.host.live(f.p), at = { m: stamp?.modified ?? d.m, s: stamp?.size ?? d.s };
        if (h === f.h) { Object.assign(f, at); continue; }
        if (live === 'follow') { Object.assign(f, at, { h, fo: true, mine: false }); continue; } // the other computer sends this one
        const there = e.get('h') as string;
        if (h !== there && there !== f.h && live !== 'lead' && !f.fo) {
          if (await this.mergeIn(f, f.p, data!, there, at)) continue;
          await this.host.keepCopy(f.p); // both changed it: theirs takes the name, this one stays as a copy
          Object.assign(f, at, { h, mine: false, fo: true });
          continue;
        }
        if (h !== there) {
          await this.store.put(h!, data!);
          if (!this.ready) return;
          const first = e.get('h') as string;
          this.edit(() => { e.set('was', [first, ...((e.get('was') as string[]) ?? [])].slice(0, 40)); e.set('h', h); e.delete('d'); this.touch(e); });
        }
        Object.assign(f, at, { h, mine: true, fo: false });
      }
    }
    this.tell({ tooBig: big });
  }
  private async read(p: string, t: boolean): Promise<{ body?: string; head?: string; data?: Uint8Array; h?: string; stamp: Stamp | null }> {
    if (t) { const r = await this.host.readText(p), x = split(p, r.text); return { ...x, stamp: r.stamp }; }
    const r = await this.host.readBytes(p);
    return { data: r.data, h: await fingerprint(r.data), stamp: r.stamp };
  }

  /** Two pages with one name: the first id keeps it, the other gets " 2". Every computer comes to the same answer. */
  private sortOutNames() {
    const by = new Map<string, string[]>();
    this.files.forEach((e, id) => { const p = e.get('p'); if (!e.get('d') && safePath(p)) by.set(lower(p), [...(by.get(lower(p)) ?? []), id]); });
    for (const ids of by.values()) {
      if (ids.length < 2) continue;
      ids.sort();
      for (const id of ids.slice(1)) {
        const a = this.files.get(ids[0])!, e = this.files.get(id)!;
        const same = a.get('k') === e.get('k') && (e.get('k') === 't' ? this.text(ids[0]).toString() === this.text(id).toString() && (a.get('f') ?? '') === (e.get('f') ?? '') : a.get('h') === e.get('h'));
        this.edit(() => { if (same) { e.set('d', Date.now()); e.set('twin', ids[0]); } else { const p = nextName(e.get('p') as string, (x) => by.has(lower(x))); e.set('p', p); by.set(lower(p), [id]); } });
      }
    }
  }

  private async toDisk() {
    const st = this.state.files, disk = this.disk!;
    const taken = (p: string) => [...disk.keys()].find((x) => lower(x) === lower(p));
    let redo = false, did = false;
    const todo = [...this.files.entries()].filter(([id, e]) => this.differs(id, e));
    let left = todo.length;
    for (const [id, e] of todo) {
      if (!this.ready || this.ended) return;
      if (left > 3) this.tell({ left }); left--;
      const p = e.get('p'), f = st[id];
      if (e.get('d')) {
        if (!f) continue;
        const twin = e.get('twin');
        if (typeof twin === 'string' && this.live(twin) && !st[twin]) { st[twin] = f; delete st[id]; continue; } // same file, other id
        if (this.host.live(f.p)) { this.edit(() => { e.delete('d'); this.touch(e); }); continue; } // someone is writing in it here: it stays
        const d = disk.get(f.p);
        if (d) { if (d.m !== f.m || d.s !== f.s) { redo = true; continue; } await this.host.trash(f.p); disk.delete(f.p); did = true; }
        delete st[id];
        continue;
      }
      if (!safePath(p)) continue;
      if (f && f.p !== p) {
        const there = taken(p);
        if (there && there !== f.p) { redo = redo || !Object.values(st).some((x) => x.p === there); continue; } // busy: a later round, once that one has moved
        if (!disk.has(f.p)) continue;
        await this.host.rename(f.p, p);
        const d = disk.get(f.p)!; disk.delete(f.p); disk.set(p, { ...d, p }); f.p = p; did = true;
      }
      if (f && !disk.has(f.p)) continue; // gone here: fromDisk decides what that means
      if (e.get('k') === 't') {
        const body = this.text(id).toString(), head = String(e.get('f') ?? '');
        if (f && f.t === body && (f.f ?? '') === head) continue;
        if (f && this.host.live(f.p) === 'text') { if ((f.f ?? '') !== head) this.host.onHead?.(f.p, head); continue; }
        if (!f && taken(p)) { redo = true; continue; }
        if (f) await this.host.before?.(f.p, (f.f ?? '') + (f.t ?? ''));
        const r = await this.host.writeText(p, head + body, f ? { modified: f.m, size: f.s } : null);
        if (r === 'changed') { redo = true; continue; }
        st[id] = { p, t: body, f: head, m: r?.modified ?? 0, s: r?.size ?? 0 };
      } else {
        const h = e.get('h') as string;
        if (typeof h !== 'string' || (f && f.h === h)) continue;
        if (f && this.host.live(f.p)) continue;
        if (!f && taken(p)) { redo = true; continue; }
        // My last version isn't among the ones before theirs: they never saw it, so it's kept as a copy.
        if (f?.mine && f.h && !((e.get('was') as string[]) ?? []).includes(f.h)) {
          if (f.p === p && await this.mergeIn(f, p, (await this.host.readBytes(p)).data, h, { m: f.m, s: f.s })) { redo = true; continue; }
          await this.host.keepCopy(f.p); f.mine = false;
        }
        const data = await this.store.get(h);
        if (!data) continue; // not there (yet)
        const r = await this.host.writeBytes(p, data, f ? { modified: f.m, size: f.s } : null);
        if (r === 'changed') { redo = true; continue; }
        st[id] = { p, h, m: r?.modified ?? 0, s: r?.size ?? 0 };
      }
      disk.set(p, { p, m: st[id].m, s: st[id].s }); did = true;
    }
    if (did) this.host.changed?.();
    if (redo) setTimeout(() => void this.poke('disk'), 1200);
  }
  /** Both changed a file the app knows how to put together (a drawing): the two become one here, and it goes out as the next version of theirs. */
  private async mergeIn(f: Kept, p: string, mine: Uint8Array, there: string, at: { m: number; s: number }): Promise<boolean> {
    const theirs = this.host.merge && (await this.store.get(there)), both = theirs && this.host.merge!(p, mine, theirs);
    if (!both) return false;
    const r = await this.host.writeBytes(p, both, { modified: at.m, size: at.s });
    if (r === 'changed') { void this.poke('disk', 300); return true; } // drawn on again meanwhile: the next round puts them together
    const h = await fingerprint(both);
    // Known as theirs: a scan sees that the file differs from it and sends it (or nothing, when theirs already had it all).
    Object.assign(f, { h: there, mine: false, fo: false, m: h === there ? r?.modified ?? 0 : 0, s: h === there ? r?.size ?? 0 : 0 });
    this.disk?.set(p, { p, m: r?.modified ?? 0, s: r?.size ?? 0 });
    this.host.changed?.();
    if (h !== there) void this.poke('disk', 300);
    return true;
  }
  private differs(id: string, e: Info): boolean {
    const f = this.state.files[id];
    if (e.get('d')) return !!f;
    if (!f || f.p !== e.get('p')) return true;
    return e.get('k') === 't' ? f.t !== this.text(id).toString() || (f.f ?? '') !== String(e.get('f') ?? '') : f.h !== e.get('h');
  }
}
export { apply };
