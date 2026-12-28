// Settings > Editor > Read aloud: the switch, the voice, the speed, and Get the voice (the one-time Kokoro download).
import { useEffect, useState } from 'react';
import { Download, Loader2, Trash2 } from 'lucide-react';
import { setSettings, useSettings } from '../lib/settings';
import { isTauri } from '../lib/fs';
import { confirmBox } from '../ui/store';
import { DEFAULT_VOICE, DOWNLOAD_MB, KOKORO_VOICES, installVoice, removeVoice, voiceStatus, type Progress, type VoiceStatus } from './api';

export default function ReadAloudSettings() {
  const s = useSettings();
  const [status, setStatus] = useState<VoiceStatus | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (s.readAloud) void voiceStatus(true).then(setStatus); }, [s.readAloud]);
  const changed = () => void import('./engine').then((m) => m.voiceChanged());

  async function get() {
    setErr(null);
    setProgress({ kind: 'download', file: '', index: 0, count: 1, done: 0, total: null, all: 0 });
    try { await installVoice(setProgress); } catch (e) { setErr(String((e as Error)?.message ?? e)); }
    setProgress(null);
    setStatus(await voiceStatus(true));
    changed();
  }
  async function remove() {
    if (!(await confirmBox('Remove the natural voice?', "It comes off this computer. Read aloud uses the computer's own voice until you get it again.", 'Remove', true))) return;
    try { await removeVoice(); } catch (e) { setErr(String((e as Error)?.message ?? e)); }
    setStatus(await voiceStatus(true));
    changed();
  }

  const dl = progress?.kind === 'download' ? progress : null;
  const pct = dl?.total ? Math.round((dl.done / dl.total) * 100) : null;
  return (
    <>
      <div className="field"><label>Read aloud<div className="hint">A play button on the line above a page, a speaker over picked text and Read aloud when you right-click,
        or Ctrl+Shift+Space. Drift reads the words, not the symbols. A small player at the bottom pauses, skips a sentence and changes the speed.</div></label>
        <label className="toggle"><input type="checkbox" checked={!!s.readAloud} onChange={(e) => setSettings({ readAloud: e.target.checked })} /><span /></label></div>
      {s.readAloud && <>
        <div className="field"><label>Natural voice<div className="hint">
          {status?.installed
            ? `Downloaded (${status.sizeMb ?? '?'} MB on this computer). It runs on this computer: no account, no internet, and your words never leave it.`
            : `Kokoro, a free natural-sounding voice (Apache-2.0). A one-time download of about ${DOWNLOAD_MB} MB from its official Hugging Face page. It runs on this computer: no account, no internet after that, and your words never leave it. Until then Drift uses the computer's own voice.`}
        </div></label>
          {progress ? (
            <span className="f-readprog" role="status">
              <Loader2 className="icon spin" />
              {dl && dl.file ? `${dl.index + 1} of ${dl.count} · ${Math.round(dl.all / 1048576)} MB` : 'Starting…'}
              {pct !== null && <span className="f-readbar"><i style={{ width: `${pct}%` }} /></span>}
            </span>
          ) : status?.installed ? (
            <button className="btn small ghost" onClick={() => void remove()}><Trash2 className="icon" />Remove</button>
          ) : (
            <button className="btn small primary" disabled={!isTauri} title={isTauri ? undefined : 'Only in the Drift app'} onClick={() => void get()}><Download className="icon" />Get the voice</button>
          )}
        </div>
        {err && <div className="field"><div className="hint f-readerr">{err}</div></div>}
        <div className="field"><label>Voice<div className="hint">The natural voice to read with. The player at the bottom can change it too.</div></label>
          <select value={s.readVoice ?? DEFAULT_VOICE} onChange={(e) => setSettings({ readVoice: e.target.value })}>
            {KOKORO_VOICES.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></div>
        <div className="field"><label>Speed</label>
          <select value={String(Number(s.readRate) || 1)} onChange={(e) => setSettings({ readRate: Number(e.target.value) })}>
            {[0.75, 1, 1.25, 1.5, 1.75, 2].map((r) => <option key={r} value={String(r)}>{r}×</option>)}</select></div>
        <div className="field"><label>Use the graphics card<div className="hint">Can make the natural voice faster. Off by default: the processor path is the one that is tested. Turn it off again if the voice sounds wrong.</div></label>
          <label className="toggle"><input type="checkbox" checked={s.readGpu === true} onChange={(e) => { setSettings({ readGpu: e.target.checked }); changed(); }} /><span /></label></div>
      </>}
    </>
  );
}
