// Links into Drift (drift://) from other apps, a browser or an email: building them and reading them. Pure, no imports
// (npm run test:links). A link can come from any web page, so readLink treats it as hostile: it only ever answers one of the
// four things a link may ask (open a page, add a quick note, search, offer a shared page to join) or says why it was refused. The app side is driftLinks.ts.

/** Whole link, page path, heading, note name, search words and note text (UTF-8 bytes) at most. */
export const CAPS = { link: 32_000, page: 1_000, heading: 500, name: 200, q: 500, text: 20_000 };

export type LinkAsk =
  | { do: 'open'; page: string; heading: string }
  | { do: 'new'; name: string; text: string }
  | { do: 'search'; q: string }
  /** A live page someone shared (lib/collab.ts invite). Only fills in the Join box: joining takes his click. */
  | { do: 'join'; invite: string }
  | { bad: string };

export const NOT_HERE = 'That link doesn\'t point at a page in this notes folder.';

// encodeURIComponent leaves ! ' ( ) * alone; some apps end a link at a ")" so those are encoded too. "/" stays readable.
const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** drift://open?page=Notes/Install%20SOPs/Gas%20piping.md(&heading=…) for a page's path inside the notes folder. */
export function pageLink(path: string, heading = ''): string {
  return `drift://open?page=${enc(path).replace(/%2F/g, '/')}${heading ? `&heading=${enc(heading)}` : ''}`;
}

// Control characters (and DEL) never belong in a link's parts; a note's text may keep tabs and line breaks.
const CTRL = /[\u0000-\u001f\u007f]/;
const CTRL_TEXT = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

/** A page path as Drift names it ("Notes/a/b.md"), or null when it could point anywhere else: absolute, a drive, a share,
 *  "." / "..", hidden folders (.drift), a ":" (drive letters, ext: tabs, other schemes) or empty parts. */
export function cleanPage(page: string): string | null {
  if (!page || page.length > CAPS.page || CTRL.test(page) || page.includes(':')) return null;
  const p = page.replace(/\\/g, '/');
  if (p.startsWith('/') || p.startsWith('~')) return null;
  const parts = p.split('/');
  if (parts.some((x) => !x || x === '.' || x === '..' || x.startsWith('.'))) return null;
  return parts.join('/');
}

/** Reads a drift:// link. Unknown actions, missing or repeated parts, bad paths and anything too long are refused. */
export function readLink(raw: unknown): LinkAsk {
  if (typeof raw !== 'string') return { bad: 'That isn\'t a Drift link.' };
  if (raw.length > CAPS.link) return { bad: 'That Drift link is too long.' };
  const m = /^drift:\/\/([a-z]*)\/?(?:\?([^#]*))?(?:#.*)?$/is.exec(raw.trim());
  if (!m) return { bad: 'That isn\'t a Drift link.' };
  const q = new Map<string, string>();
  for (const pair of (m[2] ?? '').split('&')) {
    if (!pair) continue;
    const i = pair.indexOf('=');
    let k: string, v: string;
    try {
      k = decodeURIComponent((i < 0 ? pair : pair.slice(0, i)).replace(/\+/g, ' '));
      v = i < 0 ? '' : decodeURIComponent(pair.slice(i + 1).replace(/\+/g, ' '));
    } catch { return { bad: 'That Drift link is broken (bad % code).' }; }
    if (q.has(k)) return { bad: 'That Drift link says the same part twice, so Drift ignored it.' };
    q.set(k, v);
  }
  const get = (k: string) => q.get(k) ?? '';
  const act = m[1].toLowerCase();
  if (act === 'open') {
    const page = cleanPage(get('page'));
    const heading = get('heading').trim();
    if (!page || heading.length > CAPS.heading || CTRL.test(heading)) return { bad: NOT_HERE };
    return { do: 'open', page, heading };
  }
  if (act === 'new') {
    const name = get('name').trim().replace(/\.md$/i, '').trim();
    const text = get('text').replace(/\r\n?/g, '\n');
    if (name.length > CAPS.name || CTRL.test(name) || CTRL_TEXT.test(text)) return { bad: 'That Drift link\'s note has characters a note can\'t hold.' };
    if (new TextEncoder().encode(text).length > CAPS.text) return { bad: 'That Drift link\'s note is too long (20 kB at most).' };
    if (!name && !text.trim()) return { bad: 'That Drift link has no note in it.' };
    return { do: 'new', name, text };
  }
  if (act === 'search') {
    const words = get('q').trim();
    if (!words || words.length > CAPS.q || CTRL.test(words)) return { bad: 'That Drift search link has no words Drift can search for.' };
    return { do: 'search', q: words };
  }
  if (act === 'join') {
    const invite = get('invite').trim();
    if (!/^drift-share:[A-Za-z0-9+/=]{20,3000}$/.test(invite)) return { bad: 'That Drift invite link is broken. Ask for a new one.' };
    return { do: 'join', invite };
  }
  return { bad: 'Drift links can only open a page, add a quick note, search or offer a shared page.' };
}

/** More than `most` links in `ms` = dropped. Answers 'ok', 'tell' (the first one dropped: say so once) or 'drop'.
 *  Dropped links count too, so a steady flood stays shut out until it stops. */
export function burstGate(most = 5, ms = 10_000) {
  let times: number[] = [];
  let told = false;
  return (now: number): 'ok' | 'tell' | 'drop' => {
    times = times.filter((t) => now - t < ms).slice(-most);
    times.push(now);
    if (times.length <= most) { told = false; return 'ok'; }
    if (told) return 'drop';
    told = true;
    return 'tell';
  };
}

/** The first lines of a note's text for the confirm box. */
export function firstLines(text: string, lines = 4, chars = 300): string {
  const cut = text.trim().split('\n').slice(0, lines).join(' / ');
  return cut.length > chars ? `${cut.slice(0, chars)}…` : cut;
}
