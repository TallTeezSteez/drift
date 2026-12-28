import { lazy, Suspense, useEffect, useState } from 'react';
import { Download, Palette as PaletteIcon, Puzzle, Type, X, Info, RefreshCw, FolderOpen, CheckCircle2, AlertTriangle, CaseSensitive, Loader2, Users, SpellCheck, UserRound } from 'lucide-react';
import { useFonts } from '../lib/fonts';
import { FONT_PACKS, addPack, removePack } from '../lib/fontPacks';
import { toast, confirmBox } from './store';
import { isMac } from '../lib/platform';
import { FONTS, SIZES, setSettings, useSettings } from '../lib/settings';
import { THEMES, isDarkTheme, themeInfo, type ThemeInfo } from '../lib/themes';
import type { DriftPlugin } from '../plugins/api';
import { appVersion, autoScale, SCREENS, TEXT_SIZES } from '../lib/system';
import { fs, isTauri } from '../lib/fs';
import { HistorySettings } from './History';
import { isIOS } from '../lib/layout';

export type SettingsTab = 'account' | 'look' | 'editor' | 'grammar' | 'fonts' | 'sharing' | 'plugins' | 'sync' | 'about';

const GrammarSettings = lazy(() => import('../grammar/GrammarSettings'));
const AccountSettings = lazy(() => import('./AccountSettings'));
const ReadAloudSettings = lazy(() => import('../readaloud/ReadAloudSettings'));
const AiApps = lazy(() => import('./AiApps'));

