// Properties at the top of a note (like Obsidian Properties): due date, start date, category, status, anything.
// Each property has one type everywhere (text, number, date, checkbox, choice, multiple choices, note link, web link).
import { useState } from 'react';
import { Calendar, CheckSquare, ChevronRight, Hash, Link2, List, Plus, Tags, Type, Globe, X, ListChecks } from 'lucide-react';
import type { PropDef, PropType, PropValue, Props } from '../lib/tags';
import { TAG_COLORS } from '../lib/tags';
import { openMenu, promptBox, type MenuEntry } from './store';
import { chipStyle } from './Tags';
import { PAPER_KEYS } from '../lib/paper';

export const TYPE_LABEL: Record<PropType, string> = {
  text: 'Text', number: 'Number', date: 'Date', checkbox: 'Checkbox', select: 'Choice (pick one)', multi: 'Choices (pick many)', link: 'Link to a note', url: 'Web link',
};
const TYPE_ICON: Record<PropType, React.ReactNode> = {
  text: <Type className="icon" />, number: <Hash className="icon" />, date: <Calendar className="icon" />, checkbox: <CheckSquare className="icon" />,
  select: <List className="icon" />, multi: <ListChecks className="icon" />, link: <Link2 className="icon" />, url: <Globe className="icon" />,
};
/** Ready-made properties so the common ones are one click away. */
export const PRESETS: { name: string; def: PropDef }[] = [
  { name: 'status', def: { type: 'select', options: [{ name: 'To do', color: '#89B4FA' }, { name: 'Doing', color: '#F9E2AF' }, { name: 'Waiting', color: '#FAB387' }, { name: 'Done', color: '#A6E3A1' }] } },
  { name: 'category', def: { type: 'select', options: [] } },
  { name: 'due', def: { type: 'date' } },
  { name: 'start', def: { type: 'date' } },
  { name: 'priority', def: { type: 'select', options: [{ name: 'Low', color: '#94E2D5' }, { name: 'Medium', color: '#F9E2AF' }, { name: 'High', color: '#F38BA8' }] } },
  { name: 'owner', def: { type: 'text' } }, // who's working on it
  { name: 'description', def: { type: 'text' } },
  { name: 'visibility', def: { type: 'select', options: [{ name: 'Private', color: '#A6ADC8' }, { name: 'Public', color: '#A6E3A1' }] } },
  { name: 'customer', def: { type: 'text' } },
  { name: 'related', def: { type: 'link' } },
  { name: 'done', def: { type: 'checkbox' } },
];

export function PropertyValue({ name, def, value, notes, onChange, onAddOption, compact }: {
  name: string; def: PropDef; value: PropValue; notes: string[];
  onChange(v: PropValue): void; onAddOption?(opt: string): void; compact?: boolean;
}) {
  const optColor = (o: string) => def.options?.find((x) => x.name === o)?.color ?? '#9399B2';
  switch (def.type) {
    case 'checkbox':
      return <input type="checkbox" className="propcheck" checked={!!value} onChange={(e) => onChange(e.target.checked)} />;
    case 'number':
      return <input className="propin" type="number" value={value === null || value === undefined ? '' : String(value)} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} />;
    case 'date':
      return <input className="propin" type="date" value={typeof value === 'string' ? value.slice(0, 10) : ''} onChange={(e) => onChange(e.target.value || null)} />;
    case 'select':
    case 'multi': {
      const vals = Array.isArray(value) ? value : value ? [String(value)] : [];
      const opts = def.options ?? [];
      const set = (list: string[]) => onChange(def.type === 'select' ? list[list.length - 1] ?? null : list);
      return (
        <span className="propchips">
          {vals.map((v) => (
            <span key={v} className="chip" style={chipStyle(optColor(v))}>{v}
              <button onClick={() => set(vals.filter((x) => x !== v))}><X className="icon" /></button></span>
          ))}
          {!compact && (
            <select className="propsel" value="" onChange={(e) => {
              const v = e.target.value;
              if (v === '__new') {
                void promptBox(`New choice for "${name}"`, '', 'Add').then((n) => {
                  const t = n?.trim();
                  if (t) { onAddOption?.(t); set(def.type === 'multi' ? [...vals, t] : [t]); }
                });
                return;
              }
              if (v) set(def.type === 'multi' ? [...new Set([...vals, v])] : [v]);
            }}>
              <option value="">{vals.length ? '+' : 'Pick…'}</option>
              {opts.filter((o) => !vals.includes(o.name)).map((o) => <option key={o.name} value={o.name}>{o.name}</option>)}
              <option value="__new">New choice…</option>
            </select>
          )}
        </span>
      );
    }
    case 'link': {
      const v = typeof value === 'string' ? value.replace(/^\[\[|\]\]$/g, '') : '';
      return (
        <>
          <input className="propin" list="drift-note-names" value={v} placeholder="Note name" onChange={(e) => onChange(e.target.value ? `[[${e.target.value}]]` : null)} />
          <datalist id="drift-note-names">{notes.map((n) => <option key={n} value={n} />)}</datalist>
        </>
      );
    }
    default:
      return <input className="propin" type={def.type === 'url' ? 'url' : 'text'} value={value === null || value === undefined ? '' : String(value)} onChange={(e) => onChange(e.target.value || null)} />;
  }
}

