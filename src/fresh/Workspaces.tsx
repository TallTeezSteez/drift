// Workspaces: make one, join one, add a server, and a workspace's own settings (where it's kept, sync, members).
// Works the way AFFiNE's does: a workspace is local until you turn sync on; then you pick where it syncs, and invite people.
// The list and what it all means: src/lib/spaceFolders.ts. The menu that opens these: Switcher.tsx.
import { useEffect, useState } from 'react';
import { Check, Cloud, Copy, FolderOpen, HardDrive, Loader2, Monitor, Plus, Server as ServerIcon, X } from 'lucide-react';
import { getSettings, setSettings, useSettings } from '../lib/settings';
import { safeName } from '../lib/syncSafe';
import { COLORS, serversOf, spaceFolders, SPACES, type HubInfo, type Server, type SpaceFolder, type Workspace } from '../lib/spaceFolders';
import type { Status } from '../space/engine';
import type { Invite } from '../space/app';
import { confirmBox } from '../ui/store';

export type WsView = { at: 'new'; on?: string } | { at: 'join' } | { at: 'server'; id?: string } | { at: 'one'; id: string | null };
export interface WsProps {
  workspaces: Workspace[]; folders: SpaceFolder[]; status: Record<string, Status>; hub: HubInfo | null; desktop: boolean;
  onChange(list: Workspace[]): void;
  onSwitch(id: string | null): void;
  onFolders(): Promise<void>;
  onReveal(home: string): void;
  onView(v: WsView): void;
  onClose(): void;
  /** An invite to one page (the old kind of sharing). */
  onPageInvite(code: string): Promise<void>;
}
const FACES = ['#F38BA8', '#FAB387', '#F9E2AF', '#A6E3A1', '#94E2D5', '#89B4FA', '#CBA6F7', '#F5C2E7'];
const msg = (e: unknown) => String((e as Error).message ?? e);
const newId = () => `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
export const letter = (name: string) => ([...name.trim()][0] ?? '?').toUpperCase();
export const Avatar = ({ name, color }: { name: string; color: string }) => <span className="f-ava" style={{ '--sc': color } as React.CSSProperties} aria-hidden="true">{letter(name)}</span>;
export const notesName = (s: { notesName?: string }) => s.notesName?.trim() || 'My notes';
export const notesColor = (s: { notesColor?: string }) => s.notesColor ?? 'var(--blue)';
export const folderOf = (w: Workspace, folders: SpaceFolder[]) => folders.find((f) => `${SPACES}/${f.name}` === w.home);
/** "This computer", "Home server", "Sam's computer". */
export const syncsOn = (w: Workspace, servers: Server[]) => (w.share?.on === 'pc' ? 'this computer' : w.share?.on === 'guest' ? w.share.at ?? (w.share.by ? `${w.share.by}'s computer` : 'their computer') : servers.find((v) => v.id === w.share?.on)?.name ?? 'a server that was removed');
/** What the sync is doing, in a few words. */
export function syncWords(w: Workspace, st: Status | undefined): { text: string; bad?: boolean; off?: boolean } {
  if (!w.share) return { text: 'Saved on this computer' };
  if (st?.problem) return { text: st.problem, bad: true };
  if (!st?.on) return { text: 'Not connected. Changes wait on this computer.', off: true };
  return { text: st.left ? `Getting ${st.left} more` : 'Synced' };
}

/** A folder of its own for a workspace, with a name that's free. */
async function folderFor(name: string): Promise<SpaceFolder> {
  const have = (await spaceFolders.list()).map((f) => f.name.toLowerCase()), clean = safeName(name, true).replace(/^\.+/, '').slice(0, 40) || 'Workspace';
  let n = clean; for (let i = 2; have.includes(n.toLowerCase()); i++) n = `${clean} ${i}`;
  return spaceFolders.make(n);
}
const freeColor = (list: Workspace[]) => { const used = new Set([notesColor(getSettings()), ...list.map((w) => w.color)]); return COLORS.find((c) => !used.has(c)) ?? COLORS[list.length % COLORS.length]; };
/** Opens a folder the owner picks as a workspace (Import workspace). */
export async function importWorkspace(p: Pick<WsProps, 'workspaces' | 'onChange' | 'onSwitch' | 'onFolders'>) {
  const f = await spaceFolders.pick(''); if (!f) return;
  const w: Workspace = { id: newId(), name: f.name, color: freeColor(p.workspaces), home: `${SPACES}/${f.name}` };
  p.onChange([...p.workspaces, w]); await p.onFolders(); p.onSwitch(w.id);
}

