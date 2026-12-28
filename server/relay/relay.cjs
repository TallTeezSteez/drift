// Drift server: what makes sharing work. It runs on the owner's own home server.
//  - Live pages ("drift-..." rooms): passes edits between people on the same page. Kept in memory, gone when everyone leaves.
//  - Shared spaces ("drift-space-..." rooms): the pages and files of a space two people share. Saved in DATA_DIR, so one person
//    can change something while the other's computer is off. Pages are Yjs documents; pictures, documents and boards are kept as
//    files named by their own fingerprint (sha-256), so nothing is ever written over.
//
// Settings (environment): DRIFT_RELAY_KEY (required: the key people put in Drift's Settings > Sharing; anyone without it is
// turned away), PORT (default 1234), DATA_DIR (default /data; no folder there = only live pages work), MAX_GB (default 20),
// TRUST_PROXY=1 (only behind Tailscale Funnel or Cloudflare Tunnel: take the caller's address from X-Forwarded-For, so the
// wrong-key lockout counts each caller on their own).
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const Y = require('yjs');
const sync = require('y-protocols/sync');
const aware = require('y-protocols/awareness');
const enc = require('lib0/encoding');
const dec = require('lib0/decoding');

const PORT = Number(process.env.PORT || 1234);
const KEY = process.env.DRIFT_RELAY_KEY || '';
const DATA = process.env.DATA_DIR || '/data';
const MAX_BYTES = Number(process.env.MAX_GB || 20) * 1024 ** 3;
const VERSION = 2;
const DAY = 86_400_000;
if (KEY.length < 12) {
  console.error('Set DRIFT_RELAY_KEY to a long random key (at least 12 characters) before starting the relay.');
  process.exit(1);
}
const keep = (() => { try { fs.accessSync(DATA, fs.constants.W_OK); return fs.statSync(DATA).isDirectory(); } catch { return false; } })();

const isSpace = (room) => /^drift-space-[a-z0-9-]{12,64}$/.test(room);
const dirOf = (room) => path.join(DATA, room);
/** Whole or not at all: a crash or a pulled plug never leaves half a file. */
function writeWhole(file, data) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
}

