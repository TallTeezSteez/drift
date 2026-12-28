// What a file in Docs is, and which left-menu tab and library page it belongs to:
// Docs (documents, databases, any other file), Boards (whiteboards, diagrams), Forms (forms + their answers).
// The files stay where they are on disk; each tab only shows its own kind. Tiny and plain: the left menu loads it at startup.
import { ATTACH, ext, type Entry } from './fs';

export type DocKind = 'doc' | 'board' | 'form' | 'diagram' | 'base';
export type Shelf = 'docs' | 'boards' | 'forms';

export const kindOf = (name: string): DocKind => {
  if (/\.drawio(\.svg)?$/i.test(name)) return 'diagram';
  const x = ext(name);
  return x === 'excalidraw' || x === 'dcanvas' ? 'board' : x === 'dform' ? 'form' : x === 'dbase' ? 'base' : 'doc';
};
export const shelfOf = (name: string): Shelf => {
  const k = kindOf(name);
  return k === 'board' || k === 'diagram' ? 'boards' : k === 'form' ? 'forms' : 'docs';
};
/** A file's name without the ending Drift adds. */
export const plainName = (name: string) => name.replace(/\.drawio\.svg$/i, '').replace(/\.(md|ddoc|docx|txt|dbase|dcanvas|excalidraw|dform|drawio)$/i, '');

const hidden = (e: Entry) => e.name === ATTACH || e.name.startsWith('.');
/** "<form> answers" folders that sit next to their form. */
const answerNames = (list: Entry[]) => new Set(list.filter((e) => !e.dir && kindOf(e.name) === 'form').map((e) => `${plainName(e.name)} answers`));

/** Every file of one tab under a folder, however deep (answers are not listed as files of their own). */
export function shelfFiles(list: Entry[], shelf: Shelf, out: Entry[] = []): Entry[] {
  const ans = answerNames(list);
  for (const e of list) {
    if (hidden(e)) continue;
    if (e.dir) { if (!ans.has(e.name)) shelfFiles(e.children ?? [], shelf, out); }
    else if (shelfOf(e.name) === shelf) out.push(e);
  }
  return out;
}

/** The answers folder of each form that has one, keyed by the form's path. */
export function answersOf(list: Entry[], out: Record<string, Entry> = {}): Record<string, Entry> {
  for (const e of list) {
    if (hidden(e)) continue;
    if (e.dir) answersOf(e.children ?? [], out);
    else if (kindOf(e.name) === 'form') {
      const d = list.find((x) => x.dir && x.name === `${plainName(e.name)} answers`);
      if (d) out[e.path] = d;
    }
  }
  return out;
}
