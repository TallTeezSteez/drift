// Ctrl+K palette and the quick-note box. Loaded when first opened.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, FileText, NotebookPen, X, Zap } from 'lucide-react';

export interface PaletteItem {
  id: string;
  title: string;
  hint?: string;
  kind: 'note' | 'command';
  run(): void;
}

/** Ctrl+K / Ctrl+P: type to find a note or a command. Start with ">" for commands only. */
export function Palette({ items, initial, onClose, placeholder }: { items: PaletteItem[]; initial: string; onClose(): void; placeholder?: string }) {
  const [q, setQ] = useState(initial);
  const [sel, setSel] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const shown = useMemo(() => {
    const cmdOnly = q.startsWith('>');
    const words = q.replace(/^>/, '').toLowerCase().split(/\s+/).filter(Boolean);
    const scored = items
      .filter((it) => (!cmdOnly || it.kind === 'command'))
      .map((it) => {
        const t = it.title.toLowerCase();
        if (!words.every((w) => t.includes(w))) return null;
        const score = (words.length && t.startsWith(words[0]) ? 0 : 1) + (it.kind === 'note' ? 0 : 0.5);
        return { it, score };
      })
      .filter(Boolean) as { it: PaletteItem; score: number }[];
    return scored.sort((a, b) => a.score - b.score).slice(0, 60).map((s) => s.it);
  }, [q, items]);
  useEffect(() => setSel(0), [q]);
  useEffect(() => { listRef.current?.children[sel]?.scrollIntoView({ block: 'nearest' }); }, [sel]);
  const run = (it?: PaletteItem) => { if (!it) return; onClose(); it.run(); };
  return (
    <div className="scrim" onMouseDown={onClose}>
      <div className="dialog palette" onMouseDown={(e) => e.stopPropagation()}>
        <input autoFocus value={q} placeholder={placeholder ?? 'Find a note, or type > for commands'} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, shown.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
            if (e.key === 'Enter') run(shown[sel]);
            if (e.key === 'Escape') onClose();
          }} />
        <ul ref={listRef}>
          {shown.map((it, i) => (
            <li key={it.id} className={i === sel ? 'on' : ''} onMouseEnter={() => setSel(i)} onClick={() => run(it)}>
              {it.kind === 'note' ? <FileText className="icon" /> : <Zap className="icon" />}
              <span>{it.title}</span>
              {it.hint && <span className="hint">{it.hint}</span>}
            </li>
          ))}
          {!shown.length && <li style={{ color: 'var(--muted)' }}>Nothing matches.</li>}
        </ul>
      </div>
    </div>
  );
}

/** Quick note: write it, Ctrl+Enter, gone. It lands in the Inbox with the time. */
export function QuickNote({ onSave, onClose }: { onSave(text: string): void; onClose(): void }) {
  const [text, setText] = useState('');
  const save = () => { if (text.trim()) onSave(text); onClose(); };
  return (
    <div className="scrim" onMouseDown={save}>
      <div className="dialog quick" onMouseDown={(e) => e.stopPropagation()}>
        <header><NotebookPen className="icon" style={{ color: 'var(--accent)' }} />Quick note<span className="grow" />
          <button className="iconbtn" title="Close" onClick={onClose}><X className="icon" /></button></header>
        <textarea autoFocus value={text} placeholder="Jot it down. It goes to your Inbox." onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
            if (e.key === 'Escape') { e.preventDefault(); save(); }
          }} />
        <footer><kbd>Ctrl</kbd>+<kbd>Enter</kbd> save · <kbd>Esc</kbd> save and close<span className="grow" />
          <button className="btn primary" onClick={save}>Save to Inbox <ArrowRight className="icon" /></button></footer>
      </div>
    </div>
  );
}