// ---- Rooms ------------------------------------------------------------------------------------------------------------
const rooms = new Map();
const SYNC = 0, AWARE = 1;
function open(name) {
  let r = rooms.get(name);
  if (r) { clearTimeout(r.leaving); return r; }
  const doc = new Y.Doc({ gc: true });
  r = { name, doc, conns: new Map(), awareness: new aware.Awareness(doc), dirty: false, saving: null, leaving: null };
  r.awareness.setLocalState(null);
  if (isSpace(name)) {
    const file = path.join(dirOf(name), 'space.bin');
    // A file that can't be read is never replaced by an empty space: the room stays shut until someone looks at it.
    if (fs.existsSync(file)) Y.applyUpdate(doc, fs.readFileSync(file));
  }
  doc.on('update', (u) => {
    const e = enc.createEncoder(); enc.writeVarUint(e, SYNC); sync.writeUpdate(e, u);
    const m = enc.toUint8Array(e);
    for (const c of r.conns.keys()) send(c, m);
    if (isSpace(name)) { r.dirty = true; if (!r.saving) r.saving = setTimeout(() => save(r), 1500); }
  });
  r.awareness.on('update', ({ added, updated, removed }, from) => {
    const ids = r.conns.get(from);
    if (ids) { added.forEach((i) => ids.add(i)); removed.forEach((i) => ids.delete(i)); }
    const e = enc.createEncoder(); enc.writeVarUint(e, AWARE);
    enc.writeVarUint8Array(e, aware.encodeAwarenessUpdate(r.awareness, [...added, ...updated, ...removed]));
    const m = enc.toUint8Array(e);
    for (const c of r.conns.keys()) send(c, m);
  });
  rooms.set(name, r);
  return r;
}
function save(r) {
  clearTimeout(r.saving); r.saving = null;
  if (!r.dirty || !isSpace(r.name)) return;
  const file = path.join(dirOf(r.name), 'space.bin');
  try {
    fs.mkdirSync(dirOf(r.name), { recursive: true });
    // One copy a day of how it was, seven kept.
    const day = path.join(dirOf(r.name), `space-${new Date().toISOString().slice(0, 10)}.bak`);
    if (fs.existsSync(file) && !fs.existsSync(day)) {
      fs.copyFileSync(file, day);
      for (const old of fs.readdirSync(dirOf(r.name)).filter((f) => /^space-\d{4}-\d\d-\d\d\.bak$/.test(f)).sort().slice(0, -7)) fs.unlinkSync(path.join(dirOf(r.name), old));
    }
    writeWhole(file, Y.encodeStateAsUpdate(r.doc));
    r.dirty = false;
  } catch (e) { console.error(`Couldn't save ${r.name}: ${e.message}`); r.saving = setTimeout(() => save(r), 10_000); }
}
function send(c, m) { if (c.readyState === 1) c.send(m, (e) => { if (e) c.terminate(); }); else if (c.readyState > 1) leave(c); }
function leave(c) {
  const r = c.room; if (!r || !r.conns.has(c)) return;
  const ids = r.conns.get(c); r.conns.delete(c);
  aware.removeAwarenessStates(r.awareness, [...ids], null);
  // Nobody left: a live page's room is forgotten (the page is saved on both computers), a space is saved first.
  if (!r.conns.size) r.leaving = setTimeout(() => { if (r.conns.size) return; save(r); if (r.dirty) return; rooms.delete(r.name); r.awareness.destroy(); r.doc.destroy(); }, isSpace(r.name) ? 60_000 : 8000);
}
function join(c, name) {
  let r;
  try { r = open(name); } catch (e) { console.error(`Couldn't open ${name}: ${e.message}`); rooms.delete(name); c.close(4500, 'space can\'t be read'); return; }
  c.room = r; r.conns.set(c, new Set());
  c.on('message', (data) => {
    try {
      const d = dec.createDecoder(new Uint8Array(data)), kind = dec.readVarUint(d);
      if (kind === SYNC) {
        const e = enc.createEncoder(); enc.writeVarUint(e, SYNC);
        sync.readSyncMessage(d, e, r.doc, c);
        if (enc.length(e) > 1) send(c, enc.toUint8Array(e));
      } else if (kind === AWARE) aware.applyAwarenessUpdate(r.awareness, dec.readVarUint8Array(d), c);
    } catch (e) { console.error(`Bad message in ${name}: ${e.message}`); }
  });
  c.on('close', () => leave(c));
  const e = enc.createEncoder(); enc.writeVarUint(e, SYNC); sync.writeSyncStep1(e, r.doc); send(c, enc.toUint8Array(e));
  const st = r.awareness.getStates();
  if (st.size) { const a = enc.createEncoder(); enc.writeVarUint(a, AWARE); enc.writeVarUint8Array(a, aware.encodeAwarenessUpdate(r.awareness, [...st.keys()])); send(c, enc.toUint8Array(a)); }
}

// ---- Files of a space --------------------------------------------------------------------------------------------------
// Every message is [4 bytes: length of the JSON][JSON][the file, if any]. { id, op: 'has' | 'put' | 'get', h }
const HASH = /^[0-9a-f]{64}$/;
const used = (dir) => fs.readdirSync(dir).reduce((n, f) => { try { return n + fs.statSync(path.join(dir, f)).size; } catch { return n; } }, 0);
function files(c, name) {
  const dir = path.join(dirOf(name), 'files');
  fs.mkdirSync(dir, { recursive: true });
  const answer = (o, bytes) => { const j = Buffer.from(JSON.stringify(o)), n = Buffer.alloc(4); n.writeUInt32BE(j.length); if (c.readyState === 1) c.send(Buffer.concat(bytes ? [n, j, bytes] : [n, j])); };
  c.on('message', (data) => {
    let q = {};
    try {
      const b = Buffer.from(data), n = b.readUInt32BE(0);
      q = JSON.parse(b.subarray(4, 4 + n).toString('utf8'));
      const body = b.subarray(4 + n), file = path.join(dir, String(q.h));
      if (!HASH.test(q.h)) throw new Error('not a file name');
      if (q.op === 'has') return answer({ id: q.id, ok: fs.existsSync(file) });
      if (q.op === 'get') return fs.existsSync(file) ? answer({ id: q.id, ok: true }, fs.readFileSync(file)) : answer({ id: q.id, ok: false, why: 'gone' });
      if (q.op === 'put') {
        if (crypto.createHash('sha256').update(body).digest('hex') !== q.h) throw new Error('the file arrived damaged');
        if (!fs.existsSync(file)) { if (used(dir) + body.length > MAX_BYTES) return answer({ id: q.id, ok: false, why: 'full' }); writeWhole(file, body); }
        return answer({ id: q.id, ok: true });
      }
      throw new Error('unknown request');
    } catch (e) { answer({ id: q.id, ok: false, why: e.message }); }
  });
}
/** Once a day: older versions of files nobody's space points at any more go, 30 days after they arrived. */
function tidy() {
  if (!keep) return;
  for (const name of fs.readdirSync(DATA).filter(isSpace)) {
    try {
      const live = rooms.get(name), doc = live ? live.doc : new Y.Doc(), bin = path.join(dirOf(name), 'space.bin');
      if (!live) { if (!fs.existsSync(bin)) continue; Y.applyUpdate(doc, fs.readFileSync(bin)); }
      const wanted = new Set(); doc.getMap('files').forEach((e) => { if (e.get && e.get('h')) wanted.add(e.get('h')); });
      const dir = path.join(dirOf(name), 'files');
      if (!fs.existsSync(dir)) { if (!live) doc.destroy(); continue; }
      for (const f of fs.readdirSync(dir)) { const full = path.join(dir, f); if (HASH.test(f) && !wanted.has(f) && Date.now() - fs.statSync(full).mtimeMs > 30 * DAY) fs.unlinkSync(full); }
      if (!live) doc.destroy();
    } catch (e) { console.error(`Couldn't tidy ${name}: ${e.message}`); }
  }
}

