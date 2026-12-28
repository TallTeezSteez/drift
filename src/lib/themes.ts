// The list of looks from the shared theme folder (theme/themes.json; the colors are in theme/tokens.css).
// Keep this out of the startup bundle: only parts that load later import it (Settings, Canvas, Terminal).
import THEME_LIST from '../../theme/themes.json';
import { getSettings, setSettings } from './settings';

export interface ThemeInfo { id: string; name: string; mode: 'dark' | 'light'; about: string; swatch: Record<string, string> }
/** Drift shows five looks (the owner's pick, Dec 21, 2026): Drift, Dark, Light, Mocha, Latte. The shared theme folder keeps all of them for
 *  the owner's other apps. Keep in step with KEEP_THEMES in settings.ts. Light is the shared folder's Powder, shown under a plain name. */
const KEEP = ['drift', 'dark', 'powder', 'mocha', 'latte'];
const NAMES: Record<string, [string, string]> = { dark: ['Dark', 'Plain dark gray, blue'], powder: ['Light', 'Plain white, blue'] };
export const THEMES = KEEP.map((id) => (THEME_LIST as ThemeInfo[]).find((t) => t.id === id)!).filter(Boolean)
  .map((t) => (NAMES[t.id] ? { ...t, name: NAMES[t.id][0], about: NAMES[t.id][1] } : t));
/** The look for an id; Drift if the id isn't one we have (a setting saved by a newer Drift, say). */
export const themeInfo = (id: string): ThemeInfo => THEMES.find((x) => x.id === id) ?? THEMES[0];
export const isDarkTheme = (id: string) => themeInfo(id).mode === 'dark';
/** Ctrl+Shift+L: from a dark look to the light one used last (Latte to start with), and back to the last dark one. */
export function flipTheme(): void {
  const g = getSettings();
  setSettings(isDarkTheme(g.theme) ? { theme: g.lastLight ?? 'latte', lastDark: g.theme } : { theme: g.lastDark ?? 'drift', lastLight: g.theme });
}
