// Fonts beyond the built-in ones:
// 1. Every font installed on this PC (Windows comes with a lot; Office adds more). Found by the Rust side.
// 2. Font packs: free Google Fonts families, downloaded once into the notes folder (.drift/fonts) so they sync to
//    your other devices with your notes. Loaded after startup, so they never slow Drift down.
import { useSyncExternalStore } from 'react';
import { fs, isTauri } from './fs';
import { FONT_GROUPS, getSettings } from './settings';

export interface Installed { family: string; file: string; weight: string; style: string; pack: string }
export const DIR = '.drift/fonts';
export const MANIFEST = `${DIR}/fonts.json`;

export let state: { pc: string[]; installed: Installed[]; busy: string | null } = { pc: [], installed: [], busy: null };
const subs = new Set<() => void>();
export const set = (patch: Partial<typeof state>) => { state = { ...state, ...patch }; subs.forEach((f) => f()); };
export function useFonts() {
  return useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state);
}

/** Font lists for the pickers: built in, then added packs, then the PC's own (if turned on). */
export function fontGroups(st = state): { label: string; fonts: string[] }[] {
  const builtIn = new Set(FONT_GROUPS.flatMap((g) => g.fonts));
  const added = [...new Set((st.installed ?? []).map((i) => i.family))].filter((f) => !builtIn.has(f)).sort();
  const pc = getSettings().pcFonts ? (st.pc ?? []).filter((f) => !builtIn.has(f) && !added.includes(f)) : [];
  return [
    ...FONT_GROUPS,
    ...(added.length ? [{ label: 'Font packs', fonts: added }] : []),
    ...(pc.length ? [{ label: `On this PC (${pc.length})`, fonts: pc }] : []),
  ];
}

const loaded = new Set<string>();
export async function register(list: Installed[]) {
  for (const f of list) {
    if (loaded.has(f.file)) continue;
    try {
      const bytes = await fs.readBytes(`${DIR}/${f.file}`);
      const face = new FontFace(f.family, bytes as BufferSource, { weight: f.weight, style: f.style });
      await face.load();
      document.fonts.add(face);
      loaded.add(f.file);
    } catch { /* a missing file: the pack can be added again */ }
  }
}

/** Called once after startup, when the app is idle. */
export async function initFonts(): Promise<void> {
  try {
    const raw = (await fs.exists(MANIFEST)) ? await fs.readText(MANIFEST) : '[]';
    const parsed = JSON.parse(raw || '[]');
    const installed: Installed[] = Array.isArray(parsed) ? parsed : [];
    set({ installed });
    void register(installed);
  } catch { /* no packs yet */ }
  if (isTauri) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const pc = await invoke<string[] | null>('system_fonts');
      set({ pc: Array.isArray(pc) ? pc.filter((x) => typeof x === 'string') : [] });
    } catch { /* older build */ }
  }
}