// ---- The door ----------------------------------------------------------------------------------------------------------
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end(`Drift relay is running.\nVersion ${VERSION}. ${keep ? 'Workspaces: ready.' : 'Workspaces: off (no storage folder).'}\n`);
});
const wss = new WebSocketServer({ noServer: true, maxPayload: 40 * 1024 * 1024 });
const same = (a, b) => { const x = crypto.createHash('sha256').update(a).digest(), y = crypto.createHash('sha256').update(b).digest(); return crypto.timingSafeEqual(x, y); };
// Wrong keys: 10 from one caller in 10 minutes = that caller is turned away for the next 15 minutes, right key or not.
const TRIES = 10, WINDOW = 10 * 60_000, LOCK = 15 * 60_000, misses = new Map();
const TRUST = process.env.TRUST_PROXY === '1';
const callerOf = (req) => (TRUST && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?';
const locked = (who) => { const m = misses.get(who); return !!m && m.until > Date.now(); };
function missed(who) {
  const now = Date.now(), m = misses.get(who) ?? { at: [], until: 0 };
  m.at = m.at.filter((t) => now - t < WINDOW); m.at.push(now);
  if (m.at.length >= TRIES) { m.until = now + LOCK; m.at = []; console.log(`Too many wrong keys from ${who}: turned away for 15 minutes.`); }
  misses.set(who, m);
}
setInterval(() => { const now = Date.now(); for (const [w, m] of misses) if (m.until < now && !m.at.some((t) => now - t < WINDOW)) misses.delete(w); }, 60_000).unref();
server.on('upgrade', (req, socket, head) => {
  socket.on('error', () => {});
  let url; try { url = new URL(req.url || '/', 'http://relay'); } catch { return socket.destroy(); }
  const who = callerOf(req);
  if (locked(who)) return socket.destroy();
  const [, a, b] = url.pathname.split('/');
  const wantsFiles = a === 'files', room = wantsFiles ? b || '' : a || '';
  const keyOk = same(url.searchParams.get('key') || '', KEY);
  if (!keyOk) missed(who);
  const ok = keyOk && /^drift-[a-z0-9-]{8,96}$/.test(room);
  wss.handleUpgrade(req, socket, head, (ws) => {
    ws.binaryType = 'nodebuffer'; ws.on('error', () => ws.terminate());
    if (!ok) return ws.close(4401, 'wrong key'); // Drift shows: "the key is wrong"
    if ((wantsFiles || room.startsWith('drift-space-')) && (!keep || !isSpace(room))) return ws.close(4403, 'no storage'); // "needs the new version"
    ws.alive = true; ws.on('pong', () => { ws.alive = true; });
    if (wantsFiles) files(ws, room); else join(ws, room);
  });
});
setInterval(() => { for (const ws of wss.clients) { if (ws.alive === false) { ws.terminate(); continue; } ws.alive = false; try { ws.ping(); } catch { /* closing */ } } }, 30_000).unref();
setInterval(tidy, DAY).unref(); setTimeout(tidy, 60_000).unref();
const stop = () => { for (const r of rooms.values()) save(r); process.exit(0); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
server.listen(PORT, '0.0.0.0', () => console.log(`Drift relay ${VERSION} listening on port ${PORT}${keep ? `, keeping shared spaces in ${DATA}` : ' (no storage folder: workspaces are off)'}`));
