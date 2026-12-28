// Updraft notes inside Drift: read a meeting's AI notes (or a dictation) without leaving the app, copy it into a
// note, or pick a meeting to link to. Talks to Updraft's connector on this PC (127.0.0.1 only).
import { useEffect, useMemo, useState } from 'react';
import { AudioLines, Copy, FilePlus2, Link2, Search, X } from 'lucide-react';
import { mdToHtml } from '../lib/md';
import { updraftCall, type UpdraftMeeting } from '../plugins/updraft';

export function UpdraftPanel({ mode, target, onClose, onLink, onCopyToNote }: {
  /** view: show one meeting or dictation. pick: choose a meeting to link to. */
  mode: 'view' | 'pick';
  target?: string; // updraft:meeting/<id> or updraft:dictation/<time>
  onClose(): void;
  onLink(target: string, title: string): void;
  onCopyToNote(title: string, text: string): void;
}) {
  const [title, setTitle] = useState('Updraft');
  const [text, setText] = useState<string | null>(null);
  const [html, setHtml] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [meetings, setMeetings] = useState<UpdraftMeeting[] | null>(null);
  const [q, setQ] = useState('');

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        if (mode === 'pick') {
          const m = await updraftCall.meetings(50);
          if (live) setMeetings(m);
          return;
        }
        const t = target ?? '';
        if (t.startsWith('updraft:meeting/')) {
          const id = t.slice('updraft:meeting/'.length);
          const r = await updraftCall.meetingNotes(id);
          if (!live) return;
          setTitle(r.title);
          setText(r.text);
        } else if (t.startsWith('updraft:dictation/')) {
          const at = decodeURIComponent(t.slice('updraft:dictation/'.length));
          const d = await updraftCall.dictationAt(at);
          if (!live) return;
          setTitle(`Dictation, ${new Date(at).toLocaleString()}`);
          setText(d ?? "Couldn't find that dictation. Updraft may have cleared it from its history.");
        } else throw new Error("That isn't an Updraft link.");
      } catch (e) {
        if (live) setErr(String((e as Error).message ?? e));
      }
    })();
    return () => { live = false; };
  }, [mode, target]);

  useEffect(() => { if (text != null) void mdToHtml(text).then(setHtml); }, [text]);

  const shown = useMemo(() => {
    const w = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (meetings ?? []).filter((m) => w.every((x) => m.title.toLowerCase().includes(x)));
  }, [meetings, q]);

  return (
    <div className="scrim" onMouseDown={onClose}>
      <div className="dialog updraftpanel" onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <header>
          <AudioLines className="icon" style={{ color: 'var(--peach)' }} />
          <span className="ttl">{mode === 'pick' ? 'Link an Updraft meeting' : title}</span>
          <span className="grow" />
          <button className="iconbtn" title="Close (Esc)" onClick={onClose}><X className="icon" /></button>
        </header>
        {err ? (
          <div className="bodypad muted">{err}</div>
        ) : mode === 'pick' ? (
          <>
            <div className="searchbox" style={{ margin: 10 }}>
              <Search className="icon" />
              <input autoFocus placeholder="Search meetings" value={q} onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && shown[0]) onLink(`updraft:meeting/${shown[0].id}`, shown[0].title); }} />
            </div>
            <div className="updraftlist">
              {meetings == null && <div className="bodypad muted">Asking Updraft…</div>}
              {meetings && !shown.length && <div className="bodypad muted">No meetings found.</div>}
              {shown.map((m) => (
                <button key={m.id} className="updraftrow" onClick={() => onLink(`updraft:meeting/${m.id}`, m.title)}>
                  <AudioLines className="icon" />
                  <span className="name">{m.title}</span>
                  <span className="muted">{m.startedAt ? new Date(m.startedAt).toLocaleDateString() : ''}{m.minutes ? ` · ${m.minutes} min` : ''}</span>
                </button>
              ))}
            </div>
          </>
        ) : text == null ? (
          <div className="bodypad muted">Asking Updraft…</div>
        ) : (
          <>
            <div className="preview updraftbody" dangerouslySetInnerHTML={{ __html: html }} />
            <footer>
              <span className="grow">From Updraft. Read only here; change it in Updraft.</span>
              <button className="btn small" onClick={() => void navigator.clipboard.writeText(text)}><Copy className="icon" />Copy</button>
              {target && <button className="btn small" onClick={() => onLink(target, title)}><Link2 className="icon" />Link in this note</button>}
              <button className="btn small primary" onClick={() => onCopyToNote(title, text)}><FilePlus2 className="icon" />Make a note from it</button>
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
