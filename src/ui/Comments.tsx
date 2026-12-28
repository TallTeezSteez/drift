// The Comments panel beside a doc: comment on highlighted text or the whole doc, reply back and forth, @mention
// someone (they get a notification), and resolve a thread when it's done. Comments never change the doc's text.
import { useEffect, useMemo, useRef, useState } from 'react';
import { AtSign, Check, CornerDownRight, MessageSquarePlus, RotateCcw, Send, Trash2, X } from 'lucide-react';
import { cid, findMentions, timeAgo, type CommentMsg, type Thread } from '../lib/comments';

export function CommentsPanel(p: {
  threads: Thread[];
  me: { name: string; color: string };
  people: string[];
  /** Text selected in the doc right now (a new comment attaches to it). */
  selection: string;
  activeId: string | null;
  focusNew: number; // bumps when the toolbar's Comment button is pressed
  onAdd(thread: Thread): void; // the editor marks the selected text with the thread id
  onChange(threads: Thread[]): void;
  onDelete(id: string): void;
  onPick(id: string): void; // show the commented text in the doc
  onClose(): void;
}) {
  const [showResolved, setShowResolved] = useState(false);
  const open = p.threads.filter((t) => !t.resolved);
  const done = p.threads.filter((t) => t.resolved);
  const msg = (text: string): CommentMsg => ({ id: cid(), author: p.me.name, color: p.me.color, text: text.trim(), at: Date.now(), mentions: findMentions(text, p.people) });
  const update = (id: string, f: (t: Thread) => Thread) => p.onChange(p.threads.map((t) => (t.id === id ? f(t) : t)));

  return (
    <aside className="commentspanel">
      <header>
        <MessageSquarePlus className="icon" />Comments<span className="muted">{open.length ? ` · ${open.length} open` : ''}</span>
        <span className="grow" />
        <button className="iconbtn" title="Close comments" onClick={p.onClose}><X className="icon" /></button>
      </header>
      <div className="cm-scroll">
        <Composer key={p.focusNew} autoFocus={p.focusNew > 0} people={p.people}
          placeholder={p.selection ? `Comment on “${p.selection.slice(0, 40)}${p.selection.length > 40 ? '…' : ''}”` : 'Comment on the whole doc… (@ to mention someone)'}
          onSend={(text) => p.onAdd({ id: cid(), quote: p.selection.slice(0, 300), created: Date.now(), msgs: [msg(text)] })} />
        {!p.threads.length && <div className="muted cm-empty">No comments yet. Select some text and press <b>Comment</b>, or write one above about the whole doc.</div>}
        {open.map((t) => (
          <ThreadView key={t.id} t={t} active={p.activeId === t.id} people={p.people} onPick={() => p.onPick(t.id)}
            onReply={(text) => update(t.id, (x) => ({ ...x, msgs: [...x.msgs, msg(text)] }))}
            onResolve={() => update(t.id, (x) => ({ ...x, resolved: true }))}
            onDelete={() => p.onDelete(t.id)} />
        ))}
        {done.length > 0 && (
          <button className="cm-resolvedbtn" onClick={() => setShowResolved((v) => !v)}>{showResolved ? 'Hide' : 'Show'} {done.length} resolved</button>
        )}
        {showResolved && done.map((t) => (
          <ThreadView key={t.id} t={t} active={p.activeId === t.id} people={p.people} resolved onPick={() => p.onPick(t.id)}
            onReply={(text) => update(t.id, (x) => ({ ...x, resolved: false, msgs: [...x.msgs, msg(text)] }))}
            onResolve={() => update(t.id, (x) => ({ ...x, resolved: false }))}
            onDelete={() => p.onDelete(t.id)} />
        ))}
      </div>
    </aside>
  );
}

