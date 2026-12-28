// Settings > Grammar: the on/off switch, dialect, formality, which kinds of checks run, the personal dictionary and
// the rules that were turned off with "Ignore rule".
import { useEffect, useState, useSyncExternalStore } from 'react';
import { setSettings, useSettings } from '../lib/settings';
import { toast } from '../ui/store';
import { PACKS } from './packs';
import { addWords, getUser, loadUser, onUserChange, removeWord, restoreRule, setPack, setSkipped } from './user';
import './grammar.css';

const CATS: [string, string][] = [['correctness', 'Correctness (spelling, grammar, punctuation)'], ['clarity', 'Clarity (wordy, passive, long sentences)'],
  ['engagement', 'Engagement (clichés, hedges, repeats)'], ['delivery', 'Delivery (inclusive language, apologizing, tone)']];
/** Plain names for the rules, for the "turned off" list. */
const RULE_NAMES: Record<string, string> = {
  CAP_SENTENCE: 'Capital at the start of a sentence', CAP_I: 'Capital “I”', CAP_PROPER_NOUN: 'Capitals for days, months, languages',
  PUNCT_DOUBLE_SPACE: 'Extra spaces', PUNCT_SPACE_BEFORE: 'Space before punctuation', PUNCT_MISSING_SPACE: 'Missing space', PUNCT_REPEATED: 'Repeated !! or ??',
  PUNCT_DOUBLE_PERIOD: 'Double period', PUNCT_UNMATCHED: 'Unmatched brackets', SPELL_MISSPELLED: 'Spelling', SPELL_CONTRACTION: 'Missing apostrophes',
  SPELL_DIALECT: 'US / UK spelling', GRAM_REPEATED_WORD: 'Repeated words', GRAM_A_AN: 'a / an', GRAM_SUBJECT_VERB: 'Subject and verb agreement',
  GRAM_NUMBER_OF: '“A number of”', GRAM_THERE_IS: 'There is / there are', GRAM_HOMOPHONE: 'Sound-alike words (their / there)', GRAM_PHRASE: 'Common wrong phrases',
  GRAM_DOUBLE_COMPARATIVE: 'Double comparatives', GRAM_PLURAL_APOSTROPHE: 'Plural with an apostrophe', GRAM_ITS_APOSTROPHE: "its'", GRAM_CONFUSED_WORD: 'everyday / every day',
  GRAM_COMMA_SPLICE: 'Comma splices', GRAM_RUN_ON: 'Run-on sentences', CLAR_WORDY: 'Wordy phrases', CLAR_JARGON: 'Jargon', CLAR_PASSIVE: 'Passive voice',
  CLAR_NOMINALIZATION: 'Noun-heavy phrasing', CLAR_LONG_SENTENCE: 'Long sentences', CLAR_LONG_PARAGRAPH: 'Long paragraphs', CLAR_EXPLETIVE: '“There is…” openings',
  CLAR_ADVERB: 'Too many -ly words', CLAR_REDUNDANT: 'Redundant acronyms (ATM machine)', CLAR_DOUBLE_HEDGE: 'Double hedges', CLAR_READABILITY: 'Hard to read',
  ENG_REPEATED_START: 'Sentences starting the same way', ENG_OVERUSED: 'Overused words', ENG_CLICHE: 'Clichés', ENG_WEAK_VERBS: 'Weak verbs',
  ENG_EXCLAMATION: 'Too many exclamation marks', ENG_ALL_CAPS: 'ALL CAPS words', ENG_HEDGE: 'Hedges (I think, maybe)', ENG_SENTENCE_VARIETY: 'Same-length sentences',
  DEL_INCLUSIVE: 'Inclusive language', DEL_ABSOLUTE: 'Absolute claims (always, never)', DEL_APOLOGY: 'Over-apologizing', DEL_CONTRACTION: 'Contractions in formal writing',
  DEL_CASUAL: 'Formal words in casual writing', GRAM_VERB_FORM: 'Verb forms (didn’t went, have ran)', GRAM_PRONOUN: 'Me and him / he and I',
};

