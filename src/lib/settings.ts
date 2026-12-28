import { useSyncExternalStore } from 'react';

// A look's id from the shared theme folder: 'mocha', 'spruce', 'aspen'... The list lives in src/lib/themes.ts, which only
// late-loading parts import, so the startup bundle stays small. App.tsx reads dark / light from the look's own color-scheme.
export type Theme = string;
export interface PrintOptions {
  paper: 'Letter' | 'A4' | 'Legal';
  orientation: 'portrait' | 'landscape';
  margins: 'narrow' | 'normal' | 'wide';
  scale: number;
  title: boolean;
  pageNumbers: boolean;
  date: boolean;
  keepColors: boolean;
}
export interface Settings {
  theme: Theme;
  /** The new look (Drift 2, src/fresh; the owner asked for it Dec 16, 2026): on unless switched off in Settings > Look. Off = the look from before. */
  fresh?: boolean;
  freshBar?: boolean; // new look: the full formatting bar shows (the Aa button); else only a small bar over picked text
  lastDark?: Theme; // the dark look Ctrl+Shift+L switches back to
  lastLight?: Theme; // ...and the light one it switches to (Latte until another light look is picked)
  transparency: number; // 0-80, dark looks only (same rule as Updraft)
  editorFont: string;
  editorSize: number;
  editorWidth: number;
  wrapTxt: boolean;
  lineNumbersTxt: boolean;
  sideFolded: boolean;
  sideWidth: number;
  sideResized?: boolean; // true once the left menu was dragged to a width (else the layout's own width)
  quickNoteHotkey: string;
  sectionsOpen: Record<string, boolean>;
  propsOpen: boolean;
  sideFilter: 'all' | 'notes' | 'docs' | 'files';
  uiScale: 'auto' | number; // whole-app size (TVs vs monitors)
  sized?: boolean; // the new look's own sizes are in (see sizeFresh)
  textSize: number; // words only (1 = the old small text, 1.15 = default); bars and buttons keep their size
  screenType?: string; // Settings > Look > Screen: 1080p monitor, 4K TV… (Auto size uses it)
  noteZoom: number; // percent, notes and text files
  docZoom: 'fit' | number; // percent, or fit the page to the window like Word's "Page width"
  tagsOpen: boolean;
  print: PrintOptions;
  plugins: Record<string, { enabled: boolean; config: Record<string, string> }>;
  journalOn?: boolean; // the Journal row in the left menu: a page a day (src/fresh/Journal.tsx). On unless switched off (he asked for it)
  remindOn?: boolean; // reminders (@date on a line, remind: on a page), repeating to-dos and pages (remindParts.ts). On unless switched off
  readAloud?: boolean; // Read aloud (src/readaloud/): play button on the page line, speaker over picked text, Ctrl+Shift+Space. Off by default
  readVoice?: string; // Read aloud: the natural (Kokoro) voice, e.g. 'af_heart'
  readSysVoice?: string; // Read aloud: the computer's own voice by name, used until the natural voice is downloaded
  readRate?: number; // Read aloud: speed, 0.75 to 2 (1 = normal)
  readGpu?: boolean; // Read aloud: let the graphics card make the voice when it can. Off unless switched on (q8 on WebAssembly is the tested path)
  suggestOn?: boolean; // suggested edits in docs (docSuggest.ts): Suggest switch, Changes panel, Word tracked changes. On unless switched off
  remindTime?: string; // a reminder with no time comes at this time ('HH:mm', default 09:00)
  pageTools?: boolean; // page tools: the ⠿ block handle, page icon and cover (src/editors/pageTools.ts). On unless switched off
  cleanWrite?: boolean; // writing without symbols: # ** - [ ] show as what they mean (src/editors/cleanWrite.ts). On unless switched off
  /** Focus mode (F11, View > Focus mode): only the page, full screen. Off by default; Settings > Editor. */
  focusOn?: boolean;
  /** Word files open in the exact view (docx-preview, read-only, Edit a copy) instead of straight to a doc copy. Off by default. */
  docxView?: boolean;
  /** PDFs open in Drift's own viewer (src/views/PdfView.tsx, read-only). On unless switched off; off = as before. */
  pdfView?: boolean;
  /** Docs show where each page ends (page view). Off = one endless page. */
  docPages?: boolean;
  /** Heading links ([[Page#Heading]]) and page embeds (![[Page]]) in Preview, the notebook reader and print. On unless switched off. */
  deepLinks?: boolean;
  /** Link preview: rest the mouse on a link to another page and a card shows its start (src/lib/linkPreview.ts). On unless switched off. */
  linkPreview?: boolean;
  /** Link cards: a web address alone on a line shows as a card with the site's title and picture (src/lib/linkCards.ts). On unless switched off. */
  linkCards?: boolean;
  /** Search looks inside PDFs, Word, Excel and PowerPoint files (src/lib/fileText.ts). On unless switched off. */
  fileText?: boolean;
  /** Links panel beside a page: Linked from, Links out, Mentions without a link (src/ui/LinksPanel.tsx). On unless switched off. */
  linksPanel?: boolean;
  linksPanelOpen?: boolean; // the Links panel is open (one for every page; starts closed)
  /** Links into Drift: drift://open / new / search links from other apps, and Copy link (src/lib/driftLinks.ts). On unless switched off. */
  driftLinks?: boolean;
  /** Version history: older copies of each page in .drift/history (on unless switched off; Settings > Editor). */
  historyOn?: boolean;
  historyEvery?: number; // minutes between copies while editing: 1, 5 (default), 15, 30
  historyKeep?: number; // days copies are kept: 3, 7 (default), 14, 30
  /** Merge and split pages: right-click a page > Merge into another page…, select text > Move to a new page… (on unless switched off). */
  composer?: boolean;
  docOutline?: boolean; // docs: the headings outline at the left of the page (the doc toolbar's Outline button)
  /** Pages (.md): the Outline button on the page toolbar (on unless switched off; Settings > Editor). */
  pageOutline?: boolean;
  pageOutlineOpen?: boolean; // the pages' Outline is open (one for every page; starts closed)
  /** Page strip: a line per heading beside a page or doc, a card on hover, a click goes there (src/ui/PageStrip.tsx). On unless switched off. */
  pageStrip?: boolean;
  /** Diagrams from text: ```mermaid blocks show as drawn diagrams (src/lib/textDiagrams.ts). On unless switched off. */
  textDiagrams?: boolean;
  /** Present a page as slides (src/views/Slides.tsx; View > Present, ··· menu, Ctrl+K). On unless switched off. */
  slidesOn?: boolean;
  focusTypewriter?: boolean; // the line you type stays in the middle (default on)
  focusDim?: boolean; // fade every paragraph but the one you're in (default on)
  focusInfo?: boolean; // words, words this session and the time in a corner that hides while you type (default on)
  focusWidth?: number; // text column width in Focus mode, px (default 720)
  focusGoal?: { kind: 'words' | 'minutes'; n: number } | null; // session goal: a thin line along the bottom fills up
  sharing: boolean; // live sharing through the home-server relay (Settings > Sharing)
  shareServer: string;
  shareKey: string;
  shareName: string;
  /** Workspaces on this computer besides the notes folder, the open one (null = the notes folder), and added servers (lib/spaceFolders.ts). */
  workspaces?: import('./spaceFolders').Workspace[];
  workspace?: string | null;
  servers?: import('./spaceFolders').Server[];
  notesName?: string; notesColor?: string; // what the notes folder is called in the workspace list
  shareColor: string;
  rulers: boolean;
  layout?: 'auto' | 'desktop' | 'tablet' | 'phone'; // screen layout (auto picks from the device)
  fingerDraw?: 'auto' | 'on' | 'off'; // drawing with a finger (auto: off on tablets so the pen writes and fingers scroll)
  favorites?: string[];
  /** Work / Personal modes on (View menu), and which one is showing (null = all). */
  modesOn?: boolean;
  /** Where new forms go (Settings > Editor > Forms folder). Empty = Docs/Forms. */
  formsDir?: string;
  /** Publish to the web (src/lib/publish.ts): a page's ··· menu sends a read-only copy to the Drift site. On unless switched off. */
  publishOn?: boolean;
  /** The Drift site (Vercel) address and its key (form sharing, Publish to the web). */
  formsServer?: string;
  formsKey?: string;
  /** Drift account (Settings › Account): this computer's sign-in. The token stays in settings, never in the notes folder. */
  account?: { token: string; email: string; name: string; mustChange?: boolean };
  /** The sign-in page at start was passed with "Use without signing in" (this computer only). */
  signinSkipped?: boolean;
  /** Whiteboard add-on (Excalidraw), on unless switched off: "New whiteboard" makes an .excalidraw board; off = the older ink canvas (.dcanvas). Files that already exist open either way. */
  whiteboardOn?: boolean;
  /** Databases: Cards and List views, groups that fold, and a totals row under Table (src/views/BaseView.tsx). On unless switched off. */
  baseViews?: boolean;
  /** Grammar (Wordly, built in): spelling, grammar, clarity and tone checks with underlines. Off by default.
   *  Settings > Grammar. The personal dictionary and ignored rules live in .drift/grammar.json. */
  grammarOn?: boolean;
  grammarPanel?: boolean; // the side panel (score, suggestions, rewrite) is showing
  grammarDialect?: 'en-US' | 'en-GB';
  grammarFormality?: 'neutral' | 'formal' | 'casual';
  grammarOff?: string[]; // kinds of checks turned off: correctness, clarity, engagement, delivery
  /** How much Grammar flags: light = clear mistakes only, standard (default) = mistakes plus plain-writing advice, all = every check. */
  grammarLevel?: 'light' | 'standard' | 'all';
  /** Deeper check: also run Harper (open-source grammar engine, a 20 MB WebAssembly file loaded only when this is on). Off by default. */
  grammarHarper?: boolean;
  /** Fix common typos as you type (teh -> the, dont -> don't, a lone i -> I). Needs Grammar on. Off by default. */
  grammarAutocorrect?: boolean;
  mode?: string | null;
  team?: { name: string; email?: string }[]; // people you can @mention
  seenMentions?: string[];
  toldMentions?: string[]; // Home menu (arrow next to Open)
  recents?: string[];
  inkTools?: Partial<import('../ink/InkToolbar').InkTools>; // last drawing tool, color and size
  docInkTools?: Partial<import('../ink/InkToolbar').InkTools>; // View > Rulers on docs
  pcFonts: boolean; // list the fonts installed on this PC in the font pickers
  sideTab?: 'notebooks' | 'notes' | 'docs' | 'boards' | 'forms' | 'files'; // phone / tablet menu tab (old values read as Docs)
  notebook?: string; // the notebook showing in the left menu
  libView?: Record<string, 'list' | 'grid' | 'carousel'>;
  /** Tools at the bottom of the left menu: true = tucked away (just the header shows). */
  toolsFold?: boolean;
  /** Pane layouts picker (thirds, quarters, big + small), the swap grip on each pane (Settings > Look). Off by default. */
  paneLayouts?: boolean;
  nbClick?: 'page' | 'folder'; // left menu: clicking a notebook opens its page (default) or just opens it like a folder
  /** Toolbar buttons hidden from the Toolbar menu, as 'note:bold' / 'doc:undo'. */
  tbHidden?: string[];
  /** Updates (Settings > About): Test = newest build from every change, Public = builds the owner shipped. Default Public. */
  updateChannel?: 'test' | 'public';
  /** Look for updates by itself (30 s after start, then every 6 hours) and show "Update ready" in the top bar. On unless switched off. */
  updateAuto?: boolean;
  /** Autosave on (default). Off: Ctrl+S saves; Drift still saves when you close a tab or quit. */
  autosave: boolean;
  galaxyUpdraft?: boolean; // Galaxy view shows Updraft meetings (and dictations linked from notes)
  /** Home page: opens first when Drift starts. homePath '' = the dashboard, or any note/doc path. */
  homeOn: boolean;
  freshHome?: boolean; // Home in the new look: off unless switched on (Settings > Look)
  homePath?: string;
  /** Name in Home's greeting ("Good morning, Sam"); empty = no name. */
  homeName?: string;
  /** Library: show "Loose pages" with the notebooks; list-view columns per library. */
  libLoose?: boolean;
  libCols?: Record<string, string[]>;
}

