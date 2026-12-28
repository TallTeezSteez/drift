// Settings › Account: sign in to share pages with a person by name. Anyone can make an account (the sign-in page, SignIn.tsx).
// The people list is only for the Drift that holds the site key (the owner's): he can add someone or reset a forgotten password.
import { useEffect, useState } from 'react';
import { Loader2, LogIn, LogOut, UserPlus, X, Copy } from 'lucide-react';
import { setSettings, useSettings } from '../lib/settings';
import { confirmBox, toast } from './store';
import type { Person } from '../lib/account';

const acct = () => import('../lib/account');
const I = { className: 'icon' };
/** A first password to hand over: 14 letters and digits that are easy to read out loud. */
const makePw = () => Array.from(crypto.getRandomValues(new Uint8Array(14)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');

export default function AccountSettings() {
  const s = useSettings(), a = s.account;
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const [email, setEmail] = useState(''), [pw, setPw] = useState('');
  const [old, setOld] = useState(''), [pw1, setPw1] = useState(''), [pw2, setPw2] = useState(''), [changing, setChanging] = useState(false);
  const run = async (f: () => Promise<void>) => { setBusy(true); setErr(''); try { await f(); } catch (e) { setErr(String((e as Error).message ?? e)); } finally { setBusy(false); } };
  const owner = !!s.formsKey?.trim();

  const newPw = (
    <>
      <div className="field"><label>Current password</label><input type="password" autoComplete="current-password" value={old} onChange={(e) => setOld(e.target.value)} /></div>
      <div className="field"><label>New password<div className="hint">At least 10 characters. Keep it in 1Password.</div></label><input type="password" autoComplete="new-password" value={pw1} onChange={(e) => setPw1(e.target.value)} /></div>
      <div className="field"><label>New password again</label><input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></div>
      <button className="btn primary" disabled={busy || !old || pw1.length < 10 || pw1 !== pw2} onClick={() => void run(async () => {
        await (await acct()).changePassword(old, pw1); setOld(''); setPw1(''); setPw2(''); setChanging(false); toast('Password changed.');
      })}>{busy ? <Loader2 className="icon spin" /> : null}Save password</button>
      {pw2 && pw1 !== pw2 && <p className="muted">The two new passwords don't match yet.</p>}
    </>
  );

  return (
    <>
      <h3>Account</h3>
      <p className="muted">Sign in so you can share a page with someone by name. It shows up in their Drift and you both type in it at once. Your own notes stay on your computer.</p>
      {!a ? (
        <>
          <div className="field"><label>Email</label><input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div className="field"><label>Password</label><input type="password" autoComplete="current-password" value={pw}
            onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && email && pw) void run(async () => { await (await acct()).signIn(email, pw); setPw(''); }); }} /></div>
          <button className="btn primary" disabled={busy || !email.trim() || !pw} onClick={() => void run(async () => { await (await acct()).signIn(email, pw); setPw(''); })}>
            {busy ? <Loader2 className="icon spin" /> : <LogIn {...I} />}Sign in</button>
        </>
      ) : a.mustChange ? (
        <>
          <p><b>Welcome, {a.name}.</b> Pick your own password to finish signing in. The current one is the first password you were given.</p>
          {newPw}
        </>
      ) : (
        <>
          <div className="field"><label>Signed in as<div className="hint">{a.email}</div></label><b>{a.name}</b></div>
          <div className="sharerow">
            <button className="btn" onClick={() => setChanging((v) => !v)}>Change password</button>
            <button className="btn" disabled={busy} onClick={() => void run(async () => { await (await acct()).signOut(); })}><LogOut {...I} />Sign out</button>
          </div>
          {changing && newPw}
        </>
      )}
      {err && <p className="err">{err}</p>}
      {owner && <People />}
      {!a && <p className="muted">No account yet? <button className="linkbtn" onClick={() => { setSettings({ signinSkipped: false }); location.reload(); }}>Make one</button> (it's free).</p>}
    </>
  );
}

/** Only on the Drift that holds the site key: who can sign in. */
function People() {
  const [list, setList] = useState<Person[] | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const [name, setName] = useState(''), [email, setEmail] = useState(''), [pw, setPw] = useState(makePw()), [made, setMade] = useState<{ email: string; pw: string } | null>(null);
  const load = () => void acct().then((m) => m.ownerPeople()).then(setList, (e) => setErr(String(e.message ?? e)));
  useEffect(load, []);
  return (
    <>
      <h4 className="sechead">People who can sign in</h4>
      <p className="muted">Only this computer sees this list, because it holds your Drift site key. Adding someone again gives them a new first password (that's how to help with a forgotten one).</p>
      {list === null && !err && <p className="muted"><Loader2 className="icon spin" /> Loading…</p>}
      {list?.map((p) => (
        <div className="field" key={p.email}><label>{p.name}<div className="hint">{p.email}</div></label>
          <button className="iconbtn" title={`Remove ${p.name}`} onClick={() => void (async () => {
            if (!(await confirmBox(`Remove ${p.name}?`, `${p.name} won't be able to sign in any more. Pages already on their computer stay there.`, 'Remove'))) return;
            try { await (await acct()).removePerson(p.email); load(); } catch (e) { setErr(String((e as Error).message ?? e)); }
          })()}><X {...I} /></button></div>
      ))}
      {list?.length === 0 && <p className="muted">Nobody yet. Add yourself first, then the people you share with.</p>}
      <div className="field teamrow">
        <input type="text" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="field"><label>First password<div className="hint">They type it once, then pick their own.</div></label>
        <input type="text" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
      <button className="btn" disabled={busy || !name.trim() || !email.trim() || pw.length < 10} onClick={() => void (async () => {
        setBusy(true); setErr('');
        try { await (await acct()).addPerson(name.trim(), email.trim(), pw); setMade({ email: email.trim(), pw }); setName(''); setEmail(''); setPw(makePw()); load(); }
        catch (e) { setErr(String((e as Error).message ?? e)); } finally { setBusy(false); }
      })()}><UserPlus {...I} />Add person</button>
      {made && <p className="muted">Added. Give them their email ({made.email}) and first password: <code>{made.pw}</code>{' '}
        <button className="iconbtn" title="Copy password" onClick={() => { void navigator.clipboard.writeText(made.pw); toast('Copied.'); }}><Copy {...I} /></button></p>}
      {err && <p className="err">{err}</p>}
    </>
  );
}
