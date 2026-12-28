// The new look (Drift 2): small shared parts. Design: docs/superpowers/specs/2026-12-16-drift-2-look-design.md
import { ClipboardList, File, FileText, FileType2, Image as ImageIcon, Network, PenTool, Shapes, Table2 } from 'lucide-react';
import { ATTACH, dirName, ext, type Entry } from '../lib/fs';
import { NB_ROOT, orderedDirs } from '../lib/notebooks';
import { kindOf, plainName } from '../lib/docKinds';
import { dayWords, journalDay, onlyDays } from '../lib/journal';
import { getSettings } from '../lib/settings';
import { isEdge } from '../lib/edge';
import { isSpaceRoot, SPACES } from '../lib/spaceFolders';
import type { Props } from '../lib/tags';
import { usePageIcon } from '../lib/pageIcons';


/** The property that lists the other folders a page also shows in. Its one real home is where the file is. */
export const ALSO = 'also';
export const alsoOf = (p: Props | undefined): string[] => (Array.isArray(p?.[ALSO]) ? (p![ALSO] as string[]) : typeof p?.[ALSO] === 'string' && p![ALSO] ? [p![ALSO] as string] : []);

const ROOTS = ['Notes', 'Docs', 'Files', 'Inbox'];
/** The fixed folders on disk never show as folders here, except Files. A workspace's own folder doesn't either. */
export const isRoot = (dir: string) => !dir || ROOTS.includes(dir) || isSpaceRoot(dir);
/** A folder's path in plain words: no "Notes" or "Docs" in front. */
export const folderWords = (dir: string): string[] => { const p = dir.split('/'); return p[0] === 'Files' ? p : p.slice(p[0] === SPACES ? 2 : 1); };
/** A journal page is called by its day. */
export const pageName = (path: string) => { const d = journalDay(path); return d ? dayWords(d) : plainName(path.split('/').pop()!); };
/** "Field Standards / Furnace", "Quick notes", or "Not in a folder". */
export const placeOf = (path: string) => {
  const d = dirName(path);
  return d === 'Inbox' ? 'Quick notes' : isRoot(d) && d !== 'Files' ? 'Not in a folder' : folderWords(d).join(' / ');
};
export const skip = (e: Entry) => e.name === ATTACH || e.name.startsWith('.');

/** Notes and Docs can each hold a folder with the same name. The new look shows them as one: this is the other half's path, or null. */
export const otherHalf = (dir: string): string | null => (/^Notes\//.test(dir) ? `Docs/${dir.slice(6)}` : /^Docs\//.test(dir) ? `Notes/${dir.slice(5)}` : null);
/** A folder and, when it was shown together with one from Docs, where that one is. */
export interface Shown extends Entry { half?: string; children?: Shown[] }
function join2(a: Shown[], b: Shown[]): Shown[] {
  const out = [...a];
  for (const e of b) {
    const i = e.dir ? out.findIndex((x) => x.dir && x.name.toLowerCase() === e.name.toLowerCase()) : -1;
    if (i < 0) out.push(e); else out[i] = { ...out[i], half: e.path, children: join2(out[i].children ?? [], e.children ?? []) };
  }
  return out;
}
/** The folders of the other workspaces (lib/spaceFolders.ts). */
export const spaceDirs = (tree: Entry[]): Entry[] => tree.find((e) => e.path === SPACES)?.children ?? [];
/** Every folder at the top of a workspace. In the notes folder (no `home`): the ones in Notes (in the owner's own order), then Docs, then Files itself. */
export function topFolders(tree: Entry[], home?: string | null): Shown[] {
  const keep = (e: Entry) => getSettings().journalOn === false || !onlyDays(e); // the journal's home is the Journal row
  if (home) return orderedDirs(home, (spaceDirs(tree).find((e) => e.path === home)?.children ?? []).filter((e) => e.dir && !skip(e) && keep(e)));
  const of = (n: string) => tree.find((e) => e.path === n)?.children?.filter((e) => !skip(e)) ?? [];
  const files = tree.find((e) => e.path === 'Files');
  const notes = of('Notes').filter(keep);
  return [...join2(orderedDirs(NB_ROOT, notes), of('Docs').filter((e) => e.dir)), ...(files?.children?.some((e) => !skip(e)) ? [files] : [])];
}
/** Pages that aren't in any folder. */
export function loose(tree: Entry[], home?: string | null): Entry[] {
  if (home) return (spaceDirs(tree).find((e) => e.path === home)?.children ?? []).filter((e) => !e.dir && !skip(e));
  return ['Notes', 'Docs'].flatMap((n) => tree.find((e) => e.path === n)?.children?.filter((e) => !e.dir && !skip(e)) ?? []);
}
export function everyPage(tree: Entry[]): Entry[] {
  const out: Entry[] = [];
  const walk = (list: Entry[]) => { for (const e of list) { if (skip(e)) continue; if (e.dir) walk(e.children ?? []); else out.push(e); } };
  walk(tree);
  return out;
}
export function everyFolder(tree: Entry[]): Entry[] {
  const out: Entry[] = [];
  const walk = (list: Entry[]) => { for (const e of list) if (e.dir && !skip(e)) { out.push(e); walk(e.children ?? []); } };
  topFolders(tree).forEach((e) => walk([e]));
  return out;
}

export type Kind = 'page' | 'doc' | 'board' | 'form' | 'table' | 'file';
export function kindName(path: string): Kind {
  const k = kindOf(path);
  if (k === 'board' || k === 'diagram' || isEdge(path)) return 'board';
  if (k === 'form') return 'form';
  if (k === 'base') return 'table';
  const x = ext(path);
  return x === 'md' || x === 'txt' ? 'page' : x === 'ddoc' || x === 'docx' ? 'doc' : 'file';
}
export function KindIcon({ path }: { path: string }) {
  const own = usePageIcon(path);
  if (own) return <span className="f-emo" aria-hidden="true">{own}</span>;
  const k = kindOf(path);
  if (isEdge(path)) return <Shapes className="icon" />;
  if (k === 'diagram') return <Network className="icon" />;
  if (k === 'board') return <PenTool className="icon" />;
  if (k === 'form') return <ClipboardList className="icon" />;
  if (k === 'base') return <Table2 className="icon" />;
  const x = ext(path);
  if (x === 'ddoc' || x === 'docx') return <FileType2 className="icon" />;
  if (x === 'md' || x === 'txt') return <FileText className="icon" />;
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(x)) return <ImageIcon className="icon" />;
  return <File className="icon" />;
}

export function ago(ms?: number): string {
  if (!ms) return '';
  const d = Date.now() - ms, day = 86_400_000;
  if (d < 60_000) return 'Just now';
  if (d < 3_600_000) return `${Math.round(d / 60_000)} min ago`;
  if (d < day) return `${Math.round(d / 3_600_000)} h ago`;
  if (d < 2 * day) return 'Yesterday';
  const t = new Date(ms);
  return t.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(t.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
}