function ThreadView({ t, active, resolved, people, onPick, onReply, onResolve, onDelete }: {
  t: Thread; active: boolean; resolved?: boolean; people: string[];
  onPick(): void; onReply(text: string): void; onResolve(): void; onDelete(): void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (active) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [active]);
  return (
    <div ref={ref} className={`cm-thread${active ? ' active' : ''}${resolved ? ' resolved' : ''}`} onClick={onPick}>
      {t.quote ? <div className="cm-quote">“{t.quote}”</div> : <div className="cm-quote whole">Whole doc</div>}
      {t.msgs.map((m) => (
        <div className="cm-msg" key={m.id}>
          <div className="cm-who"><span className="cm-dot" style={{ background: m.color }} />{m.author}<span className="muted"> · {timeAgo(m.at)}</span></div>
          <div className="cm-text">{renderMentions(m.text, m.mentions)}</div>
        </div>
      ))}
      <div className="cm-actions" onClick={(e) => e.stopPropagation()}>
        <Composer small people={people} placeholder="Reply…" onSend={onReply} />
        <button className="iconbtn" title={resolved ? 'Reopen' : 'Resolve (done)'} onClick={onResolve}>{resolved ? <RotateCcw className="icon" /> : <Check className="icon" />}</button>
        <button className="iconbtn" title="Delete this thread" onClick={onDelete}><Trash2 className="icon" /></button>
      </div>
    </div>
  );
}

function renderMentions(text: string, mentions: string[]) {
  if (!mentions.length) return text;
  const re = new RegExp(`(@(?:${mentions.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')}))`, 'gi');
  return text.split(re).map((part, i) => (re.test(part) && part.startsWith('@') ? <span key={i} className="cm-at">{part}</span> : part));
}

/** Text box with @mention suggestions. Enter sends, Shift+Enter makes a new line. */
function Composer({ placeholder, people, onSend, small, autoFocus }: { placeholder: string; people: string[]; onSend(text: string): void; small?: boolean; autoFocus?: boolean }) {
  const [text, setText] = useState('');
  const [at, setAt] = useState<{ q: string; start: number } | null>(null);
  const [pick, setPick] = useState(0);
  const box = useRef<HTMLTextAreaElement>(null);
  const hits = useMemo(() => (at ? people.filter((n) => n.toLowerCase().startsWith(at.q.toLowerCase())).slice(0, 6) : []), [at, people]);
  const send = () => { if (text.trim()) { onSend(text); setText(''); setAt(null); } };
  const choose = (name: string) => {
    if (!at) return;
    const next = `${text.slice(0, at.start)}@${name} ${text.slice(at.start + 1 + at.q.length)}`;
    setText(next);
    setAt(null);
    setTimeout(() => { box.current?.focus(); const pos = at.start + name.length + 2; box.current?.setSelectionRange(pos, pos); }, 0);
  };
  return (
    <div className={`cm-composer${small ? ' small' : ''}`}>
      <textarea ref={box} rows={small ? 1 : 2} value={text} placeholder={placeholder} autoFocus={autoFocus}
        onChange={(e) => {
          const v = e.target.value;
          setText(v);
          const caret = e.target.selectionStart ?? v.length;
          const m = /(^|\s)@([^\s@]*)$/.exec(v.slice(0, caret));
          setAt(m ? { q: m[2], start: caret - m[2].length - 1 } : null);
          setPick(0);
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (at && hits.length) {
            if (e.key === 'ArrowDown') { e.preventDefault(); setPick((i) => (i + 1) % hits.length); return; }
            if (e.key === 'ArrowUp') { e.preventDefault(); setPick((i) => (i - 1 + hits.length) % hits.length); return; }
            if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); choose(hits[pick]); return; }
            if (e.key === 'Escape') { setAt(null); return; }
          }
          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
        }} />
      <button className="iconbtn" title="Mention someone" onMouseDown={(e) => e.preventDefault()}
        onClick={() => { const pos = text.length; setText(`${text}${text && !text.endsWith(' ') ? ' ' : ''}@`); setAt({ q: '', start: pos + (text && !text.endsWith(' ') ? 1 : 0) }); box.current?.focus(); }}>
        <AtSign className="icon" />
      </button>
      <button className="iconbtn" title="Send (Enter)" disabled={!text.trim()} onClick={send}>{small ? <CornerDownRight className="icon" /> : <Send className="icon" />}</button>
      {at && hits.length > 0 && (
        <div className="cm-suggest">
          {hits.map((n, i) => <button key={n} className={i === pick ? 'on' : ''} onMouseDown={(e) => { e.preventDefault(); choose(n); }}>@{n}</button>)}
        </div>
      )}
      {at && !hits.length && people.length === 0 && <div className="cm-suggest muted">Add your team in Settings &gt; Sharing to @mention them.</div>}
    </div>
  );
}
