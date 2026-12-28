// The Changes panel beside a doc: every suggested edit waiting (docSuggest.ts), with Accept / Reject for each one or all of them.
// Loaded with the doc editor only.
import { Check, CheckCheck, FilePenLine, X } from 'lucide-react';
import type { Suggestion } from '../editors/docSuggest';

const when = (at: number) => {
  if (!at) return '';
  const d = new Date(at), now = new Date();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return d.toDateString() === now.toDateString() ? time : `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`;
};
const short = (t: string) => (t.length > 120 ? `${t.slice(0, 120)}…` : t);

export function ChangesPanel(p: {
  list: Suggestion[];
  suggesting: boolean;
  activeId: string | null;
  onSuggesting(on: boolean): void;
  onPick(s: Suggestion): void;
  onAccept(id: string): void;
  onReject(id: string): void;
  onAll(accept: boolean): void;
  onClose(): void;
}) {
  // An edit typed over words is two rows with one id (the new words and the struck ones): show them as one card.
  const cards: Suggestion[][] = [];
  for (const s of p.list) {
    const last = cards[cards.length - 1];
    if (last && last[0].id === s.id) last.push(s);
    else cards.push([s]);
  }
  return (
    <aside className="commentspanel changespanel">
      <header>
        <FilePenLine className="icon" />Changes<span className="muted">{cards.length ? ` · ${cards.length}` : ''}</span>
        <span className="grow" />
        <button className="iconbtn" title="Close changes" onClick={p.onClose}><X className="icon" /></button>
      </header>
      <div className="cm-scroll">
        <label className="ch-switch" title="While this is on, what you type and delete becomes a suggestion for someone to accept">
          <span><b>Suggest changes</b><span className="muted"> · new words underlined, deleted ones struck through</span></span>
          <span className="toggle"><input type="checkbox" checked={p.suggesting} onChange={(ev) => p.onSuggesting(ev.target.checked)} /><span /></span>
        </label>
        {cards.length > 0 && (
          <div className="ch-all">
            <button className="btn small" onClick={() => p.onAll(true)}><CheckCheck className="icon" />Accept all</button>
            <button className="btn small" onClick={() => p.onAll(false)}><X className="icon" />Reject all</button>
          </div>
        )}
        {!cards.length && <div className="muted cm-empty">No changes waiting. Turn on <b>Suggest changes</b> and edit: someone can then accept or reject each change here.</div>}
        {cards.map((c) => {
          const s = c[0];
          const add = c.find((x) => x.kind === 'add'), cut = c.find((x) => x.kind === 'cut');
          return (
            <div key={s.id + s.from} className={`cm-thread ch-card${p.activeId === s.id ? ' active' : ''}`} onClick={() => p.onPick(s)}>
              <div className="cm-who"><span className="cm-dot" style={{ background: s.color }} />{s.by}<span className="muted ch-when">{when(s.at)}</span></div>
              <div className="ch-what">
                {add && cut ? <>Changed <del>{short(cut.text)}</del> to <ins>{short(add.text)}</ins></>
                  : add ? <>Added <ins>{short(add.text)}</ins></>
                  : <>Removed <del>{short(cut!.text)}</del></>}
              </div>
              <div className="ch-btns">
                <button className="btn small" onClick={(ev) => { ev.stopPropagation(); p.onAccept(s.id); }}><Check className="icon" />Accept</button>
                <button className="btn small" onClick={(ev) => { ev.stopPropagation(); p.onReject(s.id); }}><X className="icon" />Reject</button>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
