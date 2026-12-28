import { invoke } from '@tauri-apps/api/core';
import { useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { toast } from './store';

/** Settings > Connections > AI apps: hook the Claude desktop app, Claude Code or Codex up to this computer's notes folder.
 *  Rust (src-tauri/src/aiapps.rs) copies the connector Drift ships (server/connector/stdio.mjs, packed into dist/connector at
 *  build time) into Drift's own app folder; each app then runs it on this computer. The page never sends the connector itself. */

type Which = 'claude_desktop' | 'claude_code' | 'codex';
type AppState = { installed: boolean; connected: boolean };
type Status = { node: boolean } & Record<Which, AppState>;

const APPS: { id: Which; name: string; what: string; needsNode: boolean }[] = [
  { id: 'claude_desktop', name: 'Claude (desktop app)', what: 'Claude asks you to install Drift: click Install there, then start a new chat. After a Drift update or a new notes folder, click Connect again.', needsNode: false },
  { id: 'claude_code', name: 'Claude Code', what: 'Added for every folder you use Claude Code in. Start a new session to see it.', needsNode: true },
  { id: 'codex', name: 'Codex', what: 'Added to Codex on this computer (app, editor and terminal). Restart Codex to see it.', needsNode: true },
];

export default function AiApps() {
  const [st, setSt] = useState<Status | null>(null);
  const [busy, setBusy] = useState<Which | null>(null);

  const load = () => invoke<Status>('ai_status').then(setSt).catch(() => setSt(null));
  useEffect(() => {
    void load();
    // A Drift update may bring a newer connector: the apps already connected run Drift's copy, so keep it current.
    invoke('ai_refresh').catch(() => {});
  }, []);

  const act = async (id: Which, connect: boolean) => {
    setBusy(id);
    try {
      const msg = connect
        ? await invoke<string>('ai_connect', { which: id })
        : await invoke<string>('ai_disconnect', { which: id });
      toast(msg);
    } catch (e) {
      toast(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(null);
      void load();
    }
  };

  return (
    <div className="aiapps">
      <h3 style={{ marginTop: 18 }}>AI apps</h3>
      <p className="muted" style={{ marginTop: -6 }}>
        Lets an AI app on this computer find, read and make pages in My notes. It changes a page only after saving
        a copy to Version history, and it can't delete anything. Connect it on each computer you use.
      </p>
      {APPS.map((a) => {
        const s = st?.[a.id];
        const on = !!s?.connected;
        const desk = a.id === 'claude_desktop';
        const noNode = a.needsNode && st && !st.node;
        return (
          <div className="plugin" key={a.id}>
            <div className="grow">
              <div className="ptitle">{a.name}{' '}
                <span className={`pill${on ? ' on' : ''}`}>{on ? 'connected' : s?.installed ? 'not connected' : 'not found'}</span></div>
              <div className="muted" style={{ marginTop: 2 }}>
                {noNode ? <>Needs Node.js first: get it from <b>nodejs.org</b> (the LTS button), then click Connect.</>
                  : desk && on ? <>Connected. To take it out: in Claude, Settings &gt; Extensions &gt; Drift &gt; Uninstall.</> : a.what}
              </div>
            </div>
            <button className={`btn${on ? '' : ' primary'}`} disabled={!st || busy !== null} onClick={() => void act(a.id, desk || !on)}>
              {busy === a.id && <Loader2 className="icon spin" />}{desk ? (on ? 'Connect again' : 'Connect') : on ? 'Disconnect' : 'Connect'}
            </button>
          </div>
        );
      })}
      <button className="btn" disabled={busy !== null} onClick={() => void load()}><RefreshCw className="icon" />Check again</button>
    </div>
  );
}
