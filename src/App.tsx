import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bold, CheckSquare, Code, Copy, Download, Eye, FilePlus2, FileType2, FolderInput, FolderPlus, Heading1, Heading2,
  Heading3, ImagePlus, Italic, Link2, List, ListOrdered, Minus, Pencil, Quote, Scissors, Square, Strikethrough,
  Trash2, ClipboardPaste, Wand2, X, FileCode2, NotebookPen, FolderOpen, Puzzle, Inbox as InboxIcon, Clock, Plus,
  Columns2, GripVertical, Printer, Save, RefreshCwOff, FileText, ChevronDown, Settings as Gear, PanelLeft, SunMoon, Keyboard, SpellCheck, RotateCcw,
  Undo2, Redo2, TextSelect, Search, Replace, Underline, Table, SquareCode, RemoveFormatting, Pilcrow, Info,
  BookOpen, LifeBuoy, Monitor, Tag as TagIcon, ZoomIn, ZoomOut, Upload, Link as LinkIcon, RefreshCw, LayoutTemplate, MoreHorizontal, Highlighter, ChevronRight, SlidersHorizontal, Pin, PinOff, Palette as PaletteIcon, Users, LogIn, Eraser, Ruler, PenTool, Star, AudioLines, Bell, AtSign, Check,
  Cloud, CloudUpload, Mail as MailIcon, CalendarDays, CalendarPlus,
  FileDown,
  Layers, Folder,
  LibraryBig, ClipboardList, Orbit, House, Anchor, Type,
  Rows2, LayoutGrid, Grid2x2, Maximize2, ArrowRight, History as HistoryIcon, ListTree, Shapes, Lock, LockOpen, Palette as Swatch, Columns3, RotateCw, Globe, Volume2 } from 'lucide-react';
import { fs, isTauri, ext, baseName, dirName, join, stem, freeName, INBOX, ATTACH, WELCOME, type Entry } from './lib/fs';
import { safeName, sameStamp, conflictName, hasBadChars, storeEdited, storeEditCount, type Stamp } from './lib/syncSafe';
import { getSettings, setSettings, sizeFresh, useSettings, SIZES } from './lib/settings';
import { fontGroups, initFonts, useFonts } from './lib/fonts';
import { detectLayout, installLongPress, isIOS, useLayout } from './lib/layout';
import { isMac } from './lib/platform';
import { SizeBox } from './ui/Pickers';
/** Links panel beside a page (src/ui/LinksPanel.tsx, `linksPanel` / `linksPanelOpen`): the bottom bar's "linked here" count, View > Links, Ctrl+K "Links". */
const LinksPanel = lazy(() => import('./ui/LinksPanel'));
const TableGrid = lazy(() => import('./ui/TableGrid'));
const LayoutPicker = lazy(() => import('./ui/LayoutPicker'));
const PageOutline = lazy(() => import('./ui/PageOutline'));
const PageStrip = lazy(() => import('./ui/PageStrip'));
import { remapNotebooks, loadNotebooks, appendSection, NB_STORE } from './lib/notebooks';
import { homeRoot, isSpaceRoot, serversOf, spaceFolders, SPACES, type HubInfo, type SpaceFolder, type Workspace } from './lib/spaceFolders';
import type { SpaceApp } from './space/app';
import type { Status as SpaceStatus } from './space/engine';
import { dayWords, isJournalDir, isoDay, journalDay, journalDir, journalPath, onlyDays, realDay, writtenDays } from './lib/journal';
import { assign as assignMode, MODE_FILE, loadModes, modeFilter, modeOf, remapModes, saveModes, DEFAULT_MODES, type Mode } from './lib/modes';
import { cleanThreads, mentionsMe, type Thread } from './lib/comments';
import { audioChip, dictationChip, dictationTime, isAudio } from './ui/mediaChip';
import { mdToHtml, countWords } from './lib/md';
import {
  applyWindowGlass, windowAction, registerHotkeys, checkForUpdates, pickImageFile, pickAnyFile, revealInFolder,
  pickOpenFile, readExternal, writeExternal, saveCopy, applyAppScale, autoScale, appVersion, setScreenType, SCREENS, applyTextSize, TEXT_SIZES,
} from './lib/system';
import { paperOf, handOf, loadHandFont, paperClasses, PAPER_KEYS } from './lib/paper';
import { coverNow } from './lib/coverUrl';
import { setPageIcons, pageIcon } from './lib/pageIcons';
import { keyOf, localStamp, pageReminder, remindersIn, type Reminder } from './lib/remindParts';
import type { Repeat } from './lib/repeatParts';
const repeatParts = () => import('./lib/repeatParts');
import type { Due } from './fresh/Remind';
import { TAG_STORE, loadStore, saveStore, splitFrontMatter, joinFrontMatter, emptyStore, TAG_COLORS, type TagStore, type Props, type PropValue, type PropDef } from './lib/tags';
import { cleanPage, DEFAULT_PAGE, type PageStyle } from './lib/page';
import { linksInMarkdown, linksInDoc, linksInProps, resolveLink, resolveTarget, isWeb, wikiName } from './lib/links';
import type { DeepApi } from './lib/deepLinks';
import type { LinkHost } from './lib/driftLinks';
import type { LinkResult } from './ui/LinkDialog';
const LinkDialog = lazy(() => import('./ui/LinkDialog').then((m) => ({ default: m.LinkDialog })));
import type { BaseConfig, BaseRow } from './views/BaseView';
import { TagBar, TagEditor, ZoomControl } from './ui/Tags';
import type { EditorHandle } from './editors/MarkdownEditor';
// The text editor (CodeMirror, about 400 kB) isn't needed to show Home. A page open from last time: it loads side by side with the app.
// Otherwise it loads the moment the first screen is up, so it is already there when a page is opened.
const loadEditor = () => import('./editors/MarkdownEditor');
if (/"kind":"(md|txt)"/.test(localStorage.getItem('drift-session') ?? '')) void loadEditor();
else setTimeout(() => ('requestIdleCallback' in window ? requestIdleCallback(() => void loadEditor(), { timeout: 1500 }) : void loadEditor()), 900);
const MarkdownEditor = lazy(() => loadEditor().then((m) => ({ default: m.MarkdownEditor })));
import type { DocHandle } from './editors/DocEditor';
import { DRAG_TYPE, matchesFilter, SECTION_DIR, SECTIONS, type SearchHit, type SideFilter } from './ui/sideBits';
// The new look (src/fresh, on unless switched off). Only the left menu in use is loaded: both load as the app starts, side by side with it.
import type { FindCommand } from './fresh/Find';
import type { Act } from './fresh/SelectBar';
import type { EmbedSpot } from './fresh/PageEmbed';
import type { Collection } from './lib/collections';
import { edgeFile, mergeDrawings, pageOfEdge, withoutEdges } from './lib/edgeParts';
import { edgeFirst, edges, forgetEdge, isEdge, remapEdge, setEdge, setEdges } from './lib/edge';
const freshOn = () => true;
if (detectLayout() === 'desktop') sizeFresh();
const sideLoad = freshOn() ? import('./fresh/Side') : null;
if (sideLoad) void import('./fresh/Home'); // what Drift opens to
const Side = lazy(() => sideLoad ?? import('./fresh/Side'));
const Sidebar = lazy(() => import('./ui/Sidebar').then((m) => ({ default: m.Sidebar })));
const TagPage = lazy(() => import('./fresh/Lists').then((m) => ({ default: m.TagPage })));
const CollectionPage = lazy(() => import('./fresh/Lists').then((m) => ({ default: m.CollectionPage })));
const TrashPage = lazy(() => import('./fresh/Lists').then((m) => ({ default: m.TrashPage })));
const RemindCards = lazy(() => import('./fresh/Remind').then((m) => ({ default: m.RemindCards })));
const RemindersPage = lazy(() => import('./fresh/Remind').then((m) => ({ default: m.RemindersPage })));
const RepeatBox = lazy(() => import('./fresh/Remind').then((m) => ({ default: m.RepeatBox })));
const EdgePage = lazy(() => { (window as unknown as { EXCALIDRAW_ASSET_PATH?: string }).EXCALIDRAW_ASSET_PATH = '/excalidraw/'; return import('./whiteboard/EdgePage'); });
const PageHead = lazy(() => import('./fresh/PageHead'));
const IconPick = lazy(() => import('./fresh/IconPick'));
const Find = lazy(() => import('./fresh/Find'));
const FreshHome = lazy(() => import('./fresh/Home'));
const AllPages = lazy(() => import('./fresh/Pages').then((m) => ({ default: m.AllPages })));
const QuickNotes = lazy(() => import('./fresh/Pages').then((m) => ({ default: m.QuickNotes })));
const PageEmbeds = lazy(() => import('./fresh/PageEmbed'));
const Workspaces = lazy(() => import('./fresh/Workspaces'));
const SharePop = lazy(() => import('./fresh/SharePop'));
const SelectBar = lazy(() => import('./fresh/SelectBar'));
// Read aloud (src/readaloud/, `readAloud`, off by default): the player bar, loaded the first time something is read.
const ReadPlayer = lazy(() => import('./readaloud/Player'));
const ALL_TAB = '::lib:all';
/** The new look's list pages, opened from the left menu: a tag, a collection, Trash (src/fresh/Lists.tsx). Like All docs they take no tab of their own. */
const TAG_TAB = '::lib:tag:', COLL_TAB = '::lib:coll:', TRASH_TAB = '::lib:trash', REMIND_TAB = '::lib:reminders';
/** One file in the tree by its path. */
function findIn(list: Entry[], path: string): Entry | undefined {
  for (const e of list) { if (e.path === path) return e; if (e.children && path.startsWith(`${e.path}/`)) { const f = findIn(e.children, path); if (f) return f; } }
  return undefined;
}
const isList = (p: string) => p === ALL_TAB || p === TRASH_TAB || p === REMIND_TAB || p.startsWith(TAG_TAB) || p.startsWith(COLL_TAB);
/** A journal day with no page yet. A day that has one opens as the page itself, with the week bar above it. */
const JOURNAL_TAB = '::lib:journal:';
const journalOf = (p: string | undefined) => (!p ? null : p.startsWith(JOURNAL_TAB) ? p.slice(JOURNAL_TAB.length) : journalDay(p));
const Journal = lazy(() => import('./fresh/Journal'));
const DayBar = lazy(() => import('./fresh/Journal').then((m) => ({ default: m.DayBar })));
import { GlobalLayers } from './ui/Overlays';
import { DriftMark } from './ui/DriftMark';
import type { PaletteItem } from './ui/Palette';
const Palette = lazy(() => import('./ui/Palette').then((m) => ({ default: m.Palette })));
const QuickNote = lazy(() => import('./ui/Palette').then((m) => ({ default: m.QuickNote })));
const ShortcutSheet = lazy(() => import('./ui/ShortcutSheet'));
const FocusOverlay = lazy(() => import('./ui/Focus'));
import type { SettingsTab } from './ui/SettingsDialog';
const SettingsDialog = lazy(() => import('./ui/SettingsDialog').then((m) => ({ default: m.SettingsDialog })));
import type { PrintJob } from './ui/Print';
import { PrintRoot, escapeHtml } from './ui/printRoot';
const PrintDialog = lazy(() => import('./ui/Print').then((m) => ({ default: m.PrintDialog })));
import { confirmBox, openMenu, promptBox, toast, type MenuEntry } from './ui/store';
import { BUILTIN_PLUGINS } from './plugins/builtins';
import { UPDRAFT_LINK, updraftReady } from './plugins/updraft';
import type { PluginContext } from './plugins/api';

const DocEditor = lazy(() => import('./editors/DocEditor').then((m) => ({ default: m.DocEditor })));
const LibraryView = lazy(() => import('./views/LibraryView'));
const PublishBox = lazy(() => import('./ui/PublishBox').then((m) => ({ default: m.PublishBox })));
const GraphView = lazy(() => import('./views/GraphView'));
const FormView = lazy(() => import('./forms/FormView'));
const HomeView = lazy(() => import('./views/HomeView'));
const NotebookView = lazy(() => import('./views/NotebookView'));
const StartPage = lazy(() => import('./ui/StartPage'));
const BaseView = lazy(() => import('./views/BaseView'));
const ImportDialog = lazy(() => import('./ui/ImportExport').then((m) => ({ default: m.ImportDialog })));
const TemplatePicker = lazy(() => import('./ui/TemplatePicker'));
const CanvasView = lazy(() => import('./views/CanvasView'));
import * as PT from './lib/paneTree';
/** Word exact view and PDF viewer tabs (src/views/FileView.tsx picks one). */
const FileView = lazy(() => import('./views/FileView'));
// Grammar (Wordly, built in). Nothing of it loads until Settings > Grammar is switched on.
const GrammarLayer = lazy(() => import('./grammar/GrammarUI'));
const GrammarPanel = lazy(() => import('./grammar/GrammarUI').then((m) => ({ default: m.GrammarPanel })));
const GrammarChip = lazy(() => import('./grammar/GrammarUI').then((m) => ({ default: m.GrammarChip })));
import ErrorBoundary from './ui/ErrorBoundary';
const PropertiesPanel = lazy(() => import('./ui/Properties').then((m) => ({ default: m.PropertiesPanel })));
const SharePanel = lazy(() => import('./ui/SharePanel').then((m) => ({ default: m.SharePanel })));
const UpdraftPanel = lazy(() => import('./ui/UpdraftPanel').then((m) => ({ default: m.UpdraftPanel })));
const ModesDialog = lazy(() => import('./ui/ModesDialog'));
const HistoryDialog = lazy(() => import('./ui/History'));
const ExportDialog = lazy(() => import('./ui/ImportExport').then((m) => ({ default: m.ExportDialog })));
/** Heading links and page embeds ([[Page#Heading]], ![[Page]]): on unless switched off (Settings > Editor). */
const deepOn = () => getSettings().deepLinks !== false;
const compOn = () => getSettings().composer !== false;
const docxToHtml = async (d: Uint8Array) => (await import('./lib/docx')).docxToHtml(d, !!getSettings().docxView);
const docToDocx = async (j: any, page?: PageStyle) => (await import('./lib/docx')).docToDocx(j, page);

type Kind = 'md' | 'txt' | 'ddoc' | 'inbox' | 'graph' | 'base' | 'canvas' | 'library' | 'form' | 'home';
interface Tab { id: string; path: string; kind: Kind; preview?: boolean; pinned?: boolean; color?: string }
/** Pinned tabs always sit first (left), keeping their own order. */
const pinFirst = (tabs: Tab[]) => [...tabs.filter((t) => t.pinned), ...tabs.filter((t) => !t.pinned)];
/** Tab colors: the theme's own colors, so they work in light and dark. */
const TAB_COLORS: { name: string; v: string }[] = [
  { name: 'Red', v: 'red' }, { name: 'Orange', v: 'peach' }, { name: 'Yellow', v: 'yellow' }, { name: 'Green', v: 'green' },
  { name: 'Teal', v: 'teal' }, { name: 'Blue', v: 'blue' }, { name: 'Purple', v: 'accent' }, { name: 'Pink', v: 'pink' },
];
interface Pane { id: string; tabs: Tab[]; active: string | null }
interface Buffer { kind: Kind; text: string; doc: any; front: string | null; tags: string[]; props: Props; words: number; chars: number; state: 'saved' | 'dirty' | 'saving'; mtime?: number; disk?: Stamp | null; rev?: number; page?: PageStyle; ink?: import('./ink/types').InkItem[]; comments?: Thread[] }
/** What the bin is called here (Mac: Trash). */
const BIN = isMac ? 'Trash' : 'Recycle Bin';
type Overlay = { type: 'ws'; view: import('./fresh/Workspaces').WsView } | { type: 'sharepage'; path: string } | { type: 'palette'; initial: string } | { type: 'quick' } | { type: 'settings'; tab: SettingsTab } | { type: 'keys'; tab?: 'keys' | 'md' } | { type: 'print'; job: PrintJob } | { type: 'tag'; edit: string | null; thenAddTo?: string | string[] } | { type: 'link'; initial: { href: string; text: string } | null; resolve(r: LinkResult | null): void } | { type: 'import' } | { type: 'export' } | { type: 'templates'; dir: string } | { type: 'updraft'; mode: 'view' | 'pick'; target?: string } | { type: 'share'; path: string } | { type: 'join'; code?: string } | { type: 'modes' } | { type: 'history'; path: string } | null;

/** Tabs of tools that were taken out of Drift (Dec 2026): dropped from saved sessions. */
const GONE_TABS = /^::(typing|code|read:|lib:reading|lib:books)/;
const KIND_LABEL: Record<Kind, string> = { md: 'Markdown', txt: 'Plain text', ddoc: 'Document', inbox: 'Inbox', graph: 'Galaxy', base: 'Database', canvas: 'Canvas', library: 'Library', form: 'Form', home: 'Home' };
const IMG_EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'];
const INBOX_TAB = '::inbox';
const GRAPH_TAB = '::graph';
/** Library pages (Notebooks, Docs): '::lib:notebooks', '::lib:docs'. */
const LIB_TAB = '::lib:';
/** The three library pages over the Docs folder: Docs (documents), Boards (whiteboards, diagrams), Forms. */
const DOCS_LIB = /^::lib:(docs|boards|forms)$/;
/** The dashboard home page. */
const HOME_TAB = '::home';
/** Home: off in the new look until the owner turns it on (Dec 16, 2026: "I don't think we need a home page"). Drift then opens where he left off. */
const NO_WS: Workspace[] = [];
/** New look: the sets of tabs (Ctrl+Alt+T) are called tab sets, because a workspace is something else there. */
const SETS = () => (freshOn() ? 'tab set' : 'workspace');
const homeShown = () => (freshOn() ? getSettings().freshHome === true : getSettings().homeOn !== false);
/** Word exact view (`docxView`): `::lib:word:<notes path>`, or `::lib:word:outside/<name>` for a file opened from outside. */
const WORD_TAB = '::lib:word:';
/** PDF viewer (`pdfView`): `::lib:pdf:<notes path>`, or `::lib:pdf:outside/<n>/<name>` for a file opened from outside. */
const PDF_TAB = '::lib:pdf:';
/** On a board these belong to the board: duplicate, group, in front / behind, zoom, find on the board. */
const BOARD_KEYS = new Set(['Ctrl+D', 'Ctrl+G', 'Ctrl+Shift+G', 'Ctrl+[', 'Ctrl+]', 'Ctrl+Shift+[', 'Ctrl+Shift+]', 'Ctrl+=', 'Ctrl+-', 'Ctrl+0', 'Ctrl+F', 'Ctrl+Z', 'Ctrl+Shift+Z', 'Ctrl+Y']);
const COPY_LINK = 'Copy link to this page';
const EXT = 'ext:'; // tabs for files outside the notes folder, opened with Open… (edited in place, like Notepad)
const TAB_DRAG = 'application/x-drift-tab';
/** A pane dragged by its grip onto another pane: they swap places (Pane layouts setting). */
const PANE_DRAG = 'application/x-drift-pane';

let idSeq = 0;
const newId = () => `t${Date.now().toString(36)}${(idSeq++).toString(36)}`;
const isExt = (p: string) => p.startsWith(EXT);
const realName = (p: string) => (isExt(p) ? p.slice(EXT.length).split(/[\\/]/).pop() ?? p : baseName(p));
const shortName = (p: string) => (p === INBOX_TAB ? 'Quick notes' : p === HOME_TAB ? 'Home' : p === GRAPH_TAB ? 'Galaxy view' : p === ALL_TAB ? 'All docs' : p === TRASH_TAB ? 'Trash' : p === REMIND_TAB ? 'Reminders' : p.startsWith(TAG_TAB) ? p.slice(TAG_TAB.length) : p.startsWith(COLL_TAB) ? 'Collection' : p.startsWith(JOURNAL_TAB) ? dayWords(p.slice(JOURNAL_TAB.length), true) : p === `${LIB_TAB}notebooks` ? 'Notebooks' : p === `${LIB_TAB}docs` ? 'Docs' : p === `${LIB_TAB}boards` ? 'Boards' : p === `${LIB_TAB}forms` ? 'Forms' : p === `${LIB_TAB}files` ? 'Files' : p.startsWith(`${LIB_TAB}nb:`) ? p.split('/').pop()! : p.startsWith(WORD_TAB) ? stem(p) : realName(p).replace(/\.drawio\.svg$/i, '').replace(/\.(md|ddoc|dbase|dcanvas|excalidraw|dform|drawio)$/i, ''));

function flatten(list: Entry[], out: Entry[] = []): Entry[] {
  for (const e of list) { out.push(e); if (e.children) flatten(e.children, out); }
  return out;
}
function kindOf(path: string): Exclude<Kind, 'inbox' | 'graph' | 'library' | 'home'> | null {
  const x = ext(realName(path));
  if (x === 'dbase') return 'base';
  if (x === 'dcanvas' || x === 'excalidraw') return 'canvas';
  if (x === 'dform') return 'form';
  return x === 'md' || x === 'markdown' ? 'md' : ['txt', 'log', 'csv', 'json', 'ini', 'cfg', 'xml', 'yml', 'yaml', 'toml'].includes(x) ? 'txt' : x === 'ddoc' ? 'ddoc' : null;
}
function quickName(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}.md`;
}
function cleanProps(p: Props): Props {
  return Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined));
}
function serialize(b: Buffer): string {
  if (b.kind === 'ddoc') {
    const o: any = { drift: 1, doc: b.doc };
    if (b.page) o.page = b.page;
    if (b.tags.length) o.tags = b.tags;
    if (Object.keys(b.props).length) o.props = cleanProps(b.props);
    if (b.ink?.length) o.ink = b.ink; // drawings on the doc
    if (b.comments?.length) o.comments = b.comments;
    return JSON.stringify(o);
  }
  if (b.kind === 'canvas') return b.doc?.ex ?? JSON.stringify({ drift: 1, kind: 'canvas', items: b.doc?.items ?? [], view: b.doc?.view ?? { x: 0, y: 0, z: 1 }, paper: b.doc?.paper ?? 'dots' });
  if (b.kind === 'base' || b.kind === 'form') return JSON.stringify(b.doc, null, 2);
  if (b.kind === 'md') return joinFrontMatter(b.front, b.tags, b.text, cleanProps(b.props));
  return b.text;
}
/** Reads a page with the stamp of exactly what was read (none for files outside the notes folder). */
const readFile = async (p: string): Promise<{ text: string; stamp: Stamp | null }> => (isExt(p) ? { text: await readExternal(p.slice(EXT.length)), stamp: null } : fs.readStamped(p));
/** Saves a page; gives back the stamp of exactly what was written (null outside the notes folder). */
const writeFile = async (p: string, data: string): Promise<Stamp | null> => { if (isExt(p)) { await writeExternal(p.slice(EXT.length), data); return null; } return fs.writeStamped(p, data); };
/** Version history, rule 1: the first save of a page this run waits (1.5 s at most) for a copy of what is on disk.
 *  A history problem never fails, slows or reorders a save (src/lib/history.ts, lazy). */
const histSeen = new Set<string>();
const VH = 'Version history: older copies of this page';
/** Slides are showing (src/views/Slides.tsx): the app's own keys and mouse side buttons step aside. */
const presenting = () => (window as { driftPresenting?: boolean }).driftPresenting === true; // a flag Slides.tsx sets, never a class: a page's own HTML could carry any class
/** The Outline (pages: PageOutline.tsx, `pageOutline` / `pageOutlineOpen`; docs: `docOutline`): toolbar button, View > Outline, Ctrl+K. */
const OUTLINE = 'Outline: headings of this page or doc, click one to go there';
const canOutline = (k?: string) => k === 'ddoc' || (k === 'md' && getSettings().pageOutline !== false && document.documentElement.dataset.layout !== 'phone');
async function historyFirst(path: string) {
  if (histSeen.has(path) || isExt(path) || getSettings().historyOn === false) return;
  histSeen.add(path);
  try { await Promise.race([import('./lib/history').then((h) => h.before(path)), new Promise((r) => setTimeout(r, 1500))]); } catch { /* ignore */ }
}
/** Plain text out of a saved doc, for search. */
function docText(raw: string): string {
  try {
    const j = JSON.parse(raw);
    if (j.html) return String(j.html).replace(/<[^>]+>/g, ' ');
    const out: string[] = [];
    const walk = (n: any) => { if (n?.text) out.push(n.text); n?.content?.forEach(walk); };
    walk(j.doc);
    return out.join(' ');
  } catch { return raw; }
}

/** Where new things go: notes in Notes, docs in Docs, text files and everything else in Files. */
const KIND_SECTION: Record<'md' | 'txt' | 'ddoc', string> = { md: 'Notes', ddoc: 'Docs', txt: 'Files' };
const homeOf = (p: string) => { const k = kindOf(p); return k === 'md' || k === 'base' ? 'Notes' : k === 'ddoc' || k === 'canvas' || k === 'form' ? 'Docs' : 'Files'; };
const sectionOf = (p: string) => SECTIONS.find((s) => p === s || p.startsWith(s + '/')) ?? '';

/** The ready-made layouts Ctrl+Alt+L steps through: side by side, stacked, grid (3 or 4 panes). */
type PaneLayout = 'row' | 'col' | 'grid';
/** A workspace: its own panes and tabs, and how they sit (`tree`, see src/lib/paneTree.ts). Switch with Ctrl+Alt+1..9. */
interface Space { id: string; name: string; panes: Pane[]; focused: number; tree: PT.PNode }
/** What older versions saved instead of `tree`. Still read so saved workspaces carry over. */
interface OldSpaceLayout { layout?: unknown; sizes?: unknown; grid?: unknown }
const MAX_PANES = 4;
const freshSpace = (name: string): Space => { const id = newId(); return { id: newId(), name, panes: [{ id, tabs: [], active: null }], focused: 0, tree: PT.leaf(id) }; };
/** A ready-made layout as a tree over these panes. */
function presetTree(l: PaneLayout, paneIds: string[]): PT.PNode {
  return PT.fromOld(l, undefined, undefined, paneIds);
}

function cleanSpace(sp: Partial<Space> & OldSpaceLayout & { panes?: Pane[] }, name: string): Space {
  const panes: Pane[] = (sp.panes?.length ? sp.panes : [{ id: newId(), tabs: [], active: null }]).slice(0, MAX_PANES)
    .map((p: Pane) => ({ ...p, tabs: p.tabs.filter((t) => !isExt(t.path) && t.kind in KIND_LABEL && !GONE_TABS.test(t.path)) }))
    .map((p: Pane) => ({ ...p, active: p.tabs.some((t) => t.id === p.active) ? p.active : p.tabs[0]?.id ?? null }));
  const paneIds = panes.map((p) => p.id);
  const tree = PT.fits(sp.tree, paneIds) ? PT.normalize(sp.tree) : PT.fromOld(sp.layout, sp.sizes, sp.grid, paneIds);
  return { id: sp.id ?? newId(), name: sp.name || name, panes, focused: Math.min(sp.focused ?? 0, panes.length - 1), tree };
}

function loadSession(): { spaces: Space[]; current: number } {
  try {
    const s = JSON.parse(localStorage.getItem('drift-session') ?? 'null');
    if (Array.isArray(s?.spaces) && s.spaces.length) {
      const spaces = s.spaces.map((sp: Space, i: number) => cleanSpace(sp, `Workspace ${i + 1}`));
      return { spaces, current: Math.min(Math.max(0, s.current ?? 0), spaces.length - 1) };
    }
    if (s?.panes?.length) return { spaces: [cleanSpace({ panes: s.panes, focused: s.focused }, 'Main')], current: 0 }; // before workspaces
  } catch { /* fresh start */ }
  return { spaces: [freshSpace('Main')], current: 0 };
}

/** Link cards: a web address alone on a line of a page (src/lib/linkCards.ts, loaded on the first one). */
const cardFor = (url: string) => import('./lib/linkCards').then((m) => m.linkCard(url));

export default function App() {
  const s = useSettings();
  const [tree, setTree] = useState<Entry[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(JSON.parse(localStorage.getItem('drift-expanded') ?? '["Notes"]')));
  const initial = useMemo(loadSession, []);
  const start = initial.spaces[initial.current];
  // The open workspace lives in panes / focused / ptree. The others wait in `spaces`
  // (spaces[spaceIdx] is out of date while it's open; snapshotSpace() gives the live copy).
  const [spaces, setSpaces] = useState<Space[]>(initial.spaces);
  const [spaceIdx, setSpaceIdx] = useState(initial.current);
  const [panes, setPanesState] = useState<Pane[]>(start.panes);
  const [focused, setFocused] = useState(start.focused);
  const [ptreeState, setPtree] = useState<PT.PNode>(start.tree);
  const [, setRev] = useState(0);
  const bump = () => setRev((n) => n + 1);
  const [cursor, setCursor] = useState<Record<string, { line: number; col: number; sel: number }>>({});
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [propsPop, setPropsPop] = useState<number | null>(null);
  const [tableGrid, setTableGrid] = useState<number | null>(null); // which pane's table picker is open
  const fontState = useFonts();
  // Screen layout: desktop, tablet (touch, sidebar slides in) or phone (one thing at a time).
  const layout = useLayout();
  const mobile = layout !== 'desktop';
  /** The new look (Drift 2, Dec 16, 2026): its own left menu, page line, search and Home. The only look on a computer since Dec 21, 2026. */
  const fresh = true;
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const [drawer, setDrawer] = useState(false);
  useEffect(() => (mobile ? installLongPress() : undefined), [mobile]);

  // ---- Live sharing (src/lib/collab.ts, loaded only when used) -------------------------------------------------------
  // .drift/shared.json remembers which notes are shared (path -> room), so they reconnect when opened again.
  type CollabMod = typeof import('./lib/collab');
  const sessions = useRef(new Map<string, import('./lib/collab').Session>());
  const collabCache = useRef(new Map<string, { md?: { key: string; ext: import('@codemirror/state').Extension; text(): string }; doc?: { key: string; extensions: import('@tiptap/core').Extension[]; seed: boolean; fill(schema: import('@tiptap/pm/model').Schema, json: unknown): void } }>());
  const [sharedMap, setSharedMap] = useState<Record<string, { room: string }>>({});
  const [peers, setPeers] = useState<Record<string, import('./lib/collab').Peer[]>>({});
  const SHARED_FILE = '.drift/shared.json';
  useEffect(() => { void fs.exists(SHARED_FILE).then(async (ok) => { if (ok) try { const v = JSON.parse(await fs.readText(SHARED_FILE)); if (v && typeof v === 'object' && !Array.isArray(v)) setSharedMap(v); } catch { /* ignore */ } }).catch(() => {}); }, []);
  const saveShared = async (m: Record<string, { room: string }>) => { setSharedMap(m); await fs.writeText(SHARED_FILE, JSON.stringify(m, null, 1)); };
  // Live pages go through Settings > Sharing's server (the home relay), else the first workspace server.
  const shareConf = () => { const st = getSettings(); if (st.shareServer && st.shareKey) return { server: st.shareServer, key: st.shareKey }; const v = serversOf(st)[0]; return { server: v?.url ?? '', key: v?.key ?? '' }; };
  const siteOf = () => (getSettings().formsServer ?? '').trim().replace(/\/+$/, ''); // the Drift site (Forms, Publish)
  const shareReady = () => { const c = shareConf(); return !!c.server && !!c.key; };
  const inviteKey = () => shareConf().key;
  const shareOpts = () => { const st = getSettings(); return { ...shareConf(), name: st.shareName || 'Me', color: st.shareColor || '#CBA6F7' }; };
  function attach(path: string, sess: import('./lib/collab').Session) {
    sessions.current.get(path)?.destroy();
    sessions.current.set(path, sess);
    collabCache.current.delete(path);
    const b = buffers.current.get(path);
    if (b && sess.kind !== 'ddoc') { b.text = sess.ytext.toString(); b.words = countWords(b.text); b.chars = b.text.length; }
    if (b && sess.kind === 'ddoc') {
      // Comments travel with a shared doc: take the room's, or put ours in if the room has none.
      const roomComments = cleanThreads(sess.comments());
      if (roomComments.length) b.comments = roomComments; else if (b.comments?.length) sess.setComments(b.comments);
      type Extra = { page?: PageStyle; ink?: Buffer['ink']; tags?: string[]; props?: Props };
      const take = (v: unknown) => { const x = (v ?? {}) as Extra; if (x.page) b.page = cleanPage(x.page); if (Array.isArray(x.ink)) b.ink = x.ink; if (Array.isArray(x.tags)) b.tags = x.tags.filter((y) => typeof y === 'string'); if (x.props && typeof x.props === 'object') b.props = x.props; };
      if (sess.extra()) take(sess.extra()); else sess.setExtra({ page: b.page, ink: b.ink, tags: b.tags, props: b.props });
      sess.onExtra((v) => { take(v); queueSave(path); bump(); });
      sess.onComments((v) => { const ts = cleanThreads(v); b.comments = ts; queueSave(path); bump(); noteMentions(path, ts); });
    }
    // Only redraw when someone joins or leaves (not on every cursor move, which would slow typing).
    let lastKey = '';
    sess.onPeers((list) => {
      const k = list.map((x) => `${x.id}:${x.name}:${x.color}`).join('|');
      if (k === lastKey) return;
      lastKey = k;
      setPeers((m) => ({ ...m, [path]: list }));
    });
    bump();
  }
  // ---- @mentions: a bell in the title bar, and a system notification for new ones ----------------------------
  interface Notif { id: string; path: string; thread: string; author: string; text: string; at: number }
  const [notifs, setNotifs] = useState<Notif[]>([]);
  const [openThread, setOpenThread] = useState<{ path: string; id: string; n: number } | null>(null);
  function noteMentions(path: string, threads: Thread[]) {
    const g = getSettings();
    const me = g.shareName?.trim();
    if (!me) return;
    const seen = new Set(g.seenMentions ?? []);
    const found: Notif[] = [];
    for (const t of threads) for (const m of t.msgs) if (mentionsMe(m, me) && !seen.has(m.id)) found.push({ id: m.id, path, thread: t.id, author: m.author, text: m.text, at: m.at });
    if (!found.length) return;
    setNotifs((cur) => {
      const have = new Set(cur.map((n) => n.id));
      const fresh = found.filter((n) => !have.has(n.id));
      const told = new Set(getSettings().toldMentions ?? []);
      const tell = fresh.filter((n) => !told.has(n.id));
      if (tell.length) {
        setSettings({ toldMentions: [...told, ...tell.map((n) => n.id)].slice(-500) });
        for (const n of tell.slice(0, 3)) void systemNotify(`${n.author} mentioned you`, `${shortName(n.path)}: ${n.text.slice(0, 140)}`);
      }
      return fresh.length ? [...fresh, ...cur].sort((a, b) => b.at - a.at) : cur;
    });
  }
  // ---- Reminders and repeating pages (remindParts.ts; cards, list and the Repeat box in src/fresh/Remind.tsx) ----
  const remindOn = s.remindOn !== false;
  const remindIndex = useRef(new Map<string, Reminder[]>());
  const [, setRemindRev] = useState(0);
  const [dueCards, setDueCards] = useState<Due[]>([]);
  const [repeats, setRepeats] = useState<Repeat[] | null>(null);
  const [repeatAsk, setRepeatAsk] = useState<string | null>(null);
  // Publish to the web (src/lib/publish.ts; `publishOn`, on unless switched off): the page whose Publish box is open.
  const [publishAsk, setPublishAsk] = useState<string | null>(null);
  // Read aloud (src/readaloud/engine.ts, lazy): the player is mounted from the first read on and hides itself when nothing plays.
  const [readBar, setReadBar] = useState(false);
  const store = (k: string) => { try { return JSON.parse(localStorage.getItem(k) ?? '{}') as Record<string, string>; } catch { return {}; } };
  const keep = (k: string, v: Record<string, string>) => { try { localStorage.setItem(k, JSON.stringify(Object.fromEntries(Object.entries(v).slice(-800)))); } catch { /* full */ } };
  const allDue = (): Due[] => [...remindIndex.current].flatMap(([path, list]) => list.map((r) => ({ key: keyOf(path, r), path, name: shortName(path), r })));
  // Every 30 seconds while Drift is open: a reminder whose time (or snooze) has come pops up once. Ones older than a week only show in the list.
  useEffect(() => {
    if (!remindOn) return;
    const look = () => {
      const now = localStamp(new Date()), weekAgo = localStamp(new Date(Date.now() - 7 * 864e5));
      const fired = store('drift-reminded'), snoozed = store('drift-snooze');
      const fresh: Due[] = [];
      for (const d of allDue()) {
        if (d.r.done) continue;
        const at = snoozed[d.key] ?? d.r.when;
        if (at > now || fired[d.key] === at || at < weekAgo) continue;
        fired[d.key] = at;
        fresh.push(d);
      }
      if (!fresh.length) return;
      keep('drift-reminded', fired);
      setDueCards((c) => [...fresh.filter((f) => !c.some((x) => x.key === f.key)), ...c]);
      void systemNotify(fresh.length === 1 ? 'Reminder' : `${fresh.length} reminders`, fresh.map((d) => (d.r.line ? `${d.r.text} (${d.name})` : d.r.text)).join('\n'));
    };
    const first = window.setTimeout(look, 6000);
    const every = window.setInterval(look, 30_000);
    return () => { clearTimeout(first); clearInterval(every); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remindOn]);
  /** Changes a page's text through Version history: an open page the way Restore does, a closed one only if it didn't change meanwhile. */
  async function rewritePage(path: string, make: (raw: string) => string) {
    if (buffers.current.has(path)) return restoreVersion(path, make);
    const { text, stamp } = await fs.readStamped(path);
    if (text.includes('\uFFFD')) throw new Error('This page has characters Drift can\'t read safely, so it wasn\'t changed.');
    const next = make(text);
    if (next === text) return;
    const kept = await (await import('./lib/history')).keepNow(path, text).catch(() => 'failed' as const);
    if (kept !== 'kept' && kept !== 'same') throw new Error('Drift couldn\'t keep a copy of the page first, so it wasn\'t changed.');
    const { writeIf } = await import('./lib/writeIf');
    if ((await writeIf(path, next, stamp)) === 'changed') throw new Error('The page changed while Drift was working on it. Try again.');
    const sp = splitFrontMatter(next);
    remindInto(remindIndex.current, path, sp.body, sp.props);
    setRemindRev((n) => n + 1);
  }
  const today = () => localStamp(new Date()).slice(0, 10);
  async function remindDone(d: Due) {
    setDueCards((c) => c.filter((x) => x.key !== d.key));
    try {
      if (!d.r.line) { await setOneProp(d.path, 'remind', undefined as unknown as PropValue); return; }
      const { tick: tickLine, nextOf } = await repeatParts();
      // A to-do gets ticked (and a repeating one adds its next copy above it); a plain line just stops reminding.
      await rewritePage(d.path, (raw) => {
        if (!raw.includes(d.r.line)) return raw;
        const ticked = tickLine(d.r.line, today());
        const next = ticked !== d.r.line ? nextOf(ticked, today()) : null;
        return raw.replace(d.r.line, next ? `${next}\n${ticked}` : ticked);
      });
    } catch (e) { toast(`Couldn't tick it: ${String((e as Error).message ?? e)}`); }
  }
  function remindSnooze(d: Due, by: 10 | 60 | 'tomorrow') {
    const t = new Date();
    if (by === 'tomorrow') { const [h, m] = (getSettings().remindTime ?? '09:00').split(':').map(Number); t.setDate(t.getDate() + 1); t.setHours(h, m, 0, 0); }
    else t.setMinutes(t.getMinutes() + by);
    const sn = store('drift-snooze'); sn[d.key] = localStamp(t); keep('drift-snooze', sn);
    setDueCards((c) => c.filter((x) => x.key !== d.key));
    toast(`Snoozed till ${t.toLocaleString(undefined, { weekday: by === 'tomorrow' ? 'short' : undefined, hour: 'numeric', minute: '2-digit' })}`);
  }
  async function remindOpen(path: string, line?: string) {
    await openFile(path);
    if (!line) return;
    const go = (n: number) => {
      const m = mdRefs.current[focusedRef.current];
      const at = m?.getText().split('\n').indexOf(line) ?? -1;
      if (m && at >= 0) { m.gotoLine(at + 1); m.focus(); } else if (n) setTimeout(() => go(n - 1), 60);
    };
    setTimeout(() => go(30), 40);
  }
  // Repeating pages: `.drift/repeats.json` (My notes only). A copy is made on its day while Drift is open, never over a file.
  useEffect(() => { void fs.readText('.drift/repeats.json').then(async (t) => { const { cleanRepeats } = await repeatParts(); setRepeats(cleanRepeats(JSON.parse(t))); }).catch(() => setRepeats([])); }, []);
  const saveRepeats = async (list: Repeat[]) => { setRepeats(list); try { await fs.writeText('.drift/repeats.json', JSON.stringify(list, null, 1)); } catch (e) { toast(`Couldn't save repeats: ${String((e as Error).message ?? e)}`); } };
  useEffect(() => {
    if (!remindOn || !repeats?.length) return;
    let gone = false;
    const make = async () => {
      const list = repeats.map((r) => ({ ...r }));
      const made: string[] = [];
      const { writeIf } = await import('./lib/writeIf');
      const { dueDay } = await repeatParts();
      for (const r of list) {
        const day = dueDay(r, today());
        if (!day || gone) continue;
        try {
          const open = buffers.current.get(r.source);
          const raw = open ? serialize(open) : await fs.readText(r.source);
          const dir = r.dir || 'Notes';
          if (!(await fs.exists(dir))) await fs.mkdir(dir);
          const to = join(dir, `${stem(r.source)} ${day}.md`);
          if ((await writeIf(to, raw, null)) !== 'changed') made.push(to); // 'changed' = already there (another computer made it)
          r.last = day;
        } catch { /* the page is gone or can't be read: try again next time */ }
      }
      if (gone || list.every((r, i) => r.last === repeats[i].last)) return;
      await saveRepeats(list);
      if (made.length) { await refresh(); void scanTags(); toast(made.length === 1 ? `Made ${shortName(made[0])}` : `Made ${made.length} repeating pages`); }
    };
    const first = window.setTimeout(() => void make(), 8000);
    const every = window.setInterval(() => void make(), 60 * 60_000);
    return () => { gone = true; clearTimeout(first); clearInterval(every); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remindOn, repeats]);

  async function systemNotify(title: string, body: string) {
    try {
      if (isTauri) {
        const n = await import('@tauri-apps/plugin-notification');
        if (!(await n.isPermissionGranted()) && (await n.requestPermission()) !== 'granted') return;
        n.sendNotification({ title, body });
      } else if ('Notification' in window) {
        if (Notification.permission === 'default') await Notification.requestPermission();
        if (Notification.permission === 'granted') new Notification(title, { body });
      }
    } catch { /* notifications are a bonus */ }
  }
  function openNotif(n: Notif) {
    setSettings({ seenMentions: [...(getSettings().seenMentions ?? []), n.id].slice(-1000) });
    setNotifs((cur) => cur.filter((x) => x.id !== n.id));
    void openFile(n.path).then(() => setOpenThread({ path: n.path, id: n.thread, n: Date.now() }));
  }
  const bellMenu = (el: HTMLElement) => menuAt(el, notifs.length ? [
    ...notifs.slice(0, 12).map((n) => ({ label: `${n.author}: ${n.text.slice(0, 60)}`, hint: shortName(n.path), icon: <AtSign {...I} />, run: () => openNotif(n) })),
    'sep' as const,
    { label: 'Mark all as read', icon: <Check {...I} />, run: () => { setSettings({ seenMentions: [...(getSettings().seenMentions ?? []), ...notifs.map((n) => n.id)].slice(-1000) }); setNotifs([]); } },
  ] : [{ label: getSettings().shareName ? 'No new mentions' : 'Set your name in Settings > Sharing to get @mentions', disabled: true }]);
  // Docs that changed on another device (Syncthing) or that you haven't opened: check them for new @mentions.
  const mentionScan = useRef(0);
  useEffect(() => {
    if (!getSettings().shareName?.trim()) return;
    const since = mentionScan.current || Date.now() - 30 * 86400_000;
    const changed = flatten(tree).filter((e) => !e.dir && e.path.endsWith('.ddoc') && (e.modified ?? 0) > since && !buffers.current.has(e.path));
    mentionScan.current = Date.now();
    if (!changed.length) return;
    const go = async () => {
      for (const e of changed.slice(0, 200)) {
        try { const j = JSON.parse(await fs.readText(e.path)); if (Array.isArray(j.comments)) noteMentions(e.path, cleanThreads(j.comments)); } catch { /* not a doc */ }
      }
    };
    const w = window as Window & { requestIdleCallback?(cb: () => void): number };
    if (w.requestIdleCallback) w.requestIdleCallback(() => void go()); else setTimeout(() => void go(), 2000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree]);
  /** Everyone you can @mention here: your team list, people in this shared doc, and anyone who has commented. */
  function peopleFor(path: string, threads: Thread[]): string[] {
    const me = (s.shareName ?? '').trim().toLowerCase();
    const names = [...(s.team ?? []).map((t) => t.name), ...(peers[path] ?? []).map((x) => x.name), ...threads.flatMap((t) => t.msgs.map((m) => m.author))];
    return [...new Set(names.map((x) => x.trim()).filter((x) => x && x.toLowerCase() !== me && x !== 'Me' && x !== 'Someone'))];
  }

  function detach(path: string) {
    sessions.current.get(path)?.destroy();
    sessions.current.delete(path);
    collabCache.current.delete(path);
    setPeers((m) => { const n = { ...m }; delete n[path]; return n; });
    bump();
  }
  /** Editor plug-ins for a shared file (made once per session, so the editors aren't rebuilt every render). */
  function collabFor(path: string, kind: 'md' | 'doc') {
    const sess = sessions.current.get(path);
    if (!sess) return null;
    const c = collabCache.current.get(path) ?? {};
    if (kind === 'md' && !c.md) c.md = { key: sess.room, ext: sess.cmExtension(), text: () => sess.ytext.toString() };
    if (kind === 'doc' && !c.doc) c.doc = { key: sess.room, ...sess.tiptap() };
    collabCache.current.set(path, c);
    return kind === 'md' ? c.md! : c.doc!;
  }
  async function startShare(path: string) {
    const b = await ensureBuffer(path);
    if (!b || !['md', 'txt', 'ddoc'].includes(b.kind)) throw new Error('Only notes, text files and docs can be shared.');
    await flush(path);
    const mod: CollabMod = await import('./lib/collab');
    const room = sharedMap[path]?.room ?? mod.newRoom();
    // Signed in: the page is marked as yours first, so the Drift relay knows who may open it.
    if (getSettings().account?.token) await import('./lib/account').then((m) => m.claim(room, shortName(path), b.kind)).catch(() => {});
    const sess = await mod.join({ ...shareOpts(), room, kind: b.kind as 'md' | 'txt' | 'ddoc', title: shortName(path), local: b.text, seed: true });
    attach(path, sess);
    await saveShared({ ...sharedMap, [path]: { room } });
  }
  async function stopShare(path: string) {
    detach(path);
    const n = { ...sharedMap };
    delete n[path];
    await saveShared(n);
    toast('Stopped sharing. Your copy stays as it is.');
  }
  async function joinShare(text: string) {
    const mod: CollabMod = await import('./lib/collab');
    const inv = mod.readInvite(text);
    if (!inv) throw new Error("That doesn't look like a Drift share link. It starts with drift-share:");
    const existing = Object.entries(sharedMap).find(([, v]) => v.room === inv.r)?.[0];
    if (existing) { setOverlay(null); await openFile(existing); return; }
    const o = shareOpts();
    const sess = await mod.join({ server: inv.s || o.server, key: inv.k || o.key, room: inv.r, name: o.name, color: o.color, seed: false });
    // Someone with no server of their own keeps the invite's, so the page reconnects next time (settings, never the notes folder).
    if (!shareReady() && inv.s && inv.k) setSettings({ shareServer: inv.s, shareKey: inv.k });
    const ext2 = sess.kind === 'ddoc' ? 'ddoc' : sess.kind === 'txt' ? 'txt' : 'md';
    await fs.mkdir('Notes/Shared').catch(() => {});
    const path = await freeName(ext2 === 'ddoc' ? 'Docs' : 'Notes/Shared', `${safeName(sess.title() ?? inv.t ?? 'Shared note')}.${ext2}`);
    await fs.writeText(path, ext2 === 'ddoc' ? JSON.stringify({ drift: 1, html: '' }) : sess.ytext.toString());
    await refresh();
    await ensureBuffer(path);
    attach(path, sess);
    await saveShared({ ...sharedMap, [path]: { room: inv.r } });
    setOverlay(null);
    await openFile(path);
    toast('Joined. You are both editing this note live.');
  }
  // Opening a note that was shared before reconnects it (when sharing is on).
  const sharedOpenKey = panes.map((pp) => pp.tabs.find((x) => x.id === pp.active)?.path ?? '').join('|');
  useEffect(() => {
    if (!shareReady()) return;
    for (const pp of panes) {
      const t = pp.tabs.find((x) => x.id === pp.active);
      if (!t || !sharedMap[t.path] || sessions.current.has(t.path)) continue;
      const path = t.path;
      void (async () => {
        try {
          const b = await ensureBuffer(path);
          const mod: CollabMod = await import('./lib/collab');
          const sess = await mod.join({ ...shareOpts(), room: sharedMap[path].room, kind: b?.kind as 'md' | 'txt' | 'ddoc', title: shortName(path), local: b?.text, seed: true });
          attach(path, sess);
        } catch (e) { toast(`Couldn't reconnect the shared note: ${String((e as Error).message ?? e)}`); }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharedOpenKey, sharedMap]);
  useEffect(() => () => { for (const sess of sessions.current.values()) sess.destroy(); }, []);
  // Pages someone shared with you by name: asked about once at startup (after 10 s) and when Drift comes back to the front,
  // at most every 15 minutes, only while signed in (Settings › Account). "Later" asks again next time.
  const sharedMapRef = useRef(sharedMap);
  sharedMapRef.current = sharedMap;
  const joinShareRef = useRef(joinShare);
  joinShareRef.current = joinShare;
  useEffect(() => {
    let last = 0, busy = false;
    const check = async () => {
      if (busy || !getSettings().account?.token || Date.now() - last < 15 * 60_000) return;
      busy = true; last = Date.now();
      try {
        const acc = await import('./lib/account');
        const known = new Set(Object.values(sharedMapRef.current).map((v) => v.room));
        for (const s of await acc.inbox()) {
          if (known.has(s.room)) { void acc.seen(s.room).catch(() => {}); continue; }
          if (!(await confirmBox(`${s.by} shared “${s.title}” with you`, 'Open it to edit it together, live. You\'ll each see the other\'s cursor.', 'Open it'))) continue;
          await joinShareRef.current(`drift-share:${btoa(unescape(encodeURIComponent(JSON.stringify({ s: shareConf().server, k: inviteKey(), r: s.room, t: s.title }))))}`);
          void acc.seen(s.room).catch(() => {});
        }
      } catch { /* offline or signed out: try again later */ }
      finally { busy = false; }
    };
    const first = setTimeout(() => void check(), 10_000);
    const onFocus = () => void check();
    window.addEventListener('focus', onFocus);
    return () => { clearTimeout(first); window.removeEventListener('focus', onFocus); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Font packs and the PC's fonts load once Drift is idle, so startup stays fast.
  useEffect(() => {
    const go = () => void initFonts();
    const w = window as Window & { requestIdleCallback?(cb: () => void): number };
    if (w.requestIdleCallback) w.requestIdleCallback(go); else setTimeout(go, 1500);
  }, []); // which pane's Properties panel is open
  // Focus mode: only the page, full screen (src/ui/Focus.tsx, CSS "Focus mode" in app.css). Off unless focusOn.
  const [focusMode, setFocusMode] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [inboxItems, setInboxItems] = useState<{ path: string; text: string; modified?: number }[]>([]);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [dropPane, setDropPane] = useState<number | null>(null);
  /** Quarters a pane or tab would snap to while dragged near the edge of the work area ("0" corner, "0,2" side), or ''. */
  const [snapAt, setSnapAt] = useState('');
  const [layoutPick, setLayoutPick] = useState<{ x: number; y: number } | null>(null);
  const [dropTab, setDropTab] = useState<string | null>(null);
  const [selectedDir, setSelectedDirState] = useState('');
  const setSelectedDir = (f: string | ((d: string) => string)) => setSelectedDirState((d) => {
    const v = typeof f === 'function' ? f(d) : f;
    selectedDirRef.current = v;
    return v;
  });
  const [tagStore, setTagStore] = useState<TagStore>(emptyStore());
  const [modes, setModesState] = useState<Mode[]>(DEFAULT_MODES);
  const modesRef = useRef(modes);
  const journalOn = s.journalOn !== false;
  // ---- Workspaces (new look; lib/spaceFolders.ts). null = the notes folder. The old look keeps its modes ------------------
  const workspaces = s.workspaces ?? NO_WS;
  const ws = fresh ? workspaces.find((w) => w.id === s.workspace) ?? null : null;
  const curWs = () => (freshOn() ? getSettings().workspaces?.find((w) => w.id === getSettings().workspace) ?? null : null);
  const setWorkspaces = (l: Workspace[]) => setSettings({ workspaces: l });
  const days = useMemo(() => writtenDays(tree, ws?.home), [tree, ws?.home]);
  /** What shows: only the workspace you're in. */
  const modeVisible = useMemo(() => (fresh ? (path: string) => homeRoot(path) === (ws?.home ?? null) : s.modesOn !== false ? modeFilter(modes, s.mode) : null), [fresh, ws?.home, modes, s.modesOn, s.mode]);

  // ---- Their folders, and the shared ones (src/space, loaded only when there is a shared one here) ------------
  const [spaceFolderList, setSpaceFolderList] = useState<SpaceFolder[]>([]);
  const spaceFoldersRef = useRef(spaceFolderList);
  const loadSpaceFolders = async () => { const l = await spaceFolders.list().catch(() => [] as SpaceFolder[]); spaceFoldersRef.current = l; setSpaceFolderList(l); await refresh(); };
  useEffect(() => { void spaceFolders.list().then((l) => { spaceFoldersRef.current = l; if (l.length) setSpaceFolderList(l); }).catch(() => undefined); }, []);
  const spaceHere = (home: string) => spaceFoldersRef.current.some((f) => `${SPACES}/${f.name}` === home && f.there);
  const spaceApp = useRef<SpaceApp | null>(null);
  const [spaceStatus, setSpaceStatus] = useState<Record<string, SpaceStatus>>({});
  const [hub, setHub] = useState<HubInfo | null>(null);
  /** The shared workspace a page or folder is in, if any. */
  const sharedSpace = (path: string): Workspace | undefined => { const h = homeRoot(path); return h ? (getSettings().workspaces ?? NO_WS).find((w) => w.home === h && w.share) : undefined; };
  const sharedKey = JSON.stringify(workspaces.filter((w) => w.share && spaceFolderList.some((f) => `${SPACES}/${f.name}` === w.home && f.there)));
  useEffect(() => {
    if (sharedKey === '[]' && !spaceApp.current) return;
    let gone = false;
    const t = setTimeout(() => void import('./space/app').then((m) => {
      if (gone) return;
      spaceApp.current ??= new m.SpaceApp({
        rename: async (from, to) => { await flush(from); await fs.rename(from, to); remapPaths(from, to); },
        forget: (p) => forgetOpen([p]),
        live: (p) => sessions.current.get(p),
        head: (p, head) => {
          const b = buffers.current.get(p); if (!b || b.kind !== 'md' || serialize({ ...b, text: '' }) === head) return;
          const sp = splitFrontMatter(head); b.front = sp.front; b.tags = sp.tags; b.props = sp.props; queueSave(p); bump();
        },
        askMany: async (space, n, total) => ((await confirmBox(`${n} of ${total} pages are gone from ${space}`, 'They\'re missing from its folder on this computer. Remove them for everyone in the workspace, or bring them back here?', 'Remove for everyone', true)) ? 'remove' : 'restore'),
        changed: () => { void syncCheck.current(); },
        ending: (home) => { for (const path of [...sessions.current.keys()]) if (homeRoot(path) === home) detach(path); },
        status: setSpaceStatus, hub: setHub,
      });
      const o = shareOpts();
      void spaceApp.current.set((getSettings().workspaces ?? NO_WS).filter((x) => spaceHere(x.home)), serversOf(getSettings()), { name: o.name, color: o.color });
    }), spaceApp.current ? 0 : 1200); // after the first screen
    return () => { gone = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharedKey, s.servers, s.shareServer, s.shareKey, s.shareName, s.shareColor]);
  useEffect(() => () => spaceApp.current?.stop(), []);
  /** Goes to a workspace: back to the page you had open there, else its list of pages. */
  function openWorkspace(id: string | null) {
    setSettings({ workspace: id }); setSelectedDir('');
    const home = workspacesNow().find((w) => w.id === id)?.home ?? null, t = curRef.current;
    if (!t || (t.path.startsWith('::') ? (isList(t.path) && !t.path.startsWith(COLL_TAB)) || t.path.startsWith(JOURNAL_TAB) : homeRoot(t.path) === home && !isExt(t.path))) return;
    const pi = focusedRef.current, tab = [...(panesRef.current[pi]?.tabs ?? [])].reverse().find((x) => !x.path.startsWith('::') && !isExt(x.path) && x.kind !== 'inbox' && homeRoot(x.path) === home);
    if (tab) return activate(pi, tab.id);
    const last = (getSettings().recents ?? []).find((x) => homeRoot(x) === home && allPathsRef.current.includes(x));
    if (last) void openFile(last); else openLibrary('all');
  }
  const importWs = () => import('./fresh/Workspaces').then((m) => m.importWorkspace({ workspaces: workspacesNow(), onChange: setWorkspaces, onSwitch: openWorkspace, onFolders: loadSpaceFolders })).catch((e) => toast(String((e as Error).message ?? e)));
  const workspacesNow = () => getSettings().workspaces ?? NO_WS;
  // The other way round: a page from another workspace in front takes you to that workspace.
  useEffect(() => {
    const t = curRef.current; if (!freshOn() || !t || isExt(t.path) || (t.path.startsWith('::') && t.kind !== 'inbox')) return;
    const h = homeRoot(t.path), id = h ? workspacesNow().find((w) => w.home === h)?.id : null;
    if (id !== undefined && (getSettings().workspace ?? null) !== id) setSettings({ workspace: id });
  }, [panes[focused]?.active, panes[focused]?.tabs.find((t) => t.id === panes[focused]?.active)?.path, focused]); // eslint-disable-line react-hooks/exhaustive-deps
  // A page of a shared space that's in front is live by itself: both see each other type. It goes quiet when its tab closes.
  const joining = useRef(new Set<string>());
  const spacesOn = Object.values(spaceStatus).map((x) => x.on).join();
  async function goLive(path: string) {
    const app = spaceApp.current, kind = kindOf(path);
    if (!app?.isOn(path) || sessions.current.has(path) || joining.current.has(path) || !(kind === 'md' || kind === 'ddoc' || (kind === 'txt' && /\.txt$/i.test(path)))) return;
    joining.current.add(path);
    try {
      for (let i = 0; i < 6; i++) {
        if (!(await ensureBuffer(path))) return;
        await flush(path);
        const id = await app.ready(path);
        if (!id) return;
        await catchUp(path);
        const b = buffers.current.get(path), open = () => panesRef.current.some((p) => p.tabs.some((t) => t.path === path));
        if (!b || !open()) return;
        if (b.state !== 'saved') continue; // typed meanwhile: save that first
        if (kind === 'ddoc') {
          const was = b.doc, sess = await app.document(path, id, shareOpts());
          const now = buffers.current.get(path);
          if (!open() || !now) return sess.destroy();
          if (now.state !== 'saved' || now.doc !== was) { sess.destroy(); continue; }
          attach(path, sess);
        } else { const sess = app.page(path, id); if (sess) attach(path, sess); }
        app.at(curRef.current?.path ?? null);
        return;
      }
    } catch { /* stays an ordinary page: it's saved here and goes to the server as a file */ } finally { joining.current.delete(path); }
  }
  useEffect(() => {
    for (const pp of panes) { const t = pp.tabs.find((x) => x.id === pp.active); if (t && sharedSpace(t.path)) void goLive(t.path); }
    const open = new Set([...panes, ...spacesRef.current.flatMap((sp, i) => (i === spaceIdxRef.current ? [] : sp.panes))].flatMap((p) => p.tabs.map((t) => t.path)));
    for (const path of [...sessions.current.keys()]) if (homeRoot(path) && !open.has(path)) { detach(path); spaceApp.current?.poke(path); }
    spaceApp.current?.at(curRef.current?.path ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panes.map((p) => p.tabs.map((t) => t.path).join('|')).join('||'), sharedOpenKey, spacesOn]);
  /** New look: the Share button's box on the page. Old look: the box for sharing one page. */
  const shareBox = (path: string) => setOverlay(freshOn() && !sessions.current.has(path) || homeRoot(path) ? { type: 'sharepage', path } : { type: 'share', path });
  /** Into or out of a shared workspace: say what it means first. */
  async function okToMove(paths: string[], toDir: string): Promise<boolean> {
    const to = sharedSpace(toDir), what = paths.length === 1 ? `"${stem(baseName(paths[0]))}"` : `${paths.length} things`;
    const who = (m: Workspace) => { const k = spaceStatus[m.id]?.known ?? []; return k.length ? k.join(' and ') : 'the others'; };
    const out = [...new Set(paths.map(sharedSpace).filter((m): m is Workspace => !!m && m !== to))];
    if (out.length && !(await confirmBox(`Take ${what} out of ${out[0].name}?`, `It moves to ${toDir.split('/').slice(1).join(' / ') || 'your own notes'}, and ${who(out[0])} won't have it any more.`, 'Take it out'))) return false;
    if (to && paths.some((p) => sharedSpace(p) !== to) && !(await confirmBox(`Share ${what} in ${to.name}?`, `${who(to)[0].toUpperCase()}${who(to).slice(1)} can read and change it there.`, 'Share it'))) return false;
    return true;
  }

  const updateModes = (next: Mode[]) => { modesRef.current = next; setModesState(next); void saveModes(next).catch((e) => toast(`Couldn't save modes: ${String((e as Error).message ?? e)}`)); };
  const tagStoreRef = useRef(tagStore);
  tagStoreRef.current = tagStore;
  const [fileTags, setFileTagsState] = useState<Record<string, string[]>>({});
  const [fileProps, setFileProps] = useState<Record<string, Props>>({});
  const treeRef = useRef<Entry[]>([]);
  treeRef.current = tree;
  const filePropsRef = useRef<Record<string, Props>>({});
  filePropsRef.current = fileProps;
  useEffect(() => setPageIcons(fileProps), [fileProps]);
  const [lastSaved, setLastSaved] = useState<number | null>(null);
  const [harbors, setHarbors] = useState(false);
  const [titleEdit, setTitleEdit] = useState(false);
  const [linkIndex, setLinkIndex] = useState<Record<string, string[]>>({});
  const [conflicts, setConflicts] = useState<string[]>([]);
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [docZoomShown, setDocZoomShown] = useState<Record<number, number>>({});

  const buffers = useRef(new Map<string, Buffer>());
  const timers = useRef(new Map<string, number>());
  const mdRefs = useRef<(EditorHandle | null)[]>([]);
  const docRefs = useRef<(DocHandle | null)[]>([]);
  const panesEl = useRef<HTMLElement>(null);
  const panesRef = useRef(panes);
  panesRef.current = panes;
  const focusedRef = useRef(focused);
  focusedRef.current = focused;
  const closedTabs = useRef<string[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);
  const selectedDirRef = useRef('');
  const allPathsRef = useRef<string[]>([]);
  const treeSig = useRef('');
  // Same list object until something real changes, so the Galaxy doesn't restart its layout on every redraw.
  const galaxyFiles = useMemo(() => allPathsRef.current.filter((p) => (kindOf(p) === 'md' || kindOf(p) === 'ddoc') && (!modeVisible || modeVisible(p)))
    .map((p) => ({ path: p, name: baseName(p), tags: fileTags[p] ?? [] })),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [tree, fileTags, modeVisible]);
  const galaxyTagColors = useMemo(() => Object.fromEntries(Object.entries(tagStore.tags).map(([k, v]) => [k, v.color])), [tagStore]);
  const treeSigSeen = useRef(false);
  const index = useRef(new Map<string, { m: number; text: string }>());

  const setPanes = useCallback((f: (p: Pane[]) => Pane[]) => {
    setPanesState((prev) => {
      let next = f(prev);
      if (next.length > MAX_PANES) next = next.slice(0, MAX_PANES);
      panesRef.current = next;
      return next;
    });
  }, []);
  // The layout tree always holds exactly the open panes: a pane that came (moved tab, example workspace…) goes right of
  // the pane before it, a pane that left gives its room to its neighbours.
  const paneSig = panes.map((p) => p.id).join('|');
  const ptree = useMemo(() => PT.reconcile(ptreeState, panes.map((p) => p.id)), [ptreeState, paneSig]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ptree !== ptreeState) setPtree(ptree); }, [ptree, ptreeState]);

  const spacesRef = useRef(spaces);
  spacesRef.current = spaces;
  const spaceIdxRef = useRef(spaceIdx);
  spaceIdxRef.current = spaceIdx;
  const ptreeRef = useRef(ptree);
  ptreeRef.current = ptree;
  /** The open workspace as it is right now. */
  const snapshotSpace = (): Space => ({ ...spacesRef.current[spaceIdxRef.current], panes: panesRef.current, focused: focusedRef.current,
    tree: PT.reconcile(ptreeRef.current, panesRef.current.map((p) => p.id)) });
  useEffect(() => {
    const all = spaces.map((sp, i) => (i === spaceIdx ? { ...sp, panes, focused, tree: ptree } : sp));
    localStorage.setItem('drift-session', JSON.stringify({ spaces: all, current: spaceIdx }));
  }, [spaces, spaceIdx, panes, focused, ptree]);
  useEffect(() => localStorage.setItem('drift-expanded', JSON.stringify([...expanded])), [expanded]);

  const activeTab = (pi: number): Tab | null => {
    const p = panesRef.current[pi];
    return p?.tabs.find((t) => t.id === p.active) ?? null;
  };
  const cur = activeTab(focused);
  const curRef = useRef(cur);
  curRef.current = cur;

  // ---- Theme + glass ---------------------------------------------------------------------------------------------
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = s.theme;
    // Dark or light comes from the look itself (color-scheme in theme/tokens.css); data-mode lets CSS say "any light look".
    const dark = (root.dataset.mode = getComputedStyle(root).colorScheme) !== 'light'; // data-mode = "dark" or "light"
    // Focus mode is full screen, and Windows' see-through blur flickers on a full-screen window: solid while it's on.
    const glass = dark && s.transparency > 0 && !focusMode;
    root.dataset.glass = glass ? 'on' : 'off';
    root.style.setProperty('--t', `${s.transparency}%`);
    root.style.setProperty('--ed-font', `'${s.editorFont}'`);
    root.style.setProperty('--ed-size', `${s.editorSize}px`);
    root.style.setProperty('--ed-width', `${s.editorWidth}px`);
    root.style.setProperty('--note-zoom', String(s.noteZoom / 100));
    root.dataset.nbstyle = 'matte'; // the one notebook look left (Dec 21, 2026)
    root.dataset.clean = 'on';
    root.dataset.fresh = fresh ? 'on' : 'off';
    root.dataset.bar = s.freshBar ? 'on' : 'off'; // the full formatting bar (the Aa button)
    root.dataset.plainfont = s.editorFont === 'IBM Plex Sans' ? 'on' : 'off'; // font never changed: pages follow the new look's font
    if (s.sideResized) root.style.setProperty('--side-w', `${s.sideWidth}px`); else root.style.removeProperty('--side-w');
    void applyWindowGlass(glass);
  }, [s.theme, s.transparency, s.editorFont, s.editorSize, s.editorWidth, s.noteZoom, fresh, s.freshBar, s.sideResized, s.sideWidth, focusMode]);
  // The room takes on the space's color (theme/tokens.css, data-tint), so you always know where you are.
  useEffect(() => {
    const root = document.documentElement, tint = !fresh ? null : ws ? ws.color : s.notesColor ?? null;
    root.dataset.tint = tint && s.theme === 'drift' ? 'on' : 'off';
    if (tint) root.style.setProperty('--tint', tint); else root.style.removeProperty('--tint');
  }, [fresh, ws, s.notesColor, s.theme]);
  // New look: the folder of the page you're on is "here". New things go here; picking a folder in the left menu changes it.
  useEffect(() => { if (fresh) setSelectedDir(cur && !cur.path.startsWith('::') && !isExt(cur.path) ? dirName(cur.path) : ''); }, [fresh, cur?.path]);
  // Focus mode: flags on <html> drive the CSS and the doc typewriter; the window goes full screen while it's on.
  useEffect(() => {
    const root = document.documentElement;
    if (focusMode) {
      root.dataset.focus = '1';
      root.dataset.focusTw = s.focusTypewriter !== false ? '1' : '0';
      root.dataset.focusDim = s.focusDim !== false ? '1' : '0';
      root.style.setProperty('--focus-w', `${s.focusWidth ?? 720}px`);
    } else {
      delete root.dataset.focus; delete root.dataset.focusTw; delete root.dataset.focusDim;
      root.style.removeProperty('--focus-w');
    }
  }, [focusMode, s.focusTypewriter, s.focusDim, s.focusWidth]);
  useEffect(() => {
    if (!isTauri || isIOS) return;
    void import('@tauri-apps/api/window').then(async ({ getCurrentWindow }) => {
      await getCurrentWindow().setFullscreen(focusMode);
      // Back from full screen: turn the see-through blur on again once the window is its normal size.
      if (!focusMode) await applyWindowGlass(document.documentElement.dataset.glass === 'on'); // set by the effect above
    }).catch(() => {});
  }, [focusMode]);
  // Leave Focus mode if the switch is turned off or the open tab isn't something you write in.
  useEffect(() => {
    if (focusMode && (!s.focusOn || !cur || !['md', 'txt', 'ddoc'].includes(cur.kind))) setFocusMode(false);
  }, [focusMode, s.focusOn, cur]);
  // Toolbar menu: hide the buttons the owner turned off.
  useEffect(() => {
    let el = document.getElementById('tb-hide');
    if (!el) { el = document.createElement('style'); el.id = 'tb-hide'; document.head.appendChild(el); }
    const hidden = s.tbHidden ?? [];
    if (!hidden.length) { el.textContent = ''; return; }
    void import('./lib/toolbar').then((m) => { el!.textContent = m.toolbarCss(hidden); }); // only when something is hidden
  }, [s.tbHidden]);
  useEffect(() => { setScreenType(s.screenType); void applyAppScale(s.uiScale); }, [s.uiScale, s.screenType, fresh]);
  useEffect(() => { applyTextSize(s.textSize); }, [s.textSize]);
  const freshWas = useRef(fresh);
  useEffect(() => { if (freshWas.current !== fresh) { freshWas.current = fresh; void refresh(); } }, [fresh]); // eslint-disable-line react-hooks/exhaustive-deps
  // Windows' own right-click menu ignores Drift's size (it looked zoomed): use Drift's menu everywhere.
  // Text boxes get Cut / Copy / Paste / Select all. Shift + right-click still shows the built-in one.
  const blankMenuRef = useRef<(dir?: string) => MenuEntry[]>(() => []);
  useEffect(() => {
    const onMenu = (e: MouseEvent) => {
      if (e.defaultPrevented || e.shiftKey) return;
      e.preventDefault();
      const t = e.target as HTMLElement;
      const box = t.closest('input, textarea, [contenteditable="true"]') as HTMLElement | null;
      if (!box) {
        // Empty space anywhere (not a canvas, it has its own): Drift's "new / go to" menu.
        if (!t.closest('.term-view, .canvasview, .ink-svg, .dialog, .menu, #print-root')) openMenu(e, blankMenuRef.current());
        return;
      }
      const field = box instanceof HTMLInputElement || box instanceof HTMLTextAreaElement ? box : null;
      const sel = field ? field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0) : window.getSelection()?.toString() ?? '';
      const ro = !!field?.readOnly;
      openMenu(e, [
        { label: 'Cut', icon: <Scissors className="icon" />, hint: 'Ctrl+X', disabled: !sel || ro, run: () => { box.focus(); document.execCommand('cut'); } },
        { label: 'Copy', icon: <Copy className="icon" />, hint: 'Ctrl+C', disabled: !sel, run: () => { box.focus(); document.execCommand('copy'); } },
        { label: 'Paste', icon: <ClipboardPaste className="icon" />, hint: 'Ctrl+V', disabled: ro, run: async () => { const text = await navigator.clipboard.readText(); box.focus(); document.execCommand('insertText', false, text); } },
        'sep',
        { label: 'Select all', hint: 'Ctrl+A', run: () => { box.focus(); if (field) field.select(); else document.execCommand('selectAll'); } },
      ]);
    };
    document.addEventListener('contextmenu', onMenu);
    return () => document.removeEventListener('contextmenu', onMenu);
  }, []);

  // ---- Files + buffers -------------------------------------------------------------------------------------------
  /** New look: a page's drawing (edgeParts.ts) stays out of every list while its page is there. The old look has no Edgeless, so it shows there as a board. */
  const takeTree = (all: Entry[]): Entry[] => {
    const r = withoutEdges(all);
    setEdges(r.edges); // in every look: a rename or delete takes the drawing along
    if (!freshOn()) return all;
    setTree(r.tree);
    return r.tree;
  };
  const refresh = useCallback(async () => {
    const all = await fs.tree(), t = takeTree(all);
    if (t === all) setTree(t);
    allPathsRef.current = flatten(t).filter((e) => !e.dir && !e.path.startsWith('.')).map((e) => e.path);
    const inbox = t.find((e) => e.path === INBOX);
    const files = (inbox?.children ?? []).filter((e) => !e.dir).sort((a, b) => (b.modified ?? 0) - (a.modified ?? 0));
    setInboxItems(await Promise.all(files.map(async (f) => ({ path: f.path, modified: f.modified, text: kindOf(f.path) ? await fs.readText(f.path) : f.name }))));
  }, []);

  async function ensureBuffer(path: string, given?: string): Promise<Buffer | null> {
    const have = buffers.current.get(path);
    if (have) return have;
    const kind = kindOf(path);
    if (!kind) return null;
    // The stamp of exactly what was read: the sync check and the save compare against it (none for outside files).
    // `given` = text from Version history's Restore (the caller puts the stamp back).
    const { text: raw, stamp: disk } = given !== undefined ? { text: given, stamp: null } : await readFile(path);
    let b: Buffer;
    if (kind === 'ddoc') {
      let doc: any = '';
      let tags: string[] = [];
      let props: Props = {};
      let page: PageStyle | undefined;
      let ink: Buffer['ink'];
      let comments: Thread[] = [];
      try { const j = JSON.parse(raw || '{}'); doc = j.doc ?? j.html ?? ''; tags = Array.isArray(j.tags) ? j.tags : []; props = j.props ?? {}; if (j.page) page = cleanPage(j.page); if (Array.isArray(j.ink)) ink = j.ink; comments = cleanThreads(j.comments); } catch { doc = raw; }
      b = { kind, text: '', doc, front: null, tags, props, words: 0, chars: 0, state: 'saved', page, ink, comments };
      queueMicrotask(() => noteMentions(path, comments));
    } else if (kind === 'canvas') {
      const { readCanvas } = await import('./views/CanvasView');
      b = { kind, text: '', doc: readCanvas(raw), front: null, tags: [], props: {}, words: 0, chars: 0, state: 'saved' };
    } else if (kind === 'form') {
      const { readForm } = await import('./forms/FormView');
      b = { kind, text: '', doc: readForm(raw), front: null, tags: [], props: {}, words: 0, chars: 0, state: 'saved' };
    } else if (kind === 'base') {
      let cfg: any;
      try { cfg = { ...(await import('./views/BaseView')).NEW_BASE, ...JSON.parse(raw || '{}') }; } catch { cfg = (await import('./views/BaseView')).NEW_BASE; }
      b = { kind, text: '', doc: cfg, front: null, tags: [], props: {}, words: 0, chars: 0, state: 'saved' };
    } else if (kind === 'md') {
      const sp = splitFrontMatter(raw);
      b = { kind, text: sp.body, doc: null, front: sp.front, tags: sp.tags, props: sp.props, words: countWords(sp.body), chars: sp.body.length, state: 'saved' };
      if (freshOn() && !isExt(path)) { edgeFirst(path, sp.body); if (isEdge(path) && edges.has(path)) await ensureBuffer(edgeFile(path)).catch(() => null); }
    } else {
      b = { kind, text: raw, doc: null, front: null, tags: tagStoreRef.current.files[path] ?? [], props: tagStoreRef.current.fileProps[path] ?? {}, words: countWords(raw), chars: raw.length, state: 'saved' };
    }
    b.mtime = Date.now();
    b.disk = disk;
    buffers.current.set(path, b);
    return b;
  }

  useEffect(() => {
    void (async () => {
      // When tags / notebooks / modes were last changed, as startup loads them: a sync after this reloads them.
      const storesAt = Promise.all([TAG_STORE, NB_STORE, MODE_FILE, '.drift/collections.json'].map((p) => fs.stamp(p).catch(() => null))).then((l) => Math.max(0, ...l.map((x) => x?.modified ?? 0)));
      if (!(await fs.exists(INBOX))) await fs.mkdir(INBOX);
      for (const d of SECTIONS) if (!(await fs.exists(d))) await fs.mkdir(d);
      if (storesSeen.current === null) storesSeen.current = await storesAt;
      const store = await loadStore();
      void loadModes().then((m) => { modesRef.current = m; setModesState(m); });
      tagStoreRef.current = store;
      setTagStore(store);
      void loadNotebooks();
      await refresh();
      void scanTags();
      // Version history housekeeping: old copies age out (once now, when things are quiet, then daily).
      setTimeout(() => void import('./lib/history').then((h) => h.housekeep()).catch(() => undefined), 8000);
      // Reopen last session's tabs (drop any whose file is gone).
      const gone = new Set<string>();
      for (const p of panesRef.current) for (const t of p.tabs) {
        if (t.path.startsWith('::')) continue; // Inbox, Home, Galaxy, library pages
        try { if (!(await fs.exists(t.path)) || !(await ensureBuffer(t.path))) gone.add(t.path); } catch { gone.add(t.path); }
      }
      if (homeShown()) setTimeout(() => openHome(0), 0); else gone.add(HOME_TAB);
      if (gone.size) setPanes((ps) => ps.map((p) => {
        const tabs = p.tabs.filter((t) => !gone.has(t.path));
        return { ...p, tabs, active: tabs.some((t) => t.id === p.active) ? p.active : tabs[0]?.id ?? null };
      }));
      bump();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Saves of one page never overlap: each waits for the one before it (or a second save would see the first one's
  // file as another device's change).
  const savingRef = useRef(new Map<string, Promise<void>>());
  const flush = useCallback(async (path: string) => {
    clearTimeout(timers.current.get(path));
    timers.current.delete(path);
    // A save that throws must never block the ones after it: the chain always settles.
    const run = (savingRef.current.get(path) ?? Promise.resolve()).then(() => writeBuffer(path)).catch(() => undefined);
    savingRef.current.set(path, run);
    await run;
    if (savingRef.current.get(path) === run) savingRef.current.delete(path);
    if (buffers.current.get(edgeFile(path))?.state === 'dirty') await flush(edgeFile(path)); // the drawing around it
  }, []);
  async function writeBuffer(path: string) {
    const b = buffers.current.get(path);
    if (!b || b.state !== 'dirty') return;
    b.state = 'saving';
    bump();
    try {
      let data = serialize(b);
      { const sess = sessions.current.get(path); if (sess?.kind === 'ddoc') sess.setExtra({ page: b.page, ink: b.ink, tags: b.tags, props: b.props }); }
      await historyFirst(path);
      let now: Stamp | null = null;
      if (!isExt(path) && !sessions.current.has(path) && b.disk) {
        // Look before saving: changed on another device since Drift read or wrote it? Keep that version as a
        // Syncthing-style conflict copy first; if the copy fails, nothing is written (the catch keeps it unsaved).
        now = await fs.stamp(path);
        const other = now && !sameStamp(now, b.disk) && pageOfEdge(path) ? await readFile(path).catch(() => null) : null;
        const both = other && mergeDrawings(data, other.text);
        if (both) { data = both; b.doc = { ...b.doc, ex: both }; now = other.stamp; } // drawn on in two places: shape by shape, nothing to choose
        else if (now && !sameStamp(now, b.disk)) {
          const copy = await freeName(dirName(path), conflictName(baseName(path)));
          await fs.copy(path, copy);
          setConflicts((c) => (c.includes(copy) ? c : [...c, copy]));
          toast('This page was also changed on another device. Drift kept that version as a conflict copy.');
        }
      }
      const wrote = await writeFile(path, data);
      // Every notes-folder file, shared ones too (so stopping sharing never looks like another device's change).
      // No stamp from the write: ask again; failing that keep the last one known, never none.
      if (!isExt(path)) b.disk = wrote ?? (await fs.stamp(path).catch(() => null)) ?? b.disk ?? now;
      b.mtime = Date.now();
      setLastSaved(b.mtime);
      spaceApp.current?.poke(path);
      if (b.state === 'saving') b.state = 'saved';
      indexBuffer(path, b);
      if (!isExt(path) && getSettings().historyOn !== false) void import('./lib/history').then((h) => h.after(path, data)).catch(() => undefined);
    } catch (e) {
      b.state = 'dirty';
      toast(`Couldn't save ${shortName(path)}: ${String((e as Error).message ?? e)}`);
    }
    bump();
  }
  /** Version history's Restore: keep the current text as a version, then put the old text into the open page through
   *  the normal buffer path (editors update like after a sync reload; it saves like any edit). */
  async function restoreVersion(path: string, raw: string | ((now: string) => string)) {
    // Every way out without restoring throws, so the dialog never says "Restored" when nothing was.
    if (sessions.current.has(path)) throw new Error('This page is shared live: its text comes from the shared room, so it can\'t be restored here. Use Open as a new page instead.');
    await flush(path);
    const old = buffers.current.get(path);
    if (!old) throw new Error('The page isn\'t open any more.');
    // Never replace text that isn't safe in history first (too big, or the copy failed = no restore).
    const was = serialize(old);
    const kept = await (await import('./lib/history')).keepNow(path, was).catch(() => 'failed' as const);
    if (kept !== 'kept' && kept !== 'same') throw new Error(kept === 'big'
      ? 'This page is over 2 MB, too big for Drift to keep a copy of it as it is now, so nothing was changed. Use Open as a new page instead.'
      : 'Drift couldn\'t keep a copy of the page as it is now, so nothing was changed. Use Open as a new page instead.');
    // Merge pages hands a function: the new text is made from exactly the text just kept (typed meanwhile = nothing changes).
    if (typeof raw !== 'string') { if (buffers.current.get(path) !== old || serialize(old) !== was) throw new Error('it changed while Drift was working on it'); raw = raw(was); }
    buffers.current.delete(path);
    const nb = await ensureBuffer(path, raw).catch(() => null);
    if (!nb) { buffers.current.set(path, old); throw new Error('That version couldn\'t be read.'); }
    nb.disk = old.disk;
    nb.state = 'dirty';
    reloaded(path, old, nb);
    queueSave(path);
    bump();
  }
  /** A page's buffer was swapped while it may be open (sync reload, Restore). Editors that load their content only once
   *  must get the new one, or their next save writes the old text over it: docs get it in place (`setContent`) in every
   *  pane showing the page; whiteboards / canvases and diagrams remount (their key carries `rev`). Notes, text files,
   *  forms and databases follow their props by themselves. */
  function reloaded(path: string, old: Buffer, nb: Buffer) {
    nb.rev = (old.rev ?? 0) + 1;
    if (nb.kind === 'ddoc') panesRef.current.forEach((p, i) => { if (p.tabs.find((x) => x.id === p.active)?.path === path) docRefs.current[i]?.editor()?.commands.setContent(nb.doc, { emitUpdate: false }); });
  }
  const flushAll = useCallback(async () => {
    await Promise.all([...buffers.current.keys()].map((p) => flush(p)));
  }, [flush]);

  /** Autosave: 0.4 s after you stop typing (and right away when you close, switch apps or quit). */
  function queueSave(path: string) {
    const b = buffers.current.get(path);
    if (!b) return;
    b.state = 'dirty';
    clearTimeout(timers.current.get(path));
    if (getSettings().autosave === false) { bump(); return; } // autosave off: Ctrl+S (or closing the tab) saves
    timers.current.set(path, window.setTimeout(() => void flush(path), 400));
  }

  useEffect(() => {
    // Switching apps saves only with autosave on; quitting always saves so nothing is lost.
    const onHide = () => { if (getSettings().autosave !== false || document.visibilityState !== 'hidden') void flushAll(); };
    window.addEventListener('beforeunload', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => { window.removeEventListener('beforeunload', onHide); document.removeEventListener('visibilitychange', onHide); };
  }, [flushAll]);

  // ---- Tabs + panes ----------------------------------------------------------------------------------------------
  // ---- Back / forward (mouse side buttons, Alt+← / Alt+→): through the pages you looked at, like a browser ----
  const navHist = useRef<{ list: string[]; at: number; moving: boolean }>({ list: [], at: -1, moving: false });
  const shownPath = panes[focused]?.tabs.find((x) => x.id === panes[focused]?.active)?.path ?? null;
  useEffect(() => {
    const h = navHist.current;
    if (!shownPath) return;
    if (h.moving) { h.moving = false; return; }
    if (h.list[h.at] === shownPath) return;
    h.list = [...h.list.slice(0, h.at + 1), shownPath].slice(-100);
    h.at = h.list.length - 1;
  }, [shownPath]);
  function goHistory(step: -1 | 1) {
    const h = navHist.current;
    let i = h.at + step;
    const all = new Set(flatten(tree).map((e) => e.path));
    // Skip pages that were deleted or renamed since.
    while (i >= 0 && i < h.list.length && !h.list[i].startsWith('::') && !all.has(h.list[i])) i += step;
    if (i < 0 || i >= h.list.length) return;
    h.at = i; h.moving = true;
    void openFile(h.list[i]);
  }
  const goHistoryRef = useRef(goHistory);
  goHistoryRef.current = goHistory;
  useEffect(() => {
    // Mouse buttons 3 (back) and 4 (forward). Stop the webview from doing its own back/forward.
    const stop = (e: MouseEvent) => { if (e.button === 3 || e.button === 4) e.preventDefault(); };
    const up = (e: MouseEvent) => { if ((e.button === 3 || e.button === 4) && !presenting()) { e.preventDefault(); goHistoryRef.current(e.button === 3 ? -1 : 1); } };
    const key = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || presenting()) return;
      if ((e.target as HTMLElement).closest?.('.term-view')) return;
      e.preventDefault(); goHistoryRef.current(e.key === 'ArrowLeft' ? -1 : 1);
    };
    window.addEventListener('mousedown', stop, true);
    window.addEventListener('mouseup', up, true);
    window.addEventListener('auxclick', stop, true);
    window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('mousedown', stop, true); window.removeEventListener('mouseup', up, true); window.removeEventListener('auxclick', stop, true); window.removeEventListener('keydown', key, true); };
  }, []);

  function activate(pi: number, tabId: string) {
    setPanes((ps) => ps.map((p, i) => (i === pi ? { ...p, active: tabId } : p)));
    setFocused(pi);
  }

  /** Opens a file in a tab. pane: which side of the split; split: open it on the right side. */
  async function openFile(path: string, opts: { pane?: number; split?: boolean } = {}) {
    setDrawer(false);
    if (path === INBOX_TAB) return openInbox(opts.pane);
    if (path === HOME_TAB) return openHome(opts.pane);
    if (path === GRAPH_TAB) return openGraph(opts.pane);
    if (path.startsWith(`${LIB_TAB}nb:`)) return openNotebookPage(path.slice(LIB_TAB.length + 3), opts.pane);
    if (path.startsWith(WORD_TAB)) return openLibrary(path.slice(LIB_TAB.length) as `word:${string}`, opts.pane);
    if (path.startsWith(PDF_TAB)) return openLibrary(path.slice(LIB_TAB.length) as `pdf:${string}`, opts.pane);
    if (path.startsWith(JOURNAL_TAB)) return openDay(path.slice(JOURNAL_TAB.length), opts.pane);
    if (path.startsWith(LIB_TAB)) return openLibrary(path.slice(LIB_TAB.length) as 'notebooks' | 'docs' | 'boards' | 'forms' | 'files', opts.pane);
    const x = ext(realName(path));
    if (x === 'docx' && !isExt(path)) return s.docxView ? openLibrary(`word:${path}`, opts.pane) : importDocx(path);
    if (x === 'pdf' && !isExt(path) && s.pdfView !== false) return openLibrary(`pdf:${path}`, opts.pane);
    if (IMG_EXT.includes(x)) return toast('Pictures go into notes and docs: drag one onto a note.');
    const kind = kindOf(path);
    if (!kind) return toast('Drift opens .md, .txt and .ddoc files (and imports .docx).');
    // Remember it for the Home menu (newest first, 15 kept).
    if (!isExt(path)) setSettings({ recents: [path, ...(getSettings().recents ?? []).filter((x) => x !== path)].slice(0, 15) });
    let pi = opts.pane ?? focusedRef.current;
    if (opts.split) pi = panesRef.current.length < 2 ? 1 : (focusedRef.current + 1) % panesRef.current.length;
    // A doc can only be open once (two editors on one doc would fight over saving): jump to it.
    if (kind === 'ddoc' || kind === 'canvas') {
      const other = panesRef.current.findIndex((p, i) => i !== pi && p.tabs.some((t) => t.path === path));
      if (other >= 0) { activate(other, panesRef.current[other].tabs.find((t) => t.path === path)!.id); return; }
    }
    const existing = panesRef.current[pi]?.tabs.find((t) => t.path === path);
    if (existing) { activate(pi, existing.id); return; }
    try {
      if (!(await ensureBuffer(path))) return;
    } catch (e) {
      return toast(`Couldn't open it: ${String((e as Error).message ?? e)}`);
    }
    const tab: Tab = { id: newId(), path, kind, preview: undefined };
    setPanes((ps) => {
      const next = [...ps];
      while (next.length <= pi) next.push({ id: newId(), tabs: [], active: null });
      const p = next[pi];
      const at = p.tabs.findIndex((t) => t.id === p.active);
      const tabs = [...p.tabs];
      tabs.splice(at < 0 ? tabs.length : at + 1, 0, tab);
      next[pi] = { ...p, tabs, active: tab.id };
      return next;
    });
    setFocused(pi);
    if (!isExt(path)) setExpanded((prev) => {
      const n = new Set(prev);
      for (let d = dirName(path); d; d = dirName(d)) n.add(d);
      return n;
    });
    bump();
  }

  function openInbox(pane?: number) {
    const pi = pane ?? focusedRef.current;
    const where = panesRef.current.findIndex((p) => p.tabs.some((t) => t.path === INBOX_TAB));
    if (where >= 0) return activate(where, panesRef.current[where].tabs.find((t) => t.path === INBOX_TAB)!.id);
    const tab: Tab = { id: newId(), path: INBOX_TAB, kind: 'inbox' };
    setPanes((ps) => ps.map((p, i) => (i === pi ? { ...p, tabs: [...p.tabs, tab], active: tab.id } : p)));
    setFocused(pi);
  }

  /** Home: the page set in Settings (homePath), or the dashboard. */
  function openHome(pane?: number) {
    const hp = getSettings().homePath;
    if (hp && hp !== HOME_TAB) return void openFile(hp, { pane });
    const pi = pane ?? focusedRef.current;
    const where = panesRef.current.findIndex((p) => p.tabs.some((t) => t.path === HOME_TAB));
    if (where >= 0) return activate(where, panesRef.current[where].tabs.find((t) => t.path === HOME_TAB)!.id);
    const tab: Tab = { id: newId(), path: HOME_TAB, kind: 'home', pinned: true };
    setPanes((ps) => {
      // Already there (two quick opens at startup)? Just show it.
      const have = ps.findIndex((p) => p.tabs.some((t) => t.path === HOME_TAB));
      if (have >= 0) return ps.map((p, i) => (i === have ? { ...p, active: p.tabs.find((t) => t.path === HOME_TAB)!.id } : p));
      return ps.map((p, i) => (i === pi ? { ...p, tabs: pinFirst([...p.tabs, tab]), active: tab.id } : p));
    });
    setFocused(pi);
  }
  /** The Notebooks or Docs library page (list, grid, carousel). */
  /** A notebook's own page (cover, sections and their pages). Lives in a library-kind tab: `::lib:nb:<path>`. */
  function openNotebookPage(nb: string, pane?: number) {
    setSettings({ notebook: nb });
    openLibrary(`nb:${nb}`, pane);
  }
  function openGraph(pane?: number) {
    const pi = pane ?? focusedRef.current;
    const where = panesRef.current.findIndex((p) => p.tabs.some((t) => t.path === GRAPH_TAB));
    if (where >= 0) return activate(where, panesRef.current[where].tabs.find((t) => t.path === GRAPH_TAB)!.id);
    const tab: Tab = { id: newId(), path: GRAPH_TAB, kind: 'graph' };
    setPanes((ps) => ps.map((p, i) => (i === pi ? { ...p, tabs: [...p.tabs, tab], active: tab.id } : p)));
    setFocused(pi);
  }
  function openLibrary(kind: 'notebooks' | 'docs' | 'boards' | 'forms' | 'files' | 'all' | `word:${string}` | `pdf:${string}` | `nb:${string}`, pane?: number) {
    const path = `${LIB_TAB}${kind}`;
    const pi = pane ?? focusedRef.current;
    const where = panesRef.current.findIndex((p) => p.tabs.some((t) => t.path === path));
    if (where >= 0) return activate(where, panesRef.current[where].tabs.find((t) => t.path === path)!.id);
    const tab: Tab = { id: newId(), path, kind: 'library' };
    setPanes((ps) => ps.map((p, i) => (i === pi ? { ...p, tabs: [...p.tabs, tab], active: tab.id } : p)));
    setFocused(pi);
  }
  /** All docs, a tag, a collection, Trash: clicking from one to the next swaps what the same tab shows. */
  function openList(path: string) {
    setDrawer(false);
    const pi = focusedRef.current, p = panesRef.current[pi], same = p?.tabs.find((t) => t.path === path), old = p?.tabs.find((t) => t.id === p.active && isList(t.path)) ?? p?.tabs.find((t) => isList(t.path));
    if (same || !old) return openLibrary(path.slice(LIB_TAB.length) as 'all', pi);
    setPanes((ps) => ps.map((x, i) => (i === pi ? { ...x, tabs: x.tabs.map((t) => (t.id === old.id ? { ...t, path } : t)), active: old.id } : x)));
  }
  const collMenu = (c: Collection): MenuEntry[] => [
    { label: 'Open', icon: <Layers {...I} />, run: () => openList(COLL_TAB + c.id) },
    { label: 'Rename…', icon: <Pencil {...I} />, run: () => void renameColl(c) },
    'sep',
    { label: 'Delete collection', icon: <Trash2 {...I} />, danger: true, run: () => void (async () => {
      if (!(await confirmBox(`Delete the collection “${c.name}”?`, 'Only the list goes away. Every page in it stays where it lives.', 'Delete collection', true))) return;
      (await import('./lib/collections')).dropCollection(c.id);
      if (curRef.current?.path === COLL_TAB + c.id) openList(ALL_TAB);
    })() },
  ];
  async function renameColl(c: Collection) {
    const name = (await promptBox('Rename collection', c.name, 'Rename'))?.trim();
    if (name) (await import('./lib/collections')).setCollection(c.id, { name });
  }
  async function newColl(pages: string[] = []) {
    const name = (await promptBox('Name the new collection', '', 'Create'))?.trim();
    if (!name) return;
    const c = (await import('./lib/collections')).newCollection(name, curWs()?.home ?? '', pages);
    setExpanded((prev) => new Set(prev).add('~coll'));
    openList(COLL_TAB + c.id);
  }
  /** Which collection? A small menu where the mouse was. */
  async function collPick(paths: string[]) {
    const ev = window.event, at = ev instanceof MouseEvent ? { x: ev.clientX, y: ev.clientY } : { x: 240, y: 200 }, all = (await import('./lib/collections')).collections().filter((c) => c.home === (homeRoot(paths[0]) ?? ''));
    if (!all.length) return newColl(paths);
    setTimeout(() => openMenu({ clientX: at.x, clientY: at.y, preventDefault() {}, stopPropagation() {} }, [...all.map((c) => ({ label: c.name, icon: <Layers {...I} />, hint: paths.every((x) => c.pages.includes(x)) ? '✓' : undefined, run: () => void addToColl(c, paths) })),
      'sep', { label: 'New collection…', icon: <Plus {...I} />, run: () => void newColl(paths) }]), 0);
  }
  async function addToColl(c: Collection, paths: string[]) {
    const add = paths.filter((x) => !c.pages.includes(x));
    if (!add.length) return toast(`Already in ${c.name}.`);
    (await import('./lib/collections')).setCollection(c.id, { pages: [...c.pages, ...add] });
    toast(`Added to ${c.name}. ${add.length > 1 ? 'The pages stay' : 'The page stays'} where ${add.length > 1 ? 'they live' : 'it lives'}.`);
  }
  /** The journal, at a day. It keeps to one tab: going to another day swaps what that tab shows. */
  async function openDay(day: string, pane?: number) {
    if (!realDay(day)) return;
    setDrawer(false);
    const file = journalPath(day, curWs()?.home), has = await fs.exists(file);
    const path = has ? file : `${JOURNAL_TAB}${day}`;
    if (has) try { if (!(await ensureBuffer(file))) return; } catch (e) { return void toast(`Couldn't open it: ${String((e as Error).message ?? e)}`); }
    const ps = panesRef.current, f = focusedRef.current;
    const pi = pane ?? (ps[f]?.tabs.some((t) => journalOf(t.path)) ? f : Math.max(ps.findIndex((p) => p.tabs.some((t) => journalOf(t.path))), -1));
    const at = pi < 0 ? f : pi, tabs = ps[at]?.tabs ?? [];
    const same = tabs.find((t) => t.path === path);
    if (same) return activate(at, same.id);
    const old = tabs.find((t) => t.id === ps[at].active && journalOf(t.path)) ?? tabs.find((t) => journalOf(t.path));
    if (old && !old.path.startsWith('::')) await flush(old.path);
    const tab: Tab = { id: newId(), path, kind: has ? 'md' : 'library', pinned: old?.pinned, color: old?.color };
    setPanes((all) => all.map((p, i) => (i !== at ? p : { ...p, tabs: old && p.tabs.some((t) => t.id === old.id) ? p.tabs.map((t) => (t.id === old.id ? tab : t)) : [...p.tabs, tab], active: tab.id })));
    setFocused(at);
    if (old && !old.path.startsWith('::')) dropBufferIfUnused(old.path);
    bump();
  }
  /** The first words on a day: makes its page. Never over one that turned up meanwhile (from another computer, say). */
  async function writeDay(day: string, text: string, pane: number) {
    const { writeIf } = await import('./lib/writeIf');
    const home = curWs()?.home, dir = journalDir(home), file = journalPath(day, home);
    try {
      if (!(await fs.exists(dir))) await fs.mkdir(dir);
      if ((await writeIf(file, `${text.trim()}\n`, null)) === 'changed') { await quickSave(text); toast('That day already has a page, so your words went to Quick notes.'); }
    } catch (e) { await quickSave(text); return void toast(`Couldn't make the page, so your words went to Quick notes: ${String((e as Error).message ?? e)}`); }
    await refresh();
    await openDay(day, pane);
    // Keep writing where you stopped. The editor may still be loading, so look again for a moment.
    const end = (n: number) => {
      if (curRef.current?.path !== file) return;
      const m = mdRefs.current[focusedRef.current];
      if (m?.getText().trim() === text.trim()) { m.gotoLine(m.getText().split('\n').length); m.focus(); } else if (n) setTimeout(() => end(n - 1), 50);
    };
    setTimeout(() => end(40), 30);
  }
  /** A new notebook: a folder in Notes, shown in the left menu, named right away. */
  async function newNotebook() {
    const name = typedName((await promptBox('Name your new notebook', '', 'Add notebook')) ?? '', true);
    if (!name) return;
    setSettings({ sideTab: 'notebooks' });
    if (!(await fs.exists('Notes'))) await fs.mkdir('Notes');
    const path = await freeName('Notes', name);
    await fs.mkdir(path);
    appendSection('Notes', tree.find((e) => e.path === 'Notes')?.children ?? [], baseName(path));
    setSettings({ notebook: path });
    setSelectedDir(path);
    await refresh();
    toast('Notebook added. Right-click its name for a color and an icon.');
  }
  async function newCanvas(dir?: string) {
    const [name0, text] = (await import('./views/CanvasView')).newBoard();
    const name = freshOn() ? name0.replace(/whiteboard|canvas/i, 'board') : name0;
    const d = dir ?? (here() || (selectedDirRef.current && sectionOf(selectedDirRef.current) === 'Docs' ? selectedDirRef.current : 'Docs'));
    const path = await freeName(d, name);
    await fs.writeText(path, text);
    await refresh();
    await openFile(path);
    setRenaming(path);
  }
  /** New form: goes in the Forms folder from Settings > Editor (Docs/Forms unless changed), or right where you right-clicked
   *  ("New form here"). The folder is made again if it was deleted. */
  async function newForm(dir?: string) {
    const { NEW_FORM } = await import('./forms/FormView');
    const want = getSettings().formsDir;
    const d = dir ?? (here() || (want && SECTIONS.some((sec) => want === sec || want.startsWith(sec + '/')) ? want : 'Docs/Forms'));
    await fs.mkdir(d);
    const path = await freeName(d, 'Untitled form.dform');
    await fs.writeText(path, JSON.stringify(NEW_FORM, null, 2));
    await refresh();
    await openFile(path);
    setRenaming(path);
  }
  async function newBase() {
    const { NEW_BASE } = await import('./views/BaseView');
    const dir = here() || (selectedDirRef.current && sectionOf(selectedDirRef.current) === 'Notes' ? selectedDirRef.current : 'Notes');
    const path = await freeName(dir, freshOn() ? 'Untitled table.dbase' : 'Untitled database.dbase');
    await fs.writeText(path, JSON.stringify({ ...NEW_BASE, folder: dir }, null, 2));
    await refresh();
    await openFile(path);
    setRenaming(path);
  }

  const embedSpotsRef = useRef<EmbedSpot[]>([]); // what is shown inside open pages keeps its text in memory
  function dropBufferIfUnused(path: string) {
    if (embedSpotsRef.current.some((x) => x.path === path)) return;
    const open = (ps: Pane[]) => ps.some((p) => p.tabs.some((t) => t.path === path));
    if (open(panesRef.current) || spacesRef.current.some((sp, i) => i !== spaceIdxRef.current && open(sp.panes))) return;
    buffers.current.delete(path);
    const d = edgeFile(path); // its drawing goes with it, once saved
    if (buffers.current.has(d)) void flush(d).then(() => { if (!buffers.current.has(path)) buffers.current.delete(d); });
  }

  // ---- Edgeless: a page as an endless board (src/whiteboard/EdgePage.tsx) ----------------------------------------------------
  async function showEdge(path: string, on: boolean) {
    if (on && edges.has(path)) try { await ensureBuffer(edgeFile(path)); } catch (e) { return void toast(`Couldn't open its drawing: ${String((e as Error).message ?? e)}`); }
    setEdge(path, on); bump();
  }
  const drawingNew = useRef(new Map<string, string>()); // pages whose drawing file is being made right now: the newest text
  /** The drawing around a page changed. The first time makes the file (never over one that's there), after that it saves like any page. */
  async function saveEdge(path: string, text: string) {
    const file = edgeFile(path), b = buffers.current.get(file);
    if (b) { b.doc = { ...b.doc, ex: text }; queueSave(file); bump(); return; }
    const going = drawingNew.current.has(path);
    drawingNew.current.set(path, text);
    if (going) return;
    try {
      const { writeIf } = await import('./lib/writeIf');
      const st = await writeIf(file, text, null);
      edges.add(path);
      const nb = await ensureBuffer(file), latest = drawingNew.current.get(path);
      // Already there (the other person drew first): the two become one.
      const next = latest === undefined || !nb ? null : st === 'changed' ? mergeDrawings(latest, nb.doc?.ex ?? '') : latest !== text ? latest : null;
      if (nb && next) { nb.doc = { ...nb.doc, ex: next }; queueSave(file); }
      spaceApp.current?.poke(file);
    } catch (e) { toast(`Couldn't save the drawing: ${String((e as Error).message ?? e)}`); }
    drawingNew.current.delete(path); bump();
  }
  /** A page was renamed or moved: its drawing goes along. A leftover drawing under the new name is kept as a board of its own. */
  async function moveEdge(from: string, to: string) {
    const a = edgeFile(from), b = edgeFile(to);
    if (await fs.exists(b)) await fs.rename(b, await freeName(dirName(to), `${stem(to)} board.excalidraw`));
    if (!edges.has(from)) return;
    await fs.rename(a, b);
    remapPaths(a, b); spaceApp.current?.renamed(a, b);
  }
  // ---- Page icon and cover (src/editors/pageTools.ts draws them; saved as `icon:` / `cover:` in the page's front matter) ----
  const [iconPick, setIconPick] = useState<{ path: string; x: number; y: number } | null>(null);
  /** What the page top shows. A picture cover is read once and kept as a blob address (coverUrl.ts). */
  function pageTopFor(path: string, b: Buffer): import('./editors/pageTools').PageTop {
    const icon = typeof b.props.icon === 'string' ? b.props.icon : '';
    // Book and article pages keep a cover for their own shelf: no band on those.
    const raw = typeof b.props.cover === 'string' && b.props.type !== 'book' && b.props.type !== 'article' ? b.props.cover : '';
    const cover = !raw ? '' : raw.startsWith('color:') ? raw : coverNow(path, raw, bump) ?? '';
    return { icon, cover, locked: b.props.locked === true,
      onIcon: (el) => { const r = el.getBoundingClientRect(); setIconPick({ path, x: r.left, y: r.bottom + 4 }); },
      onCover: (el) => coverMenu(path, el) };
  }
  function coverMenu(path: string, el: HTMLElement) {
    const r = el.getBoundingClientRect();
    const set = (v: string | undefined) => void setOneProp(path, 'cover', v as PropValue);
    const COLORS = ['blue', 'teal', 'green', 'yellow', 'peach', 'red', 'pink', 'mauve', 'lavender', 'sky'];
    const has = !!(buffers.current.get(path)?.props.cover);
    openMenu({ clientX: r.left, clientY: r.bottom + 4, preventDefault() {}, stopPropagation() {} }, [
      { label: 'Picture from this computer…', icon: <ImagePlus {...I} />, run: () => {
        const inp = document.createElement('input');
        inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp,image/gif';
        inp.onchange = () => void (async () => {
          const f = inp.files?.[0];
          if (!f) return;
          const at = await freeName(join(dirName(path), ATTACH), safeName(f.name || `cover-${Date.now()}.png`));
          await fs.writeBytes(at, new Uint8Array(await f.arrayBuffer()));
          set(encodeURI(`${ATTACH}/${baseName(at)}`));
          void refresh();
        })();
        inp.click();
      } },
      'sep',
      ...COLORS.map((c) => ({ label: c[0].toUpperCase() + c.slice(1), icon: <Swatch {...I} style={{ color: `var(--${c})` }} />, run: () => set(`color:${c}`) })),
      ...(has ? ['sep' as const, { label: 'Remove cover', icon: <Trash2 {...I} />, danger: true, run: () => set(undefined) }] : []),
    ]);
  }
  /** A copy of a page next to it ("<name> copy", never over a file), with its Edgeless drawing, opened. */
  async function duplicatePage(path: string) {
    if (isExt(path)) return toast('Only pages in your Drift folder can be copied here.');
    await flush(path);
    const x = ext(path), to = await freeName(dirName(path), `${stem(path)} copy${x ? `.${x}` : ''}`);
    try {
      await fs.copy(path, to);
      if (edges.has(path)) { const d = edgeFile(path); if (buffers.current.get(d)?.state === 'dirty') await flush(d); await fs.copy(d, edgeFile(to)); if (isEdge(path)) setEdge(to, true); }
    } catch (e) { return void toast(`Couldn't copy it: ${String((e as Error).message ?? e)}`); }
    await refresh(); await openFile(to); toast(`Made ${shortName(to)}`);
  }
  /** Lock or unlock a page: a locked page can't be typed in. Saved as `locked: true` in its front matter. */
  const lockPage = (path: string, on: boolean) => void setOneProp(path, 'locked', on ? true : (undefined as unknown as PropValue));
  async function newEdge(dir?: string) {
    const path = await freeName(dir ?? (here() || dirFor('md')), 'Untitled.md');
    await fs.writeText(path, '');
    setEdge(path, true);
    await refresh(); await openFile(path); setRenaming(path);
  }

  async function closeTab(pi: number, tabId: string) {
    const tab = panesRef.current[pi]?.tabs.find((t) => t.id === tabId);
    if (!tab) return;
    if (!tab.path.startsWith('::')) await flush(tab.path);
    closedTabs.current.push(tab.path);
    setPanes((ps) => {
      let next = ps.map((p, i) => {
        if (i !== pi) return p;
        const idx = p.tabs.findIndex((t) => t.id === tabId);
        const tabs = p.tabs.filter((t) => t.id !== tabId);
        const active = p.active === tabId ? (tabs[idx] ?? tabs[idx - 1])?.id ?? null : p.active;
        return { ...p, tabs, active };
      });
      if (next.length > 1 && next[pi].tabs.length === 0) next = next.filter((_, i) => i !== pi);
      return next;
    });
    setFocused((f) => Math.min(f, panesRef.current.length - 1));
    dropBufferIfUnused(tab.path);
    bump();
  }
  function updateTab(pi: number, tabId: string, patch: Partial<Tab>) {
    setPanes((ps) => ps.map((p, i) => (i !== pi ? p : { ...p, tabs: pinFirst(p.tabs.map((t) => (t.id === tabId ? { ...t, ...patch } : t))) })));
  }
  async function closeTabs(pi: number, keep: (t: Tab, i: number) => boolean) {
    for (const [i, t] of [...(panesRef.current[pi]?.tabs ?? [])].entries()) if (!keep(t, i)) await closeTab(pi, t.id);
  }
  function reopenClosed() {
    const p = closedTabs.current.pop();
    if (p) void openFile(p);
  }
  function cycleTab(dir: 1 | -1) {
    const p = panesRef.current[focusedRef.current];
    if (!p || !p.tabs.length) return;
    const i = p.tabs.findIndex((t) => t.id === p.active);
    activate(focusedRef.current, p.tabs[(i + dir + p.tabs.length) % p.tabs.length].id);
  }

  function moveTab(fromPane: number, tabId: string, toPane: number, beforeTabId?: string) {
    const tab = panesRef.current[fromPane]?.tabs.find((t) => t.id === tabId);
    if (!tab) return;
    let finalPane = toPane;
    setPanes((ps) => {
      let next = ps.map((p) => ({ ...p, tabs: [...p.tabs] }));
      while (next.length <= toPane) next.push({ id: newId(), tabs: [], active: null });
      const src = next[fromPane];
      const dst = next[toPane];
      src.tabs = src.tabs.filter((t) => t.id !== tabId);
      if (src.active === tabId) src.active = src.tabs[0]?.id ?? null;
      const dup = dst.tabs.find((t) => t.path === tab.path && t.id !== tabId);
      if (dup) dst.active = dup.id;
      else {
        const at = beforeTabId ? dst.tabs.findIndex((t) => t.id === beforeTabId) : -1;
        dst.tabs.splice(at < 0 ? dst.tabs.length : at, 0, tab);
        dst.active = tab.id;
      }
      dst.tabs = pinFirst(dst.tabs);
      if (next.length > 1) next = next.filter((p) => p.tabs.length > 0);
      if (!next.length) next = [{ id: newId(), tabs: [], active: null }];
      finalPane = Math.max(0, next.indexOf(dst));
      return next;
    });
    setFocused(finalPane);
  }

  // ---- Panes (up to 4 per workspace) and workspaces ----------------------------------------------------------------
  /** Split the focused pane where it sits: 'row' = a new pane on its right (Ctrl+Shift+\), 'col' = below it (Ctrl+Shift+-).
   *  The two share its room. It shows the same note (a doc or the Inbox can only be open once, so that pane starts empty). */
  function splitPane(dir: 'row' | 'col') {
    const ps = panesRef.current;
    if (ps.length >= MAX_PANES) return toast(`Up to ${MAX_PANES} panes in a ${SETS()}. Make another ${SETS()} with Ctrl+Alt+T.`);
    const fi = focusedRef.current;
    const t = activeTab(fi);
    const copy: Tab | null = t && t.kind !== 'ddoc' && t.kind !== 'inbox' && t.kind !== 'form' ? { ...t, id: newId(), preview: false } : null;
    const pane: Pane = { id: newId(), tabs: copy ? [copy] : [], active: copy?.id ?? null };
    const target = ps[fi]?.id;
    if (target) setPtree(PT.splitAt(PT.reconcile(ptreeRef.current, ps.map((p) => p.id)), target, pane.id, dir));
    setPanes((cur) => [...cur.slice(0, fi + 1), pane, ...cur.slice(fi + 1)]);
    setFocused(fi + 1);
  }
  /** Close a pane. Its tabs move to the pane next to it, so nothing open is lost. */
  function closePane(pi = focusedRef.current) {
    const ps = panesRef.current;
    if (ps.length < 2) return toast('This is the only pane.');
    const into = pi === 0 ? 1 : pi - 1;
    setPanes((cur) => {
      const next = cur.map((p) => ({ ...p, tabs: [...p.tabs] }));
      const dst = next[into];
      for (const t of next[pi].tabs) if (!dst.tabs.some((x) => x.path === t.path)) dst.tabs.push(t);
      if (!dst.active) dst.active = dst.tabs[0]?.id ?? null;
      dst.tabs = pinFirst(dst.tabs);
      return next.filter((_, i) => i !== pi);
    });
    setFocused(Math.max(0, into > pi ? into - 1 : into));
  }
  /** Old name, still used by menus and Ctrl+Shift+\. */
  function toggleSplit() { splitPane('row'); }
  /** Side by side -> stacked -> grid (grid needs 3 or 4 panes). Ctrl+Alt+L. */
  function cycleLayout(to?: PaneLayout) {
    const n = panesRef.current.length;
    if (n < 2) return toast('Split first: Ctrl+Shift+\\ side by side, Ctrl+Shift+- stacked.');
    const order: PaneLayout[] = n >= 3 ? ['row', 'col', 'grid'] : ['row', 'col'];
    const next = to ?? order[(order.indexOf(currentLayout() ?? 'grid') + 1) % order.length];
    setPtree(presetTree(next, panesRef.current.map((p) => p.id)));
  }
  /** Which of side by side / stacked / grid is showing, if any (a hand-made layout is none of them). */
  function currentLayout(): PaneLayout | null {
    const ps = panesRef.current.map((p) => p.id);
    const sh = PT.shape(ptreeRef.current);
    return (['row', 'col', 'grid'] as const).find((l) => (l !== 'grid' || ps.length >= 3) && PT.shape(presetTree(l, ps)) === sh) ?? null;
  }
  /** Use a ready-made layout (Pane layouts picker). Panes fill its slots in order; missing ones come in empty,
   *  and if it has fewer slots, the extra panes' tabs move into the last pane that stays (nothing closes unsaved). */
  function applyLayout(tpl: PT.PNode) {
    const slots = PT.ids(tpl);
    const n = Math.min(slots.length, MAX_PANES);
    const cur = panesRef.current.map((p) => ({ ...p, tabs: [...p.tabs] }));
    let next: Pane[];
    if (cur.length <= n) next = [...cur, ...Array.from({ length: n - cur.length }, (): Pane => ({ id: newId(), tabs: [], active: null }))];
    else {
      next = cur.slice(0, n);
      const dst = next[n - 1];
      for (const p of cur.slice(n)) for (const t of p.tabs) if (!dst.tabs.some((x) => x.path === t.path)) dst.tabs.push(t);
      if (!dst.active) dst.active = dst.tabs[0]?.id ?? null;
      dst.tabs = pinFirst(dst.tabs);
    }
    const byslot = new Map(slots.map((id, i) => [id, next[i].id]));
    setPtree(PT.mapIds(tpl, (id) => byslot.get(id) ?? id));
    setPanes(() => next);
    setFocused((f) => Math.min(f, n - 1));
  }
  /** Two panes change places (drag one by its grip onto the other). */
  function swapPanes(a: string, b: string) {
    if (a !== b) setPtree((t) => PT.swap(PT.reconcile(t, panesRef.current.map((p) => p.id)), a, b));
  }
  /** Which quarters a drag is over: near a corner = that quarter, near a side = that half, else null (drop on a pane as before).
   *  Only for pane grips and tabs, with Pane layouts on, on the desktop. At 4 panes only corners snap (a half would leave
   *  no room for the other three). The top edge doesn't count over a tab bar, so tabs still reorder there. */
  function snapZone(e: React.DragEvent): number[] | null {
    const main = panesEl.current;
    const ty = [...e.dataTransfer.types];
    if (!main || !getSettings().paneLayouts || mobile || document.documentElement.dataset.focus) return null;
    if (!ty.includes(PANE_DRAG) && !ty.includes(TAB_DRAG)) return null;
    const r = main.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const bx = Math.min(160, Math.max(56, r.width * 0.14)), by = Math.min(130, Math.max(48, r.height * 0.14));
    const L = x < bx, R = x > r.width - bx, B = y > r.height - by;
    const T = y < by && !(e.target as HTMLElement).closest?.('.tabbar');
    if ((L || R) && (T || B || y < by)) return [(B ? 2 : 0) + (R ? 1 : 0)];
    if (panesRef.current.length >= MAX_PANES) return null;
    if (L) return [0, 2]; if (R) return [1, 3]; if (T) return [0, 1]; if (B) return [2, 3];
    return null;
  }
  /** Snap a pane (`{ pane }`) or a tab (`{ from, tab }`, it gets its own pane) to a corner or a side (lib/paneSnap.ts, lazy). */
  async function snapMove(move: { pane: string } | { from: number; tab: string }, cells: number[]) {
    const { snapLayout } = await import('./lib/paneSnap');
    const r = snapLayout(panesRef.current, ptreeRef.current, cells, newId, move, MAX_PANES);
    if (typeof r === 'string') { if (r) toast(r); return; }
    setPtree(r.tree);
    setPanes(() => r.panes);
    setFocused(Math.max(0, r.focus));
  }
  function openLayoutPicker(el: HTMLElement) {
    const r = el.getBoundingClientRect();
    setLayoutPick({ x: r.left, y: r.bottom + 6 });
  }
  function focusPane(i: number) {
    if (i >= panesRef.current.length) return;
    setFocused(i);
    setTimeout(() => (document.querySelectorAll('.panes > .pane')[i]?.querySelector('.cm-content, .ProseMirror, [tabindex]') as HTMLElement | null)?.focus(), 0);
  }

  /** Switch to another workspace. Notes are saved first; the one you go to opens with its tabs ready. */
  async function switchSpace(i: number) {
    const all = spacesRef.current;
    if (i === spaceIdxRef.current || i < 0 || i >= all.length) return;
    const here = snapshotSpace();
    for (const p of here.panes) for (const t of p.tabs) if (!t.path.startsWith('::')) await flush(t.path);
    const target = all[i];
    // Tabs whose file is gone (deleted or moved from outside Drift) are left out; open notes load before the switch.
    const known = new Set(allPathsRef.current);
    const panesNext: Pane[] = target.panes.map((p) => {
      const tabs = p.tabs.filter((t) => t.path.startsWith('::') || known.has(t.path) || buffers.current.has(t.path));
      return { ...p, tabs, active: tabs.some((t) => t.id === p.active) ? p.active : tabs[0]?.id ?? null };
    });
    await Promise.all(panesNext.map((p) => {
      const t = p.tabs.find((x) => x.id === p.active);
      return t && !t.path.startsWith('::') ? ensureBuffer(t.path).catch(() => null) : null;
    }));
    setSpaces((ss) => ss.map((sp, k) => (k === spaceIdxRef.current ? here : sp)));
    setPtree(PT.reconcile(target.tree, panesNext.map((p) => p.id)));
    setPanes(() => panesNext);
    setFocused(Math.min(target.focused, panesNext.length - 1));
    setSpaceIdx(i);
    toast(`${target.name}`);
  }
  async function newSpace() {
    const name = await promptBox(`Name the new ${SETS()} (a project, a job…)`, `Workspace ${spacesRef.current.length + 1}`, 'Create');
    if (name == null) return;
    const sp = freshSpace(name.trim() || `Workspace ${spacesRef.current.length + 1}`);
    if (homeShown()) { const home: Tab = { id: newId(), path: HOME_TAB, kind: 'home' }; sp.panes[0] = { ...sp.panes[0], tabs: [home], active: home.id }; }
    setSpaces((ss) => [...ss, sp]);
    spacesRef.current = [...spacesRef.current, sp];
    await switchSpace(spacesRef.current.length - 1);
  }
  async function renameSpace(i = spaceIdxRef.current) {
    const sp = spacesRef.current[i];
    if (!sp) return;
    const name = await promptBox(`Rename ${SETS()}`, sp.name, 'Rename');
    if (name?.trim()) setSpaces((ss) => ss.map((x, k) => (k === i ? { ...x, name: name.trim() } : x)));
  }
  async function closeSpace(i = spaceIdxRef.current) {
    const all = spacesRef.current;
    if (all.length < 2) return toast(`This is your only ${SETS()}.`);
    const sp = i === spaceIdxRef.current ? snapshotSpace() : all[i];
    const ok = await confirmBox(`Close the "${sp.name}" ${SETS()}?`, 'Its tabs close. Your notes and files stay where they are.', `Close ${SETS()}`);
    if (!ok) return;
    for (const p of sp.panes) for (const t of p.tabs) if (!t.path.startsWith('::')) await flush(t.path);
    if (i === spaceIdxRef.current) await switchSpace(i === 0 ? 1 : i - 1);
    setSpaces((ss) => ss.filter((_, k) => k !== i));
    setSpaceIdx((cur) => (cur > i ? cur - 1 : cur));
    for (const p of sp.panes) for (const t of p.tabs) dropBufferIfUnused(t.path);
  }
  function moveSpace(i: number, by: -1 | 1) {
    const j = i + by;
    if (j < 0 || j >= spacesRef.current.length) return;
    setSpaces((ss) => { const n = [...ss]; [n[i], n[j]] = [n[j], n[i]]; return n; });
    setSpaceIdx((cur) => (cur === i ? j : cur === j ? i : cur));
  }

  function setTabPreview(pi: number, tabId: string, preview: boolean) {
    setPanes((ps) => ps.map((p, i) => (i === pi ? { ...p, tabs: p.tabs.map((t) => (t.id === tabId ? { ...t, preview } : t)) } : p)));
  }

  function remapPaths(from: string, to: string) {
    const map = (p: string) => (p === from || p.startsWith(from + '/') ? to + p.slice(from.length) : p);
    if (getSettings().publishOn !== false) void import('./lib/publish').then((m) => m.followRename(from, to)).catch(() => undefined); // a published page keeps its link
    for (const [k, v] of [...buffers.current]) {
      const nk = map(k);
      if (nk !== k) { buffers.current.delete(k); buffers.current.set(nk, v); }
    }
    for (const k of [...sessions.current.keys()]) if (map(k) !== k && homeRoot(k)) detach(k);
    setPanes((ps) => ps.map((p) => ({ ...p, tabs: p.tabs.map((t) => ({ ...t, path: map(t.path) })) })));
    setSpaces((ss) => ss.map((sp) => ({ ...sp, panes: sp.panes.map((p) => ({ ...p, tabs: p.tabs.map((t) => ({ ...t, path: map(t.path) })) })) })));
    setExpanded((prev) => new Set([...prev].map(map)));
    setSelectedDir((d) => map(d));
    setFileTagsState((ft) => Object.fromEntries(Object.entries(ft).map(([k, v]) => [map(k), v])));
    setFileProps((fp) => (filePropsRef.current = Object.fromEntries(Object.entries(fp).map(([k, v]) => [map(k), v]))));
    { const g = getSettings(); setSettings({ favorites: (g.favorites ?? []).map(map), recents: (g.recents ?? []).map(map), ...(g.homePath ? { homePath: map(g.homePath) } : {}) }); }
    { const nm = remapModes(modesRef.current, map); if (nm) updateModes(nm); }
    remapNotebooks(map); remapEdge(map);
    void import('./lib/collections').then((m) => m.remapCollections(map));
    const st = tagStoreRef.current;
    if ([...Object.keys(st.files), ...Object.keys(st.fileProps)].some((k) => map(k) !== k)) {
      const moved = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [map(k), v]));
      void updateStore({ ...st, files: moved(st.files), fileProps: moved(st.fileProps) });
    }
  }

  const notesDir = () => 'Notes';
  /** Where a new note/doc/text file goes: the selected folder if it's in the right section, else that section. */
  /** New look: the folder you're in, or '' when you aren't in one. Any kind of page can go in any folder. */
  const here = () => {
    if (!freshOn()) return '';
    const d = selectedDirRef.current, w = curWs();
    // Only this workspace's folders count: a page never lands in another one because that one's page is still open.
    return d && homeRoot(d) === (w?.home ?? null) && !SECTIONS.includes(d) && d !== SPACES && d !== INBOX && !isJournalDir(d) ? d : w && spaceHere(w.home) ? w.home : '';
  };
  /** New look: Notes and Docs can each hold a folder with the same name, and the left menu shows those two as one. This is the other
   *  half's path if it's there, so renaming, moving or deleting the folder you see does it to both. */
  const dirsRef = useRef<{ tree: Entry[] | null; map: Map<string, string> }>({ tree: null, map: new Map() });
  const dirsOf = (t: Entry[]) => {
    if (dirsRef.current.tree !== t) dirsRef.current = { tree: t, map: new Map(flatten(t).filter((e) => e.dir).map((e) => [e.path.toLowerCase(), e.path])) };
    return dirsRef.current.map;
  };
  const halfOf = (dir: string): string | null => {
    if (!freshOn()) return null;
    const h = dir.startsWith('Notes/') ? `Docs/${dir.slice(6)}` : dir.startsWith('Docs/') ? `Notes/${dir.slice(5)}` : '';
    const dirs = dirsOf(treeRef.current);
    return h && dirs.get(dir.toLowerCase()) === dir ? dirs.get(h.toLowerCase()) ?? null : null;
  };
  function dirFor(kind: 'md' | 'txt' | 'ddoc'): string {
    const sec = KIND_SECTION[kind];
    if (freshOn()) return here() || (kind === 'txt' ? 'Notes' : sec);
    const sel = selectedDirRef.current;
    if (sel && (sectionOf(sel) === sec || !sectionOf(sel))) return sel;
    const t = curRef.current;
    if (t && t.kind !== 'inbox' && !isExt(t.path) && sectionOf(t.path) === sec) return dirName(t.path);
    return sec;
  }
  function currentDir(): string {
    return dirFor('md');
  }
  /** Where a new folder goes: inside the selected folder if it's in the tab you're looking at, else that tab's folder. */
  function folderParent(): string {
    return selectedDirRef.current || 'Notes';
  }

  // ---- File operations ---------------------------------------------------------------------------------------------
  async function newFile(dir: string, kind: 'md' | 'txt' | 'ddoc', name?: string) {
    const path = await freeName(dir, `${name ?? (kind === 'ddoc' ? 'Untitled doc' : 'Untitled')}.${kind}`);
    await fs.writeText(path, kind === 'ddoc' ? JSON.stringify({ drift: 1, html: '' }) : '');
    await refresh();
    await openFile(path);
    setRenaming(path);
  }

  /** A new doc from a template (page settings + starting text). */
  async function newFromTemplate(dir: string, name: string, html: string, page: PageStyle) {
    const path = await freeName(dir, `${safeName(name) || 'Untitled doc'}.ddoc`);
    await fs.writeText(path, JSON.stringify({ drift: 1, html, page }));
    await refresh();
    await openFile(path);
  }

  async function newFolder(dir: string) {
    // In a notebook: a section (or subsection), added after the ones already there.
    const inBook = dir.startsWith('Notes/') || (freshOn() && dir === 'Notes');
    const path = await freeName(dir, freshOn() ? 'New folder' : inBook ? (dir.split('/').length === 2 ? 'New section' : 'New subsection') : 'New folder');
    await fs.mkdir(path);
    if (inBook) appendSection(dir, flatten(tree).find((e) => e.path === dir)?.children ?? [], baseName(path));
    setExpanded((p) => new Set(p).add(dir));
    setSelectedDir(path);
    await refresh();
    setRenaming(path);
  }

  /** A name the owner typed, made to work on every device (Windows, Mac, iPhone); says so when it had to change. */
  function typedName(raw: string, folder = false): string {
    const clean = safeName(raw, folder);
    if (clean && clean !== raw.trim()) toast(hasBadChars(raw) ? "Some characters can't be used in a name on every device, so they became a dash."
      : `A name can't be a Windows device name like CON${folder ? ', and a folder name can\'t end in a dot or a space' : ''}, so Drift used "${clean}".`);
    return clean;
  }

  async function renameDone(path: string, newName: string | null) {
    const half = newName === null ? null : halfOf(path);
    if ((await renameOne(path, newName)) && half && newName) await renameOne(half, newName);
  }
  async function renameOne(path: string, newName: string | null): Promise<boolean> {
    setRenaming(null);
    if (newName === null) return false;
    const entry = flatten(tree).find((e) => e.path === path);
    const clean = typedName(newName, !!entry?.dir);
    if (!clean || !entry) return false;
    if (SECTIONS.includes(path) || path === INBOX || isSpaceRoot(path)) return toast(`${baseName(path)} is one of Drift's main folders, so it keeps its name.`), false;
    if (freshOn() && journalOn && journalDay(path)) return toast('Journal pages are named by their day, so this one keeps its name.'), false;
    const finalName = entry.dir ? clean : `${clean.replace(new RegExp(`\\.${ext(path)}$`, 'i'), '')}.${ext(path)}`;
    const to = join(dirName(path), finalName);
    if (to === path) return false;
    if (await fs.exists(to)) return toast(`"${finalName}" is already there. Pick another name.`), false;
    await flushAll();
    await fs.rename(path, to);
    if (!entry.dir && /\.md$/i.test(path)) await moveEdge(path, to).catch((e) => toast(`The page was renamed, but its drawing wasn't: ${String((e as Error).message ?? e)}`));
    remapPaths(path, to);
    spaceApp.current?.renamed(path, to);
    await refresh();
    if (!entry.dir) await fixLinksAfterRename(path, to); else await fixAlso(path, to);
    void scanTags();
    return true;
  }

  /** A folder was renamed or moved: pages that also show in it ("also" in their properties) follow it to the new spot. */
  async function fixAlso(from: string, to: string) {
    const map = (p: string) => (p === from || p.startsWith(from + '/') ? to + p.slice(from.length) : p);
    for (const [path, pr] of Object.entries(filePropsRef.current)) {
      const list = Array.isArray(pr.also) ? pr.also : [];
      if (!list.some((d) => map(d) !== d)) continue;
      try { await setPropsFor(map(path), { ...pr, also: list.map(map) }); } catch { /* the page is gone or can't be read: leave it */ }
    }
  }
  async function move(from: string, toDir: string, quiet = false) {
    if (SECTIONS.includes(from) || from === INBOX || isSpaceRoot(from)) return;
    if (dirName(from) === toDir || toDir === from || toDir.startsWith(from + '/')) return;
    if (!quiet && !(await okToMove([from], toDir))) return;
    const half = quiet && !toDir.startsWith(`${SPACES}/`) ? null : halfOf(from);
    if (half) {
      // Both halves move, each inside its own side (Notes stays in Notes), so they still show as one folder afterwards.
      const side = half.split('/')[0], rest = toDir.split('/').slice(1).join('/');
      const to = rest ? `${side}/${rest}` : side;
      if (SECTIONS.includes(toDir.split('/')[0]) && toDir.split('/')[0] !== 'Files') { if (!(await fs.exists(to))) await fs.mkdir(to); await move(half, to, true); }
    }
    await flushAll();
    const to = await freeName(toDir, baseName(from));
    await fs.rename(from, to);
    if (/\.md$/i.test(from)) await moveEdge(from, to).catch((e) => toast(`The page moved, but its drawing didn't: ${String((e as Error).message ?? e)}`));
    remapPaths(from, to);
    spaceApp.current?.renamed(from, to);
    await fixAlso(from, to);
    if (half && toDir.startsWith(`${SPACES}/`)) {
      // A space's own folder has no Notes and Docs sides: what's in the other half goes into the same folder.
      const other = async () => flatten(await fs.tree()).find((e) => e.path === half);
      for (const k of (await other())?.children ?? []) await move(k.path, to, true);
      if ((await other())?.children?.length === 0) await fs.trash(half);
    }
    if (toDir) setExpanded((p) => new Set(p).add(toDir));
    if (quiet) return;
    await refresh();
    toast(`Moved to ${toDir || 'top level'}`);
  }

  async function trash(path: string, ask = true) {
    if (SECTIONS.includes(path) || path === INBOX || isSpaceRoot(path)) return toast(`${baseName(path)} is one of Drift's main folders, so it can't be deleted.`);
    const isDir = flatten(tree).find((e) => e.path === path)?.dir;
    if (ask && !(await confirmBox(`Move to the ${BIN}?`, `"${baseName(path)}"${isDir ? ' and everything in it' : ''} goes to the ${BIN}. You can restore it from there.${sharedSpace(path) ? ` It goes away for everyone in ${sharedSpace(path)!.name}.` : ''}`, `Move to ${BIN}`, true))) return;
    const half = isDir ? halfOf(path) : null;
    const drawing = !isDir && edges.has(path) ? edgeFile(path) : null;
    forgetOpen([path, ...(half ? [half] : []), ...(drawing ? [drawing] : [])]);
    await fs.trash(path);
    if (drawing) { await fs.trash(drawing).catch(() => undefined); spaceApp.current?.removed(drawing); }
    if (!isDir) forgetEdge(path);
    spaceApp.current?.removed(path);
    if (half) await fs.trash(half);
    if (!ask) return;
    await refresh();
    toast(`Moved to the ${BIN}`);
  }
  /** Closes tabs, saved-text buffers and file tags for these paths (and anything inside them), in one screen update. */
  function forgetOpen(paths: string[]) {
    const under = (p: string) => paths.some((path) => p === path || p.startsWith(path + '/'));
    const st = tagStoreRef.current;
    if (Object.keys(st.files).some(under)) void updateStore({ ...st, files: Object.fromEntries(Object.entries(st.files).filter(([k]) => !under(k))) });
    setFileTagsState((ft) => Object.fromEntries(Object.entries(ft).filter(([k]) => !under(k))));
    for (const p of [...buffers.current.keys()]) if (under(p)) { clearTimeout(timers.current.get(p)); buffers.current.delete(p); }
    setPanes((ps) => {
      let next = ps.map((p) => {
        // A notebook page (::lib:nb:<path>) for something that's gone closes too.
        const tabs = p.tabs.filter((t) => !under(t.path) && !(t.path.startsWith(`${LIB_TAB}nb:`) && under(t.path.slice(LIB_TAB.length + 3))));
        return { ...p, tabs, active: tabs.some((t) => t.id === p.active) ? p.active : tabs[0]?.id ?? null };
      });
      if (next.length > 1) next = next.filter((p) => p.tabs.length);
      return next.length ? next : [{ id: newId(), tabs: [], active: null }];
    });
    setFocused(0);
  }

  // ---- Several picked items in the sidebar ----------------------------------------------------------------------
  /** Keep only the top-most picks (a folder already carries what's inside it), never the main folders. */
  const topPicks = (paths: string[]) => paths.filter((p) => !SECTIONS.includes(p) && p !== INBOX && !isSpaceRoot(p) && !paths.some((q) => q !== p && p.startsWith(q + '/')));
  async function trashMany(paths: string[]) {
    const list = topPicks(paths);
    if (!list.length) return toast("Drift's main folders can't be deleted.");
    if (list.length === 1) return trash(list[0]);
    const ok = await confirmBox(`Move ${list.length} items to the ${BIN}?`, `${list.slice(0, 6).map((p) => `“${baseName(p)}”`).join(', ')}${list.length > 6 ? ` and ${list.length - 6} more` : ''} go to the ${BIN}. You can restore them from there.${list.some(sharedSpace) ? ' The shared ones go away for everyone in that space.' : ''}`, `Move to ${BIN}`, true);
    if (!ok) return;
    let n = 0;
    for (const p of list) { try { await trash(p, false); n++; } catch (e) { toast(`Couldn't move “${baseName(p)}”: ${String((e as Error).message ?? e)}`); } }
    await refresh();
    toast(`Moved ${n} item${n === 1 ? '' : 's'} to the ${BIN}`);
  }
  async function tagMany(paths: string[]) {
    const files = [...new Set(paths.flatMap((p) => allPathsRef.current.filter((f) => f === p || f.startsWith(p + '/'))))];
    if (!files.length) return toast('Pick some notes or files to tag.');
    setOverlay({ type: 'tag', edit: null, thenAddTo: files });
  }
  async function moveMany(paths: string[], toDir: string) {
    const list = topPicks(paths).filter((p) => toDir !== p && !toDir.startsWith(p + '/') && dirName(p) !== toDir);
    if (!list.length || !(await okToMove(list, toDir))) return;
    for (const p of list) await move(p, toDir, true);
    if (toDir) setExpanded((x) => new Set(x).add(toDir));
    await refresh();
    toast(`Moved ${list.length} item${list.length === 1 ? '' : 's'} to ${toDir || 'top level'}`);
  }
  async function groupMany(paths: string[]) {
    const list = topPicks(paths);
    if (!list.length) return;
    const parents = [...new Set(list.map(dirName))];
    const where = parents.length === 1 ? parents[0] : (homeOf(list[0]) || dirName(list[0]));
    const name = await promptBox(`New folder in ${where || 'the notes folder'} for these ${list.length}`, 'New folder', 'Make folder');
    if (!name?.trim()) return;
    const dir = await freeName(where, typedName(name, true) || 'New folder');
    await fs.mkdir(dir);
    for (const p of list) await move(p, dir, true);
    setExpanded((x) => new Set(x).add(where).add(dir));
    await refresh();
    toast(`Put ${list.length} item${list.length === 1 ? '' : 's'} in ${baseName(dir)}`);
  }
  const folderChoices = () => flatten(tree).filter((e) => e.dir && e.path !== SPACES && !e.path.startsWith('.') && !e.path.split('/').some((x) => x === ATTACH || x.startsWith('.')) && (!modeVisible || modeVisible(e.path))).map((e) => e.path);
  const moveMenuFor = (paths: string[]): MenuEntry[] => {
    const dirs = [...new Set([...SECTIONS, INBOX, ...folderChoices()])].filter((d) => !paths.includes(d) && !paths.some((p) => d.startsWith(p + '/')));
    return dirs.slice(0, 60).map((d) => ({ label: d, icon: <Folder {...I} />, run: () => void moveMany(paths, d) }));
  };
  const modeItems = (paths: string[]): MenuEntry[] => {
    if (fresh) {
      const from = paths.length ? homeRoot(paths[0]) : null;
      const go = async (dir: string, name: string) => {
        const list = paths.filter((p) => !isSpaceRoot(p));
        if (!list.length || !(await okToMove(list, dir))) return;
        for (const p of list) await move(p, dir, true);
        await refresh(); toast(`Moved to ${name}`);
      };
      const to = [...(from ? [{ name: s.notesName?.trim() || 'My notes', color: s.notesColor ?? 'var(--blue)', home: 'Notes' }] : []), ...workspaces.filter((w) => w.home !== from && spaceHere(w.home))];
      return to.length ? ['sep', ...to.map((w) => ({ label: `Move to ${w.name}`, icon: <span className="mdot" style={{ ['--mc' as string]: w.color }} />, run: () => void go(w.home, w.name) }))] : [];
    }
    if (s.modesOn === false) return [];
    const cur = paths.length === 1 ? modeOf(modesRef.current, paths[0]) : null;
    const set = (id: string | null) => { let m = modesRef.current; for (const p of paths) m = assignMode(m, p, id); updateModes(m); const to = m.find((x) => x.id === id)?.name; toast(id ? `Put in ${to} mode` : 'Shows in every mode now'); };
    return ['sep',
      ...modesRef.current.map((m) => ({ label: `${m.name} mode`, icon: <span className="mdot" style={{ ['--mc' as string]: m.color }} />, hint: cur?.id === m.id ? '✓' : undefined, run: () => set(m.id) })),
      { label: 'Every mode (not sorted)', icon: <Layers {...I} />, hint: paths.length === 1 && !cur ? '✓' : undefined, run: () => set(null) }];
  };
  const bulk = {
    menu: (paths: string[]): MenuEntry[] => [
      { label: `${paths.length} selected`, disabled: true },
      'sep',
      { label: 'Put them in a new folder…', icon: <FolderPlus {...I} />, run: () => void groupMany(paths) },
      { label: 'Move to…', icon: <FolderInput {...I} />, run: () => setTimeout(() => openMenu({ clientX: window.innerWidth / 3, clientY: 120, preventDefault() {}, stopPropagation() {} }, moveMenuFor(paths)), 0) },
      { label: 'Move to Inbox', icon: <InboxIcon {...I} />, run: () => void moveMany(paths, INBOX) },
      { label: 'Add a tag to all…', icon: <TagIcon {...I} />, run: () => void tagMany(paths) },
      ...modeItems(paths),
      'sep',
      { label: `Move ${paths.length} to the ${BIN}`, icon: <Trash2 {...I} />, danger: true, run: () => void trashMany(paths) },
    ],
    moveMenu: moveMenuFor,
    group: (paths: string[]) => void groupMany(paths),
    trash: (paths: string[]) => void trashMany(paths), // trash() takes a folder's other half along itself
    moveMany: (paths: string[], d: string) => void (async () => { for (const p of paths) if (halfOf(p)) await move(p, d); const rest = paths.filter((p) => !halfOf(p)); if (rest.length) await moveMany(rest, d); })(),
  };

  async function dropFiles(files: File[], toDir: string) {
    for (const f of files) {
      const data = new Uint8Array(await f.arrayBuffer());
      if (ext(f.name) === 'docx') {
        const html = await docxToHtml(data);
        await fs.writeText(await freeName(toDir, `${stem(f.name)}.ddoc`), JSON.stringify({ drift: 1, html }));
      } else {
        await fs.writeBytes(await freeName(toDir, f.name), data);
      }
    }
    await refresh();
    toast(files.length === 1 ? `Added ${files[0].name}` : `Added ${files.length} files`);
  }

  /** Word files and PDFs opened from outside Drift, kept while Drift runs (bytes + where they are; the views show them, Edit a copy uses them). */
  const outsideWord = useRef<import('./views/FileView').Outside>(new Map());
  /** Exact view's Edit a copy: the usual .ddoc copy (notes-folder file beside it; an outside file in the open folder). */
  async function wordCopy(key: string) {
    if (!key.startsWith('outside/')) return importDocx(key);
    const data = outsideWord.current.get(key.slice(8))?.data;
    const name = baseName(key);
    if (!data) return toast('Open the Word file again with File › Open.');
    const target = await freeName(currentDir(), `${stem(name)}.ddoc`);
    await fs.writeText(target, JSON.stringify({ drift: 1, html: await docxToHtml(data) }));
    await refresh();
    await openFile(target);
    toast('Made a Drift doc copy. The Word file is untouched.');
  }
  async function importDocx(path: string) {
    const html = await docxToHtml(await fs.readBytes(path));
    const target = await freeName(dirName(path), `${stem(path)}.ddoc`);
    await fs.writeText(target, JSON.stringify({ drift: 1, html }));
    await refresh();
    await openFile(target);
    toast('Opened a copy of the Word file as a Drift doc. The original is untouched.');
  }

  /** File > Open: .md and .txt are edited right where they are (like Notepad); Word files come in as a doc copy. */
  async function openFromDisk() {
    const f = await pickOpenFile();
    if (f) await openOutside(f);
  }
  // Files double-clicked in File Explorer: taken once the notes list has loaded (lib/launch.ts, desktop only).
  const outsideRef = useRef(openOutside);
  outsideRef.current = openOutside;
  const launchOn = useRef(false);
  useEffect(() => {
    if (!isTauri || isIOS || launchOn.current || !tree.length) return;
    launchOn.current = true;
    void import('./lib/launch').then((m) => m.watchLaunch((f) => outsideRef.current(f)));
    dl((m) => m.watchDriftLinks(() => hostRef.current()));
  }, [tree]);
  // drift:// links from other apps and Copy link (lib/driftLinks.ts, loaded late; it checks every link).
  const dl = (f: (m: typeof import('./lib/driftLinks')) => unknown) => void import('./lib/driftLinks').then(f);
  const hostRef = useRef<() => LinkHost>(null!);
  hostRef.current = () => ({ paths: () => allPathsRef.current, canOpen: (p) => !!kindOf(p), open: openFile, refresh, join: (code) => setOverlay({ type: 'join', code }),
    search: (q) => { if (freshOn()) return setOverlay({ type: 'palette', initial: q }); setQuery(q); cmdRef.current.find((c) => c.id === 'search')?.run(); } });
  const linkOn = () => getSettings().driftLinks !== false;
  const copyLink = (p: string, h?: string) => dl((m) => m.copyLink(p, h));
  const headLink = (p: string) => (linkOn() ? (h: string) => copyLink(p, h) : undefined); // Outline: right-click a heading
  if (import.meta.env.DEV) (window as { driftLink?: (u: string) => void }).driftLink = (u) => dl((m) => m.takeLink(u, () => hostRef.current())); // preview tests
  /** A file from outside Drift (the Open box, or File Explorer through lib/launch.ts). */
  async function openOutside(f: { path: string | null; name: string; data: Uint8Array }) {
    const x = ext(f.name);
    const dir = currentDir();
    if ((x === 'docx' && s.docxView) || (x === 'pdf' && s.pdfView !== false)) {
      // A number in front keeps two outside files with the same name apart.
      const key = `${outsideWord.current.size + 1}/${f.name}`;
      outsideWord.current.set(key, f);
      return openLibrary(`${x === 'pdf' ? 'pdf' : 'word'}:outside/${key}`);
    }
    if (x === 'docx') {
      const html = await docxToHtml(f.data);
      const target = await freeName(dir, `${stem(f.name)}.ddoc`);
      await fs.writeText(target, JSON.stringify({ drift: 1, html }));
      await refresh();
      await openFile(target);
      return toast('Opened a copy of the Word file as a Drift doc. The original is untouched.');
    }
    if (f.path) return openFile(EXT + f.path);
    // Browser preview: bring a copy into the notes folder.
    const path = await freeName(dir, f.name);
    await fs.writeText(path, new TextDecoder().decode(f.data));
    await refresh();
    await openFile(path);
  }

  async function saveNow() {
    const t = curRef.current;
    if (!t || t.kind === 'inbox') return;
    const b = buffers.current.get(t.path);
    if (b && b.state !== 'saved') { b.state = 'dirty'; await flush(t.path); }
    toast('Saved');
  }

  /** Save As: a new copy under a new name in the same folder; the tab switches to the copy. */
  async function saveAs() {
    const t = curRef.current;
    if (!t || t.kind === 'inbox') return;
    await flush(t.path);
    const name = await promptBox('Save as', shortName(t.path), 'Save');
    if (!name) return;
    const x = ext(realName(t.path));
    const dir = isExt(t.path) ? notesDir() : dirName(t.path);
    const target = await freeName(dir, `${typedName(name) || 'Untitled'}.${x}`);
    const b = buffers.current.get(t.path)!;
    await fs.writeText(target, serialize(b));
    await refresh();
    const pi = focusedRef.current;
    await closeTab(pi, t.id);
    await openFile(target, { pane: Math.min(pi, panesRef.current.length - 1) });
    toast(`Saved as ${baseName(target)}`);
  }

  /** Save a copy anywhere on the PC (Word for docs, the same type for notes). */
  async function saveCopyOut() {
    const t = curRef.current;
    if (!t || t.kind === 'inbox') return;
    const b = buffers.current.get(t.path)!;
    let data: Uint8Array, x: string, mime: string;
    if (b.kind === 'ddoc') {
      data = await docToDocx(await docFilled(t.path, b.doc), b.page ?? DEFAULT_PAGE);
      x = 'docx'; mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    } else {
      data = new TextEncoder().encode(b.text); x = ext(realName(t.path)) || 'txt'; mime = 'text/plain';
    }
    const where = await saveCopy(`${shortName(t.path)}.${x}`, x, data, mime);
    if (where) toast(`Saved a copy: ${where.split(/[\\/]/).pop()}`);
  }

  /** Save the open note/doc as any common type: md, txt, docx, odt, rtf, html, pdf, epub. */
  async function exportCurrent(f: import('./lib/formats').FormatId) {
    const t = curRef.current;
    if (!t || (t.kind !== 'md' && t.kind !== 'txt' && t.kind !== 'ddoc')) return;
    await flush(t.path);
    const b = buffers.current.get(t.path)!;
    const name = shortName(t.path);
    if (f === 'pdf') return startPrint();
    const ed = b.kind === 'ddoc' ? docRefs.current[focusedRef.current] : null;
    const html = async (pics = false) => (b.kind === 'ddoc' ? await docFilledHtml(t.path)
      : b.kind === 'md' ? (pics ? await inlinePictures(await mdPageHtml(b.text, t.path), dirName(t.path)) : await mdPageHtml(b.text, t.path))
      : `<p>${escapeHtml(b.text).split(/\n/).join('</p><p>')}</p>`);
    const save = async (x: string, data: Uint8Array, mime: string) => {
      const where = await saveCopy(`${name}.${x}`, x, data, mime);
      if (where) toast(`Saved ${where.split(/[\\/]/).pop()}`);
    };
    try {
      const F = await import('./lib/formats');
      switch (f) {
        case 'docx': {
          if (b.kind === 'ddoc') return saveCopyOut();
          return save('docx', await docToDocx(await F.htmlToDocJson(await html()) as never), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
        }
        case 'odt': return save('odt', F.htmlToOdt(name, await html()), 'application/vnd.oasis.opendocument.text');
        case 'rtf': return save('rtf', F.htmlToRtf(await html()), 'application/rtf');
        case 'epub': return save('epub', F.htmlToEpub(name, await html(true), getSettings().shareName || ''), 'application/epub+zip');
        case 'html': {
          const { standaloneHtml } = await import('./lib/importer');
          return save('html', new TextEncoder().encode(standaloneHtml(name, b.kind === 'md' ? await html(true) : b.kind === 'txt' ? `<pre>${escapeHtml(b.text)}</pre>` : await html())), 'text/html');
        }
        case 'md': {
          let text = b.kind === 'md' ? serialize(b) : b.text;
          if (b.kind === 'ddoc') { const { htmlToMarkdown } = await import('./lib/importer'); text = htmlToMarkdown(await html()); }
          return save('md', new TextEncoder().encode(text), 'text/markdown');
        }
        case 'txt': {
          let text = b.text;
          if (b.kind === 'ddoc') text = ed?.editor()?.getText({ blockSeparator: '\n\n' }) ?? '';
          else if (b.kind === 'md') { const d = document.createElement('div'); d.innerHTML = await html(); text = d.innerText || d.textContent || b.text; }
          return save('txt', new TextEncoder().encode(text), 'text/plain');
        }
      }
    } catch (e) { toast(`Couldn't save that type: ${String((e as Error).message ?? e)}`); }
  }

  async function exportDocxBeside() {
    const t = curRef.current;
    if (!t || t.kind !== 'ddoc' || isExt(t.path)) return saveCopyOut();
    const bytes = await docToDocx(await docFilled(t.path, buffers.current.get(t.path)?.doc), buffers.current.get(t.path)?.page ?? DEFAULT_PAGE);
    const path = await freeName(dirName(t.path), `${stem(t.path)}.docx`);
    await fs.writeBytes(path, bytes);
    await refresh();
    toast(`Saved ${baseName(path)} next to the doc`);
  }

  async function quickSave(t: string) {
    if (!(await fs.exists(INBOX))) await fs.mkdir(INBOX);
    await fs.writeText(await freeName(INBOX, quickName()), t.trim() + '\n');
    await refresh();
    toast(freshOn() ? 'Saved to Quick notes' : 'Saved to Inbox');
  }

  // ---- Tags -------------------------------------------------------------------------------------------------------
  async function updateStore(next: TagStore) {
    storeEdited();
    tagStoreRef.current = next;
    setTagStore(next);
    try { await saveStore(next); } catch (e) { toast(`Couldn't save tags: ${String((e as Error).message ?? e)}`); }
    storeEdited(); // again once the write has landed, so a reload that read the file mid-save isn't applied
  }
  const colorOf = (name: string) => tagStore.tags[name]?.color ?? 'var(--overlay)';

  /** Reads every note once (after start, after imports and when sync brings changes): tags, properties and links. */
  async function scanTags() {
    const all = flatten(await fs.tree()).filter((e) => !e.dir && !e.path.startsWith('.'));
    const paths = all.map((e) => e.path);
    allPathsRef.current = paths;
    const tags: Record<string, string[]> = {};
    const props: Record<string, Props> = {};
    const links: Record<string, string[]> = {};
    const reminds = new Map<string, Reminder[]>();
    for (const f of all) {
      const k = kindOf(f.path);
      try {
        const open = buffers.current.get(f.path);
        if (open) { indexInto(f.path, open, paths, tags, props, links); if (open.kind === 'md') remindInto(reminds, f.path, open.text, open.props); continue; }
        if (k === 'md') {
          const sp = splitFrontMatter(await fs.readText(f.path));
          remindInto(reminds, f.path, sp.body, sp.props);
          if (sp.tags.length) tags[f.path] = sp.tags;
          if (Object.keys(sp.props).length) props[f.path] = sp.props;
          const l = resolveAll([...linksInMarkdown(sp.body, deepOn()), ...linksInProps(sp.props)], f.path, paths);
          if (l.length) links[f.path] = l;
        } else if (k === 'ddoc') {
          const j = JSON.parse(await fs.readText(f.path));
          if (Array.isArray(j.tags) && j.tags.length) tags[f.path] = j.tags;
          if (j.props && Object.keys(j.props).length) props[f.path] = j.props;
          const l = resolveAll([...linksInDoc(j.doc ?? j.html ?? ''), ...linksInProps(j.props)], f.path, paths);
          if (l.length) links[f.path] = l;
        }
      } catch { /* unreadable file */ }
    }
    for (const [p, t] of Object.entries(tagStoreRef.current.files)) if (t.length) tags[p] = t;
    for (const [p, v] of Object.entries(tagStoreRef.current.fileProps)) if (Object.keys(v).length) props[p] = v;
    const st = tagStoreRef.current;
    const missing = [...new Set(Object.values(tags).flat())].filter((t) => !st.tags[t]);
    if (missing.length) {
      const all2 = { ...st.tags };
      missing.forEach((t, i) => { all2[t] = { color: TAG_COLORS[(Object.keys(st.tags).length + i) % TAG_COLORS.length] }; });
      await updateStore({ ...st, tags: all2 });
    }
    setFileTagsState(tags);
    setFileProps(props);
    setLinkIndex(links);
    remindIndex.current = reminds;
    setRemindRev((n) => n + 1);
  }
  /** The reminders in one page (its lines and its own `remind:`), into a list keyed by page. */
  function remindInto(map: Map<string, Reminder[]>, path: string, body: string, props: Props) {
    const t = getSettings().remindTime ?? '09:00';
    const list = [...remindersIn(body, t)];
    const own = pageReminder(props, shortName(path), t);
    if (own) list.push(own);
    if (list.length) map.set(path, list); else map.delete(path);
  }
  function resolveAll(targets: string[], from: string, paths: string[]): string[] {
    const deep = deepOn();
    return [...new Set(targets.map((t) => (t.startsWith(UPDRAFT_LINK) ? t : deep ? resolveTarget(t, paths, from)?.path : resolveLink(t, paths, from))).filter((x): x is string => !!x && x !== from))];
  }
  function indexInto(path: string, b: Buffer, paths: string[], tags: Record<string, string[]>, props: Record<string, Props>, links: Record<string, string[]>) {
    if (b.tags.length) tags[path] = b.tags; else delete tags[path];
    if (Object.keys(b.props).length) props[path] = b.props; else delete props[path];
    const l = b.kind === 'md' ? resolveAll([...linksInMarkdown(b.text, deepOn()), ...linksInProps(b.props)], path, paths) : b.kind === 'ddoc' ? resolveAll([...linksInDoc(b.doc), ...linksInProps(b.props)], path, paths) : [];
    if (l.length) links[path] = l; else delete links[path];
  }
  /** Keeps the graph, tags and properties current as you type and save. */
  function indexBuffer(path: string, b: Buffer) {
    if (b.kind === 'md') {
      const was = JSON.stringify(remindIndex.current.get(path) ?? []);
      remindInto(remindIndex.current, path, b.text, b.props);
      if (JSON.stringify(remindIndex.current.get(path) ?? []) !== was) setRemindRev((n) => n + 1);
    }
    const paths = allPathsRef.current;
    const one = (b.kind === 'md' ? resolveAll([...linksInMarkdown(b.text, deepOn()), ...linksInProps(b.props)], path, paths) : b.kind === 'ddoc' ? resolveAll([...linksInDoc(b.doc), ...linksInProps(b.props)], path, paths) : []);
    setLinkIndex((m) => { const n = { ...m }; if (one.length) n[path] = one; else delete n[path]; return n; });
    setFileProps((m) => { const n = { ...m }; if (Object.keys(b.props).length) n[path] = b.props; else delete n[path]; return n; });
  }

  /** Sets a file's properties (due, category…), saving them where that kind of file keeps them. */
  async function setPropsFor(path: string, props: Props) {
    const kind = kindOf(path);
    const b = buffers.current.get(path);
    if (kind === 'md' || kind === 'ddoc') {
      if (b) { b.props = props; queueSave(path); bump(); }
      else if (!isExt(path)) {
        const raw = await fs.readText(path);
        if (kind === 'md') { const sp = splitFrontMatter(raw); await fs.writeText(path, joinFrontMatter(sp.front, sp.tags, sp.body, cleanProps(props))); }
        else { const j = JSON.parse(raw || '{}'); j.props = cleanProps(props); await fs.writeText(path, JSON.stringify(j)); }
      }
    } else {
      const st = tagStoreRef.current;
      const fp = { ...st.fileProps };
      if (Object.keys(props).length) fp[path] = props; else delete fp[path];
      await updateStore({ ...st, fileProps: fp });
      if (b) { b.props = props; bump(); }
    }
    setFileProps((m) => { const n = { ...m }; if (Object.keys(props).length) n[path] = props; else delete n[path]; return n; });
  }
  async function setOneProp(path: string, key: string, v: PropValue) {
    const cur = buffers.current.get(path)?.props ?? fileProps[path] ?? {};
    await setPropsFor(path, { ...cur, [key]: v });
  }
  async function setPropDefs(defs: Record<string, PropDef>) {
    await updateStore({ ...tagStoreRef.current, props: defs });
  }

  /** Sets a file's tags, saving them where that kind of file keeps them. */
  async function setTagsFor(path: string, tags: string[]) {
    tags = [...new Set(tags)];
    const st = tagStoreRef.current;
    const newOnes = tags.filter((t) => !st.tags[t]);
    let next = st;
    if (newOnes.length) {
      const all = { ...st.tags };
      newOnes.forEach((t, i) => { all[t] = { color: TAG_COLORS[(Object.keys(st.tags).length + i) % TAG_COLORS.length] }; });
      next = { ...st, tags: all };
    }
    const kind = kindOf(path);
    const b = buffers.current.get(path);
    if (kind === 'md' || kind === 'ddoc') {
      if (b) { b.tags = tags; queueSave(path); bump(); }
      else if (!isExt(path)) {
        const raw = await fs.readText(path);
        if (kind === 'md') { const sp = splitFrontMatter(raw); await fs.writeText(path, joinFrontMatter(sp.front, tags, sp.body)); }
        else { const j = JSON.parse(raw || '{}'); if (tags.length) j.tags = tags; else delete j.tags; await fs.writeText(path, JSON.stringify(j)); }
      }
    } else {
      const files = { ...next.files };
      if (tags.length) files[path] = tags; else delete files[path];
      next = { ...next, files };
      if (b) { b.tags = tags; bump(); }
    }
    if (next !== st) await updateStore(next);
    setFileTagsState((ft) => {
      const n = { ...ft };
      if (tags.length) n[path] = tags; else delete n[path];
      return n;
    });
  }

  async function saveTag(oldName: string | null, name: string, color: string) {
    const st = tagStoreRef.current;
    const tags = { ...st.tags };
    if (oldName && oldName !== name) delete tags[oldName];
    tags[name] = { color };
    await updateStore({ ...st, tags });
    if (oldName && oldName !== name) {
      // Rename it in every file that has it.
      for (const [p, t] of Object.entries(fileTags)) if (t.includes(oldName)) await setTagsFor(p, t.map((x) => (x === oldName ? name : x)));
      if (activeTag === oldName) setActiveTag(name);
      void import('./lib/collections').then((m) => m.retagCollections(oldName, name));
      if (curRef.current?.path === TAG_TAB + oldName) openList(TAG_TAB + name);
      toast(`Renamed #${oldName} to #${name}`);
    }
  }

  async function deleteTag(name: string) {
    const used = Object.entries(fileTags).filter(([, t]) => t.includes(name));
    const ok = await confirmBox(`Delete the tag #${name}?`, used.length ? `It comes off ${used.length} ${used.length === 1 ? 'file' : 'files'}. The files themselves stay.` : 'No files use it.', 'Delete tag', true);
    if (!ok) return;
    for (const [p, t] of used) await setTagsFor(p, t.filter((x) => x !== name));
    const st = tagStoreRef.current;
    const tags = { ...st.tags };
    delete tags[name];
    await updateStore({ ...st, tags });
    if (activeTag === name) setActiveTag(null);
    if (curRef.current?.path === TAG_TAB + name) openList(ALL_TAB);
  }

  function tagMenu(e: React.MouseEvent, name: string) {
    openMenu(e, [
      { label: `Show everything tagged #${name}`, icon: <TagIcon {...I} />, run: () => (freshOn() ? openList(TAG_TAB + name) : setActiveTag(name)) },
      { label: 'Rename or change color…', icon: <Pencil {...I} />, run: () => setOverlay({ type: 'tag', edit: name }) },
      'sep',
      { label: 'Delete tag', icon: <Trash2 {...I} />, danger: true, run: () => void deleteTag(name) },
    ]);
  }

  const tagList = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const t of Object.values(fileTags).flat()) counts[t] = (counts[t] ?? 0) + 1;
    return Object.keys(tagStore.tags).sort((a, b) => a.localeCompare(b)).map((name) => ({ name, color: tagStore.tags[name].color, count: counts[name] ?? 0 }));
  }, [tagStore, fileTags]);

  // ---- Links -------------------------------------------------------------------------------------------------------
  /** Opens a link: websites in your browser, notes and docs in a tab. A [[link]] to a note that doesn't exist yet offers to make it. */
  async function openLink(target: string, fromPath?: string) {
    if (!target) return;
    if (/^drift:\/\//i.test(target)) return dl((m) => m.takeLink(target, () => hostRef.current())); // same checks as from outside
    if (isWeb(target)) {
      const url = /^www\./i.test(target) ? `https://${target}` : target;
      if (isTauri) { const { openUrl } = await import('@tauri-apps/plugin-opener'); await openUrl(url); } else window.open(url, '_blank');
      return;
    }
    const raw = target.startsWith('drift:') ? decodeURI(target.slice(6)) : target;
    if (raw.startsWith(UPDRAFT_LINK)) return setOverlay({ type: 'updraft', mode: 'view', target: raw });
    let name = raw;
    if (deepOn()) {
      // [[Page#Heading]] / [[#Heading]]: open the page, then go to the heading (deepLinks.ts `linkGoal`).
      const d = await import('./lib/deepLinks');
      const g = d.linkGoal(raw, fromPath, deepApi);
      if (!g) return toast('Couldn\'t find that heading.');
      if ('path' in g) { await openFile(g.path); if (g.heading) d.jumpWhenReady(g.path, g.heading, deepApi); return; }
      name = g.name;
    } else {
      const found = resolveLink(raw, allPathsRef.current, fromPath);
      if (found) return openFile(found);
    }
    const ok = await confirmBox(`Make "${name}"?`, `There's no note called "${name}" yet. Make it now in ${fromPath && sectionOf(fromPath) === 'Notes' ? dirName(fromPath) : 'Notes'}?`, 'Make note');
    if (!ok) return;
    const dir = fromPath && sectionOf(fromPath) === 'Notes' ? dirName(fromPath) : 'Notes';
    const want = (name.split('/').pop() ?? name).trim();
    const path = await freeName(dir, `${safeName(want)}.md`);
    await fs.writeText(path, `# ${want}\n\n`);
    // A name no PC can hold (CON, "a:b"): say what the page is really called, so the next click doesn't make another one.
    if (safeName(want) !== want) toast(`"${want}" can't be a file name on every device, so the page is called "${stem(path)}". Link to it as [[${stem(path)}]].`);
    await refresh();
    allPathsRef.current = [...allPathsRef.current, path];
    await openFile(path);
  }
  /** Markdown -> HTML for print and export: with heading links on, links read as words and ![[Page]] embeds are filled in. */
  const mdPageHtml = (text: string, path: string): Promise<string> => (deepOn() ? import('./lib/deepLinks').then((d) => d.pageHtmlFor(text, path, deepApi)) : mdToHtml(text));
  function askLink(initial: { href: string; text: string } | null): Promise<LinkResult | null> {
    return new Promise((resolve) => setOverlay({ type: 'link', initial, resolve: (r) => { setOverlay(null); resolve(r); } }));
  }
  /** Insert a link in the note or doc that's open. */
  async function insertLinkHere() {
    const t = curRef.current;
    if (!t || t.kind === 'inbox' || t.kind === 'library' || t.kind === 'home' || t.kind === 'base' || t.kind === 'canvas') return;
    if (t.kind === 'ddoc') return docRefs.current[focusedRef.current]?.addLink();
    const m = mdRefs.current[focusedRef.current];
    const sel = m?.selectedText() ?? '';
    const r = await askLink(sel ? { href: '', text: sel } : null);
    if (!r || !m) return;
    if (r.kind === 'note' && r.path) {
      const name = wikiName(r.path, allPathsRef.current);
      m.replaceSelection(r.text && r.text !== name && r.text !== shortName(r.path) ? `[[${name}|${r.text}]]` : `[[${name}]]`);
    } else m.replaceSelection(`[${r.text}](${r.href})`);
  }
  /** Puts a link to an Updraft meeting or dictation where the cursor is (a [[link]] in notes, a link in docs). */
  function insertUpdraftLink(target: string, title: string) {
    const t = curRef.current;
    if (!t || !['md', 'ddoc'].includes(t.kind)) return toast('Open a note or doc first.');
    if (t.kind === 'ddoc') docEd()?.chain().focus().insertContent({ type: 'text', text: title, marks: [{ type: 'link', attrs: { href: `drift:${target}` } }] }).run();
    else mdRefs.current[focusedRef.current]?.replaceSelection(`[[${target}|${title.replace(/[\]|]/g, ' ')}]]`);
  }
  /** After a rename, update [[links]] in other notes so they still point to it (like Obsidian). */
  async function fixLinksAfterRename(oldPath: string, newPath: string) {
    const oldName = baseName(oldPath).replace(/\.md$/i, '');
    const newName = baseName(newPath).replace(/\.md$/i, '');
    if (oldName === newName) return;
    const { renameWikiLinks, renameInDoc, otherPage } = await import('./lib/deepLinks'); // loads late: renames are rare
    // Heading links on: [[C# notes]] is its own page, not C with a heading, so a rename of C leaves it alone.
    const keep = deepOn() ? otherPage(oldPath, newPath, deepApi) : undefined;
    let changed = 0;
    for (const [from, tos] of Object.entries(linkIndex)) {
      if (!tos.includes(oldPath) || !['md', 'ddoc'].includes(kindOf(from) ?? '')) continue;
      const p2 = from === oldPath ? newPath : from;
      const open = buffers.current.get(p2);
      if (kindOf(p2) === 'ddoc') {
        if (open) { const d = renameInDoc(open.doc, oldPath, newPath); if (d) { open.doc = d; panesRef.current.forEach((p, i) => { if (p.tabs.find((x) => x.id === p.active)?.path === p2) docRefs.current[i]?.editor()?.commands.setContent(d as never, { emitUpdate: false }); }); queueSave(p2); changed++; } continue; }
        try { const j = JSON.parse(await fs.readText(p2)), d = renameInDoc(j.doc, oldPath, newPath); if (d) { await fs.writeText(p2, JSON.stringify({ ...j, doc: d })); changed++; } } catch { /* an old or damaged doc stays as it is */ }
        continue;
      }
      if (open) { const t = renameWikiLinks(open.text, oldName, newName, keep); if (t !== open.text) { open.text = t; queueSave(p2); changed++; } }
      else {
        const raw = await fs.readText(p2);
        const t = renameWikiLinks(raw, oldName, newName, keep);
        if (t !== raw) { await fs.writeText(p2, t); changed++; }
      }
    }
    if (changed) { toast(`Updated links in ${changed} ${changed === 1 ? 'note' : 'notes'}`); bump(); }
  }

  // ---- Sync (Syncthing / OneDrive): pick up changes made on other devices --------------------------------------------
  const storesSeen = useRef<number | null>(null);
  const ignoreReady = useRef(false);
  /** Reloads .drift tags / notebooks / modes the way startup does; a file that's missing or half-readable is skipped,
   *  and nothing is applied if one of them was changed in the app while it was reading. */
  async function reloadStores() {
    const at = storeEditCount();
    const still = () => storeEditCount() === at;
    const reads = async (p: string) => { try { JSON.parse(await fs.readText(p)); return true; } catch { return false; } };
    if (await reads(TAG_STORE)) { const st = await loadStore(); if (still()) { tagStoreRef.current = st; setTagStore(st); } }
    if (await reads(NB_STORE)) await loadNotebooks(still);
    if (await reads('.drift/collections.json')) await (await import('./lib/collections')).loadCollections(still);
    if (await reads(MODE_FILE)) { const m = await loadModes(); if (still()) { modesRef.current = m; setModesState(m); } }
  }
  /** An open page whose file changed on disk, with nothing unsaved here: read it again. True = it was. */
  async function catchUp(path: string): Promise<boolean> {
    const b = buffers.current.get(path);
    // Shared pages come from the live room, never from the file on disk.
    if (!b || isExt(path) || b.state !== 'saved' || sessions.current.has(path) || !b.disk) return false;
    // The same file-info call that stamped the read / write, so the two always agree on an unchanged file.
    const known = b.disk;
    const now = await fs.stamp(path).catch(() => null);
    // A save (or reload) that landed meanwhile wins: only reload the page as it was when the stamp was asked for.
    if (!now || buffers.current.get(path) !== b || b.state !== 'saved' || b.disk !== known || sameStamp(now, known)) return false;
    // Changed on another device while open here (older or newer), and nothing unsaved here: reload it, and hand the
    // new content to editors that only load once (else their next save would quietly write the old text back).
    // Read first, with the old page still in place: a key typed during the read marks it unsaved, the reload is
    // skipped, and the next save keeps the other device's version as a conflict copy. No keystroke is dropped.
    const fresh = await readFile(path).catch(() => null);
    if (!fresh || buffers.current.get(path) !== b || b.state !== 'saved' || b.disk !== known || sessions.current.has(path)) return false;
    buffers.current.delete(path);
    const nb = await ensureBuffer(path, fresh.text);
    if (!nb) return false;
    nb.disk = fresh.stamp ?? now; reloaded(path, b, nb);
    return true;
  }
  const syncCheck = useRef<() => Promise<void>>(async () => undefined);
  useEffect(() => {
    let busy = false, more = false;
    const check = async () => {
      if (busy) { more = true; return; }
      if (document.hidden) return;
      busy = true;
      try {
        const t = await fs.tree();
        const flat = flatten(t);
        const onDisk = new Set(flat.filter((e) => !e.dir).map((e) => e.path)); // only to skip pages whose file is gone
        let changed = false, say = false;
        for (const path of [...buffers.current.keys()]) {
          if (onDisk.has(path) && (await catchUp(path))) { changed = true; if (!pageOfEdge(path)) say = true; }
        }
        const sig = flat.map((e) => `${e.path}:${e.modified}`).join('|');
        if (sig !== treeSig.current) { treeSig.current = sig; const shown = takeTree(t); if (shown === t) setTree(t); allPathsRef.current = flatten(shown).filter((e) => !e.dir && !e.path.startsWith('.')).map((e) => e.path); spaceApp.current?.poke(); if (changed || treeSigSeen.current) void scanTags(); treeSigSeen.current = true; }
        if (changed) bump();
        if (say) toast('Updated from sync');
        if (isTauri) {
          const { invoke } = await import('@tauri-apps/api/core');
          // Once per start on the computer: make Syncthing's ignore list if the notes folder has none (never changes the owner's own).
          if (!ignoreReady.current && !isIOS) { ignoreReady.current = true; void invoke('sync_prepare', { add: false }).catch(() => undefined); }
          const info = await invoke<{ conflicts: string[]; stores: number }>('sync_info');
          setConflicts(info.conflicts);
          // Tags, notebooks and modes changed on another device: load them again (startup is the only other time).
          if (storesSeen.current !== null && info.stores !== storesSeen.current) await reloadStores();
          storesSeen.current = info.stores;
        }
      } catch { /* folder busy */ }
      busy = false;
      if (more) { more = false; void check(); }
    };
    syncCheck.current = check;
    const id = window.setInterval(check, 5000);
    window.addEventListener('focus', check);
    return () => { clearInterval(id); window.removeEventListener('focus', check); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- Zoom -------------------------------------------------------------------------------------------------------
  function zoomBy(dir: 1 | -1 | 0) {
    const t = curRef.current;
    if (t?.path.startsWith(PDF_TAB)) return pdfAct(dir);
    const st = getSettings();
    if (t?.kind === 'ddoc') {
      const curZ = st.docZoom === 'fit' ? docZoomShown[focusedRef.current] ?? 100 : st.docZoom;
      setSettings({ docZoom: dir === 0 ? 'fit' : Math.max(50, Math.min(200, Math.round((curZ + dir * 10) / 5) * 5)) });
    } else {
      setSettings({ noteZoom: dir === 0 ? 100 : Math.max(50, Math.min(200, st.noteZoom + dir * 10)) });
    }
  }
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (!(e.target as HTMLElement).closest?.('.pane') || (e.target as HTMLElement).closest('.board')) return; // a board zooms itself
      e.preventDefault();
      zoomBy(e.deltaY < 0 ? 1 : -1);
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    return () => window.removeEventListener('wheel', onWheel);
  });

  // ---- Pictures ---------------------------------------------------------------------------------------------------
  function fileToDataUrl(file: File): Promise<string> {
    return new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(file); });
  }
  /** Note pictures live in the attachments folder; docs and print copies need them inside. */
  async function inlinePictures(html: string, dir: string, extraAttr = ''): Promise<string> {
    const srcs = [...new Set([...html.matchAll(/<img[^>]+src="([^"]+)"/g)].map((m) => m[1]))].filter((src) => !/^(data:|https?:|blob:)/.test(src));
    for (const src of srcs) {
      try {
        const bytes = await fs.readBytes(join(dir, decodeURI(src)));
        const type = ext(src) === 'svg' ? 'svg+xml' : ext(src) === 'jpg' ? 'jpeg' : ext(src);
        const url = await fileToDataUrl(new File([bytes as BlobPart], 'x', { type: `image/${type}` }));
        html = html.split(`src="${src}"`).join(`src="${url}"${extraAttr}`);
      } catch { /* missing picture */ }
    }
    return html;
  }
  async function addImageToNote(pi: number, file: File) {
    const t = activeTab(pi);
    if (!t || isExt(t.path)) return toast('Pictures need the note to be in your Drift folder.');
    const dir = join(dirName(t.path), ATTACH);
    const name = safeName(file.name && file.name !== 'image.png' ? file.name : `pasted-${Date.now()}.${file.type.split('/')[1] || 'png'}`);
    const path = await freeName(dir, name);
    await fs.writeBytes(path, new Uint8Array(await file.arrayBuffer()));
    mdRefs.current[pi]?.insert(`![${stem(file.name) || 'image'}](${encodeURI(`${ATTACH}/${baseName(path)}`)})`);
    void refresh();
  }
  /** Audio clip: saved in the attachments folder next to the note or doc, shown as a play chip with a waveform. */
  async function addAudio(pi: number, file: File) {
    const t = activeTab(pi);
    if (!t || isExt(t.path) || !['md', 'ddoc'].includes(t.kind)) return toast('Audio clips go into notes and docs in your Drift folder.');
    const dir = join(dirName(t.path), ATTACH);
    const path = await freeName(dir, safeName(file.name || `recording-${Date.now()}.webm`));
    await fs.writeBytes(path, new Uint8Array(await file.arrayBuffer()));
    const rel = `${ATTACH}/${baseName(path)}`;
    const name = stem(path);
    if (t.kind === 'ddoc') docRefs.current[pi]?.insertAudio(rel, name);
    else mdRefs.current[pi]?.insert(`![${name}](${encodeURI(rel)})`);
    void refresh();
  }
  /** A playable URL for an audio file written in a note/doc (relative to it). */
  async function audioUrl(fromPath: string, target: string): Promise<string> {
    const rel = decodeURI(target);
    const path = rel.includes('/') ? join(dirName(fromPath), rel) : (allPathsRef.current.find((p) => baseName(p) === rel) ?? join(dirName(fromPath), ATTACH, rel));
    const bytes = await fs.readBytes(path);
    if (!bytes.length) throw new Error('missing');
    const x = ext(path);
    const type = x === 'mp3' ? 'audio/mpeg' : x === 'm4a' || x === 'aac' ? 'audio/mp4' : x === 'wav' ? 'audio/wav' : x === 'webm' ? 'audio/webm' : x === 'flac' ? 'audio/flac' : 'audio/ogg';
    return URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  }
  async function pickAudio() {
    const t = curRef.current;
    if (!t) return;
    const f = await pickAnyFile('audio/*,.m4a,.mp3,.wav,.ogg,.webm,.flac,.aac,.opus');
    if (f) void addAudio(focusedRef.current, f);
  }
  async function addImageToDoc(pi: number, file: File) {
    docRefs.current[pi]?.insertImage(await fileToDataUrl(file));
  }

  async function makeDoc() {
    const t = curRef.current;
    if (!t || (t.kind !== 'md' && t.kind !== 'txt')) return;
    await flush(t.path);
    const text = buffers.current.get(t.path)?.text ?? '';
    let html = t.kind === 'md' ? await mdToHtml(text) : `<p>${escapeHtml(text).split(/\n/).join('</p><p>')}</p>`;
    const noteDir = isExt(t.path) ? '' : dirName(t.path);
    if (!isExt(t.path)) html = await inlinePictures(html, noteDir, ' data-layout="block"');
    // Docs go in the Docs folder, in a matching subfolder (Notes/Work/x.md -> Docs/Work/x.ddoc).
    const sec = sectionOf(noteDir);
    const dir = sec && sec !== 'Docs' ? 'Docs' + noteDir.slice(sec.length) : sec === 'Docs' ? noteDir : 'Docs';
    if (!(await fs.exists(dir))) await fs.mkdir(dir);
    const tags = buffers.current.get(t.path)?.tags ?? [];
    const path = await freeName(dir, `${shortName(t.path)}.ddoc`);
    await fs.writeText(path, JSON.stringify(tags.length ? { drift: 1, html, tags } : { drift: 1, html }));
    if (tags.length) setFileTagsState((ft) => ({ ...ft, [path]: tags }));
    await refresh();
    await openFile(path);
    toast('Made a doc. Your note is still there too.');
  }

  // ---- Printing ---------------------------------------------------------------------------------------------------
  /** A page's markdown as print (and slides) show it: heading links as words, embeds filled in, pictures inside. */
  const mdOut = async (md: string, path: string) => (isExt(path) ? mdToHtml(md) : inlinePictures(await mdPageHtml(md, path), dirName(path)));
  /** Zoom keys and Print in a PDF tab go to that tab's viewer (PdfView.tsx listens for `drift-pdf`). */
  const pdfAct = (act: number | 'print') => void window.dispatchEvent(new CustomEvent('drift-pdf', { detail: [curRef.current?.path, act] }));
  /** The open document with the boards and tables inside it filled in, for Word and for everything that goes by HTML. */
  const docFilled = async (path: string, saved: unknown) => { const j = docRefs.current[focusedRef.current]?.getJSON() ?? saved; return JSON.stringify(j ?? '').includes('"driftEmbed"') ? (await import('./lib/embedOut')).fillDocJson(j as never, outHost(path)) : j; };
  const docFilledHtml = async (path: string) => { const h = docRefs.current[focusedRef.current]?.getHTML() ?? ''; return h.includes('drift-embed') ? (await import('./lib/embedOut')).fillDocHtml(h, outHost(path)) : h; };
  async function startPrint() {
    const t = curRef.current;
    if (t?.path.startsWith(PDF_TAB)) return pdfAct('print');
    // A tab with no page behind it (Word view, Home, libraries) has nothing to print here.
    if (!t || t.kind === 'inbox' || !buffers.current.has(t.path)) return toast('Open a note or doc to print it.');
    await flush(t.path);
    const b = buffers.current.get(t.path)!;
    let html = '';
    if (b.kind === 'ddoc') html = await docFilledHtml(t.path);
    else if (b.kind === 'txt') html = `<pre class="txt">${escapeHtml(b.text)}</pre>`;
    else html = await mdOut(b.text, t.path);
    setOverlay({ type: 'print', job: { title: shortName(t.path), html, kind: b.kind as 'md' | 'txt' | 'ddoc', page: b.kind === 'ddoc' ? b.page ?? DEFAULT_PAGE : undefined } });
  }

  // ---- Search ---------------------------------------------------------------------------------------------------
  /** Pages by name, then by the words inside them. Reads each page once and keeps its text until it changes. */
  const lowText = useRef(new WeakMap<object, string>()); // each page's text in small letters, kept as long as the text is
  async function searchPages(q: string, stale: () => boolean): Promise<SearchHit[]> {
    const files = flatten(treeRef.current).filter((e) => !e.dir && !e.path.startsWith('.') && !e.path.split('/').includes(ATTACH) 
      && (!activeTag || (fileTags[e.path] ?? []).includes(activeTag)));
    const words = q.split(/\s+/).filter(Boolean);
    const named: SearchHit[] = [];
    const inside: SearchHit[] = [];
    const ft = s.fileText !== false && files.some((f) => /\.(pdf|docx|xlsx|pptx)$/i.test(f.path)) ? await import('./lib/fileText') : null;
    if (ft) void ft.readAll(files.filter((f) => ft.CAN.test(f.path)));
    // Pages not read yet are read together, 24 at a time, so the first search doesn't wait on them one by one.
    const unread = files.filter((f) => kindOf(f.path) && !buffers.current.has(f.path) && index.current.get(f.path)?.m !== (f.modified ?? 0));
    for (let i = 0; i < unread.length && !stale(); i += 24) await Promise.all(unread.slice(i, i + 24).map(async (f) => {
      try { const raw = await fs.readText(f.path); index.current.set(f.path, { m: f.modified ?? 0, text: kindOf(f.path) === 'ddoc' ? docText(raw) : raw }); } catch { index.current.set(f.path, { m: f.modified ?? 0, text: '' }); }
    }));
    for (const f of files) {
      const folder = dirName(f.path);
      if (words.every((w) => f.name.toLowerCase().includes(w))) { named.push({ path: f.path, name: f.name, folder }); continue; }
      if (!kindOf(f.path)) {
        // PDFs and Office files: whatever has been read of them so far.
        const text = ft?.CAN.test(f.path) ? ft.textOf(f) : null;
        if (text) { const low = text.toLowerCase(); if (words.every((w) => low.includes(w))) { const at = low.indexOf(words[0]), start = Math.max(0, at - 30); inside.push({ path: f.path, name: f.name, folder, snippet: ft!.whereIn(f.path, text, at) + (start ? '…' : '') + text.slice(start, at + 90).replace(/\s+/g, ' ') }); } }
        continue;
      }
      let entry = index.current.get(f.path);
      const live = buffers.current.get(f.path);
      if (live) entry = { m: 0, text: live.kind === 'ddoc' ? docText(JSON.stringify({ doc: live.doc })) : live.text };
      else if (!entry || entry.m !== (f.modified ?? 0)) {
        const raw = await fs.readText(f.path);
        entry = { m: f.modified ?? 0, text: kindOf(f.path) === 'ddoc' ? docText(raw) : raw };
        index.current.set(f.path, entry);
      }
      let low = lowText.current.get(entry);
      if (low === undefined) lowText.current.set(entry, (low = entry.text.toLowerCase()));
      if (words.every((w) => low.includes(w))) {
        const at = low.indexOf(words[0]);
        const start = Math.max(0, at - 30);
        inside.push({ path: f.path, name: f.name, folder, snippet: (start ? '…' : '') + entry.text.slice(start, at + 90).replace(/\s+/g, ' ') });
      }
    }
    return [...named, ...inside].slice(0, 80);
  }
  useEffect(() => {
    const q = query.trim().toLowerCase();
    if (!q && activeTag) {
      setHits(Object.entries(fileTags).filter(([, t]) => t.includes(activeTag))
        .map(([p]) => ({ path: p, name: baseName(p), folder: dirName(p) })).sort((a, b) => a.name.localeCompare(b.name)));
      return;
    }
    if (!q) { setHits([]); return; }
    let stale = false;
    const timer = setTimeout(async () => { const l = await searchPages(q, () => stale); if (!stale) setHits(l); }, 120);
    return () => { stale = true; clearTimeout(timer); };
  }, [query, tree, activeTag, fileTags]);

  // ---- Updates + plugins --------------------------------------------------------------------------------------------
  // "Update ready" in the top bar: looks by itself 30 s after start, then every 6 hours (Settings > About can switch it off).
  const [updReady, setUpdReady] = useState<string | null>(null);
  useEffect(() => {
    if (!isTauri || isIOS || s.updateAuto === false) return;
    const look = () => void checkForUpdates(getSettings().updateChannel ?? 'public').then((r) => setUpdReady(r.kind === 'ready' ? r.version : null));
    const t = window.setTimeout(look, 30_000), iv = window.setInterval(look, 6 * 3600_000);
    return () => { window.clearTimeout(t); window.clearInterval(iv); };
  }, [s.updateAuto, s.updateChannel]);
  async function runUpdateCheck() {
    toast('Checking for updates…');
    const r = await checkForUpdates(getSettings().updateChannel ?? 'public');
    setUpdReady(r.kind === 'ready' ? r.version : null);
    if (r.kind === 'dev') return toast('Updates work in the installed app.');
    if (r.kind === 'none') return toast("You're on the newest version.");
    if (r.kind === 'error') return toast(`Couldn't check for updates: ${r.message}`);
    const ok = await confirmBox(`Drift ${r.version} is ready`, r.notes || 'Install it now? Drift restarts in a few seconds. Your notes are not touched.', 'Install and restart');
    if (ok) { await flushAll(); await r.install(); }
  }

  const insertText = (t: string) => {
    const tab = curRef.current;
    if (tab?.kind === 'ddoc') docRefs.current[focusedRef.current]?.insertText(t);
    else mdRefs.current[focusedRef.current]?.insert(t);
  };
  const pluginCtx = (id: string): PluginContext => ({
    activeNote: () => { const t = curRef.current; return t && t.kind !== 'inbox' ? { path: t.path, text: buffers.current.get(t.path)?.text ?? '' } : null; },
    insertText,
    newNote: async (dir, name, t) => { const p = await freeName(dir, name); await fs.writeText(p, t); await refresh(); await openFile(p); },
    toast,
    config: getSettings().plugins[id]?.config ?? {},
  });
  const pluginCommands = BUILTIN_PLUGINS.flatMap((p) =>
    p.status === 'ready' && (p.id === 'stamp' || s.plugins[p.id]?.enabled) ? (p.commands ?? []).map((c) => ({ ...c, pluginId: p.id })) : []);
  async function runPlugin(pluginId: string, fn: (ctx: PluginContext) => void | Promise<void>) {
    try { await fn(pluginCtx(pluginId)); } catch (e) { toast(String((e as Error).message ?? e)); }
  }

  // ---- Edit menu actions (work in notes, text files and docs) --------------------------------------------------------
  function docEd() { return docRefs.current[focusedRef.current]?.editor() ?? null; }
  async function editAction(a: 'undo' | 'redo' | 'cut' | 'copy' | 'paste' | 'pastePlain' | 'selectAll' | 'find') {
    const t = curRef.current;
    if (!t || t.kind === 'inbox') return;
    if (t.kind === 'ddoc') {
      const e = docEd();
      if (!e) return;
      const sel = e.state.doc.textBetween(e.state.selection.from, e.state.selection.to, '\n');
      if (a === 'undo') e.chain().focus().undo().run();
      else if (a === 'redo') e.chain().focus().redo().run();
      else if (a === 'selectAll') e.chain().focus().selectAll().run();
      else if (a === 'copy' || a === 'cut') { await navigator.clipboard.writeText(sel); if (a === 'cut') e.chain().focus().deleteSelection().run(); }
      else if (a === 'paste' || a === 'pastePlain') { try { e.chain().focus().insertContent(await navigator.clipboard.readText()).run(); } catch { toast('Press Ctrl+V to paste.'); } }
      else if (a === 'find') docRefs.current[focusedRef.current]?.find();
      return;
    }
    const m = mdRefs.current[focusedRef.current];
    if (!m) return;
    if (a === 'undo') m.undo();
    else if (a === 'redo') m.redo();
    else if (a === 'selectAll') m.selectAll();
    else if (a === 'find') m.find();
    else if (a === 'copy' || a === 'cut') { await navigator.clipboard.writeText(m.selectedText()); if (a === 'cut') m.replaceSelection(''); }
    else { try { m.replaceSelection(await navigator.clipboard.readText()); } catch { toast('Press Ctrl+V to paste.'); } }
  }
  function insertThing(what: 'picture' | 'link' | 'table' | 'line' | 'code' | 'date' | 'checklist' | 'quote') {
    const t = curRef.current;
    if (!t || t.kind === 'inbox') return;
    const pi = focusedRef.current;
    if (t.kind === 'ddoc') {
      const e = docEd();
      if (!e) return;
      if (what === 'picture') void pickImageFile().then((f) => f && addImageToDoc(pi, f));
      else if (what === 'link') void insertLinkHere();
      else if (what === 'line') e.chain().focus().setHorizontalRule().run();
      else if (what === 'code') e.chain().focus().toggleCodeBlock().run();
      else if (what === 'date') e.chain().focus().insertContent(new Date().toLocaleString()).run();
      else if (what === 'table') e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
      else if (what === 'checklist') toast('Checklists are for notes for now.');
      else if (what === 'quote') e.chain().focus().toggleBlockquote().run();
      return;
    }
    const m = mdRefs.current[pi];
    if (!m) return;
    if (what === 'picture') void pickImageFile().then((f) => f && addImageToNote(pi, f));
    else if (what === 'link') void insertLinkHere();
    else if (what === 'table') m.insert('\n| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n|  |  |  |\n');
    else if (what === 'line') m.insert('\n---\n');
    else if (what === 'code') m.wrap('\n```\n', '\n```\n');
    else if (what === 'date') m.insert(new Date().toLocaleString());
    else if (what === 'checklist') m.linePrefix('- [ ] ');
    else if (what === 'quote') m.linePrefix('> ');
  }
  /** Clean up text (Ctrl+Alt+C): the selection, or the whole note/doc when nothing is selected. */
  function cleanUpText() {
    const t = curRef.current;
    if (!t || !['md', 'txt', 'ddoc'].includes(t.kind)) return;
    if (t.kind === 'ddoc') {
      const e = docEd();
      if (!e) return;
      const all = e.state.selection.empty;
      let c = e.chain().focus();
      if (all) c = c.selectAll();
      // Odd fonts, sizes, colors and highlights go; bold, italic, links, headings and lists stay.
      c.unsetFontFamily().unsetColor().unsetHighlight().unsetMark('textStyle', { extendEmptyMarkRange: true }).run();
      const { from, to } = all ? { from: 0, to: e.state.doc.content.size } : e.state.selection;
      const tr = e.state.tr;
      e.state.doc.nodesBetween(from, to, (node, pos) => {
        if (!node.isText || !node.text) return;
        const fixed = node.text.replace(/[\u00A0\u2007\u202F]/g, ' ').replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, '').replace(/ {2,}/g, ' ');
        if (fixed !== node.text) tr.replaceWith(tr.mapping.map(pos), tr.mapping.map(pos + node.nodeSize), e.schema.text(fixed || ' ', node.marks));
      });
      if (tr.docChanged) e.view.dispatch(tr);
      toast(all ? 'Cleaned up the whole doc.' : 'Cleaned up the selection.');
      return;
    }
    const m = mdRefs.current[focusedRef.current];
    if (!m) return;
    const sel = m.selectedText();
    if (!sel) m.selectAll();
    void import('./lib/cleanup').then(({ cleanText }) => {
      m.replaceSelection(cleanText(sel || m.getText()));
      toast(sel ? 'Cleaned up the selection.' : 'Cleaned up the whole note.');
    });
  }
  async function pastePlain() {
    let text = '';
    try { text = await navigator.clipboard.readText(); } catch { return toast('Press Ctrl+V to paste.'); }
    const { cleanText } = await import('./lib/cleanup');
    const t = curRef.current;
    if (t?.kind === 'ddoc') docEd()?.chain().focus().insertContent({ type: 'text', text: cleanText(text) }).run();
    else mdRefs.current[focusedRef.current]?.replaceSelection(cleanText(text));
  }
  function formatThing(what: 'bold' | 'italic' | 'underline' | 'strike' | 'h1' | 'h2' | 'h3' | 'normal' | 'bullet' | 'number' | 'clear') {
    const t = curRef.current;
    if (!t || t.kind === 'inbox' || t.kind === 'txt') return;
    if (t.kind === 'ddoc') {
      const c = docEd()?.chain().focus();
      if (!c) return;
      ({
        bold: () => c.toggleBold(), italic: () => c.toggleItalic(), underline: () => c.toggleUnderline(), strike: () => c.toggleStrike(),
        h1: () => c.setHeading({ level: 1 }), h2: () => c.setHeading({ level: 2 }), h3: () => c.setHeading({ level: 3 }), normal: () => c.setParagraph(),
        bullet: () => c.toggleBulletList(), number: () => c.toggleOrderedList(), clear: () => c.unsetAllMarks().clearNodes(),
      })[what]().run();
      return;
    }
    const m = mdRefs.current[focusedRef.current];
    if (!m) return;
    ({
      bold: () => m.wrap('**'), italic: () => m.wrap('*'), underline: () => m.wrap('<u>', '</u>'), strike: () => m.wrap('~~'),
      h1: () => m.linePrefix('# '), h2: () => m.linePrefix('## '), h3: () => m.linePrefix('### '), normal: () => m.linePrefix(''),
      bullet: () => m.linePrefix('- '), number: () => m.linePrefix('1. '), clear: () => toast('In notes, delete the ** or other marks around the text.'),
    })[what]();
  }
  async function openWelcome() {
    const path = 'Notes/Welcome to Drift.md';
    if (!(await fs.exists(path))) { await fs.writeText(path, WELCOME); await refresh(); }
    await openFile(path);
  }

  // ---- Commands + shortcuts -----------------------------------------------------------------------------------------
  /** Merge and split pages (src/ui/Composer.tsx, loaded when used; `composer` setting). */
  const composer = (what: 'merge' | 'split', p = curRef.current?.path ?? '') => void import('./ui/Composer').then((m) => m.run(what, p, {
    d: deepApi, ser: serialize, flush, swap: restoreVersion, live: sessions.current, ix: linkIndex,
    store: tagStoreRef, setTags: setTagsFor, refresh,
    // Merging a page that has a drawing around it: the drawing stays, as a board of its own.
    trash: async (p: string, ask: boolean) => {
      if (edges.has(p)) { const a = edgeFile(p), n = await freeName(dirName(p), `${stem(p)} board.excalidraw`); await flush(a); await fs.rename(a, n); buffers.current.delete(a); edges.delete(p); spaceApp.current?.renamed(a, n); }
      return trash(p, ask);
    }, scan: scanTags, open: openFile,
  }));
  /** The right-click items for Merge / Split: off for a page shared live (its text comes from the room). */
  const compItem = (label: string, icon: React.ReactNode, what: 'merge' | 'split', p: string, sh = sessions.current.has(p)): MenuEntry => ({ label, icon, hint: sh ? 'Shared live' : undefined, disabled: sh, run: () => composer(what, p) });
  const md = () => mdRefs.current[focusedRef.current];
  const isMd = cur?.kind === 'md';
  const isText = cur?.kind === 'md' || cur?.kind === 'txt';
  const hasDoc = !!cur && cur.kind !== 'inbox' && cur.kind !== 'graph' && cur.kind !== 'library' && cur.kind !== 'home';
  const local = !!cur && cur.kind !== 'inbox' && cur.kind !== 'library' && cur.kind !== 'home' && !isExt(cur.path);
  /** Read aloud: 'page' = the open page, 'sel' = the picked text (else the page), 'here' = from the cursor on, { line } / { pos } =
   *  the section under a heading (pages / docs), 'toggle' = pause / play what is reading, else start like 'sel'.
   *  Pages (.md, without the symbols), text files and docs. The work is in the lazy src/readaloud/start.ts. */
  // Turning Read aloud off in Settings stops anything that is playing (the engine is only imported if it was used).
  useEffect(() => { if (!s.readAloud && readBar) void import('./readaloud/engine').then(m => m.stop()); }, [s.readAloud]);
  async function readAloud(how: 'page' | 'sel' | 'toggle' | 'here' | { line: number } | { pos: number }) {
    if (!getSettings().readAloud) { toast('Read aloud is off. Turn it on in Settings > Editor.'); setOverlay({ type: 'settings', tab: 'editor' }); return; }
    const m = await import('./readaloud/engine');
    const t = curRef.current, pi = focusedRef.current;
    if (how === 'toggle' && m.active()) return m.toggle();
    if (how === 'page' && m.active() && m.getState().whole && m.getState().path === t?.path) return m.toggle();
    if (!t || (t.kind !== 'md' && t.kind !== 'txt' && t.kind !== 'ddoc')) { toast('Open a page, a doc or a text file to read it aloud.'); return; }
    const go = await import('./readaloud/start');
    const w = { name: shortName(t.path), path: t.path }, as = how === 'toggle' ? 'sel' : how;
    setReadBar(true);
    if (t.kind === 'ddoc') {
      const e = docRefs.current[pi]?.editor();
      if (e && !e.isDestroyed) void go.readDoc(e, as, w);
      return;
    }
    const v = t.preview ? null : mdRefs.current[pi]?.view();
    if (v) void go.readCm(v, t.kind, as, w);
    else void go.readText(buffers.current.get(t.path)?.text ?? '', t.kind, as, w);
  }
  interface Cmd { id: string; title: string; keys?: string; when?: () => boolean; run(): void }
  const commands: Cmd[] = [
    { id: 'palette', title: 'Commands', keys: 'Ctrl+K', run: () => setOverlay({ type: 'palette', initial: '' }) },
    { id: 'search', title: 'Search notes', keys: 'Ctrl+Shift+F', run: () => { if (freshOn()) return setOverlay({ type: 'palette', initial: '' }); if (getSettings().sideFolded) setSettings({ sideFolded: false }); setTimeout(() => searchRef.current?.focus(), 150); } },
    { id: 'new', title: 'New page', keys: 'Ctrl+N', run: () => void newFile(dirFor('md'), 'md') },
    { id: 'newtxt', title: 'New text file (Notepad)', keys: 'Ctrl+T', run: () => void newFile(dirFor('txt'), 'txt') },
    { id: 'newdoc', title: 'New document', keys: 'Ctrl+Shift+D', run: () => void newFile(dirFor('ddoc'), 'ddoc') },
    { id: 'template', title: 'New document from a template (essay, APA, resume…)', keys: 'Ctrl+Alt+D', run: () => setOverlay({ type: 'templates', dir: dirFor('ddoc') }) },
    { id: 'open', title: 'Open a file…', keys: 'Ctrl+O', run: () => void openFromDisk() },
    { id: 'save', title: 'Save', keys: 'Ctrl+S', when: () => hasDoc, run: () => void saveNow() },
    { id: 'saveas', title: 'Save as…', keys: 'Ctrl+Shift+S', when: () => hasDoc, run: () => void saveAs() },
    { id: 'copy-out', title: 'Save a copy to your computer…', when: () => hasDoc, run: () => void saveCopyOut() },
    { id: 'print', title: 'Print…', keys: 'Ctrl+P', when: () => hasDoc || !!cur?.path.startsWith(PDF_TAB), run: () => void startPrint() },
    { id: 'quick', title: 'Quick note to Inbox', keys: 'Ctrl+Shift+N', run: () => setOverlay({ type: 'quick' }) },
    { id: 'journal', title: "Today's journal", keys: 'Ctrl+J', when: () => freshOn() && journalOn, run: () => void openDay(isoDay(new Date())) },
    { id: 'inbox', title: 'Show Inbox', keys: 'Ctrl+Shift+I', run: () => openInbox() },
    { id: 'folder', title: 'New folder', keys: 'Ctrl+Shift+M', run: () => void newFolder(folderParent()) },
    { id: 'newbase', title: 'New database (table / board of notes)', run: () => void newBase() },
    { id: 'import', title: 'Import notes from other apps…', run: () => setOverlay({ type: 'import' }) },
    { id: 'export', title: 'Export…', run: () => setOverlay({ type: 'export' }) },
    { id: 'link', title: 'Insert a link (website or note)', keys: 'Ctrl+Shift+K', when: () => isText || cur?.kind === 'ddoc', run: () => void insertLinkHere() },
    { id: 'notesfolder', title: 'Sync and notes folder settings', run: () => setOverlay({ type: 'settings', tab: 'sync' }) },
    { id: 'newtag', title: 'New tag', run: () => setOverlay({ type: 'tag', edit: null }) },
    { id: 'addtag', title: 'Add a tag to this note', keys: 'Ctrl+Shift+G', when: () => hasDoc, run: () => { const t = curRef.current; if (t) setOverlay({ type: 'tag', edit: null, thenAddTo: t.path }); } },
    { id: 'close', title: 'Close tab', keys: 'Ctrl+W', when: () => !!curRef.current, run: () => { const t = curRef.current; if (t) void closeTab(focusedRef.current, t.id); } },
    { id: 'reopen', title: 'Reopen closed tab', keys: 'Ctrl+Shift+T', run: reopenClosed },
    { id: 'nexttab', title: 'Next tab', keys: 'Ctrl+Tab', run: () => cycleTab(1) },
    { id: 'prevtab', title: 'Previous tab', keys: 'Ctrl+Shift+Tab', run: () => cycleTab(-1) },
    { id: 'split', title: 'Split right: a pane side by side (up to 4)', keys: 'Ctrl+Shift+\\', run: () => splitPane('row') },
    { id: 'splitdown', title: 'Split down: a pane stacked below (up to 4)', keys: 'Ctrl+Shift+-', run: () => splitPane('col') },
    { id: 'closepane', title: 'Close this pane (its tabs move next door)', keys: 'Ctrl+Shift+W', when: () => panesRef.current.length > 1, run: () => closePane() },
    { id: 'layout', title: 'Pane layout: side by side, stacked, grid', keys: 'Ctrl+Alt+L', when: () => panesRef.current.length > 1, run: () => cycleLayout() },
    { id: 'panelayouts', title: 'Pane layouts: thirds, quarters, big + small', when: () => !!getSettings().paneLayouts, run: () => setLayoutPick({ x: window.innerWidth / 2 - 186, y: 90 }) },
    { id: 'evenpanes', title: 'Make all panes the same size', when: () => panesRef.current.length > 1, run: () => setPtree((t) => PT.even(t)) },
    ...[1, 2, 3, 4].map((n) => ({ id: `pane${n}`, title: `Go to pane ${n}`, keys: `Ctrl+Shift+${n}`, when: () => panesRef.current.length >= n, run: () => focusPane(n - 1) })),
    { id: 'newspace', title: `New ${SETS()}`, keys: 'Ctrl+Alt+T', run: () => void newSpace() },
    { id: 'nextspace', title: `Next ${SETS()}`, keys: 'Ctrl+Alt+PageDown', when: () => spacesRef.current.length > 1, run: () => void switchSpace((spaceIdxRef.current + 1) % spacesRef.current.length) },
    { id: 'prevspace', title: `Previous ${SETS()}`, keys: 'Ctrl+Alt+PageUp', when: () => spacesRef.current.length > 1, run: () => void switchSpace((spaceIdxRef.current - 1 + spacesRef.current.length) % spacesRef.current.length) },
    { id: 'renamespace', title: `Rename this ${SETS()}`, run: () => void renameSpace() },
    { id: 'closespace', title: `Close this ${SETS()}`, when: () => spacesRef.current.length > 1, run: () => void closeSpace() },
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({ id: `space${n}`, title: `Go to ${SETS()} ${n}`, keys: `Ctrl+Alt+${n}`, when: () => spacesRef.current.length >= n, run: () => void switchSpace(n - 1) })),
    { id: 'otherpane', title: 'Next pane', keys: 'Ctrl+Alt+\\', when: () => panesRef.current.length > 1, run: () => focusPane((focusedRef.current + 1) % panesRef.current.length) },
    { id: 'focus', title: 'Focus mode: only the page, full screen (Esc leaves)', keys: 'F11', run: () => {
      const t = curRef.current;
      if (!getSettings().focusOn) { toast('Focus mode is off. Turn it on in Settings > Editor.'); setOverlay({ type: 'settings', tab: 'editor' }); return; }
      if (!t || !['md', 'txt', 'ddoc'].includes(t.kind)) { setFocusMode(false); toast('Open a note or doc first.'); return; }
      setFocusMode((f) => !f);
    } },
    { id: 'present', title: 'Present this page (slides)', when: () => getSettings().slidesOn !== false && curRef.current?.kind === 'md', run: () => {
      const t = curRef.current!; // Slides (src/views/Slides.tsx): the page as print draws it, cut at its --- lines
      void flush(t.path).then(() => import('./views/Slides')).then((m) => {
        const b = buffers.current.get(t.path);
        if (!b) { toast("Couldn't show this page as slides. Open it again and try once more."); return; }
        return m.present({ path: t.path, text: b.text, html: (md) => mdOut(md, t.path) });
      });
    } },
    { id: 'readaloud', title: 'Read aloud (play / pause)', keys: 'Ctrl+Shift+Space', when: () => !!getSettings().readAloud, run: () => void readAloud('toggle') },
    { id: 'readhere', title: 'Read from here', when: () => !!getSettings().readAloud && (isText || cur?.kind === 'ddoc'), run: () => void readAloud('here') },
    { id: 'copylink', title: COPY_LINK, when: linkOn, run: () => copyLink(curRef.current?.path ?? '') },
    { id: 'duplicate', title: 'Duplicate this page', when: () => !!curRef.current && !isExt(curRef.current.path) && !!kindOf(curRef.current.path), run: () => void duplicatePage(curRef.current!.path) },
    { id: 'lock', title: 'Lock / unlock this page', when: () => curRef.current?.kind === 'md' && !isExt(curRef.current.path), run: () => { const t = curRef.current!; lockPage(t.path, buffers.current.get(t.path)?.props.locked !== true); } },
    { id: 'links', title: 'Links: linked here, out, mentions', when: () => getSettings().linksPanel !== false, run: () => setSettings({ linksPanelOpen: !getSettings().linksPanelOpen }) },
    { id: 'history', title: VH, when: () => local, run: () => {
      const t = curRef.current;
      if (getSettings().historyOn === false) { toast('Version history is off. Turn it on in Settings > Editor.'); setOverlay({ type: 'settings', tab: 'editor' }); return; }
      if (!t || t.path.startsWith('::') || isExt(t.path) || !kindOf(t.path)) { toast('Open a page in your Drift folder first.'); return; }
      void flush(t.path).then(() => setOverlay({ type: 'history', path: t.path }));
    } },
    { id: 'merge', title: 'Merge this page into another', when: () => compOn() && isText, run: () => composer('merge') },
    { id: 'tonewpage', title: 'Move selection to a new page', when: () => compOn() && isMd, run: () => composer('split') },
    { id: 'outline', title: OUTLINE, when: () => canOutline(curRef.current?.kind), run: () => {
      const k = curRef.current?.kind, g = getSettings();
      if (canOutline(k)) setSettings(k === 'ddoc' ? { docOutline: !g.docOutline } : { pageOutlineOpen: !g.pageOutlineOpen });
    } },
    { id: 'boards', title: 'Boards: older whiteboard files', run: () => openLibrary('boards') },
    { id: 'graph', title: 'Galaxy view (how notes link)', keys: 'Ctrl+G', run: () => openGraph() },
    { id: 'allforms', title: 'Forms: see them all, make a new one', run: () => openLibrary('forms') },
    { id: 'newform', title: 'New form: questions, pages, answers saved as files', run: () => void newForm() },
    { id: 'newcanvas', title: 'New edgeless page: draw, mind map, storyboard, present', keys: 'Ctrl+Alt+K', run: () => void (freshOn() ? newEdge() : newCanvas()) },
    { id: 'grammar', title: 'Grammar: check my writing (score, suggestions, rewrite)', keys: 'Ctrl+Alt+G', run: () => {
      const g = getSettings();
      setSettings(g.grammarOn ? { grammarPanel: !g.grammarPanel } : { grammarOn: true, grammarPanel: true });
      if (!g.grammarOn) toast('Grammar on. Turn it off any time in Settings > Grammar.');
    } },
    { id: 'grammaroff', title: 'Grammar off', when: () => !!getSettings().grammarOn, run: () => { setSettings({ grammarOn: false, grammarPanel: false }); toast('Grammar off. Your dictionary stays in your folder.'); } },
    { id: 'rulers', title: 'Rulers on / off (docs: drag to set margins)', keys: 'Ctrl+Shift+R', run: () => setSettings({ rulers: !getSettings().rulers }) },
    { id: 'pages', title: 'Page view on / off (docs: show where pages end)', run: () => setSettings({ docPages: getSettings().docPages === false }) },
    { id: 'cleanup', title: 'Clean up text: fix pasted junk (selection, or everything)', keys: 'Ctrl+Alt+C', when: () => !!cur && ['md', 'txt', 'ddoc'].includes(cur.kind), run: cleanUpText },
    { id: 'pasteclean', title: 'Paste as clean text', keys: 'Ctrl+Shift+V', when: () => !!cur && ['md', 'txt', 'ddoc'].includes(cur.kind), run: () => void pastePlain() },
    { id: 'share', title: freshOn() ? 'Share this page' : 'Share this note (edit together live)…', when: () => !!cur && ['md', 'txt', 'ddoc'].includes(cur.kind), run: () => { const t = curRef.current; if (t) shareBox(t.path); } },
    { id: 'join', title: 'Join a shared note…', when: () => getSettings().sharing, run: () => setOverlay({ type: 'join' }) },
    { id: 'updraftlink', title: 'Updraft: link a meeting here…', when: () => updraftReady() && (cur?.kind === 'md' || cur?.kind === 'ddoc'), run: () => setOverlay({ type: 'updraft', mode: 'pick' }) },
    { id: 'fold', title: 'Hide / show the left menu', keys: 'Ctrl+\\', run: () => (layoutRef.current !== 'desktop' ? setDrawer((d) => !d) : setSettings({ sideFolded: !getSettings().sideFolded })) },
    { id: 'preview', title: 'Preview on / off', keys: 'Ctrl+E', when: () => isMd, run: () => { const t = curRef.current; if (t) setTabPreview(focusedRef.current, t.id, !t.preview); } },
    { id: 'makedoc', title: 'Make a doc from this note', keys: 'Ctrl+D', when: () => isText, run: () => void makeDoc() },
    { id: 'modes', title: 'Modes (Work / Personal) on / off', when: () => !freshOn(), run: () => { const on = getSettings().modesOn === false; setSettings({ modesOn: on, ...(on ? {} : { mode: null }) }); if (on) { toast('Modes on. Right-click a folder or note to put it in Work or Personal.'); } } },
    { id: 'switchmode', title: 'Switch mode (All, Work, Personal…)', keys: 'Ctrl+Alt+W', when: () => !freshOn() && getSettings().modesOn !== false, run: () => {
      const list = [null, ...modesRef.current.map((m) => m.id)];
      const next = list[(list.indexOf(getSettings().mode ?? null) + 1) % list.length];
      setSettings({ mode: next });
      toast(next ? `${modesRef.current.find((m) => m.id === next)?.name} mode` : 'All modes');
    } },
    { id: 'editmodes', title: 'Edit modes (names, colors, what goes where)…', when: () => !freshOn() && getSettings().modesOn !== false, run: () => setOverlay({ type: 'modes' }) },
    ...(freshOn() ? [
      ...[null, ...workspacesNow()].filter((w) => (w?.id ?? null) !== (getSettings().workspace ?? null)).map((w) => ({ id: `ws:${w?.id ?? ''}`, title: `Go to ${w?.name ?? (getSettings().notesName?.trim() || 'My notes')} (workspace)`, run: () => openWorkspace(w?.id ?? null) })),
      { id: 'newws', title: 'Create workspace', run: () => setOverlay({ type: 'ws', view: { at: 'new' } }) },
      { id: 'joinws', title: 'Join a workspace with an invite', run: () => setOverlay({ type: 'ws', view: { at: 'join' } }) },
      { id: 'importws', title: 'Import workspace (open a folder as one)', run: () => void importWs() },
      { id: 'addserver', title: 'Add a server for workspaces', run: () => setOverlay({ type: 'ws', view: { at: 'server' } }) },
      { id: 'wssettings', title: 'Workspace settings', run: () => setOverlay({ type: 'ws', view: { at: 'one', id: curWs()?.id ?? null } }) },
    ] : []),
    { id: 'docx', title: 'Export to Word (.docx)', keys: 'Ctrl+Shift+E', when: () => cur?.kind === 'ddoc', run: () => void exportDocxBeside() },
    { id: 'rename', title: 'Rename this note', keys: 'F2', when: () => local, run: () => { const t = curRef.current; if (t) setRenaming(t.path); } },
    { id: 'trash', title: 'Move this note to the Recycle Bin', when: () => local, run: () => { const t = curRef.current; if (t) void trash(t.path); } },
    { id: 'bold', title: 'Bold', keys: 'Ctrl+B', when: () => isMd, run: () => md()?.wrap('**') },
    { id: 'italic', title: 'Italic', keys: 'Ctrl+I', when: () => isMd, run: () => md()?.wrap('*') },
    { id: 'strike', title: 'Strikethrough', keys: 'Ctrl+Shift+X', when: () => isMd, run: () => md()?.wrap('~~') },
    { id: 'inlinecode', title: 'Inline code', keys: 'Ctrl+Alt+`', when: () => isMd, run: () => md()?.wrap('`') },
    { id: 'mdlink', title: 'Link', keys: 'Ctrl+L', when: () => isMd, run: () => md()?.wrap('[', '](https://)') },
    { id: 'h1', title: 'Heading 1', keys: 'Ctrl+1', when: () => isMd, run: () => md()?.linePrefix('# ') },
    { id: 'h2', title: 'Heading 2', keys: 'Ctrl+2', when: () => isMd, run: () => md()?.linePrefix('## ') },
    { id: 'h3', title: 'Heading 3', keys: 'Ctrl+3', when: () => isMd, run: () => md()?.linePrefix('### ') },
    { id: 'task', title: 'Checklist item', keys: 'Ctrl+Shift+C', when: () => isMd, run: () => md()?.linePrefix('- [ ] ') },
    { id: 'bullet', title: 'Bullet list', keys: 'Ctrl+Shift+8', when: () => isMd, run: () => md()?.linePrefix('- ') },
    { id: 'number', title: 'Numbered list', keys: 'Ctrl+Shift+7', when: () => isMd, run: () => md()?.linePrefix('1. ') },
    { id: 'quote', title: 'Quote', keys: 'Ctrl+Shift+Q', when: () => isMd, run: () => md()?.linePrefix('> ') },
    { id: 'find-in', title: 'Find and replace in this note', keys: 'Ctrl+F', when: () => false, run: () => {} },
    { id: 'bigger', title: 'Zoom in', keys: 'Ctrl+=', run: () => zoomBy(1) },
    { id: 'smaller', title: 'Zoom out', keys: 'Ctrl+-', run: () => zoomBy(-1) },
    { id: 'zoomreset', title: 'Reset zoom (docs: fit page width)', keys: 'Ctrl+0', run: () => zoomBy(0) },
    { id: 'undo', title: 'Undo', when: () => hasDoc, run: () => editAction('undo') },
    { id: 'redo', title: 'Redo', when: () => hasDoc, run: () => editAction('redo') },
    { id: 'find-all', title: 'Find in all notes', run: () => cmdRef.current.find((c) => c.id === 'search')?.run() },
    { id: 'theme', title: 'Switch light / dark', keys: 'Ctrl+Shift+L', run: () => void import('./lib/themes').then((m) => m.flipTheme()) },
    { id: 'settings', title: 'Settings', keys: 'Ctrl+,', run: () => setOverlay({ type: 'settings', tab: 'look' }) },
    { id: 'plugins', title: 'Plugins', run: () => setOverlay({ type: 'settings', tab: 'plugins' }) },
    { id: 'updates', title: 'Check for updates', run: () => void runUpdateCheck() },
    { id: 'keys', title: 'Keyboard shortcuts', keys: 'Ctrl+/', run: () => setOverlay({ type: 'keys' }) },
    { id: 'mdhelp', title: 'Markdown cheat sheet', run: () => setOverlay({ type: 'keys', tab: 'md' }) },
    { id: 'welcome', title: 'Welcome guide', run: () => void openWelcome() },
    { id: 'about', title: 'About Drift', run: () => setOverlay({ type: 'settings', tab: 'about' }) },
    { id: 'reveal', title: 'Show in File Explorer', when: () => local && isTauri, run: () => { const t = curRef.current; if (t) void revealInFolder(t.path); } },
  ];

  const cmdRef = useRef(commands);
  cmdRef.current = commands;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (presenting()) return;
      const parts: string[] = [];
      if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
      if (e.altKey) parts.push('Alt');
      if (e.shiftKey) parts.push('Shift');
      let k = e.key.length === 1 ? e.key.toUpperCase() : e.key;
      if (e.shiftKey && /^Digit\d$/.test(e.code)) k = e.code.slice(5);
      if (e.code === 'Backslash') k = '\\';
      if (e.code === 'Space') k = 'Space';
      if (k === '+') k = '=';
      if (k === '_') k = '-';
      if (k === '?') k = '/';
      if (k === '~') k = '`';
      const ctrlOnly = parts.length === 1 && parts[0] === 'Ctrl';
      if (ctrlOnly && (k === 'PageDown' || k === 'PageUp')) { e.preventDefault(); cycleTab(k === 'PageDown' ? 1 : -1); return; }
      parts.push(k);
      const combo = parts.join('+');
      if (!parts.includes('Ctrl') && k !== 'F2' && k !== 'F11') return;
      // On a board, its own keys go to the board.
      if (BOARD_KEYS.has(combo) && (e.target as HTMLElement | null)?.closest?.('.board .excalidraw')) return;
      const inDoc = curRef.current?.kind === 'ddoc';
      if (inDoc && ['Ctrl+B', 'Ctrl+I', 'Ctrl+U', 'Ctrl+E', 'Ctrl+L', 'Ctrl+Shift+X'].includes(combo)) return;
      const cmd = cmdRef.current.find((c) => c.keys?.toUpperCase() === combo.toUpperCase() && (!c.when || c.when()));
      if (!cmd) return;
      e.preventDefault();
      e.stopPropagation();
      cmd.run();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let off = () => {};
    void registerHotkeys([
      { keys: s.quickNoteHotkey, run: () => setOverlay({ type: 'quick' }) },
    ]).then((f) => (off = f));
    return () => off();
  }, [s.quickNoteHotkey]);

  // ---- Menus --------------------------------------------------------------------------------------------------------
  const I = { className: 'icon' };
  const run = (id: string) => () => cmdRef.current.find((c) => c.id === id)?.run();
  const can = (id: string) => { const c = cmdRef.current.find((x) => x.id === id); return !c?.when || c.when(); };
  function menuAt(el: HTMLElement, items: MenuEntry[]) {
    const r = el.getBoundingClientRect();
    openMenu({ clientX: r.left, clientY: r.bottom + 4, preventDefault() {}, stopPropagation() {} }, items);
  }
  const fileMenu = (el: HTMLElement) => menuAt(el, [
    ...(isTauri && !isIOS ? [{ label: 'Switch harbor… (open or start another notes folder)', icon: <Anchor {...I} />, run: () => setHarbors(true) }, 'sep' as const] : []),
    { label: 'New page', icon: <FilePlus2 {...I} />, hint: 'Ctrl+N', run: run('new') },
    { label: 'New text file', icon: <FileCode2 {...I} />, hint: 'Ctrl+T', run: run('newtxt') },
    { label: 'New document', icon: <FileType2 {...I} />, hint: 'Ctrl+Shift+D', run: run('newdoc') },
    { label: 'New from template…', icon: <LayoutTemplate {...I} />, hint: 'Ctrl+Alt+D', run: run('template') },
    { label: 'New folder', icon: <FolderPlus {...I} />, hint: 'Ctrl+Shift+M', run: run('folder') },
    { label: 'New canvas (draw, endless page)', icon: <PenTool {...I} />, hint: 'Ctrl+Alt+K', run: run('newcanvas') },
    { label: 'New database', icon: <Table {...I} />, run: run('newbase') },
    'sep',
    { label: 'Share this page…', icon: <Users {...I} />, disabled: !cur || !['md', 'txt', 'ddoc'].includes(cur.kind), run: run('share') },
    { label: fresh ? 'Join a workspace…' : 'Join a shared page…', icon: <LogIn {...I} />, run: run(fresh ? 'joinws' : 'join') },
    ...(linkOn() ? [{ label: COPY_LINK, icon: <LinkIcon {...I} />, run: run('copylink') }] : []),
    'sep',
    { label: 'Open from Google Drive or OneDrive…', icon: <Cloud {...I} />, run: run('cloudopen') },
    { label: 'Save to Google Drive or OneDrive', icon: <CloudUpload {...I} />, disabled: !cur || !['md', 'txt', 'ddoc'].includes(cur.kind), run: run('cloudsave') },
    { label: 'Import from other apps…', icon: <FolderInput {...I} />, run: run('import') },
    { label: 'Export…', icon: <Download {...I} />, run: run('export') },
    'sep',
    { label: 'Open…', icon: <FolderOpen {...I} />, hint: 'Ctrl+O', run: run('open') },
    { label: 'Reopen closed tab', icon: <RotateCcw {...I} />, hint: 'Ctrl+Shift+T', disabled: !closedTabs.current.length, run: run('reopen') },
    'sep',
    { label: 'Save', icon: <Save {...I} />, hint: 'Ctrl+S', disabled: !can('save'), run: run('save') },
    { label: 'Save as…', icon: <Save {...I} />, hint: 'Ctrl+Shift+S', disabled: !can('saveas'), run: run('saveas') },
    { label: 'Save as another type (Word, PDF, text, .odt, .rtf…)…', icon: <FileDown {...I} />, disabled: !cur || !['md', 'txt', 'ddoc'].includes(cur.kind), run: run('export') },
    { label: cur?.kind === 'ddoc' ? 'Save a copy as Word…' : 'Save a copy to your computer…', icon: <Download {...I} />, disabled: !can('copy-out'), run: run('copy-out') },
    ...(cur?.kind === 'ddoc' ? [{ label: 'Export to Word next to the doc', icon: <FileType2 {...I} />, hint: 'Ctrl+Shift+E', run: run('docx') }] : []),
    'sep',
    { label: 'Print…', icon: <Printer {...I} />, hint: 'Ctrl+P', disabled: !can('print'), run: run('print') },
    'sep',
    { label: 'Close tab', icon: <X {...I} />, hint: 'Ctrl+W', disabled: !cur, run: run('close') },
    { label: 'Settings', icon: <Gear {...I} />, hint: 'Ctrl+,', run: run('settings') },
  ]);
  const notDoc = !cur || cur.kind === 'inbox' || cur.kind === 'graph' || cur.kind === 'library' || cur.kind === 'home' || cur.kind === 'base' || cur.kind === 'canvas' || cur.kind === 'form';
  const editMenu = (el: HTMLElement) => menuAt(el, [
    { label: 'Undo', icon: <Undo2 {...I} />, hint: 'Ctrl+Z', disabled: notDoc, run: () => void editAction('undo') },
    { label: 'Redo', icon: <Redo2 {...I} />, hint: 'Ctrl+Y', disabled: notDoc, run: () => void editAction('redo') },
    'sep',
    { label: 'Cut', icon: <Scissors {...I} />, hint: 'Ctrl+X', disabled: notDoc, run: () => void editAction('cut') },
    { label: 'Copy', icon: <Copy {...I} />, hint: 'Ctrl+C', disabled: notDoc, run: () => void editAction('copy') },
    { label: 'Paste', icon: <ClipboardPaste {...I} />, hint: 'Ctrl+V', disabled: notDoc, run: () => void editAction('paste') },
    { label: 'Paste as clean text', icon: <ClipboardPaste {...I} />, hint: 'Ctrl+Shift+V', disabled: notDoc, run: () => void pastePlain() },
    { label: 'Select all', icon: <TextSelect {...I} />, hint: 'Ctrl+A', disabled: notDoc, run: () => void editAction('selectAll') },
    'sep',
    { label: 'Find in this note', icon: <Search {...I} />, hint: 'Ctrl+F', disabled: notDoc, run: () => void editAction('find') },
    { label: 'Find and replace', icon: <Replace {...I} />, hint: 'Ctrl+H', disabled: notDoc, run: () => (cur?.kind === 'ddoc' ? docRefs.current[focusedRef.current]?.find(true) : void editAction('find')) },
    { label: 'Find in all notes', icon: <Search {...I} />, hint: 'Ctrl+Shift+F', run: run('search') },
  ]); // Add a tag is in the Tags menu and Date and time in Insert, so they are not repeated here.
  // Tools at the bottom of the old left menu.
  const tools = [
    { id: 'whiteboard', name: 'Whiteboard', icon: <PenTool {...I} />, run: run('boards') },
    ...(s.grammarOn ? [{ id: 'grammar', name: 'Grammar', icon: <SpellCheck {...I} />, run: run('grammar') }] : []),
    ...(s.focusOn ? [{ id: 'focus', name: 'Focus mode', icon: <Maximize2 {...I} />, run: run('focus') }] : []),
  ];
  const insertMenu = (el: HTMLElement) => menuAt(el, [
    { label: 'Picture…', icon: <ImagePlus {...I} />, disabled: notDoc || cur?.kind === 'txt', run: () => insertThing('picture') },
    { label: 'Audio clip…', icon: <AudioLines {...I} />, disabled: notDoc || cur?.kind === 'txt', run: () => void pickAudio() },
    { label: 'Board', icon: <PenTool {...I} />, disabled: !cur || !['md', 'ddoc'].includes(cur.kind), run: () => void insertHere('board') },
    { label: 'Table of pages', icon: <Table {...I} />, disabled: !cur || !['md', 'ddoc'].includes(cur.kind), run: () => void insertHere('base') },
    { label: 'Link to a note or website…', icon: <Link2 {...I} />, hint: 'Ctrl+Shift+K', disabled: notDoc || cur?.kind === 'txt', run: () => insertThing('link') },
    { label: 'Table', icon: <Table {...I} />, disabled: notDoc || cur?.kind === 'txt', run: () => insertThing('table') },
    { label: 'Checklist item', icon: <CheckSquare {...I} />, hint: 'Ctrl+Shift+C', disabled: cur?.kind !== 'md', run: () => insertThing('checklist') },
    { label: 'Quote', icon: <Quote {...I} />, disabled: notDoc || cur?.kind === 'txt', run: () => insertThing('quote') },
    { label: 'Code block', icon: <SquareCode {...I} />, disabled: notDoc || cur?.kind === 'txt', run: () => insertThing('code') },
    { label: 'Line', icon: <Minus {...I} />, disabled: notDoc || cur?.kind === 'txt', run: () => insertThing('line') },
    { label: 'Table of contents', icon: <List {...I} />, disabled: cur?.kind !== 'ddoc', run: () => docRefs.current[focusedRef.current]?.insert('toc') },
    { label: 'Footnote', icon: <ListOrdered {...I} />, disabled: cur?.kind !== 'ddoc', run: () => docRefs.current[focusedRef.current]?.insert('footnote') },
    { label: 'Two columns', icon: <Columns2 {...I} />, disabled: cur?.kind !== 'ddoc', run: () => docRefs.current[focusedRef.current]?.insert('cols2') },
    { label: 'Three columns', icon: <Columns3 {...I} />, disabled: cur?.kind !== 'ddoc', run: () => docRefs.current[focusedRef.current]?.insert('cols3') },
    { label: 'Back to one column', icon: <Rows2 {...I} />, disabled: cur?.kind !== 'ddoc', run: () => docRefs.current[focusedRef.current]?.insert('cols1') },
    { label: 'Date and time', icon: <Clock {...I} />, disabled: notDoc, run: () => insertThing('date') },
    'sep',
    { label: 'An email (Gmail or Outlook)…', icon: <MailIcon {...I} />, disabled: !cur || !['md', 'ddoc'].includes(cur.kind), run: run('mailin') },
    { label: "Today's calendar", icon: <CalendarDays {...I} />, disabled: notDoc, run: run('agenda') },
    { label: 'Make a calendar event from this note…', icon: <CalendarPlus {...I} />, disabled: notDoc, run: run('event') },
  ]);
  const fmtOff = notDoc || cur?.kind === 'txt';
  const formatMenu = (el: HTMLElement) => menuAt(el, [
    { label: 'Bold', icon: <Bold {...I} />, hint: 'Ctrl+B', disabled: fmtOff, run: () => formatThing('bold') },
    { label: 'Italic', icon: <Italic {...I} />, hint: 'Ctrl+I', disabled: fmtOff, run: () => formatThing('italic') },
    { label: 'Underline', icon: <Underline {...I} />, hint: 'Ctrl+U', disabled: fmtOff, run: () => formatThing('underline') },
    { label: 'Strikethrough', icon: <Strikethrough {...I} />, hint: 'Ctrl+Shift+X', disabled: fmtOff, run: () => formatThing('strike') },
    'sep',
    { label: 'Normal text', icon: <Pilcrow {...I} />, disabled: fmtOff, run: () => formatThing('normal') },
    { label: 'Heading 1', icon: <Heading1 {...I} />, hint: 'Ctrl+1', disabled: fmtOff, run: () => formatThing('h1') },
    { label: 'Heading 2', icon: <Heading2 {...I} />, hint: 'Ctrl+2', disabled: fmtOff, run: () => formatThing('h2') },
    { label: 'Heading 3', icon: <Heading3 {...I} />, hint: 'Ctrl+3', disabled: fmtOff, run: () => formatThing('h3') },
    'sep',
    { label: 'Bullet list', icon: <List {...I} />, disabled: fmtOff, run: () => formatThing('bullet') },
    { label: 'Numbered list', icon: <ListOrdered {...I} />, disabled: fmtOff, run: () => formatThing('number') },
    'sep',
    { label: 'Clean up text (selection or all)', icon: <Eraser {...I} />, hint: 'Ctrl+Alt+C', disabled: !cur || !['md', 'txt', 'ddoc'].includes(cur.kind), run: run('cleanup') },
    { label: 'Clear formatting', icon: <RemoveFormatting {...I} />, disabled: cur?.kind !== 'ddoc', run: () => formatThing('clear') },
    { label: cur?.kind === 'ddoc' ? 'Export to Word' : 'Make a doc from this note', icon: <Wand2 {...I} />, disabled: notDoc, run: () => (cur?.kind === 'ddoc' ? void exportDocxBeside() : void makeDoc()) },
  ]);
  /** Tags live up here now (the sidebar list is gone): pick one to see every note with it. */
  /** Toolbar menu: check or uncheck the buttons each toolbar shows. Stays open so several can be changed. */
  const toolbarMenu = async (el: HTMLElement, scope?: 'note' | 'doc'): Promise<void> => {
    const hidden = new Set(getSettings().tbHidden ?? []);
    const toggle = (k: string) => {
      const h = new Set(getSettings().tbHidden ?? []);
      if (h.has(k)) h.delete(k); else h.add(k);
      setSettings({ tbHidden: [...h] });
    };
    if (!scope) return menuAt(el, [
      { label: 'Note and text toolbar…', icon: <FileText {...I} />, run: () => setTimeout(() => toolbarMenu(el, 'note'), 0) },
      { label: 'Doc toolbar…', icon: <FileType2 {...I} style={{ color: 'var(--blue)' }} />, run: () => setTimeout(() => toolbarMenu(el, 'doc'), 0) },
      'sep',
      { label: 'Show every button again', icon: <RefreshCw {...I} />, disabled: !hidden.size, run: () => setSettings({ tbHidden: [] }) },
    ]);
    const { NOTE_TB, DOC_TB } = await import('./lib/toolbar');
    const list = scope === 'note' ? NOTE_TB : DOC_TB;
    menuAt(el, [
      ...list.map((it) => {
        const k = `${scope}:${it.key}`;
        return { label: it.label, icon: hidden.has(k) ? <span className="checkbox" /> : <Check {...I} style={{ color: 'var(--accent)' }} />, run: () => { toggle(k); setTimeout(() => toolbarMenu(el, scope), 0); } };
      }),
      'sep',
      { label: 'Back', icon: <ChevronRight {...I} style={{ transform: 'rotate(180deg)' }} />, run: () => setTimeout(() => toolbarMenu(el), 0) },
    ]);
  };
  const tagsMenu = (el: HTMLElement) => menuAt(el, [
    ...(activeTag ? [{ label: `Show all notes (stop showing #${activeTag})`, icon: <X {...I} />, run: () => setActiveTag(null) }, 'sep' as const] : []),
    ...tagList.map((t) => ({
      label: `#${t.name}`, icon: <TagIcon {...I} style={{ color: t.color }} />, hint: activeTag === t.name ? '✓' : String(t.count),
      run: () => { if (getSettings().sideFolded) setSettings({ sideFolded: false }); setActiveTag((a) => (a === t.name ? null : t.name)); },
    })),
    ...(tagList.length ? [] : [{ label: 'No tags yet', disabled: true }]),
    'sep',
    { label: 'Add a tag to this note', icon: <Plus {...I} />, hint: 'Ctrl+Shift+G', disabled: !can('addtag'), run: run('addtag') },
    { label: 'New tag…', icon: <TagIcon {...I} />, run: () => setOverlay({ type: 'tag', edit: null }) },
    { label: 'Rename, recolor or delete a tag…', icon: <Pencil {...I} />, disabled: !tagList.length, run: () => setTimeout(() => menuAt(el, tagList.map((t) => ({
      label: `#${t.name}`, icon: <TagIcon {...I} style={{ color: t.color }} />,
      run: () => setTimeout(() => { const r = el.getBoundingClientRect(); tagMenu({ clientX: r.left, clientY: r.bottom + 4, preventDefault() {}, stopPropagation() {} } as unknown as React.MouseEvent, t.name); }, 0),
    }))), 0) },
  ]);
  /** Home menu (the arrow next to Open): favorites, recent files, and a few quick starts. */
  const toggleFavorite = (path: string) => {
    const f = getSettings().favorites ?? [];
    setSettings({ favorites: f.includes(path) ? f.filter((x) => x !== path) : [...f, path] });
    toast(f.includes(path) ? 'Removed from favorites.' : freshOn() ? 'Added to favorites.' : 'Added to favorites (Home menu, next to Open).');
  };
  const homeMenu = (el: HTMLElement) => {
    const known = new Set(allPathsRef.current);
    const fav = (s.favorites ?? []).filter((p) => known.has(p));
    const rec = (s.recents ?? []).filter((p) => known.has(p) && !fav.includes(p)).slice(0, 10);
    const fileIcon = (p: string) => { const k = kindOf(p); return k === 'ddoc' ? <FileType2 {...I} /> : k === 'canvas' ? <PenTool {...I} /> : k === 'form' ? <ClipboardList {...I} /> : k === 'base' ? <Table {...I} /> : k === 'txt' ? <FileCode2 {...I} /> : <FileText {...I} />; };
    menuAt(el, [
      { label: 'Favorites', icon: <Star {...I} style={{ color: 'var(--yellow)' }} />, disabled: true },
      ...(fav.length ? fav.map((p) => ({ label: shortName(p), hint: dirName(p), icon: fileIcon(p), run: () => void openFile(p) }))
        : [{ label: 'Right-click a file and pick “Add to favorites”', disabled: true }]),
      'sep',
      { label: 'Recent', icon: <Clock {...I} />, disabled: true },
      ...(rec.length ? rec.map((p) => ({ label: shortName(p), hint: dirName(p), icon: fileIcon(p), run: () => void openFile(p) }))
        : [{ label: 'Nothing opened yet', disabled: true }]),
      'sep',
      ...(cur && !isExt(cur.path) && kindOf(cur.path) ? [{ label: fav.includes(cur.path) ? 'Remove this file from favorites' : 'Add this file to favorites', icon: <Star {...I} />, run: () => toggleFavorite(cur.path) }] : []),
      { label: 'Quick note', icon: <NotebookPen {...I} />, hint: 'Ctrl+Shift+N', run: () => setOverlay({ type: 'quick' }) },
      { label: 'Inbox', icon: <InboxIcon {...I} />, hint: 'Ctrl+Shift+I', run: run('inbox') },
      ...(rec.length ? [{ label: 'Clear the recent list', icon: <X {...I} />, run: () => setSettings({ recents: [] }) }] : []),
    ]);
  };
  /** Phone: one menu button instead of File/Edit/View… (each opens the full menu). */
  const phoneMenu = (el: HTMLElement) => menuAt(el, [
    { label: 'New page', icon: <FilePlus2 {...I} />, run: run('new') },
    { label: 'New document', icon: <FileType2 {...I} />, run: run('newdoc') },
    { label: 'New canvas (draw)', icon: <PenTool {...I} />, run: run('newcanvas') },
    { label: 'Quick note', icon: <NotebookPen {...I} />, run: () => setOverlay({ type: 'quick' }) },
    { label: 'Search notes', icon: <Search {...I} />, run: () => { setDrawer(true); setTimeout(() => searchRef.current?.focus(), 200); } },
    { label: 'Favorites and recent', icon: <Star {...I} />, run: () => setTimeout(() => homeMenu(el), 0) },
    'sep',
    ...([['File', fileMenu], ['Edit', editMenu], ['View', viewMenu], ['Apps', appsMenu], ['Insert', insertMenu], ['Format', formatMenu], ['Tags', tagsMenu], ['Help', helpMenu]] as const)
      .map(([label, fn]) => ({ label: `${label}…`, icon: <ChevronRight {...I} />, run: () => setTimeout(() => fn(el), 0) })),
    'sep',
    { label: 'Settings', icon: <Gear {...I} />, run: run('settings') },
  ]);
  const helpMenu = (el: HTMLElement) => menuAt(el, [
    { label: 'Keyboard shortcuts', icon: <Keyboard {...I} />, hint: 'Ctrl+/', run: run('keys') },
    { label: 'Welcome guide', icon: <BookOpen {...I} />, run: run('welcome') },
    { label: 'All commands', icon: <Search {...I} />, hint: 'Ctrl+K', run: run('palette') },
    'sep',
    { label: 'Open the notes folder', icon: <FolderOpen {...I} />, disabled: !isTauri, run: () => void revealInFolder('Notes') },
    { label: 'Check for updates', icon: <Download {...I} />, run: run('updates') },
    { label: 'Sync with the home server…', icon: <RefreshCw {...I} />, run: run('notesfolder') },
    { label: 'Copy app info (for a bug report)', icon: <LifeBuoy {...I} />, run: async () => { await navigator.clipboard.writeText(`Drift ${await appVersion()} · ${navigator.userAgent} · screen ${screen.width}x${screen.height} @${devicePixelRatio}x`); toast('Copied. Paste it in a Claude chat with what went wrong.'); } },
    'sep',
    { label: 'About Drift', icon: <Info {...I} />, run: run('about') },
    ...(fresh ? ['sep' as const, ...menuRows(el, ['File', 'Edit', 'View', 'Insert', 'Format'])] : []),
  ]);
  const sizeItems = (): MenuEntry[] => [...(['auto', 0.7, 0.8, 0.85, 0.9, 1, 1.1, 1.25, 1.5] as const).map((v) => ({
    label: v === 'auto' ? `Auto (${Math.round(autoScale() * 100)}% on this screen)` : `${Math.round(v * 100)}%`,
    icon: v === 'auto' ? <Monitor {...I} /> : undefined,
    hint: s.uiScale === v ? '✓' : undefined,
    run: () => setSettings({ uiScale: v }),
  })), 'sep' as const, { label: 'This screen is a… (Auto sizes for it)', disabled: true },
    ...SCREENS.map((x) => ({ label: x.label, icon: <Monitor {...I} />, hint: s.screenType === x.key ? '✓' : undefined, run: () => setSettings({ screenType: x.key, uiScale: 'auto' }) })),
    { label: 'Not sure (guess from the screen)', hint: !s.screenType ? '✓' : undefined, run: () => setSettings({ screenType: undefined, uiScale: 'auto' }) },
  ];
  const textItems = (): MenuEntry[] => [...TEXT_SIZES.map((x) => ({
    label: x.label, hint: (s.textSize ?? 1.15) === x.v ? '✓' : undefined, run: () => setSettings({ textSize: x.v }),
  })), 'sep' as const, { label: 'Words only. Bars and buttons stay the same size.', disabled: true }];
  /** Pane and layout items (View menu, the split button's right-click). */
  const paneItems = (): MenuEntry[] => {
    const n = panes.length;
    const lay = (l: PaneLayout, label: string, icon: React.ReactNode, need: number): MenuEntry =>
      ({ label, icon, disabled: n < need, hint: n >= need && currentLayout() === l ? '✓' : undefined, run: () => cycleLayout(l) });
    return [
      { label: 'Split right (side by side)', icon: <Columns2 {...I} />, hint: 'Ctrl+Shift+\\', disabled: n >= MAX_PANES, run: () => splitPane('row') },
      { label: 'Split down (stacked)', icon: <Rows2 {...I} />, hint: 'Ctrl+Shift+-', disabled: n >= MAX_PANES, run: () => splitPane('col') },
      { label: 'Close this pane', icon: <X {...I} />, hint: 'Ctrl+Shift+W', disabled: n < 2, run: () => closePane() },
      'sep',
      lay('row', 'Layout: side by side', <Columns2 {...I} />, 2),
      lay('col', 'Layout: stacked', <Rows2 {...I} />, 2),
      lay('grid', 'Layout: grid (3 or 4 panes)', <Grid2x2 {...I} />, 3),
      { label: 'Make all panes the same size', icon: <LayoutGrid {...I} />, disabled: n < 2, run: run('evenpanes') },
      { label: 'Next pane', hint: 'Ctrl+Alt+\\', disabled: n < 2, run: run('otherpane') },
    ];
  };
  const paneMenu = (el: HTMLElement) => (getSettings().paneLayouts ? openLayoutPicker(el) : menuAt(el, paneItems()));
  /** The workspace switcher in the title bar. */
  const spaceMenu = (el: HTMLElement) => menuAt(el, [
    ...spaces.map((sp, i): MenuEntry => ({
      label: sp.name, icon: <LayoutGrid {...I} />, hint: `${i === spaceIdx ? '✓  ' : ''}${i < 9 ? `Ctrl+Alt+${i + 1}` : ''}`,
      run: () => void switchSpace(i),
    })),
    'sep',
    { label: `New ${SETS()}`, icon: <Plus {...I} />, hint: 'Ctrl+Alt+T', run: () => void newSpace() },
    { label: `Rename this ${SETS()}…`, icon: <Pencil {...I} />, run: () => void renameSpace() },
    { label: 'Move it left', disabled: spaceIdx === 0, run: () => moveSpace(spaceIdx, -1) },
    { label: 'Move it right', disabled: spaceIdx === spaces.length - 1, run: () => moveSpace(spaceIdx, 1) },
    { label: `Close this ${SETS()}`, icon: <X {...I} />, disabled: spaces.length < 2, run: () => void closeSpace() },
    'sep',
    ...paneItems(),
  ]);
  const viewMenu = (el: HTMLElement) => menuAt(el, [
    { label: 'Zoom in', icon: <ZoomIn {...I} />, hint: 'Ctrl+=', run: () => zoomBy(1) },
    { label: 'Zoom out', icon: <ZoomOut {...I} />, hint: 'Ctrl+-', run: () => zoomBy(-1) },
    { label: cur?.kind === 'ddoc' ? 'Fit page width' : 'Reset zoom', icon: <Plus {...I} style={{ opacity: 0 }} />, hint: 'Ctrl+0', run: () => zoomBy(0) },
    { label: 'App size (TV / monitor)…', icon: <Monitor {...I} />, run: () => setTimeout(() => menuAt(el, sizeItems()), 0) },
    { label: 'Text size…', icon: <Type {...I} />, run: () => setTimeout(() => menuAt(el, textItems()), 0) },
    'sep',
    { label: 'Panes and layout…', icon: <Columns2 {...I} />, run: () => setTimeout(() => paneMenu(el), 0) },
    { label: `${fresh ? 'Tab sets' : 'Workspaces'} (${spaces[spaceIdx]?.name ?? 'Main'})…`, icon: <LayoutGrid {...I} />, run: () => setTimeout(() => spaceMenu(el), 0) },
    // Tidy top bar: Tags is here instead of being its own menu.
    ...(fresh ? [{ label: 'Tags…', icon: <TagIcon {...I} />, run: () => setTimeout(() => tagsMenu(el), 0) }] : []),
    { label: 'Toolbar buttons…', icon: <SlidersHorizontal {...I} />, run: () => setTimeout(() => toolbarMenu(el), 0) },
    { label: 'Hide / show the left menu', icon: <PanelLeft {...I} />, hint: 'Ctrl+\\', run: run('fold') },
    { label: focusMode ? 'Leave Focus mode' : 'Focus mode (just the page)', icon: <Maximize2 {...I} />, hint: 'F11', run: run('focus') },
    { label: `Layout: ${({ auto: 'Auto', desktop: 'Desktop', tablet: 'Tablet', phone: 'Phone' } as const)[s.layout ?? 'auto']} (${layout})…`, icon: <Monitor {...I} />, run: () => setTimeout(() => menuAt(el, (['auto', 'desktop', 'tablet', 'phone'] as const).map((l) => ({
      label: { auto: 'Auto (from the device)', desktop: 'Desktop', tablet: 'Tablet: touch, write with a pen', phone: 'Phone: one thing at a time' }[l],
      hint: (s.layout ?? 'auto') === l ? '✓' : undefined, run: () => setSettings({ layout: l }),
    }))), 0) },
    { label: s.rulers ? 'Hide rulers' : 'Show rulers (docs: drag to set margins)', icon: <Ruler {...I} />, hint: 'Ctrl+Shift+R', run: run('rulers') },
    { label: s.docPages !== false ? 'One endless page (docs)' : 'Page view (docs: show where pages end)', icon: <FileType2 {...I} />, run: run('pages') },
    { label: 'Preview', icon: <Eye {...I} />, hint: 'Ctrl+E', disabled: !can('preview'), run: run('preview') },
    { label: 'Outline', icon: <ListTree {...I} />, disabled: !canOutline(cur?.kind), run: run('outline') },
    { label: 'Version history…', icon: <HistoryIcon {...I} />, disabled: !local || !kindOf(cur?.path ?? ''), run: run('history') },
    { label: 'Links', icon: <LinkIcon {...I} />, disabled: s.linksPanel === false, run: run('links') },
    ...(s.slidesOn !== false ? [{ label: 'Present (slides)', icon: <Monitor {...I} />, disabled: cur?.kind !== 'md', run: run('present') }] : []),
    'sep',
    { label: 'Switch light / dark', icon: <SunMoon {...I} />, hint: 'Ctrl+Shift+L', run: run('theme') },
    'sep',
    { label: 'Markdown cheat sheet', icon: <BookOpen {...I} />, run: run('mdhelp') },
    { label: 'Keyboard shortcuts', icon: <Keyboard {...I} />, hint: 'Ctrl+/', run: run('keys') },
  ]);
  /** Apps: every tool built into Drift in one place. A ✓ means it's turned on; picking one that's off turns it on. */
  const appsMenu = (el: HTMLElement) => menuAt(el, [
    { label: 'Places', disabled: true },
    ...(homeShown() ? [{ label: 'Home', icon: <House {...I} />, run: () => openHome() }] : []),
    { label: 'Inbox', icon: <InboxIcon {...I} />, hint: 'Ctrl+Shift+I', run: run('inbox') },
    { label: 'Notebook library', icon: <LibraryBig {...I} />, run: () => openLibrary('notebooks') },
    { label: 'Docs library', icon: <FileType2 {...I} />, run: () => openLibrary('docs') },
    { label: 'Boards library', icon: <PenTool {...I} />, run: () => openLibrary('boards') },
    { label: 'Files library', icon: <FolderOpen {...I} />, run: () => openLibrary('files') },
    'sep',
    { label: 'Tools', disabled: true },
    { label: 'Quick note to Inbox', icon: <NotebookPen {...I} />, hint: 'Ctrl+Shift+N', run: run('quick') },
    { label: 'Grammar (check my writing)', icon: <SpellCheck {...I} />, hint: s.grammarOn ? '✓  Ctrl+Alt+G' : undefined, run: run('grammar') },
    ...(fresh ? [] : s.modesOn !== false ? [
      { label: 'Switch mode (All, Work, Personal)…', icon: <Layers {...I} />, hint: 'Ctrl+Alt+W', run: run('switchmode') },
      { label: 'Edit modes…', icon: <Layers {...I} />, run: run('editmodes') },
    ] : [{ label: 'Modes (Work / Personal): turn on', icon: <Layers {...I} />, run: run('modes') }]),
    'sep',
    { label: 'Make', disabled: true },
    { label: 'Document from a template', icon: <LayoutTemplate {...I} />, hint: 'Ctrl+Alt+D', run: run('template') },
    { label: fresh ? 'Edgeless page (draw, mind map, storyboard)' : 'Whiteboard (draw, sketch)', icon: fresh ? <Shapes {...I} /> : <PenTool {...I} />, hint: 'Ctrl+Alt+K', run: run('newcanvas') },
    { label: 'Database (table / board of notes)', icon: <Table {...I} />, run: run('newbase') },
    'sep',
    { label: 'Connect', disabled: true },
    { label: 'Updraft, Tagged, AI apps…', icon: <Puzzle {...I} />, run: run('plugins') },
    { label: 'Share this page live…', icon: <Users {...I} />, disabled: !can('share'), run: run('share') },
    { label: 'Import from other apps…', icon: <Upload {...I} />, run: run('import') },
  ]);

  /** New look: Tools in the left menu. Only tools: pages of every kind are in All docs, and making something new is the + button. */
  const toolsMenu = (el: HTMLElement) => menuAt(el, [
    { label: 'Grammar', icon: <SpellCheck {...I} />, hint: s.grammarOn ? '✓' : undefined, run: run('grammar') },
    { label: 'Forms', icon: <ClipboardList {...I} />, run: run('allforms') },
    { label: 'Galaxy (how notes link)', icon: <Orbit {...I} />, hint: 'Ctrl+G', run: run('graph') },
    'sep',
    { label: 'Connections (Updraft, Tagged, AI apps)', icon: <Puzzle {...I} />, run: run('plugins') },
  ]);

  /** "New … here" items, shared by every right-click menu. Inside Notes a folder is a section. */
  function newItems(dir: string): MenuEntry[] {
    const inNotes = dir === 'Notes' || dir.startsWith('Notes/');
    const folderLabel = !inNotes ? 'New folder here' : dir === 'Notes' ? 'Add a notebook' : dir.split('/').length === 2 ? 'Add a section' : 'Add a subsection';
    return [
      { label: inNotes ? 'New page here' : 'New note here', icon: <FilePlus2 {...I} />, hint: 'Ctrl+N', run: () => void newFile(dir, 'md') },
      { label: 'New text file here', icon: <FileCode2 {...I} />, run: () => void newFile(dir, 'txt') },
      { label: 'New document here', icon: <FileType2 {...I} />, run: () => void newFile(dir, 'ddoc') },
      fresh && !dir.startsWith('Files') ? { label: 'New edgeless page here', icon: <Shapes {...I} />, run: () => void newEdge(dir) } : { label: 'New whiteboard here', icon: <PenTool {...I} />, run: () => void newCanvas(dir) },
      { label: folderLabel, icon: <FolderPlus {...I} />, run: () => void (dir === 'Notes' ? newNotebook() : newFolder(dir)) },
    ];
  }
  /** Right-click on empty space (left menu, Home, libraries, the tab bar…): make something new, or jump somewhere. */
  function blankMenu(dir?: string): MenuEntry[] {
    const t = panes[focused]?.tabs.find((x) => x.id === panes[focused].active);
    const here = dir ?? (t?.kind === 'library' && t.path.startsWith(`${LIB_TAB}nb:`) ? t.path.slice(LIB_TAB.length + 3) : t?.kind === 'library' ? (DOCS_LIB.test(t.path) ? 'Docs' : t.path.endsWith('files') ? 'Files' : 'Notes') : currentDir());
    return [
      ...newItems(here),
      ...(here !== 'Notes' ? [{ label: 'Add a notebook', icon: <BookOpen {...I} />, run: () => void newNotebook() }] : []),
      'sep',
      ...(homeShown() ? [{ label: 'Home', icon: <House {...I} />, run: () => openHome() }] : []),
      { label: 'Notebook library', icon: <LibraryBig {...I} />, run: () => openLibrary('notebooks') },
      { label: 'Docs library', icon: <FileType2 {...I} />, run: () => openLibrary('docs') },
      { label: 'Boards library', icon: <PenTool {...I} />, run: () => openLibrary('boards') },
      { label: 'Files library', icon: <FolderOpen {...I} />, run: () => openLibrary('files') },
      'sep',
      { label: 'Settings', icon: <SlidersHorizontal {...I} />, hint: 'Ctrl+,', run: () => setOverlay({ type: 'settings', tab: 'look' }) },
    ];
  }
  blankMenuRef.current = blankMenu;

  function menuFor(e: Entry | null): MenuEntry[] {
    const dir = e ? (e.dir ? e.path : dirName(e.path)) : '';
    const items: MenuEntry[] = [];
    if (e && !e.dir) items.push(
      { label: 'Open', icon: <FolderOpen {...I} />, run: () => void openFile(e.path) },
      ...(kindOf(e.path) && homeShown() ? [{ label: getSettings().homePath === e.path ? 'Home page (use the dashboard again)' : 'Make this the home page', icon: <House {...I} />, run: () => { const was = getSettings().homePath === e.path; setSettings({ homePath: was ? '' : e.path, homeOn: true }); toast(was ? 'Home is the dashboard again.' : `${shortName(e.path)} is your home page now.`); } }] : []),
      { label: 'Open on the right (split)', icon: <Columns2 {...I} />, disabled: !kindOf(e.path), run: () => void openFile(e.path, { split: true }) },
    );
    items.push(...newItems(dir));
    if (e) {
      const main = SECTIONS.includes(e.path) || e.path === INBOX || isSpaceRoot(e.path);
      if (!e.dir) items.push({ label: 'Add a tag…', icon: <TagIcon {...I} />, run: () => setOverlay({ type: 'tag', edit: null, thenAddTo: e.path }) });
      items.push('sep',
        { label: 'Rename', icon: <Pencil {...I} />, hint: 'F2', disabled: main, run: () => setRenaming(e.path) },
        { label: 'Move to Inbox', icon: <InboxIcon {...I} />, disabled: main || dirName(e.path) === INBOX, run: () => void move(e.path, INBOX) },
        ...(!e.dir ? [{ label: `Move to ${homeOf(e.path)}`, icon: <FolderInput {...I} />, disabled: dirName(e.path) === homeOf(e.path), run: () => void move(e.path, homeOf(e.path)) }] : []),
        ...(!e.dir && kindOf(e.path) ? [{ label: (s.favorites ?? []).includes(e.path) ? 'Remove from favorites' : 'Add to favorites', icon: <Star {...I} />, run: () => toggleFavorite(e.path) }] : []),
        ...(fresh && !e.dir ? [{ label: 'Add to a collection…', icon: <Layers {...I} />, run: () => void collPick([e.path]) }] : []),
      ...(!e.dir && kindOf(e.path) && !main ? [{ label: 'Duplicate', icon: <Copy {...I} />, run: () => void duplicatePage(e.path) }] : []),
      ...(!e.dir && remindOn && /\.md$/i.test(e.path) && !isExt(e.path) && !homeRoot(e.path) ? [{ label: repeats?.some((r) => r.source === e.path) ? 'Change how it repeats…' : 'Repeat this page…', icon: <RotateCw {...I} />, run: () => setRepeatAsk(e.path) }] : []),
      { label: 'Copy path', icon: <Copy {...I} />, run: () => void navigator.clipboard.writeText(e.path) },
      ...(linkOn() && !e.dir && kindOf(e.path) ? [{ label: COPY_LINK, icon: <LinkIcon {...I} />, run: () => copyLink(e.path) }] : []),
        ...(!main ? modeItems([e.path]) : []),
      );
      if (isTauri) items.push({ label: 'Show in File Explorer', icon: <FolderOpen {...I} />, run: () => void revealInFolder(e.path) });
      if (!e.dir && (kindOf(e.path) === 'md' || kindOf(e.path) === 'txt')) items.push({ label: 'Make a doc from this', icon: <Wand2 {...I} />, run: async () => { await openFile(e.path); setTimeout(() => void makeDoc(), 60); } });
      if (compOn() && /\.(md|txt)$/i.test(e.path)) items.push(compItem('Merge into another page…', <ArrowRight {...I} />, 'merge', e.path));
      if (!main) items.push('sep', { label: 'Move to Recycle Bin', icon: <Trash2 {...I} />, danger: true, run: () => void trash(e.path) });
    }
    return items;
  }

  function tabMenu(ev: React.MouseEvent, pi: number, t: Tab) {
    const p = panes[pi];
    const idx = p.tabs.findIndex((x) => x.id === t.id);
    const items: MenuEntry[] = [
      { label: 'Close', icon: <X {...I} />, hint: 'Ctrl+W', run: () => void closeTab(pi, t.id) },
      { label: 'Close other tabs (keeps pinned)', disabled: p.tabs.length < 2, run: () => void closeTabs(pi, (x) => x.id === t.id || !!x.pinned) },
      { label: 'Close tabs to the right', disabled: idx === p.tabs.length - 1, run: () => void closeTabs(pi, (x, i) => i <= idx || !!x.pinned) },
      'sep',
      { label: t.pinned ? 'Unpin tab' : 'Pin tab', icon: t.pinned ? <PinOff {...I} /> : <Pin {...I} />, run: () => updateTab(pi, t.id, { pinned: !t.pinned }) },
      { label: 'Tab color…', icon: <PaletteIcon {...I} style={t.color ? { color: `var(--${t.color})` } : undefined} />, run: () => setTimeout(() => openMenu(
        { clientX: ev.clientX, clientY: ev.clientY, preventDefault() {}, stopPropagation() {} },
        [
          ...TAB_COLORS.map((c) => ({ label: c.name, hint: t.color === c.v ? '✓' : undefined, icon: <span className="colordot" style={{ background: `var(--${c.v})` }} />, run: () => updateTab(pi, t.id, { color: c.v }) })),
          'sep' as const,
          { label: 'No color', disabled: !t.color, icon: <X {...I} />, run: () => updateTab(pi, t.id, { color: undefined }) },
        ]), 0) },
      'sep',
      ...panes.map((_, k): MenuEntry | null => (k === pi ? null : { label: `Move to pane ${k + 1}`, icon: <Columns2 {...I} />, run: () => moveTab(pi, t.id, k) })).filter((x): x is MenuEntry => !!x),
      ...(panes.length < MAX_PANES ? [{ label: 'Move to a new pane (split right)', icon: <Columns2 {...I} />, disabled: p.tabs.length < 2, run: () => moveTab(pi, t.id, panes.length) },
        ...(t.kind !== 'ddoc' && t.kind !== 'inbox' ? [{ label: 'Open in a new pane too', icon: <Columns2 {...I} />, run: () => { setFocused(pi); focusedRef.current = pi; activate(pi, t.id); setTimeout(() => splitPane('row'), 0); } }] : [])] : []),
    ];
    if (t.kind !== 'inbox') items.push('sep',
      { label: 'Save', icon: <Save {...I} />, run: () => { activate(pi, t.id); setTimeout(() => void saveNow(), 0); } },
      { label: 'Print…', icon: <Printer {...I} />, run: () => { activate(pi, t.id); setTimeout(() => void startPrint(), 30); } },
      { label: 'Copy path', icon: <Copy {...I} />, run: () => void navigator.clipboard.writeText(isExt(t.path) ? t.path.slice(EXT.length) : t.path) },
    );
    if (t.kind !== 'inbox' && !isExt(t.path) && isTauri) items.push({ label: 'Show in File Explorer', icon: <FolderOpen {...I} />, run: () => void revealInFolder(t.path) });
    openMenu(ev, items);
  }

  /** Read aloud: the heading right-clicked in the editor, if any ({ line } in a page, { pos } in a doc). */
  function headingUnder(ev: React.MouseEvent): { line: number } | { pos: number } | null {
    const pi = focusedRef.current, at = { x: ev.clientX, y: ev.clientY };
    try {
      if (cur?.kind === 'md') {
        const v = cur.preview ? null : mdRefs.current[pi]?.view();
        const p = v?.posAtCoords(at);
        if (!v || p == null) return null;
        const line = v.state.doc.lineAt(p);
        return /^\s{0,3}#{1,6}\s+\S/.test(line.text) ? { line: line.number } : null;
      }
      if (cur?.kind === 'ddoc') {
        const e = docRefs.current[pi]?.editor();
        const p = e && !e.isDestroyed ? e.view.posAtCoords({ left: at.x, top: at.y }) : null;
        if (!e || !p) return null;
        const $p = e.state.doc.resolve(p.pos);
        return $p.parent.type.name === 'heading' && $p.depth > 0 ? { pos: $p.before() } : null;
      }
    } catch { /* not drawn there */ }
    return null;
  }

  function editorMenu(ev: React.MouseEvent) {
    const sel = window.getSelection()?.toString() ?? '';
    const items: MenuEntry[] = [
      // Right-click on a Grammar underline: its fixes come first (src/grammar/controller.ts, only there while Grammar is on).
      ...((window as unknown as { driftGrammarMenu?: (t: EventTarget) => MenuEntry[] }).driftGrammarMenu?.(ev.target) ?? []),
      { label: 'Cut', icon: <Scissors {...I} />, hint: 'Ctrl+X', disabled: !sel, run: () => document.execCommand('cut') },
      { label: 'Copy', icon: <Copy {...I} />, hint: 'Ctrl+C', disabled: !sel, run: () => document.execCommand('copy') },
      { label: 'Paste', icon: <ClipboardPaste {...I} />, hint: 'Ctrl+V', run: async () => insertText(await navigator.clipboard.readText()) },
    ];
    if (isMd) items.push('sep',
      { label: 'Bold', icon: <Bold {...I} />, hint: 'Ctrl+B', run: () => md()?.wrap('**') },
      { label: 'Italic', icon: <Italic {...I} />, hint: 'Ctrl+I', run: () => md()?.wrap('*') },
      { label: 'Link', icon: <Link2 {...I} />, hint: 'Ctrl+L', run: () => md()?.wrap('[', '](https://)') },
      { label: 'Checklist item', icon: <CheckSquare {...I} />, run: () => md()?.linePrefix('- [ ] ') },
    );
    items.push('sep',
      { label: 'Insert date and time', icon: <Clock {...I} />, run: () => insertText(new Date().toLocaleString()) },
      { label: 'Print…', icon: <Printer {...I} />, hint: 'Ctrl+P', run: () => void startPrint() },
    );
    if ((isText || cur?.kind === 'ddoc') && s.readAloud) {
      const head = headingUnder(ev);
      if (head) items.push({ label: 'Read this section', icon: <Volume2 {...I} />, run: () => void readAloud(head) });
      items.push({ label: sel.trim() ? 'Read aloud' : cur?.kind === 'ddoc' ? 'Read this doc aloud' : 'Read this page aloud', icon: <Volume2 {...I} />, hint: 'Ctrl+Shift+Space', run: () => void readAloud(sel.trim() ? 'sel' : 'page') });
    }
    if (isMd && sel && compOn()) items.push(compItem('Move to a new page…', <FilePlus2 {...I} />, 'split', cur.path));
    if (isText) items.push({ label: 'Make a doc from this', icon: <Wand2 {...I} />, hint: 'Ctrl+D', run: () => void makeDoc() });
    if (cur?.kind === 'ddoc') items.push({ label: 'Export to Word (.docx)', icon: <Download {...I} />, run: () => void exportDocxBeside() });
    if (pluginCommands.length) {
      items.push('sep');
      for (const c of pluginCommands) items.push({ label: c.title, icon: <Puzzle {...I} />, run: () => void runPlugin(c.pluginId, c.run) });
    }
    openMenu(ev, items);
  }

  // ---- Palette ----------------------------------------------------------------------------------------------------
  const paletteItems: PaletteItem[] = useMemo(() => {
    const notes = flatten(tree).filter((e) => !e.dir && kindOf(e.path)).map((e) => ({
      id: 'n:' + e.path, title: shortName(e.path), hint: dirName(e.path) || undefined, kind: 'note' as const, run: () => void openFile(e.path),
    }));
    const cmds = cmdRef.current.filter((c) => (!c.when || c.when()) && c.id !== 'find-in' && c.id !== 'palette').map((c) => ({ id: 'c:' + c.id, title: c.title, hint: c.keys, kind: 'command' as const, run: c.run }));
    const plug = pluginCommands.map((c) => ({ id: 'p:' + c.id, title: c.title, kind: 'command' as const, run: () => void runPlugin(c.pluginId, c.run) }));
    return [...notes, ...cmds, ...plug];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree, overlay, panes, focused]);

  // ---- New look (src/fresh) ---------------------------------------------------------------------------------------
  const findPages = useMemo(() => flatten(tree).filter((e) => !e.dir && !e.path.startsWith('.') && !e.path.split('/').some((x) => x === ATTACH || x.startsWith('.'))).map((e) => ({ path: e.path, modified: e.modified })), [tree]);
  const findCommands: FindCommand[] = useMemo(() => (fresh && overlay?.type === 'palette' ? [
    ...cmdRef.current.filter((c) => (!c.when || c.when()) && c.id !== 'find-in' && c.id !== 'palette').map((c) => ({ id: c.id, title: c.title, keys: c.keys, run: c.run })),
    ...pluginCommands.map((c) => ({ id: `p:${c.id}`, title: c.title, run: () => void runPlugin(c.pluginId, c.run) })),
  ] : []), [fresh, overlay, pluginCommands]);
  /** Every folder a page can go in (not Notes / Docs themselves). */
  const folderList = useMemo(() => flatten(tree).filter((e) => e.dir && !(journalOn && onlyDays(e)) && !isSpaceRoot(e.path) && !(e.path.startsWith('Docs/') && halfOf(e.path)) && !SECTIONS.includes(e.path) && e.path !== INBOX && e.path !== SPACES && !e.path.startsWith('.') && !e.path.split('/').some((x) => x === ATTACH || x.startsWith('.'))).map((e) => e.path), [tree, fresh, journalOn]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickFolders = () => folderList.filter((d) => !modeVisible || modeVisible(d));
  /** The folders used last, for putting a quick note away in one click. */
  const suggest = () => {
    const all = new Set(pickFolders().filter((d) => !isSpaceRoot(d)));
    const top = [...all].filter((d) => d.split('/').length === 2);
    return [...new Set([...(s.recents ?? []).map(dirName).map((d) => (d.startsWith('Docs/') ? halfOf(d) ?? d : d)).filter((d) => all.has(d)), ...top])].slice(0, 3);
  };
  async function makeNamed(name: string) {
    const clean = typedName(name);
    if (!clean) return;
    await newFile(dirFor('md'), 'md', clean);
    setRenaming(null);
    setTimeout(() => mdRefs.current[focusedRef.current]?.focus(), 60);
  }
  const inWords = (d: string) => workspaces.find((w) => w.home === d)?.name ?? baseName(d);
  /** The + button: the five things Drift makes, and where they will go. */
  const newMenu = (el: HTMLElement) => {
    const d = here();
    menuAt(el, [
      { label: d ? `In ${inWords(d)}` : 'Not in a folder', disabled: true },
      { label: 'Page', icon: <FilePlus2 {...I} />, hint: 'Ctrl+N', run: run('new') },
      { label: 'Edgeless page', icon: <Shapes {...I} />, hint: 'Ctrl+Alt+K', run: () => void newEdge() },
      { label: 'Document', icon: <FileType2 {...I} />, hint: 'Ctrl+Shift+D', run: run('newdoc') },
      { label: 'Table', icon: <Table {...I} />, run: run('newbase') },
      { label: 'Form', icon: <ClipboardList {...I} />, run: run('newform') },
      'sep',
      { label: 'Quick note', icon: <NotebookPen {...I} />, hint: 'Ctrl+Shift+N', run: run('quick') },
      { label: 'Folder', icon: <FolderPlus {...I} />, run: () => void newFolder(d || ws?.home || 'Notes') },
      { label: 'From a template…', icon: <Wand2 {...I} />, run: run('template') },
    ]);
  };
  /** The menus that used to fill the top bar: each is one row in the page's ··· menu and in Help. */
  const menuRows = (el: HTMLElement, names: string[]): MenuEntry[] => ([['File', fileMenu], ['Edit', editMenu], ['View', viewMenu], ['Insert', insertMenu], ['Format', formatMenu]] as const).filter(([label]) => names.includes(label))
    .map(([label, open]) => ({ label, icon: <ChevronRight {...I} />, run: () => setTimeout(() => open(el), 0) }));
  const formatPicked = (a: Act) => {
    const pi = focusedRef.current, t = curRef.current;
    if (t?.kind === 'md') {
      const m = mdRefs.current[pi];
      if (!m) return;
      ({ bold: () => m.wrap('**'), italic: () => m.wrap('*'), strike: () => m.wrap('~~'), mark: () => m.wrap('=='), h: () => m.linePrefix('## '), list: () => m.linePrefix('- '), task: () => m.linePrefix('- [ ] '), link: () => m.wrap('[', '](https://)') })[a]();
    } else if (t?.kind === 'ddoc') {
      const d = docRefs.current[pi], c = d?.editor()?.chain().focus();
      if (!d || !c) return;
      ({ bold: () => c.toggleBold().run(), italic: () => c.toggleItalic().run(), strike: () => c.toggleStrike().run(), mark: () => c.toggleHighlight({ color: '#F9E2AF' }).run(), h: () => c.toggleHeading({ level: 2 }).run(), list: () => c.toggleBulletList().run(), task: () => c.toggleTaskList().run(), link: () => d.addLink() })[a]();
    }
  };
  /** A table of pages, in its own tab or inside a page. */
  function baseView(at: string, b: Buffer, pi: number) {
    return (
      <BaseView config={b.doc as BaseConfig} rows={baseRows} defs={tagStore.props} folders={allFolders} tags={Object.keys(tagStore.tags)}
        tagColors={Object.fromEntries(Object.entries(tagStore.tags).map(([k, v]) => [k, v.color]))}
        onConfig={(c) => { b.doc = c; queueSave(at); bump(); }}
        onOpen={(path) => void openFile(path)}
        onSetProp={(path, k, v) => void setOneProp(path, k, v)}
        onSetProps={(path, patch) => void setPropsFor(path, { ...(buffers.current.get(path)?.props ?? fileProps[path] ?? {}), ...patch })}
        onDefs={(d) => void setPropDefs(d)}
        readBody={async (path) => splitFrontMatter(await fs.readText(path)).body}
        onNew={async (props, body) => {
          const cfg = b.doc as BaseConfig;
          const dir = cfg.folder || 'Notes';
          const path = await freeName(dir, 'Untitled.md');
          await fs.writeText(path, joinFrontMatter(null, cfg.tag ? [cfg.tag] : [], body ?? '', props));
          await refresh();
          void scanTags();
          await openFile(path, { pane: panes.length > 1 ? (pi === 0 ? 1 : 0) : pi });
          setRenaming(path);
        }} />
    );
  }
  /** Edgeless in this pane? A page open side by side is a board in one pane only: two boards on one drawing would save over each other. */
  const edgeIn = (t: Tab, pi: number) => fresh && t.kind === 'md' && isEdge(t.path) && !panes.slice(0, pi).some((p) => p.tabs.find((x) => x.id === p.active)?.path === t.path);
  /** A page's editor, as it is or (Edgeless) on a card of its board. */
  function edged(t: Tab, b: Buffer, pi: number, editor: React.ReactNode) {
    if (!edgeIn(t, pi)) return editor;
    const d = buffers.current.get(edgeFile(t.path));
    return <Suspense fallback={<div className="editorwrap" />}><EdgePage key={t.path} path={t.path} drawing={d?.doc?.ex ?? ''} words={!!b.text.trim()} onDraw={(x) => void saveEdge(t.path, x)}>{editor}</EdgePage></Suspense>;
  }
  /** The line above a page: where it lives, its name, also in, and its menu. */
  function pageHead(t: Tab, b: Buffer | undefined, pi: number) {
    const text = t.kind === 'md' || t.kind === 'txt' || t.kind === 'ddoc';
    const pr = b?.props ?? fileProps[t.path] ?? {};
    const known = new Set(allFolders);
    const also = (Array.isArray(pr.also) ? pr.also : []).filter((d) => known.has(d));
    const cmd = (id: string) => () => { setFocused(pi); focusedRef.current = pi; setTimeout(run(id), 0); };
    return (
      <PageHead edge={t.kind === 'md' && !isExt(t.path) && b ? edgeIn(t, pi) : null} onEdge={(on) => void showEdge(t.path, on)} path={t.path} renaming={renaming === t.path} also={also} canAlso={dirName(t.path) !== INBOX} dated={journalOn && !!journalDay(t.path)} fav={(s.favorites ?? []).includes(t.path)} bar={text ? !!s.freshBar : null}
        state={b ? (b.state === 'saved' && (buffers.current.get(edgeFile(t.path))?.state ?? 'saved') === 'saved' ? 'saved' : 'saving') : null} folders={pickFolders}
        who={homeRoot(t.path) ? spaceApp.current?.onPage(t.path) ?? [] : (peers[t.path] ?? [])}
        sharing={overlay?.type === 'sharepage' && overlay.path === t.path} shared={!!sharedSpace(t.path) || sessions.current.has(t.path)} onShare={() => { if (overlay?.type === 'sharepage') setOverlay(null); else { setFocused(pi); shareBox(t.path); } }}
        share={() => <Suspense fallback={null}><SharePop w={workspaces.find((w) => w.home === homeRoot(t.path)) ?? null} workspaces={workspaces} status={spaceStatus[workspaces.find((w) => w.home === homeRoot(t.path))?.id ?? '']} hub={hub} text={text} kind={({ base: 'table', canvas: 'board', diagram: 'diagram', form: 'form' } as Record<string, string>)[t.kind] ?? 'file'}
          onChange={setWorkspaces} onView={(v) => setOverlay({ type: 'ws', view: v })} onClose={() => setOverlay((o) => (o?.type === 'sharepage' ? null : o))}
          live={text && !homeRoot(t.path) ? () => setOverlay({ type: 'share', path: t.path }) : undefined}
          onMove={(w) => void (async () => { if (await okToMove([t.path], w.home)) { await move(t.path, w.home, true); await refresh(); toast(`Moved to ${w.name}`); } })()}
          onOut={(f) => { setFocused(pi); focusedRef.current = pi; if (f === 'more') setTimeout(run('export'), 0); else setTimeout(() => void exportCurrent(f as import('./lib/formats').FormatId), 0); }} /></Suspense>}
        onRename={(n) => { void renameDone(t.path, n); if (t.kind === 'md' || t.kind === 'txt') setTimeout(() => mdRefs.current[pi]?.focus(), 80); }}
        onFolder={(d0) => { if (d0 === INBOX) return openInbox(); if (isJournalDir(d0) && journalOn) return void openDay(isoDay(new Date())); const d = d0.startsWith('Docs/') ? halfOf(d0) ?? d0 : d0; setSelectedDir(d); setSettings({ sideFolded: false }); setExpanded((prev) => { const n = new Set(prev); d.split('/').forEach((_, i, all) => n.add(all.slice(0, i + 1).join('/'))); return n; }); }}
        onMove={(d) => void move(t.path, d)} onAlso={(l) => void setOneProp(t.path, 'also', l.length ? l : null)} onFav={() => toggleFavorite(t.path)} onBar={() => setSettings({ freshBar: !s.freshBar })}
        info={() => {
          const e = findIn(tree, t.path), back = backlinks(t.path).length, out = linkIndex[t.path]?.length ?? 0;
          return { kind: t.kind === 'md' ? (isEdge(t.path) ? 'Edgeless page' : 'Page') : t.kind === 'ddoc' ? 'Document' : t.kind === 'txt' ? 'Text file' : t.kind === 'canvas' ? 'Board' : t.kind === 'base' ? 'Table' : t.kind === 'form' ? 'Form' : 'File',
            created: e?.created, edited: e?.modified, words: b && (t.kind === 'md' || t.kind === 'txt' || t.kind === 'ddoc') ? b.words : null, back, out, tags: b?.tags ?? [] };
        }}
        onRead={s.readAloud && (t.kind === 'md' || t.kind === 'txt' || t.kind === 'ddoc') ? () => { setFocused(pi); focusedRef.current = pi; void readAloud('page'); } : null}
        locked={t.kind === 'md' && b?.props.locked === true} onUnlock={() => lockPage(t.path, false)}
        onIcon={t.kind === 'md' && b && !isExt(t.path) && b.props.locked !== true ? (el) => { const r = el.getBoundingClientRect(); setIconPick({ path: t.path, x: r.left, y: r.bottom + 4 }); } : null}
        onProps={b && (t.kind === 'md' || t.kind === 'ddoc') ? () => setPropsPop(pi) : null} onHistory={s.historyOn !== false && b && !isExt(t.path) ? run('history') : null} onLinks={run('links')}
        menu={(el) => [
          ...(t.kind === 'md' ? [{ label: t.preview ? 'Back to editing' : 'Preview', icon: <Eye {...I} />, hint: 'Ctrl+E', run: () => setTabPreview(pi, t.id, !t.preview) }] : []),
          ...(canOutline(t.kind) ? [{ label: 'Outline', icon: <ListTree {...I} />, run: cmd('outline') }] : []),
          ...(text ? [{ label: 'Properties', icon: <SlidersHorizontal {...I} />, run: () => setPropsPop(pi) }, { label: 'Links', icon: <LinkIcon {...I} />, run: cmd('links') }, { label: 'Version history', icon: <HistoryIcon {...I} />, run: cmd('history') }] : []),
          ...(t.kind === 'md' && s.slidesOn !== false ? [{ label: 'Present as slides', icon: <Maximize2 {...I} />, run: cmd('present') }] : []),
          ...(t.kind === 'md' && b && !isExt(t.path) && s.publishOn !== false ? [{ label: 'Publish to the web…', icon: <Globe {...I} />, run: () => setPublishAsk(t.path) }] : []),
          ...(text ? ['sep' as const, ...(t.kind === 'ddoc' ? [{ label: 'Export to Word', icon: <FileType2 {...I} />, hint: 'Ctrl+Shift+E', run: cmd('docx') }] : [{ label: 'Make a document from this', icon: <Wand2 {...I} />, hint: 'Ctrl+D', run: cmd('makedoc') }]),
            { label: 'Print…', icon: <Printer {...I} />, hint: 'Ctrl+P', run: cmd('print') }] : []),
          ...modeItems([t.path]),
          'sep',
          ...(!isExt(t.path) ? [{ label: 'Duplicate', icon: <Copy {...I} />, run: () => void duplicatePage(t.path) }] : []),
          ...(t.kind === 'md' && b && !isExt(t.path) ? [{ label: b.props.locked === true ? 'Unlock page' : 'Lock page', icon: b.props.locked === true ? <LockOpen {...I} /> : <Lock {...I} />, run: () => lockPage(t.path, b.props.locked !== true) }] : []),
          'sep',
          ...menuRows(el, text ? ['Insert', 'Format', 'View'] : ['View']),
          'sep',
          ...(isTauri ? [{ label: 'Show in File Explorer', icon: <FolderOpen {...I} />, run: () => void revealInFolder(t.path) }] : []),
          { label: 'Open beside', icon: <Columns2 {...I} />, run: () => void openFile(t.path, { split: true }) },
          { label: `Move to the ${BIN}`, icon: <Trash2 {...I} />, danger: true, run: () => void trash(t.path) },
        ]} />
    );
  }

  // ---- Render -------------------------------------------------------------------------------------------------------
  const allFolders = useMemo(() => flatten(tree).filter((e) => e.dir && !e.path.startsWith('.') && !e.path.split('/').includes(ATTACH)).map((e) => e.path), [tree]);
  const noteNames = useMemo(() => allPathsRef.current.filter((p) => kindOf(p) === 'md' || kindOf(p) === 'ddoc').map((p) => wikiName(p, allPathsRef.current)), [tree]);
  const backlinks = (path: string) => Object.entries(linkIndex).filter(([, tos]) => tos.includes(path)).map(([from]) => from);
  /** What print and Word need to turn a board or table inside a page into a picture or a plain table (lib/embedOut.tsx). */
  const outHost = (from: string): import('./lib/embedOut').OutHost => ({ find: (x) => embedPath(from, x), rows: () => baseRowsRef.current, read: async (p) => { const b = buffers.current.get(p); return b ? serialize(b) : fs.readText(p); } });
  /** What the late-loading heading links / embeds code (deepLinks.ts) may use. */
  const deepApi: DeepApi = {
    find: (target, from) => resolveTarget(target, allPathsRef.current, from || undefined), buffer: (p) => buffers.current.get(p), tree: () => tree,
    readText: (p) => fs.readText(p), render: mdToHtml, panes: () => panesRef.current, focused: () => focusedRef.current,
    doc: (i) => docRefs.current[i], md: (i) => mdRefs.current[i], toast,
    drawn: (p) => import('./lib/embedOut').then((m) => m.outHtml(p, outHost(p))),
  };
  window.driftPeek = { api: deepApi, open: openLink }; // link preview card (src/lib/linkPreview.ts, woken by peekHook.ts)
  /** The Links panel at the right of a page (src/ui/LinksPanel.tsx, lazy). Not on phones or in focus mode, so it does no work hidden. */
  const linksPanel = (t: Tab) => s.linksPanel !== false && s.linksPanelOpen && layout !== 'phone' && !focusMode && <Suspense fallback={null}><LinksPanel path={t.path} links={linkIndex}
    api={{ ix: index.current, open: openFile, live: sessions.current, bufs: buffers.current, save: (p) => { queueSave(p); bump(); }, flush, idx: indexBuffer }} /></Suspense>;
  const assist = { noteNames: () => allPathsRef.current.filter((p) => kindOf(p) === 'md' || kindOf(p) === 'ddoc').map((p) => ({ label: wikiName(p, allPathsRef.current), detail: dirName(p) })), openLink: (target: string) => void openLink(target, curRef.current?.path), headings: deepOn() ? (page: string) => import('./lib/deepLinks').then((d) => d.headingsForPage(page, curRef.current?.path, deepApi)) : undefined, make: (kind: 'board' | 'base') => makeInPage(kind) };
  // ---- Pictures, boards and tables inside a page (cleanWrite.ts holds the spot, src/fresh/PageEmbed.tsx draws it) ------------
  const [embedSpots, setEmbedSpots] = useState<EmbedSpot[]>([]);
  const embedId = useRef(0);
  embedSpotsRef.current = embedSpots;
  /** What ![[name]] or ![](file) in a page points at: next to the page, then from the top, then by name anywhere. */
  const embedPath = (from: string, target: string): string | null => {
    const all = allPathsRef.current, t = target.replace(/^\.\//, '');
    return [join(dirName(from), t), t, join(dirName(from), ATTACH, t)].find((p) => all.includes(p)) ?? (t.includes('/') ? null : all.find((p) => baseName(p).toLowerCase() === t.toLowerCase()) ?? null);
  };
  const addEmbed = (from: string) => (el: HTMLElement, target: string) => {
    const id = ++embedId.current;
    // The editor is in the middle of drawing: hand the spot to React right after.
    queueMicrotask(() => {
      const path = isExt(from) ? null : embedPath(from, target);
      setEmbedSpots((l) => [...l, { id, el, target, path }]);
      if (path && kindOf(path) === 'base') void ensureBuffer(path).then(() => bump());
    });
    return () => queueMicrotask(() => setEmbedSpots((l) => l.filter((x) => x.id !== id)));
  };
  // A file that wasn't there yet (just pasted, or just synced) is looked up again when the list of files changes.
  useEffect(() => { setEmbedSpots((l) => (l.some((x) => !x.path) ? l.map((x) => (x.path ? x : { ...x, path: embedPath(curRef.current?.path ?? '', x.target) })) : l)); }, [tree]); // eslint-disable-line react-hooks/exhaustive-deps
  async function makeInPage(kind: 'board' | 'base'): Promise<string | null> {
    const t = curRef.current;
    if (!t || (t.kind !== 'md' && t.kind !== 'ddoc') || isExt(t.path)) { toast('This works in pages inside your Drift folder.'); return null; }
    const dir = dirName(t.path);
    let path: string;
    if (kind === 'board') {
      const { NEW_BOARD } = await import('./views/CanvasView');
      path = await freeName(dir, `${stem(t.path)} board.excalidraw`);
      await fs.writeText(path, NEW_BOARD);
    } else {
      const { NEW_BASE } = await import('./views/BaseView');
      path = await freeName(dir, `${stem(t.path)} table.dbase`);
      await fs.writeText(path, JSON.stringify({ ...NEW_BASE, folder: SECTIONS.includes(dir) ? 'Notes' : dir }, null, 2));
    }
    allPathsRef.current = [...allPathsRef.current, path];
    await refresh();
    const name = baseName(path);
    return allPathsRef.current.filter((p) => baseName(p) === name).length > 1 ? path : name;
  }
  /** Insert menu: a new board or table of pages, right where the cursor is. */
  async function insertHere(kind: 'board' | 'base') {
    const i = focusedRef.current, doc = curRef.current?.kind === 'ddoc', name = await makeInPage(kind);
    if (!name) return;
    if (doc) (docRefs.current[i]?.editor() as import('@tiptap/core').Editor | null)?.chain().focus().insertEmbed(name).run();
    else mdRefs.current[i]?.insert(`\n![[${name}]]\n`);
  }
  const baseRowsRef = useRef<BaseRow[]>([]);
  const baseRows: BaseRow[] = useMemo(() => flatten(tree).filter((e) => !e.dir && (kindOf(e.path) === 'md' || kindOf(e.path) === 'ddoc')).map((e) => ({
    path: e.path, name: shortName(e.path), props: buffers.current.get(e.path)?.props ?? fileProps[e.path] ?? {}, tags: fileTags[e.path] ?? [], modified: e.modified,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  })), [tree, fileProps, fileTags]);
  baseRowsRef.current = baseRows;
  /** Properties open as a small panel over the note (from the bottom bar), so they never push the note down. */
  function propsPanel(path: string, b: Buffer, pi: number) {
    return (
      <div className="propspop" onKeyDown={(e) => { if (e.key === 'Escape') setPropsPop(null); }}>
        <Suspense fallback={null}><PropertiesPanel popover props={b.props} defs={tagStore.props} notes={noteNames} open onToggle={() => setPropsPop(null)}
          onChange={(p) => void setPropsFor(path, p)} onDefs={(d) => void setPropDefs(d)} onOpenLink={(t) => void openLink(t, path)} /></Suspense>
      </div>
    );
  }
  /** Left end of the bottom bar: Properties button, this note's tags, and + Tag. */
  function metaBars(t: Tab, b: Buffer, pi: number) {
    if (t.kind === 'txt' && !b.tags.length) return null;
    const n = Object.keys(b.props).filter((k) => !PAPER_KEYS.includes(k)).length;
    return (
      <>
        <button className={`metabtn${propsPop === pi ? ' on' : ''}`} title="Properties: status, due date, job number…"
          onClick={() => setPropsPop((x) => (x === pi ? null : pi))}>
          <SlidersHorizontal className="icon" />{n ? `${n} ${n === 1 ? 'property' : 'properties'}` : 'Properties'}
        </button>
        <TagBar compact tags={b.tags} all={Object.keys(tagStore.tags)} colorOf={colorOf}
          onAdd={(n) => void setTagsFor(t.path, [...b.tags, n])} onRemove={(n) => void setTagsFor(t.path, b.tags.filter((x) => x !== n))}
          onClickTag={(n) => (fresh ? setOverlay({ type: 'palette', initial: `#${n}` }) : setActiveTag(n))} onEditTag={tagMenu} />
      </>
    );
  }
  const curBuf = cur && cur.kind !== 'inbox' ? buffers.current.get(cur.path) : undefined;
  const dirty = !!curBuf && curBuf.state !== 'saved';
  /** Drag the line between the left menu and the page to resize the menu (saved; double-click resets). */
  function startSideResize(e: React.PointerEvent<HTMLDivElement>) {
    const side = document.querySelector('.side') as HTMLElement | null;
    if (!side) return;
    e.preventDefault();
    const left = side.getBoundingClientRect().left;
    // Screen pixels → layout pixels (they differ when the app size isn't 100%).
    const ratio = side.offsetWidth / (side.getBoundingClientRect().width || 1);
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    document.body.classList.add('resizing');
    let w = side.getBoundingClientRect().width;
    const move = (ev: PointerEvent) => {
      w = Math.round(Math.max(200, Math.min(560, (ev.clientX - left) * ratio)));
      document.documentElement.style.setProperty('--side-w', `${w}px`);
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      document.body.classList.remove('resizing');
      setSettings({ sideWidth: w, sideResized: true });
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  }
  /** The name at the top can be clicked to rename the open page / doc (not the Inbox, Home or files outside the folder). */
  const canRenameTitle = !!cur && !cur.path.startsWith('::') && !isExt(cur.path);

  /** Where every pane and bar sits, from the layout tree. */
  const placed = useMemo(() => PT.place(ptree), [ptree]);
  function paneStyle(i: number): React.CSSProperties {
    return PT.boxVars(placed.panes.get(panes[i]?.id)) as React.CSSProperties;
  }
  /** Put every pane and bar where `t` says, straight on the page (no redraw of the app). Used while a bar is dragged. */
  function placeDom(main: HTMLElement, t: PT.PNode) {
    const g = PT.place(t);
    const setVars = (el: HTMLElement, b: PT.Box | undefined) => { for (const [k, v] of Object.entries(PT.boxVars(b))) el.style.setProperty(k, v); };
    main.querySelectorAll<HTMLElement>(':scope > .pane[data-pid]').forEach((el) => setVars(el, g.panes.get(el.dataset.pid!)));
    main.querySelectorAll<HTMLElement>(':scope > .splitter[data-bar]').forEach((el) => setVars(el, g.bars.find((x) => x.key === el.dataset.bar)?.box));
  }
  /** Drag a bar: it moves the two panes (or groups of panes) on each side of it. Moves them directly while dragging, saves at the end. */
  function dragBar(e: React.PointerEvent, bar: PT.Bar) {
    const main = panesEl.current;
    if (!main || e.button !== 0) return;
    const node = PT.at(ptreeRef.current, bar.path);
    if (!node || node.k !== 's') return;
    e.preventDefault();
    const across = bar.dir === 'row';
    const r = main.getBoundingClientRect();
    const whole = across ? r.width : r.height;
    const px = (l: PT.Len) => l[0] * whole + l[1];
    // Where the two neighbours start and how much room they share, in screen pixels.
    const g = PT.place(ptreeRef.current);
    const bb = g.bars.find((x) => x.key === bar.key)?.box;
    const box = g.splits.get(bar.path.join('.'));
    if (!bb || !box) return;
    const total = node.sizes[bar.i] + node.sizes[bar.i + 1];
    const sum = node.sizes.reduce((x, y) => x + y, 0);
    const room = px(across ? box.w : box.h) - (node.kids.length - 1) * PT.GAP; // the split's length minus its bars
    const pairPx = room * (total / sum);
    const startPx = (across ? r.left : r.top) + px(across ? bb.x : bb.y) - pairPx * (node.sizes[bar.i] / total);
    const minPx = across ? 200 : 110;
    const lo = Math.min(0.45, minPx / pairPx), hi = 1 - lo;
    let f = node.sizes[bar.i] / total;
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    document.body.classList.add(across ? 'resizing' : 'resizing-v');
    let t = ptreeRef.current;
    const move = (ev: PointerEvent) => {
      f = Math.min(hi, Math.max(lo, ((across ? ev.clientX : ev.clientY) - startPx - PT.GAP / 2) / pairPx));
      const sizes = [...node.sizes]; sizes[bar.i] = total * f; sizes[bar.i + 1] = total * (1 - f);
      t = PT.withSizes(ptreeRef.current, bar.path, sizes);
      placeDom(main, t);
    };
    const up = () => {
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      document.body.classList.remove('resizing', 'resizing-v');
      setPtree(t);
    };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  }
  /** Double-click a bar: the panes in that row or column go back to the same size. */
  function evenBar(bar: PT.Bar) {
    const node = PT.at(ptreeRef.current, bar.path);
    if (node?.k === 's') setPtree(PT.withSizes(ptreeRef.current, bar.path, node.kids.map(() => 1)));
  }

  function renderPane(p: Pane, pi: number) {
    const t = p.tabs.find((x) => x.id === p.active) ?? null;
    const b = t && t.kind !== 'inbox' ? buffers.current.get(t.path) : undefined;
    const c = t ? cursor[t.id] ?? { line: 1, col: 1, sel: 0 } : { line: 1, col: 1, sel: 0 };
    const mdBtn = (title: string, icon: React.ReactNode, fn: () => void, on = false) => (
      <button className={`tb${on ? ' on' : ''}`} title={title} onMouseDown={(e) => e.preventDefault()} onClick={fn}>{icon}</button>
    );
    const mref = () => mdRefs.current[pi];
    const types = (e: React.DragEvent) => [...e.dataTransfer.types];
    return (
      <section
        key={p.id}
        data-pid={p.id}
        className={`pane${pi === focused ? ' focused' : ''}${dropPane === pi ? ' droptarget' : ''}`}
        style={paneStyle(pi)}
        onMouseDownCapture={() => { if (focused !== pi) setFocused(pi); }}
        onDragOver={(e) => { if (types(e).includes(DRAG_TYPE) || types(e).includes(TAB_DRAG) || types(e).includes(PANE_DRAG)) { e.preventDefault(); setDropPane(pi); } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropPane(null); }}
        onDrop={(e) => {
          setDropPane(null); setDropTab(null);
          if (snapZone(e)) return; // near an edge: the work area snaps it (see <main>)
          const paneData = e.dataTransfer.getData(PANE_DRAG);
          if (paneData) { e.preventDefault(); swapPanes(paneData, p.id); return; }
          const tabData = e.dataTransfer.getData(TAB_DRAG);
          if (tabData) { e.preventDefault(); const [fp, id] = tabData.split('|'); moveTab(Number(fp), id, pi); return; }
          const path = e.dataTransfer.getData(DRAG_TYPE);
          if (path) { e.preventDefault(); void openFile(path, { pane: pi }); }
        }}
      >
        <div className={`tabbar${fresh && panes.length === 1 && p.tabs.filter((x) => x.kind !== 'home' && x.kind !== 'inbox' && !isList(x.path)).length < 2 ? ' lone' : ''}`} onDoubleClick={(e) => { if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('tabs')) { setFocused(pi); void newFile(currentDir(), 'md'); } }}>
          <div className="tabs" role="tablist">
            {p.tabs.map((x) => {
              const xb = x.kind !== 'inbox' ? buffers.current.get(x.path) : undefined;
              return (
                <div key={x.id} role="tab" aria-selected={x.id === p.active}
                  className={`tab${x.id === p.active ? ' on' : ''}${dropTab === x.id ? ' drop' : ''}${x.pinned ? ' pinned' : ''}${x.color ? ' colored' : ''}${x.kind === 'home' || x.kind === 'inbox' || isList(x.path) ? ' place' : ''}`}
                  style={x.color ? ({ '--tabc': `var(--${x.color})` } as React.CSSProperties) : undefined}
                  title={isExt(x.path) ? x.path.slice(EXT.length) : x.path === INBOX_TAB ? 'Inbox' : x.path}
                  draggable
                  onDragStart={(e) => { e.dataTransfer.setData(TAB_DRAG, `${pi}|${x.id}`); e.dataTransfer.effectAllowed = 'move'; if (getSettings().paneLayouts) void import('./lib/paneSnap'); }}
                  onDragEnd={() => { setSnapAt(''); setDropPane(null); }}
                  onDragOver={(e) => { if (types(e).includes(TAB_DRAG)) { e.preventDefault(); e.stopPropagation(); setDropTab(x.id); setSnapAt(''); } }}
                  onDragLeave={() => setDropTab((d) => (d === x.id ? null : d))}
                  onDrop={(e) => {
                    const tabData = e.dataTransfer.getData(TAB_DRAG);
                    if (!tabData) return;
                    e.preventDefault(); e.stopPropagation(); setDropTab(null); setDropPane(null);
                    const [fp, id] = tabData.split('|');
                    moveTab(Number(fp), id, pi, x.id);
                  }}
                  onClick={() => activate(pi, x.id)}
                  onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }}
                  onAuxClick={(e) => { if (e.button === 1) void closeTab(pi, x.id); }}
                  onContextMenu={(e) => tabMenu(e, pi, x)}
                >
                  {x.kind === 'home' ? <House className="icon" style={{ color: 'var(--accent)' }} /> : x.kind === 'graph' ? <Orbit className="icon" style={{ color: 'var(--accent)' }} /> : x.kind === 'form' ? <ClipboardList className="icon" style={{ color: 'var(--teal)' }} /> : x.kind === 'library' ? <LibraryBig className="icon" style={{ color: DOCS_LIB.test(x.path) ? 'var(--peach)' : x.path.endsWith('files') ? 'var(--teal)' : 'var(--accent)' }} /> : x.kind === 'base' ? <Table className="icon" style={{ color: 'var(--green)' }} /> : x.kind === 'canvas' ? <PenTool className="icon" style={{ color: 'var(--peach)' }} /> : x.kind === 'inbox' ? <InboxIcon className="icon" /> : x.kind === 'ddoc' ? <FileType2 className="icon" style={{ color: 'var(--blue)' }} /> : x.kind === 'txt' ? <FileCode2 className="icon" /> : pageIcon(x.path) ? <span className="f-emo" aria-hidden="true">{pageIcon(x.path)}</span> : fresh && x.kind === 'md' && isEdge(x.path) ? <Shapes className="icon" /> : <FileText className="icon" />}
                  <span className="tname">{fresh && journalOn && journalDay(x.path) ? dayWords(journalDay(x.path)!, true) : shortName(x.path)}</span>
                  {xb && xb.state !== 'saved' && <span className="dot" title="Saving…" />}
                  {x.pinned
                    ? <button className="tx pin" title="Pinned. Click to unpin." onClick={(e) => { e.stopPropagation(); updateTab(pi, x.id, { pinned: false }); }}><Pin className="icon" style={{ width: 12, height: 12 }} /></button>
                    : <button className="tx" title="Close (Ctrl+W)" onClick={(e) => { e.stopPropagation(); void closeTab(pi, x.id); }}><X className="icon" style={{ width: 13, height: 13 }} /></button>}
                </div>
              );
            })}
          </div>
          <button className="iconbtn" title="New page (Ctrl+N)" onClick={() => { setFocused(pi); void newFile(currentDir(), 'md'); }}><Plus {...I} /></button>
          {s.paneLayouts && panes.length > 1 && (
            <span className="iconbtn panegrip" draggable title="Drag onto another pane to swap places, or to a corner or side to snap it there"
              onDragStart={(e) => { e.dataTransfer.setData(PANE_DRAG, p.id); e.dataTransfer.effectAllowed = 'move'; void import('./lib/paneSnap'); }}
              onDragEnd={() => { setSnapAt(''); setDropPane(null); }}><GripVertical {...I} /></span>
          )}
          {(panes.length < MAX_PANES || s.paneLayouts) && (
            <button className="iconbtn" title={panes.length < MAX_PANES ? 'Split right (Ctrl+Shift+\\). Right-click for more.' : 'Layouts'}
              onClick={(e) => { setFocused(pi); focusedRef.current = pi; if (panes.length < MAX_PANES) splitPane('row'); else openLayoutPicker(e.currentTarget); }}
              onContextMenu={(e) => { e.preventDefault(); setFocused(pi); focusedRef.current = pi; paneMenu(e.currentTarget); }}><Columns2 {...I} /></button>
          )}
          {panes.length > 1 && (
            <button className="iconbtn" title="Close this pane (Ctrl+Shift+W). Its tabs move next door." onClick={() => closePane(pi)}><X {...I} /></button>
          )}
        </div>

        {fresh && t && !t.path.startsWith('::') && t.kind !== 'inbox' && !isExt(t.path) && <Suspense fallback={<div className="f-head" />}>{pageHead(t, b, pi)}{journalOn && journalDay(t.path) && <DayBar day={journalDay(t.path)!} written={days} onDay={(d) => void openDay(d, pi)} />}</Suspense>}
        {t?.path.startsWith(JOURNAL_TAB) && (
          <Suspense fallback={<div className="editorwrap" />}>
            <Journal day={t.path.slice(JOURNAL_TAB.length)} tree={tree} written={days} visible={modeVisible} fileProps={fileProps} onDay={(d) => void openDay(d, pi)} onWrite={(d, x) => void writeDay(d, x, pi)} onOpen={(x) => void openFile(x)} />
          </Suspense>
        )}

        {!t && fresh && (
          <div className="empty f-nothing">
            <DriftMark size={56} />
            <p>{panes.length > 1 ? 'Open a page here, or drag one in.' : 'Nothing open.'}</p>
            <div><button className="btn primary" onClick={() => { setFocused(pi); focusedRef.current = pi; void newFile(dirFor('md'), 'md'); }}>New page</button><button className="btn" onClick={() => { setFocused(pi); focusedRef.current = pi; setOverlay({ type: 'palette', initial: '' }); }}>Find a page</button></div>
          </div>
        )}
        {!t && !fresh && (
          <div className="empty">
            <div>
              <div className="brand" style={{ justifyContent: 'center' }}><DriftMark size={44} /></div>
              <h2>{pi === 1 ? 'Right side' : 'Nothing open'}</h2>
              <div>{pi === 1 ? 'Drag a note or a tab here, or right-click a note > Open on the right.' : 'Pick a note on the left, or start one.'}</div>
              <div className="keys">
                <span>New note</span><span><kbd>Ctrl</kbd>+<kbd>N</kbd></span>
                <span>Open a file</span><span><kbd>Ctrl</kbd>+<kbd>O</kbd></span>
                <span>Quick note</span><span><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>N</kbd></span>
                <span>Split view</span><span><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>\</kbd></span>
                <span>All shortcuts</span><span><kbd>Ctrl</kbd>+<kbd>/</kbd></span>
              </div>
            </div>
          </div>
        )}

        {fresh && t?.kind === 'inbox' && (
          <Suspense fallback={<div className="editorwrap" />}>
            <QuickNotes notes={inboxItems} suggest={suggest()} folders={pickFolders()} onSave={(x) => void quickSave(x)} onOpen={(x) => void openFile(x)}
              onPut={(x, d) => void move(x, d)} onTrash={(x) => void trash(x)} />
          </Suspense>
        )}
        {!fresh && t?.kind === 'inbox' && (
          <div className="editorwrap">
            <div className="inbox">
              <h1>Quick notes</h1>
              <div className="muted">Quick notes land here. Drag one onto a notebook section to file it, or open it to keep writing.</div>
              <div style={{ marginTop: 14 }}><button className="btn primary" onClick={() => setOverlay({ type: 'quick' })}><NotebookPen {...I} />Quick note</button></div>
              {inboxItems.map((q) => (
                <div key={q.path} className="qcard" draggable
                  onDragStart={(e) => e.dataTransfer.setData(DRAG_TYPE, q.path)}
                  onDoubleClick={() => void openFile(q.path)}
                  onContextMenu={(e) => openMenu(e, [
                    { label: 'Open', icon: <FolderOpen {...I} />, run: () => void openFile(q.path) },
                    { label: 'Move to Notes', icon: <FolderInput {...I} />, run: () => void move(q.path, 'Notes') },
                    'sep',
                    { label: 'Move to Recycle Bin', icon: <Trash2 {...I} />, danger: true, run: () => void trash(q.path) },
                  ])}>
                  <div className="meta"><Clock className="icon" style={{ width: 14, height: 14 }} />{stem(q.path)}<span className="grow" />
                    <button className="iconbtn" title="Open" onClick={() => void openFile(q.path)}><Pencil {...I} /></button>
                    <button className="iconbtn" title="Move to Recycle Bin" onClick={() => void trash(q.path)}><Trash2 {...I} /></button></div>
                  <div className="text">{q.text.trim()}</div>
                </div>
              ))}
              {!inboxItems.length && <p className="muted" style={{ marginTop: 24 }}>Inbox zero. Press <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>N</kbd> from any app to drop a note in.</p>}
            </div>
          </div>
        )}

        {t && b && (t.kind === 'md' || t.kind === 'txt') && (
          <>
            <div className="toolbar" role="toolbar" aria-label="Formatting">
              {t.kind === 'md' ? (
                <>
                  {mdBtn('Heading 1 (Ctrl+1)', <Heading1 {...I} />, () => mref()?.linePrefix('# '))}
                  {mdBtn('Heading 2 (Ctrl+2)', <Heading2 {...I} />, () => mref()?.linePrefix('## '))}
                  {mdBtn('Heading 3 (Ctrl+3)', <Heading3 {...I} />, () => mref()?.linePrefix('### '))}
                  <span className="sep" />
                  {mdBtn('Bold (Ctrl+B)', <Bold {...I} />, () => mref()?.wrap('**'))}
                  {mdBtn('Italic (Ctrl+I)', <Italic {...I} />, () => mref()?.wrap('*'))}
                  {mdBtn('Strikethrough (Ctrl+Shift+X)', <Strikethrough {...I} />, () => mref()?.wrap('~~'))}
                  <label className="swatch" title="Text color">
                    <span style={{ fontWeight: 700 }}>A</span><span className="bar" style={{ background: 'var(--accent)' }} />
                    <input type="color" defaultValue="#CBA6F7" onChange={(e) => mref()?.wrap(`<span style="color:${e.target.value}">`, '</span>')} />
                  </label>
                  <span className="sep" />
                  {mdBtn('Bullet list', <List {...I} />, () => mref()?.linePrefix('- '))}
                  {mdBtn('Numbered list', <ListOrdered {...I} />, () => mref()?.linePrefix('1. '))}
                  {mdBtn('Checklist (Ctrl+Shift+C)', <CheckSquare {...I} />, () => mref()?.linePrefix('- [ ] '))}
                  {mdBtn('Quote', <Quote {...I} />, () => mref()?.linePrefix('> '))}
                  {mdBtn('Code', <Code {...I} />, () => mref()?.wrap('`'))}
                  {mdBtn('Link (Ctrl+L)', <Link2 {...I} />, () => mref()?.wrap('[', '](https://)'))}
                  {mdBtn('Insert picture', <ImagePlus {...I} />, async () => { const f = await pickImageFile(); if (f) void addImageToNote(pi, f); })}
                  {mdBtn('Highlight (==text==)', <Highlighter {...I} />, () => mref()?.wrap('=='))}
                  <span className="tgwrap">
                    {mdBtn('Insert a table: pick the size', <Table {...I} />, () => setTableGrid(tableGrid === pi ? null : pi), tableGrid === pi)}
                    {tableGrid === pi && <Suspense fallback={null}><TableGrid onClose={() => setTableGrid(null)} onPick={(r, c2) => void import('./ui/TableGrid').then((m) => mref()?.insert(m.mdTable(r, c2)))} /></Suspense>}
                  </span>
                  {mdBtn('Clean up text: fix pasted junk (Ctrl+Alt+C)', <Eraser {...I} />, cleanUpText)}
                  <button className="tb" title="All markdown: headings 4-6, footnotes, math, callouts, and more. Tip: type / in a note." onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); void import('./editors/mdMore').then((m) => openMenu({ clientX: r.left, clientY: r.bottom + 4, preventDefault() {}, stopPropagation() {} }, m.mdMoreMenu(mref, run('present')))); }}><MoreHorizontal {...I} /></button>
                  <button className={`tb${paperOf(b.props) !== 'blank' || handOf(b.props) ? ' on' : ''}`} title="Paper and handwriting font"
                    onMouseDown={(e) => e.preventDefault()} onClick={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      const pt = { clientX: r.left, clientY: r.bottom + 4, preventDefault() {}, stopPropagation() {} };
                      void import('./lib/paperMenu').then((m) => openMenu(pt, m.paperMenu(b.props, paperOf(b.props), handOf(b.props), (p) => void setPropsFor(t.path, p), () => void loadHandFont())));
                    }}><Rows2 {...I} /></button>
                  <span className="sep" />
                  <select title="Font" value={s.editorFont} onChange={(e) => setSettings({ editorFont: e.target.value })}>
                    {fontGroups(fontState).map((g) => <optgroup key={g.label} label={g.label}>{g.fonts.map((f) => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}</optgroup>)}
                  </select>
                </>
              ) : (
                <>
                  <button className={`tb${s.wrapTxt ? ' on' : ''}`} onClick={() => setSettings({ wrapTxt: !s.wrapTxt })}>Word wrap</button>
                  <button className={`tb${s.lineNumbersTxt ? ' on' : ''}`} onClick={() => setSettings({ lineNumbersTxt: !s.lineNumbersTxt })}>Line numbers</button>
                  <span className="sep" />
                </>
              )}
              <SizeBox title="Text size: type any size, or pick (Ctrl+= / Ctrl+-)" value={s.editorSize} sizes={SIZES} min={8} max={72}
                onSet={(n) => setSettings({ editorSize: n ?? 16 })} />
              <span className="grow" />
              {mdBtn(s.grammarOn ? 'Grammar: suggestions for this page (Ctrl+Alt+G)' : 'Grammar: check my writing (Ctrl+Alt+G)', <SpellCheck {...I} />, run('grammar'), !!s.grammarOn)}
              {mdBtn('Focus mode: only the page, full screen (F11)', <Maximize2 {...I} />, run('focus'))}
              {s.historyOn !== false && !isExt(t.path) && mdBtn(VH, <HistoryIcon {...I} />, run('history'))}
              {t.kind === 'md' && s.pageOutline !== false && layout !== 'phone' && mdBtn(OUTLINE, <ListTree {...I} />, run('outline'), !!s.pageOutlineOpen)}
              {t.kind === 'md' && mdBtn('Preview (Ctrl+E)', <Eye {...I} />, () => setTabPreview(pi, t.id, !t.preview), !!t.preview)}
              <button className="tb primary" title="Turn this into a Word-style document (Ctrl+D)" onClick={() => { setFocused(pi); setTimeout(() => void makeDoc(), 0); }}><Wand2 {...I} />Make a doc</button>
            </div>
            <div className="mdbody">
            {t.kind === 'md' && s.pageOutline !== false && s.pageOutlineOpen && (
              <ErrorBoundary name="Outline"><Suspense fallback={null}>
                <PageOutline text={b.text} line={cursor[t.id]?.line ?? 1} preview={!!t.preview} onGo={(n) => mdRefs.current[pi]?.gotoLine(n)} copyHeading={headLink(t.path)}
                  readSection={s.readAloud ? (line) => { setFocused(pi); focusedRef.current = pi; void readAloud({ line }); } : undefined} />
              </Suspense></ErrorBoundary>
            )}
            {t.kind === 'md' && s.pageStrip !== false && layout !== 'phone' && !focusMode && !edgeIn(t, pi) && (
              <ErrorBoundary name="Page strip"><Suspense fallback={null}>
                <PageStrip key={`${t.path}${t.preview ? ':p' : ''}`} text={b.text} editor={t.preview ? undefined : () => mdRefs.current[pi]} />
              </Suspense></ErrorBoundary>
            )}
            {edged(t, b, pi, (t.preview && t.kind === 'md' ? (
              <div className={`editorwrap${paperClasses(b.props).includes(' hand') ? ' hand' : ''}`} onContextMenu={editorMenu}><Preview path={t.path} text={b.text} onLink={(x) => void openLink(x, t.path)} embeds={deepOn() ? deepApi : undefined} /></div>
            ) : (
              <div className={`editorhost${t.kind === 'md' ? paperClasses(b.props) : ''}`} onContextMenu={editorMenu}>
                <Suspense fallback={null}><MarkdownEditor
                  ref={(h) => { mdRefs.current[pi] = h; }}
                  collab={collabFor(t.path, 'md') as { key: string; ext: import('@codemirror/state').Extension; text(): string } | null}
                  docKey={t.path}
                  text={b.text}
                  mode={t.kind}
                  wrapTxt={s.wrapTxt}
                  lineNumbersTxt={s.lineNumbersTxt}
                  onChange={(text) => {
                    b.text = text;
                    b.words = countWords(text);
                    b.chars = text.length;
                    queueSave(t.path);
                    bump();
                  }}
                  grammar={!!s.grammarOn && !/\.(ya?ml|json|xml|ini|cfg|toml)$/i.test(t.path)}
                  clean={s.cleanWrite !== false}
                  blocks={t.kind === 'md' && s.pageTools !== false && !t.preview}
                  locked={t.kind === 'md' && b.props.locked === true}
                  repeats={t.kind === 'md' && remindOn}
                  top={t.kind === 'md' && s.pageTools !== false && !isExt(t.path) ? pageTopFor(t.path, b) : null}
                  focus={focusMode && pi === focused ? { typewriter: s.focusTypewriter !== false, dim: s.focusDim !== false } : null}
                  onCursor={(line, col, sel) => setCursor((m) => ({ ...m, [t.id]: { line, col, sel } }))}
                  onDropFiles={(files) => { for (const f of files) { if (f.type.startsWith('image/')) void addImageToNote(pi, f); else if (f.type.startsWith('audio/')) void addAudio(pi, f); } }}
                  media={{ audioUrl: (target) => audioUrl(t.path, target), open: (target) => { const at = /^drift:/.test(target) ? embedPath(t.path, decodeURI(target.slice(6))) : null; if (at) void openFile(at); else void openLink(target, t.path); }, embed: addEmbed(t.path), card: t.kind === 'md' && s.linkCards !== false ? cardFor : undefined }}
                  onPasteImage={(f) => void addImageToNote(pi, f)}
                  assist={assist}
                /></Suspense>
              </div>
            )))}
            {linksPanel(t)}
            </div>
          </>
        )}

        {t && b && t.kind === 'ddoc' && (
          <Suspense fallback={<div className="editorwrap" />}>
            <div className="dochost" onContextMenu={editorMenu}
              >
              <DocEditor
                ref={(h) => { docRefs.current[pi] = h; }}
                copyHeading={headLink(t.path)}
                readSection={s.readAloud ? (pos) => { setFocused(pi); focusedRef.current = pi; void readAloud({ pos }); } : undefined}
                onCleanUp={cleanUpText}
                comments={b.comments ?? []}
                onComments={(ts) => { b.comments = ts; queueSave(t.path); sessions.current.get(t.path)?.setComments(ts); bump(); }}
                me={{ name: s.shareName?.trim() || 'Me', color: s.shareColor || '#89B4FA' }}
                people={peopleFor(t.path, b.comments ?? [])}
                openThread={openThread && openThread.path === t.path ? { id: openThread.id, n: openThread.n } : null}
                loadAudio={(src) => audioUrl(t.path, src)}
                onDropAudio={(f) => void addAudio(pi, f)}
                ink={b.ink}
                onInk={(items) => { b.ink = items; queueSave(t.path); bump(); }}
                collab={collabFor(t.path, 'doc') as { key: string; extensions: import('@tiptap/core').Extension[]; seed: boolean; fill(schema: import('@tiptap/pm/model').Schema, json: unknown): void } | null}
                zoom={s.docZoom}
                onZoomShown={(z) => setDocZoomShown((m) => (m[pi] === z ? m : { ...m, [pi]: z }))}
                onRequestLink={async (cur0) => { const r = await askLink(cur0); return r ? { href: r.href, text: r.text } : null; }}
                onOpenLink={(href) => void openLink(href, t.path)}
                docKey={t.path}
                aside={linksPanel(t)}
                content={b.doc}
                page={b.page ?? DEFAULT_PAGE}
                onPageChange={(pg) => { b.page = pg; queueSave(t.path); bump(); }}
                onChange={(json, words, chars) => {
                  const same = JSON.stringify(b.doc) === JSON.stringify(json);
                  b.words = words; b.chars = chars;
                  if (!same && typeof b.doc !== 'string') { b.doc = json; queueSave(t.path); }
                  else if (typeof b.doc === 'string') b.doc = json; // first load from HTML: no save needed
                  queueMicrotask(bump); // can fire while the doc editor is still being built (shared docs)
                }}
                mountEmbed={addEmbed(t.path)}
                onPickImage={async () => { const f = await pickImageFile(); if (f) void addImageToDoc(pi, f); }}
                onDropImage={(f) => void addImageToDoc(pi, f)}
              />
            </div>
          </Suspense>
        )}

        {fresh && t?.kind === 'home' && (
          <Suspense fallback={<div className="editorwrap" />}>
            <FreshHome tree={tree} visible={modeVisible} fileProps={fileProps} recents={s.recents ?? []} name={(s.homeName ?? '').trim()} quick={inboxItems} suggest={suggest()} folders={pickFolders()}
              onSave={(x) => void quickSave(x)} onOpen={(x) => void openFile(x)} onPut={(x, d) => void move(x, d)} onQuick={() => openInbox()} />
          </Suspense>
        )}
        {t?.path === ALL_TAB && (
          <Suspense fallback={<div className="editorwrap" />}>
            <AllPages tree={tree} visible={modeVisible} onOpen={(x) => void openFile(x)} menuFor={menuFor} />
          </Suspense>
        )}
        {t?.path === REMIND_TAB && (
          <Suspense fallback={<div className="editorwrap" />}>
            <RemindersPage items={allDue()} repeats={repeats ?? []} now={localStamp(new Date())} onOpen={(x) => void openFile(x)}
              onDone={(d) => void remindDone(d)} onStop={(i) => void saveRepeats((repeats ?? []).filter((_, j) => j !== i))} />
          </Suspense>
        )}
        {(t?.path === TRASH_TAB || t?.path.startsWith(TAG_TAB) || t?.path.startsWith(COLL_TAB)) && (
          <Suspense fallback={<div className="editorwrap" />}>
            {t.path === TRASH_TAB ? <TrashPage home={ws?.home ?? null} bin={BIN} tree={tree} toast={toast} onBack={(x) => void (async () => { await refresh(); void scanTags(); spaceApp.current?.poke(x); toast(`Put back: ${shortName(x)}`); })()} />
            : t.path.startsWith(TAG_TAB) ? <TagPage key={t.path} tag={t.path.slice(TAG_TAB.length)} color={tagStore.tags[t.path.slice(TAG_TAB.length)]?.color ?? 'var(--overlay)'} tags={fileTags} tree={tree} visible={modeVisible} onOpen={(x) => void openFile(x)} menuFor={menuFor} onEdit={(e) => tagMenu(e, t.path.slice(TAG_TAB.length))} />
            : <CollectionPage key={t.path} id={t.path.slice(COLL_TAB.length)} tags={fileTags} folders={pickFolders()} tree={tree} visible={modeVisible} onOpen={(x) => void openFile(x)} menuFor={menuFor} onMenu={collMenu} onRename={(c) => void renameColl(c)} />}
          </Suspense>
        )}
        {!fresh && t?.kind === 'home' && (
          <Suspense fallback={<div className="editorwrap" />}>
            <HomeView
              tree={tree} visible={modeVisible} fileProps={fileProps} inbox={inboxItems}
              onOpen={(path) => void openFile(path)}
              onOpenNotebook={(path) => (path === 'Notes' ? void setSettings({ sideTab: 'notebooks', sideFolded: false }) : openNotebookPage(path))}
              onOpenLibrary={(k) => openLibrary(k)}
              onOpenInbox={() => openInbox()}
              onQuickSave={(text) => void quickSave(text)}
              onToggleFav={(path) => toggleFavorite(path)}
              onNew={(kind) => (kind === 'notebook' ? void newNotebook() : kind.length > 4 ? run(kind)() : void newFile(kind === 'ddoc' ? 'Docs' : getSettings().notebook || 'Notes', kind as 'md'))}
            />
          </Suspense>
        )}

        {t?.kind === 'library' && t.path.startsWith(`${LIB_TAB}nb:`) && (
          <Suspense fallback={<div className="editorwrap" />}>
            <NotebookView
              key={t.path}
              path={t.path.slice(LIB_TAB.length + 3)}
              tree={tree} visible={modeVisible} fileProps={fileProps} activePath={null}
              onOpen={(path) => void openFile(path)}
              onNewPage={(dir) => void newFile(dir, 'md')}
              onNewDoc={(dir) => void newFile(dir, 'ddoc')}
              onNewSection={(dir) => void newFolder(dir)}
              onOpenLibrary={() => openLibrary('notebooks')}
              menuFor={menuFor}
              links={deepOn() ? { open: (target, from) => void openLink(target, from), api: deepApi } : undefined}
            />
          </Suspense>
        )}

        {t?.kind === 'library' && (t.path.startsWith(WORD_TAB) || t.path.startsWith(PDF_TAB)) && (
          <ErrorBoundary name="File view">
            <Suspense fallback={<div className="editorwrap" />}>
              <FileView key={t.path} path={t.path} outside={outsideWord.current} onOpenLink={openLink} onEditCopy={wordCopy} toast={toast} />
            </Suspense>
          </ErrorBoundary>
        )}


        {t?.kind === 'library' && !isList(t.path) && !t.path.startsWith(JOURNAL_TAB) && !t.path.startsWith(`${LIB_TAB}nb:`) && !t.path.startsWith(WORD_TAB) && !t.path.startsWith(PDF_TAB) && (
          <Suspense fallback={<div className="editorwrap" />}>
            <LibraryView
              key={t.path}
              fileProps={fileProps} fileTags={fileTags}
              kind={DOCS_LIB.test(t.path) ? 'docs' : t.path.endsWith('files') ? 'files' : 'notebooks'}
              shelf={t.path.endsWith('boards') ? 'boards' : t.path.endsWith('forms') ? 'forms' : 'docs'}
              tree={tree} visible={modeVisible}
              onOpen={(path) => void openFile(path)}
              onOpenNotebook={(path) => (path === 'Notes' ? void setSettings({ sideTab: 'notebooks', sideFolded: false }) : openNotebookPage(path))}
              onNew={(c) => (c ? run(c)() : DOCS_LIB.test(t.path) ? void newFile('Docs', 'ddoc') : t.path.endsWith('files') ? void newFile('Files', 'txt') : void newNotebook())}
              onNewSection={(nb) => { setSettings({ notebook: nb, sideTab: 'notebooks' }); void newFolder(nb); }}
              menuFor={menuFor}
            />
          </Suspense>
        )}

        {t && b && t.kind === 'canvas' && (
          <Suspense fallback={<div className="editorwrap" />}>
            <CanvasView key={`${t.path}#${b.rev ?? 0}`} docKey={t.path} doc={b.doc} onChange={(d) => { b.doc = d; queueSave(t.path); bump(); }} />
          </Suspense>
        )}

        {t?.kind === 'graph' && (
          <Suspense fallback={<div className="editorwrap" />}>
            <GraphView
              files={galaxyFiles}
              links={linkIndex}
              tagColors={galaxyTagColors}
              current={panes.flatMap((pp) => pp.tabs).find((x) => x.kind === 'md' || x.kind === 'ddoc')?.path ?? null}
              onOpen={(path) => void openFile(path, { pane: panes.length > 1 ? (pi === 0 ? 1 : 0) : pi })}
              onTag={(tg) => setActiveTag(tg)}
              updraft={{ on: !!s.galaxyUpdraft, ready: updraftReady(), toggle: () => setSettings({ galaxyUpdraft: !s.galaxyUpdraft }) }}
              onOpenUpdraft={(target: string) => void openLink(target)}
            />
          </Suspense>
        )}

        {t && b && t.kind === 'form' && (
          <Suspense fallback={<div className="editorwrap" />}>
            <FormView docKey={t.path} doc={b.doc} onChange={(d) => { b.doc = d; queueSave(t.path); bump(); }}
              onOpen={(path) => void openFile(path, { pane: panes.length > 1 ? (pi === 0 ? 1 : 0) : pi })}
              onFiles={() => void refresh()} />
          </Suspense>
        )}

        {t && b && t.kind === 'base' && (
          <Suspense fallback={<div className="editorwrap" />}>
            {baseView(t.path, b, pi)}
          </Suspense>
        )}

        {t && b && t.kind !== 'base' && t.kind !== 'canvas' && t.kind !== 'form' && (
          <div className="statusbar">
            {propsPop === pi && propsPanel(t.path, b, pi)}
            {sessions.current.has(t.path) && !homeRoot(t.path) && (
              <button className="sharechip" title="Shared live. Click for the link and who's here." onClick={() => shareBox(t.path)}>
                <span className="dotlive" />Live{(peers[t.path] ?? []).map((x) => <span key={x.id} className="peerdot" style={{ background: x.color }} title={x.name} />)}
              </button>
            )}
            {metaBars(t, b, pi)}
            {(() => {
              const back = backlinks(t.path);
              const out = linkIndex[t.path]?.length ?? 0;
              const lp = s.linksPanel !== false && layout !== 'phone'; // on = the count opens the Links panel
              return (back.length || out || lp) ? (
                <button title={lp ? 'Links' : 'Notes that link here'} onClick={(e) => lp ? run('links')() : openMenu(e, back.length
                  ? back.map((p) => ({ label: shortName(p), hint: dirName(p), icon: <LinkIcon {...I} />, run: () => void openFile(p), peek: p }))
                  : [{ label: 'Nothing links here yet', disabled: true }])}>
                  <LinkIcon className="icon" style={{ width: 12, height: 12, verticalAlign: -1 }} /> {back.length} linked here · {out} out
                </button>
              ) : null;
            })()}
            {s.grammarOn && (t.kind === 'md' || t.kind === 'txt' || t.kind === 'ddoc') && <Suspense fallback={null}><GrammarChip path={t.path} /></Suspense>}
            <span>{b.words.toLocaleString()} {b.words === 1 ? 'word' : 'words'}</span>
            {!fresh && <span>{b.chars.toLocaleString()} characters</span>}
            {t.kind !== 'ddoc' ? (!fresh || t.kind === 'txt') && <span>Ln {c.line}, Col {c.col}{c.sel ? ` (${c.sel} selected)` : ''}</span> : <i className="pgslot" />}
            <span className="grow" />
            {isExt(t.path) && <span title={t.path.slice(EXT.length)}>Outside Drift folder</span>}
            {!fresh && t.kind === 'ddoc' && s.historyOn !== false && !isExt(t.path) && <button title={VH} onClick={run('history')}><HistoryIcon className="icon" style={{ width: 12, height: 12, verticalAlign: -1 }} /> History</button>}
            {(!fresh || t.kind === 'txt') && <span>{t.kind === 'txt' && /\.(ya?ml|json|xml|ini|cfg|toml)$/i.test(t.path) ? ({ yml: 'YAML', yaml: 'YAML', cfg: 'INI' } as Record<string, string>)[t.path.split('.').pop()!.toLowerCase()] ?? t.path.split('.').pop()!.toUpperCase() : KIND_LABEL[t.kind]}</span>}
            {!fresh && <span className={b.state === 'saved' ? 'saved' : 'dirty'}>{b.state === 'saved' ? 'Saved' : 'Saving…'}</span>}
            {t.kind === 'ddoc' ? (
              <ZoomControl value={s.docZoom === 'fit' ? docZoomShown[pi] ?? 100 : s.docZoom} fit={s.docZoom === 'fit'} canFit
                onSet={(n) => setSettings({ docZoom: n })} onFit={() => setSettings({ docZoom: 'fit' })} />
            ) : !edgeIn(t, pi) && (
              <ZoomControl value={s.noteZoom} fit={false} canFit={false} onSet={(n) => setSettings({ noteZoom: n })} onFit={() => {}} />
            )}
          </div>
        )}
      </section>
    );
  }

  const inboxOn = !!cur && cur.kind === 'inbox';
  // Tidy top bar: the folders the open page sits in, before its name (Install Department › Daily › Log). Not for Home, libraries or outside files.
  return (
    <div className={`app${s.sideFolded ? ' nomenu' : ''}`}>
      <div className="titlebar" data-tauri-drag-region onDoubleClick={(e) => { if (e.target === e.currentTarget) void windowAction('max'); }}>
        {/* Opens or hides the left menu. CSS shows it on tablets and phones, and on a computer in the clean look (where the menu's own button is hidden). */}
        <button className="iconbtn hamburger" title="Left menu (Ctrl+\)" onClick={run('fold')}><PanelLeft {...I} /></button>
        {!fresh && <div className="brand" data-tauri-drag-region><DriftMark />Drift</div>}
        {/* Back / forward through the tabs you looked at (same as Alt+←/→ and the mouse side buttons). One arrow icon, flipped for Back. */}
        <button className="iconbtn hist back" title="Back (Alt+←)" onClick={() => goHistory(-1)}><ArrowRight {...I} /></button>
        <button className="iconbtn hist" title="Forward (Alt+→)" onClick={() => goHistory(1)}><ArrowRight {...I} /></button>
        {layout === 'phone' && <button className="iconbtn phonemenu" title="Menu" onClick={(e) => phoneMenu(e.currentTarget)}><MoreHorizontal {...I} /></button>}
        {!fresh && <>
        <button className="menubtn" onClick={(e) => fileMenu(e.currentTarget)}>File</button>
        <button className="menubtn" onClick={(e) => editMenu(e.currentTarget)}>Edit</button>
        <button className="menubtn" onClick={(e) => viewMenu(e.currentTarget)}>View</button>
        {/* data-tb: the tidy top bar (Settings > Look) puts these groups in a new order with CSS; off = the order written here. */}
        <button className="menubtn" data-tb="m3" title="Every tool in Drift" onClick={(e) => appsMenu(e.currentTarget)}>Apps</button>
        <button className="menubtn" data-tb="m2" onClick={(e) => insertMenu(e.currentTarget)}>Insert</button>
        <button className="menubtn" data-tb="m2" onClick={(e) => formatMenu(e.currentTarget)}>Format</button>
        <button className="menubtn" data-tb="tags" onClick={(e) => tagsMenu(e.currentTarget)}>Tags</button>
        <button className="menubtn" data-tb="m4" onClick={(e) => helpMenu(e.currentTarget)}>Help</button>
        <span className="sep-v" data-tb="r" />
        </>}
        {!fresh && s.homeOn !== false && <button data-tb="r" className={`iconbtn${cur?.kind === 'home' || (s.homePath && cur?.path === s.homePath) ? ' on' : ''}`} title="Home" onClick={() => openHome()}><House {...I} /></button>}
        {!fresh && <span className="openhome" data-tb="r">
          <button className="iconbtn" title="Open a file (Ctrl+O)" onClick={run('open')}><FolderOpen {...I} /></button>
          <button className="iconbtn chev" title="Home: favorites and recent files" onClick={(e) => homeMenu(e.currentTarget)}><ChevronDown {...I} /></button>
        </span>}
        {s.autosave === false && <button data-tb="r" className="iconbtn" title="Save (Ctrl+S)" disabled={!hasDoc} onClick={run('save')}><Save {...I} /></button>}
        {(!fresh || s.autosave === false) && <button data-tb="r" className={`savechip${s.autosave === false ? ' off' : ''}${dirty ? ' dirty' : ''}`}
          aria-label="Auto save" aria-pressed={s.autosave !== false}
          title={`Auto save: ${s.autosave === false ? (dirty ? 'off, unsaved changes. Ctrl+S saves' : 'off. Ctrl+S saves') : 'on, saves as you type'}${lastSaved ? ` (last saved ${new Date(lastSaved).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })})` : ''}. Click to turn ${s.autosave === false ? 'on' : 'off'}.`}
          onClick={() => { const on = getSettings().autosave === false; setSettings({ autosave: on }); toast(on ? 'Autosave on' : 'Autosave off. Ctrl+S saves.'); if (on) void flushAll(); }}>
          {s.autosave === false ? <RefreshCwOff {...I} /> : <RefreshCw {...I} />}
        </button>}
        {!fresh && <button data-tb="r" className="iconbtn" title="Print (Ctrl+P)" disabled={!hasDoc} onClick={run('print')}><Printer {...I} /></button>}
        {!fresh && <span className="sep-v" data-tb="sepx" />}
        {(!fresh || spaces.length > 1) && <button className="spacebtn" data-tb="sp" title={`${fresh ? 'Tab sets' : 'Workspaces'}: each keeps its own tabs and panes. Ctrl+Alt+1..9 to switch, Ctrl+Alt+T for a new one.`}
          onClick={(e) => spaceMenu(e.currentTarget)}>
          <LayoutGrid {...I} /><span className="spacename">{spaces[spaceIdx]?.name ?? 'Main'}</span>
          {spaces.length > 1 && <span className="spacecount">{spaceIdx + 1}/{spaces.length}</span>}
          <ChevronDown {...I} />
        </button>}
        {updReady && <button className="updpill" data-tb="sp" title={`Drift ${updReady} is ready. Click to install; Drift restarts in a few seconds.`} onClick={() => void runUpdateCheck()}><Download {...I} />Update ready</button>}
        <div className="drag" data-tauri-drag-region />
        {fresh ? null : titleEdit && cur && canRenameTitle ? (
          <input className="titleinput" autoFocus defaultValue={shortName(cur.path)} onFocus={(e) => e.target.select()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); setTitleEdit(false); void renameDone(cur.path, (e.target as HTMLInputElement).value); }
              if (e.key === 'Escape') setTitleEdit(false);
            }}
            onBlur={(e) => { setTitleEdit(false); if (e.target.value.trim() && e.target.value !== shortName(cur.path)) void renameDone(cur.path, e.target.value); }} />
        ) : (
          <div className={`title${canRenameTitle ? ' renamable' : ''}`} title={canRenameTitle ? 'Click to rename' : undefined}
            onClick={() => { if (canRenameTitle) setTitleEdit(true); }} {...(canRenameTitle ? {} : { 'data-tauri-drag-region': true })}>
            {cur ? shortName(cur.path) : 'Drift'}{dirty ? ' •' : ''}
          </div>
        )}
        <div className="drag" data-tauri-drag-region />
        {/* Share is part of Drift: the button is always here (the box explains the one-time relay setup if it isn't done).
            In the new look it's on the line above the page. */}
        {!fresh && (
          <button data-tb="end" className={`iconbtn${cur && sessions.current.has(cur.path) ? ' on' : ''}`} title={cur && sessions.current.has(cur.path) ? 'Shared live: see who is here, copy the link' : 'Share this note so someone can edit it with you'}
            disabled={!cur || !['md', 'txt', 'ddoc'].includes(cur.kind)} onClick={() => { if (cur) shareBox(cur.path); }}>
            <Users {...I} />{cur && peers[cur.path]?.length ? <span className="peercount">{peers[cur.path].length + 1}</span> : null}
          </button>
        )}
        {(shareReady() || notifs.length > 0) && <button data-tb="end" className={`iconbtn bell${notifs.length ? ' on' : ''}`} title={notifs.length ? `${notifs.length} new @mention${notifs.length > 1 ? 's' : ''}` : 'Mentions'} onClick={(e) => bellMenu(e.currentTarget)}>
          <Bell {...I} />{notifs.length ? <span className="badge">{notifs.length}</span> : null}
        </button>}
        {isTauri && !isIOS && !isMac && (
          <>
            <button className="winbtn" data-tb="end" title="Minimize" onClick={() => void windowAction('min')}><Minus {...I} /></button>
            <button className="winbtn" data-tb="end" title="Maximize" onClick={() => void windowAction('max')}><Square className="icon" style={{ width: 14 }} /></button>
            <button className="winbtn close" data-tb="end" title="Close" onClick={() => void flushAll().then(() => windowAction('close'))}><X {...I} /></button>
          </>
        )}
      </div>

      <div className={`body${mobile && (drawer || (layout === 'phone' && !cur)) ? ' drawer-open' : ''}`}>
        {mobile && drawer && <div className="drawerscrim" onClick={() => setDrawer(false)} />}
        {fresh && (mobile || !s.sideFolded) && <Suspense fallback={<nav className="side f-side" />}>
          <Side tree={tree} activePath={cur?.path ?? null} at={cur?.kind === 'home' ? 'home' : inboxOn ? 'quick' : cur?.path === ALL_TAB ? 'all' : cur?.path === TRASH_TAB ? 'trash' : cur?.path === REMIND_TAB ? 'reminders' : journalOn && journalOf(cur?.path) ? 'journal' : null} here={selectedDir} quickCount={inboxItems.length} conflicts={conflicts.length}
            expanded={expanded} renaming={renaming} favorites={s.favorites ?? []} fileProps={fileProps} workspaces={workspaces} ws={ws}
            onSpace={openWorkspace} onWs={(v) => setOverlay({ type: 'ws', view: v })} onImport={() => void importWs()} folders={spaceFolderList} status={spaceStatus} onFind={() => setOverlay({ type: 'palette', initial: '' })} onNew={newMenu}
            onHome={homeShown() ? () => openHome() : undefined} onAll={() => openList(ALL_TAB)} onTrash={() => openList(TRASH_TAB)} onReminders={remindOn ? () => openList(REMIND_TAB) : undefined} late={remindOn ? allDue().filter((d) => !d.r.done && d.r.when < localStamp(new Date())).length : 0}
            list={cur?.path.startsWith(TAG_TAB) ? { tag: cur.path.slice(TAG_TAB.length) } : cur?.path.startsWith(COLL_TAB) ? { coll: cur.path.slice(COLL_TAB.length) } : null}
            tags={tagList} fileTags={fileTags} onTag={(n) => openList(TAG_TAB + n)} onNewTag={() => setOverlay({ type: 'tag', edit: null })} tagMenu={tagMenu}
            onColl={(id) => openList(COLL_TAB + id)} onNewColl={() => void newColl()} collMenu={collMenu} onCollAdd={(c, l) => void addToColl(c, l)}
            onFav={(l) => { const f = getSettings().favorites ?? [], add = l.filter((x) => !f.includes(x)); if (add.length) setSettings({ favorites: [...f, ...add] }); }}
            onTemplate={run('template')} onImportPages={run('import')} onTools={toolsMenu} onHelp={helpMenu}
            onQuick={() => openInbox()} onJournal={journalOn ? () => void openDay(isoDay(new Date())) : undefined} onSettings={() => setOverlay({ type: 'settings', tab: 'look' })}
            onToggleDir={(d) => { if (!d.startsWith('~')) setSelectedDir(d); setExpanded((prev) => { const n = new Set(prev); if (n.has(d)) n.delete(d); else n.add(d); return n; }); }}
            onOpen={(x) => void openFile(x)} onNewFolder={(d) => void newFolder(d)} onNewPage={(d) => { setSelectedDir(d); setExpanded((prev) => new Set(prev).add(d)); void newFile(d, 'md'); }}
            onMove={(x, d) => void move(x, d)} onDropFiles={(x, d) => void dropFiles(x, d)} onRenameDone={(x, n) => void renameDone(x, n)} onConflicts={() => setOverlay({ type: 'palette', initial: 'sync-conflict' })} menuFor={menuFor} bulk={bulk} />
        </Suspense>}
        {!fresh && <Suspense fallback={<aside className="side" />}><Sidebar
          tree={tree} folded={mobile ? false : s.sideFolded} activePath={cur?.path ?? null} selectedDir={selectedDir} inboxOn={inboxOn} inboxCount={inboxItems.length}
          conflicts={conflicts.length}
          sectionsOpen={s.sectionsOpen}
          onToggleSection={(n) => {
            if (SECTIONS.includes(n)) setSelectedDir(n);
            setSettings({ sectionsOpen: { ...s.sectionsOpen, [n]: !(s.sectionsOpen[n] ?? true) } });
          }}
          onShowConflicts={() => setQuery('conflict')}
          expanded={expanded} renaming={renaming}
          query={query} onQuery={setQuery} hits={hits} searchRef={searchRef}
          hitsTitle={activeTag && !query ? `#${activeTag} · ${hits.length}` : undefined}
          onClearHits={() => setActiveTag(null)}
          fileTags={fileTags} tags={tagList} activeTag={activeTag}
          onToggleFold={() => (mobile ? setDrawer(false) : setSettings({ sideFolded: !s.sideFolded }))}
          onToggleDir={(p) => {
            setSelectedDir(p);
            setExpanded((prev) => { const n = new Set(prev); if (n.has(p)) n.delete(p); else n.add(p); return n; });
          }}
          onOpen={(p) => void openFile(p)}
          onOpenInbox={() => openInbox()}
          onMove={(f, d) => void move(f, d)}
          onDropFiles={(f, d) => void dropFiles(f, d)}
          onRenameDone={(p, n) => void renameDone(p, n)}
          menuFor={menuFor}
          onNewIn={(dir, k) => {
            if (k === 'folder') void newFolder(dir);
            else if (k === 'base') void newBase();
            else { setSelectedDir(dir); void newFile(dir, k); }
          }}
          onNewNote={() => void newFile(dirFor('md'), 'md')}
          onNewFolder={() => void newFolder(folderParent())}
          onCommands={() => setOverlay({ type: 'palette', initial: '>' })}
          onSettings={() => setOverlay({ type: 'settings', tab: 'look' })}
          onPlugins={() => setOverlay({ type: 'settings', tab: 'plugins' })}
          tools={tools}
          onQuick={() => setOverlay({ type: 'quick' })}
          onOpenLibrary={(k) => openLibrary(k)}
          libraryOn={cur?.kind === 'library' ? (cur.path.endsWith('docs') ? 'docs' : cur.path.endsWith('files') ? 'files' : 'notebooks') : null}
          onNewKind={(dir, k) => {
            if (k === 'canvas') void newCanvas(dir);
            else setOverlay({ type: 'templates', dir: dir ?? 'Docs' });
          }}
          onNewNotebook={() => void newNotebook()}
          blankMenu={blankMenu}
          onOpenNotebookPage={(nb) => openNotebookPage(nb)}
          visible={modeVisible}
          modes={s.modesOn !== false ? { list: modes, current: s.mode ?? null, onSwitch: (id) => setSettings({ mode: id }), onEdit: () => setOverlay({ type: 'modes' }) } : null}
          bulk={bulk}
        /></Suspense>}
        {!mobile && !s.sideFolded && (
          <div className="sideresize" title="Drag to make the left menu wider or narrower. Double-click to reset." onPointerDown={startSideResize}
            onDoubleClick={() => { setSettings({ sideResized: false }); document.documentElement.style.removeProperty('--side-w'); }} />
        )}
        <div className="workcol">
          <main ref={panesEl} className={`panes lay-tree${panes.length > 1 ? ' split' : ''}`}
            onDragOver={(e) => {
              const z = snapZone(e);
              if (z) { e.preventDefault(); setDropPane(null); }
              setSnapAt(z ? z.join(',') : '');
            }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setSnapAt(''); }}
            onDrop={(e) => {
              const z = snapZone(e);
              setSnapAt('');
              if (!z) return;
              e.preventDefault(); setDropPane(null); setDropTab(null);
              const paneData = e.dataTransfer.getData(PANE_DRAG);
              if (paneData) return void snapMove({ pane: paneData }, z);
              const tabData = e.dataTransfer.getData(TAB_DRAG);
              if (tabData) { const [fp, id] = tabData.split('|'); void snapMove({ from: Number(fp), tab: id }, z); }
            }}>
            {panes.map((p, i) => renderPane(p, i))}
            {snapAt && <div className="snapghost" data-at={snapAt} />}
            {placed.bars.map((bar) => (
              <div key={bar.key} data-bar={bar.key} className={`splitter ${bar.dir === 'row' ? 'across' : 'down'}`} role="separator"
                style={PT.boxVars(bar.box) as React.CSSProperties} title="Drag to resize. Double-click: same size."
                onPointerDown={(e) => dragBar(e, bar)} onDoubleClick={() => evenBar(bar)} />
            ))}
          </main>
          {readBar && <Suspense fallback={null}><ReadPlayer toast={toast} onSettings={() => setOverlay({ type: 'settings', tab: 'editor' })} /></Suspense>}
          {layoutPick && (
            <Suspense fallback={null}>
              <LayoutPicker at={layoutPick} current={ptree} panes={panes.length} max={MAX_PANES} onClose={() => setLayoutPick(null)} onPick={applyLayout}
                onAction={(a) => (a === 'right' ? splitPane('row') : a === 'down' ? splitPane('col') : a === 'even' ? setPtree((t) => PT.even(t)) : closePane())} />
            </Suspense>
          )}
        </div>
        {s.grammarOn && s.grammarPanel && <Suspense fallback={null}><GrammarPanel onSettings={() => setOverlay({ type: 'settings', tab: 'grammar' })} /></Suspense>}
      </div>
      {s.grammarOn && <Suspense fallback={null}><GrammarLayer /></Suspense>}
      <div className="bottomgap" />
      {focusMode && cur && <Suspense fallback={null}><FocusOverlay path={cur.path} words={buffers.current.get(cur.path)?.words ?? 0} onExit={() => setFocusMode(false)} /></Suspense>}

      {embedSpots.length > 0 && <Suspense fallback={null}><PageEmbeds spots={embedSpots} stamp={(p) => findPages.find((x) => x.path === p)?.modified ?? 0} onOpen={(p) => void openFile(p)}
        table={(p) => { const b = buffers.current.get(p); return b ? <Suspense fallback={null}>{baseView(p, b, focused)}</Suspense> : null; }} /></Suspense>}
      {fresh && !s.freshBar && !focusMode && <Suspense fallback={null}><SelectBar onAct={formatPicked} onRead={s.readAloud ? () => void readAloud('sel') : undefined} /></Suspense>}
      {fresh && overlay?.type === 'palette' && <Suspense fallback={null}><Find key={overlay.initial} initial={overlay.initial} pages={findPages} recents={s.recents ?? []} commands={findCommands} home={ws?.home ?? null} workspaces={workspaces} notes={s.notesName?.trim() || 'My notes'} tags={fileTags}
        inside={searchPages} newIn={here() ? `in ${inWords(here())}` : 'not in a folder'} onOpen={(x, split, q) => { if (q && /\.pdf$/i.test(x)) window.driftPdfFind = { path: x, q }; void openFile(x, { split }).then(() => window.dispatchEvent(new Event('drift-pdf-find'))); }} onMake={(n) => void makeNamed(n)} onClose={() => setOverlay(null)} /></Suspense>}
      {!fresh && overlay?.type === 'palette' && <Suspense fallback={null}><Palette items={paletteItems} initial={overlay.initial} onClose={() => setOverlay(null)} /></Suspense>}
      {overlay?.type === 'quick' && <Suspense fallback={null}><QuickNote onSave={(t) => void quickSave(t)} onClose={() => setOverlay(null)} /></Suspense>}
      {overlay?.type === 'keys' && <Suspense fallback={null}><ShortcutSheet tab={overlay.tab} list={commands.filter((c) => c.keys).map((c) => ({ keys: c.keys!, title: c.title })).concat([{ keys: 'Ctrl+.', title: 'Grammar: suggestion at the cursor' }, { keys: 'Ctrl+Alt+N', title: 'Quick note from any app' }, { keys: 'Ctrl+Z', title: 'Undo' }, { keys: 'Ctrl+Shift+Z', title: 'Redo' }])} onClose={() => setOverlay(null)} /></Suspense>}
      {harbors && <Suspense fallback={null}><StartPage onClose={() => setHarbors(false)} /></Suspense>}
      {dueCards.length > 0 && <Suspense fallback={null}><RemindCards due={dueCards} onOpen={(d) => { setDueCards((c) => c.filter((x) => x.key !== d.key)); void remindOpen(d.path, d.r.line || undefined); }}
        onDone={(d) => void remindDone(d)} onSnooze={remindSnooze} onClose={(d) => setDueCards((c) => c.filter((x) => x.key !== d.key))} /></Suspense>}
      {publishAsk && <Suspense fallback={null}><PublishBox path={publishAsk} title={shortName(publishAsk)} onClose={() => setPublishAsk(null)} toast={toast}
        onOpen={(u) => void openLink(u)}
        html={async () => { await flush(publishAsk); const b = buffers.current.get(publishAsk); return mdOut(b ? b.text : await fs.readText(publishAsk), publishAsk); }} /></Suspense>}
      {repeatAsk && <Suspense fallback={null}><RepeatBox name={shortName(repeatAsk)} dir={dirName(repeatAsk)} folders={pickFolders()} start={repeats?.find((r) => r.source === repeatAsk)}
        onClose={() => setRepeatAsk(null)} onSave={(r) => { const at = repeatAsk; setRepeatAsk(null);
          // Starting today counts as made, so the first copy comes on the next repeat day, not right now.
          const old = repeats?.find((x) => x.source === at);
          void saveRepeats([...(repeats ?? []).filter((x) => x.source !== at), { source: at, ...r, last: old?.last ?? today() }]);
          toast('It will repeat. See Others › Reminders.'); }} /></Suspense>}
      {iconPick && <Suspense fallback={null}><IconPick x={iconPick.x} y={iconPick.y}
        current={String((buffers.current.get(iconPick.path)?.props ?? fileProps[iconPick.path] ?? {}).icon ?? '')}
        onClose={() => setIconPick(null)} onPick={(v) => { const at = iconPick.path; setIconPick(null); void setOneProp(at, 'icon', (v ?? undefined) as PropValue); }} /></Suspense>}
      {overlay?.type === 'settings' && <Suspense fallback={null}><SettingsDialog tab={overlay.tab} plugins={BUILTIN_PLUGINS} onClose={() => setOverlay(null)} onCheckUpdates={() => void runUpdateCheck()} onOpenFile={(p) => { setOverlay(null); void refresh().then(() => openFile(p)); }} /></Suspense>}
      {overlay?.type === 'history' && <Suspense fallback={null}><HistoryDialog path={overlay.path} shared={sessions.current.has(overlay.path)} canRestore={['md', 'txt', 'ddoc'].includes(kindOf(overlay.path) ?? '')}
        plain={(raw) => (kindOf(overlay.path) === 'ddoc' ? docText(raw) : kindOf(overlay.path) === 'md' ? splitFrontMatter(raw).body : raw)}
        onRestore={(raw) => restoreVersion(overlay.path, raw)} onOpenFile={(p) => { setOverlay(null); void refresh().then(() => openFile(p)); }} onClose={() => setOverlay(null)} /></Suspense>}
      {overlay?.type === 'print' && <Suspense fallback={null}><PrintDialog job={overlay.job} onClose={() => setOverlay(null)} /></Suspense>}
      {overlay?.type === 'link' && (
        <Suspense fallback={null}><LinkDialog initial={overlay.initial} onDone={overlay.resolve}
          files={allPathsRef.current.filter((p) => kindOf(p) && !p.startsWith('.')).map((p) => ({ path: p, name: baseName(p), folder: dirName(p) }))} /></Suspense>
      )}
      {(overlay?.type === 'share' || overlay?.type === 'join') && (
        <Suspense fallback={null}>
          <SharePanel mode={overlay.type} title={overlay.type === 'share' ? shortName(overlay.path) : ''} configured={overlay.type === 'join' || shareReady()}
            code={overlay.type === 'join' ? overlay.code : undefined} site={siteOf()}
            room={overlay.type === 'share' ? sharedMap[overlay.path]?.room : undefined} kind={overlay.type === 'share' ? buffers.current.get(overlay.path)?.kind : undefined}
            shared={overlay.type === 'share' && sessions.current.has(overlay.path)}
            invite={overlay.type === 'share' && sharedMap[overlay.path] ? `drift-share:${btoa(unescape(encodeURIComponent(JSON.stringify({ s: shareConf().server, k: inviteKey(), r: sharedMap[overlay.path].room, t: shortName(overlay.path) }))))}` : null}
            peers={overlay.type === 'share' ? peers[overlay.path] ?? [] : []}
            onStart={() => (overlay.type === 'share' ? startShare(overlay.path) : Promise.resolve())}
            onStop={() => { if (overlay.type === 'share') void stopShare(overlay.path); setOverlay(null); }}
            onJoin={(code) => joinShare(code)}
            onSettings={() => setOverlay({ type: 'settings', tab: 'sharing' })}
            onClose={() => setOverlay(null)} />
        </Suspense>
      )}
      {overlay?.type === 'ws' && (
        <Suspense fallback={null}>
          <Workspaces view={overlay.view} workspaces={workspaces} folders={spaceFolderList} status={spaceStatus} hub={hub} desktop={!mobile && !isIOS} onChange={setWorkspaces} onClose={() => setOverlay(null)}
            onSwitch={openWorkspace} onFolders={loadSpaceFolders} onReveal={(d) => void revealInFolder(d)} onView={(v) => setOverlay({ type: 'ws', view: v })} onPageInvite={async (c) => { await joinShare(c); }} />
        </Suspense>
      )}
      {overlay?.type === 'modes' && (
        <Suspense fallback={null}>
          <ModesDialog modes={modes} current={s.mode ?? null} onChange={updateModes} onClose={() => setOverlay(null)}
            onSwitch={(id) => setSettings({ mode: id })} />
        </Suspense>
      )}
      {overlay?.type === 'updraft' && (
        <Suspense fallback={null}>
          <UpdraftPanel mode={overlay.mode} target={overlay.target} onClose={() => setOverlay(null)}
            onLink={(target, title) => { setOverlay(null); setTimeout(() => insertUpdraftLink(target, title), 30); }}
            onCopyToNote={(title, text) => { setOverlay(null); void (async () => {
              const path = await freeName('Notes', `${safeName(title)}.md`);
              await fs.writeText(path, `# ${title}\n\nFrom Updraft: [[${overlay.target}|${title.replace(/[\]|]/g, ' ')}]]\n\n${text}\n`);
              await refresh(); await openFile(path);
            })(); }} />
        </Suspense>
      )}
      {overlay?.type === 'templates' && (
        <Suspense fallback={null}>
          <TemplatePicker onClose={() => setOverlay(null)}
            onPick={(name, html, page) => { const dir = overlay.dir; setOverlay(null); void newFromTemplate(dir, name, html, page); }} />
        </Suspense>
      )}
      {overlay?.type === 'import' && (
        <Suspense fallback={null}>
          <ImportDialog folders={allFolders} defaultInto={selectedDir || 'Notes'} onClose={() => setOverlay(null)}
            onDone={async (rep) => {
              await refresh();
              void scanTags();
              toast(`Imported ${rep.notes} notes, ${rep.docs} docs, ${rep.files} files${rep.skipped.length ? ` (skipped ${rep.skipped.length})` : ''}`);
            }} />
        </Suspense>
      )}
      {overlay?.type === 'export' && (
        <Suspense fallback={null}>
          <ExportDialog folders={allFolders} onClose={() => setOverlay(null)}
            current={cur && (cur.kind === 'md' || cur.kind === 'txt' || cur.kind === 'ddoc') ? { title: shortName(cur.path), kind: cur.kind } : null}
            onExportCurrent={(f) => void exportCurrent(f)} />
        </Suspense>
      )}
      {overlay?.type === 'tag' && (
        <TagEditor
          initial={overlay.edit ? { name: overlay.edit, color: colorOf(overlay.edit) } : null}
          existing={Object.keys(tagStore.tags)}
          onClose={() => setOverlay(null)}
          onSave={(name, color) => {
            const target = overlay.thenAddTo;
            void saveTag(overlay.edit, name, color).then(() => {
              for (const tp of target ? (Array.isArray(target) ? target : [target]) : []) {
                const curTags = buffers.current.get(tp)?.tags ?? fileTags[tp] ?? [];
                if (!curTags.includes(name)) void setTagsFor(tp, [...curTags, name]);
              }
            });
          }}
        />
      )}
      <PrintRoot />
      <GlobalLayers />
    </div>
  );
}


/** Markdown preview, with note pictures loaded from the attachments folder. */
function Preview({ path, text, onLink, embeds }: { path: string; text: string; onLink(target: string): void; embeds?: DeepApi }) {
  const ref = useRef<HTMLDivElement>(null);
  const [html, setHtml] = useState('');
  const deep = !!embeds;
  const shown = useRef(''); // the page whose Preview is showing
  useEffect(() => {
    let live = true;
    const run = () => {
    // Heading links on: [[Page#Heading]] keeps its heading and ![[Page]] gets an embed spot (filled in below, after the page shows).
    if (deep) void import('./lib/deepLinks').then((d) => mdToHtml(d.prepMarkdown(text))).then((h) => { if (live) { shown.current = path; setHtml(h); } });
    else void mdToHtml(text.replace(/(?<!!)\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|([^\]\n]+))?\]\]/g, (_m, t: string, alias?: string) =>
      `<a class="wikilink" href="#" data-target="${t.trim().replace(/"/g, '&quot;')}">${(alias ?? t).trim()}</a>`)).then((h) => { if (live) { shown.current = path; setHtml(h); } });
    };
    // A page with a diagram from text: redraw 300 ms after typing stops (the last picture stays meanwhile). Other pages: at once.
    // "Already shown" counts from the first render being asked for, not from it landing: typing during Mermaid's first load waits too.
    const again = shown.current === path;
    shown.current = path;
    const wait = again && /^\s*(`{3,}|~{3,})\s*mermaid/m.test(text) ? window.setTimeout(run, 300) : (run(), 0);
    return () => { live = false; clearTimeout(wait); };
  }, [text, deep]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (embeds && el.querySelector('span.pgembed')) void import('./lib/deepLinks').then((d) => d.fillEmbeds(el, d.makeHost(path, embeds)));
    const urls: string[] = [];
    el.querySelectorAll('img').forEach(async (img) => {
      const src = img.getAttribute('src') ?? '';
      if (/^(data:|https?:|blob:)/.test(src) || isExt(path)) return;
      // Next to the note first, then from the top of the folder (Obsidian-style ![[Docs/Diagrams/x.drawio.svg]]).
      for (const at of [join(dirName(path), decodeURI(src)), decodeURI(src)]) {
        try {
          if (!(await fs.exists(at))) continue;
          const bytes = await fs.readBytes(at);
          const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: ext(src) === 'svg' ? 'image/svg+xml' : `image/${ext(src)}` }));
          urls.push(url);
          img.src = url;
          break;
        } catch { /* try the next place */ }
      }
    });
    el.querySelectorAll('input[type=checkbox]').forEach((c) => c.setAttribute('disabled', ''));
    // Audio clips and Updraft dictations as chips with a waveform.
    el.querySelectorAll('img').forEach((img) => {
      const src = img.getAttribute('src') ?? '';
      if (!isAudio(src)) return;
      img.replaceWith(audioChip(img.getAttribute('alt') || baseName(decodeURI(src)), async () => {
        const bytes = await fs.readBytes(join(dirName(path), decodeURI(src)));
        return URL.createObjectURL(new Blob([bytes as BlobPart]));
      }));
    });
    el.querySelectorAll<HTMLAnchorElement>('a.wikilink').forEach((a) => {
      const t = a.dataset.target ?? '';
      if (t.startsWith('updraft:dictation/')) a.replaceWith(dictationChip(a.textContent || 'dictation', dictationTime(t), () => onLink(t)));
    });
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [html, path]);
  return <div ref={ref} className="preview" dangerouslySetInnerHTML={{ __html: html }}
    onDoubleClick={(e) => { const d = (e.target as HTMLElement).closest<HTMLImageElement>('img.diagramimg')?.dataset.diagram; if (d) { e.preventDefault(); onLink(`drift:${encodeURI(d)}`); } }}
    onClick={(e) => {
      const a = (e.target as HTMLElement).closest('a');
      if (!a) return;
      e.preventDefault();
      onLink(a.dataset.target ?? a.getAttribute('href') ?? '');
    }} />;
}
