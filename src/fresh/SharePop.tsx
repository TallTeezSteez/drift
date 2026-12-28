// The Share button above a page: who's in it and how to invite someone (Share), or take it out as a file (Export).
import { useEffect, useRef, useState } from 'react';
import { Cloud, FileCode2, FileText, FileType2, Printer, Settings as Gear, Users } from 'lucide-react';
import type { HubInfo, Workspace } from '../lib/spaceFolders';
import type { Status } from '../space/engine';
import { EnableSync, InviteRow, Members, type WsView } from './Workspaces';

export type Out = 'docx' | 'pdf' | 'md' | 'html' | 'txt' | 'more' | 'print';
export default function SharePop(p: {
  /** The workspace the page is in. null = the notes folder. */
  w: Workspace | null; workspaces: Workspace[]; status: Status | undefined; hub: HubInfo | null; text: boolean; kind: string;
  onChange(l: Workspace[]): void; onView(v: WsView): void; onMove(w: Workspace): void; onOut(f: Out): void; onClose(): void;
  /** Edit this one page live with someone (lib/collab.ts): the page stays where it is. Only pages in My notes. */
  live?(): void;
}) {
  const [tab, setTab] = useState<'share' | 'export'>('share'), [enabling, setEnabling] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const off = (e: globalThis.MouseEvent) => { const t = e.target as HTMLElement; if (!box.current?.parentElement?.contains(t) && !t.closest?.('.scrim')) p.onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); p.onClose(); } };
    window.addEventListener('mousedown', off); window.addEventListener('keydown', key, true);
    return () => { window.removeEventListener('mousedown', off); window.removeEventListener('keydown', key, true); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const { w } = p, ready = p.workspaces.filter((x) => x.share);
  const out = (f: Out, icon: React.ReactNode, label: string, sub: string) => <button className="f-wsgo" onClick={() => { p.onClose(); p.onOut(f); }}>{icon}<span>{label}</span><small>{sub}</small></button>;
  return (
    <div className="f-pick f-share" ref={box} role="dialog" aria-label="Share">
      <div className="segmented" role="tablist">
        {(['share', 'export'] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t === 'share' ? 'Share' : 'Export'}</button>)}
      </div>
      {tab === 'export' ? (
        <div className="f-outs">
          {p.text ? <>
            {out('docx', <FileType2 className="icon" />, 'Word', '.docx')}{out('pdf', <Printer className="icon" />, 'PDF', '.pdf')}{out('md', <FileText className="icon" />, 'Markdown', '.md')}{out('html', <FileCode2 className="icon" />, 'Web page', '.html')}{out('txt', <FileText className="icon" />, 'Plain text', '.txt')}
            {out('more', <FileText className="icon" />, 'Something else', '.odt .rtf .epub')}
          </> : <p>A {p.kind} exports from its own menu.</p>}
        </div>
      ) : w?.share ? <>
        {w.share.on !== 'guest' && <InviteRow w={w} hub={p.hub} />}
        {p.status?.problem && <p className="err">{p.status.problem}</p>}
        <Members st={p.status} />
        <button className="btn" onClick={() => { p.onClose(); p.onView({ at: 'one', id: w.id }); }}><Gear className="icon" />{w.name} settings</button>
      </> : w ? (enabling ? <EnableSync w={w} workspaces={p.workspaces} onChange={p.onChange} onView={(v) => { p.onClose(); p.onView(v); }} onDone={() => setEnabling(false)} onCancel={() => setEnabling(false)} /> : <>
        <p><b>Sharing pages needs sync</b>{w.name} is only on this computer. Enable sync, then invite people to work in it with you.</p>
        <button className="btn primary" onClick={() => setEnabling(true)}><Cloud className="icon" />Enable sync</button>
      </>) : <>
        {p.live && <>
          <p><b>Edit live with someone</b>Send them a link. When they click it, Drift opens this page and you both type in it at once, with their cursor showing. The page stays where it is.</p>
          <button className="btn primary" onClick={() => { p.onClose(); p.live!(); }}><Users className="icon" />Invite someone to this page</button>
        </>}
        <p><b>Put it in a shared workspace</b>This page is in your own notes. The people in the workspace you pick can read and change it.</p>
        {ready.map((x) => <button key={x.id} className="f-wsgo" onClick={() => { p.onClose(); p.onMove(x); }}><span className="f-ava" style={{ '--sc': x.color } as React.CSSProperties}>{([...x.name][0] ?? '?').toUpperCase()}</span><span>Move to {x.name}</span></button>)}
        <button className={`btn${ready.length || p.live ? '' : ' primary'}`} onClick={() => { p.onClose(); p.onView({ at: 'new' }); }}>Create workspace</button>
      </>}
    </div>
  );
}
