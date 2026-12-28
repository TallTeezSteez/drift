// Share a note so someone else can edit it with you live, or join a note someone shared with you.
import { useEffect, useState } from 'react';
import { Copy, Link2, Loader2, LogIn, Settings as Gear, Users, X } from 'lucide-react';
import type { Peer } from '../lib/collab';
import { setSettings, useSettings } from '../lib/settings';

/** The link to send: through the Drift site when it is set (a web link every app makes clickable; the invite stays after the #,
 *  so it never reaches the site), else a drift:// link. Both end in Drift's Join box, which asks first. */
export const inviteLink = (invite: string, site: string) => site ? `${site}/join#${invite}` : `drift://join?invite=${encodeURIComponent(invite)}`;

export function SharePanel(p: {
  mode: 'share' | 'join';
  title: string;
  configured: boolean;
  /** Join: an invite that came in through a link, filled in (never joined without the Join button). */
  code?: string;
  site: string;
  /** The live page (share mode, once shared): lets a signed-in person share it with someone by name. */
  room?: string;
  kind?: string;
  shared: boolean;
  invite: string | null;
  peers: Peer[];
  onStart(): Promise<void>;
  onStop(): void;
  onJoin(invite: string): Promise<void>;
  onSettings(): void;
  onClose(): void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [code, setCode] = useState(p.code ?? '');
  const st = useSettings(), [askName] = useState(!st.shareName?.trim());
  // Share with a person by name (Settings › Account): the people who have a Drift account, except me.
  const [folks, setFolks] = useState<import('../lib/account').Person[] | null>(null), [sent, setSent] = useState<string[]>([]);
  useEffect(() => {
    if (!st.account?.token || st.account.mustChange || !p.room) return;
    let off = false;
    void import('../lib/account').then((m) => m.people()).then((l) => { if (!off) setFolks(l.filter((x) => x.email !== st.account?.email)); }, () => {});
    return () => { off = true; };
  }, [st.account?.token, st.account?.mustChange, p.room]); // eslint-disable-line react-hooks/exhaustive-deps
  const [copied, setCopied] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr(null);
    try { await fn(); } catch (e) { setErr(String((e as Error).message ?? e)); } finally { setBusy(false); }
  };
  return (
    <div className="scrim" onMouseDown={p.onClose}>
      <div className="dialog sharepanel" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && p.onClose()}>
        <header>
          {p.mode === 'join' ? <LogIn className="icon" /> : <Users className="icon" />}
          {p.mode === 'join' ? 'Join a shared note' : `Share “${p.title}”`}
          <span className="grow" />
          <button className="iconbtn" title="Close (Esc)" onClick={p.onClose}><X className="icon" /></button>
        </header>
        <div className="bodypad">
          {!p.configured ? (
            <>
              <p>Sharing needs Drift's relay running on your home server, set up once.</p>
              <button className="btn primary" onClick={p.onSettings}><Gear className="icon" />Open Settings &gt; Sharing</button>
            </>
          ) : p.mode === 'join' ? (
            <>
              <p className="muted">{p.code ? 'Someone invited you to a page.' : 'Paste the share link someone sent you.'} It opens in <b>Notes/Shared</b> (docs in <b>Docs</b>) and you both edit it live.</p>
              {askName && <label className="f-field">Your name<input type="text" maxLength={40} autoFocus placeholder="What the others see" value={st.shareName} onChange={(e) => setSettings({ shareName: e.target.value })} /></label>}
              {!p.code && <textarea className="sharecode" autoFocus={!askName} rows={3} placeholder="drift-share:…" value={code} onChange={(e) => setCode(e.target.value)} />}
              <div className="sharerow">
                <span className="grow" />
                <button className="btn primary" disabled={busy || !code.trim() || (askName && !st.shareName?.trim())} onClick={() => void run(() => p.onJoin(code))}>
                  {busy ? <Loader2 className="icon spin" /> : <LogIn className="icon" />}Join
                </button>
              </div>
            </>
          ) : !p.shared ? (
            <>
              <p className="muted">Anyone you send the link to can edit this {p.title ? 'note' : 'file'} with you at the same time, from their own Drift. You'll see their cursor and changes live. Each of you keeps your own saved copy.</p>
              <button className="btn primary" disabled={busy} onClick={() => void run(p.onStart)}>
                {busy ? <Loader2 className="icon spin" /> : <Users className="icon" />}Start sharing
              </button>
            </>
          ) : (
            <>
              <div className="sharestatus"><span className="dotlive" />Shared live
                {p.peers.length ? <span className="muted"> · here now: {p.peers.map((x) => <span key={x.id} className="peer" style={{ color: x.color }}>{x.name}</span>)}</span> : <span className="muted"> · nobody else here yet</span>}
              </div>
              {folks && folks.length > 0 && <>
                <p className="muted">Share with someone. It shows up in their Drift next time they open it.</p>
                <div className="sharerow">{folks.map((f) => (
                  <button key={f.email} className="btn" disabled={busy || sent.includes(f.email)} onClick={() => void run(async () => {
                    const m = await import('../lib/account'); await m.shareTo(f.email, p.room!, p.title, p.kind ?? 'md'); setSent((l) => [...l, f.email]);
                  })}><Users className="icon" />{sent.includes(f.email) ? `Shared with ${f.name}` : f.name}</button>
                ))}</div>
              </>}
              {!st.account && <p className="muted">Sign in under Settings › Account to share with someone by name.</p>}
              <p className="muted">Or send this link (email, text, Teams). Clicking it opens Drift on their computer and asks to join. Only send it to people you trust with this page.</p>
              <div className="sharerow">
                <input className="sharecode" readOnly value={p.invite ? inviteLink(p.invite, p.site) : ''} onFocus={(e) => e.target.select()} />
                <button className="btn primary" onClick={() => { void navigator.clipboard.writeText(p.invite ? inviteLink(p.invite, p.site) : ''); setCopied(true); setTimeout(() => setCopied(false), 1800); }}>
                  {copied ? <Link2 className="icon" /> : <Copy className="icon" />}{copied ? 'Copied' : 'Copy link'}
                </button>
              </div>
              <div className="sharerow">
                <span className="grow" />
                <button className="btn" onClick={p.onStop}>Stop sharing</button>
              </div>
            </>
          )}
          {err && <p className="err">{err}</p>}
        </div>
      </div>
    </div>
  );
}
