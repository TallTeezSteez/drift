// Font packs: the list, and adding/removing them. Loaded only from Settings > Fonts.
import { fs } from './fs';
import { DIR, MANIFEST, register, set, state, type Installed } from './fonts';

export interface FontPack { id: string; name: string; blurb: string; families: string[] }

export const FONT_PACKS: FontPack[] = [
  { id: 'clean', name: 'Clean & modern', blurb: 'Easy-reading sans fonts for everyday notes.', families: ['Inter', 'Roboto', 'Open Sans', 'Lato', 'Montserrat', 'Poppins', 'Work Sans', 'DM Sans', 'Manrope', 'Figtree', 'Outfit', 'Plus Jakarta Sans', 'Rubik'] },
  { id: 'classic', name: 'Classic & book', blurb: 'Serif fonts for essays, letters and reports.', families: ['Libre Baskerville', 'EB Garamond', 'Crimson Pro', 'Playfair Display', 'PT Serif', 'Noto Serif', 'Cormorant Garamond', 'Spectral', 'Bitter', 'Literata'] },
  { id: 'hand', name: 'Handwriting', blurb: 'Looks written by hand: journals, cards, sticky notes.', families: ['Patrick Hand', 'Kalam', 'Indie Flower', 'Shadows Into Light', 'Gloria Hallelujah', 'Architects Daughter', 'Dancing Script', 'Pacifico', 'Satisfy', 'Homemade Apple'] },
  { id: 'code', name: 'Coding & terminal', blurb: 'Fixed-width fonts for code, logs and the terminal.', families: ['Fira Code', 'Source Code Pro', 'Roboto Mono', 'Ubuntu Mono', 'Space Mono', 'Inconsolata', 'Fira Mono', 'IBM Plex Mono', 'Red Hat Mono', 'Geist Mono'] },
  { id: 'display', name: 'Headlines & display', blurb: 'Bold, eye-catching fonts for titles and posters.', families: ['Bebas Neue', 'Oswald', 'Anton', 'Archivo Black', 'Abril Fatface', 'Alfa Slab One', 'Righteous', 'Lobster', 'Bungee', 'Black Ops One'] },
  { id: 'friendly', name: 'Friendly & rounded', blurb: 'Soft, rounded fonts that feel relaxed.', families: ['Quicksand', 'Comfortaa', 'Varela Round', 'Baloo 2', 'Fredoka', 'Nunito Sans', 'M PLUS Rounded 1c', 'Mali'] },
  { id: 'readable', name: 'Extra readable', blurb: 'Made for easy reading, including dyslexia-friendly picks.', families: ['Lexend', 'Atkinson Hyperlegible Next', 'Andika', 'Source Sans 3', 'Noto Sans', 'Public Sans', 'Inter Tight'] },
];

const slug = (s: string) => s.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '');

/** Downloads one Google Fonts family (regular, bold, italic; Latin letters) into .drift/fonts. */
async function downloadFamily(family: string, pack: string): Promise<Installed[]> {
  const q = `${family.replace(/ /g, '+')}:ital,wght@0,400;0,700;1,400`;
  let res = await fetch(`https://fonts.googleapis.com/css2?family=${q}&display=swap`);
  if (!res.ok) res = await fetch(`https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}&display=swap`); // single-weight fonts
  if (!res.ok) throw new Error(`Google Fonts doesn't have ${family}.`);
  const css = await res.text();
  const out: Installed[] = [];
  // Each block starts with a comment naming its letters (latin, cyrillic…). Keep the latin ones.
  for (const block of css.split('/* ').slice(1)) {
    if (!block.startsWith('latin */')) continue;
    const url = /url\((https:[^)]+\.woff2)\)/.exec(block)?.[1];
    const weight = /font-weight:\s*(\d+)/.exec(block)?.[1] ?? '400';
    const style = /font-style:\s*(\w+)/.exec(block)?.[1] ?? 'normal';
    if (!url) continue;
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
    const file = `${slug(family)}-${weight}${style === 'italic' ? 'i' : ''}.woff2`;
    await fs.writeBytes(`${DIR}/${file}`, bytes);
    out.push({ family, file, weight, style, pack });
  }
  return out;
}

export async function addPack(id: string): Promise<{ added: number; failed: string[] }> {
  const pack = FONT_PACKS.find((p) => p.id === id);
  if (!pack) return { added: 0, failed: [] };
  set({ busy: id });
  const failed: string[] = [];
  let installed = state.installed.filter((i) => i.pack !== id);
  try {
    for (const fam of pack.families) {
      try { installed = [...installed, ...(await downloadFamily(fam, id))]; } catch { failed.push(fam); }
    }
    await fs.writeText(MANIFEST, JSON.stringify(installed, null, 1));
    set({ installed });
    await register(installed);
  } finally {
    set({ busy: null });
  }
  return { added: pack.families.length - failed.length, failed };
}

/** Takes a pack out of the font lists. Its files go to the Recycle Bin. */
export async function removePack(id: string): Promise<void> {
  const gone = state.installed.filter((i) => i.pack === id);
  const installed = state.installed.filter((i) => i.pack !== id);
  await fs.writeText(MANIFEST, JSON.stringify(installed, null, 1));
  set({ installed });
  for (const f of gone) { try { await fs.trash(`${DIR}/${f.file}`); } catch { /* already gone */ } }
}
