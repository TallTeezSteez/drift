// The notes folder, made safe for an AI to use. Every path goes through `full()`: it must sit inside the notes folder,
// never in a hidden folder (.drift, .stfolder…), never through a shortcut that leads out. Drift's own rules hold here too:
// new files get a free name, nothing is ever overwritten without a Version history copy first, and nothing is deleted
// for good: "trash" moves a page into the notes folder's .drift/trash (the same place Drift on iPhone uses).
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const FIXED = new Set(['Notes', 'Docs', 'Files', 'Inbox']);
export const MAX_TEXT = 2 * 1024 * 1024;
const BAD = /[\\:*?"<>|\u0000-\u001f\u007f]/;
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

export class Refused extends Error {}
const isFixed = (rel) => [...FIXED].some((f) => f.toLowerCase() === rel.toLowerCase());

export const versionOf = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
const stampNow = (d = new Date()) => d.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15); // YYYYMMDD-HHMMSS UTC

/** A name that works on Windows, Mac and iPhone (the same rules as Drift's safeName). */
export function safeName(name, folder = false) {
  let s = String(name).replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '-').trim();
  if (folder) s = s.replace(/[. ]+$/, '');
  const m = RESERVED.exec(s);
  if (m) s = m[1] + '_' + s.slice(m[1].length);
  return s.slice(0, 120);
}

/** Checks a path written by the AI and gives it back clean ("Notes/Work/Plan.md"). '' = the notes folder itself. */
export function cleanRel(rel) {
  if (typeof rel !== 'string') throw new Refused('A path has to be text.');
  let s = rel.trim().replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\.\//, '').replace(/\/$/, '');
  if (s === '' || s === '.') return '';
  if (s.startsWith('/') || /^[A-Za-z]:/.test(s) || s.includes('://')) throw new Refused('Use a path inside the notes folder, like "Notes/My page.md".');
  for (const part of s.split('/')) {
    if (part === '' || part === '.' || part === '..') throw new Refused('That path goes outside the notes folder.');
    if (part.startsWith('.')) throw new Refused("Drift's hidden folders are off limits.");
    if (BAD.test(part)) throw new Refused(`"${part}" has a character a file name can't hold.`);
    if (part.endsWith('.drift-tmp') || part.startsWith('~syncthing~')) throw new Refused('That is a file in the middle of being saved.');
  }
  return s;
}

export const extOf = (p) => (/\.([a-z0-9]+)$/i.exec(p)?.[1] ?? '').toLowerCase();
export const baseOf = (p) => p.split('/').pop() ?? p;
export const dirOf = (p) => { const i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i); };
export const stemOf = (p) => baseOf(p).replace(/\.drawio\.svg$/i, '').replace(/\.[^.]+$/, '');
export const joinRel = (...parts) => parts.filter(Boolean).join('/').replace(/\/+/g, '/');

export class Vault {
  constructor(root) { this.root = path.resolve(root); this.real = null; }

  async init() {
    const st = await fsp.stat(this.root).catch(() => null);
    if (!st?.isDirectory()) throw new Error(`The notes folder ${this.root} isn't there.`);
    this.real = await fsp.realpath(this.root);
    return this;
  }

  /** The real place on disk for a clean path, checked so that no shortcut on the way leads out of the notes folder. */
  async full(rel) {
    const r = cleanRel(rel);
    const abs = path.join(this.real, ...r.split('/').filter(Boolean));
    // The nearest part of the path that exists must be exactly where the path says: no shortcut anywhere on the way
    // (one could lead out of the notes folder, or into Drift's hidden .drift folder).
    let probe = abs;
    for (;;) {
      const real = await fsp.realpath(probe).catch(() => null);
      if (real) {
        if (real !== probe) throw new Refused("Drift's connector doesn't follow shortcuts.");
        break;
      }
      const up = path.dirname(probe);
      if (up === probe) throw new Refused('That path leads out of the notes folder.');
      probe = up;
    }
    const lst = await fsp.lstat(abs).catch(() => null);
    if (lst?.isSymbolicLink()) throw new Refused("Drift's connector doesn't follow shortcuts.");
    return abs;
  }