const DEFAULTS: Settings = {
  theme: 'drift',
  // On unless switched off: The owner asked (Nov 23, 2026) that the make-something tools are in plain sight, not tucked away.
  whiteboardOn: true,
  transparency: 0,
  editorFont: 'IBM Plex Sans',
  editorSize: 16,
  editorWidth: 820,
  wrapTxt: true,
  lineNumbersTxt: true,
  sideFolded: false,
  sideWidth: 248,
  quickNoteHotkey: 'CommandOrControl+Alt+N',
  sectionsOpen: {},
  propsOpen: true,
  sideFilter: 'all',
  uiScale: 'auto',
  textSize: 1.15,
  noteZoom: 100,
  docZoom: 'fit',
  tagsOpen: true,
  print: { paper: 'Letter', orientation: 'portrait', margins: 'normal', scale: 100, title: true, pageNumbers: true, date: false, keepColors: false },
  plugins: {},
  pcFonts: true,
  rulers: false,
  sharing: false,
  shareServer: '',
  shareKey: '',
  shareName: '',
  shareColor: '#89B4FA',
  autosave: true,
  homeOn: true,
};

const KEY = 'drift-settings-v1';
/** The Drift site (Vercel): Forms, Publish and accounts. Settings' own address wins when set. */
export const DRIFT_SITE = 'https://drift-forms.vercel.app';
let state: Settings = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { ...DEFAULTS, ...saved, print: { ...DEFAULTS.print, ...(saved.print ?? {}) } };
  } catch {
    return DEFAULTS;
  }
})();
// The new look (the only look on a computer since Dec 21, 2026) comes with its own theme: switched over once.
// Drift keeps five looks (KEEP in lib/themes.ts); one that's gone becomes Drift (dark) or Latte (light).
const KEEP_THEMES = ['drift', 'dark', 'powder', 'mocha', 'latte'];
const LIGHT_THEMES = ['latte', 'powder', 'bonneville', 'aspen', 'meadow'];
const kept = (t: Theme | undefined, fallback: Theme): Theme => (t && KEEP_THEMES.includes(t) ? t : t && LIGHT_THEMES.includes(t) ? 'latte' : fallback);
if (state.fresh !== true || !KEEP_THEMES.includes(state.theme) || (state.lastDark && !KEEP_THEMES.includes(state.lastDark)) || (state.lastLight && !KEEP_THEMES.includes(state.lastLight))) {
  state = state.fresh !== true
    ? { ...state, fresh: true, theme: 'drift', lastDark: 'drift', lastLight: kept(state.lastLight, 'latte') }
    : { ...state, theme: kept(state.theme, 'drift'), lastDark: kept(state.lastDark, 'drift'), lastLight: kept(state.lastLight, 'latte') };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ }
}
/** The new look is drawn at the size it should be, so its words aren't blown up on top of that (the old look was small and its words
 *  ran at 115%). Only sizes nobody touched change over. */