function useRun() {
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const run = async (f: () => Promise<void>) => { setBusy(true); setErr(''); try { await f(); } catch (e) { setErr(msg(e)); } setBusy(false); };
  return { busy, err, run, setErr };
}
/** Asked once, the first time something is shared. Stays while you type. */
function YourName() {
  const s = useSettings();
  const [ask] = useState(!s.shareName?.trim());
  return ask ? <label className="f-field">Your name<input type="text" maxLength={40} placeholder="What the others see" value={s.shareName} onChange={(e) => setSettings({ shareName: e.target.value })} /></label> : null;
}
const needName = () => {
  const n = getSettings().shareName?.trim(); if (!n) throw new Error('Type your name first, so the others know who\'s there.');
  // Everyone starts with the same color: give each name its own, so two people don't look alike. Settings, Sharing changes it.
  if (getSettings().shareColor === '#89B4FA') setSettings({ shareColor: FACES[[...n.toLowerCase()].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % FACES.length] });
};
/** Is that server there and willing? Only asked for servers: this computer starts by itself. */
async function serverReady(id: string) {
  const v = serversOf(getSettings()).find((x) => x.id === id); if (!v) throw new Error('That server was removed.');
  const why = await (await import('../space/app')).checkServer(v.url, v.key); if (why) throw new Error(`${v.name}: ${why}`);
}
const Go = ({ busy, off, label, onGo }: { busy: boolean; off?: boolean; label: string; onGo(): void }) => <button className="btn primary" disabled={busy || off} onClick={onGo}>{busy && <Loader2 className="icon spin" />}{label}</button>;

export default function Workspaces({ view, ...p }: WsProps & { view: WsView }) {
  const s = useSettings();
  const one = view.at === 'one' && view.id ? p.workspaces.find((w) => w.id === view.id) : undefined;
  const title = view.at === 'new' ? 'Name your workspace' : view.at === 'join' ? 'Join a workspace' : view.at === 'server' ? (view.id ? 'Server' : 'Add a server') : one ? `${one.name} settings` : `${notesName(s)} settings`;
  return (
    <div className="scrim" onMouseDown={p.onClose}>
      <div className="dialog f-spaces" role="dialog" aria-label={title} onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); p.onClose(); } }}>
        <header>{title}<span className="grow" /><button className="iconbtn" title="Close (Esc)" onClick={p.onClose}><X className="icon" /></button></header>
        <div className="bodypad">
          {view.at === 'new' && <New {...p} on={view.on} />}
          {view.at === 'join' && <Join {...p} />}
          {view.at === 'server' && <ServerForm {...p} id={view.id} key={view.id ?? ''} />}
          {view.at === 'one' && (one ? <One {...p} w={one} key={one.id} /> : <Notes {...p} />)}
        </div>
      </div>
    </div>
  );
}

