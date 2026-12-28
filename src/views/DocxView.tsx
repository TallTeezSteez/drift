// Word exact view (Settings > Editor > "Word files: exact view", `docxView`): shows a .docx the way Word lays it out —
// font sizes, bold, indents, table borders (and no borders where the table has none), page size and breaks —
// using docx-preview (Apache-2.0). Read-only; "Edit a copy" makes the usual Drift doc copy. Loaded only when opened.
//
// Safety: the file can come from anyone. docx-preview builds the page with DOM calls (no HTML strings); embedded
// HTML chunks, comments and tracked changes are left off, the page sits in its own shadow root so its styles can't
// touch Drift, and links never navigate the window: web links go to the browser, anything else is dropped.
import { useEffect, useRef, useState } from 'react';
import { FilePenLine, Minus, Plus } from 'lucide-react';
import './docxview.css';

/** Only pictures carried inside the file (data: / blob:) may load: any other url() and any @import in the file's
 *  styles are cut, and so are outside picture addresses. */
const OUTSIDE_URL = /url\(\s*(?!['"]?\s*(?:data:|blob:))[^)]*\)/gi;
function scrub(el: HTMLElement) {
  const clean = (css: string) => css.replace(/@import[^;]*;?/gi, '').replace(OUTSIDE_URL, 'none');
  for (const st of el.querySelectorAll('style')) st.textContent = clean(st.textContent ?? '');
  for (const x of el.querySelectorAll<HTMLElement>('[style]')) x.setAttribute('style', clean(x.getAttribute('style') ?? ''));
  for (const img of el.querySelectorAll('img')) if (!/^(data:|blob:)/i.test(img.getAttribute('src') ?? '')) img.removeAttribute('src');
  for (const n of el.querySelectorAll('script, iframe, object, embed, link, meta, base')) n.remove();
}

export default function DocxView({ name, load, onEditCopy, onOpenLink }: {
  name: string;
  /** The Word file's bytes; null = no longer available (an outside file after Drift restarted). */
  load(): Promise<Uint8Array | null>;
  onEditCopy(): void;
  onOpenLink(url: string): void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'gone' | 'error'>('loading');
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState(0); // 0 = fit the width
  const pageW = useRef(816);

  useEffect(() => {
    let live = true;
    const el = host.current;
    if (!el) return;
    const root = el.shadowRoot ?? el.attachShadow({ mode: 'open' });
    root.replaceChildren();
    void (async () => {
      try {
        const data = await load();
        if (!live) return;
        if (!data) return setState('gone');
        const [{ parseAsync, renderDocument }, { applyExactLayout, EXACT_CSS }] = await Promise.all([import('docx-preview'), import('./docxExact')]);
        // Drawn off-page first and cleaned before it goes in, so nothing in the file can load anything from outside.
        const style = document.createElement('div');
        const body = document.createElement('div');
        body.className = 'dv-body';
        const opts = {
          className: 'docx', inWrapper: true, breakPages: true, ignoreWidth: false, ignoreHeight: false, ignoreFonts: false,
          renderHeaders: true, renderFooters: true, renderFootnotes: true, renderEndnotes: true,
          renderAltChunks: false, renderComments: false, renderChanges: false, useBase64URL: true, experimental: false,
        };
        // Parse, add what docx-preview skips in "exact layout" files (lines pinned with frames, letter stretch, the page
        // picture behind the text; scanned-page Word copies are built that way), then draw.
        const parsed = await parseAsync(new Blob([data as BlobPart]), opts);
        const exact = applyExactLayout(parsed, data);
        for (const n of await renderDocument(parsed, opts)) (n.nodeName === 'STYLE' ? style : body).appendChild(n);
        if (!live) return;
        scrub(style);
        scrub(body);
        root.append(style, body);
        // Wrapper look: Drift's own background around white pages.
        const own = document.createElement('style');
        own.textContent = ':host{display:block}.docx-wrapper{background:transparent!important;padding:24px 0 40vh!important}'
          + '.docx-wrapper>section.docx{margin-bottom:24px!important;box-shadow:var(--shadow-2)!important}' + (exact ? EXACT_CSS : '');
        root.append(own);
        for (const a of root.querySelectorAll('a')) {
          const href = a.getAttribute('href') ?? '';
          if (!/^(https?:|mailto:|#)/i.test(href)) a.removeAttribute('href');
        }
        const first = root.querySelector<HTMLElement>('section.docx');
        if (first) pageW.current = first.offsetWidth || 816;
        setState('ready');
      } catch (e) {
        if (!live) return;
        setError(String((e as Error)?.message ?? e));
        setState('error');
      }
    })();
    const click = (e: Event) => {
      const a = (e.composedPath()[0] as HTMLElement | undefined)?.closest?.('a');
      if (!a) return;
      e.preventDefault();
      const href = a.getAttribute('href') ?? '';
      if (href.startsWith('#')) root.getElementById?.(href.slice(1))?.scrollIntoView();
      else if (/^(https?:|mailto:)/i.test(href)) onOpenLink(href);
    };
    root.addEventListener('click', click);
    return () => { live = false; root.removeEventListener('click', click); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  // Fit the page to the pane's width (never bigger than real size), or the zoom picked with − / +.
  const [fit, setFit] = useState(1);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setFit(Math.min(1, Math.max(0.3, (el.clientWidth - 32) / pageW.current))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [state]);
  const scale = zoom || fit;

  return (
    <div className="docxview">
      <div className="dv-bar">
        <span className="dv-name">{name}</span>
        <span className="muted">Word file · read-only</span>
        <span className="grow" />
        <button className="iconbtn small" title="Smaller" onClick={() => setZoom(Math.max(0.3, Math.round((scale - 0.1) * 10) / 10))}><Minus className="icon" /></button>
        <button className="btn small dv-zoom" title="Fit the page width" onClick={() => setZoom(0)}>{Math.round(scale * 100)}%</button>
        <button className="iconbtn small" title="Bigger" onClick={() => setZoom(Math.min(2.5, Math.round((scale + 0.1) * 10) / 10))}><Plus className="icon" /></button>
        <button className="btn small primary" onClick={onEditCopy} title="Make a Drift doc copy you can edit. The Word file stays untouched."><FilePenLine className="icon" />Edit a copy</button>
      </div>
      {state === 'loading' && <p className="dv-note muted">Opening…</p>}
      {state === 'gone' && <p className="dv-note muted">This Word file was opened from outside Drift. Open it again with File › Open.</p>}
      {state === 'error' && <p className="dv-note">Couldn't show this Word file exactly ({error}). Use Edit a copy to open it as a Drift doc.</p>}
      <div ref={scroller} className="dv-pages"><div ref={host} style={{ zoom: scale }} /></div>
    </div>
  );
}