const NEW_SIZE = { textSize: 1, editorSize: 15 }, OLD_SIZE = { textSize: 1.15, editorSize: 16 };
/** Once, on a computer. */
export function sizeFresh(): void {
  if (state.sized) return;
  setSettings({ sized: true, ...(state.textSize === OLD_SIZE.textSize ? { textSize: NEW_SIZE.textSize } : {}), ...(state.editorSize === OLD_SIZE.editorSize ? { editorSize: NEW_SIZE.editorSize } : {}) });
}
const subs = new Set<() => void>();

export function getSettings(): Settings {
  return state;
}
export function setSettings(patch: Partial<Settings>): void {
  state = { ...state, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ }
  subs.forEach((f) => f());
}
export function useSettings(): Settings {
  return useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state);
}

/** Fonts in groups. The ones marked (built in) ship with Drift; the rest come with Windows / Office. */
export const FONT_GROUPS: { label: string; fonts: string[] }[] = [
  { label: 'Clean (sans)', fonts: ['IBM Plex Sans', 'Inter', 'Nunito', 'Atkinson Hyperlegible', 'Segoe UI', 'Calibri', 'Aptos', 'Arial', 'Verdana', 'Tahoma'] },
  { label: 'Classic (serif)', fonts: ['Lora', 'Merriweather', 'Source Serif 4', 'Georgia', 'Cambria', 'Times New Roman', 'Garamond', 'Book Antiqua'] },
  { label: 'Headline', fonts: ['Oswald', 'Playfair Display'] },
  { label: 'Code (mono)', fonts: ['IBM Plex Mono', 'JetBrains Mono', 'Consolas', 'Cascadia Code', 'Courier New'] },
  { label: 'Handwriting', fonts: ['Caveat', 'Segoe Print', 'Ink Free'] },
];
export const FONTS = FONT_GROUPS.flatMap((g) => g.fonts);
export const SIZES = [12, 13, 14, 15, 16, 17, 18, 20, 22, 24, 28];
