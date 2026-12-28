// Word-style documents (TipTap). Saved as .ddoc (the editor's own JSON, nothing lost); export to .docx any time.
import { forwardRef, lazy, Suspense, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { appScaleNow } from '../lib/system';
import { useEditor, EditorContent, type Editor } from '@tiptap/react';
import { generateJSON } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { TextStyleKit } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import Image from '@tiptap/extension-image';
import { TableKit } from '@tiptap/extension-table';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import Superscript from '@tiptap/extension-superscript';
import Subscript from '@tiptap/extension-subscript';
import { DragHandle } from '@tiptap/extension-drag-handle-react';
import { CharacterCount, Placeholder } from '@tiptap/extensions';
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Code, Highlighter, ImagePlus, Italic, List, ListOrdered,
  Minus, Quote, Redo2, Strikethrough, Underline, Undo2, Table as TableIcon, Eraser, Link2, GripVertical, Search, ChevronUp,
  ChevronDown, X, ExternalLink, Unlink, Replace, FileCog, SeparatorHorizontal, Superscript as SupIcon, Subscript as SubIcon,
  ALargeSmall, Paintbrush, UnfoldVertical, PenLine, ListChecks, ListTree, TableOfContents, Asterisk, IndentDecrease, IndentIncrease, TableProperties, Trash2, MessageSquarePlus, ArrowUpToLine, ArrowDownToLine, ArrowLeftToLine, ArrowRightToLine,
  Columns3, FilePenLine,
} from 'lucide-react';
import { createPortal } from 'react-dom';
import { AudioClip, BlockIndent, CommentMark, ParaStyleExt, PageBreak, type ParaStyle } from './docExtras';
import { Column, Columns, columnsAt } from './docColumns';
import { Suggest, SuggestDel, SuggestIns, suggestionIdAt, suggestionsOf, type Suggestion } from './docSuggest';
import { ChangesPanel } from '../ui/Changes';
import { BLOCK_CHOICES, DESIGN_SWATCHES, DocDesign, TABLE_STYLES, type BlockKind } from './docDesign';
import { CommentsPanel } from '../ui/Comments';
import type { Thread } from '../lib/comments';
import { LINE_CHOICES, marginsOf, pageVars, type PageStyle } from '../lib/page';
import { hasRuns, NUM_SPOTS, NUM_STYLES, PAPERS, paperSize, runs, sheetOf, sheetVars, SPOTS, type NumAt, type NumStyle, type Paper, type Sheet, type Spot } from '../lib/sheet';
import { fontGroups, useFonts } from '../lib/fonts';
import { SizeBox } from '../ui/Pickers';
import { DocEmbed } from './docEmbed';
import { brushOn, changeCase, dropBrush, LINES, ParaLine, takeBrush, wordsPicked } from './docTools';
import { TableGrid } from '../ui/TableGrid';
import { Rulers } from './Rulers';
import { InkSurface, useInkHistory } from '../ink/InkSurface';
import { InkToolbar, TOOL_KEYS, type InkTools } from '../ink/InkToolbar';
import { recolor, type InkItem } from '../ink/types';
import { DocPages, refreshPages, setFurniture, type PageInfo } from './docPages';
import { sameHeading } from '../lib/deepLinks';
import { expandToc, FootnoteItem, FootnoteRef, Footnotes, headings, insertFootnote, jumpTo, Toc, tocEntries } from './docParts';
import { setSettings as saveSettings, getSettings as readSettings } from '../lib/settings';
import { useSettings } from '../lib/settings';
import { detectLayout } from '../lib/layout';
import { FocusDim, Typewriter } from './focusDoc';
import { DocSearch, replaceAll, replaceOne, searchInfo, searchStep, setSearch } from './docSearch';
import { openMenu, toast, type MenuEntry } from '../ui/store';

/** Images keep a layout: in line with text, their own block, or wrapped (text flows around on the left or right). */
const LayoutImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      layout: { default: 'block', parseHTML: (el) => el.getAttribute('data-layout') ?? 'block', renderHTML: (a) => ({ 'data-layout': a.layout }) },
      width: { default: null, parseHTML: (el) => el.getAttribute('width'), renderHTML: (a) => (a.width ? { width: a.width } : {}) },
    };
  },
}).configure({ inline: true, allowBase64: true });

export type ImageLayout = 'inline' | 'block' | 'left' | 'right';

export interface DocHandle {
  getJSON(): any;
  getHTML(): string;
  insertText(text: string): void;
  insertImage(src: string, title?: string): void;
  insertAudio(src: string, name: string): void;
  setImageLayout(layout: ImageLayout): void;
  editor(): Editor | null;
  find(replace?: boolean): void;
  insertLink(href: string, text: string): void;
  addLink(): void;
  /** Insert > Table of contents / Footnote. */
  insert(what: 'toc' | 'footnote' | 'cols2' | 'cols3' | 'cols1'): void;
  /** Heading links: go to the heading (no capitals, spaces or marks counted). false = no such heading. */
  jumpToHeading(heading: string): boolean;
}

const PageStrip = lazy(() => import('../ui/PageStrip'));

interface Props {
  tagBar?: React.ReactNode;
  /** Shown at the right of the page (the Links panel, src/ui/LinksPanel.tsx). */
  aside?: React.ReactNode;
  /** Links into Drift on: right-click a heading in the Outline = Copy link to this heading. */
  copyHeading?(heading: string): void;
  /** Read aloud on: right-click a heading in the Outline = Read this section (the heading's position). */
  readSection?(pos: number): void;
  zoom: 'fit' | number;
  onZoomShown?(percent: number): void;
  docKey: string;
  onCleanUp?(): void;
  /** Comments beside the doc (saved in the .ddoc). `me` writes them; `people` can be @mentioned. */
  comments?: Thread[];
  onComments?(threads: Thread[]): void;
  me?: { name: string; color: string };
  people?: string[];
  /** Open the comments at this thread (from a notification). */
  openThread?: { id: string; n: number } | null;
  /** Audio clips: a playable URL for a file next to this doc, and dropping audio files in. */
  loadAudio?(src: string): Promise<string>;
  onDropAudio?(file: File): void;
  /** Drawings on this doc (pen, highlighter, shapes), saved in the .ddoc file. */
  ink?: InkItem[];
  onInk?(items: InkItem[]): void;
  /** Live sharing (src/lib/collab.ts): the room's TipTap plug-ins. `seed` = fill the empty room with this copy. */
  collab?: { key: string; extensions: import('@tiptap/core').Extension[]; seed: boolean; fill(schema: import('@tiptap/pm/model').Schema, json: unknown): void } | null;
  content: any; // TipTap JSON or HTML string
  onChange(json: any, words: number, chars: number): void;
  onPickImage(): void;
  onDropImage(file: File): void;
  /** Ask for a link (web address or a note in Drift). */
  onRequestLink(current: { href: string; text: string } | null): Promise<{ href: string; text: string } | null>;
  /** Opens a link: a website in the browser, or a note/doc in a tab (drift: links). */
  onOpenLink(href: string): void;
  /** Draws a board or table of pages in its spot in the doc; gives back how to stop. */
  mountEmbed?(el: HTMLElement, target: string): () => void;
  /** Page settings (font, size, spacing, indent, margins). */
  page: PageStyle;
  onPageChange(page: PageStyle): void;
}

