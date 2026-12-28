// What you see of Grammar: the suggestion card next to an underline, the side panel (score, four bars, tone,
// suggestions, rewrite), and the small chip in the bottom bar. Loaded only when Grammar is turned on.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BookPlus, ChevronDown, ChevronUp, EyeOff, Loader2, Settings as SettingsIcon, SpellCheck, X } from 'lucide-react';
import { setSettings, useSettings } from '../lib/settings';
import {
  addToDictionary, applyFirst, applyFix, cleanDictation, clearRewrite, closeCard, dismiss, fixSure, focusFinding, grammarState, ignoreThisRule, isSure, menuFor,
  openAtCaret, recheckAll, reportWrong,
  resultFor, restoreDismissed, runRewrite, startGrammar, step, togglePage, useGrammar, applyRewrite, type UiFinding,
} from './controller';
import type { Category, TextEdit } from './engine';
import { watchBoxes } from './boxes';
import './grammar.css';

const LABEL: Record<Category, string> = { correctness: 'Correctness', clarity: 'Clarity', engagement: 'Engagement', delivery: 'Delivery' };
const CATS: Category[] = ['correctness', 'clarity', 'engagement', 'delivery'];
/** The rewrite styles: [id, name, what it looks for]. Rewrite works by fixed rules, so it only changes these kinds of words. */
const MODES: [string, string, string][] = [
  ['concise', 'Concise', 'cuts wordy phrases (in order to → to, due to the fact that → because) and fillers (really, very, just, basically), and splits very long sentences'],
  ['formal', 'Formal', 'spells out contractions (don’t → do not) and swaps casual words (a lot → many, get → obtain, stuff → material, kids → children)'],
  ['casual', 'Casual', 'uses contractions (do not → don’t, it is → it’s) and plainer joining words (however → but, therefore → so)'],
  ['confident', 'Confident', 'takes out hedges (I think, I believe, maybe, perhaps, sort of, it seems)'],
  ['simplify', 'Simplify', 'swaps long words for short ones (utilize → use, approximately → about, numerous → many) and cuts wordy phrases'],
  ['friendly', 'Friendly', 'softens requests (I need → I’d appreciate, can you → could you, send me → could you send me)'],
];
/** What each result is, in plain words (a style can give more than one, like Simplify's shorter and simpler-words versions). */
const ALT_NAME: Record<string, string> = { Corrected: 'Spelling and grammar fixed', Concise: 'Shorter', Formal: 'More formal', Casual: 'More casual',
  Confident: 'More confident', Simplified: 'Simpler words', Friendly: 'Friendlier' };

/** The text with the changes marked in place. Long text shows just the parts around each change. */
function Preview({ source, edits }: { source: string; edits: TextEdit[] }) {
  const sorted = [...edits].sort((a, b) => a.start - b.start);
  const out: React.ReactNode[] = [];
  const CTX = source.length > 500 ? 60 : Infinity;
  let at = 0;
  sorted.forEach((e, k) => {
    const gap = source.slice(at, e.start);
    if (gap.length > CTX * 2) out.push(k ? gap.slice(0, CTX) + ' … ' : '… ', gap.slice(-CTX));
    else out.push(gap);
    if (e.end > e.start) out.push(<del key={`d${k}`}>{source.slice(e.start, e.end)}</del>);
    if (e.text) out.push(<ins key={`i${k}`}>{e.text}</ins>);
    at = e.end;
  });
  const tail = source.slice(at);
  out.push(tail.length > CTX ? tail.slice(0, CTX) + ' …' : tail);
  return <div className="gr-preview">{out}</div>;
}
const scoreColor = (n: number) => (n >= 90 ? 'var(--green)' : n >= 75 ? 'var(--teal)' : n >= 60 ? 'var(--yellow)' : 'var(--red)');
/** Adding to the dictionary only makes sense for a word the checker didn't know or thought was shouting. */
const canLearn = (f: UiFinding) => f.rule_id.startsWith('SPELL_') || f.rule_id === 'ENG_ALL_CAPS';