  async exists(rel) { return !!(await fsp.lstat(await this.full(rel)).catch(() => null)); }
  /** Taken in any letter case? (Windows and Macs can't hold "plan.md" next to "Plan.md": Syncthing would stop.) */
  async taken(rel) {
    if (await this.exists(rel)) return true;
    const names = await fsp.readdir(await this.full(dirOf(cleanRel(rel)))).catch(() => []);
    const want = baseOf(rel).toLowerCase();
    return names.some((n) => n.toLowerCase() === want);
  }
  async isDir(rel) { return !!(await fsp.stat(await this.full(rel)).catch(() => null))?.isDirectory(); }

  async read(rel) {
    const abs = await this.full(rel);
    const st = await fsp.stat(abs).catch(() => null);
    if (!st) throw new Refused(`There's no ${rel || 'file'} in the notes folder.`);
    if (st.isDirectory()) throw new Refused(`${rel} is a folder. Use list_folder for it.`);
    if (st.size > MAX_TEXT) throw new Refused(`${rel} is too big to read here (${Math.round(st.size / 1024)} kB).`);
    const buf = await fsp.readFile(abs);
    return { buf, text: buf.toString('utf8'), version: versionOf(buf), modified: st.mtimeMs, size: st.size };
  }

  /** Every file and folder under `rel` (hidden ones and half-saved files left out). */
  async walk(rel = '', depth = 99) {
    const out = [];
    const go = async (r, d) => {
      const abs = await this.full(r);
      const items = await fsp.readdir(abs, { withFileTypes: true }).catch(() => []);
      for (const it of items) {
        if (it.name.startsWith('.') || it.name.endsWith('.drift-tmp') || it.name.startsWith('~syncthing~') || it.isSymbolicLink()) continue;
        const p = joinRel(r, it.name);
        if (it.isDirectory()) {
          out.push({ path: p, dir: true });
          if (d > 1) await go(p, d - 1);
        } else if (it.isFile()) {
          const st = await fsp.stat(path.join(abs, it.name)).catch(() => null);
          if (st) out.push({ path: p, dir: false, modified: st.mtimeMs, size: st.size });
        }
      }
    };
    await go(cleanRel(rel), depth);
    return out;
  }

  /** "Plan.md", "Plan 2.md", ... in that folder: the first name nobody has. */
  async freeName(dir, name) {
    const n = safeName(name);
    if (!n) throw new Refused('That name is empty.');
    const m = /^(.*?)((?:\.drawio\.svg|\.md\.excalidraw|\.[^.]+))?$/i.exec(n);
    const s = m?.[1] || n, e = m?.[2] ?? '';
    let cand = joinRel(dir, n);
    for (let i = 2; await this.taken(cand); i++) cand = joinRel(dir, `${s} ${i}${e}`);
    return cand;
  }

  async mkdirs(rel) {
    if (!rel) return;
    await fsp.mkdir(await this.full(rel), { recursive: true });
  }

  /** Writes a NEW file (fails if the name was taken a moment ago). Returns the path. */
  async create(dir, name, text) {
    const data = Buffer.from(text, 'utf8');
    if (data.length > MAX_TEXT) throw new Refused('That is too much text for one file.');
    await this.mkdirs(cleanRel(dir));
    for (let tries = 0; tries < 5; tries++) {
      const rel = await this.freeName(cleanRel(dir), name);
      const abs = await this.full(rel);
      try {
        const fh = await fsp.open(abs, 'wx');
        try { await fh.writeFile(data); await fh.sync(); } finally { await fh.close(); }
        return rel;
      } catch (e) { if (e.code !== 'EEXIST') throw e; }
    }
    throw new Refused('Could not find a free name.');
  }

  /** Writes a new file with exactly this name; false when one is there already (nothing written). */
  async createExact(rel, text) {
    const r = cleanRel(rel);
    await this.mkdirs(dirOf(r));
    try {
      const fh = await fsp.open(await this.full(r), 'wx');
      try { await fh.writeFile(Buffer.from(text, 'utf8')); await fh.sync(); } finally { await fh.close(); }
      return true;
    } catch (e) { if (e.code === 'EEXIST') return false; throw e; }
  }