/** Docs being edited with Suggest changes on (by doc key), kept while Drift runs. */
const SUGGESTING = new Set<string>();

const DOC_SIZES = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 40, 48, 60, 72];
const COLORS = ['#CDD6F4', '#F38BA8', '#FAB387', '#F9E2AF', '#A6E3A1', '#94E2D5', '#89B4FA', '#CBA6F7', '#F5C2E7', '#11111B'];

export const DocEditor = forwardRef<DocHandle, Props>(function DocEditor(props, ref) {
  const FONT_GROUPS = fontGroups(useFonts());
  const [, force] = useState(0);
  const cb = useRef(props);
  cb.current = props;
  const [pageOpen, setPageOpen] = useState(false);
  const colorIn = useRef<HTMLInputElement>(null);
  const [findOpen, setFindOpen] = useState<false | 'find' | 'replace'>(false);
  const [term, setTerm] = useState('');
  const [repl, setRepl] = useState('');
  const findInput = useRef<HTMLInputElement>(null);

  const lastJson = useRef<{ key: string; json: unknown } | null>(null);
  const openCommentRef = useRef<() => void>(() => {});
  const editor = useEditor({
    extensions: [
      // Shared docs keep undo in the shared editor (only your own changes are undone).
      // No empty paragraph after the notes list: footnotes stay the last thing in the doc (docParts.ts).
      // drift: links (a page in Drift) must pass the link check, or TipTap draws them with an empty href and they never open.
      StarterKit.configure({ link: { openOnClick: false, autolink: true, isAllowedUri: (url, ctx) => /^drift:/i.test(url) || ctx.defaultValidate(url), HTMLAttributes: { rel: 'noopener', target: null } }, trailingNode: { notAfter: ['footnotes'] }, ...(props.collab ? { undoRedo: false } : {}) }),
      ...(props.collab?.extensions ?? []),
      TextStyleKit,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      LayoutImage,
      TableKit.configure({ table: { resizable: true, allowTableNodeSelection: true } }),
      CharacterCount,
      FocusDim, Typewriter,
      DocSearch,
      ParaStyleExt,
      DocDesign,
      BlockIndent, ParaLine,
      DocEmbed.configure({ mount: (el: HTMLElement, target: string) => cb.current.mountEmbed?.(el, target) ?? (() => undefined) }),
      CommentMark,
      AudioClip.configure({ load: (src: string) => cb.current.loadAudio?.(src) ?? Promise.reject(new Error('no file')) }),
      TaskList,
      TaskItem.configure({ nested: true }),
      PageBreak,
      Columns, Column,
      SuggestIns, SuggestDel,
      Suggest.configure({ me: () => cb.current.me ?? { name: 'Me', color: '#89B4FA' } }),
      DocPages,
      Toc, FootnoteRef, FootnoteItem, Footnotes,
      Superscript,
      Subscript,
      Placeholder.configure({ placeholder: 'Start your document…' }),
    ],
    content: props.collab ? undefined : props.content,
    onCreate: ({ editor: e }) => {
      const c = cb.current.collab;
      // Seed from what the editor last showed (the newest copy), else the saved file.
      const content = lastJson.current?.key === cb.current.docKey ? lastJson.current.json : cb.current.content;
      if (!c?.seed || !content) return;
      const json = typeof content === 'string' ? generateJSON(content, e.extensionManager.extensions) : content;
      c.fill(e.schema, json);
    },
    onUpdate: ({ editor: e }) => {
      const json = e.getJSON();
      lastJson.current = { key: cb.current.docKey, json };
      cb.current.onChange(json, e.storage.characterCount.words(), e.storage.characterCount.characters());
    },
    onSelectionUpdate: () => force((n) => n + 1),
    onTransaction: () => force((n) => n + 1),
    editorProps: {
      handleDrop(_view, event) {
        const audio = [...(event.dataTransfer?.files ?? [])].find((f) => f.type.startsWith('audio/'));
        if (audio && cb.current.onDropAudio) { event.preventDefault(); cb.current.onDropAudio(audio); return true; }
        const file = [...(event.dataTransfer?.files ?? [])].find((f) => f.type.startsWith('image/'));
        if (!file) return false;
        event.preventDefault();
        cb.current.onDropImage(file);
        return true;
      },
      handlePaste(_view, event) {
        const file = [...(event.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
        if (!file) return false;
        cb.current.onDropImage(file);
        return true;
      },
      // Ctrl+click a link to open it (a website, or another note/doc in Drift).
      handleClick(_view, _pos, event) {
        const a = (event.target as HTMLElement).closest('a');
        if (!a || !(event.ctrlKey || event.metaKey)) return false;
        event.preventDefault();
        cb.current.onOpenLink(a.getAttribute('href') ?? '');
        return true;
      },
      handleDOMEvents: {
        contextmenu(_view, event) {
          if (!(event.target as HTMLElement).closest('table')) return false;
          event.preventDefault();
          event.stopPropagation();
          openMenu(event, tableItemsRef.current());
          return true;
        },
      },
      handleKeyDown(_view, event) {
        const k = event.key.toLowerCase();
        if ((event.ctrlKey || event.metaKey) && event.altKey && k === 'm') { event.preventDefault(); openCommentRef.current(); return true; }
        if ((event.ctrlKey || event.metaKey) && !event.shiftKey && (k === 'f' || k === 'h')) {
          event.preventDefault();
          openFind(k === 'h' ? 'replace' : 'find');
          return true;
        }
        return false;
      },
    },
  }, [props.collab?.key ?? '']);

  const shownKey = useRef('');
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    // A shared doc's content comes from the room, never from this copy (that would overwrite the other person's edits).
    if (shownKey.current !== props.docKey && shownKey.current !== '' && !props.collab) editor.commands.setContent(props.content, { emitUpdate: false });
    shownKey.current = props.docKey;
    props.onChange(editor.getJSON(), editor.storage.characterCount.words(), editor.storage.characterCount.characters());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.docKey, editor]);

  // Grammar (src/grammar): underlines and suggestions in the doc. Its code loads only when the setting is on.
  const grammarOn = !!useSettings().grammarOn;
  useEffect(() => {
    if (!editor || editor.isDestroyed || !grammarOn) return;
    let off: (() => void) | undefined, gone = false;
    void import('../grammar/pm').then((m) => { if (!gone && !editor.isDestroyed) off = m.attachGrammar(editor, () => cb.current.docKey); }).catch(() => {});
    return () => { gone = true; off?.(); };
  }, [editor, grammarOn]);

  function openFind(mode: 'find' | 'replace') {
    const e = editor;
    if (!e) return;
    const sel = e.state.doc.textBetween(e.state.selection.from, e.state.selection.to, ' ');
    if (sel && sel.length < 80) { setTerm(sel); setSearch(e, sel); }
    setFindOpen(mode);
    setTimeout(() => findInput.current?.select(), 0);
  }
  function closeFind() {
    if (editor) setSearch(editor, '');
    setFindOpen(false);
    editor?.commands.focus();
  }

  async function addLink() {
    const e = editor;
    if (!e) return;
    const { from, to } = e.state.selection;
    const existing = e.getAttributes('link').href as string | undefined;
    const text = e.state.doc.textBetween(from, to, ' ');
    const got = await cb.current.onRequestLink(existing ? { href: existing, text } : text ? { href: '', text } : null);
    if (!got) return;
    if (from === to && !existing) {
      e.chain().focus().insertContent({ type: 'text', text: got.text || got.href, marks: [{ type: 'link', attrs: { href: got.href } }] }).run();
    } else {
      e.chain().focus().extendMarkRange('link').setLink({ href: got.href }).run();
    }
  }

  useImperativeHandle(ref, () => ({
    // For exports: each table of contents carries its finished rows (the saved file keeps the block empty; see docParts.ts).
    getJSON: () => {
      if (!editor) return undefined;
      const rows = tocEntries(editor.view).map(({ level, text, page }) => ({ level, text, page }));
      const fill = (n: any): any => (n.type === 'toc' ? { ...n, attrs: { ...n.attrs, entries: rows } } : n.content ? { ...n, content: n.content.map(fill) } : n);
      return fill(editor.getJSON());
    },
    getHTML: () => (editor ? expandToc(editor.view, editor.getHTML()) : ''),
    insert: (what) => {
      if (!editor) return;
      if (what === 'toc') editor.chain().focus().insertToc().run();
      else if (what === 'cols2' || what === 'cols3') editor.chain().focus().setColumns(what === 'cols2' ? 2 : 3).run();
      else if (what === 'cols1') editor.chain().focus().unsetColumns().run();
      else insertFootnote(editor);
    },
    insertText: (text) => editor?.chain().focus().insertContent(text).run(),
    insertImage: (src, title) => editor?.chain().focus().insertContent({ type: 'image', attrs: { src, layout: 'block', ...(title ? { title } : {}) } }).run(),
    insertAudio: (src, name) => editor?.chain().focus().insertAudioClip({ src, name }).insertContent(' ').run(),
    setImageLayout: (layout) => editor?.chain().focus().updateAttributes('image', { layout }).run(),
    editor: () => editor,
    find: (replace) => openFind(replace ? 'replace' : 'find'),
    addLink: () => void addLink(),
    jumpToHeading: (h) => {
      if (!editor) return false;
      const hit = headings(editor.state.doc).find((x) => sameHeading(x.text, h));
      if (!hit) return false;
      jumpTo(editor, hit.pos);
      // A doc that just opened is still being cut into pages: the heading moves down as page gaps go in, so follow it for a moment.
      // He takes over at the first wheel, key or click in the doc (and after 1.5 s in any case).
      const pm = editor.view.dom;
      const area = pm.closest('.editorwrap') ?? pm;
      const again = () => { const el = editor.isDestroyed ? null : editor.view.nodeDOM(hit.pos); if (el instanceof HTMLElement) el.scrollIntoView({ block: 'start' }); };
      const stop = () => {
        pm.removeEventListener('docpages', again);
        for (const k of ['wheel', 'keydown', 'pointerdown'] as const) area.removeEventListener(k, stop, true);
      };
      pm.addEventListener('docpages', again);
      for (const k of ['wheel', 'keydown', 'pointerdown'] as const) area.addEventListener(k, stop, { capture: true, passive: true });
      window.setTimeout(stop, 1500);
      return true;
    },
    insertLink: (href, text) => editor?.chain().focus().insertContent({ type: 'text', text, marks: [{ type: 'link', attrs: { href } }] }).run(),
  }));

  // Zoom: "fit" shrinks the page to fit a narrow window or split view, and never blows it up past its real size.
  // When the whole app is shrunk (App size 80% on a 1080p monitor) the page may grow back to make up for it, so the
  // words on the page are not smaller than they would be in Word at 100%.
  const pageHost = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1);
  // The sheet: paper size, landscape, and what repeats on every page (header, footer, page number).
  const sh = sheetOf(props.page);
  const shSig = JSON.stringify(sh);
  const [paperW, paperH] = paperSize(sh);
  useEffect(() => {
    const el = pageHost.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setFit(Math.max(0.4, Math.min(Math.max(1, Math.min(1.3, 1 / appScaleNow())), (el.clientWidth - 32) / (paperW * 96 + 44)))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [editor, paperW]);
  useEffect(() => {
    if (editor && !editor.isDestroyed) setFurniture(editor.view, { h: paperH, sig: shSig, run: hasRuns(sh) ? (page, pages) => runs(sh, page, pages) : null });
  }, [editor, shSig]);
  const z = props.zoom === 'fit' ? fit : props.zoom / 100;
  useEffect(() => { cb.current.onZoomShown?.(Math.round(z * 100)); }, [z]);
  const [grid, setGrid] = useState(false);
  const threads = props.comments ?? [];
  const [commentsOpen, setCommentsOpen] = useState(false);
  // Suggested edits (docSuggest.ts; `suggestOn`, Settings > Editor, on unless switched off). Suggesting stays on for a doc while Drift runs.
  const [suggesting, setSuggestingNow] = useState(false);
  const [changesOpen, setChangesOpen] = useState(false);
  const [sugs, setSugs] = useState<Suggestion[]>([]);
  useEffect(() => {
    const on = SUGGESTING.has(props.docKey);
    setSuggestingNow(on);
    if (editor && !editor.isDestroyed) editor.commands.setSuggesting(on);
  }, [editor, props.docKey]);
  const setSuggesting = (on: boolean) => {
    if (on) SUGGESTING.add(props.docKey); else SUGGESTING.delete(props.docKey);
    setSuggestingNow(on);
    editor?.commands.setSuggesting(on);
  };
  // The list is read a moment after typing stops, so typing never waits for it.
  const sugDoc = editor?.state.doc;
  useEffect(() => {
    if (!editor || !sugDoc) return;
    const t = setTimeout(() => { if (!editor.isDestroyed) setSugs(suggestionsOf(editor.state.doc)); }, 250);
    return () => clearTimeout(t);
  }, [editor, sugDoc]);
  const [activeThread, setActiveThread] = useState<string | null>(null);
  const [focusNew, setFocusNew] = useState(0);
  openCommentRef.current = () => { setCommentsOpen(true); setFocusNew((n) => n + 1); };
  // A notification was clicked: open the panel at that thread.
  useEffect(() => { if (props.openThread) { setCommentsOpen(true); setActiveThread(props.openThread.id); } }, [props.openThread]);
  // Click highlighted (commented) text to see its thread.
  useEffect(() => {
    const el = pageHost.current;
    if (!el) return;
    const onClick = (ev: MouseEvent) => {
      const id = (ev.target as HTMLElement).closest('.cmark')?.getAttribute('data-comment');
      if (id) { setCommentsOpen(true); setActiveThread(id); }
    };
    el.addEventListener('click', onClick);
    return () => el.removeEventListener('click', onClick);
  }, []);
  useEffect(() => { setActiveThread(null); }, [props.docKey]);
  // The table options button that sits on the corner of the table you're in, and the right-click menu for tables.
  const tableItemsRef = useRef<() => MenuEntry[]>(() => []);
  const [tableBtn, setTableBtn] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!editor) return;
    const place = () => {
      if (!editor.isActive('table')) return setTableBtn(null);
      let node: Node;
      try { node = editor.view.domAtPos(editor.state.selection.from).node; } catch { return setTableBtn(null); } // view not mounted yet (doc starts with a table)
      const el = (node.nodeType === 1 ? (node as HTMLElement) : node.parentElement)?.closest('table');
      if (!el) return setTableBtn(null);
      const r = el.getBoundingClientRect();
      setTableBtn({ x: r.right + 6, y: r.top });
    };
    place();
    editor.on('selectionUpdate', place);
    editor.on('update', place);
    const host = pageHost.current;
    host?.addEventListener('scroll', place, { passive: true });
    window.addEventListener('resize', place);
    return () => { editor.off('selectionUpdate', place); editor.off('update', place); host?.removeEventListener('scroll', place); window.removeEventListener('resize', place); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, z]);
  // Drawing on the doc: a see-through layer over the page. Off = the drawings stay visible but you type normally.
  const [drawing, setDrawing] = useState(false);
  const [inkSel, setInkSel] = useState<string[]>([]);
  const [inkTools, setInkTools] = useState<InkTools>(() => ({ tool: 'pen', color: '#F38BA8', size: 3, fill: false, fontSize: 18, ...readSettings().docInkTools }));
  const ink = props.ink ?? [];
  const inkHist = useInkHistory(ink, (items) => cb.current.onInk?.(items));
  useEffect(() => { inkHist.reset(); setInkSel([]); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [props.docKey]);
  const setInk = (patch: Partial<InkTools>) => {
    if (patch.color && inkSel.length) inkHist.commit(ink.map((it) => (inkSel.includes(it.id) ? recolor(it, patch.color!) : it)));
    const n = { ...inkTools, ...patch };
    setInkTools(n);
    saveSettings({ docInkTools: n });
  };
  const st = useSettings();
  // Page view (Settings > Editor > Show pages in docs): where each page ends. Off = one endless page. Not on phones.
  const phone = document.documentElement.dataset.layout === 'phone';
  const pagesOn = st.docPages !== false && !phone;
  const pageSig = JSON.stringify([pagesOn, marginsOf(props.page), props.page.size, props.page.line, props.page.after, props.page.font, props.zoom]);
  useEffect(() => { if (editor && !editor.isDestroyed) refreshPages(editor.view); }, [editor, pageSig]);
  // "Page 2 of 5" + the Pages / Continuous switch, shown in this pane's bottom bar (App.tsx leaves an empty .pgslot there).
  const [slot, setSlot] = useState<Element | null>(null);
  const [pageInfo, setPageInfo] = useState<PageInfo>({ count: 0, tops: [0] });
  const [pageNow, setPageNow] = useState(1);
  useEffect(() => { setSlot(pageHost.current?.closest('.pane')?.querySelector('.pgslot') ?? null); }, [editor, props.docKey]);
  useEffect(() => {
    const host = pageHost.current;
    if (!editor || editor.isDestroyed || !host) return;
    const pm = editor.view.dom as HTMLElement;
    let tops = [0], raf = 0;
    const where = () => {
      raf = 0;
      const r = pm.getBoundingClientRect(), h = host.getBoundingClientRect();
      const k = r.width / (pm.offsetWidth || 1);
      const y = (h.top + h.height * 0.4 - r.top) / (k || 1);
      let n = 1;
      for (let i = 1; i < tops.length; i++) if (tops[i] <= y) n = i + 1;
      setPageNow(n);
    };
    const soon = () => { if (!raf) raf = requestAnimationFrame(where); };
    const got = (ev: Event) => { const d = (ev as CustomEvent<PageInfo>).detail; tops = d.tops; setPageInfo(d); soon(); };
    pm.addEventListener('docpages', got);
    host.addEventListener('scroll', soon, { passive: true });
    refreshPages(editor.view); // in case the first measure came before this was listening
    return () => { pm.removeEventListener('docpages', got); host.removeEventListener('scroll', soon); if (raf) cancelAnimationFrame(raf); };
  }, [editor]);
  const rulers = st.rulers;
  const lay = detectLayout(st.layout ?? 'auto');
  const fingerDraws = st.fingerDraw === 'on' ? true : st.fingerDraw === 'off' ? false : lay !== 'tablet';

  if (!editor) return null;
  const e = editor;
  const ts = e.getAttributes('textStyle');
  const imageOn = e.isActive('image');
  const inTable = e.isActive('table');
  const linkHref = e.getAttributes('link').href as string | undefined;
  const btn = (on: boolean, title: string, run: () => void, icon: React.ReactNode) => (
    <button className={`tb${on ? ' on' : ''}`} title={title} onMouseDown={(ev) => ev.preventDefault()} onClick={run}>{icon}</button>
  );
  const I = { className: 'icon' };
  const pg = props.page;
  const setPage = (x: Partial<PageStyle>) => props.onPageChange({ ...pg, ...x });
  const setSheet = (x: Partial<Sheet>) => setPage({ sheet: { ...sh, ...x } });
  const headingLevel = ([1, 2, 3, 4, 5, 6] as const).find((l) => e.isActive('heading', { level: l }));
  const paraStyle = e.getAttributes('paragraph').pstyle as ParaStyle | undefined;
  const bigStyle = !headingLevel && (paraStyle === 'title' || paraStyle === 'subtitle') ? paraStyle : null;
  const outlineOn = !!st.docOutline && !phone;
  const c = () => e.chain().focus();
  // Suggested edits: the feature, how many changes are waiting (one per id) and the one under the cursor.
  const sugFeature = st.suggestOn !== false;
  const sugCount = new Set(sugs.map((x) => x.id)).size;
  const sugHere = sugFeature && (changesOpen || sugCount) ? suggestionIdAt(e.state) : null;

  function tableItems(): MenuEntry[] {
    return [
      { label: 'Add row above', icon: <ArrowUpToLine {...I} />, run: () => c().addRowBefore().run() },
      { label: 'Add row below', icon: <ArrowDownToLine {...I} />, run: () => c().addRowAfter().run() },
      { label: 'Add column on the left', icon: <ArrowLeftToLine {...I} />, run: () => c().addColumnBefore().run() },
      { label: 'Add column on the right', icon: <ArrowRightToLine {...I} />, run: () => c().addColumnAfter().run() },
      'sep',
      { label: 'Delete this row', icon: <Minus {...I} />, run: () => c().deleteRow().run() },
      { label: 'Delete this column', icon: <Minus {...I} style={{ transform: 'rotate(90deg)' }} />, run: () => c().deleteColumn().run() },
      'sep',
      { label: 'Merge cells', disabled: !e.can().mergeCells(), run: () => c().mergeCells().run() },
      { label: 'Split cell', disabled: !e.can().splitCell(), run: () => c().splitCell().run() },
      { label: 'Header row on / off', run: () => c().toggleHeaderRow().run() },
      { label: 'Header column on / off', run: () => c().toggleHeaderColumn().run() },
      'sep',
      { label: 'Shade this cell…', run: () => pickColor((col) => c().setCellBg(col).run()) },
      { label: 'Clear cell shading', run: () => c().setCellBg(null).run() },
      { label: 'Center cell text up and down', run: () => c().setCellAlign('middle').run() },
      ...TABLE_STYLES.map(([v, l]) => ({ label: `Table style: ${l}`, run: () => c().setTableStyle(v).run() })),
      'sep',
      { label: 'Delete table', icon: <Trash2 {...I} />, danger: true, run: () => c().deleteTable().run() },
    ];
  }
  function tableMenu(ev: React.MouseEvent) {
    const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    openMenu({ clientX: rect.left, clientY: rect.bottom + 4, preventDefault() {}, stopPropagation() {} }, tableItems());
  }
  const menuUnder = (ev: React.MouseEvent, items: MenuEntry[]) => { const r = (ev.currentTarget as HTMLElement).getBoundingClientRect(); openMenu({ clientX: r.left, clientY: r.bottom + 4, preventDefault() {}, stopPropagation() {} }, items); };
  const pickedWords = wordsPicked(e);
  tableItemsRef.current = tableItems;
  /** Opens the color box once and hands back the picked color. */
  function pickColor(done: (col: string) => void) {
    const inp = colorIn.current;
    if (!inp) return;
    inp.onchange = () => done(inp.value);
    inp.click();
  }
  const blockAttrs = e.getAttributes(e.isActive('heading') ? 'heading' : 'paragraph');

  const info = searchInfo(e);
  return (
    <>
      <div className="toolbar" role="toolbar" aria-label="Document formatting">
        {btn(false, 'Undo (Ctrl+Z)', () => c().undo().run(), <Undo2 {...I} />)}
        {btn(false, 'Redo (Ctrl+Y)', () => c().redo().run(), <Redo2 {...I} />)}
        <span className="sep" />
        <select title="Style" value={headingLevel ? `h${headingLevel}` : bigStyle ?? 'p'}
          onChange={(ev) => {
            const v = ev.target.value;
            if (v === 'title' || v === 'subtitle') c().setParagraph().setParaStyle(v).run();
            else if (v === 'p') { if (bigStyle) c().setParagraph().setParaStyle('normal').run(); else c().setParagraph().run(); }
            else c().setHeading({ level: Number(v[1]) as 1 | 2 | 3 | 4 | 5 | 6 }).run();
          }}>
          <option value="p">Normal text</option>
          <option value="title">Title</option>
          <option value="subtitle">Subtitle</option>
          {[1, 2, 3, 4, 5, 6].map((l) => <option key={l} value={`h${l}`}>Heading {l}</option>)}
        </select>
        <select title="Font" value={(ts.fontFamily as string) ?? ''} onChange={(ev) => (ev.target.value ? c().setFontFamily(ev.target.value).run() : c().unsetFontFamily().run())}>
          <option value="">Default font</option>
          {FONT_GROUPS.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.fonts.map((f) => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
            </optgroup>
          ))}
        </select>
        <SizeBox title="Font size: type any size, or pick" value={ts.fontSize ? parseFloat(ts.fontSize as string) : null} sizes={DOC_SIZES} max={400}
          onSet={(n) => (n ? c().setFontSize(`${n}pt`).run() : c().unsetFontSize().run())} />
        <span className="sep" />
        {btn(e.isActive('bold'), 'Bold (Ctrl+B)', () => c().toggleBold().run(), <Bold {...I} />)}
        {btn(e.isActive('italic'), 'Italic (Ctrl+I)', () => c().toggleItalic().run(), <Italic {...I} />)}
        {btn(e.isActive('underline'), 'Underline (Ctrl+U)', () => c().toggleUnderline().run(), <Underline {...I} />)}
        {btn(e.isActive('strike'), 'Strikethrough', () => c().toggleStrike().run(), <Strikethrough {...I} />)}
        <button className={`tb${brushOn(e) ? ' on' : ''}`} title="Format painter: copy this look, then pick the words to give it to. Double-click to paint more than once (Esc stops)."
          onMouseDown={(ev) => ev.preventDefault()} onClick={() => (brushOn(e) ? dropBrush(e) : takeBrush(e, false))} onDoubleClick={() => takeBrush(e, true)}><Paintbrush {...I} /></button>
        <button className="tb" title="Change case (Shift+F3)" disabled={e.state.selection.empty} onMouseDown={(ev) => ev.preventDefault()} onClick={(ev) => menuUnder(ev, ([['sentence', 'Sentence case'], ['title', 'Title Case'], ['upper', 'UPPERCASE'], ['lower', 'lowercase']] as const).map(([k, label]) => ({ label, run: () => { changeCase(e, k); e.commands.focus(); } })))}><ALargeSmall {...I} /></button>
        {btn(e.isActive('superscript'), 'Superscript (Ctrl+.)', () => c().toggleSuperscript().run(), <SupIcon {...I} />)}
        {btn(e.isActive('subscript'), 'Subscript (Ctrl+,)', () => c().toggleSubscript().run(), <SubIcon {...I} />)}
        <label className="swatch" title="Text color">
          <span style={{ fontWeight: 700 }}>A</span>
          <span className="bar" style={{ background: (ts.color as string) ?? 'var(--ink)' }} />
          <input type="color" list="drift-colors" onChange={(ev) => c().setColor(ev.target.value).run()} />
        </label>
        <label className="swatch" title="Highlight">
          <Highlighter {...I} />
          <span className="bar" style={{ background: 'var(--yellow)' }} />
          <input type="color" defaultValue="#F9E2AF" onChange={(ev) => c().toggleHighlight({ color: ev.target.value }).run()} />
        </label>
        <datalist id="drift-design-colors">{DESIGN_SWATCHES.map((col) => <option key={col} value={col} />)}</datalist>
        <input ref={colorIn} type="color" list="drift-design-colors" style={{ position: 'fixed', left: -100, width: 1, height: 1, opacity: 0 }} tabIndex={-1} aria-hidden />
        <datalist id="drift-colors">{COLORS.map((col) => <option key={col} value={col} />)}</datalist>
        <span className="sep" />
        {btn(e.isActive({ textAlign: 'left' }), 'Align left', () => c().setTextAlign('left').run(), <AlignLeft {...I} />)}
        {btn(e.isActive({ textAlign: 'center' }), 'Center', () => c().setTextAlign('center').run(), <AlignCenter {...I} />)}
        {btn(e.isActive({ textAlign: 'right' }), 'Align right', () => c().setTextAlign('right').run(), <AlignRight {...I} />)}
        {btn(e.isActive({ textAlign: 'justify' }), 'Justify', () => c().setTextAlign('justify').run(), <AlignJustify {...I} />)}
        <button className={`tb${blockAttrs.line ? ' on' : ''}`} title="Line spacing of the paragraphs you picked" onMouseDown={(ev) => ev.preventDefault()} onClick={(ev) => menuUnder(ev, [
          { label: `Like the rest of the doc (${pg.line})`, hint: blockAttrs.line ? undefined : '✓', run: () => c().setParaLine(null).run() }, 'sep',
          ...LINES.map((n) => ({ label: n === 1 ? 'Single' : n === 2 ? 'Double' : String(n), hint: blockAttrs.line === n ? '✓' : undefined, run: () => void c().setParaLine(n).run() })),
        ])}><UnfoldVertical {...I} /></button>
        <span className="sep" />
        {btn(e.isActive('bulletList'), 'Bullets', () => c().toggleBulletList().run(), <List {...I} />)}
        {btn(e.isActive('orderedList'), 'Numbering', () => c().toggleOrderedList().run(), <ListOrdered {...I} />)}
        {btn(e.isActive('taskList'), 'Checklist (Ctrl+Shift+9)', () => c().toggleTaskList().run(), <ListChecks {...I} />)}
        {btn(false, 'Outdent (Shift+Tab)', () => c().outdent().run(), <IndentDecrease {...I} />)}
        {btn(false, 'Indent (Tab)', () => c().indent().run(), <IndentIncrease {...I} />)}
        {btn(e.isActive('blockquote'), 'Quote', () => c().toggleBlockquote().run(), <Quote {...I} />)}
        {btn(e.isActive('codeBlock'), 'Code block', () => c().toggleCodeBlock().run(), <Code {...I} />)}
        {btn(false, 'Line', () => c().setHorizontalRule().run(), <Minus {...I} />)}
        {btn(false, 'Page break (Ctrl+Enter)', () => c().setPageBreak().run(), <SeparatorHorizontal {...I} />)}
        <button className={`tb${columnsAt(e.state) ? ' on' : ''}`} title="Columns: put what you picked side by side" onMouseDown={(ev) => ev.preventDefault()} onClick={(ev) => {
          const n = columnsAt(e.state)?.node.childCount ?? 0;
          menuUnder(ev, [
            { label: '2 columns', hint: n === 2 ? '✓' : undefined, run: () => void c().setColumns(2).run() },
            { label: '3 columns', hint: n === 3 ? '✓' : undefined, run: () => void c().setColumns(3).run() },
            ...(n ? ['sep' as const, { label: 'Back to one column', run: () => void c().unsetColumns().run() }] : []),
          ]);
        }}><Columns3 {...I} /></button>
        {btn(false, 'Table of contents: a list of this doc\'s headings with their pages', () => c().insertToc().run(), <TableOfContents {...I} />)}
        {btn(false, 'Footnote: a small number here, its note at the end of the doc', () => insertFootnote(e), <Asterisk {...I} />)}
        <span className="tgwrap">
          <button className={`tb${inTable || grid ? ' on' : ''}`} title={inTable ? 'Table: add or remove rows and columns' : 'Insert a table: pick the size'} onMouseDown={(ev) => ev.preventDefault()}
            onClick={(ev) => (inTable ? tableMenu(ev) : setGrid((g) => !g))}><TableIcon {...I} /></button>
          {grid && <TableGrid onClose={() => setGrid(false)} onPick={(rows, cols) => c().insertTable({ rows, cols, withHeaderRow: true }).run()} />}
        </span>
        {props.onCleanUp && btn(false, 'Clean up text: fix pasted junk (Ctrl+Alt+C)', props.onCleanUp, <Eraser {...I} />)}
        {props.onComments && (
          <button className={`tb${commentsOpen ? ' on' : ''}`} title="Comment: select text and comment on it, or comment on the whole doc (Ctrl+Alt+M)"
            onMouseDown={(ev) => ev.preventDefault()} onClick={() => { setCommentsOpen(true); setChangesOpen(false); setFocusNew((n) => n + 1); }}>
            <MessageSquarePlus {...I} />{threads.filter((t) => !t.resolved).length ? <span className="tbcount">{threads.filter((t) => !t.resolved).length}</span> : null}
          </button>
        )}
        {sugFeature && (
          <button className={`tb${suggesting || changesOpen ? ' on' : ''}`} title={suggesting ? 'Suggesting changes: what you type and delete waits for someone to accept it. Click for the list.' : 'Suggest changes: edits wait for someone to accept them. Click for the list.'}
            onMouseDown={(ev) => ev.preventDefault()} onClick={() => { setChangesOpen((v) => !v); setCommentsOpen(false); }}>
            <FilePenLine {...I} />{sugCount ? <span className="tbcount">{sugCount}</span> : null}
          </button>
        )}
        {props.onInk && btn(drawing, drawing ? 'Stop drawing (back to typing)' : 'Draw on this doc: pen, highlighter, shapes', () => { setDrawing((d) => !d); setInkSel([]); }, <PenLine {...I} />)}
        {btn(!!linkHref, 'Link: a website or another note (Ctrl+Shift+K)', () => void addLink(), <Link2 {...I} />)}
        {btn(false, 'Insert picture', props.onPickImage, <ImagePlus {...I} />)}
        {btn(pageOpen, 'Page setup: font, spacing, indents, margins', () => setPageOpen((v) => !v), <FileCog {...I} />)}
        {!phone && btn(outlineOn, 'Outline: this doc\'s headings, click one to go there', () => saveSettings({ docOutline: !st.docOutline }), <ListTree {...I} />)}
        {btn(!!findOpen, 'Find and replace (Ctrl+F / Ctrl+H)', () => (findOpen ? closeFind() : openFind('find')), <Search {...I} />)}
        {imageOn && (
          <>
            <span className="sep" />
            <select title="Picture layout" value={e.getAttributes('image').layout ?? 'block'} onChange={(ev) => c().updateAttributes('image', { layout: ev.target.value }).run()}>
              <option value="inline">In line with text</option>
              <option value="block">Own line (text below)</option>
              <option value="left">Wrap: picture left</option>
              <option value="right">Wrap: picture right</option>
            </select>
          </>
        )}
      </div>
      {linkHref && (
        <div className="linkbar">
          <Link2 className="icon" />
          <span className="href" title={linkHref}>{linkHref.startsWith('drift:') ? decodeURI(linkHref.slice(6)) : linkHref}</span>
          <button className="btn small" onClick={() => props.onOpenLink(linkHref)}><ExternalLink className="icon" />Open</button>
          <button className="btn small" onClick={() => void addLink()}>Edit</button>
          <button className="btn small" onClick={() => c().extendMarkRange('link').unsetLink().run()}><Unlink className="icon" />Remove</button>
          <span className="muted">Ctrl+click a link to open it</span>
        </div>
      )}
      {findOpen && (
        <div className="findbar">
          <Search className="icon" />
          <input ref={findInput} value={term} placeholder="Find in this doc" onChange={(ev) => { setTerm(ev.target.value); setSearch(e, ev.target.value); }}
            onKeyDown={(ev) => { if (ev.key === 'Enter') searchStep(e, ev.shiftKey ? -1 : 1); if (ev.key === 'Escape') closeFind(); }} />
          <span className="muted count">{term ? (info.count ? `${info.index + 1} of ${info.count}` : 'No matches') : ''}</span>
          <button className="iconbtn" title="Previous (Shift+Enter)" onClick={() => searchStep(e, -1)}><ChevronUp {...I} /></button>
          <button className="iconbtn" title="Next (Enter)" onClick={() => searchStep(e, 1)}><ChevronDown {...I} /></button>
          {findOpen === 'replace' ? (
            <>
              <input value={repl} placeholder="Replace with" onChange={(ev) => setRepl(ev.target.value)} onKeyDown={(ev) => { if (ev.key === 'Enter') replaceOne(e, repl); if (ev.key === 'Escape') closeFind(); }} />
              <button className="btn small" disabled={!info.count} onClick={() => replaceOne(e, repl)}>Replace</button>
              <button className="btn small" disabled={!info.count} onClick={() => toast(`Replaced ${replaceAll(e, repl)}`)}>All</button>
            </>
          ) : (
            <button className="iconbtn" title="Replace" onClick={() => setFindOpen('replace')}><Replace {...I} /></button>
          )}
          <button className="iconbtn" title="Close (Esc)" onClick={closeFind}><X {...I} /></button>
        </div>
      )}
      {pageOpen && (
        <div className="pagebar">
          <FileCog className="icon" />
          <label>Font <select value={pg.font} onChange={(ev) => setPage({ font: ev.target.value })}>
            <option value="">App default</option>
            {FONT_GROUPS.map((g) => <optgroup key={g.label} label={g.label}>{g.fonts.map((f) => <option key={f} value={f}>{f}</option>)}</optgroup>)}
          </select></label>
          <label>Size <select value={String(pg.size)} onChange={(ev) => setPage({ size: Number(ev.target.value) })}>
            {DOC_SIZES.map((x) => <option key={x} value={String(x)}>{x}</option>)}</select></label>
          <label>Spacing <select value={String(pg.line)} onChange={(ev) => setPage({ line: Number(ev.target.value) })}>
            {LINE_CHOICES.map(([v, l]) => <option key={v} value={String(v)}>{l}</option>)}</select></label>
          <label>After paragraphs <select value={String(pg.after)} onChange={(ev) => setPage({ after: Number(ev.target.value) })}>
            {[0, 4, 6, 8, 10, 12, 18].map((v) => <option key={v} value={String(v)}>{v} pt</option>)}</select></label>
          <label>Margins <select value={pg.sides ? 'custom' : String(pg.margin)} onChange={(ev) => { if (ev.target.value !== 'custom') setPage({ margin: Number(ev.target.value), sides: undefined }); }}>
            {pg.sides && <option value="custom">Custom (rulers)</option>}
            {[0.5, 0.75, 1, 1.25, 1.5].map((v) => <option key={v} value={String(v)}>{v}"</option>)}</select></label>
          <label className="pgcheck"><input type="checkbox" checked={pg.indent} onChange={(ev) => setPage({ indent: ev.target.checked })} /> Indent first lines</label>
          <span className="sep" />
          <label>This paragraph <select value={paraStyle === 'noindent' || paraStyle === 'hang' ? paraStyle : 'normal'} onChange={(ev) => c().setParaStyle(ev.target.value as ParaStyle).run()}>
            <option value="normal">Normal</option><option value="noindent">No indent</option><option value="hang">Hanging indent</option></select></label>
          <label>Style <select value={(blockAttrs.block as string) ?? ''} onChange={(ev) => c().setBlock((ev.target.value || null) as BlockKind | null, blockAttrs.bc ?? '#1E3A5F', ev.target.value === 'band' ? (blockAttrs.bf ?? '#1E3A5F') : ev.target.value === 'box' || ev.target.value === 'pill' ? (blockAttrs.bf ?? '#E8EEF6') : null, ev.target.value === 'band' ? '#FFFFFF' : null).run()}>
            {BLOCK_CHOICES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          {blockAttrs.block && <label>Color <input type="color" list="drift-design-colors" value={String(blockAttrs.block === 'band' ? blockAttrs.bf ?? '#1E3A5F' : blockAttrs.bc ?? '#1E3A5F')}
            onChange={(ev) => c().setBlock(blockAttrs.block, blockAttrs.block === 'band' ? blockAttrs.bc : ev.target.value, blockAttrs.block === 'band' ? ev.target.value : blockAttrs.bf, blockAttrs.bt).run()} /></label>}
          <label className="pgcheck" title="Show this doc on white paper and print every color"><input type="checkbox" checked={!!pg.design} onChange={(ev) => setPage({ design: ev.target.checked ? { look: 'custom', color: '#1E3A5F' } : undefined })} /> Designed page</label>
          <button className="iconbtn" title="Close" onClick={() => setPageOpen(false)}><X {...I} /></button>
        </div>
      )}
      {pageOpen && (
        <div className="pagebar sheetbar">
          <label>Paper <select value={sh.paper} onChange={(ev) => setSheet({ paper: ev.target.value as Paper })}>
            {(Object.keys(PAPERS) as Paper[]).map((k) => <option key={k} value={k}>{PAPERS[k][0]}</option>)}</select></label>
          <label>Layout <select value={sh.landscape ? 'l' : 'p'} onChange={(ev) => setSheet({ landscape: ev.target.value === 'l' })}>
            <option value="p">Portrait</option><option value="l">Landscape</option></select></label>
          <span className="sep" />
          <label>Header <input type="text" value={sh.head} maxLength={120} placeholder="Top of every page" onChange={(ev) => setSheet({ head: ev.target.value })} /></label>
          <select value={sh.headAt} title="Where the header sits" aria-label="Where the header sits" onChange={(ev) => setSheet({ headAt: ev.target.value as Spot })}>
            {SPOTS.map((x) => <option key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}</option>)}</select>
          <label>Footer <input type="text" value={sh.foot} maxLength={120} placeholder="Bottom of every page" onChange={(ev) => setSheet({ foot: ev.target.value })} /></label>
          <select value={sh.footAt} title="Where the footer sits" aria-label="Where the footer sits" onChange={(ev) => setSheet({ footAt: ev.target.value as Spot })}>
            {SPOTS.map((x) => <option key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}</option>)}</select>
          <span className="sep" />
          <label>Page number <select value={sh.num} onChange={(ev) => setSheet({ num: ev.target.value as NumAt })}>
            {NUM_SPOTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          {sh.num && <select value={sh.numStyle} title="How the page number reads" aria-label="How the page number reads" onChange={(ev) => setSheet({ numStyle: ev.target.value as NumStyle })}>
            {NUM_STYLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}
          {hasRuns(sh) && <label className="pgcheck" title="Leave the header, footer and page number off page 1 (a title page)"><input type="checkbox" checked={sh.skipFirst} onChange={(ev) => setSheet({ skipFirst: ev.target.checked })} /> Not on page 1</label>}
        </div>
      )}
      {tableBtn && createPortal(
        <button className="tablebtn" style={{ left: tableBtn.x, top: tableBtn.y }} title="Table options: add or delete rows and columns, delete the table"
          onMouseDown={(ev) => ev.preventDefault()}
          onClick={(ev) => { const r = ev.currentTarget.getBoundingClientRect(); openMenu({ clientX: r.left, clientY: r.bottom + 4, preventDefault() {}, stopPropagation() {} }, tableItemsRef.current()); }}>
          <TableProperties className="icon" />
        </button>, document.body)}
      {drawing && (
        <InkToolbar v={inkTools} set={setInk} onUndo={inkHist.undo} onRedo={inkHist.redo} canUndo={inkHist.canUndo} canRedo={inkHist.canRedo}
          onClear={() => { if (ink.length) { inkHist.commit([]); setInkSel([]); } }}
          extra={<button className="btn small" onClick={() => setDrawing(false)}>Done drawing</button>} />
      )}
      {props.tagBar}
      {slot && !phone && createPortal(
        <>
          {sugFeature && (suggesting
            ? <button className="pgsug on" title="Suggesting changes. Click to edit normally again." onMouseDown={(ev) => ev.preventDefault()} onClick={() => setSuggesting(false)}><FilePenLine className="icon" />Suggesting</button>
            : <button className="pgsug" title="Suggest changes: what you type and delete waits for someone to accept it" onMouseDown={(ev) => ev.preventDefault()} onClick={() => setSuggesting(true)}><FilePenLine className="icon" />Suggest</button>)}
          {sugFeature && sugCount > 0 && <button className="pgsug" title="See the changes waiting, and accept or reject them" onClick={() => { setChangesOpen(true); setCommentsOpen(false); }}>{sugCount} {sugCount === 1 ? 'change' : 'changes'}</button>}
          {pickedWords > 0 && <span className="pgnow">{pickedWords.toLocaleString()} picked</span>}
          {pagesOn && pageInfo.count > 0 && <span className="pgnow">Page {Math.min(pageNow, pageInfo.count)} of {pageInfo.count}</span>}
          <span className="pgseg" role="group" aria-label="Page view">
            <button className={pagesOn ? 'on' : ''} title="Show where each page ends" onClick={() => saveSettings({ docPages: true })}>Pages</button>
            <button className={pagesOn ? '' : 'on'} title="One endless page, no page gaps" onClick={() => saveSettings({ docPages: false })}>Continuous</button>
          </span>
        </>, slot)}
      <div className="docbody">
      {outlineOn && (() => {
        // The outline: every heading, indented by level; the one the cursor is under is marked.
        const heads = headings(e.state.doc);
        const top = Math.min(6, ...heads.map((h) => h.level));
        const at = e.state.selection.from;
        const cur = heads.reduce((n, h, i) => (h.pos <= at ? i : n), -1);
        return (
          <aside className="docoutline" aria-label="Outline">
            <header>Outline<span className="grow" /><button className="iconbtn" title="Close the outline" onClick={() => saveSettings({ docOutline: false })}><X {...I} /></button></header>
            <div className="outlist">
              {heads.map((h, i) => (
                <button key={`${h.pos}-${i}`} className={`outrow${i === cur ? ' on' : ''}`} style={{ paddingLeft: 10 + (h.level - top) * 12 }} title={h.text}
                  onClick={() => jumpTo(e, h.pos)}
                  onContextMenu={props.copyHeading || props.readSection ? (ev) => openMenu(ev, [
                    ...(props.readSection ? [{ label: 'Read this section', run: () => props.readSection!(h.pos) }] : []),
                    ...(props.copyHeading ? [{ label: 'Copy link to this heading', run: () => props.copyHeading!(h.text) }] : []),
                  ]) : undefined}>{h.text}</button>
              ))}
              {!heads.length && <p className="muted">Give a line the Heading 1, 2 or 3 style and it shows here.</p>}
            </div>
          </aside>
        );
      })()}
      {st.pageStrip !== false && !phone && <Suspense fallback={null}><PageStrip key={props.docKey} doc={e} /></Suspense>}
      <div className={`editorwrap docpage${pg.indent ? ' indented' : ''}${pg.design ? ' dz' : ''}`} ref={pageHost} style={{ ...pageVars(pg), ...sheetVars(sh) } as React.CSSProperties}
        data-pages={pagesOn ? 'on' : 'off'}>
        <div className="docscale" style={{ zoom: z } as React.CSSProperties}>
          <div className={`pagewrap${rulers ? ' withrulers' : ''}`}>
            {rulers && <Rulers sides={marginsOf(pg)} zoom={z} w={paperW} h={paperH} onChange={(sides) => setPage({ sides })} />}
            <div className={`pagecore${drawing ? ' drawing' : ''}`}>
              <DragHandle editor={e} className="draghandle">
                <div title="Drag to move this paragraph, picture or table"><GripVertical className="icon" /></div>
              </DragHandle>
              <EditorContent editor={e} />
              {(drawing || ink.length > 0) && (
                <div className="docink"
                  onKeyDown={(ev) => {
                    if (!drawing) return;
                    const k = ev.key.toLowerCase();
                    if ((ev.ctrlKey || ev.metaKey) && k === 'z') { ev.preventDefault(); ev.stopPropagation(); if (ev.shiftKey) inkHist.redo(); else inkHist.undo(); }
                    else if ((ev.ctrlKey || ev.metaKey) && k === 'y') { ev.preventDefault(); ev.stopPropagation(); inkHist.redo(); }
                    else if (!ev.ctrlKey && !ev.metaKey && !ev.altKey && TOOL_KEYS[k] && TOOL_KEYS[k] !== 'hand' && TOOL_KEYS[k] !== 'text') setInk({ tool: TOOL_KEYS[k] });
                  }}>
                  <InkSurface items={ink} commit={inkHist.commit} {...inkTools} active={drawing} selected={inkSel} onSelect={setInkSel} fingerDraws={fingerDraws} />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      {commentsOpen && props.onComments && (
        <CommentsPanel threads={threads} me={props.me ?? { name: 'Me', color: '#89B4FA' }} people={props.people ?? []}
          selection={e.state.selection.empty ? '' : e.state.doc.textBetween(e.state.selection.from, e.state.selection.to, ' ')}
          activeId={activeThread} focusNew={focusNew}
          onAdd={(t) => {
            const sel = e.state.selection;
            if (!sel.empty) c().setComment(t.id).run();
            props.onComments?.([...threads, t]);
            setActiveThread(t.id);
          }}
          onChange={(ts) => props.onComments?.(ts)}
          onDelete={(id) => { c().removeComment(id).run(); props.onComments?.(threads.filter((t) => t.id !== id)); }}
          onPick={(id) => {
            setActiveThread(id);
            let from = -1, to = -1;
            e.state.doc.descendants((node, pos) => {
              if (node.marks.some((m) => m.type.name === 'comment' && m.attrs.id === id)) { if (from < 0) from = pos; to = pos + node.nodeSize; }
            });
            if (from >= 0) { e.chain().focus().setTextSelection({ from, to }).scrollIntoView().run(); }
          }}
          onClose={() => setCommentsOpen(false)} />
      )}
      {changesOpen && sugFeature && (
        <ChangesPanel list={sugs} suggesting={suggesting} activeId={sugHere}
          onSuggesting={setSuggesting}
          onPick={(x) => {
            const now = suggestionsOf(e.state.doc).find((y) => y.id === x.id && y.kind === x.kind);
            if (now) e.chain().focus().setTextSelection({ from: now.from, to: now.to }).scrollIntoView().run();
          }}
          onAccept={(id) => { c().acceptSuggestion(id).run(); setSugs(suggestionsOf(e.state.doc)); }}
          onReject={(id) => { c().rejectSuggestion(id).run(); setSugs(suggestionsOf(e.state.doc)); }}
          onAll={(yes) => { if (yes) c().acceptAllSuggestions().run(); else c().rejectAllSuggestions().run(); setSugs(suggestionsOf(e.state.doc)); }}
          onClose={() => setChangesOpen(false)} />
      )}
      {props.aside}
      </div>
    </>
  );
});
