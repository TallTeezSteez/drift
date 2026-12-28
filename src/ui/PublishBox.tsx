// The Publish to the web box (a page's ··· menu): publish a read-only copy, copy its link, send it again, or take it down.
// Lazy; the work is in src/lib/publish.ts.
import { useEffect, useState } from 'react';
import { Copy, ExternalLink, Globe } from 'lucide-react';
import { useSettings, setSettings } from '../lib/settings';
import { pageLink, publishPage, readList, siteReady, testSite, unpublishPage, type Published } from '../lib/publish';

export function PublishBox({ path, title, html, onOpen, onClose, toast }: {
  path: string; title: string;
  /** The page as finished HTML (the same as printing it, pictures inside). */
  html(): Promise<string>;
  onOpen(url: string): void; onClose(): void; toast(msg: string): void;
}) {
  const s = useSettings();
  const [mine, setMine] = useState<Published | null | undefined>(undefined);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [addr, setAddr] = useState(s.formsServer ?? '');
  const [key, setKey] = useState('');
  useEffect(() => { void readList().then((l) => setMine(l.find((r) => r.path === path) ?? null)); }, [path]);
  const ready = siteReady();

  const go = async (what: 'publish' | 'unpublish') => {
    setBusy(what); setErr('');
    try {
      if (what === 'publish') {
        const url = await publishPage(path, title, await html());
        const l = await readList(); setMine(l.find((r) => r.path === path) ?? null);
        void navigator.clipboard?.writeText(url).then(() => toast('Published. The link is copied.'), () => toast('Published.'));
      } else {
        await unpublishPage(path); setMine(null); toast('Taken down. The link no longer works.');
      }
    } catch (e) { setErr(String((e as Error).message ?? e)); }
    setBusy('');
  };
  const saveSite = async () => {
    setBusy('test'); setErr('');
    setSettings({ formsServer: addr.trim(), ...(key.trim() ? { formsKey: key.trim() } : {}) });
    try { await testSite(); setKey(''); toast('Connected to the Drift site.'); } catch (e) { setErr(String((e as Error).message ?? e)); }
    setBusy('');
  };
  const link = mine ? pageLink(mine.id) : '';
  const when = mine?.at ? new Date(mine.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';

  return (
    <div className="scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog f-repeatbox f-publish" role="dialog" aria-label="Publish to the web">
        <h2><Globe className="icon" /> Publish "{title}"</h2>
        {!ready ? (
          <>
            <p className="muted">Publishing uses your Drift site (the same one Forms use). Type its address and key once.</p>
            <label className="calcrow">Address <input value={addr} placeholder="https://your-drift-site.vercel.app" onChange={(e) => setAddr(e.target.value)} /></label>
            <label className="calcrow">Key <input type="password" value={key} placeholder={s.formsKey ? 'Saved (type to change)' : 'The site key'} onChange={(e) => setKey(e.target.value)} /></label>
            <div className="calcbtns">
              <button className="btn small" onClick={onClose}>Cancel</button>
              <button className="btn small primary" disabled={!addr.trim() || (!key.trim() && !s.formsKey) || !!busy} onClick={() => void saveSite()}>{busy ? 'Checking…' : 'Connect'}</button>
            </div>
          </>
        ) : mine === undefined ? <p className="muted">One moment…</p> : !mine ? (
          <>
            <p className="muted">Anyone with the link can read a copy of this page. It can't be changed there, and search engines are asked to skip it. The link is long and random, so nobody finds it by guessing.</p>
            <p className="muted">The copy doesn't update by itself: come back here and press Update after you change the page.</p>
            <div className="calcbtns">
              <button className="btn small" onClick={onClose}>Cancel</button>
              <button className="btn small primary" disabled={!!busy} onClick={() => void go('publish')}>{busy ? 'Publishing…' : 'Publish'}</button>
            </div>
          </>
        ) : (
          <>
            <p className="muted">Published{when ? `, last sent ${when}` : ''}. Anyone with this link can read it.</p>
            <div className="f-publink">
              <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
              <button className="iconbtn" title="Copy the link" onClick={() => void navigator.clipboard?.writeText(link).then(() => toast('Link copied.'))}><Copy className="icon" /></button>
              <button className="iconbtn" title="Open it in the browser" onClick={() => onOpen(link)}><ExternalLink className="icon" /></button>
            </div>
            <div className="calcbtns">
              <button className="btn small danger" disabled={!!busy} onClick={() => void go('unpublish')}>{busy === 'unpublish' ? 'Taking down…' : 'Unpublish'}</button>
              <span className="grow" />
              <button className="btn small" onClick={onClose}>Done</button>
              <button className="btn small primary" disabled={!!busy} onClick={() => void go('publish')}>{busy === 'publish' ? 'Sending…' : 'Update'}</button>
            </div>
          </>
        )}
        {err && <p className="f-publerr">{err}</p>}
      </div>
    </div>
  );
}
