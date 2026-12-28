// Links into Drift, the app side (loads late, with launch.ts). The deep-link plugin hands over the raw drift:// link (a link
// clicked anywhere starts Drift, or a second start passes it on through single-instance); everything is checked here:
// readLink (driftLinkParts.ts) only lets through open / new / search / join (join only fills in the Join box, which asks first), a page must be one Drift already lists and can open,
// `new` always asks first and takes a free name in the Inbox, and links go one at a time with a burst of more than 5 in
// 10 seconds dropped. A link can never delete, rename, overwrite, run anything, change a setting or reach outside the notes folder.
import { onOpenUrl, getCurrent } from '@tauri-apps/plugin-deep-link'; // this file only loads late, so the plugin's few lines ride along
import { readLink, burstGate, pageLink, firstLines, cleanPage, NOT_HERE } from './driftLinkParts';
import { jumpWhenReady } from './deepLinks';
import { fs, freeName, INBOX } from './fs';
import { safeName } from './syncSafe';
import { getSettings } from './settings';
import { confirmBox, toast } from '../ui/store';

/** What App.tsx lends: the files Drift lists, which it can open, and the ways in. */
export interface LinkHost {
  paths(): string[];
  canOpen(path: string): boolean;
  open(path: string): Promise<void>;
  search(words: string): void;
  refresh(): Promise<void>;
  /** Shows the Join box with this invite in it. Nothing is joined until he clicks Join. */
  join(invite: string): void;
}

const gate = burstGate();
let chain: Promise<void> = Promise.resolve();
let asking = false; // a "quick note from a link" box is open: more of them are dropped, never lined up

/** One incoming link: counted against the burst limit, then handled after any link before it is done. */
export function takeLink(raw: string, host: () => LinkHost): void {
  const g = gate(Date.now());
  if (g === 'tell') toast('Too many Drift links came in at once, so Drift ignored them.');
  if (g !== 'ok') return;
  // One question at a time: a page that keeps sending notes can't keep him in a line of boxes.
  if (asking && /^drift:\/*new\b/i.test(raw.trim())) { toast('Another note came in from a link while Drift was asking about one, so Drift ignored it.'); return; }
  chain = chain.then(() => handle(raw, host())).catch(() => toast('Couldn\'t follow that Drift link.'));
}

async function handle(raw: string, host: LinkHost): Promise<void> {
  if (getSettings().driftLinks === false) return toast('A drift:// link came in, but Links into Drift is off (Settings > Editor).');
  const a = readLink(raw);
  if ('bad' in a) return toast(a.bad);
  if (a.do === 'search') return host.search(a.q);
  if (a.do === 'join') return host.join(a.invite);
  if (a.do === 'open') {
    // Only a file Drift already lists and opens itself: never makes a page, never a .docx copy, never a program.
    if (!host.paths().includes(a.page) || !host.canOpen(a.page)) return toast(NOT_HERE);
    await host.open(a.page);
    const deep = window.driftPeek?.api; // App.tsx's DeepApi, set on every render
    if (a.heading && deep) jumpWhenReady(a.page, a.heading, deep);
    return;
  }
  const name = safeName(a.name).replace(/^[.\s]+/, '').slice(0, 120).trim(); // no leading dot: such a file would be hidden
  const words = a.text.trim() ? `"${firstLines(a.text)}" (${a.text.trim().length.toLocaleString()} ${a.text.trim().length === 1 ? 'character' : 'characters'})` : 'no text';
  // The cursor starts on Cancel (`safe`): the link may arrive while he is typing, and a stray Space or Enter must not say yes.
  asking = true;
  let ok = false;
  try {
    ok = await confirmBox('Add a quick note from a link?',
      `Another app or a web page sent Drift a note${name ? ` called "${name}"` : ''}: ${words}. It goes into your Inbox as a new note; nothing else changes.`, 'Add to Inbox', false, true);
  } finally { asking = false; }
  if (!ok) return;
  if (!(await fs.exists(INBOX))) await fs.mkdir(INBOX);
  const d = new Date();
  const p2 = (n: number) => String(n).padStart(2, '0'); // the quick note's usual name: "2026-11-30 0912.md"
  const path = await freeName(INBOX, name ? `${name}.md` : `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}${p2(d.getMinutes())}.md`);
  await fs.writeText(path, `${name && !a.text.trim() ? `# ${name}` : a.text.trim()}\n`);
  await host.refresh();
  toast('Added to Inbox');
}

/** Listens for links from the plugin, and takes the one Drift was started with. Desktop only. */
export async function watchDriftLinks(host: () => LinkHost): Promise<void> {
  let last = '';
  let at = 0;
  const take = (urls: string[] | null) => {
    for (const u of (urls ?? []).slice(0, 6)) {
      if (!/^drift:/i.test(String(u).trim())) continue; // on the Mac the plugin also reports files opened from Finder: not ours
      if (u === last && Date.now() - at < 3000) continue; // the start link can arrive both ways: once is enough
      last = u; at = Date.now();
      takeLink(String(u), host);
    }
  };
  await onOpenUrl(take);
  // The link Drift was started with stays there after a window reload (Switch harbor): follow it once per run.
  const first = (await getCurrent().catch(() => null))?.[0];
  if (first && sessionStorage.getItem('drift-link-start') !== first) { sessionStorage.setItem('drift-link-start', first); take([first]); }
}

/** Copies the drift:// link to a page (or a heading on it). Library pages, Home and files outside the folder (all with a ":") have none. */
export async function copyLink(path: string, heading?: string): Promise<void> {
  if (cleanPage(path) !== path) return toast('Open a page in your Drift folder first.');
  try { await navigator.clipboard.writeText(pageLink(path, heading)); toast(heading ? 'Copied a link to this heading' : 'Copied a link to this page'); }
  catch { toast('Couldn\'t copy the link.'); }
}
