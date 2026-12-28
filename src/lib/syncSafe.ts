// Sync safety, the plain parts (no app imports, so `npm run test:sync` runs this file directly).

/** What is on disk: modified time (ms) and size. */
export interface Stamp { modified: number; size: number }

/** Same file as last time? Any difference, older or newer, means another device changed it. */
export const sameStamp = (a?: Stamp | null, b?: Stamp | null): boolean => !!a && !!b && a.modified === b.modified && a.size === b.size;

/** A copy that Syncthing, OneDrive, Dropbox or Drift made because a file changed in two places. */
export const isConflictName = (name: string): boolean => /\.sync-conflict-|-conflict|\(conflicted copy\)/.test(name);

/** Syncthing's own conflict name, so its warning and Drift's count find it: "Note.sync-conflict-20261130-101500-DRIFT.md". */
export function conflictName(name: string, at = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const when = `${at.getFullYear()}${p(at.getMonth() + 1)}${p(at.getDate())}-${p(at.getHours())}${p(at.getMinutes())}${p(at.getSeconds())}`;
  const dot = name.lastIndexOf('.');
  return dot > 0 ? `${name.slice(0, dot)}.sync-conflict-${when}-DRIFT${name.slice(dot)}` : `${name}.sync-conflict-${when}-DRIFT`;
}

/** Characters no Windows PC can hold in a name (plus control characters). */
const BAD = /[\\/:*?"<>|\u0000-\u001f\u007f]/g;
/** True when the name has a character that becomes a dash in `safeName`. */
export const hasBadChars = (name: string): boolean => new RegExp(BAD.source).test(name);

/** A name that works on Windows, Mac and iPhone: bad characters become "-", spaces at the ends go, and Windows'
 *  reserved names (CON, PRN, AUX, NUL, COM1-9, LPT1-9, with any extension) get a "_". A FOLDER also loses dots and
 *  spaces at its end (Windows can't hold "Mr. Smith." as a folder; a file "Mr. Smith..md" is fine). */
export function safeName(name: string, folder = false): string {
  let s = name.replace(BAD, '-').trim();
  if (folder) s = s.replace(/[. ]+$/, '');
  const m = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.exec(s);
  if (m) s = m[1] + '_' + s.slice(m[1].length);
  return s;
}

// Changes made in the app to the .drift tags / notebooks / modes files. A reload from sync that started before one of
// these is not applied, so it can never put back what was just changed.
let storeEdits = 0;
export const storeEdited = (): void => { storeEdits++; };
export const storeEditCount = (): number => storeEdits;
