// Tags and properties.
// Where a file's tags and properties (due date, category, status…) are saved:
// - markdown notes: in the note's front matter (the "---" block at the top), the same way Obsidian does it;
// - Drift docs: inside the .ddoc file;
// - everything else (text files, pictures…): in .drift/tags.json in the notes folder.
// Tag colors and property types live in .drift/tags.json too, so every note shares one list.
import { fs } from './fs';

export const TAG_STORE = '.drift/tags.json';
export const TAG_COLORS = ['#CBA6F7', '#F38BA8', '#FAB387', '#F9E2AF', '#A6E3A1', '#94E2D5', '#89DCEB', '#89B4FA', '#B4BEFE', '#F5C2E7', '#EBA0AC', '#9399B2'];

export type PropType = 'text' | 'number' | 'date' | 'checkbox' | 'select' | 'multi' | 'link' | 'url';
export interface PropDef { type: PropType; options?: { name: string; color: string }[] }
export type PropValue = string | number | boolean | string[] | null;
export type Props = Record<string, PropValue>;

export interface TagStore {
  version: 1;
  tags: Record<string, { color: string }>;
  props: Record<string, PropDef>;
  files: Record<string, string[]>; // tags for file types that can't hold them themselves
  fileProps: Record<string, Props>; // properties for those same files
}

export function emptyStore(): TagStore {
  return { version: 1, tags: {}, props: {}, files: {}, fileProps: {} };
}

export async function loadStore(): Promise<TagStore> {
  try {
    if (!(await fs.exists(TAG_STORE))) return emptyStore();
    const j = JSON.parse(await fs.readText(TAG_STORE));
    return { version: 1, tags: j.tags ?? {}, props: j.props ?? {}, files: j.files ?? {}, fileProps: j.fileProps ?? {} };
  } catch {
    return emptyStore();
  }
}
export async function saveStore(s: TagStore): Promise<void> {
  await fs.writeText(TAG_STORE, JSON.stringify(s, null, 2));
}

export function cleanTag(t: string): string {
  return t.trim().replace(/^#/, '').replace(/[,[\]\n\r]/g, '').replace(/\s+/g, '-').slice(0, 40);
}

// ---- Front matter -----------------------------------------------------------------------------------------------
// A small YAML reader for what notes actually use: "key: value", "key: [a, b]" and "- item" lists.
const FM = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(\r?\n|$)/;

export interface Split { front: string | null; body: string; tags: string[]; props: Props }

function scalar(v: string): PropValue {
  const t = v.trim();
  if (t === '') return null;
  if (/^(true|false)$/i.test(t)) return t.toLowerCase() === 'true';
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  return t.replace(/^(['"])(.*)\1$/, '$2');
}

export function parseYaml(front: string): Props {
  const out: Props = {};
  const lines = front.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = /^([A-Za-z0-9_ -][^:]*):\s*(.*)$/.exec(lines[i]);
    if (!m || /^\s/.test(lines[i])) continue;
    const key = m[1].trim();
    const rest = m[2].trim();
    if (rest.startsWith('[')) out[key] = rest.replace(/^\[|\]$/g, '').split(',').map((x) => String(scalar(x) ?? '')).filter(Boolean);
    else if (rest === '') {
      const list: string[] = [];
      while (i + 1 < lines.length && /^\s*-\s+/.test(lines[i + 1])) list.push(String(scalar(lines[++i].replace(/^\s*-\s+/, '')) ?? ''));
      out[key] = list.length ? list : null;
    } else out[key] = scalar(rest);
  }
  return out;
}

function yamlValue(v: PropValue): string {
  if (Array.isArray(v)) return `[${v.map((x) => (/[,[\]:#]/.test(x) ? `"${x}"` : x)).join(', ')}]`;
  if (v === null || v === undefined) return '';
  if (typeof v === 'string' && (/^[\s'"[{>|*&!%@`-]|: |#/.test(v) || /^(true|false|\d+)$/i.test(v))) return JSON.stringify(v);
  return String(v);
}

export function splitFrontMatter(raw: string): Split {
  const m = FM.exec(raw);
  if (!m) return { front: null, body: raw, tags: [], props: {} };
  const all = parseYaml(m[1]);
  const tagVal = all.tags ?? all.tag;
  const tags = [...new Set((Array.isArray(tagVal) ? tagVal : typeof tagVal === 'string' ? tagVal.split(/[,\s]+/) : []).map(cleanTag).filter(Boolean))];
  const props: Props = { ...all };
  delete props.tags;
  delete props.tag;
  return { front: m[1], body: raw.slice(m[0].length), tags, props };
}

/** Writes tags and properties back to the front matter. Keys Drift doesn't know about are kept as they were. */
export function joinFrontMatter(front: string | null, tags: string[], body: string, props?: Props): string {
  const lines = front === null ? [] : front.split(/\r?\n/);
  const known = new Set(['tags', 'tag', ...Object.keys(parseYaml(front ?? '')), ...Object.keys(props ?? {})]);
  // Keep lines for keys we don't manage (and anything we can't read), drop the ones we rewrite.
  const kept: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^([^\s:][^:]*):\s*(.*)$/.exec(lines[i]);
    if (m && known.has(m[1].trim())) {
      if (!m[2].trim()) while (i + 1 < lines.length && /^\s*-\s+/.test(lines[i + 1])) i++;
      continue;
    }
    kept.push(lines[i]);
  }
  const out: string[] = [];
  if (tags.length) out.push(`tags: [${tags.join(', ')}]`);
  const p = props ?? parseYaml(front ?? '');
  for (const [k, v] of Object.entries(p)) if (k !== 'tags' && k !== 'tag' && v !== null && v !== undefined && !(Array.isArray(v) && !v.length)) out.push(`${k}: ${yamlValue(v)}`);
  const all = [...out, ...kept.filter((l) => l.trim())];
  if (!all.length) return body;
  return `---\n${all.join('\n')}\n---\n${body}`;
}