function New({ on, ...p }: WsProps & { on?: string }) {
  const servers = serversOf(useSettings());
  const [name, setName] = useState(''), [kind, setKind] = useState(on ?? 'local');
  const { busy, err, run } = useRun();
  const make = () => run(async () => {
    const n = name.trim(); if (!n) return;
    if (kind !== 'local') { needName(); await serverReady(kind); }
    const f = await folderFor(n);
    const w: Workspace = { id: newId(), name: n, color: freeColor(p.workspaces), home: `${SPACES}/${f.name}`, ...(kind === 'local' ? {} : { share: { room: (await import('../space/app')).newRoom(), on: kind } }) };
    p.onChange([...p.workspaces, w]); await p.onFolders(); p.onSwitch(w.id); p.onClose();
  });
  return (
    <>
      <p className="muted">A workspace is a place for pages that belong together. It can live on this computer, or sync so others can work in it with you.</p>
      <label className="f-field">Workspace name<input type="text" autoFocus maxLength={64} value={name} placeholder="Set a workspace name" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void make(); }} /></label>
      <label className="f-field">Workspace type
        <select value={kind} onChange={(e) => (e.target.value === '+' ? p.onView({ at: 'server' }) : setKind(e.target.value))}>
          <option value="local">Local storage</option>
          {servers.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          <option value="+">Add a server</option>
        </select>
        <small>{kind === 'local' ? 'Saved on this computer. You can turn sync on later.' : 'Saved on this computer and on the server.'}</small>
      </label>
      {kind !== 'local' && <YourName />}
      {err && <p className="err" role="alert">{err}</p>}
      <div className="f-sprow end"><button className="btn" onClick={p.onClose}>Cancel</button><Go busy={busy} off={!name.trim()} label="Create" onGo={() => void make()} /></div>
    </>
  );
}

function Join(p: WsProps) {
  const [code, setCode] = useState(''), [found, setFound] = useState<Invite | null>(null);
  const { busy, err, run, setErr } = useRun();
  const page = /drift-share:/.test(code);
  useEffect(() => { let gone = false; void import('../space/app').then((m) => { if (gone) return; const v = m.readInvite(code); setFound(v); setErr(code.trim().length > 30 && !v && !page ? 'That isn\'t a whole invite. It starts with drift-space: and is one long line.' : ''); }); return () => { gone = true; }; }, [code]); // eslint-disable-line react-hooks/exhaustive-deps
  const join = () => run(async () => {
    if (page) { await p.onPageInvite(code); return p.onClose(); }
    const i = found!, had = p.workspaces.find((w) => w.share?.room === i.r);
    needName();
    const why = await (await import('../space/app')).reach(i.u, i.k);
    if (why) throw new Error(why);
    const server = serversOf(getSettings()).find((v) => i.u.includes(v.url.replace(/\/+$/, '')) && v.key === i.k);
    const share = { room: i.r, ...(server ? { on: server.id } : { on: 'guest', urls: i.u, key: i.k, ...(i.s ? { at: i.s } : {}) }), ...(i.b ? { by: i.b } : {}) };
    if (had && folderOf(had, p.folders)) { if (had.share!.on !== 'pc') p.onChange(p.workspaces.map((w) => (w === had ? { ...w, share } : w))); p.onSwitch(had.id); return p.onClose(); }
    const f = await folderFor(i.n), w: Workspace = { id: had?.id ?? newId(), name: i.n, color: i.c ?? freeColor(p.workspaces), home: `${SPACES}/${f.name}`, share };
    p.onChange([...p.workspaces.filter((x) => x !== had), w]); await p.onFolders(); p.onSwitch(w.id); p.onClose();
  });
  return (
    <>
      <YourName />
      <label className="f-field">Invite<textarea rows={4} autoFocus spellCheck={false} placeholder="Paste the invite you were sent" value={code} onChange={(e) => setCode(e.target.value)} /></label>
      {found && <p className="muted">{found.b ? `${found.b} invited you to ` : 'This is '}<b>{found.n}</b>. Its pages come to a folder of their own on this computer, and changes go both ways.</p>}
      {err && <p className="err" role="alert">{err}</p>}
      <div className="f-sprow end"><button className="btn" onClick={p.onClose}>Cancel</button><Go busy={busy} off={!found && !page} label={found ? `Join ${found.n}` : 'Join'} onGo={() => void join()} /></div>
    </>
  );
}