  /** Drift's own .drift folder (history, trash), checked so it is a real folder and not a shortcut somewhere else. */
  async own(...parts) { return this.ownAt(true, parts); }
  /** The same, for reading: null when it isn't there. */
  async ownIf(...parts) { return this.ownAt(false, parts); }
  async ownAt(make, parts) {
    let at = this.real;
    for (const p of ['.drift', ...parts]) {
      at = path.join(at, p);
      const st = await fsp.lstat(at).catch(() => null);
      if (!st) { if (!make) return null; await fsp.mkdir(at); continue; }
      if (st.isSymbolicLink() || !st.isDirectory()) throw new Refused(`${path.relative(this.real, at)} isn't a plain folder, so the connector won't use it.`);
    }
    return at;
  }

  /** Keeps what is in the file now as a Version history copy, the way Drift does (.drift/history/<path>/<UTC time>.<ext>). */
  async keep(rel, buf) {
    const dir = await this.own('history', ...cleanRel(rel).split('/'));
    const ext = extOf(rel) || 'txt', stamp = stampNow();
    for (let n = 1; n < 1000; n++) {
      const name = n === 1 ? `${stamp}.${ext}` : `${stamp}-${n}.${ext}`;
      try {
        const fh = await fsp.open(path.join(dir, name), 'wx');
        try { await fh.writeFile(buf); } finally { await fh.close(); }
        return name;
      } catch (e) { if (e.code !== 'EEXIST') throw e; }
    }
    throw new Refused('Could not keep a copy in Version history, so nothing was changed.');
  }

  /** Copies of a page in Version history, newest first. */
  async versions(rel) {
    const dir = await this.ownIf('history', ...cleanRel(rel).split('/'));
    const names = dir ? await fsp.readdir(dir).catch(() => []) : [];
    return names.filter((n) => /^\d{8}-\d{6}(-\d+)?\.[a-z0-9]+$/i.test(n)).sort().reverse();
  }
  async readVersion(rel, name) {
    if (!/^\d{8}-\d{6}(-\d+)?\.[a-z0-9]+$/i.test(name)) throw new Refused('That is not a version name from list_versions.');
    const dir = await this.ownIf('history', ...cleanRel(rel).split('/'));
    const st = dir && (await fsp.lstat(path.join(dir, name)).catch(() => null));
    if (!st?.isFile()) throw new Refused('There is no such copy. Use a name from list_versions.');
    return (await fsp.readFile(path.join(dir, name))).toString('utf8');
  }

  /**
   * Changes a file that is already there. `make(oldText)` gives the new text. If `expect` (a version from reading it)
   * is given and the file changed since, nothing is written. The old text goes into Version history first; the new
   * one is written to a temp file, synced, and swapped in (checked once more right before the swap).
   */
  async change(rel, make, expect, check) {
    const abs = await this.full(rel);
    const cur = await this.read(rel);
    if (check) await check(cur.text);
    if (cur.text.includes('\uFFFD')) throw new Refused(`${rel} isn't plain UTF-8 text (an older Notepad file?), so it is left alone. Open it in Drift to change it.`);
    if (expect && expect !== cur.version) throw new Refused(`${rel} changed since you read it (maybe on another computer). Read it again, then make the change.`);
    const next = make(cur.text);
    if (typeof next !== 'string') throw new Refused('Nothing to write.');
    if (next === cur.text) return { path: rel, version: cur.version, changed: false };
    const data = Buffer.from(next, 'utf8');
    if (data.length > MAX_TEXT) throw new Refused('That is too much text for one file.');
    await this.keep(rel, cur.buf);
    const tmp = `${abs}.${crypto.randomBytes(4).toString('hex')}.drift-tmp`;
    const fh = await fsp.open(tmp, 'wx');
    try { await fh.writeFile(data); await fh.sync(); } finally { await fh.close(); }
    try {
      const again = versionOf(await fsp.readFile(abs));
      if (again !== cur.version) throw new Refused(`${rel} changed while saving (maybe on another computer). Nothing was written; read it again.`);
      await fsp.rename(tmp, abs);
    } catch (e) { await fsp.rm(tmp, { force: true }); throw e; }
    return { path: rel, version: versionOf(data), changed: true };
  }

