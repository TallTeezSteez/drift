// Start page: pick a harbor (the folder your notes live in) or set up a new one. Shows the first time Drift opens,
// and from File > Switch harbor. Like Obsidian's vault picker, in Drift's look. Loaded only when shown.
import { useEffect, useState } from 'react';
import { Anchor, ArrowLeft, Check, Cloud, FolderOpen, FolderSearch, HardDrive, MoreHorizontal, X } from 'lucide-react';
import { isTauri } from '../lib/fs';
import { openMenu, toast } from './store';

interface Harbor { name: string; path: string; opened: number; exists: boolean }
interface HarborList { current: string; harbors: Harbor[]; first_run: boolean; documents: string | null; onedrive: string | null }

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}
/** Browser preview: a pretend list so the page can be looked at without the desktop app. */
const DEMO: HarborList = {
  current: 'C:\\Users\\you\\Documents\\Drift', first_run: true, documents: 'C:\\Users\\you\\Documents', onedrive: 'C:\\Users\\you\\OneDrive\\Documents',
  harbors: [
    { name: 'Drift', path: 'C:\\Users\\you\\Documents\\Drift', opened: Date.now() - 3_600_000, exists: true },
    { name: 'Work', path: 'C:\\Users\\you\\OneDrive\\Documents\\Work', opened: Date.now() - 86_400_000 * 2, exists: true },
  ],
};

