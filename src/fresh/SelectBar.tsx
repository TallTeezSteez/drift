// The small bar over picked text: the eight things you format with, and nothing the rest of the time.
// Works on pages (.md) and documents (.ddoc). Hidden while the full formatting bar is showing.
import { useEffect, useRef, useState } from 'react';
import { Bold, CheckSquare, Heading2, Highlighter, Italic, Link2, List, Strikethrough, Volume2 } from 'lucide-react';

export type Act = 'bold' | 'italic' | 'strike' | 'mark' | 'h' | 'list' | 'task' | 'link';
const ACTS: [Act, string, typeof Bold][] = [['bold', 'Bold (Ctrl+B)', Bold], ['italic', 'Italic (Ctrl+I)', Italic], ['strike', 'Strikethrough', Strikethrough], ['mark', 'Highlight', Highlighter],
  ['h', 'Heading', Heading2], ['list', 'List', List], ['task', 'Checklist', CheckSquare], ['link', 'Link', Link2]];

/** `onRead` = Read aloud is on: a speaker reads the picked words (pages and docs). */
export default function SelectBar({ onAct, onRead }: { onAct(a: Act): void; onRead?: () => void }) {
  const [at, setAt] = useState<{ x: number; y: number; below: boolean; page: boolean } | null>(null);
  const down = useRef(false);
  useEffect(() => {
    const look = () => {
      const sel = document.getSelection();
      const el = (sel?.anchorNode instanceof Element ? sel.anchorNode : sel?.anchorNode?.parentElement)?.closest('.cm-content, .ProseMirror');
      if (!sel || sel.isCollapsed || !el || !sel.toString().trim() || !el.closest('.pane') || el.closest('[data-kind=txt], [contenteditable=false].cm-content')) return setAt(null);
      const all = sel.getRangeAt(0).getClientRects(), r = all[0];
      if (!r) return setAt(null);
      const box = el.closest('.pane')!.getBoundingClientRect();
      const below = r.top - 48 < box.top + 44;
      const end = all[all.length - 1];
      setAt({ x: Math.max(box.left + 156, Math.min(box.right - 156, (r.left + r.right) / 2)), y: below ? end.bottom + 8 : r.top - 44, below, page: el.classList.contains('cm-content') });
    };
    const up = (e: Event) => { down.current = false; if ((e.target as HTMLElement)?.closest?.('.f-sel')) return; setTimeout(look, 0); };
    const start = (e: Event) => { if ((e.target as HTMLElement)?.closest?.('.f-sel')) return; down.current = true; setAt(null); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setAt(null); else if (e.shiftKey || e.key === 'Shift' || ((e.ctrlKey || e.metaKey) && e.key === 'a')) look(); else setAt(null); };
    const hide = () => setAt(null);
    const changed = () => { if (!down.current && document.getSelection()?.isCollapsed) setAt(null); };
    window.addEventListener('mousedown', start, true); window.addEventListener('mouseup', up, true); window.addEventListener('keyup', key, true);
    window.addEventListener('scroll', hide, true); window.addEventListener('resize', hide); document.addEventListener('selectionchange', changed);
    return () => { window.removeEventListener('mousedown', start, true); window.removeEventListener('mouseup', up, true); window.removeEventListener('keyup', key, true); window.removeEventListener('scroll', hide, true); window.removeEventListener('resize', hide); document.removeEventListener('selectionchange', changed); };
  }, []);
  if (!at) return null;
  return (
    <div className="f-sel" role="toolbar" aria-label="Format the picked text" style={{ left: at.x, top: at.y }} onMouseDown={(e) => e.preventDefault()}>
      {ACTS.map(([a, label, Icon]) => <button key={a} title={label} aria-label={label} onClick={() => { onAct(a); setAt(null); }}><Icon className="icon" /></button>)}
      {onRead && <><i className="f-selsep" /><button title="Read aloud (Ctrl+Shift+Space)" aria-label="Read aloud" onClick={() => { onRead(); setAt(null); }}><Volume2 className="icon" /></button></>}
    </div>
  );
}