  /** Renames or moves a file or folder. Never over something that is there. */
  async move(from, to) {
    const f = cleanRel(from), t = cleanRel(to);
    if (!f || isFixed(f)) throw new Refused(`${f || 'The notes folder'} is one of Drift's fixed folders and can't be moved or renamed.`);
    if (!(await this.exists(f))) throw new Refused(`There's no ${f}.`);
    if (t === f) return t;
    if (t.startsWith(f + '/')) throw new Refused("A folder can't go inside itself.");
    if (t.toLowerCase() !== f.toLowerCase() && (await this.taken(t))) throw new Refused(`${t} is already there. Pick another name.`);
    if (t.toLowerCase() === f.toLowerCase() && dirOf(t) === dirOf(f)) throw new Refused('Changing only the letter case of a name trips up sync. Pick a different name.');
    await this.mkdirs(dirOf(t));
    const a = await this.full(f), b = await this.full(t);
    await fsp.link(a, b).then(() => fsp.unlink(a), async (e) => {
      // Folders (and file systems without hard links): a plain rename, after checking the name is still free.
      if (e.code === 'EEXIST') throw new Refused(`${t} is already there. Pick another name.`);
      if (await fsp.lstat(b).catch(() => null)) throw new Refused(`${t} is already there. Pick another name.`);
      await fsp.rename(a, b);
    });
    // The page's Version history moves along, like Drift's rename does (best effort).
    try {
      const ha = await this.ownIf('history', ...f.split('/'));
      const up = ha && (await this.own('history', ...dirOf(t).split('/').filter(Boolean)));
      const hb = up && path.join(up, baseOf(t));
      if (hb && !(await fsp.lstat(hb).catch(() => null))) await fsp.rename(ha, hb);
    } catch { /* the page moved; its old copies stay where they were */ }
    return t;
  }

  /** Moves a page or folder to .drift/trash ("<seconds> <name>", as Drift on iPhone does). Nothing is deleted for good. */
  async trash(rel) {
    const r = cleanRel(rel);
    if (!r || isFixed(r)) throw new Refused(`${r || 'The notes folder'} is one of Drift's fixed folders and can't go to the trash.`);
    const abs = await this.full(r);
    if (!(await fsp.lstat(abs).catch(() => null))) throw new Refused(`There's no ${r}.`);
    const bin = await this.own('trash');
    let id = `${Math.floor(Date.now() / 1000)} ${baseOf(r)}`;
    for (let n = 2; await fsp.lstat(path.join(bin, id)).catch(() => null); n++) id = `${Math.floor(Date.now() / 1000)} ${n} ${baseOf(r)}`;
    await fsp.rename(abs, path.join(bin, id));
    await this.#trashList(async (list) => { list[id] = { from: r, at: new Date().toISOString() }; });
    return id;
  }

  async #trashList(edit) {
    const file = path.join(await this.own(), 'connector-trash.json');
    let list = {};
    try { const v = JSON.parse(await fsp.readFile(file, 'utf8')); if (v && typeof v === 'object' && !Array.isArray(v)) list = v; } catch { /* missing or broken: start fresh */ }
    if (edit) {
      await edit(list);
      const tmp = `${file}.${crypto.randomBytes(4).toString('hex')}.drift-tmp`;
      await fsp.writeFile(tmp, JSON.stringify(list, null, 1));
      await fsp.rename(tmp, file);
    }
    return list;
  }

  async trashed() {
    const bin = await this.ownIf('trash');
    const names = bin ? await fsp.readdir(bin).catch(() => []) : [];
    const list = await this.#trashList();
    return names.filter((n) => !n.startsWith('.')).map((n) => ({ id: n, from: list[n]?.from ?? null, at: list[n]?.at ?? null })).sort((a, b) => (a.id < b.id ? 1 : -1));
  }

  /** Puts a trashed thing back where it was (or a free name next to it). */
  async restore(id) {
    if (typeof id !== 'string' || !id || id.includes('/') || id.includes('\\') || id.startsWith('.')) throw new Refused('Use an id from list_trash.');
    const bin = await this.ownIf('trash');
    const src = bin && path.join(bin, id);
    if (!src || !(await fsp.lstat(src).catch(() => null))) throw new Refused('That is not in the trash.');
    const list = await this.#trashList();
    const from = list[id]?.from ?? joinRel('Notes', id.replace(/^\d+ (\d+ )?/, ''));
    await this.mkdirs(dirOf(from));
    const dest = await this.freeName(dirOf(from), baseOf(from));
    await fsp.rename(src, await this.full(dest));
    await this.#trashList(async (l) => { delete l[id]; });
    return dest;
  }
}