/** Mounted once by the app while Grammar is on: starts the engine and shows the card. */
export default function GrammarLayer() {
  const g = useGrammar();
  const s = useSettings();
  // Also check the small text boxes (quick note, jot box, comments, forms) while one has the cursor.
  useEffect(() => { startGrammar(); return watchBoxes(); }, []);
  // Dialect, formality or the kinds of checks changed: check everything again.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    recheckAll();
  }, [s.grammarDialect, s.grammarFormality, s.grammarLevel, s.grammarHarper, (s.grammarOff ?? []).join()]);

  // Ctrl+. opens the suggestion at the cursor (not while typing in the terminal or a text box outside the editors).
  // Right-click on an underline: App.tsx asks here for the fixes to put at the top of its menu.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '.' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if ((e.target as HTMLElement | null)?.closest?.('.xterm, input, textarea, select')) return;
      e.preventDefault();
      e.stopPropagation();
      openAtCaret();
    };
    window.addEventListener('keydown', onKey, true);
    const w = window as unknown as { driftGrammarMenu?: typeof menuFor };
    w.driftGrammarMenu = menuFor;
    return () => { window.removeEventListener('keydown', onKey, true); delete w.driftGrammarMenu; };
  }, []);

  useEffect(() => {
    if (!g.card) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { closeCard(); return; }
      // Opened with Ctrl+. : Enter or Tab puts the first suggestion in.
      if (g.cardKeys && (e.key === 'Enter' || e.key === 'Tab') && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        if (applyFirst()) { e.preventDefault(); e.stopPropagation(); }
        return;
      }
      if (!e.altKey || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
      e.preventDefault();
      e.stopPropagation();
      step(e.key === 'ArrowDown' ? 1 : -1);
    };
    const onDown = (e: MouseEvent) => {
      const el = e.target as HTMLElement;
      if (!el.closest?.('.gr-card, .gr-mark, .gr-panel')) closeCard();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mousedown', onDown, true);
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('mousedown', onDown, true); };
  }, [g.card, g.cardKeys]);

  const f = g.card ? g.findings.find((x) => x.id === g.card) : null;
  return f ? <Card key={f.id} f={f} /> : null;
}

