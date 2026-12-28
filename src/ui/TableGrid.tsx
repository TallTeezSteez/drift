// Excel/Word-style table picker for the note and doc toolbars. Loaded only when the table button is clicked.
import { useEffect, useRef, useState } from 'react';

/** Excel/Word-style table picker: move over the grid to choose the size, click to insert. */
export function TableGrid({ onPick, onClose, max = { rows: 10, cols: 10 } }: {
  onPick(rows: number, cols: number): void;
  onClose(): void;
  max?: { rows: number; cols: number };
}) {
  const [hover, setHover] = useState({ r: 0, c: 0 });
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    setTimeout(() => window.addEventListener('pointerdown', away), 0);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('pointerdown', away); window.removeEventListener('keydown', esc); };
  }, [onClose]);
  return (
    <div ref={ref} className="tablegrid" onMouseLeave={() => setHover({ r: 0, c: 0 })}>
      <div className="tg-cells" style={{ gridTemplateColumns: `repeat(${max.cols}, 18px)` }}>
        {Array.from({ length: max.rows * max.cols }, (_, i) => {
          const r = Math.floor(i / max.cols) + 1;
          const c = (i % max.cols) + 1;
          return (
            <button key={i} className={`tg-cell${r <= hover.r && c <= hover.c ? ' on' : ''}`} aria-label={`${c} by ${r}`}
              onMouseEnter={() => setHover({ r, c })} onFocus={() => setHover({ r, c })}
              onMouseDown={(e) => e.preventDefault()} onClick={() => { onPick(r, c); onClose(); }} />
          );
        })}
      </div>
      <div className="tg-label">{hover.r ? `${hover.c} × ${hover.r} table` : 'Pick a size'}</div>
    </div>
  );
}

/** Markdown for an empty table of the chosen size. */
export function mdTable(rows: number, cols: number): string {
  const head = `| ${Array.from({ length: cols }, (_, i) => `Column ${i + 1}`).join(' | ')} |`;
  const line = `| ${Array.from({ length: cols }, () => '---').join(' | ')} |`;
  const body = Array.from({ length: Math.max(1, rows - 1) }, () => `| ${Array.from({ length: cols }, () => ' ').join(' | ')} |`);
  return `\n${[head, line, ...body].join('\n')}\n`;
}

export default TableGrid;
