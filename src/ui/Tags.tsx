import { useState } from 'react';
import { Plus, Tag, X } from 'lucide-react';
import { TAG_COLORS, cleanTag } from '../lib/tags';

/** New tag / edit tag: name and color (12 theme colors, or pick any color). */
export function TagEditor({ initial, existing, onSave, onClose }: {
  initial: { name: string; color: string } | null;
  existing: string[];
  onSave(name: string, color: string): void;
  onClose(): void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [color, setColor] = useState(initial?.color ?? TAG_COLORS[existing.length % TAG_COLORS.length]);
  const clean = cleanTag(name);
  const taken = !!clean && clean !== initial?.name && existing.includes(clean);
  const save = () => { if (clean && !taken) { onSave(clean, color); onClose(); } };
  return (
    <div className="scrim" onMouseDown={onClose}>
      <div className="dialog" style={{ width: 400 }} onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
        <header><Tag className="icon" style={{ color }} />{initial ? 'Edit tag' : 'New tag'}</header>
        <div className="bodypad">
          <input autoFocus value={name} placeholder="Tag name" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()}
            style={{ width: '100%', height: 36, padding: '0 10px', border: '1px solid var(--line)', borderRadius: 8, background: 'var(--ground)' }} />
          {taken && <div className="muted" style={{ color: 'var(--red)', marginTop: 6 }}>There's already a tag called "{clean}".</div>}
          <div className="swatches">
            {TAG_COLORS.map((c) => (
              <button key={c} className={`sw${c.toLowerCase() === color.toLowerCase() ? ' on' : ''}`} style={{ background: c }} title={c} onClick={() => setColor(c)} />
            ))}
            <label className="sw custom" title="Any color" style={{ background: TAG_COLORS.includes(color) ? undefined : color }}>
              <Plus className="icon" style={{ width: 14, height: 14 }} />
              <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
            </label>
          </div>
          <div className="tagpreview"><span className="chip" style={chipStyle(color)}><Tag className="icon" />{clean || 'tag'}</span></div>
        </div>
        <footer><span className="grow" /><button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={!clean || taken} onClick={save}>Save</button></footer>
      </div>
    </div>
  );
}

export function chipStyle(color: string): React.CSSProperties {
  return { color, background: `color-mix(in srgb, ${color} 16%, transparent)`, borderColor: `color-mix(in srgb, ${color} 40%, transparent)` };
}

/** The row of tags under a note's toolbar. Type and press Enter to add; existing tags are suggested. */
export function TagBar({ tags, all, colorOf, onAdd, onRemove, onClickTag, onEditTag, compact }: {
  compact?: boolean; // small, inside the bottom bar
  tags: string[];
  all: string[];
  colorOf(name: string): string;
  onAdd(name: string): void;
  onRemove(name: string): void;
  onClickTag(name: string): void;
  onEditTag(e: React.MouseEvent, name: string): void;
}) {
  const [adding, setAdding] = useState(false);
  const [val, setVal] = useState('');
  const add = () => { const t = cleanTag(val); if (t) onAdd(t); setVal(''); };
  const listId = 'drift-tag-suggest';
  return (
    <div className={`tagbar${compact ? ' compact' : ''}`}>
      {tags.map((t) => (
        <span key={t} className="chip" style={chipStyle(colorOf(t))} onClick={() => onClickTag(t)} onContextMenu={(e) => onEditTag(e, t)}
          title="Click to see everything with this tag. Right-click to rename or recolor.">
          <Tag className="icon" />{t}
          <button title="Remove tag" onClick={(e) => { e.stopPropagation(); onRemove(t); }}><X className="icon" /></button>
        </span>
      ))}
      {adding ? (
        <>
          <input className="taginput" autoFocus value={val} list={listId} placeholder="tag name, Enter"
            onChange={(e) => setVal(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } if (e.key === 'Escape') { setVal(''); setAdding(false); } }}
            onBlur={() => { add(); setAdding(false); }} />
          <datalist id={listId}>{all.filter((t) => !tags.includes(t)).map((t) => <option key={t} value={t} />)}</datalist>
        </>
      ) : (
        <button className="addtag" onClick={() => setAdding(true)}><Plus className="icon" />{tags.length || compact ? 'Tag' : 'Add tag'}</button>
      )}
    </div>
  );
}

/** Bottom-right zoom: − 100% + ; click the number for presets and Fit page width. */
export function ZoomControl({ value, fit, onSet, onFit, canFit }: {
  value: number; fit: boolean; canFit: boolean; onSet(percent: number): void; onFit(): void;
}) {
  const [open, setOpen] = useState(false);
  const steps = [50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200];
  const step = (d: 1 | -1) => {
    const next = d > 0 ? steps.find((s) => s > value) ?? 200 : [...steps].reverse().find((s) => s < value) ?? 50;
    onSet(next);
  };
  return (
    <span className="zoomctl" onMouseLeave={() => setOpen(false)}>
      <button title="Zoom out (Ctrl+-)" onClick={() => step(-1)}>−</button>
      <input type="range" min={50} max={200} step={5} value={value} onChange={(e) => onSet(Number(e.target.value))} title="Zoom (Ctrl+mouse wheel)" />
      <button title="Zoom in (Ctrl+=)" onClick={() => step(1)}>+</button>
      <button className="zv" title="Zoom options" onClick={() => setOpen((o) => !o)}>{fit ? 'Fit' : `${value}%`}</button>
      {open && (
        <div className="zoommenu">
          {canFit && <button className={fit ? 'on' : ''} onClick={() => { onFit(); setOpen(false); }}>Fit page width</button>}
          {[75, 100, 125, 150, 200].map((n) => <button key={n} className={!fit && value === n ? 'on' : ''} onClick={() => { onSet(n); setOpen(false); }}>{n}%</button>)}
        </div>
      )}
    </span>
  );
}