function Card({ f }: { f: UiFinding }) {
  const g = useGrammar();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      const r = grammarState().active?.rect(f.id);
      const el = ref.current;
      if (!el) return;
      // The browser preview sizes the app with CSS zoom (the desktop app zooms the whole window instead), and then
      // the editor reports places in screen pixels while the card is placed in zoomed ones.
      const z = parseFloat(document.documentElement.style.zoom || '1') || 1;
      const vw = window.innerWidth / z, vh = window.innerHeight / z;
      if (!r) { setPos({ left: Math.max(12, vw / 2 - 170), top: 120 }); return; }
      const w = el.offsetWidth, h = el.offsetHeight;
      let left = Math.min(r.left / z, vw - w - 12);
      if (left < 12) left = 12;
      let top = r.bottom / z + 8;
      if (top + h > vh - 12) top = Math.max(12, r.top / z - h - 8);
      setPos({ left, top });
    };
    place();
    let frame = 0;
    const later = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(place); };
    window.addEventListener('scroll', later, true);
    window.addEventListener('resize', later);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', later, true); window.removeEventListener('resize', later); };
  }, [f.id]);

  const marked = g.findings.filter((x) => !x.tags.includes('document'));
  const at = marked.findIndex((x) => x.id === f.id);
  const fixes = f.replacements.slice(0, 3);
  return (
    <div ref={ref} className={`gr-card gr-${f.category}`} role="dialog" aria-live="polite" style={pos ? pos : { left: 0, top: 0, visibility: 'hidden' }}
      onMouseDown={(e) => e.preventDefault()}>
      <div className="gr-card-head">
        <span className="gr-badge">{LABEL[f.category]}</span>
        <span className="gr-card-title">{f.title || 'Suggestion'}</span>
        {f.tags.includes('harper') && <span className="gr-local" title="Found by Harper, the deeper check (Settings > Grammar)">Harper</span>}
        <button className="iconbtn" title="Close (Esc)" onClick={closeCard}><X className="icon" /></button>
      </div>
      <div className="gr-card-body">{f.message}</div>
      {f.explanation && <div className="gr-card-note">{f.explanation}</div>}
      {fixes.length > 0 && (
        <div className="gr-fixes">
          {fixes.map((r, i) => <button key={i} className="gr-fix" title={(r ? `Change to “${r}”` : 'Take these words out') + (i === 0 && g.cardKeys ? ' (Enter)' : '')} onClick={() => applyFix(f.id, r)}>{r || 'Remove'}</button>)}
        </div>
      )}
      <div className="gr-card-actions">
        <button title="Previous (Alt+↑)" onClick={() => step(-1)}><ChevronUp className="icon" /></button>
        <span>{at >= 0 ? at + 1 : 1} / {Math.max(1, marked.length)}</span>
        <button title="Next (Alt+↓)" onClick={() => step(1)}><ChevronDown className="icon" /></button>
        <span className="grow" />
        {canLearn(f) && <button title="Add this word to your dictionary so it is never flagged again" onClick={() => addToDictionary(f.id)}><BookPlus className="icon" /> Dictionary</button>}
        <button title="Stop checking for this everywhere (bring it back in Settings > Grammar)" onClick={() => ignoreThisRule(f.id)}><EyeOff className="icon" /> Ignore rule</button>
        <button title="This suggestion is wrong: hide it and note it in .drift/grammar-feedback.md so the rule can be fixed. Nothing is sent anywhere." onClick={() => reportWrong(f.id)}>Wrong?</button>
        <button title="Hide this one suggestion. It stays hidden on this page until those words change." onClick={() => dismiss(f.id)}>Dismiss</button>
      </div>
    </div>
  );
}