function ago(ms: number): string {
  if (!ms) return 'Notes from before harbors';
  const d = Date.now() - ms;
  if (d < 3_600_000) return 'Opened just now';
  if (d < 86_400_000) return `Opened ${Math.round(d / 3_600_000)}h ago`;
  return `Opened ${new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

export default function StartPage({ onClose }: { onClose?: () => void }) {
  const [info, setInfo] = useState<HarborList | null>(null);
  const [step, setStep] = useState<'start' | 'new'>('start');
  const [name, setName] = useState('My Harbor');
  const [place, setPlace] = useState<'documents' | 'onedrive' | 'pick'>('documents');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = async () => { try { setInfo(isTauri ? await call<HarborList>('harbor_list') : DEMO); } catch (e) { setErr(String(e)); } };
  useEffect(() => { void load(); }, []);

  /** A harbor was picked or made: start Drift fresh on it. */
  const done = () => { location.hash = ''; location.reload(); };
  async function run(cmd: string, args?: Record<string, unknown>) {
    if (!isTauri) return toast('Harbors work in the desktop app.');
    setBusy(true); setErr('');
    try { const r = await call<string | null>(cmd, args); if (r) done(); } catch (e) { setErr(String((e as Error).message ?? e)); } finally { setBusy(false); }
  }
  const sep = info?.documents?.includes('\\') ? '\\' : '/';
  const clean = name.replace(/[\\/:*?"<>|]/g, '').trim() || 'My Harbor';
  const preview = place === 'documents' ? `${info?.documents ?? 'Documents'}${sep}${clean}` : place === 'onedrive' ? `${info?.onedrive ?? 'OneDrive'}${sep}${clean}` : `(the folder you pick)${sep}${clean}`;

  return (
    <div className="startpage">
      <div className="startcard">
        {onClose && <button className="iconbtn startx" title="Close" onClick={onClose}><X className="icon" /></button>}
        <aside className="startside">
          <div className="startbrand">
            <svg width="40" height="40" viewBox="0 0 64 64" fill="none" aria-hidden="true">
              <path d="M10 22 C 24 22, 34 22, 43 19 C 49 17, 53 13, 56 8" stroke="var(--brand-1, #B4BEFE)" strokeWidth="7" strokeLinecap="round" />
              <path d="M10 34 C 22 34, 34 34, 46 31" stroke="var(--brand-2, #89B4FA)" strokeWidth="7" strokeLinecap="round" />
              <path d="M10 46 L 34 46" stroke="var(--brand-3, #74C7EC)" strokeWidth="7" strokeLinecap="round" />
            </svg>
            <div><div className="sname">Drift</div><div className="muted">Your harbors</div></div>
          </div>
          <div className="harbors">
            {info?.harbors.length ? info.harbors.map((h) => (
              <div key={h.path} className={`harborrow${h.path === info.current ? ' on' : ''}${h.exists ? '' : ' gone'}`}>
                <button className="hmain" disabled={busy || !h.exists} title={h.exists ? `Open ${h.path}` : 'This folder is missing (moved, or on a drive that isn\'t plugged in)'}
                  onClick={() => void run('harbor_open', { path: h.path })}>
                  <Anchor className="icon" />
                  <span className="htext"><b>{h.name}</b><span>{h.path}</span><span className="hwhen">{h.exists ? ago(h.opened) : 'Folder missing'}</span></span>
                  {h.path === info.current && <Check className="icon" />}
                </button>
                <button className="iconbtn" title="More" onClick={(e) => openMenu(e, [
                  { label: 'Remove from this list (the folder stays put)', icon: <X className="icon" />, run: () => { if (isTauri) void call('harbor_forget', { path: h.path }).then(load); } },
                ])}><MoreHorizontal className="icon" /></button>
              </div>
            )) : <p className="muted">No harbors yet. Start one on the right.</p>}
          </div>
        </aside>

        <main className="startmain">
          {step === 'start' ? (
            <>
              <h1>{info?.first_run ? 'Welcome to Drift' : 'Harbors'}</h1>
              <p className="lead">A harbor is a folder where your notebooks, docs and files live. Use one for everything, or keep Work and Personal apart.</p>
              <button className="startopt primary" disabled={busy} onClick={() => setStep('new')}>
                <span className="oicon"><Anchor className="icon" /></span>
                <span><b>Start a new harbor</b><span>A fresh folder with Notebooks, Docs, Files and an Inbox, ready to go.</span></span>
              </button>
              <button className="startopt" disabled={busy} onClick={() => void run('harbor_pick_open')}>
                <span className="oicon"><FolderOpen className="icon" /></span>
                <span><b>Open a folder as a harbor</b><span>Use a folder you already have, like one OneDrive or Syncthing keeps in sync. Nothing in it is moved.</span></span>
              </button>
              {info?.first_run && info.harbors.some((h) => h.exists) && (
                <p className="muted small">Already have notes? Pick them on the left to keep going where you left off.</p>
              )}
            </>
          ) : (
            <>
              <button className="linkbtn back" onClick={() => setStep('start')}><ArrowLeft className="icon" />Back</button>
              <h1>New harbor</h1>
              <label className="fieldlabel" htmlFor="hname">Name</label>
              <input id="hname" className="startinput" value={name} autoFocus onFocus={(e) => e.target.select()} onChange={(e) => setName(e.target.value)} />
              <div className="hchips">{['Work', 'Personal', 'Home', 'School'].map((n) => <button key={n} className="libchip" onClick={() => setName(n)}>{n}</button>)}</div>
              <div className="fieldlabel">Where should it live?</div>
              <div className="places">
                <button className={`place${place === 'documents' ? ' on' : ''}`} onClick={() => setPlace('documents')}>
                  <HardDrive className="icon" /><b>Documents</b><span>On this computer only.</span>
                </button>
                <button className={`place${place === 'onedrive' ? ' on' : ''}`} disabled={!info?.onedrive} onClick={() => setPlace('onedrive')}
                  title={info?.onedrive ? '' : 'OneDrive isn\'t set up on this computer'}>
                  <Cloud className="icon" /><b>OneDrive</b><span>{info?.onedrive ? 'Syncs to your other computers.' : 'Not set up on this PC.'}</span>
                </button>
                <button className={`place${place === 'pick' ? ' on' : ''}`} onClick={() => setPlace('pick')}>
                  <FolderSearch className="icon" /><b>Somewhere else</b><span>A synced folder, a USB drive, your home server share…</span>
                </button>
              </div>
              <div className="hpath" title={preview}>{preview}</div>
              <div className="startbtns">
                <span className="muted small">You can switch harbors any time from File &gt; Switch harbor.</span>
                <span className="grow" />
                <button className="btn primary" disabled={busy || !name.trim()} onClick={() => void run('harbor_create', { name: clean, place })}>
                  <Anchor className="icon" />{place === 'pick' ? 'Pick the folder and create' : 'Create harbor'}
                </button>
              </div>
            </>
          )}
          {err && <div className="starterr">{err}</div>}
        </main>
      </div>
    </div>
  );
}