function ServerForm({ id, ...p }: WsProps & { id?: string }) {
  const had = serversOf(getSettings()).find((v) => v.id === id);
  const [v, setV] = useState({ name: had?.name ?? '', url: had?.url ?? '', key: had?.key ?? '' });
  const { busy, err, run } = useRun();
  const save = () => run(async () => {
    const url = v.url.trim().replace(/\/+$/, ''), key = v.key.trim(), all = serversOf(getSettings());
    if (!/^wss?:\/\/[^\s/@?#]+$/.test(url)) throw new Error('The address starts with ws:// or wss://, like ws://192.168.1.50:1234 or wss://server.example.ts.net:8443');
    const why = await (await import('../space/app')).checkServer(url, key); if (why) throw new Error(why);
    const now: Server = { id: had?.id ?? newId(), name: v.name.trim() || 'Home server', url, key };
    setSettings({ servers: had ? all.map((x) => (x.id === had.id ? now : x)) : [...all, now] });
    if (had) p.onClose(); else p.onView({ at: 'new', on: now.id });
  });
  const remove = () => run(async () => {
    const on = p.workspaces.filter((w) => w.share?.on === had!.id);
    if (!(await confirmBox(`Delete the server ${had!.name}?`, on.length ? `${on.map((w) => w.name).join(', ')} stop${on.length === 1 ? 's' : ''} syncing and stay${on.length === 1 ? 's' : ''} on this computer. Nothing is deleted on the server.` : 'It goes off your list. Nothing is deleted on the server.', 'Delete server', true))) return;
    p.onChange(p.workspaces.map((w) => { if (w.share?.on !== had!.id) return w; const { share: _s, ...rest } = w; return rest; }));
    setSettings({ servers: serversOf(getSettings()).filter((x) => x.id !== had!.id) }); p.onClose();
  });
  const box = (k: keyof typeof v, label: string, ph: string, type = 'text') => <label className="f-field">{label}<input type={type} autoFocus={k === 'url' && !had} spellCheck={false} placeholder={ph} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') void save(); }} /></label>;
  return (
    <>
      {!had && <p className="muted">Your own server, always on, keeps workspaces in sync even when the other computers are off.</p>}
      {box('url', 'Address', 'ws://192.168.1.50:1234')}
      {box('key', 'Key', 'The key you gave the server', 'password')}
      {box('name', 'Name', 'Home server')}
      {err && <p className="err" role="alert">{err}</p>}
      <div className="f-sprow">{had && <button className="btn danger" disabled={busy} onClick={() => void remove()}>Delete server</button>}<span className="grow" /><button className="btn" onClick={p.onClose}>Cancel</button><Go busy={busy} off={!v.url.trim() || !v.key.trim()} label={had ? 'Save' : 'Connect'} onGo={() => void save()} /></div>
    </>
  );
}

function Looks({ name, color, fallback, onName, onColor }: { name: string; color: string; fallback?: string; onName(n: string): void; onColor(c: string): void }) {
  return (
    <div className="f-looks">
      <Avatar name={name} color={color} />
      <input type="text" aria-label="Workspace name" maxLength={64} key={name} defaultValue={name} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} onBlur={(e) => { const v = e.target.value.trim(); if (v !== name && (v || fallback)) onName(v); else e.target.value = name; }} />
      <div className="swatches" role="radiogroup" aria-label="Color">{COLORS.map((c) => <button key={c} role="radio" aria-checked={color === c} aria-label={c.slice(6, -1)} className={`swatch${color === c ? ' on' : ''}`} style={{ background: c }} onClick={() => onColor(c)} />)}</div>
    </div>
  );
}

/** The notes folder: always there, always local. */
function Notes(p: WsProps) {
  const s = useSettings();
  return (
    <>
      <Looks name={notesName(s)} color={notesColor(s)} fallback="My notes" onName={(n) => setSettings({ notesName: n })} onColor={(c) => setSettings({ notesColor: c })} />
      <section className="f-sec"><h4>Storage</h4>
        <div className="f-home"><HardDrive className="icon" /><span><b>Local storage</b><small>Your notes folder. Settings, Sync can change where it is.</small></span><button className="btn" onClick={() => p.onReveal('Notes')}><FolderOpen className="icon" />Open folder</button></div>
      </section>
      <section className="f-sec"><h4>Working with someone</h4>
        <div className="f-home"><Cloud className="icon" /><span><b>This one is just yours</b><small>To work with someone, make a workspace, put the pages in it and turn sync on.</small></span><button className="btn" onClick={() => p.onView({ at: 'new' })}>Create workspace</button></div>
      </section>
    </>
  );
}

/** Copies the invite. Anyone who has it can open the workspace. */
export function InviteRow({ w, hub }: { w: Workspace; hub: HubInfo | null }) {
  const s = useSettings();
  const [text, setText] = useState(''), [done, setDone] = useState(false);
  useEffect(() => { let off = false; void import('../space/app').then((a) => { const at = a.whereIs(w, serversOf(getSettings()), hub); if (!off) setText(at ? a.inviteText({ u: at.urls, k: at.key, r: w.share!.room, n: w.name, c: w.color, b: getSettings().shareName, s: serversOf(getSettings()).find((v) => v.id === w.share!.on)?.name }) : ''); }); return () => { off = true; }; }, [w, hub, s.servers, s.shareName]);
  return (
    <div className="f-invite">
      <span>Invite someone<small>They click their workspace name, pick Join with an invite, and paste it. Anyone with it can open this workspace, so send it only to them.</small></span>
      <button className="btn primary" disabled={!text} data-invite={text} onClick={() => { void navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1800); }}>{done ? <Check className="icon" /> : <Copy className="icon" />}{done ? 'Copied' : 'Copy invite'}</button>
    </div>
  );
}
export function Members({ st }: { st: Status | undefined }) {
  const s = useSettings(), me = s.shareName?.trim() || 'You';
  const row = (name: string, sub: string | null, here: boolean, color?: string) => (
    <li key={name}><span className="f-face" data-here={here || undefined} style={{ '--sc': color ?? 'var(--overlay)' } as React.CSSProperties}>{letter(name)}</span><span>{name}{sub && <small>{sub}</small>}</span><em>{st?.owner === name ? 'Owner' : 'Collaborator'}</em></li>
  );
  const here = new Map((st?.people ?? []).map((x) => [x.name, x.color]));
  return <ul className="f-members">{row(me, 'You', true, s.shareColor)}{[...new Set([...(st?.known ?? []), ...here.keys()])].map((n) => row(n, here.has(n) ? 'Here now' : null, here.has(n), here.get(n)))}</ul>;
}

