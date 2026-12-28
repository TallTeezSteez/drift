// Links between notes. In markdown notes they're Obsidian-style [[Note name]] (or [[Note name|shown text]]),
// plus normal [text](Notes/Some note.md) links. In docs they're links whose address starts with "drift:".
// The graph view and "Linked from" use these.
import { baseName } from './fs';
import { targetTries } from './linkParts';

const WIKI = /\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|[^\]\n]*)?\]\]/g;
// Heading links on (deepLinks): the whole target, "#Heading" included, so a page named "C# notes" still counts.
const WIKI_FULL = /\[\[([^\]|\n]+)(?:\|[^\]\n]*)?\]\]/g;
const MDLINK = /\[[^\]\n]*\]\(([^)\s]+)\)/g;

export function isWeb(href: string): boolean {
  return /^(https?:|mailto:|www\.)/i.test(href);
}

/** The link targets written in a note (not yet matched to files). `full` keeps "#Heading" on (match them with `resolveTarget`). */
export function linksInMarkdown(text: string, full = false): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(full ? WIKI_FULL : WIKI)) { const t = m[1].trim(); if (t && !t.startsWith('#')) out.push(t); }
  for (const m of text.matchAll(MDLINK)) if (!isWeb(m[1]) && !/^(data:|#)/.test(m[1]) && !/\.(png|jpe?g|gif|webp|svg)$/i.test(m[1])) out.push(decodeURI(m[1]));
  return out;
}

/** Note links held in properties (a "Link to a note" property is saved as [[Name]]). */
export function linksInProps(props: Record<string, unknown> | undefined): string[] {
  const out: string[] = [];
  for (const v of Object.values(props ?? {})) for (const x of Array.isArray(v) ? v : [v]) {
    const m = typeof x === 'string' ? /^\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/.exec(x.trim()) : null;
    if (m) out.push(m[1].trim());
  }
  return out;
}

export function linksInDoc(doc: any): string[] {
  const out: string[] = [];
  const walk = (n: any) => {
    for (const m of n?.marks ?? []) if (m.type === 'link' && typeof m.attrs?.href === 'string' && m.attrs.href.startsWith('drift:')) out.push(decodeURI(m.attrs.href.slice(6)));
    if (n?.type === 'driftEmbed' && typeof n.attrs?.target === 'string') out.push(n.attrs.target); // a board or table shown in the doc
    n?.content?.forEach(walk);
  };
  walk(doc);
  if (typeof doc === 'string') for (const m of doc.matchAll(/href="drift:([^"]+)"/g)) out.push(decodeURI(m[1]));
  return out;
}

const norm = (s: string) => s.toLowerCase().replace(/\.(md|ddoc|txt)$/i, '').trim();

/** Matches a written link to a file: exact path first, then by name (like Obsidian), notes before docs. */
export function resolveLink(target: string, paths: string[], fromPath?: string): string | null {
  if (paths.includes(target)) return target;
  if (fromPath) {
    const rel = fromPath.split('/').slice(0, -1).concat(target).join('/');
    if (paths.includes(rel)) return rel;
  }
  const t = norm(target.split('/').pop() ?? target);
  const want = norm(target);
  const hits = paths.filter((p) => norm(baseName(p)) === t);
  if (!hits.length) return null;
  const exactFolder = hits.find((p) => norm(p).endsWith(want));
  return exactFolder ?? hits.sort((a, b) => (a.endsWith('.md') ? -1 : 1) - (b.endsWith('.md') ? -1 : 1))[0];
}

/** The [[name]] Drift writes for a file: just the name, or the path when two files share a name. */
export function wikiName(path: string, paths: string[]): string {
  const name = baseName(path).replace(/\.(md)$/i, '');
  const same = paths.filter((p) => norm(baseName(p)) === norm(baseName(path)));
  return same.length > 1 ? path.replace(/\.md$/i, '') : name;
}

/** Matches a link that may carry a "#Heading": the whole text as a page first, then split at a "#" (linkParts.ts).
 *  "#Heading" alone means the page it is written in (`fromPath`). */
export function resolveTarget(target: string, paths: string[], fromPath?: string): { path: string; heading: string } | null {
  for (const t of targetTries(target)) {
    const path = t.page ? resolveLink(t.page, paths, fromPath) : fromPath ?? null;
    if (path) return { path, heading: t.heading };
  }
  return null;
}