/** The grid of looks (the shared theme folder's .themepick part; same build in every app). Picking one applies it right away. */
function ThemePicker({ value, onPick }: { value: string; onPick(t: ThemeInfo): void }) {
  const shown = THEMES;
  return (
    <div className="themepick">
      <div className="themegrid">
        {shown.map((t) => {
          const c = t.swatch;
          const vars = { '--tg': c.ground, '--tp': c.panel, '--ts': c.surface, '--tl': c.line, '--ti': c.ink, '--tm': c.muted, '--ta': c.accent } as React.CSSProperties;
          return (
            <button key={t.id} className={`themecard${t.id === value ? ' on' : ''}`} aria-pressed={t.id === value} style={vars} onClick={() => onPick(t)}>
              <span className="themeprev"><span className="tside"><i /><i /><i /></span><span className="tpane"><i /><i /><i /><b /></span></span>
              <span className="themename">{t.name}</span><span className="themeabout">{t.about}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function SettingsDialog({ tab: initial, plugins, onClose, onCheckUpdates, onOpenFile }: {
  tab: SettingsTab; plugins: DriftPlugin[]; onClose(): void; onCheckUpdates(): void; onOpenFile?(path: string): void;
}) {
  const fonts = useFonts();
  const s = useSettings();
  const [tab, setTab] = useState<SettingsTab>(initial);
  const [version, setVersion] = useState('');
  const [root, setRoot] = useState('');
  const [sync, setSync] = useState<{ root: string; syncthing: boolean; onedrive: boolean; conflicts: string[]; hidden: string[]; at_root: boolean } | null>(null);
  const [ignore, setIgnore] = useState<'ready' | 'missing' | 'needs-lines' | null>(null);
  const loadSync = async (addLines = false) => {
    if (!isTauri) return;
    const { invoke } = await import('@tauri-apps/api/core');
    setSync(await invoke('sync_info'));
    try { setIgnore((await invoke<{ ignore: 'ready' | 'missing' | 'needs-lines' }>('sync_prepare', { add: addLines })).ignore); }
    catch (e) { setIgnore('missing'); toast(`Couldn't set up the ignore list: ${String((e as Error).message ?? e)}`); }
  };
  const BIN = isMac ? 'Trash' : 'Recycle Bin';
  /** Settings conflict copies in .drift go to the Recycle Bin (Drift keeps using its own file). */
  async function binHidden(list: string[]) {
    if (!(await confirmBox(`Move to the ${BIN}?`, `${list.length} settings conflict ${list.length === 1 ? 'copy goes' : 'copies go'} to the ${BIN}. Drift keeps the settings it is using now. You can restore them from there.`, `Move to ${BIN}`, true))) return;
    let failed = 0;
    for (const p of list) await fs.trash(p).catch(() => { failed++; });
    toast(failed ? `Couldn't move ${failed} of them. Try again.` : `Moved to the ${BIN}`);
    void loadSync();
  }
  const ok = <CheckCircle2 className="icon" style={{ color: 'var(--ok)', verticalAlign: -3 }} />;
  useEffect(() => { void appVersion().then(setVersion); void fs.root().then(setRoot); void loadSync(); }, []);
  // Folders for the Forms folder picker (Docs first, then Notes and Files).
  const [folders, setFolders] = useState<string[]>([]);
  useEffect(() => {
    if (tab !== 'editor') return;
    void fs.tree().then((tree) => {
      const out: string[] = [];
      const walk = (list: typeof tree) => { for (const e of list) if (e.dir && !e.name.startsWith('.') && e.name !== 'attachments' && e.name !== 'Inbox') { out.push(e.path); walk(e.children ?? []); } };
      walk(tree);
      const rank = (p: string) => (p.startsWith('Docs') ? 0 : p.startsWith('Notes') ? 1 : 2);
      setFolders(out.filter((p) => /^(Docs|Notes|Files)(\/|$)/.test(p)).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)));
    }).catch(() => setFolders([]));
  }, [tab]);
  async function changeFolder() {
    const { invoke } = await import('@tauri-apps/api/core');
    const picked = await invoke<string | null>('pick_notes_folder');
    if (picked) { setRoot(picked); location.reload(); }
  }
  const I = { className: 'icon' };
  const nav = (id: SettingsTab, label: string, icon: React.ReactNode) => (
    <button className={`navbtn${tab === id ? ' on' : ''}`} onClick={() => setTab(id)}>{icon}{label}</button>
  );
  const plug = (id: string) => s.plugins[id] ?? { enabled: false, config: {} };
  const setPlug = (id: string, patch: Partial<{ enabled: boolean; config: Record<string, string> }>) =>
    setSettings({ plugins: { ...s.plugins, [id]: { ...plug(id), ...patch } } });

  return (
    <div className="scrim" onMouseDown={onClose}>
      <div className="dialog settings" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <header>Settings<span className="grow" /><button className="iconbtn" title="Close" onClick={onClose}><X {...I} /></button></header>
        <div className="cols">
          <nav>
            {nav('look', 'Look', <PaletteIcon {...I} />)}
            {nav('editor', 'Editor', <Type {...I} />)}
            {nav('grammar', 'Grammar', <SpellCheck {...I} />)}
            {nav('fonts', 'Fonts', <CaseSensitive {...I} />)}
            {nav('sync', 'Sync', <RefreshCw {...I} />)}
            {nav('account', 'Account', <UserRound {...I} />)}
            {nav('sharing', 'Sharing', <Users {...I} />)}
            {nav('plugins', 'Connections', <Puzzle {...I} />)}
            {nav('about', 'About & updates', <Info {...I} />)}
          </nav>
          <div className="setpane">
            {tab === 'look' && (
              <>
                <h3>Look</h3>
                <div className="field"><label>Theme<div className="hint">Pick a theme and the whole app follows it. Ctrl+Shift+L flips between your last dark and light one.</div></label>
                  <span className="muted">{themeInfo(s.theme).name}</span></div>
                <ThemePicker value={themeInfo(s.theme).id} onPick={(t) => setSettings(t.mode === 'dark' ? { theme: t.id, lastDark: t.id } : { theme: t.id, lastLight: t.id })} />
                <div className="field"><label>Pane layouts<div className="hint">Right-click the split button (or View &gt; Panes and layout) for ready-made layouts: thirds, quarters, big + small. A grip on each pane lets you drag it onto another to swap them.</div></label>
                  <label className="toggle"><input type="checkbox" checked={!!s.paneLayouts} onChange={(e) => setSettings({ paneLayouts: e.target.checked })} /><span /></label></div>
                <div className="field"><label>Home page<div className="hint">Opens first when Drift starts. Off: Drift opens the pages you had open last. Right-click any page and pick "Make this the home page" to use that one instead.</div></label>
                  <label className="toggle"><input type="checkbox" checked={!!s.freshHome} onChange={(e) => setSettings({ freshHome: e.target.checked, homeOn: e.target.checked })} /><span /></label></div>
                {s.freshHome && (
                  <div className="field"><label>Home shows</label>
                    <select value={s.homePath ? 'page' : 'dash'} onChange={(e) => { if (e.target.value === 'dash') setSettings({ homePath: '' }); }}>
                      <option value="dash">The dashboard</option>
                      {s.homePath && <option value="page">{s.homePath.split('/').pop()?.replace(/\.(md|ddoc|txt)$/i, '')}</option>}
                    </select></div>
                )}
                {s.freshHome && !s.homePath && (<>
                  <div className="field"><label>Your name<div className="hint">For the greeting at the top of Home. Leave it empty for just "Good morning".</div></label>
                    <input value={s.homeName ?? ''} placeholder="Your first name" onChange={(e) => setSettings({ homeName: e.target.value })} /></div>
                </>)}
                <div className="field"><label>Autosave<div className="hint">Off: Ctrl+S saves. Drift still saves when you close a tab or quit, so nothing is lost. Also the switch at the top right.</div></label>
                  <label className="toggle"><input type="checkbox" checked={s.autosave !== false} onChange={(e) => setSettings({ autosave: e.target.checked })} /><span /></label></div>
                <div className="field"><label>App size<div className="hint">Auto makes Drift look normal on a TV or a big monitor. Right now Auto = {Math.round(autoScale() * 100)}%.</div></label>
                  <select value={String(s.uiScale)} onChange={(e) => setSettings({ uiScale: e.target.value === 'auto' ? 'auto' : Number(e.target.value) })}>
                    <option value="auto">Auto (recommended)</option>
                    {[0.7, 0.75, 0.8, 0.85, 0.9, 1, 1.1, 1.25, 1.5].map((v) => <option key={v} value={String(v)}>{Math.round(v * 100)}%</option>)}
                  </select></div>
                <div className="field"><label>App text size<div className="hint">Makes the words bigger without making the bars and buttons bigger. Note text has its own size under Editor.</div></label>
                  <select value={String(s.textSize ?? 1.15)} onChange={(e) => setSettings({ textSize: Number(e.target.value) })}>
                    {TEXT_SIZES.map((x) => <option key={x.v} value={String(x.v)}>{x.label}</option>)}
                  </select></div>
                <div className="field"><label>Screen<div className="hint">What kind of screen this is. Auto size uses it to get Drift the right size (a 4K TV needs much more than a monitor).</div></label>
                  <select value={s.screenType ?? ''} onChange={(e) => setSettings({ screenType: e.target.value || undefined, uiScale: 'auto' })}>
                    <option value="">Not sure (guess from the screen)</option>
                    {SCREENS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
                  </select></div>
                <div className="field"><label>Docs open at<div className="hint">Fit page width sizes the page to the window, like Word.</div></label>
                  <select value={String(s.docZoom)} onChange={(e) => setSettings({ docZoom: e.target.value === 'fit' ? 'fit' : Number(e.target.value) })}>
                    <option value="fit">Fit page width</option>
                    {[75, 90, 100, 110, 125, 150].map((v) => <option key={v} value={String(v)}>{v}%</option>)}
                  </select></div>
                <div className="field"><label>Notes zoom</label>
                  <select value={s.noteZoom} onChange={(e) => setSettings({ noteZoom: Number(e.target.value) })}>
                    {[75, 90, 100, 110, 125, 150, 175, 200].map((v) => <option key={v} value={v}>{v}%</option>)}
                  </select></div>
                <div className="field"><label>Layout<div className="hint">Auto picks Tablet on iPads and touch-only screens, Phone on small screens. Computers with a mouse stay Desktop.</div></label>
                  <select value={s.layout ?? 'auto'} onChange={(e) => setSettings({ layout: e.target.value as 'auto' })}>
                    <option value="auto">Auto</option><option value="desktop">Desktop</option><option value="tablet">Tablet</option><option value="phone">Phone</option>
                  </select></div>
                <div className="field"><label>Draw with a finger<div className="hint">Auto: on tablets the pen writes and fingers scroll, like paper. On phones fingers draw.</div></label>
                  <select value={s.fingerDraw ?? 'auto'} onChange={(e) => setSettings({ fingerDraw: e.target.value as 'auto' })}>
                    <option value="auto">Auto</option><option value="on">Yes</option><option value="off">No, fingers only scroll</option>
                  </select></div>
                <div className="field"><label>Window transparency<div className="hint">See-through blur behind the app. Dark themes only.</div></label>
                  <input type="range" min={0} max={80} step={5} value={s.transparency} disabled={!isDarkTheme(s.theme)}
                    onChange={(e) => setSettings({ transparency: Number(e.target.value) })} />
                  <span style={{ width: 40, textAlign: 'right' }}>{s.transparency}%</span></div>
              </>
            )}
            {tab === 'editor' && (
              <>
                <h3>Editor</h3>
                <div className="field"><label>Forms folder<div className="hint">Where new forms are saved. Each form's answers go in a folder next to it. Right-click a folder and pick New form here to put one somewhere else. If the folder is deleted, Drift makes it again.</div></label>
                  <select value={s.formsDir || 'Docs/Forms'} onChange={(e) => setSettings({ formsDir: e.target.value === 'Docs/Forms' ? '' : e.target.value })}>
                    <option value="Docs/Forms">Docs › Forms (default)</option>
                    {s.formsDir && !folders.includes(s.formsDir) && <option value={s.formsDir}>{s.formsDir.split('/').join(' › ')}</option>}
                    {folders.filter((f) => f !== 'Docs/Forms').map((f) => <option key={f} value={f}>{f.split('/').join(' › ')}</option>)}
                  </select></div>
                <div className="field"><label>Font for notes</label>
                  <select value={s.editorFont} onChange={(e) => setSettings({ editorFont: e.target.value })}>
                    {FONTS.map((f) => <option key={f}>{f}</option>)}</select></div>
                <div className="field"><label>Text size</label>
                  <select value={s.editorSize} onChange={(e) => setSettings({ editorSize: Number(e.target.value) })}>
                    {SIZES.map((n) => <option key={n} value={n}>{n}px</option>)}</select></div>
                <div className="field"><label>Page width</label>
                  <select value={s.editorWidth} onChange={(e) => setSettings({ editorWidth: Number(e.target.value) })}>
                    <option value={680}>Narrow</option><option value={820}>Normal</option><option value={1040}>Wide</option><option value={4000}>Full</option></select></div>
                <div className="field"><label>Journal<div className="hint">A Journal row in the left menu: one page a day, with the week across the top. Pages are plain files in Notes/Journal, named by the day. Part of the new look.</div></label>
                  <label className="toggle"><input type="checkbox" checked={s.journalOn !== false} onChange={(e) => setSettings({ journalOn: e.target.checked })} /><span /></label></div>
                <div className="field"><label>Writing without symbols<div className="hint">In pages, # becomes a heading, - a dot and - [ ] a box to tick, and the ** around bold words hides. The file itself doesn't change. Off shows every symbol.</div></label>
                  <label className="toggle"><input type="checkbox" checked={s.cleanWrite !== false} onChange={(e) => setSettings({ cleanWrite: e.target.checked })} /><span /></label></div>
                <div className="field"><label>Reminders<div className="hint">Put (@2026-12-21 9:00) at the end of a line, or remind: on a page, and Drift pops up a reminder at that time while it's open. A to-do that ends with 🔁 every week (or day, month, year) makes the next one when you tick it. Others › Reminders lists them.</div></label>
                  <label className="toggle"><input type="checkbox" checked={s.remindOn !== false} onChange={(e) => setSettings({ remindOn: e.target.checked })} /><span /></label></div>
                {s.remindOn !== false && <div className="field"><label>A reminder with no time comes at<div className="hint">For lines like (@2026-12-21) with only a date.</div></label>
                  <input type="time" value={s.remindTime ?? '09:00'} onChange={(e) => e.target.value && setSettings({ remindTime: e.target.value })} /></div>}
                <div className="field"><label>Publish to the web<div className="hint">Publish to the web… in a page's ··· menu puts a read-only copy on your Drift site (the one Forms use), with a long random link. Update sends it again; Unpublish takes it down.</div></label>
                  <label className="toggle"><input type="checkbox" checked={s.publishOn !== false} onChange={(e) => setSettings({ publishOn: e.target.checked })} /><span /></label></div>
                <Suspense fallback={null}><ReadAloudSettings /></Suspense>
                <div className="field"><label>Suggested edits in documents<div className="hint">A Suggest switch in each doc's bottom bar. While it's on, new words show underlined and deleted words stay, struck through, until someone accepts or rejects them. Word files get them as tracked changes.</div></label>
                  <label className="toggle"><input type="checkbox" checked={s.suggestOn !== false} onChange={(e) => setSettings({ suggestOn: e.target.checked })} /><span /></label></div>
                <div className="field"><label>Page tools<div className="hint">A ⠿ grip beside each paragraph, heading or list in a page: drag it to move that part, click it to turn it into a heading, list, to-do, quote or code. Pages also get Add icon and Add cover above the first line. The file stays plain markdown.</div></label>
                  <label className="toggle"><input type="checkbox" checked={s.pageTools !== false} onChange={(e) => setSettings({ pageTools: e.target.checked })} /><span /></label></div>
                <div className="field"><label>Show pages in docs<div className="hint">Docs show where each page ends, with a gap and the page number, so you know when you go onto page 2.
                  Long paragraphs, lists and tables split across pages the way the printout does. Off = one endless page. Also the Pages / Continuous
                  switch at the bottom of a doc, and View &gt; Page view. Printing and Word files are the same either way.</div></label>
                  <label className="toggle"><input type="checkbox" checked={s.docPages !== false} onChange={(e) => setSettings({ docPages: e.target.checked })} /><span /></label></div>
                <div className="field"><label>Heading links and embeds<div className="hint">[[Page#Heading]] opens the page at that heading (typing [[Page# lists its headings).
                  ![[Page]] shows that page inside the one you're reading, and ![[Page#Heading]] just that part: in Preview, the notebook reader and
                  print. Off = links open the top of the page and only pictures and diagrams show inside a page.</div></label>
                  <label className="toggle"><input type="checkbox" checked={s.deepLinks !== false} onChange={(e) => setSettings({ deepLinks: e.target.checked })} /><span /></label></div>
                <div className="field"><label>Links panel<div className="hint">The "linked here" count at the bottom of a page opens a panel beside it:
                  every page that links here (with its line), every page this one links to, and pages that say this page's name without a link, each
                  with a Link it button. Also View &gt; Links. Off = the count opens the short list, as before.</div></label>
                  <label className="toggle"><input type="checkbox" checked={s.linksPanel !== false} onChange={(e) => setSettings({ linksPanel: e.target.checked })} /><span /></label></div>
                <div className="field"><label>Preview links on hover<div className="hint">Rest the mouse on a link to another page for a moment and a small
                  card shows the start of that page (or just that part, for a heading link). Click the card to open the page. Works in notes, Preview,
                  docs and the notebook reader. Web links never get a card.</div></label>
                  <label className="toggle"><input type="checkbox" checked={s.linkPreview !== false} onChange={(e) => setSettings({ linkPreview: e.target.checked })} /><span /></label></div>
                <div className="field"><label>Web links as cards<div className="hint">Paste a web address on a line by itself and it shows as a card with the
                  site's title, a few words and its picture. Click it to open the site. Each site is read once and kept in the notes folder; nothing
                  on this computer or your home network is ever read.</div></label>
                  <label className="toggle"><input type="checkbox" checked={s.linkCards !== false} onChange={(e) => setSettings({ linkCards: e.target.checked })} /><span /></label></div>
                <div className="field"><label>Search looks inside PDFs and Office files<div className="hint">Word, Excel and PowerPoint too. Each file is read once, on this computer.</div></label>
                  <label className="toggle"><input type="checkbox" checked={s.fileText !== false} onChange={(e) => setSettings({ fileText: e.target.checked })} /><span /></label></div>
                <div className="field"><label>Outline for pages<div className="hint">An Outline button on a page's toolbar: the page's headings in a slim list beside it.
                  Click one to go there; the one you are in is marked. Also View &gt; Outline. Off = no button.</div></label>
                  <label className="toggle"><input type="checkbox" checked={s.pageOutline !== false} onChange={(e) => setSettings({ pageOutline: e.target.checked })} /><span /></label></div>
                <div className="field"><label>Page strip<div className="hint">Small lines beside a page or doc, one for each heading (or each paragraph when there
                  are no headings). The bright one is where you are. Point at a line to see what is there, click it to go there.</div></label>
                  <label className="toggle"><input type="checkbox" checked={s.pageStrip !== false} onChange={(e) => setSettings({ pageStrip: e.target.checked })} /><span /></label></div>
                <div className="field"><label>Diagrams from text<div className="hint">A code block that starts with ```mermaid (a flowchart, sequence, timeline, Gantt chart…)
                  shows as a drawn diagram in Preview, the notebook reader and print. In the editor it stays text. Type /diagram for a starter.
                  Off = it shows as plain code.</div></label>
                  <label className="toggle"><input type="checkbox" checked={s.textDiagrams !== false} onChange={(e) => setSettings({ textDiagrams: e.target.checked })} /><span /></label></div>
                <div className="field"><label>Slides<div className="hint">Present a page full screen as slides: each --- line starts a new one (a page with
                  no --- lines splits at its big headings). Arrow keys or a click to move, O shows all slides, B blacks the screen, Esc leaves.
                  View &gt; Present, the ··· button on a page, or Ctrl+K "Present". Off = no Present anywhere.</div></label>
                  <label className="toggle"><input type="checkbox" checked={s.slidesOn !== false} onChange={(e) => setSettings({ slidesOn: e.target.checked })} /><span /></label></div>
                <div className="field"><label>Links into Drift<div className="hint">Right-click a page (or File, or Ctrl+K) and pick Copy link to this page, then paste the
                  link into Tagged, an email or a browser: clicking it opens Drift on that page. Right-click a heading in the Outline for a link to that spot.
                  Other apps can use three kinds: <code>drift://open?page=Notes/Gas%20piping.md</code> (add <code>&amp;heading=Sizing</code> for a heading),
                  <code>drift://new?name=Call%20back&amp;text=…</code> (a quick note in the Inbox, only after you say yes) and <code>drift://search?q=flue</code>.
                  A link only works for pages in this notes folder and can't change or delete anything. A page that's renamed or moved needs a new link.
                  Off = Drift ignores these links.</div></label>
                  <label className="toggle"><input type="checkbox" checked={s.driftLinks !== false} onChange={(e) => setSettings({ driftLinks: e.target.checked })} /><span /></label></div>
                <HistorySettings onOpenFile={onOpenFile} />
                <div className="field"><label>Merge and split<div className="hint">Right-click a page &gt; Merge into another page…: its text goes to the end of the
                  page you pick, links to it point there, and it goes to the {isMac ? 'Trash' : 'Recycle Bin'}. Select text in a page &gt; right-click &gt; Move to a new page…:
                  the text gets its own page and a link is left where it was. Off = no menu items.</div></label>
                  <label className="toggle"><input type="checkbox" checked={s.composer !== false} onChange={(e) => setSettings({ composer: e.target.checked })} /><span /></label></div>
                <div className="field"><label>Word files: exact view<div className="hint">Opening a .docx shows it the way Word does (sizes, bold, indents, borders, pages),
                  read-only. Edit a copy makes a Drift doc you can change; the Word file stays untouched.</div></label>
                  <label className="toggle"><input type="checkbox" checked={!!s.docxView} onChange={(e) => setSettings({ docxView: e.target.checked })} /><span /></label></div>
                <div className="field"><label>Open PDFs in Drift<div className="hint">A PDF opens in a Drift tab: scroll, zoom, find, copy text, bookmarks, print.
                  Read-only; the file is never changed. Off = Drift doesn't open PDFs.</div></label>
                  <label className="toggle"><input type="checkbox" checked={s.pdfView !== false} onChange={(e) => setSettings({ pdfView: e.target.checked })} /><span /></label></div>
                <div className="field"><label>Focus mode<div className="hint">Just the page, full screen: the menus, tabs and toolbars go away. F11 or View &gt; Focus mode to go in, Esc or F11 to leave.</div></label>
                  <label className="toggle"><input type="checkbox" checked={!!s.focusOn} onChange={(e) => setSettings({ focusOn: e.target.checked })} /><span /></label></div>
                {s.focusOn && (
                  <>
                    <div className="field"><label>Focus: typewriter scroll<div className="hint">The line you're typing stays in the middle of the screen.</div></label>
                      <label className="toggle"><input type="checkbox" checked={s.focusTypewriter !== false} onChange={(e) => setSettings({ focusTypewriter: e.target.checked })} /><span /></label></div>
                    <div className="field"><label>Focus: dim the rest<div className="hint">Only the paragraph you're in stays bright.</div></label>
                      <label className="toggle"><input type="checkbox" checked={s.focusDim !== false} onChange={(e) => setSettings({ focusDim: e.target.checked })} /><span /></label></div>
                    <div className="field"><label>Focus: info corner<div className="hint">Words, words this session and the time. Hides while you type, shows when you move the mouse.</div></label>
                      <label className="toggle"><input type="checkbox" checked={s.focusInfo !== false} onChange={(e) => setSettings({ focusInfo: e.target.checked })} /><span /></label></div>
                    <div className="field"><label>Focus: text width</label>
                      <select value={s.focusWidth ?? 720} onChange={(e) => setSettings({ focusWidth: Number(e.target.value) })}>
                        <option value={600}>Narrow</option><option value={720}>Normal</option><option value={880}>Wide</option></select></div>
                    <div className="field"><label>Focus: session goal<div className="hint">A thin line along the bottom fills up as you go.</div></label>
                      <span style={{ display: 'flex', gap: 6 }}>
                        <select value={s.focusGoal?.kind ?? 'none'} onChange={(e) => {
                          const k = e.target.value;
                          setSettings({ focusGoal: k === 'none' ? null : { kind: k as 'words' | 'minutes', n: s.focusGoal?.kind === k ? s.focusGoal.n : (k === 'words' ? 500 : 25) } });
                        }}><option value="none">None</option><option value="words">Words</option><option value="minutes">Minutes</option></select>
                        {s.focusGoal && <input type="number" min={1} style={{ width: 80 }} value={s.focusGoal.n}
                          onChange={(e) => setSettings({ focusGoal: { kind: s.focusGoal!.kind, n: Math.max(1, Number(e.target.value) || 1) } })} />}
                      </span></div>
                  </>
                )}
                <div className="field"><label>More database views<div className="hint">Databases get Cards (a grid of cards with a cover picture and the properties you pick)
                  and List (slim rows) next to Table and Board, groups you can fold, and a totals row under Table (count, sum, average, earliest date…).
                  Off = Table and Board only; a database left in Cards or List opens as a Table.</div></label>
                  <label className="toggle"><input type="checkbox" checked={s.baseViews !== false} onChange={(e) => setSettings({ baseViews: e.target.checked })} /><span /></label></div>
                <div className="field"><label>Notepad: wrap long lines</label>
                  <label className="toggle"><input type="checkbox" checked={s.wrapTxt} onChange={(e) => setSettings({ wrapTxt: e.target.checked })} /><span /></label></div>
                <div className="field"><label>Notepad: line numbers</label>
                  <label className="toggle"><input type="checkbox" checked={s.lineNumbersTxt} onChange={(e) => setSettings({ lineNumbersTxt: e.target.checked })} /><span /></label></div>
                <div className="field"><label>Quick note hotkey (works from any app)</label>
                  <input type="text" value={s.quickNoteHotkey} onChange={(e) => setSettings({ quickNoteHotkey: e.target.value })} /></div>
              </>
            )}
            {tab === 'grammar' && <Suspense fallback={null}><GrammarSettings /></Suspense>}
            {tab === 'account' && <Suspense fallback={null}><AccountSettings /></Suspense>}
            {tab === 'sharing' && (
              <>
                <h3>Sharing and team</h3>
                <p className="muted">Share a note, text file or doc and someone else can edit it with you at the same time, from their own Drift, with their cursor shown live. Edits pass through a small relay on your home server; each person keeps their own saved copy.</p>
                <div className="field"><label>Relay address<div className="hint">At home: ws://SERVER-IP:1234. Away: the server's Tailscale address.</div></label>
                  <input type="text" placeholder="ws://192.168.1.50:1234" value={s.shareServer} onChange={(e) => setSettings({ shareServer: e.target.value.trim() })} /></div>
                <div className="field"><label>Relay key<div className="hint">The same key you gave the relay. Keep it in 1Password.</div></label>
                  <input type="password" value={s.shareKey} onChange={(e) => setSettings({ shareKey: e.target.value.trim() })} /></div>
                <div className="field"><label>Your name (others see it on your cursor)</label>
                  <input type="text" placeholder="Your name" value={s.shareName} onChange={(e) => setSettings({ shareName: e.target.value })} /></div>
                <div className="field"><label>Your cursor color</label>
                  <div className="swatches">{['#F38BA8', '#FAB387', '#F9E2AF', '#A6E3A1', '#94E2D5', '#89B4FA', '#CBA6F7', '#F5C2E7'].map((c) => (
                    <button key={c} className={`swatch${s.shareColor === c ? ' on' : ''}`} style={{ background: c }} onClick={() => setSettings({ shareColor: c })} title={c} />
                  ))}</div></div>
                <h4 className="sechead">Your team (for @mentions in comments)</h4>
                <p className="muted">Type @ in a comment to mention someone. They get a notification in their Drift (they need the same name in their Settings &gt; Sharing &gt; Your name).{' '}
                  With the Google or Microsoft plugin on, Drift can also email people who have an email address here.</p>
                {(s.team ?? []).map((m, i) => (
                  <div className="field teamrow" key={i}>
                    <input type="text" placeholder="Name" value={m.name} onChange={(e) => setSettings({ team: (s.team ?? []).map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
                    <input type="email" placeholder="Email (optional)" value={m.email ?? ''} onChange={(e) => setSettings({ team: (s.team ?? []).map((x, j) => (j === i ? { ...x, email: e.target.value.trim() } : x)) })} />
                    <button className="iconbtn" title="Remove" onClick={() => setSettings({ team: (s.team ?? []).filter((_, j) => j !== i) })}><X {...I} /></button>
                  </div>
                ))}
                <button className="btn small" onClick={() => setSettings({ team: [...(s.team ?? []), { name: '' }] })}>Add a person</button>
                <h4 className="sechead">Set up the relay on the home server (one time)</h4>
                <ol className="steps">
                  <li>Copy the <code>server/relay</code> folder from Drift's code to the server, for example <code>/mnt/user/appdata/drift-relay</code>.</li>
                  <li>In the Unraid terminal: <code>cd /mnt/user/appdata/drift-relay</code>, then <code>docker build -t drift-relay .</code></li>
                  <li>Then: <code>docker run -d --name drift-relay --restart unless-stopped -p 1234:1234 -e DRIFT_RELAY_KEY=YOUR-LONG-KEY drift-relay</code></li>
                  <li>Check it: open <code>http://SERVER-IP:1234</code> in a browser. It should say “Drift relay is running.”</li>
                  <li>Fill in the address and key above, on every computer that will share (yours, and the people you share with).</li>
                </ol>
                <p className="muted">To share: open a note, click the people button at the top right (or File &gt; Share this note), Start sharing, and send the link. The other person uses File &gt; Join a shared note.</p>
              </>
            )}
            {tab === 'fonts' && (
              <>
                <h3>Fonts</h3>
                <p className="muted">Every font list in Drift shows the built-in fonts, any packs you add, and the fonts installed on this PC.</p>
                <div className="field"><label>Show the fonts on this PC{fonts.pc.length ? ` (${fonts.pc.length} found)` : ''}</label>
                  <label className="toggle"><input type="checkbox" checked={s.pcFonts} onChange={(e) => setSettings({ pcFonts: e.target.checked })} /><span /></label></div>
                <h4 className="sechead">Font packs (free, from Google Fonts)</h4>
                <p className="muted">Added packs are saved in your notes folder, so they come along to your other computers with your notes.</p>
                <div className="packlist">
                  {FONT_PACKS.map((p) => {
                    const have = fonts.installed.some((i) => i.pack === p.id);
                    const busy = fonts.busy === p.id;
                    return (
                      <div className="packrow" key={p.id}>
                        <div className="packtext">
                          <div className="packname">{p.name} <span className="muted">· {p.families.length} fonts</span></div>
                          <div className="muted packblurb">{p.blurb}</div>
                          <div className="packfonts">{p.families.map((f) => <span key={f} style={have ? { fontFamily: f } : undefined}>{f}</span>)}</div>
                        </div>
                        {have
                          ? <button className="btn small" disabled={!!fonts.busy} onClick={() => void removePack(p.id)}>Remove</button>
                          : <button className="btn small primary" disabled={!!fonts.busy} onClick={async () => {
                              const r = await addPack(p.id);
                              toast(r.failed.length ? `Added ${r.added} fonts. Couldn't get: ${r.failed.join(', ')}` : `Added ${r.added} fonts from ${p.name}.`);
                            }}>{busy ? <><Loader2 className="icon spin" />Adding…</> : 'Add'}</button>}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
            {tab === 'sync' && (
              <>
                <h3>Sync (like your Obsidian vault)</h3>
                <p className="muted" style={{ marginTop: -6 }}>Drift keeps notes as plain files in one folder. Whatever syncs that folder syncs Drift: Syncthing to the home server (what your Obsidian vault uses), or OneDrive. Changes from other devices show up in Drift within a few seconds.</p>
                <div className="field"><label>Notes folder<div className="hint" style={{ wordBreak: 'break-all' }}>{root}</div></label>
                  <button className="btn" disabled={!isTauri} onClick={() => void changeFolder()}><FolderOpen {...I} />Change…</button></div>
                <div className="field"><label>Syncing with</label>
                  {sync?.syncthing ? <span className="pill on"><CheckCircle2 className="icon" style={{ width: 12, height: 12, verticalAlign: -2 }} /> Syncthing</span>
                    : sync?.onedrive ? <span className="pill on">OneDrive</span>
                    : <span className="pill">{isTauri ? 'Not synced yet' : 'Desktop app only'}</span>}</div>
                {isTauri && (
                  <>
                    <h4 className="sechead">Ready for Syncthing</h4>
                    <div className="field"><label>{ignore === 'ready' ? ok : <AlertTriangle className="icon" style={{ color: 'var(--warn)', verticalAlign: -3 }} />} Ignore list
                      <div className="hint">{ignore === 'ready' ? "Drift's lines are in .stignore, so half-saved files, lock files and system junk stay on each device."
                        : ignore === 'needs-lines' ? "Your .stignore doesn't have Drift's lines yet. Adding them keeps half-saved files, lock files and system junk off your other devices. Your own lines stay as they are."
                        : "Drift couldn't make .stignore in the notes folder."}</div></label>
                      {ignore === 'needs-lines' && <button className="btn small" onClick={() => void loadSync(true)}>Add Drift's lines</button>}</div>
                    {sync?.syncthing && !sync.at_root && <p className="muted" style={{ marginTop: -6 }}>Syncthing is syncing a folder above this one, so its ignore list lives there.</p>}
                    <div className="field"><label>{ok} Changed on two devices? Drift keeps both
                      <div className="hint">If a page changed on another device while you had unsaved typing here, Drift saves yours and keeps the other one as a sync conflict copy next to it.</div></label></div>
                    {!!sync?.hidden.length && (
                      <div className="field"><label><AlertTriangle className="icon" style={{ color: 'var(--warn)', verticalAlign: -3 }} /> {sync.hidden.length} settings conflict {sync.hidden.length === 1 ? 'copy' : 'copies'}
                        <div className="hint">Tags, notebooks or modes were changed on two devices at once. These hold the other device's version; Drift is using the newer one.</div></label>
                        <button className="btn small" onClick={() => void binHidden(sync.hidden)}>Move to the {BIN}</button></div>
                    )}
                  </>
                )}
                {!!sync?.conflicts.length && (
                  <div className="field"><label><AlertTriangle className="icon" style={{ color: 'var(--warn)', verticalAlign: -3 }} /> {sync.conflicts.length} sync conflict {sync.conflicts.length === 1 ? 'copy' : 'copies'}
                    <div className="hint">A note was changed on two devices at once, so Syncthing kept both. Open each one, keep what you want, and move the extra to the Recycle Bin.</div></label></div>
                )}
                <h4 className="sechead">Set up Syncthing to the home server (one time, ~5 minutes)</h4>
                <ol className="steps">
                  <li>On this PC, open <b>Syncthing</b> (http://127.0.0.1:8384). If it isn't installed, get <b>SyncTrayzor</b> or Syncthing from syncthing.net.</li>
                  <li>Click <b>Add Folder</b>. Folder Label: <code>Drift</code>. Folder Path: <code>{root}</code>.</li>
                  <li>On the <b>Sharing</b> tab, tick your home server, then <b>Save</b>.</li>
                  <li>On the home server's Syncthing (Unraid: Docker tab, Syncthing, WebUI), accept the new <code>Drift</code> folder and set its path to your share, for example <code>/mnt/user/the owner/Drift</code>.</li>
                  <li>On the Mac and other devices, accept the same folder from the server. Drift on each one: Settings, Sync, <b>Change…</b>, pick that folder.</li>
                  <li>Optional: on the server, turn on <b>File Versioning: Staggered</b> for the folder, so old versions are kept like your Obsidian backups.</li>
                </ol>
                <p className="muted">Drift hides Syncthing's own files (.stfolder, .stversions) and reloads a note when another device changes it. If you have unsaved typing in it at the same time, Drift keeps both versions: yours, and the other one as a sync conflict copy.</p>
                <h4 className="sechead">iPhone and iPad: Möbius Sync Pro (one time, ~10 minutes)</h4>
                <p className="muted">Möbius Sync Pro is Syncthing for iPhone and iPad (one-time purchase on the App Store). Set the home server up first (steps above), then each iPhone or iPad gets the <code>Drift</code> folder from the server.</p>
                <ol className="steps">
                  <li>On the iPhone/iPad, install <b>Möbius Sync Pro</b> and open it. Tap <b>This Device</b> (or the QR icon) and keep the Device ID on screen.</li>
                  <li>On the home server's Syncthing, click <b>Add Remote Device</b> and scan or type that Device ID. Name it (for example <code>My iPhone</code>). On its <b>Sharing</b> tab, tick <code>Drift</code>, then <b>Save</b>.</li>
                  <li>Back in Möbius, accept the server when it asks. When it offers the <code>Drift</code> folder, tap <b>Add</b>.</li>
                  <li>In the folder's settings, for the location pick <b>Pick external folder</b>, then in Files go to <b>On My iPhone</b> (or On My iPad), make a folder called <code>Drift</code>, and choose it. (If you use Obsidian on the phone, you can pick a folder inside Obsidian instead, so Obsidian sees your Drift notes too.)</li>
                  <li>Under <b>Ignore Patterns</b> for the folder, add <code>.DS_Store</code> and <code>.stversions</code>, then <b>Save</b>.</li>
                  <li>Tap the folder, then <b>Open Folder</b>: it should open in the Files app showing your Notes, Docs and Files folders. If it opens inside Möbius Sync's own folder instead, remove the folder in Möbius, close the app fully, and add it again.</li>
                  <li>iOS only lets Möbius sync in the background every so often (it can take up to a day to start). To sync right away, just open Möbius for a few seconds.</li>
                </ol>
                <p className="muted">Until Drift has its own iPhone/iPad app, open your notes there in the Files app or Obsidian. Same files, so edits sync back to this PC.</p>
                <button className="btn" disabled={!isTauri} onClick={() => void loadSync()}><RefreshCw {...I} />Check again</button>
              </>
            )}
            {tab === 'plugins' && (
              <>
                <h3>Connections</h3>
                <p className="muted" style={{ marginTop: -6 }}>Drift talking to your other apps and accounts. Their commands show in Ctrl+K.</p>
                {plugins.map((p) => (
                  <div className="plugin" key={p.id}>
                    <div className="grow">
                      <div className="ptitle">{p.name} {p.status === 'planned'
                        ? <span className="pill">coming in {p.phase}</span>
                        : <span className={`pill${plug(p.id).enabled ? ' on' : ''}`}>{plug(p.id).enabled ? 'on' : 'off'}</span>}</div>
                      <div className="muted" style={{ marginTop: 2 }}>{p.description}</div>
                      {plug(p.id).enabled && p.settings?.map((f) => (
                        <div className="field" key={f.key} style={{ borderBottom: 0 }}>
                          <label>{f.label}{f.hint && <div className="hint">{f.hint}</div>}</label>
                          <input type={f.secret ? 'password' : 'text'} placeholder={f.placeholder} value={plug(p.id).config[f.key] ?? ''}
                            onChange={(e) => setPlug(p.id, { config: { ...plug(p.id).config, [f.key]: e.target.value } })} />
                        </div>
                      ))}
                    </div>
                    <label className="toggle" title={p.status === 'planned' ? 'Not built yet' : 'Turn on'}>
                      <input type="checkbox" disabled={p.status === 'planned'} checked={plug(p.id).enabled}
                        onChange={(e) => setPlug(p.id, { enabled: e.target.checked })} /><span />
                    </label>
                  </div>
                ))}
                {isTauri && !isIOS && <Suspense fallback={null}><AiApps /></Suspense>}
              </>
            )}
            {tab === 'about' && (
              <>
                <h3>Drift {version}</h3>
                <p className="muted">Notes folder: <code>{root}</code></p>
                <p className="muted">Fast notes, Notepad and Word-style docs. Your notes are plain files you own.</p>
                <div className="field"><label>Look for updates by itself</label>
                  <label className="toggle"><input type="checkbox" checked={s.updateAuto !== false} onChange={(e) => setSettings({ updateAuto: e.target.checked })} /><span /></label></div>
                <button className="btn primary" onClick={onCheckUpdates}><Download {...I} />Check for updates</button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