/** Choose where a local workspace will sync. Nothing leaves this computer until the button is pressed. */
export function EnableSync({ w, onDone, onCancel, ...p }: Pick<WsProps, 'workspaces' | 'onChange' | 'onView'> & { w: Workspace; onDone(): void; onCancel(): void }) {
  const servers = serversOf(useSettings());
  const [on, setOn] = useState('pc');
  const { busy, err, run } = useRun();
  const go = () => run(async () => {
    needName();
    if (on !== 'pc') await serverReady(on);
    const room = (await import('../space/app')).newRoom();
    p.onChange(p.workspaces.map((x) => (x.id === w.id ? { ...x, share: { room, on } } : x))); onDone();
  });
  const pick = (id: string, icon: React.ReactNode, name: string, text: string) => <button key={id} role="radio" aria-checked={on === id} onClick={() => setOn(id)}>{icon}<span><b>{name}</b><small>{text}</small></span></button>;
  return (
    <div className="f-enable">
      <p>Choose where {w.name} will sync</p>
      <div className="f-lives" role="radiogroup" aria-label="Where it will sync">
        {pick('pc', <Monitor className="icon" />, 'This computer', 'No server needed. Others connect to this computer, so Drift has to be open here for changes to go back and forth.')}
        {servers.map((v) => pick(v.id, <ServerIcon className="icon" />, v.name, 'Always on. Changes go through even when this computer is off.'))}
        <button onClick={() => p.onView({ at: 'server' })}><Plus className="icon" /><span><b>Add a server</b></span></button>
      </div>
      {on === 'pc' && <small>Windows asks once if Drift may use your network. Pick Allow.</small>}
      <YourName />
      {err && <p className="err" role="alert">{err}</p>}
      <div className="f-sprow end"><button className="btn" onClick={onCancel}>Cancel</button><Go busy={busy} label="Enable sync" onGo={() => void go()} /></div>
    </div>
  );
}