export function GrammarPanel({ onSettings }: { onSettings(): void }) {
  const g = useGrammar();
  const [showAll, setShowAll] = useState(false);
  const r = g.result;
  const stats = r?.stats;
  const total = g.findings.length;
  const shown = showAll ? g.findings : g.findings.slice(0, 14);
  const sure = g.findings.filter(isSure).length;
  const rw = g.rewrite;
  return (
    <aside className="gr-panel">
      <header>
        <SpellCheck className="icon" style={{ color: 'var(--accent)' }} />Grammar
        <span className="gr-local" title="Everything is checked on this computer. Your text never leaves it.">on this computer</span>
        {g.harper === 'ready' && <span className="gr-local" title="The deeper check (Harper) is on. It also runs on this computer.">+ Harper</span>}
        {g.harper === 'loading' && <span className="gr-local" title="Loading the deeper check. This takes a few seconds the first time.">Harper loading…</span>}
        {g.harper === 'error' && <span className="gr-local" title="The deeper check couldn't start. Everything else in Grammar still works. Turn it off and on again in Settings > Grammar, or restart Drift.">Harper couldn't start</span>}
        <span className="grow" />
        {g.checking && <Loader2 className="icon spin" />}
        <button className="iconbtn" title="Close (Ctrl+Alt+G)" onClick={() => setSettings({ grammarPanel: false })}><X className="icon" /></button>
      </header>
      <div className="gr-scroll">
        {g.engine === 'loading' && <div className="gr-empty">Loading the dictionary…</div>}
        {g.engine === 'error' && <div className="gr-empty">Couldn't load the dictionary. Close Drift and open it again.</div>}
        {g.engine === 'ready' && !g.active && <div className="gr-empty">Open a note, a text file or a doc and Grammar checks it as you type.</div>}
        {g.engine === 'ready' && g.active && g.skipped && <div className="gr-empty">Grammar is off for this page. <button className="gr-more" onClick={togglePage}>Check this page</button></div>}
        {g.engine === 'ready' && g.active && !g.skipped && !r && <div className="gr-empty">Write a few sentences to see suggestions.</div>}
        {r && stats && (
          <>
            <section className="gr-score">
              <div className="gr-ring">
                <svg viewBox="0 0 120 120" aria-hidden="true">
                  <circle className="bg" cx="60" cy="60" r="50" />
                  <circle className="fg" cx="60" cy="60" r="50" style={{ stroke: scoreColor(stats.overall), strokeDasharray: 314, strokeDashoffset: 314 - (314 * stats.overall) / 100 }} />
                </svg>
                <div className="num">{stats.overall}</div>
              </div>
              <div className="gr-score-meta">
                <div className="gr-grade">Grade {stats.grade} · {total} {total === 1 ? 'suggestion' : 'suggestions'}</div>
                <div className="gr-sub" title={r.levels ? `School grade by five formulas. Flesch-Kincaid ${r.levels.flesch_kincaid} · Gunning fog ${r.levels.gunning_fog} · SMOG ${r.levels.smog} · Coleman-Liau ${r.levels.coleman_liau} · ARI ${r.levels.ari}. Short pages swing a lot.` : undefined}>
                  {r.readability.label} · reads at grade {r.levels ? Math.round(r.levels.average) : r.readability.grade_level}</div>
                <div className="gr-sub">{stats.words.toLocaleString()} words · {stats.sentences} sentences · {Math.max(1, Math.round(stats.reading_time_seconds / 60))} min read</div>
              </div>
            </section>
            <section className="gr-bars">
              {CATS.map((c) => (
                <div key={c} className={`gr-${c}`}>
                  <div className="gr-bar-head"><span>{LABEL[c]}</span><b>{stats.scores[c]}</b></div>
                  <div className="gr-track"><div className="gr-fill" style={{ width: `${Math.max(2, stats.scores[c])}%` }} /></div>
                </div>
              ))}
            </section>
            <section>
              <div className="gr-h">Tone</div>
              <div className="gr-chips">
                {r.tone.map((t) => <span key={t.label} className="gr-chip" title={`Why: ${t.evidence.join(', ')}`}>{t.label} {t.score}<span>{t.evidence.slice(0, 3).join(' · ')}</span></span>)}
              </div>
            </section>
          </>
        )}
        {g.engine === 'ready' && g.active && !g.skipped && (
          <section>
            <div className="gr-h"><span>Rewrite</span><span>{rw && !rw.busy ? (rw.scope === 'selection' ? 'your selection' : 'whole page') : 'selection, or whole page'}</span></div>
            {!rw && <div className="gr-hint">Pick a style to see a preview. Your text only changes when you press <b>Use this</b>.
              Rewrite follows fixed rules on this computer, so it only changes certain words and phrases (point at a style to see which).
              Select some text first to rewrite just that part.</div>}
            <div className="gr-modes">
              {MODES.map(([id, label, what]) => <button key={id} className={rw?.mode === id ? 'on' : ''} title={`${label}: ${what}.`} onMouseDown={(e) => e.preventDefault()} onClick={() => void runRewrite(id)}>{label}</button>)}
            </div>
            {rw?.busy && <div className="gr-empty" style={{ marginTop: 8 }}>Rewriting…</div>}
            {rw && !rw.busy && !rw.alternatives.length && (() => {
              const m = MODES.find((x) => x[0] === rw.mode);
              return (
                <div className="gr-alt">
                  <div className="gr-alt-head">Nothing to change<span className="grow" /><button className="gr-more" onClick={clearRewrite}>OK</button></div>
                  <div className="gr-alt-note">{m ? `${m[1]} ${m[2]}. None of those are in ${rw.scope === 'selection' ? 'your selection' : 'this page'}, so it stays as it is.` : 'Nothing matched.'}</div>
                </div>
              );
            })()}
            {rw && !rw.busy && rw.alternatives.length > 0 && rw.target && rw.alternatives.map((alt, i) => (
              <div className="gr-alt" key={alt.label}>
                <div className="gr-alt-head">{ALT_NAME[alt.label] ?? alt.label}<span className="gr-sub">{alt.diff.length} {alt.diff.length === 1 ? 'change' : 'changes'}</span></div>
                <div className="gr-alt-note">{alt.note}</div>
                <Preview source={rw.target!.text} edits={alt.edits} />
                <div className="gr-alt-actions">
                  <button className="gr-use" title="Put this into your page. Ctrl+Z undoes it." onMouseDown={(e) => e.preventDefault()} onClick={() => applyRewrite(i)}>Use this</button>
                  {i === rw.alternatives.length - 1 && <button className="gr-more" onMouseDown={(e) => e.preventDefault()} onClick={clearRewrite}>Cancel</button>}
                </div>
              </div>
            ))}
            <div style={{ marginTop: 10 }}>
              <button className="gr-more" title='Select text you dictated: spoken "period", "comma", "new paragraph" become the marks, and "um" / "uh" are dropped'
                onMouseDown={(e) => e.preventDefault()} onClick={() => void cleanDictation()}>Fix spoken punctuation</button>
            </div>
          </section>
        )}
        {r && stats && (
          <>
            <section>
              <div className="gr-h"><span>Suggestions</span><span>{total}</span></div>
              {!total && <div className="gr-empty">No suggestions. Nice work.</div>}
              {sure > 1 && <button className="gr-use" style={{ marginBottom: 8 }} title="Puts in every fix that has one right answer (typos, missing apostrophes, capitals, spacing). One Ctrl+Z undoes them all." onMouseDown={(e) => e.preventDefault()} onClick={fixSure}>Fix the {sure} sure ones</button>}
              <div className="gr-list">
                {shown.map((f) => (
                  <button key={f.id} className={`gr-item gr-${f.category}${g.card === f.id ? ' on' : ''}`} onClick={() => focusFinding(f.id)}>
                    <div className="gr-item-head"><span className="gr-dot" />{f.title || f.rule_id}</div>
                    <div className="gr-item-msg">{f.message}{f.replacements[0] ? <b> → {f.replacements[0]}</b> : null}</div>
                  </button>
                ))}
              </div>
              {total > 14 && <button className="gr-more" style={{ marginTop: 6 }} onClick={() => setShowAll((v) => !v)}>{showAll ? 'Show fewer' : `Show all ${total}`}</button>}
              {g.hidden > 0 && <div className="gr-sub" style={{ marginTop: 8 }}>{g.hidden} dismissed on this page. <button className="gr-more" onClick={restoreDismissed}>Bring back</button></div>}
            </section>
          </>
        )}
      </div>
      <div className="gr-foot">
        <span>{g.words ? `${g.words.toLocaleString()} words in the dictionary` : ''}</span>
        <span className="grow" />
        {g.active && !g.skipped && !g.active.key().startsWith('box:') && <button title="Stop checking this one page. Turn it back on here any time." onClick={togglePage}>Don't check this page</button>}
        <button onClick={onSettings}><SettingsIcon className="icon" style={{ width: 13, height: 13, verticalAlign: -2 }} /> Settings</button>
      </div>
    </aside>
  );
}

/** Bottom bar: the score and how many suggestions this file has. Click opens the side panel. */
export function GrammarChip({ path }: { path: string }) {
  useGrammar();
  const s = useSettings();
  const hit = resultFor(path);
  const title = 'Grammar: click for the score, suggestions and rewrite (Ctrl+Alt+G)';
  return (
    <button className="gr-chipbtn" title={title} onClick={() => setSettings({ grammarPanel: !s.grammarPanel })}>
      <span className="gr-dot" style={{ background: hit?.result ? scoreColor(hit.result.stats.overall) : 'var(--overlay)' }} />
      {hit?.skipped ? 'Grammar off here' : hit?.result ? `Grammar ${hit.result.stats.overall} · ${hit.count}` : 'Grammar'}
    </button>
  );
}
