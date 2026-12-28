// Notes are plain files in one folder (default: Documents\Drift). In the desktop app the Rust side does the file work;
// in a plain browser (for quick previews) a small stand-in keeps files in localStorage.
import { invoke } from '@tauri-apps/api/core';

export interface Entry {
  path: string; // relative to the notes folder, "/" separated
  name: string;
  dir: boolean;
  children?: Entry[];
  modified?: number;
  created?: number;
  size?: number;
}

export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export const INBOX = 'Inbox';
export const ATTACH = 'attachments';

export function ext(path: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(path);
  return m ? m[1].toLowerCase() : '';
}
export function baseName(path: string): string {
  return path.split('/').pop() ?? path;
}
export function dirName(path: string): string {
  const i = path.lastIndexOf('/');
  return i < 0 ? '' : path.slice(0, i);
}
export function join(...parts: string[]): string {
  return parts.filter(Boolean).join('/').replace(/\/+/g, '/');
}
export function stem(path: string): string {
  return baseName(path).replace(/\.[^.]+$/, '');
}

interface Backend {
  root(): Promise<string>;
  tree(): Promise<Entry[]>;
  readText(path: string): Promise<string>;
  writeText(path: string, text: string): Promise<void>;
  readBytes(path: string): Promise<Uint8Array>;
  writeBytes(path: string, data: Uint8Array): Promise<void>;
  mkdir(path: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  trash(path: string): Promise<void>;
  /** What Drift's folders have in the Recycle Bin, newest first (src-tauri/src/bin.rs). Throws "mac" where an app can't read it. */
  binList(): Promise<Binned[]>;
  /** Puts one back where it was, never over something that's there. Gives back its path. */
  binRestore(id: string): Promise<string>;
  exists(path: string): Promise<boolean>;
  /** Modified time (ms) + size of a file, or null when it isn't there (sync safety). */
  stamp(path: string): Promise<{ modified: number; size: number } | null>;
  /** Copies a file to a name that must be free (never overwrites). */
  copy(from: string, to: string): Promise<void>;
  /** Reads a file with the stamp of exactly what was read (open pages). */
  readStamped(path: string): Promise<{ text: string; stamp: Stamp | null }>;
  /** Saves a file and gives back the stamp of exactly what was written (open pages). */
  writeStamped(path: string, text: string): Promise<Stamp | null>;
  // Version history (src/lib/history.ts): copies in .drift/history/<page path>/. A rename moves them along by itself.
  historySave(path: string, stamp: string, text: string): Promise<string>;
  historySeed(path: string, stamp: string): Promise<boolean>;
  historyList(path: string): Promise<Version[]>;
  historyRead(path: string, name: string): Promise<string>;
  historyPrune(keepDays: number, max: number): Promise<number>;
  historyGone(): Promise<string[]>;
}
export type Binned = { id: string; path: string; deleted: number };
type Stamp = { modified: number; size: number };
/** One kept copy of a page: name "YYYYMMDD-HHMMSS.ext" (local time), when it was written (ms), size. */
export type Version = { name: string; modified: number; size: number };

function toB64(data: Uint8Array): string {
  let s = '';
  for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

const tauriBackend: Backend = {
  root: () => invoke('notes_root'),
  tree: () => invoke('notes_tree'),
  readText: (path) => invoke('read_text', { path }),
  writeText: (path, text) => invoke('write_text', { path, text }),
  readBytes: async (path) => fromB64(await invoke<string>('read_b64', { path })),
  writeBytes: (path, data) => invoke('write_b64', { path, data: toB64(data) }),
  mkdir: (path) => invoke('make_dir', { path }),
  rename: (from, to) => invoke('rename_path', { from, to }),
  trash: (path) => invoke('trash_path', { path }),
  binList: () => invoke('bin_list'),
  binRestore: (id) => invoke('bin_restore', { id }),
  exists: (path) => invoke('path_exists', { path }),
  stamp: (path) => invoke('file_stamp', { path }),
  copy: (from, to) => invoke('copy_path', { from, to }),
  readStamped: (path) => invoke('read_text_stamped', { path }),
  writeStamped: (path, text) => invoke('write_text_stamped', { path, text }),
  historySave: (path, stamp, text) => invoke('history_save', { path, stamp, text }),
  historySeed: (path, stamp) => invoke('history_seed', { path, stamp }),
  historyList: (path) => invoke('history_list', { path }),
  historyRead: (path, name) => invoke('history_read', { path, name }),
  historyPrune: (keepDays, max) => invoke('history_prune', { keepDays, max }),
  historyGone: () => invoke('history_gone'),
};

export const WELCOME = `# Welcome to Drift

Fast notes in **markdown**, plain *text*, and Word-style docs.

## Shortcuts that run the whole app
- \`Ctrl+K\` commands and notes, \`Ctrl+Shift+F\` search
- \`Ctrl+N\` new note, \`Ctrl+Shift+N\` quick note to the Inbox, \`Ctrl+P\` print
- \`Ctrl+\\\` fold the sidebar, \`Ctrl+Shift+\\\` split view, \`Ctrl+E\` preview, \`Ctrl+/\` all shortcuts

## Where things go
- **Notes** for markdown notes, **Docs** for Word-style docs, **Files** for text files and everything else
- Make folders inside each one, as deep as you like
- Tag a note with **+ Tag** in its bottom bar; the **Tags** menu up top shows everything with a tag

## Try it
- [ ] Drag a note onto a folder in the sidebar
- [ ] Right-click anything
- [ ] Press the **Make a doc** button to turn this note into a Word-style doc

> Notes are plain files in your Drift folder, so Obsidian, OneDrive and git all see them too.
`;

// ---- Browser stand-in --------------------------------------------------------------------------------------------
type MemFile = { dir?: true; text?: string; b64?: string; modified: number };
const KEY = 'drift-fs-v1';
function load(): Record<string, MemFile> {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  const now = Date.now();
  return {
    [INBOX]: { dir: true, modified: now },
    Notes: { dir: true, modified: now },
    'Notes/Welcome to Drift.md': { text: WELCOME, modified: now },
    'Notes/Scratch.txt': { text: 'Plain text, like Notepad.\n', modified: now },
  };
}
let mem = load();
function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch { /* full */ }
}
function memTree(): Entry[] {
  const rootList: Entry[] = [];
  const byPath = new Map<string, Entry>();
  for (const p of Object.keys(mem).sort()) {
    const f = mem[p];
    const e: Entry = { path: p, name: baseName(p), dir: !!f.dir, modified: f.modified, created: f.modified, size: f.dir ? undefined : (f.text ?? f.b64 ?? '').length, children: f.dir ? [] : undefined };
    byPath.set(p, e);
    const parent = byPath.get(dirName(p));
    (parent?.children ?? rootList).push(e);
  }
  return rootList;
}
/** The browser preview's stand-in for the Recycle Bin. */
const BIN = 'drift-fs-bin';
const memBin = (): (Binned & { files: Record<string, MemFile> })[] => { try { return JSON.parse(localStorage.getItem(BIN) ?? '[]'); } catch { return []; } };
const memBackend: Backend = {
  root: async () => 'Browser storage',
  tree: async () => memTree(),
  readText: async (p) => mem[p]?.text ?? (mem[p]?.b64 ? new TextDecoder().decode(fromB64(mem[p].b64!)) : ''),
  writeText: async (p, text) => { ensureParents(p); mem[p] = { text, modified: Date.now() }; persist(); },
  readBytes: async (p) => (mem[p]?.b64 ? fromB64(mem[p].b64!) : new TextEncoder().encode(mem[p]?.text ?? '')),
  writeBytes: async (p, data) => { ensureParents(p); mem[p] = { b64: toB64(data), modified: Date.now() }; persist(); },
  mkdir: async (p) => { ensureParents(p); mem[p] = { dir: true, modified: Date.now() }; persist(); },
  rename: async (from, to) => {
    if (mem[to]) throw new Error('Something with that name is already there.');
    const next: Record<string, MemFile> = {};
    for (const [k, v] of Object.entries(mem)) {
      if (k === from) next[to] = v;
      else if (k.startsWith(from + '/')) next[to + k.slice(from.length)] = v;
      else next[k] = v;
    }
    mem = next; persist();
    void hm().then((h) => h.move(from, to));
  },
  trash: async (p) => {
    const bin = memBin(), id = `${Date.now()}-${bin.length}`, files: Record<string, MemFile> = {};
    for (const k of Object.keys(mem)) if (k === p || k.startsWith(p + '/')) { files[k] = mem[k]; delete mem[k]; }
    persist();
    try { localStorage.setItem(BIN, JSON.stringify([{ id, path: p, deleted: Math.round(Date.now() / 1000), files }, ...bin].slice(0, 40))); } catch { /* full */ }
  },
  binList: async () => memBin().map(({ id, path, deleted }) => ({ id, path, deleted })),
  binRestore: async (id) => {
    const bin = memBin(), one = bin.find((b) => b.id === id);
    if (!one) throw new Error("It isn't in the Recycle Bin any more.");
    if (mem[one.path]) throw new Error('Something with that name is there now. Rename it first, then put this one back.');
    ensureParents(one.path); Object.assign(mem, one.files); persist();
    localStorage.setItem(BIN, JSON.stringify(bin.filter((b) => b !== one)));
    return one.path;
  },
  exists: async (p) => p in mem,
  stamp: async (p) => (mem[p] && !mem[p].dir ? { modified: mem[p].modified, size: (mem[p].text ?? mem[p].b64 ?? '').length } : null),
  copy: async (from, to) => {
    if (mem[to]) throw new Error('Something with that name is already there.');
    if (!mem[from] || mem[from].dir) throw new Error('That file is gone.');
    ensureParents(to); mem[to] = { ...mem[from] }; persist();
  },
  readStamped: async (p) => ({ text: await memBackend.readText(p), stamp: await memBackend.stamp(p) }),
  writeStamped: async (p, text) => { await memBackend.writeText(p, text); return memBackend.stamp(p); },
  // Version history in the browser preview: src/lib/historyMem.ts (same rules as history.rs), loaded only when used.
  historySave: async (p, st, text) => (await hm()).save(p, st, text),
  historySeed: async (p, st) => (mem[p] && !mem[p].dir ? (await hm()).seed(p, st, await memBackend.readText(p)) : false),
  historyList: async (p) => (await hm()).list(p),
  historyRead: async (p, name) => (await hm()).read(p, name),
  historyPrune: async (days, max) => (await hm()).prune(days, max),
  historyGone: async () => (await hm()).gone((p) => p in mem),
};
const hm = () => import('./historyMem');
function ensureParents(p: string) {
  let d = dirName(p);
  while (d) {
    if (!mem[d]) mem[d] = { dir: true, modified: Date.now() };
    d = dirName(d);
  }
}

export const fs: Backend = isTauri ? tauriBackend : memBackend;

/** A file name that isn't taken yet: "Note.md", "Note 2.md", ... (Drift never overwrites a file by surprise.) */
export async function freeName(dir: string, name: string): Promise<string> {
  const dot = name.lastIndexOf('.');
  const s = dot > 0 ? name.slice(0, dot) : name;
  const e = dot > 0 ? name.slice(dot) : '';
  let candidate = join(dir, name);
  for (let n = 2; await fs.exists(candidate); n++) candidate = join(dir, `${s} ${n}${e}`);
  return candidate;
}
