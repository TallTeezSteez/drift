// The Outline beside a notebook page (.md): headings 1 to 4, click one to go there, the one you are in is marked.
// Loads late, with the heading links code (deepLinks.ts). Same look as the Docs outline (.docoutline in app.css).
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { setSettings } from '../lib/settings';
import { openMenu } from './store';
import { outlineOf, headingsOf, headingAt, headingKey, pageHeadings, scrollToHeading } from '../lib/deepLinks';

interface Props {
  text: string;
  /** The editor's cursor line (1-based). */
  line: number;
  /** Preview is showing (scroll it) instead of the editor (put the cursor on the line). */
  preview: boolean;
  onGo(line: number): void;
  /** Links into Drift on: right-click a heading = Copy link to this heading. */
  copyHeading?(heading: string): void;
  /** Read aloud on: right-click a heading = Read this section (the heading's line, 1-based). */
  readSection?(line: number): void;
}

export default function PageOutline({ text, line, preview, onGo, copyHeading, readSection }: Props) {
  const [heads, setHeads] = useState(() => outlineOf(text));
  const textRef = useRef(text);
  textRef.current = text;
  const box = useRef<HTMLElement>(null);
  const [seenLine, setSeenLine] = useState(0); // Preview: the line of the heading at the top of the view

  // Updates 300 ms after typing stops, never on every key.
  useEffect(() => {
    const id = window.setTimeout(() => setHeads(outlineOf(text)), 300);
    return () => window.clearTimeout(id);
  }, [text]);

  // Preview: mark the heading at the top of the view as it scrolls.
  useEffect(() => {
    if (!preview) return;
    const scroller = box.current?.parentElement?.querySelector<HTMLElement>(':scope > .editorwrap');
    if (!scroller) return;
    let raf = 0;
    const look = () => {
      raf = 0;
      const r = scroller.getBoundingClientRect();
      const top = r.top + Math.min(120, r.height / 4); // a heading in the top part of the view counts as the one you are in
      const els = pageHeadings(scroller);
      let el: HTMLElement | undefined;
      for (const h of els) { if (h.getBoundingClientRect().top <= top) el = h; else break; }
      if (!el) { setSeenLine(0); return; }
      const k = headingKey(el.textContent ?? '');
      const n = els.slice(0, els.indexOf(el)).filter((h) => headingKey(h.textContent ?? '') === k).length;
      // The same heading in the page's text (all levels, so h5 / h6 count like the page does).
      let c = 0;
      const hit = headingsOf(textRef.current).find((h) => headingKey(h.text) === k && c++ === n);
      setSeenLine(hit?.line ?? 0);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(look); };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    const first = window.setTimeout(look, 350); // the finished page draws a moment later
    return () => { scroller.removeEventListener('scroll', onScroll); window.clearTimeout(first); if (raf) cancelAnimationFrame(raf); };
  }, [preview, heads]);

  const cur = headingAt(heads, preview ? seenLine : line);
  const top = Math.min(4, ...heads.map((h) => h.level));

  const go = (i: number) => {
    const fresh = outlineOf(textRef.current); // typing in the last 300 ms may have moved it
    const h = fresh.find((f) => f.text === heads[i].text && f.n === heads[i].n) ?? heads[i]; // same words, same copy: its line now
    if (!preview) return onGo(h.line);
    const scroller = box.current?.parentElement?.querySelector<HTMLElement>(':scope > .editorwrap');
    if (scroller) scrollToHeading(scroller, h.text, true, h.n);
  };

  return (
    <aside className="docoutline pgoutline" aria-label="Outline" ref={box}>
      <header>Outline<span className="grow" /><button className="iconbtn" title="Close the outline" onClick={() => setSettings({ pageOutlineOpen: false })}><X className="icon" /></button></header>
      <div className="outlist">
        {heads.map((h, i) => (
          <button key={`${h.line}-${i}`} className={`outrow${i === cur ? ' on' : ''}`} style={{ paddingLeft: 10 + (h.level - top) * 12 }} title={h.text}
            onMouseDown={(e) => e.preventDefault()} onClick={() => go(i)}
            onContextMenu={copyHeading || readSection ? (e) => {
              const fresh = outlineOf(textRef.current).find((f) => f.text === h.text && f.n === h.n) ?? h; // its line now
              openMenu(e, [
                ...(readSection ? [{ label: 'Read this section', run: () => readSection(fresh.line) }] : []),
                ...(copyHeading ? [{ label: 'Copy link to this heading', run: () => copyHeading(h.text) }] : []),
              ]);
            } : undefined}>{h.text}</button>
        ))}
        {!heads.length && <p className="muted">No headings yet. Start a line with # to make one.</p>}
      </div>
    </aside>
  );
}
