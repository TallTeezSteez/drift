// Shared spaces: pictures, documents, boards and tables go to the server as whole files, each named by its own fingerprint.
// One line to the server, opened when needed. Every message: [4 bytes: length of the JSON][JSON][the file, if any].
const hex = (b: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(b as ArrayBuffer), (x) => x.toString(16).padStart(2, '0')).join('');
export async function fingerprint(data: Uint8Array): Promise<string> {
  if (globalThis.crypto?.subtle) return hex(await crypto.subtle.digest('SHA-256', data as BufferSource));
  return hex((await import('lib0/hash/sha256')).digest(data));
}
export const MAX_FILE = 25 * 1024 * 1024;

/** The first of these addresses where a Drift server answers to this key (someone's computer has one for home, one for Tailscale...). */
export const fastest = (urls: string[], key: string): Promise<string | null> => new Promise((done) => {
  const all: WebSocket[] = [];
  const end = (u: string | null) => { clearTimeout(t); for (const ws of all) { ws.onmessage = ws.onclose = null; try { ws.close(); } catch { /* closed */ } } done(u); };
  const t = setTimeout(() => end(null), 6000);
  let left = urls.length;
  for (const u of urls) try { const ws = new WebSocket(`${u}/drift-space-check-check-check?key=${encodeURIComponent(key)}`); all.push(ws); ws.onerror = () => undefined; ws.onmessage = () => end(u); ws.onclose = () => { if (!--left) end(null); }; } catch { if (!--left) return end(null); }
});

export class Files {
  private ws: Promise<WebSocket> | null = null;
  private waiting = new Map<number, { done(v: { ok: boolean; why?: string; data: Uint8Array }): void; fail(e: Error): void }>();
  private n = 0;
  private idle: ReturnType<typeof setTimeout> | null = null;
  private url: () => string;
  /** `server` is asked each time: a computer at home can have more than one address. */
  constructor(server: () => string, room: string, key: string) { this.url = () => `${server()}/files/${room}?key=${encodeURIComponent(key)}`; }
  private open(): Promise<WebSocket> {
    return (this.ws ??= new Promise<WebSocket>((ok, no) => {
      const ws = new WebSocket(this.url()); ws.binaryType = 'arraybuffer';
      const gone = () => { this.ws = null; const e = new Error('The line to the server dropped.'); no(e); for (const w of this.waiting.values()) w.fail(e); this.waiting.clear(); };
      ws.onopen = () => ok(ws); ws.onclose = gone; ws.onerror = () => ws.close();
      ws.onmessage = (m) => {
        const b = new Uint8Array(m.data as ArrayBuffer), len = new DataView(b.buffer).getUint32(0);
        const j = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + len))) as { id: number; ok: boolean; why?: string };
        const w = this.waiting.get(j.id); this.waiting.delete(j.id);
        w?.done({ ok: j.ok, why: j.why, data: b.slice(4 + len) });
      };
    }));
  }
  private async ask(op: string, h: string, data?: Uint8Array) {
    const ws = await this.open(), id = ++this.n;
    const j = new TextEncoder().encode(JSON.stringify({ id, op, h })), out = new Uint8Array(4 + j.length + (data?.length ?? 0));
    new DataView(out.buffer).setUint32(0, j.length); out.set(j, 4); if (data) out.set(data, 4 + j.length);
    if (this.idle) clearTimeout(this.idle);
    this.idle = setTimeout(() => { if (!this.waiting.size) this.close(); }, 60_000);
    return new Promise<{ ok: boolean; why?: string; data: Uint8Array }>((done, fail) => {
      const t = setTimeout(() => { this.waiting.delete(id); fail(new Error('The server took too long.')); }, 120_000);
      this.waiting.set(id, { done: (v) => { clearTimeout(t); done(v); }, fail: (e) => { clearTimeout(t); fail(e); } });
      ws.send(out);
    });
  }
  async put(h: string, data: Uint8Array): Promise<void> {
    if ((await this.ask('has', h)).ok) return;
    const r = await this.ask('put', h, data);
    if (!r.ok) throw new Error(r.why === 'full' ? 'The server is full.' : `The server didn't take the file: ${r.why ?? ''}`);
  }
  /** The file, checked against its fingerprint. null = the server doesn't have it. */
  async get(h: string): Promise<Uint8Array | null> {
    const r = await this.ask('get', h);
    if (!r.ok) return null;
    if ((await fingerprint(r.data)) !== h) throw new Error('A file arrived damaged.');
    return r.data;
  }
  close() { if (this.idle) clearTimeout(this.idle); void this.ws?.then((w) => w.close()).catch(() => undefined); this.ws = null; }
}
