// CodeMirror 6 for markdown notes and plain .txt (Notepad mode). The fastest editor on the web; one instance per open
// file, reused when switching notes so opening a note is instant.
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { EditorState, Compartment, Annotation, type Extension } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, highlightActiveLine, drawSelection, dropCursor, placeholder } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab, undo, redo, selectAll } from '@codemirror/commands';
// Markdown language support loads in the background as soon as the app starts (see mdLang.ts).
let mdLanguage: Extension | null = null;
const mdLanguageReady = import('./mdLang').then((m) => { mdLanguage = m.mdLanguage; });
// Focus mode add-ons (focusMd.ts) load the first time Focus mode starts.
let focusMod: typeof import('./focusMd') | null = null;
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
// Find (Ctrl+F) loads right after startup instead of with it: keeps the main bundle small.
let searchMod: typeof import('@codemirror/search') | null = null;
const searchReady = import('@codemirror/search').then((m) => { searchMod = m; });
const searchExt = (): Extension => [searchMod ? [searchMod.highlightSelectionMatches(), keymap.of(searchMod.searchKeymap)] : [], assistMod ? assistMod.closeBrackets() : []];
import { tags as t } from '@lezer/highlight';
import type { AssistHooks } from './mdAssist';
// The / commands, [[ links and bracket closing (CodeMirror's autocomplete, about 40 kB) load right after startup, like the
// markdown colors: the first note is on screen before they are needed.
let assistMod: typeof import('./mdAssist') | null = null;
// Writing without symbols (cleanWrite.ts) comes with it, when its switch is on.
let cleanMod: typeof import('./cleanWrite') | null = null;
const loadClean = () => import('./cleanWrite').then((m) => { cleanMod = m; });
// Page tools (pageTools.ts: the ⠿ block handle, cover and icon) come with it too, when their switch is on.
let toolsMod: typeof import('./pageTools') | null = null;
const loadTools = () => import('./pageTools').then((m) => { toolsMod = m; });
const assistReady = Promise.all([import('./mdAssist').then((m) => { assistMod = m; }), getSettings().cleanWrite !== false ? loadClean() : null, getSettings().pageTools !== false || getSettings().remindOn !== false ? loadTools() : null]);
import { getSettings } from '../lib/settings';
import { codeHighlighter } from './codeTheme';
import { codeBlocks } from './codeView';
import { mediaChips, type MediaHooks } from './mediaChips';

/** An opened page takes the cursor, unless its name is being typed right now (the editor can show up a moment after the name box). */
const takeFocus = (v: EditorView) => { if (!document.activeElement?.closest('.f-title, .f-rename, .titleinput')) v.focus(); };
const remote = Annotation.define<boolean>();

export interface EditorHandle {
  wrap(before: string, after?: string): void;
  linePrefix(prefix: string): void;
  insert(text: string): void;
  focus(): void;
  getText(): string;
  undo(): void;
  redo(): void;
  selectAll(): void;
  find(): void;
  selectedText(): string;
  replaceSelection(text: string): void;
  /** Puts the cursor at the start of a line (1-based) and scrolls it near the top (heading links). */
  gotoLine(line: number): void;
  /** Bring a line to the top of the view; the cursor stays where it is (the page strip). */
  showLine(line: number): void;
  /** The CodeMirror view itself (Read aloud's follow-along mark; null before the editor is up). */
  view(): EditorView | null;
}

