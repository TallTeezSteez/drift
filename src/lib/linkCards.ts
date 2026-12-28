// Link cards (Dec 21, 2026; `linkCards`, Settings > Editor, on unless switched off because the owner asked for it): a web address alone on a
// line of a page shows as a card (src/editors/cleanWrite.ts draws it). The site is read once by Rust (`link_card`, src-tauri/src/linkcard.rs:
// internet addresses only) and kept in `.drift/linkcards.json`, so a page opens with its cards without going online again.
// Loaded the first time a page has such a line.
import { invoke } from '@tauri-apps/api/core';
import { fs, isTauri } from './fs';

export interface Card { title: string; text: string; image: string; site: string }
const STORE = '.drift/linkcards.json';
const KEEP = 500; // newest cards kept on disk
const FRESH = 30 * 24 * 3600e3; // read a site again after 30 days

type Kept = Record<string, { at: number; card: Card }>;
let disk: Kept | null = null;
let loading: Promise<void> | null = null;
const asking = new Map<string, Promise<Card | null>>();
let saveTimer: number | undefined;

const clean = (c: unknown): Card | null => {
  if (!c || typeof c !== 'object') return null;
  const o = c as Record<string, unknown>, s = (k: string, n: number) => (typeof o[k] === 'string' ? (o[k] as string).slice(0, n) : '');
  const image = s('image', 2000);
  return { title: s('title', 200), text: s('text', 400), image: image.startsWith('https://') ? image : '', site: s('site', 80) };
};

async function load() {
  if (disk) return;
  loading ??= (async () => {
    const out: Kept = {};
    try {
      const raw = JSON.parse(await fs.readText(STORE)) as { cards?: Record<string, { at?: unknown; card?: unknown }> };
      for (const [url, v] of Object.entries(raw.cards ?? {})) {
        const card = clean(v?.card);
        if (card && typeof v.at === 'number' && /^https?:\/\//i.test(url)) out[url] = { at: v.at, card };
      }
    } catch { /* no file yet, or not readable: start empty */ }
    disk = out;
  })();
  await loading;
}

function save() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    if (!disk) return;
    const newest = Object.entries(disk).sort((a, b) => b[1].at - a[1].at).slice(0, KEEP);
    disk = Object.fromEntries(newest);
    void fs.writeText(STORE, JSON.stringify({ version: 1, cards: disk }, null, 1)).catch(() => {});
  }, 1500);
}

/** The card for a web address: from the kept copy, else read from the site once. Null when the site can't be read. */
export function linkCard(url: string): Promise<Card | null> {
  const had = asking.get(url);
  if (had) return had;
  const p = (async () => {
    await load();
    const kept = disk![url];
    if (kept && Date.now() - kept.at < FRESH) return kept.card;
    if (!isTauri) { // browser preview: no going online, just the address
      const host = new URL(url).host.replace(/^www\./, '');
      return { title: host, text: url, image: '', site: host };
    }
    try {
      const card = clean(await invoke('link_card', { url }));
      if (card && (card.title || card.text)) { disk![url] = { at: Date.now(), card }; save(); }
      return card;
    } catch { return kept?.card ?? null; }
  })();
  asking.set(url, p);
  return p;
}
