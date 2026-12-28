// Modes (Work, Personal…): each mode is a list of folders and files. Switching mode shows only that mode's things.
// Anything not put in any mode shows in every mode, so nothing ever goes missing.
// The list lives in the notes folder (.drift/modes.json) so it syncs; which mode is on is per computer (settings).
import { fs } from './fs';
import { storeEdited } from './syncSafe';

export interface Mode { id: string; name: string; color: string; paths: string[] }
export const MODE_FILE = '.drift/modes.json';
/** Catppuccin variables only (one look across the owner's apps). */
export const MODE_COLORS = ['var(--blue)', 'var(--green)', 'var(--accent)', 'var(--peach)', 'var(--yellow)', 'var(--teal)', 'var(--red)', 'var(--pink)'];
export const DEFAULT_MODES: Mode[] = [
  { id: 'work', name: 'Work', color: 'var(--blue)', paths: [] },
  { id: 'personal', name: 'Personal', color: 'var(--green)', paths: [] },
  { id: 'school', name: 'School', color: 'var(--yellow)', paths: [] },
];

export async function loadModes(): Promise<Mode[]> {
  try {
    if (!(await fs.exists(MODE_FILE))) return DEFAULT_MODES;
    const j = JSON.parse(await fs.readText(MODE_FILE));
    const list = Array.isArray(j?.modes) ? j.modes : [];
    return list.filter((m: Mode) => m && typeof m.id === 'string' && typeof m.name === 'string')
      .map((m: Mode) => ({ id: m.id, name: m.name, color: m.color || 'var(--accent)', paths: Array.isArray(m.paths) ? m.paths.filter((p) => typeof p === 'string') : [] }));
  } catch { return DEFAULT_MODES; }
}
export async function saveModes(modes: Mode[]): Promise<void> {
  storeEdited();
  if (!(await fs.exists('.drift'))) await fs.mkdir('.drift');
  await fs.writeText(MODE_FILE, JSON.stringify({ modes }, null, 2) + '\n');
  storeEdited(); // again once the write has landed (see reloadStores in App.tsx)
}

const under = (p: string, root: string) => p === root || p.startsWith(root + '/');

/** Which mode an item belongs to (the closest folder or file someone put in a mode), or null if none. */
export function modeOf(modes: Mode[], path: string): Mode | null {
  let best: { len: number; m: Mode } | null = null;
  for (const m of modes) for (const r of m.paths) if (under(path, r) && (!best || r.length > best.len)) best = { len: r.length, m };
  return best?.m ?? null;
}

/** A test for "show this in the current mode", or null when every mode is showing. */
export function modeFilter(modes: Mode[], current: string | null | undefined): ((path: string) => boolean) | null {
  const me = current ? modes.find((m) => m.id === current) : null;
  if (!me) return null;
  return (path: string) => {
    // A folder that holds something of this mode stays, so you can get to it.
    if (me.paths.some((r) => r.startsWith(path + '/'))) return true;
    const m = modeOf(modes, path);
    return !m || m.id === me.id;
  };
}

/** After a rename or move: keep every mode pointing at the new spot. */
export function remapModes(modes: Mode[], map: (p: string) => string): Mode[] | null {
  let changed = false;
  const next = modes.map((m) => {
    const paths = m.paths.map((p) => { const q = map(p); if (q !== p) changed = true; return q; });
    return { ...m, paths };
  });
  return changed ? next : null;
}

/** Put an item in a mode (or take it out with id null). Only one mode per item. */
export function assign(modes: Mode[], path: string, id: string | null): Mode[] {
  return modes.map((m) => ({ ...m, paths: m.id === id ? [...new Set([...m.paths.filter((p) => p !== path), path])] : m.paths.filter((p) => p !== path) }));
}
