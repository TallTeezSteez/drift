// Read aloud: the small player at the bottom of the work area. Shows only while something is being read.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Loader2, Pause, Play, SkipBack, SkipForward, Square } from 'lucide-react';
import { useSettings } from '../lib/settings';
import { isMac } from '../lib/platform';
import { KOKORO_VOICES, DEFAULT_VOICE } from './api';
import * as R from './engine';

const machine = isMac ? 'Mac' : 'Windows';

export default function Player({ onSettings, toast }: { onSettings(): void; toast(msg: string): void }) {
  const st = useSyncExternalStore(R.subscribe, R.getState);
  const s = useSettings();
  const [sys, setSys] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => { if (st.engine === 'system') void R.systemVoices().then(setSys); }, [st.engine]);
  useEffect(() => { if (st.error) toast(st.error); }, [st.error]); // eslint-disable-line react-hooks/exhaustive-deps
  if (st.status === 'idle') return null;

  const rate = Number(s.readRate) || 1;
  const busy = st.status === 'loading';
  const voice = st.engine === 'kokoro' ? (s.readVoice ?? DEFAULT_VOICE) : (s.readSysVoice ?? sys[0]?.name ?? '');
  const voices = st.engine === 'kokoro' ? KOKORO_VOICES.map((v) => ({ id: v.id, name: v.name })) : sys.map((v) => ({ id: v.name, name: v.name.replace(/^Microsoft\s+/, '').replace(/\s+-\s+.*$/, '') }));
  return (
    <div className="f-read" role="region" aria-label="Read aloud">
      <button className="f-ib" title="Back one sentence" aria-label="Back one sentence" disabled={st.index === 0} onClick={() => R.jump(-1)}><SkipBack className="icon" /></button>
      <button className="f-ib f-readplay" title={st.status === 'paused' ? 'Play (Ctrl+Shift+Space)' : 'Pause (Ctrl+Shift+Space)'} aria-label={st.status === 'paused' ? 'Play' : 'Pause'} onClick={R.toggle}>
        {st.status === 'paused' ? <Play className="icon" /> : busy ? <Loader2 className="icon spin" /> : <Pause className="icon" />}
      </button>
      <button className="f-ib" title="Forward one sentence" aria-label="Forward one sentence" disabled={st.index >= st.count - 1} onClick={() => R.jump(1)}><SkipForward className="icon" /></button>
      <span className="f-readwhat" title={st.label}>
        <b>{st.label}</b>
        <small>{busy && st.engine === 'kokoro' && !st.device ? 'Getting the voice ready…' : `Sentence ${Math.min(st.index + 1, st.count)} of ${st.count}`}</small>
      </span>
      {st.engine === 'system' && (
        <span className="f-readhint">
          {st.why === 'failed' ? `The natural voice didn't start. Using the ${machine} voice.` : st.why === 'browser' ? "Using this browser's voice." : `Using the ${machine} voice.`}
          {st.why !== 'browser' && <button onClick={onSettings}>Get the natural voice in Settings</button>}
        </span>
      )}
      <span className="f-grow" />
      <select aria-label="Speed" title="Speed" value={String(rate)} onChange={(e) => R.setRate(Number(e.target.value))}>
        {R.RATES.map((r) => <option key={r} value={String(r)}>{r}×</option>)}
      </select>
      {voices.length > 0 && <select aria-label="Voice" title="Voice" value={voice} onChange={(e) => R.setVoice(e.target.value)}>
        {voices.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
      </select>}
      <button className="f-ib" title="Stop" aria-label="Stop" onClick={R.stop}><Square className="icon" /></button>
    </div>
  );
}