export default function GrammarSettings() {
  const s = useSettings();
  const user = useSyncExternalStore(onUserChange, getUser);
  const [word, setWord] = useState('');
  useEffect(() => { void loadUser(); }, []);
  const off = new Set(s.grammarOff ?? []);
  /** One word, or a pasted list of them. */
  const add = (text = word) => {
    if (!text.trim()) return;
    void addWords(text).then((n) => { if (n !== 1) toast(n ? `${n} words added to your dictionary.` : 'Already in your dictionary.'); });
    setWord('');
  };
  return (
    <div className="gr-set">
      <h3>Grammar</h3>
      <div className="field"><label>Check my writing<div className="hint">Spelling, grammar, clarity and tone, with underlines in notes, text files and docs. Runs on this computer; your text never leaves it. Ctrl+Alt+G opens the side panel; Ctrl+. opens the suggestion at the cursor (then Enter puts it in).</div></label>
        <label className="toggle"><input type="checkbox" checked={!!s.grammarOn} onChange={(e) => setSettings({ grammarOn: e.target.checked, grammarPanel: e.target.checked ? s.grammarPanel : false })} /><span /></label></div>
      <div className="field"><label>How much to flag<div className="hint">Light: clear mistakes only (spelling, grammar, punctuation). Standard: mistakes plus plain-writing advice. Everything: every check, including style advice like passive voice and hedges, and names the dictionary doesn't know.</div></label>
        <select value={s.grammarLevel ?? 'standard'} onChange={(e) => setSettings({ grammarLevel: e.target.value as 'light' | 'standard' | 'all' })}>
          <option value="light">Light</option><option value="standard">Standard</option><option value="all">Everything</option></select></div>
      <div className="field"><label>Fix common typos as I type<div className="hint">teh → the, dont → don't, a lone i → I, THe → The. Only slips with one right answer. Ctrl+Z right after puts your own typing back.</div></label>
        <label className="toggle"><input type="checkbox" checked={!!s.grammarAutocorrect} onChange={(e) => setSettings({ grammarAutocorrect: e.target.checked })} /><span /></label></div>
      <div className="field"><label>Deeper check (Harper)<div className="hint">Adds Harper, an open-source grammar engine with about 900 more checks (wrong verb forms, mixed-up words, missing words). It also runs only on this computer. It takes a few seconds to load and uses more memory while it is on.</div></label>
        <label className="toggle"><input type="checkbox" checked={!!s.grammarHarper} onChange={(e) => setSettings({ grammarHarper: e.target.checked })} /><span /></label></div>
      <div className="field"><label>Spelling</label>
        <select value={s.grammarDialect ?? 'en-US'} onChange={(e) => setSettings({ grammarDialect: e.target.value as 'en-US' | 'en-GB' })}>
          <option value="en-US">English (US)</option><option value="en-GB">English (UK)</option></select></div>
      <div className="field"><label>Formality<div className="hint">Formal flags contractions (don't, it's). Casual flags stiff words.</div></label>
        <select value={s.grammarFormality ?? 'neutral'} onChange={(e) => setSettings({ grammarFormality: e.target.value as 'neutral' | 'formal' | 'casual' })}>
          <option value="neutral">Neutral</option><option value="formal">Formal</option><option value="casual">Casual</option></select></div>
      <div className="field" style={{ display: 'block', padding: '10px 0' }}><label>What to check</label>
        <div className="checks" style={{ marginTop: 8 }}>
          {CATS.map(([id, label]) => (
            <label key={id}><input type="checkbox" checked={!off.has(id)}
              onChange={(e) => setSettings({ grammarOff: e.target.checked ? [...off].filter((x) => x !== id) : [...off, id] })} />{label}</label>
          ))}
        </div></div>
      <div className="field" style={{ display: 'block', padding: '10px 0' }}><label>My dictionary<div className="hint">Names, part numbers and trade words that should never be flagged. Saved in your notes folder (.drift/grammar.json), so it follows you between computers.</div></label>
        <div className="addrow">
          <input type="text" placeholder="Add a word, or paste a list" value={word} onChange={(e) => setWord(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') add(); }}
            onPaste={(e) => { const text = e.clipboardData.getData('text'); if (/[\s,;]/.test(text.trim())) { e.preventDefault(); add(text); } }} />
          <button className="btn small" onClick={() => add()}>Add</button>
        </div>
        <div className="chips">
          {!user.words.length && <span className="muted">No words yet. “Dictionary” on a spelling card adds one.</span>}
          {user.words.map((w) => <span className="chip" key={w}>{w}<button title="Remove" onClick={() => void removeWord(w)}>×</button></span>)}
        </div></div>
      {PACKS.map((p) => (
        <div className="field" key={p.id}><label>{p.name}<div className="hint">{p.hint} {p.words.length} words the spelling check then knows.</div></label>
          <label className="toggle"><input type="checkbox" checked={user.packs.includes(p.id)} onChange={(e) => void setPack(p.id, e.target.checked)} /><span /></label></div>
      ))}
      {user.skip.length > 0 && (
        <div className="field" style={{ display: 'block', padding: '10px 0' }}><label>Pages that are not checked<div className="hint">Turned off with “Don't check this page” in the Grammar panel. Click × to check one again.</div></label>
          <div className="chips">
            {user.skip.map((path) => <span className="chip" key={path} title={path}>{path.split('/').pop()}<button title="Check this page again" onClick={() => void setSkipped(path, false)}>×</button></span>)}
          </div></div>
      )}
      <div className="field" style={{ display: 'block', padding: '10px 0', borderBottom: 0 }}><label>Turned-off rules<div className="hint">Rules you turned off with “Ignore rule”. Click × to turn one back on.</div></label>
        <div className="chips">
          {!user.ignored_rules.length && <span className="muted">None.</span>}
          {user.ignored_rules.map((r) => <span className="chip" key={r} title={r}>{RULE_NAMES[r] ?? (r.startsWith('HARPER_') ? `Harper: ${r.slice(7).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()}` : r)}<button title="Turn back on" onClick={() => void restoreRule(r)}>×</button></span>)}
        </div></div>
    </div>
  );
}
