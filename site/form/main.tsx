// The page people see when they open a shared Drift form link: /f/<id>
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Filler } from '../../src/forms/Fill';
import type { FormDoc } from '../../src/forms/types';
import './web.css';

const id = location.pathname.split('/').filter(Boolean).pop() ?? '';
const embed = new URLSearchParams(location.search).has('embed');
const prefill = Object.fromEntries([...new URLSearchParams(location.search)].filter(([k]) => k !== 'embed'));
function device(): string {
  try {
    let d = localStorage.getItem('drift-form-device');
    if (!d) { d = crypto.randomUUID(); localStorage.setItem('drift-form-device', d); }
    return d;
  } catch { return ''; }
}

type State = { kind: 'loading' } | { kind: 'error'; msg: string } | { kind: 'password'; title: string; wrong?: boolean } | { kind: 'closed'; title: string; msg: string } | { kind: 'form'; def: FormDoc };

function App() {
  const [st, setSt] = useState<State>({ kind: 'loading' });
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const load = async (pass = '') => {
    try {
      const r = await fetch(`/api/f?id=${encodeURIComponent(id)}`, pass ? { headers: { 'x-form-pw': pass } } : undefined);
      const j = await r.json();
      if (r.status === 429) { setSt({ kind: 'error', msg: j.error ?? 'Too many tries. Wait a few minutes.' }); return; }
      if (j.needPassword) { setSt({ kind: 'password', title: j.title, wrong: !!pass }); return; }
      if (!r.ok) { setSt({ kind: 'error', msg: j.error ?? 'This link doesn\'t work.' }); return; }
      const def = j.def as FormDoc;
      document.title = def.title || 'Form';
      if (j.closed) { setSt({ kind: 'closed', title: def.title, msg: j.closed }); return; }
      // Prefilled links: ?Name=Sam fills the question called "Name" (or by its id).
      for (const p of def.pages) for (const q of p.items) {
        const v = prefill[q.id] ?? Object.entries(prefill).find(([k]) => k.toLowerCase() === q.label.trim().toLowerCase())?.[1];
        if (v !== undefined) q.defaultValue = v;
      }
      setSt({ kind: 'form', def });
    } catch { setSt({ kind: 'error', msg: 'Couldn\'t load the form. Check your internet and try again.' }); }
  };
  useEffect(() => { void load(); }, []);

  let inner: React.ReactNode;
  if (st.kind === 'loading') inner = <div className="webnote">Loading…</div>;
  else if (st.kind === 'error') inner = <div className="webnote"><h1>Form not found</h1><p>{st.msg}</p></div>;
  else if (st.kind === 'closed') inner = <div className="webnote"><h1>{st.title}</h1><p>{st.msg}</p></div>;
  else if (st.kind === 'password') inner = (
    <div className="webnote">
      <h1>{st.title || 'Form'}</h1>
      <p>{st.wrong ? 'That password isn\'t right. Try again.' : 'This form needs a password.'}</p>
      <form className="webpw" onSubmit={(e) => { e.preventDefault(); void load(pw); }}>
        <input type="password" autoFocus value={pw} placeholder="Password" onChange={(e) => setPw(e.target.value)} />
        <button className="btn primary" disabled={!pw}>Open</button>
      </form>
    </div>
  );
  else inner = (
    <div style={{ width: '100%', maxWidth: 680 }}>
      <div className="formfill">
        <Filler doc={st.def} onError={setErr} onSubmit={async (answers) => {
          setErr('');
          const r = await fetch('/api/f', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, answers, device: device(), pw }) });
          if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error ?? 'Couldn\'t send. Try again.'); }
        }} />
        {err && <div className="formerr" style={{ marginTop: 10 }}>{err}</div>}
      </div>
      {!embed && <div className="webfoot">Made with Drift</div>}
    </div>
  );
  return <div className={`webwrap${embed ? ' embed' : ''}`}>{inner}</div>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