function One({ w, ...p }: WsProps & { w: Workspace }) {
  const servers = serversOf(useSettings()), st = p.status[w.id], folder = folderOf(w, p.folders), guest = w.share?.on === 'guest';
  const [enabling, setEnabling] = useState(false);
  const { busy, err, run } = useRun();
  const patch = (x: Partial<Workspace>) => p.onChange(p.workspaces.map((y) => (y.id === w.id ? { ...y, ...x } : y)));
  const words = syncWords(w, st), others = st?.known ?? [];
  const stop = () => run(async () => {
    if (!(await confirmBox(`Turn off sync for ${w.name}?`, `Everything stays on this computer${others.length ? `, and ${others.join(' and ')} keep${others.length === 1 ? 's' : ''} a copy` : ''}. Changes stop going back and forth.`, 'Turn off sync'))) return;
    patch({ share: undefined });
  });
  const remove = () => run(async () => {
    const word = guest ? 'Leave' : 'Delete';
    if (!(await confirmBox(`${word} ${w.name}?`, `It goes out of Drift on this computer${w.share ? ' and stops syncing here' : ''}. Its pages stay in their folder, so nothing is lost${folder ? `: ${folder.folder}` : ''}.`, `${word} workspace`, true))) return;
    p.onSwitch(null); p.onChange(p.workspaces.filter((x) => x.id !== w.id));
    if (folder) await spaceFolders.forget(folder.name);
    await p.onFolders(); p.onClose();
  });
  return (
    <>
      <Looks name={w.name} color={w.color} onName={(name) => patch({ name })} onColor={(color) => patch({ color })} />
      <section className="f-sec"><h4>Storage</h4>
        <div className="f-home"><HardDrive className="icon" /><span><b>{w.share ? 'On this computer, and synced' : 'Local storage'}</b><small>{folder ? `${folder.folder}${folder.there ? '' : ' (not there right now)'}` : 'Its folder isn\'t on this computer.'}</small></span>
          {folder?.there && p.desktop && <button className="btn" onClick={() => p.onReveal(w.home)}><FolderOpen className="icon" />Open folder</button>}</div>
      </section>
      <section className="f-sec"><h4>Sync</h4>
        {enabling ? <EnableSync w={w} workspaces={p.workspaces} onChange={p.onChange} onView={p.onView} onDone={() => setEnabling(false)} onCancel={() => setEnabling(false)} />
          : <div className="f-home"><Cloud className="icon" /><span><b>{w.share ? `Syncs on ${syncsOn(w, servers)}` : `${w.name} is saved on this computer`}</b><small className={words.bad ? 'err' : undefined}>{w.share ? words.text : 'Enable sync to work in it with other people, or on another computer of yours.'}</small></span>
            {w.share ? !guest && <button className="btn" disabled={busy} onClick={() => void stop()}>Turn off</button> : folder && p.desktop && <button className="btn primary" onClick={() => setEnabling(true)}>Enable sync</button>}</div>}
        {!!st?.tooBig.length && <p className="err">Too big to sync (over 25 MB): {st.tooBig.join(', ')}</p>}
      </section>
      {w.share && <section className="f-sec"><h4>Members</h4>{!guest && <InviteRow w={w} hub={p.hub} />}<Members st={st} /></section>}
      {err && <p className="err" role="alert">{err}</p>}
      <div className="f-sprow"><button className="btn danger" disabled={busy} onClick={() => void remove()}>{guest ? 'Leave workspace' : 'Delete workspace'}</button></div>
    </>
  );
}
