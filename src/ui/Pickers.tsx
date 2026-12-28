// Small pickers shared by the note and doc toolbars. The table picker is in TableGrid.tsx (loaded when used).
import { useEffect, useRef, useState } from 'react';

/** A size box you can type in (or pick from the list). Enter or leaving the box applies it. */
export function SizeBox({ value, sizes, onSet, title = 'Size (type any number)', placeholder = 'Size', min = 1, max = 400 }: {
  value: number | null;
  sizes: number[];
  onSet(n: number | null): void;
  title?: string;
  placeholder?: string;
  min?: number;
  max?: number;
}) {
  const [text, setText] = useState(value == null ? '' : String(value));
  const [id] = useState(() => `sizes-${Math.random().toString(36).slice(2, 8)}`);
  useEffect(() => { setText(value == null ? '' : String(value)); }, [value]);
  const apply = (raw: string) => {
    if (!raw.trim()) return onSet(null);
    const n = Math.round(parseFloat(raw) * 2) / 2;
    if (!Number.isFinite(n)) return setText(value == null ? '' : String(value));
    onSet(Math.min(max, Math.max(min, n)));
  };
  return (
    <>
      <input className="sizebox" title={title} placeholder={placeholder} list={id} value={text} inputMode="decimal"
        onChange={(e) => { setText(e.target.value); if (sizes.includes(Number(e.target.value))) apply(e.target.value); }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); apply(text); (e.target as HTMLInputElement).blur(); }
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const cur = parseFloat(text) || value || sizes[0];
            const next = e.key === 'ArrowUp' ? sizes.find((s) => s > cur) ?? cur + 2 : [...sizes].reverse().find((s) => s < cur) ?? Math.max(min, cur - 1);
            setText(String(next)); onSet(next);
          }
        }}
        onBlur={() => apply(text)} onFocus={(e) => e.target.select()} />
      <datalist id={id}>{sizes.map((s) => <option key={s} value={s} />)}</datalist>
    </>
  );
}