// Our look wins over CodeMirror's built-in monospace defaults.
const driftTheme = EditorView.theme({
  '&': { height: '100%', fontSize: 'calc(var(--ed-size, 16px) * var(--note-zoom, 1))', backgroundColor: 'transparent', color: 'var(--ink)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: "var(--ed-font, 'IBM Plex Sans'), system-ui, sans-serif", lineHeight: '1.65', padding: '24px 0 40vh' },
  '.cm-content': { maxWidth: 'var(--ed-width, 820px)', margin: '0 auto', padding: '0 40px', caretColor: 'var(--accent)' },
  '.cm-placeholder': { color: 'var(--overlay)' },
  // Here and not in app.css: the editor's own light-look rules beat a plain class, which left a black cursor and pale words on white.
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--accent)', borderLeftWidth: '2px' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': { background: 'color-mix(in srgb, var(--accent) 32%, transparent)' },
  '.cm-tooltip': { border: 'none', backgroundColor: 'var(--panel)', color: 'var(--ink)' },
  '.cm-tooltip.cm-tooltip-autocomplete': { padding: '6px', borderRadius: 'var(--r-lg)', boxShadow: '0 0 0 1px var(--line), var(--shadow-3)', overflow: 'hidden' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': { maxHeight: '320px', minWidth: '240px', fontFamily: 'var(--font-ui)' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li': { padding: '5px 10px', borderRadius: 'var(--r-sm)', lineHeight: '1.5', color: 'var(--ink)' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--surface)', color: 'var(--ink)' },
  '.cm-completionMatchedText': { textDecoration: 'none', color: 'var(--accent)', fontWeight: '600' },
});
// YAML, JSON, XML, INI, TOML in Notepad mode get colors, folding and a problem check (codeFile.ts, loaded on first use).
const CODE_FILE = /\.(ya?ml|json|xml|ini|cfg|toml)$/i;
const codeExts = new Map<string, Extension>();
const codeKey = (path: string) => CODE_FILE.exec(path)?.[1].toLowerCase() ?? '';

const txtTheme = EditorView.theme({
  '.cm-gutters': { backgroundColor: 'transparent', border: 'none', color: 'var(--overlay)' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--ink)' },
  '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--surface) 45%, transparent)' },
  '.cm-scroller': { fontFamily: "'IBM Plex Mono', Consolas, monospace", fontSize: '0.92em', paddingTop: '10px' },
  '.cm-content': { maxWidth: 'none', margin: '0', padding: '0 16px' },
});

const mdStyle = HighlightStyle.define([
  { tag: t.heading1, class: 'md-h1' },
  { tag: t.heading2, class: 'md-h2' },
  { tag: t.heading3, class: 'md-h3' },
  { tag: [t.heading4, t.heading5, t.heading6], fontWeight: '600' },
  { tag: t.strong, fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: [t.processingInstruction, t.meta, t.contentSeparator], class: 'md-mark' },
  { tag: [t.link, t.url], class: 'md-link' },
  { tag: t.monospace, class: 'md-code' },
  { tag: t.quote, class: 'md-quote' },
]);

interface Props {
  docKey: string;
  text: string;
  mode: 'md' | 'txt';
  wrapTxt: boolean;
  lineNumbersTxt: boolean;
  onChange(text: string): void;
  onCursor(line: number, col: number, selected: number): void;
  onDropFiles?(files: File[], pos: number): void;
  onPasteImage?(file: File): void;
  assist?: AssistHooks;
  /** Audio clips and Updraft dictations show as chips. */
  media?: MediaHooks;
  /** Grammar (src/grammar): underlines and suggestions. Its code loads only when this is on. */
  grammar?: boolean;
  /** Writing without symbols (cleanWrite.ts). Settings > Editor. */
  clean?: boolean;
  /** Focus mode is on (src/editors/focusMd.ts): typewriter scroll and / or dim the other paragraphs. */
  focus?: { typewriter: boolean; dim: boolean } | null;
  /** Page tools (pageTools.ts): the ⠿ block handle. Settings > Editor. */
  blocks?: boolean;
  /** The page's icon and cover above its first line (null = not shown). */
  top?: import('./pageTools').PageTop | null;
  /** A locked page can't be typed in. */
  locked?: boolean;
  /** Ticking a `🔁 every …` to-do adds the next one (remindParts.ts). */
  repeats?: boolean;
  /** Live sharing for this note (src/lib/collab.ts): the room's editor plug-in and its current text. */
  collab?: { key: string; ext: Extension; text(): string } | null;
}

