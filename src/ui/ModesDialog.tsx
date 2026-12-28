// Edit modes: names, colors, and the folders/files in each. Right-clicking an item in the sidebar also puts it in a mode.
import { useState } from 'react';
import { Layers, Plus, Trash2, X, Folder, FileText } from 'lucide-react';
import { MODE_COLORS, type Mode } from '../lib/modes';
import { confirmBox } from './store';

export default function ModesDialog({ modes, current, onChange, onSwitch, onClose }: {
  modes: Mode[]; current: string | null; onChange(m: Mode[]): void; onSwitch(id: string | null): void; onClose(): void;
}) {
  const [list, setList] = useState<Mode[]>(modes);
  const save = (next: Mode[]) => { setList(next); onChange(next); };
  const patch = (id: string, p: Partial<Mode>) => save(list.map((m) => (m.id === id ? { ...m, ...p } : m)));
  const add = () => {
    const used = new Set(list.map((m) => m.color));
    const id = `m${Date.now().toString(36)}`;
    save([...list, { id, name: 'New mode', color: MODE_COLORS.find((c) => !used.has(c)) ?? 'var(--accent)', paths: [] }]);
  };
  const remove = async (m: Mode) => {
    const ok = await confirmBox(`Remove the ${m.name} mode?`, `Its ${m.paths.length} folder${m.paths.length === 1 ? '' : 's'} and files stay where they are. They just show in every mode again.`, 'Remove mode', true);
    if (!ok) return;
    if (current === m.id) onSwitch(null);
    save(list.filter((x) => x.id !== m.id));
  };
  return (
    <div className="scrim" onMouseDown={onClose}>
      <div className="dialog modesdlg" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <header><Layers className="icon" />Modes<span className="grow" /><button className="iconbtn" title="Close" onClick={onClose}><X className="icon" /></button></header>
        <div className="bodypad">
          <p className="muted" style={{ marginTop: 0 }}>Pick a mode at the top of the sidebar to see only its folders and notes. Right-click any folder or note to put it in a mode. Anything not in a mode shows in every mode.</p>
          {list.map((m) => (
            <div className="moderow" key={m.id} style={{ ['--mc' as string]: m.color }}>
              <div className="moderow-top">
                <span className="mdot big" />
                <input type="text" className="modename" value={m.name} maxLength={24} aria-label="Mode name" onChange={(e) => patch(m.id, { name: e.target.value })}
                  onBlur={(e) => { if (!e.target.value.trim()) patch(m.id, { name: 'Untitled' }); }} />
                <div className="swatches">
                  {MODE_COLORS.map((c) => (
                    <button key={c} className={`swatch${m.color === c ? ' on' : ''}`} style={{ background: c }} title="Color" aria-label="Color" onClick={() => patch(m.id, { color: c })} />
                  ))}
                </div>
                <button className="iconbtn danger" title="Remove this mode" onClick={() => void remove(m)}><Trash2 className="icon" /></button>
              </div>
              <div className="modepaths">
                {m.paths.length ? m.paths.map((p) => (
                  <span className="modepath" key={p} title={p}>
                    {/\.[a-z0-9]+$/i.test(p) ? <FileText className="icon" /> : <Folder className="icon" />}{p}
                    <button className="iconbtn" title="Take out of this mode" onClick={() => patch(m.id, { paths: m.paths.filter((x) => x !== p) })}><X className="icon" /></button>
                  </span>
                )) : <span className="muted">Nothing yet. Right-click a folder or note in the sidebar and pick “{m.name} mode”.</span>}
              </div>
            </div>
          ))}
          <button className="btn" onClick={add}><Plus className="icon" />Add a mode</button>
        </div>
      </div>
    </div>
  );
}
