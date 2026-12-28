// Workspaces (new look). The notes folder is the first one ("My notes"). Every other one is a folder of its own on this computer
// (src-tauri/src/spaces.rs): its pages have paths like "Spaces/<name>/...". The list is this computer's own (settings.workspaces),
// so a local workspace is really only here, and a shared one is on the computers that joined it.
// Small on purpose: App.tsx needs it at startup.
import { fs, isTauri } from './fs';

/** Others can be in it: the room, and where it is. on: 'pc' = this computer is the server (hub.rs), 'guest' = someone else's
 *  computer or server, joined by invite (its addresses and key are here, `at` = the server's name, `by` = who invited), else the id of a server in settings.servers. */
export interface Share { room: string; on: string; urls?: string[]; key?: string; by?: string; at?: string }
export interface Workspace { id: string; name: string; color: string; home: string; share?: Share }
export interface Server { id: string; name: string; url: string; key: string }
export interface HubInfo { port: number; key: string; addresses: string[] }
/** Never --accent: the workspace's color becomes the accent. */
export const COLORS = ['var(--blue)', 'var(--green)', 'var(--lavender)', 'var(--peach)', 'var(--yellow)', 'var(--teal)', 'var(--red)', 'var(--pink)'];

export const SPACES = 'Spaces';
export interface SpaceFolder { name: string; folder: string; kind: string; there: boolean }

/** The servers someone added. The one for live sharing (Settings > Sharing) is there without adding it again. */
export const serversOf = (s: { servers?: Server[]; shareServer: string; shareKey: string }): Server[] => s.servers ?? (s.shareServer && s.shareKey ? [{ id: 'home', name: 'Home server', url: s.shareServer, key: s.shareKey }] : []);
/** "Spaces" or "Spaces/<name>": never renamed, moved or deleted like an ordinary folder. */
export const isSpaceRoot = (p: string) => p === SPACES || (p.startsWith(`${SPACES}/`) && p.split('/').length === 2);
/** "Spaces/Home/Trips/a.md" -> "Spaces/Home"; null for pages in the notes folder. */
export const homeRoot = (p: string): string | null => { const x = p.split('/'); return x[0] === SPACES && x.length >= 2 ? `${x[0]}/${x[1]}` : null; };

const call = async <T>(cmd: string, args?: Record<string, unknown>) => (await import('@tauri-apps/api/core')).invoke<T>(cmd, args);
// Browser preview: ordinary folders in the stand-in files, listed in localStorage.
const DEV = 'drift-spaces-dev';
const dev = (): SpaceFolder[] => { try { return JSON.parse(localStorage.getItem(DEV) ?? '[]') as SpaceFolder[]; } catch { return []; } };
async function devAdd(name: string, kind: string): Promise<SpaceFolder> {
  if (dev().some((s) => s.name === name)) throw new Error(`There's already a workspace folder called "${name}".`);
  const s = { name, kind, folder: `Documents/Drift workspaces/${name}`, there: true };
  await fs.mkdir(`${SPACES}/${name}`); localStorage.setItem(DEV, JSON.stringify([...dev(), s])); return s;
}
const devHub = (): HubInfo | null => { try { return JSON.parse(localStorage.getItem('drift-hub-dev') ?? 'null') as HubInfo | null; } catch { return null; } };
export const spaceFolders = {
  list: () => (isTauri ? call<SpaceFolder[]>('space_list') : Promise.resolve(dev())),
  /** A new folder of Drift's own. */
  make: (name: string) => (isTauri ? call<SpaceFolder>('space_make', { name, kind: 'here' }) : devAdd(name, 'here')),
  /** The owner picks the folder himself in a folder box (no name = it's called what the folder is called). null = he closed it. */
  pick: (name: string) => (isTauri ? call<SpaceFolder | null>('space_pick', { name }) : devAdd(name || 'Picked folder', 'folder')),
  /** Off this computer's list. The folder and its files stay. */
  forget: async (name: string) => { if (isTauri) return call<void>('space_forget', { name }); localStorage.setItem(DEV, JSON.stringify(dev().filter((s) => s.name !== name))); },
  /** This computer as the server for these rooms (none = stop). Gives its key and the addresses others can reach it at. */
  share: (rooms: string[]) => (isTauri ? call<HubInfo | null>('hub_share', { rooms }) : Promise.resolve(rooms.length ? devHub() : null)),
};
