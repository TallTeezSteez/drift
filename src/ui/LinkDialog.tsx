import { useMemo, useState } from 'react';
import { FileText, FileType2, Globe, Link2, X } from 'lucide-react';

export interface LinkResult { kind: 'web' | 'note'; href: string; text: string; path?: string }

/** Add a link: to a website, or to another note / doc / file in Drift. */
export function LinkDialog({ initial, files, onDone }: {
  initial: { href: string; text: string } | null;
  files: { path: string; name: string; folder: string }[];
  onDone(r: LinkResult | null): void;
}) {
  const startNote = !!initial?.href?.startsWith('drift:');
  const [tab, setTab] = useState<'note' | 'web'>(initial?.href && !startNote ? 'web' : 'note');
  const [url, setUrl] = useState(initial?.href && !startNote ? initial.href : '');
  const [text, setText] = useState(initial?.text ?? '');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const list = useMemo(() => {
    const w = q.toLowerCase().split(/\s+/).filter(Boolean);
    return files.filter((f) => w.every((x) => f.path.toLowerCase().includes(x))).slice(0, 50);
  }, [q, files]);
  const pickNote = (f: { path: string; name: string }) => onDone({ kind: 'note', href: `drift:${encodeURI(f.path)}`, text: text || f.name.replace(/\.(md|ddoc)$/i, ''), path: f.path });
  const okWeb = () => {
    if (!url.trim()) return;
    const href = /^[a-z]+:/i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
    onDone({ kind: 'web', href, text: text || url.trim() });
  };
  return (
    <div className="scrim" onMouseDown={() => onDone(null)}>
      <div className="dialog palette" style={{ width: 560 }} onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onDone(null)}>
        <header><Link2 className="icon" />Add a link<span className="grow" />
          <div className="segmented mini">
            <button className={tab === 'note' ? 'on' : ''} onClick={() => setTab('note')}>Note in Drift</button>
            <button className={tab === 'web' ? 'on' : ''} onClick={() => setTab('web')}>Website</button>
          </div>
          <button className="iconbtn" onClick={() => onDone(null)}><X className="icon" /></button></header>
        {tab === 'note' ? (
          <>
            <input autoFocus value={q} placeholder="Find a note, doc or file to link to" onChange={(e) => { setQ(e.target.value); setSel(0); }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, list.length - 1)); }
                if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
                if (e.key === 'Enter' && list[sel]) pickNote(list[sel]);
              }} />
            <ul>
              {list.map((f, i) => (
                <li key={f.path} className={i === sel ? 'on' : ''} onMouseEnter={() => setSel(i)} onClick={() => pickNote(f)}>
                  {/\.ddoc$/i.test(f.path) ? <FileType2 className="icon" style={{ color: 'var(--blue)' }} /> : <FileText className="icon" />}
                  <span>{f.name.replace(/\.(md|ddoc)$/i, '')}</span><span className="hint">{f.folder}</span>
                </li>
              ))}
              {!list.length && <li style={{ color: 'var(--muted)' }}>Nothing matches.</li>}
            </ul>
          </>
        ) : (
          <div className="bodypad" style={{ display: 'grid', gap: 10 }}>
            <label className="muted">Web address
              <input autoFocus className="textin" value={url} placeholder="https://…" onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && okWeb()} />
            </label>
            <label className="muted">Text to show (optional)
              <input className="textin" value={text} placeholder={url || 'Link text'} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && okWeb()} />
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn" onClick={() => onDone(null)}>Cancel</button>
              <button className="btn primary" onClick={okWeb}><Globe className="icon" />Add link</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
