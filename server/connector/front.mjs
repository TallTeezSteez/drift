// Front matter, the same way Drift reads and writes it (a copy of the plain parts of src/lib/tags.ts: change both).
// "key: value", "key: [a, b]" and "- item" lists. Keys Drift doesn't know are kept as they were.

const FM = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(\r?\n|$)/;

export function cleanTag(t) {
  return String(t).trim().replace(/^#/, '').replace(/[,[\]\n\r]/g, '').replace(/\s+/g, '-').slice(0, 40);
}

function scalar(v) {
  const t = v.trim();
  if (t === '') return null;
  if (/^(true|false)$/i.test(t)) return t.toLowerCase() === 'true';
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  return t.replace(/^(['"])(.*)\1$/, '$2');
}

export function parseYaml(front) {
  const out = {};
  const lines = front.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = /^([A-Za-z0-9_ -][^:]*):\s*(.*)$/.exec(lines[i]);
    if (!m || /^\s/.test(lines[i])) continue;
    const key = m[1].trim();
    const rest = m[2].trim();
    if (rest.startsWith('[')) out[key] = rest.replace(/^\[|\]$/g, '').split(',').map((x) => String(scalar(x) ?? '')).filter(Boolean);
    else if (rest === '') {
      const list = [];
      while (i + 1 < lines.length && /^\s*-\s+/.test(lines[i + 1])) list.push(String(scalar(lines[++i].replace(/^\s*-\s+/, '')) ?? ''));
      out[key] = list.length ? list : null;
    } else out[key] = scalar(rest);
  }
  return out;
}

function yamlValue(v) {
  if (Array.isArray(v)) return `[${v.map((x) => (/[,[\]:#]/.test(x) ? `"${x}"` : x)).join(', ')}]`;
  if (v === null || v === undefined) return '';
  if (typeof v === 'string' && (/^[\s'"[{>|*&!%@`-]|: |#/.test(v) || /^(true|false|\d+)$/i.test(v))) return JSON.stringify(v);
  return String(v);
}

export function splitFrontMatter(raw) {
  const m = FM.exec(raw);
  if (!m) return { front: null, body: raw, tags: [], props: {} };
  const all = parseYaml(m[1]);
  const tagVal = all.tags ?? all.tag;
  const tags = [...new Set((Array.isArray(tagVal) ? tagVal : typeof tagVal === 'string' ? tagVal.split(/[,\s]+/) : []).map(cleanTag).filter(Boolean))];
  const props = { ...all };
  delete props.tags;
  delete props.tag;
  return { front: m[1], body: raw.slice(m[0].length), tags, props };
}

export function joinFrontMatter(front, tags, body, props) {
  const lines = front === null ? [] : front.split(/\r?\n/);
  const known = new Set(['tags', 'tag', ...Object.keys(parseYaml(front ?? '')), ...Object.keys(props ?? {})]);
  const kept = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^([^\s:][^:]*):\s*(.*)$/.exec(lines[i]);
    if (m && known.has(m[1].trim())) {
      if (!m[2].trim()) while (i + 1 < lines.length && /^\s*-\s+/.test(lines[i + 1])) i++;
      continue;
    }
    kept.push(lines[i]);
  }
  const out = [];
  if (tags.length) out.push(`tags: [${tags.join(', ')}]`);
  const p = props ?? parseYaml(front ?? '');
  for (const [k, v] of Object.entries(p)) if (k !== 'tags' && k !== 'tag' && v !== null && v !== undefined && !(Array.isArray(v) && !v.length)) out.push(`${k}: ${yamlValue(v)}`);
  const all = [...out, ...kept.filter((l) => l.trim())];
  if (!all.length) return body;
  return `---\n${all.join('\n')}\n---\n${body}`;
}

/** A property key that is safe to write as one front matter line. */
export const okKey = (k) => /^[A-Za-z0-9_][A-Za-z0-9_ -]{0,39}$/.test(k) && !/^(tags|tag)$/i.test(k);

/** A property value that is safe as one line: text with no line breaks, numbers, true / false, lists of short text. */
export function okValue(v) {
  if (v === null) return true;
  if (typeof v === 'boolean') return true;
  if (typeof v === 'number') return Number.isFinite(v);
  if (typeof v === 'string') return v.length <= 500 && !/[\r\n]/.test(v);
  if (Array.isArray(v)) return v.length <= 50 && v.every((x) => typeof x === 'string' && x.length <= 100 && !/[\r\n,[\]]/.test(x));
  return false;
}
