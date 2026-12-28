// The list under the workspace's name: what's on this computer, what's on each server, and the ways to get another one.
import { useEffect, useRef } from 'react';
import { Check, Cloud, FolderInput, HardDrive, LogIn, MoreHorizontal, Plus, Server as ServerIcon, Settings as Gear, Users } from 'lucide-react';
import { useSettings } from '../lib/settings';
import { serversOf, type SpaceFolder, type Workspace } from '../lib/spaceFolders';
import type { Status } from '../space/engine';
import { Avatar, folderOf, notesColor, notesName, syncWords, type WsView } from './Workspaces';

export default function Switcher(p: { workspaces: Workspace[]; now: string | null; folders: SpaceFolder[]; status: Record<string, Status>; desktop: boolean; onSwitch(id: string | null): void; onView(v: WsView): void; onImport(): void; onClose(): void }) {
  const s = useSettings(), servers = serversOf(s), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const off = (e: globalThis.MouseEvent) => { if (!box.current?.parentElement?.contains(e.target as Node)) p.onClose(); };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); return p.onClose(); }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const all = [...(box.current?.querySelectorAll<HTMLElement>('.f-wsgo') ?? [])], i = all.indexOf(document.activeElement as HTMLElement);
      all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus();
    };
    window.addEventListener('mousedown', off); window.addEventListener('keydown', key, true);
    box.current?.querySelector<HTMLElement>('[aria-current=true]')?.focus();
    return () => { window.removeEventListener('mousedown', off); window.removeEventListener('keydown', key, true); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (f: () => void) => () => { p.onClose(); f(); };
  const row = (id: string | null, name: string, color: string, w?: Workspace) => {
    const st = w && p.status[w.id], n = new Set(st?.people.map((x) => x.name)).size, lost = w && !folderOf(w, p.folders)?.there, words = w && syncWords(w, st);
    return (
      <div className="f-ws" key={id ?? 'notes'}>
        <button className="f-wsgo" aria-current={p.now === id || undefined} onClick={go(() => p.onSwitch(id))}>
          <Avatar name={name} color={color} /><span className="f-name">{name}</span>
          {lost ? <small className="err">Folder is gone</small> : words?.bad ? <small className="err">Needs a look</small> : words?.off ? <small>Not connected</small> : n ? <small><Users className="icon" />{n} here</small> : w?.share && <small title={words!.text}><Cloud className="icon" /></small>}
          {p.now === id && <Check className="icon f-tick" />}
        </button>
        <button className="f-mini" title={`${name} settings`} aria-label={`${name} settings`} onClick={go(() => p.onView({ at: 'one', id }))}><Gear className="icon" /></button>
      </div>
    );
  };
  const list = (test: (w: Workspace) => boolean) => p.workspaces.filter(test).map((w) => row(w.id, w.name, w.color, w));
  const guests = list((w) => w.share?.on === 'guest');
  return (
    <div className="f-switch" ref={box} role="dialog" aria-label="Workspaces">
      <div className="f-wslist">
        <h5><HardDrive className="icon" />Local storage</h5>
        {row(null, notesName(s), notesColor(s))}
        {list((w) => !w.share || w.share.on === 'pc')}
        {servers.map((v) => (
          <div key={v.id}>
            <h5><ServerIcon className="icon" />{v.name}<button className="f-mini" title={`${v.name}: address, key, delete`} aria-label={`${v.name} settings`} onClick={go(() => p.onView({ at: 'server', id: v.id }))}><MoreHorizontal className="icon" /></button></h5>
            {list((w) => w.share?.on === v.id)}
            {p.desktop && !p.workspaces.some((w) => w.share?.on === v.id) && <p>No workspaces here yet.</p>}
          </div>
        ))}
        {guests.length > 0 && <><h5><Users className="icon" />Shared with you</h5>{guests}</>}
      </div>
      {p.desktop && <div className="f-wsfoot">
        <button className="f-wsgo" onClick={go(() => p.onView({ at: 'server' }))}><ServerIcon className="icon" />Add server</button>
        <button className="f-wsgo" onClick={go(() => p.onView({ at: 'join' }))}><LogIn className="icon" />Join with an invite</button>
        <button className="f-wsgo" onClick={go(p.onImport)}><FolderInput className="icon" />Import workspace</button>
        <button className="f-wsgo" onClick={go(() => p.onView({ at: 'new' }))}><Plus className="icon" />Create workspace</button>
      </div>}
    </div>
  );
}
