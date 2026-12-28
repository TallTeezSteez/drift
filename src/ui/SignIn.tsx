// The sign-in page Drift opens to until you sign in (or pick "Use without signing in" on this computer). Your notes stay on
// your computer either way; the account is for sharing pages with people by name. Loaded only when shown (main.tsx).
import { useState } from 'react';
import { Loader2, LogIn, UserPlus } from 'lucide-react';
import { DriftMark } from './DriftMark';
import { setSettings } from '../lib/settings';

export default function SignIn({ onDone }: { onDone(): void }) {
  const [mode] = useState<'in' | 'new'>('in'); // 'new' = making an account, for a site that opens sign-up (DRIFT_OPEN_SIGNUP)
  const [name, setName] = useState(''), [email, setEmail] = useState(''), [pw, setPw] = useState(''), [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const ready = mode === 'in' ? !!email.trim() && !!pw : !!name.trim() && !!email.trim() && pw.length >= 10 && pw === pw2;
  const go = async () => {
    if (!ready || busy) return;
    setBusy(true); setErr('');
    try {
      const a = await import('../lib/account');
      if (mode === 'in') await a.signIn(email, pw); else await a.signUp(name, email, pw);
      onDone();
    } catch (e) { setErr(String((e as Error).message ?? e)); } finally { setBusy(false); }
  };
  const enter = (e: React.KeyboardEvent) => { if (e.key === 'Enter') void go(); };
  return (
    <div className="startpage">
      <div className="startcard solo">
        <main className="startmain">
          <div className="startbrand"><DriftMark size={30} /><span className="sname">Drift</span></div>
          <h1>{mode === 'in' ? 'Sign in' : 'Make your account'}</h1>
          <p className="lead">{mode === 'in'
            ? 'Accounts are for sharing pages with people, and you get one from whoever invited you. Your notes stay on this computer, and Drift works fully without one.'
            : 'Free. It lets people share pages with you by name. Your notes stay on this computer.'}</p>
          {mode === 'new' && <>
            <label className="fieldlabel" htmlFor="si-name">Your name</label>
            <input id="si-name" className="startinput" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={enter} autoFocus />
          </>}
          <label className="fieldlabel" htmlFor="si-email">Email</label>
          <input id="si-email" className="startinput" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={enter} autoFocus={mode === 'in'} />
          <label className="fieldlabel" htmlFor="si-pw">Password{mode === 'new' && <span className="muted small"> · at least 10 characters</span>}</label>
          <input id="si-pw" className="startinput" type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={enter} />
          {mode === 'new' && <>
            <label className="fieldlabel" htmlFor="si-pw2">Password again</label>
            <input id="si-pw2" className="startinput" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} onKeyDown={enter} />
            {pw2 && pw !== pw2 && <p className="muted small">The two passwords don't match yet.</p>}
          </>}
          {err && <div className="starterr">{err}</div>}
          <div className="startbtns">
            <button className="btn primary" disabled={!ready || busy} onClick={() => void go()}>
              {busy ? <Loader2 className="icon spin" /> : mode === 'in' ? <LogIn className="icon" /> : <UserPlus className="icon" />}
              {mode === 'in' ? 'Sign in' : 'Make account'}
            </button>
            <span className="grow" />
            <button className="linkbtn muted" onClick={() => { setSettings({ signinSkipped: true }); onDone(); }}>Use without signing in</button>
          </div>
        </main>
      </div>
    </div>
  );
}