export function PropertiesPanel({ props, defs, notes, open, onToggle, onChange, onDefs, onOpenLink, popover }: {
  popover?: boolean; // shown as a panel over the note; onToggle closes it
  props: Props; defs: Record<string, PropDef>; notes: string[]; open: boolean; onToggle(): void;
  onChange(p: Props): void; onDefs(d: Record<string, PropDef>): void; onOpenLink(target: string): void;
}) {
  const keys = Object.keys(props).filter((k) => !PAPER_KEYS.includes(k)); // paper + handwriting have their own button
  const [creating, setCreating] = useState<{ name: string; type: PropType } | null>(null);
  const defOf = (k: string): PropDef => defs[k] ?? guessDef(props[k]);
  function addMenu(e: React.MouseEvent) {
    const items: MenuEntry[] = [
      ...PRESETS.filter((p) => !(p.name in props)).map((p) => ({
        label: `${p.name}`, icon: TYPE_ICON[(defs[p.name] ?? p.def).type], hint: TYPE_LABEL[(defs[p.name] ?? p.def).type],
        run: () => { if (!defs[p.name]) onDefs({ ...defs, [p.name]: p.def }); onChange({ ...props, [p.name]: null }); },
      })),
      ...Object.keys(defs).filter((k) => !(k in props) && !PRESETS.some((p) => p.name === k)).map((k) => ({
        label: k, icon: TYPE_ICON[defs[k].type], hint: TYPE_LABEL[defs[k].type], run: () => onChange({ ...props, [k]: null }),
      })),
      'sep',
      { label: 'New property…', icon: <Plus className="icon" />, run: () => newProp() },
    ];
    openMenu(e, items);
  }
  function newProp() {
    if (!open) onToggle();
    setCreating({ name: '', type: 'text' });
  }
  function finishNew() {
    const name = creating?.name.trim().replace(/[:#[\]{}]/g, '');
    if (!creating || !name) return setCreating(null);
    if (!defs[name]) onDefs({ ...defs, [name]: { type: creating.type, options: creating.type === 'select' || creating.type === 'multi' ? [] : undefined } });
    onChange({ ...props, [name]: null });
    setCreating(null);
  }
  function keyMenu(e: React.MouseEvent, k: string) {
    const d = defOf(k);
    openMenu(e, [
      ...(Object.keys(TYPE_LABEL) as PropType[]).map((t) => ({
        label: TYPE_LABEL[t], icon: TYPE_ICON[t], hint: d.type === t ? '✓' : undefined,
        run: () => onDefs({ ...defs, [k]: { type: t, options: t === 'select' || t === 'multi' ? d.options ?? [] : undefined } }),
      })),
      'sep',
      { label: 'Remove from this note', icon: <X className="icon" />, danger: true, run: () => { const n = { ...props }; delete n[k]; onChange(n); } },
    ]);
  }
  return (
    <div className={`props${open ? ' open' : ''}${popover ? ' pop' : ''}`}>
      <div className="propshead" onClick={popover ? undefined : onToggle}>
        {!popover && <ChevronRight className={`chev${open ? ' open' : ''}`} />}
        <Tags className="icon" />Properties{keys.length ? <span className="muted">{keys.length}</span> : null}
        <span className="grow" />
        <button className="addtag" onClick={(e) => { e.stopPropagation(); addMenu(e); }}><Plus className="icon" />Add property</button>
        {popover && <button className="iconbtn" title="Close (Esc)" onClick={onToggle}><X className="icon" /></button>}
      </div>
      {popover && !keys.length && !creating && <div className="propempty">No properties yet. Add a status, due date, job number, anything you want to sort or filter notes by.</div>}
      {creating && (
        <div className="propnew">
          <input autoFocus className="propin" placeholder="Name: due, job number, category…" value={creating.name}
            onChange={(e) => setCreating({ ...creating, name: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') finishNew(); if (e.key === 'Escape') setCreating(null); }} />
          <select className="propsel" value={creating.type} onChange={(e) => setCreating({ ...creating, type: e.target.value as PropType })}>
            {(Object.keys(TYPE_LABEL) as PropType[]).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
          </select>
          <button className="btn small primary" onClick={finishNew}>Add</button>
          <button className="btn small" onClick={() => setCreating(null)}>Cancel</button>
        </div>
      )}
      {open && keys.length > 0 && (
        <div className="propgrid">
          {keys.map((k) => {
            const d = defOf(k);
            return (
              <div className="proprow" key={k}>
                <button className="propkey" onClick={(e) => keyMenu(e, k)} title="Change type or remove">{TYPE_ICON[d.type]}{k}</button>
                <div className="propval">
                  <PropertyValue name={k} def={d} value={props[k]} notes={notes} onChange={(v) => onChange({ ...props, [k]: v })}
                    onAddOption={(o) => onDefs({ ...defs, [k]: { ...d, options: [...(d.options ?? []), { name: o, color: TAG_COLORS[(d.options?.length ?? 0) % TAG_COLORS.length] }] } })} />
                  {d.type === 'link' && typeof props[k] === 'string' && (props[k] as string).length > 4 && (
                    <button className="iconbtn" title="Open" onClick={() => onOpenLink(String(props[k]).replace(/^\[\[|\]\]$/g, ''))}><Link2 className="icon" /></button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function guessDef(v: PropValue): PropDef {
  if (typeof v === 'boolean') return { type: 'checkbox' };
  if (typeof v === 'number') return { type: 'number' };
  if (Array.isArray(v)) return { type: 'multi', options: [] };
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return { type: 'date' };
  if (typeof v === 'string' && /^\[\[.*\]\]$/.test(v)) return { type: 'link' };
  if (typeof v === 'string' && /^https?:/.test(v)) return { type: 'url' };
  return { type: 'text' };
}