export const MarkdownEditor = forwardRef<EditorHandle, Props>(function MarkdownEditor(props, ref) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const cb = useRef(props);
  cb.current = props;
  const modeComp = useRef(new Compartment());
  const grammarComp = useRef(new Compartment());
  const focusComp = useRef(new Compartment());
  const searchComp = useRef(new Compartment());
  const focusExtFor = (p: Props): Extension => (p.focus && focusMod ? focusMod.focusExtension(p.focus) : []);
  const grammarExt = useRef<Extension>([]);
  const states = useRef(new Map<string, EditorState>());
  // The icon / cover / lock each kept state was set up with: a page whose look changed while it was hidden is set up again.
  const sigOf = (p: Props) => `${p.blocks ? 1 : 0}${p.repeats ? 1 : 0}|${p.locked ? 1 : 0}|${p.top ? `${p.top.icon}|${p.top.cover}|${p.top.locked ? 1 : 0}` : ''}`;
  const sigs = useRef(new Map<string, string>());
  const liveSig = useRef(sigOf(props));
  const currentKey = useRef<string>('');
  const lastEmitted = useRef<string>(props.text);

  function modeExtFor(p: Props): Extension[] {
    const lock = p.locked ? [EditorState.readOnly.of(true), EditorView.editable.of(false)] : [];
    return [lock, ...modeParts(p)];
  }
  function modeParts(p: Props): Extension[] {
    return p.mode === 'md'
      ? [mdLanguage ?? [], syntaxHighlighting(mdStyle), syntaxHighlighting(codeHighlighter), codeBlocks, EditorView.lineWrapping,
        placeholder('Start writing… type / for blocks, [[ to link a note'),
        assistMod ? assistMod.markdownAssist(() => cb.current.assist ?? { noteNames: () => [], openLink: () => {} }) : [], p.clean && cleanMod ? cleanMod.cleanWriting(() => cb.current.media) : [], mediaChips(() => cb.current.media),
        p.blocks && toolsMod && !p.locked ? toolsMod.blockHandle() : [], p.top && toolsMod ? toolsMod.pageTop(() => cb.current.top ?? null) : [],
        p.repeats && toolsMod && !p.locked ? toolsMod.repeatTicks(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }) : []]
      : [txtTheme, p.lineNumbersTxt || codeKey(p.docKey) ? lineNumbers() : [], highlightActiveLine(), p.wrapTxt ? EditorView.lineWrapping : [],
        codeExts.get(codeKey(p.docKey)) ?? []];
  }
  function extensions(): Extension[] {
    const p = cb.current;
    const modeExt = modeExtFor(p);
    const live = p.collab ?? null;
    return [
      // When shared, undo/redo come from the shared editor (only your own changes are undone).
      driftTheme, live ? live.ext : history(), drawSelection(), dropCursor(),
      keymap.of([indentWithTab, ...defaultKeymap, ...(live ? [] : historyKeymap)]),
      searchComp.current.of(searchExt()),
      modeComp.current.of(modeExt),
      grammarComp.current.of(grammarExt.current),
      focusComp.current.of(focusExtFor(p)),
      EditorView.updateListener.of((u) => {
        if (u.docChanged && !u.transactions.some((t) => t.annotation(remote))) {
          const t = u.state.doc.toString();
          lastEmitted.current = t;
          cb.current.onChange(t);
        }
        if (u.docChanged || u.selectionSet) {
          const s = u.state.selection.main;
          const line = u.state.doc.lineAt(s.head);
          cb.current.onCursor(line.number, s.head - line.from + 1, Math.abs(s.to - s.from));
        }
      }),
      EditorView.domEventHandlers({
        drop(e, v) {
          const files = [...(e.dataTransfer?.files ?? [])];
          if (!files.length || !cb.current.onDropFiles) return false;
          e.preventDefault();
          const pos = v.posAtCoords({ x: e.clientX, y: e.clientY }) ?? v.state.selection.main.head;
          cb.current.onDropFiles(files, pos);
          return true;
        },
        paste(e) {
          const img = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
          if (!img || !cb.current.onPasteImage) return false;
          e.preventDefault();
          cb.current.onPasteImage(img);
          return true;
        },
      }),
    ];
  }

  // Create once.
  useEffect(() => {
    view.current = new EditorView({ parent: host.current!, state: EditorState.create({ doc: props.text, extensions: extensions() }) });
    // When the markdown colors finish loading, switch them on (only matters for the very first note).
    if (!mdLanguage) void mdLanguageReady.then(() => {
      const v = view.current;
      if (!v || cb.current.mode !== 'md') return;
      v.dispatch({ effects: modeComp.current.reconfigure(modeExtFor(cb.current)) });
    });
    if (!searchMod) void searchReady.then(() => { const v = view.current; if (v) v.dispatch({ effects: searchComp.current.reconfigure(searchExt()) }); });
    if (!assistMod) void assistReady.then(() => {
      const v = view.current;
      if (v) v.dispatch({ effects: [searchComp.current.reconfigure(searchExt()), ...(cb.current.mode === 'md' ? [modeComp.current.reconfigure(modeExtFor(cb.current))] : [])] });
    });
    currentKey.current = props.docKey;
    takeFocus(view.current);
    return () => view.current?.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch documents: keep each note's undo history and cursor while the app is open.
  useEffect(() => {
    const v = view.current;
    if (!v || currentKey.current === props.docKey) return;
    states.current.set(currentKey.current, v.state);
    sigs.current.set(currentKey.current, liveSig.current);
    const saved = states.current.get(props.docKey);
    const keep = saved && saved.doc.toString() === props.text;
    v.setState(keep ? saved : EditorState.create({ doc: props.text, extensions: extensions() }));
    const now = sigOf(cb.current);
    if (keep && sigs.current.get(props.docKey) !== now) v.dispatch({ effects: modeComp.current.reconfigure(modeExtFor(cb.current)) });
    liveSig.current = now;
    // A note that was open before Grammar was switched on or off still has the old setting: bring it in line.
    if (grammarComp.current.get(v.state) !== grammarExt.current) v.dispatch({ effects: grammarComp.current.reconfigure(grammarExt.current) });
    // Same for Focus mode, and Find (a note opened before Find finished loading has none yet).
    v.dispatch({ effects: [focusComp.current.reconfigure(focusExtFor(cb.current)), searchComp.current.reconfigure(searchExt())] });
    currentKey.current = props.docKey;
    lastEmitted.current = props.text;
    takeFocus(v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.docKey]);

  // A code-style file (YAML, JSON…): load its colors and problem check the first time, then switch them on.
  useEffect(() => {
    const x = props.mode === 'txt' ? codeKey(props.docKey) : '';
    const v = view.current;
    if (!x || !v) return;
    if (codeExts.has(x)) { v.dispatch({ effects: modeComp.current.reconfigure(modeExtFor(cb.current)) }); return; }
    let gone = false;
    void import('./codeFile').then((m) => m.codeFileExtension(props.docKey)).then((ext) => {
      codeExts.set(x, ext);
      const v2 = view.current;
      if (!gone && v2 && cb.current.mode === 'txt' && codeKey(cb.current.docKey) === x) v2.dispatch({ effects: modeComp.current.reconfigure(modeExtFor(cb.current)) });
    }).catch(() => {});
    return () => { gone = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.docKey, props.mode]);

  // Grammar on or off. The checker is a separate download, fetched the first time it is needed.
  useEffect(() => {
    let gone = false;
    const set = (ext: Extension) => {
      grammarExt.current = ext;
      const v = view.current;
      if (v && grammarComp.current.get(v.state) !== undefined) v.dispatch({ effects: grammarComp.current.reconfigure(ext) });
    };
    if (!props.grammar) { set([]); return; }
    void import('../grammar/cm').then((m) => { if (!gone) set(m.grammarExtension(() => ({ key: cb.current.docKey, kind: cb.current.mode }))); }).catch(() => {});
    return () => { gone = true; };
  }, [props.grammar]);

  // The same note is open in the other half of a split: show its edits here too.
  useEffect(() => {
    const v = view.current;
    if (!v || currentKey.current !== props.docKey || props.text === lastEmitted.current) return;
    // A shared note: the live room keeps every editor in step (even both halves of a split), so never push text in.
    if (cb.current.collab) { lastEmitted.current = props.text; return; }
    if (v.state.doc.toString() === props.text) { lastEmitted.current = props.text; return; }
    lastEmitted.current = props.text;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: props.text }, annotations: remote.of(true) });
  }, [props.text, props.docKey]);

  // Sharing started or stopped for the open note: rebuild it with (or without) the shared editor plug-in.
  const collabKey = props.collab?.key ?? '';
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const doc = props.collab ? props.collab.text() : props.text;
    states.current.delete(props.docKey);
    lastEmitted.current = doc;
    v.setState(EditorState.create({ doc, extensions: extensions() }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collabKey]);

  // Mode / Notepad options changed (or the page's icon, cover or lock).
  const topSig = props.top ? `${props.top.icon}|${props.top.cover}|${props.top.locked ? 1 : 0}` : '';
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const p = cb.current;
    const modeExt = modeExtFor(p);
    v.dispatch({ effects: modeComp.current.reconfigure(modeExt) });
    liveSig.current = sigOf(p);
    if (props.clean && !cleanMod) void loadClean().then(() => {
      const v2 = view.current;
      if (v2 && cb.current.mode === 'md') v2.dispatch({ effects: modeComp.current.reconfigure(modeExtFor(cb.current)) });
    });
    if ((props.blocks || props.top || props.repeats) && !toolsMod) void loadTools().then(() => {
      const v2 = view.current;
      if (v2 && cb.current.mode === 'md') v2.dispatch({ effects: modeComp.current.reconfigure(modeExtFor(cb.current)) });
    });
  }, [props.mode, props.wrapTxt, props.lineNumbersTxt, props.clean, props.blocks, props.locked, props.repeats, topSig]);

  // Focus mode on / off, or its switches changed.
  const focusSig = props.focus ? `${props.focus.typewriter ? 1 : 0}${props.focus.dim ? 1 : 0}` : '';
  useEffect(() => {
    const apply = () => {
      const v = view.current;
      if (v) v.dispatch({ effects: [focusComp.current.reconfigure(focusExtFor(cb.current)), ...(cb.current.focus?.typewriter ? [EditorView.scrollIntoView(v.state.selection.main.head, { y: 'center' })] : [])] });
    };
    if (props.focus && !focusMod) void import('./focusMd').then((m) => { focusMod = m; apply(); });
    else apply();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSig]);

  useImperativeHandle(ref, () => ({
    wrap(before, after = before) {
      const v = view.current!;
      const s = v.state.selection.main;
      const sel = v.state.sliceDoc(s.from, s.to);
      // Toggle off if already wrapped.
      const pre = v.state.sliceDoc(Math.max(0, s.from - before.length), s.from);
      const post = v.state.sliceDoc(s.to, s.to + after.length);
      if (pre === before && post === after) {
        v.dispatch({ changes: [{ from: s.from - before.length, to: s.from }, { from: s.to, to: s.to + after.length }], selection: { anchor: s.from - before.length, head: s.to - before.length } });
      } else {
        v.dispatch({ changes: { from: s.from, to: s.to, insert: before + sel + after }, selection: { anchor: s.from + before.length, head: s.to + before.length } });
      }
      v.focus();
    },
    linePrefix(prefix) {
      const v = view.current!;
      const s = v.state.selection.main;
      const changes = [];
      for (let pos = s.from; pos <= s.to;) {
        const line = v.state.doc.lineAt(pos);
        const stripped = line.text.replace(/^(#{1,6} |> |- \[[ x]\] |- |\d+\. )/, '');
        const had = line.text.startsWith(prefix);
        changes.push({ from: line.from, to: line.to, insert: had ? stripped : prefix + stripped });
        pos = line.to + 1;
      }
      v.dispatch({ changes });
      v.focus();
    },
    insert(text) {
      const v = view.current!;
      const s = v.state.selection.main;
      v.dispatch({ changes: { from: s.from, to: s.to, insert: text }, selection: { anchor: s.from + text.length } });
      v.focus();
    },
    focus: () => view.current?.focus(),
    getText: () => view.current?.state.doc.toString() ?? '',
    undo: () => { const v = view.current; if (v) { undo(v); v.focus(); } },
    redo: () => { const v = view.current; if (v) { redo(v); v.focus(); } },
    selectAll: () => { const v = view.current; if (v) { selectAll(v); v.focus(); } },
    find: () => { void searchReady.then(() => { const v = view.current; if (v && searchMod) searchMod.openSearchPanel(v); }); },
    selectedText: () => { const v = view.current; if (!v) return ''; const s = v.state.selection.main; return v.state.sliceDoc(s.from, s.to); },
    replaceSelection: (text) => { const v = view.current; if (!v) return; v.dispatch(v.state.replaceSelection(text)); v.focus(); },
    showLine: (n) => {
      const v = view.current;
      if (v) v.dispatch({ effects: EditorView.scrollIntoView(v.state.doc.line(Math.max(1, Math.min(n, v.state.doc.lines))).from, { y: 'start', yMargin: 24 }) });
    },
    gotoLine: (n) => {
      const v = view.current;
      if (!v) return;
      const line = v.state.doc.line(Math.max(1, Math.min(n, v.state.doc.lines)));
      v.dispatch({ selection: { anchor: line.from }, effects: EditorView.scrollIntoView(line.from, { y: 'start', yMargin: 24 }) });
      v.focus();
    },
    view: () => view.current ?? null,
  }));

  return <div ref={host} className={`editorwrap mode-${props.mode}`} />;
});
