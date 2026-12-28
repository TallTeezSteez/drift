// The middle of Grammar: keeps track of the open editors, asks the engine to check them (a moment after typing
// stops), and holds what the card and the side panel show. Editors plug in through an Adapter (cm.ts for notes and
// text files, pm.ts for docs).
import { useSyncExternalStore } from 'react';
import { getSettings } from '../lib/settings';
import { fs } from '../lib/fs';
import { toast, type MenuEntry } from '../ui/store';
import { grammarApi, startEngine, watchHarper } from './client';
import type { Alternative, Category, CheckOptions, CheckResult, Finding, TextEdit } from './engine';
import { addDismissed, addWord, clearDismissed, dismissedFor, getUser, ignoreRule, isSkipped, loadUser, onUserChange, setSkipped } from './user';
import type { HarperState } from './harper';
import type { Kind } from './worker';

export interface UiFinding extends Finding { id: string; print: string }
export interface Rect { left: number; top: number; right: number; bottom: number }
/** Text to rewrite (the selection, or the whole page) and a way to put small edits back into it. */
export interface Target { text: string; scope: 'selection' | 'page'; apply(edits: TextEdit[]): boolean }

export interface Adapter {
  /** The file this editor is showing right now. */
  key(): string;
  kind(): Kind;
  /** The text to check, plus whatever the editor needs to find its way back (passed to show). */
  snapshot(): { text: string; map?: unknown; soft?: number[] };
  /** Draws the underlines for a fresh check. */
  show(findings: UiFinding[], map?: unknown): void;
  /** Removes the underlines that are not in this list (after a fix or a dismiss). */
  prune(keep: Set<string>): void;
  /** Where a finding is now, in the editor's own positions (underlines move as you type). */
  range(id: string): { from: number; to: number } | null;
  textAt(from: number, to: number): string;
  rect(id: string): Rect | null;
  replace(from: number, to: number, text: string): void;
  /** Several replacements at once (none overlapping), as one undo step. */
  replaceMany(list: { from: number; to: number; text: string }[]): void;
  /** Where the cursor is, in the editor's own positions. */
  caret(): number;
  reveal(id: string): void;
  target(): Target;
  hasFocus(): boolean;
}

interface DocState { result: CheckResult | null; findings: UiFinding[]; hidden: number; skipped: boolean; seq: number; timer: number; checking: boolean }

export interface GrammarState {
  engine: 'off' | 'loading' | 'ready' | 'error';
  words: number;
  active: Adapter | null;
  result: CheckResult | null;
  findings: UiFinding[];
  checking: boolean;
  /** The optional deeper check (Harper): off, loading its 20 MB engine, ready, or it could not start. */
  harper: HarperState;
  /** This page is on the "don't check" list. */
  skipped: boolean;
  /** How many suggestions on this page are hidden because they were dismissed. */
  hidden: number;
  card: string | null;
  /** The card was opened from the keyboard (Ctrl+.), so Enter and Tab put the first suggestion in. */
  cardKeys: boolean;
  rewrite: { mode: string; busy: boolean; scope: 'selection' | 'page'; alternatives: Alternative[]; target: Target | null } | null;
}

const docs = new Map<Adapter, DocState>();
/** A text box (boxes.ts) is not a page: nothing about it is written to .drift/grammar.json. Its dismissals last until it closes. */
const isBox = (a: Adapter) => a.key().startsWith('box:');
const boxGone = new WeakMap<Adapter, Set<string>>();
const subs = new Set<() => void>();
let state: GrammarState = { engine: 'off', words: 0, active: null, harper: 'off', result: null, findings: [], checking: false, skipped: false, hidden: 0, card: null, cardKeys: false, rewrite: null };
let started = false;

function emit(patch: Partial<GrammarState> = {}): void {
  const a = 'active' in patch ? (patch.active as Adapter | null) : state.active;
  const d = a ? docs.get(a) : undefined;
  if ('card' in patch && !('cardKeys' in patch)) patch = { ...patch, cardKeys: false };
  state = { ...state, ...patch, result: d?.result ?? null, findings: d?.findings ?? [], checking: !!d?.checking, skipped: !!d?.skipped, hidden: d?.hidden ?? 0 };
  subs.forEach((f) => f());
}
export const useGrammar = (): GrammarState => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state);
export const grammarState = () => state;
/** The result for one open file (for the chip in the bottom bar). */
export function resultFor(key: string): { result: CheckResult | null; count: number; skipped: boolean } | null {
  for (const [a, d] of docs) if (a.key() === key && (d.result || d.skipped)) return { result: d.result, count: d.findings.length, skipped: d.skipped };
  return null;
}

/** Style advice many people find fussy. Standard leaves these out; Everything shows them. */
const PICKY = ['CLAR_PASSIVE', 'CLAR_EXPLETIVE', 'CLAR_ADVERB', 'CLAR_READABILITY', 'CLAR_JARGON', 'CLAR_NOMINALIZATION', 'ENG_HEDGE', 'ENG_SENTENCE_VARIETY',
  'ENG_WEAK_VERBS', 'ENG_REPEATED_START', 'ENG_OVERUSED', 'ENG_CLICHE', 'DEL_ABSOLUTE', 'DEL_APOLOGY'];
/** Grammar guesses that are wrong often enough to bother. Light leaves these out too. */
const UNSURE = ['GRAM_COMMA_SPLICE', 'GRAM_RUN_ON', 'GRAM_CONFUSED_WORD', 'GRAM_NUMBER_OF', 'GRAM_PLURAL_APOSTROPHE'];

/** Settings > Grammar > How much to flag: light = clear mistakes only, standard = mistakes and plain-writing advice, all = everything. */
export function checkOptions(): CheckOptions {
  const s = getSettings();
  const off = new Set(s.grammarOff ?? []);
  const level = s.grammarLevel ?? 'standard';
  const kinds = (['correctness', 'clarity', 'engagement', 'delivery'] as Category[]).filter((c) => !off.has(c) && (level !== 'light' || c === 'correctness'));
  return {
    dialect: s.grammarDialect ?? 'en-US',
    formality: s.grammarFormality ?? 'neutral',
    // "No kinds" has to stay no kinds: an empty list would mean all of them to the engine.
    categories: kinds.length ? kinds : ['none'],
    ignored_rules: level === 'light' ? UNSURE : level === 'standard' ? PICKY : [],
    max_findings: 300,
    extras: true,
    names: level !== 'all',
  };
}

/** Settings > Grammar > Deeper check (Harper). Its style advice only shows on "Everything". */
const harperAsk = () => (getSettings().grammarHarper ? { picky: (getSettings().grammarLevel ?? 'standard') === 'all' } : undefined);

/** Starts the engine and loads the personal dictionary. Safe to call more than once. */
export function startGrammar(): void {
  if (started) return;
  started = true;
  emit({ engine: 'loading' });
  // Harper finished loading in the background (or failed): show it, and check the open pages again with it.
  watchHarper((harper) => { emit({ harper }); if (harper === 'ready') recheckAll(); });
  const pushUser = async () => {
    const u = getUser();
    // Word packs (HVAC…) ride along with the personal dictionary; the list is only loaded when a pack is on.
    const pack = u.packs.length ? (await import('./packs')).packWords(u.packs) : [];
    return grammarApi.setUser([...u.words, ...pack], u.ignored_rules).then(recheckAll).catch(() => {});
  };
  Promise.all([startEngine(), loadUser()])
    .then(([info]) => { emit({ engine: 'ready', words: info.words }); onUserChange(() => void pushUser()); return pushUser(); })
    .catch(() => { started = false; emit({ engine: 'error' }); });
}

export function register(a: Adapter): void {
  docs.set(a, { result: null, findings: [], hidden: 0, skipped: false, seq: 0, timer: 0, checking: false });
  startGrammar();
  if (!state.active || a.hasFocus()) emit({ active: a, card: null });
  schedule(a, 60);
}

export function unregister(a: Adapter): void {
  const d = docs.get(a);
  if (d) window.clearTimeout(d.timer);
  docs.delete(a);
  if (state.active === a) emit({ active: [...docs.keys()].pop() ?? null, card: null, rewrite: null });
}

export function setActive(a: Adapter): void {
  if (state.active !== a && docs.has(a)) emit({ active: a, card: null, rewrite: null });
}

/** Check this editor soon (after typing stops). */
export function schedule(a: Adapter, delay = 450): void {
  const d = docs.get(a);
  if (!d) return;
  window.clearTimeout(d.timer);
  d.timer = window.setTimeout(() => void run(a), delay);
}

export function recheckAll(): void {
  for (const a of docs.keys()) schedule(a, 0);
}

const printOf = (f: Finding, text: string) => `${f.rule_id}|${text.slice(Math.max(0, f.start - 12), f.end)}|${f.replacements[0] ?? ''}`;

async function run(a: Adapter): Promise<void> {
  const d = docs.get(a);
  if (!d || state.engine === 'error') return;
  const seq = ++d.seq;
  const snap = a.snapshot();
  d.skipped = !isBox(a) && isSkipped(a.key());
  if (d.skipped || !snap.text.trim()) {
    d.result = null; d.findings = []; d.hidden = 0; d.checking = false;
    a.show([], snap.map);
    emit(state.active === a ? { card: null } : {});
    return;
  }
  d.checking = true;
  if (state.active === a) emit();
  try {
    const result = await grammarApi.check(snap.text, a.kind(), snap.soft?.length ? { ...checkOptions(), soft_starts: snap.soft } : checkOptions(), harperAsk());
    if (result.harper !== state.harper) state = { ...state, harper: result.harper };
    const now = docs.get(a);
    // Typed again, or closed, while the check ran: a newer check is already on its way.
    if (!now || now.seq !== seq || a.snapshot().text !== snap.text) return;
    d.result = result;
    const gone = isBox(a) ? boxGone.get(a) ?? new Set<string>() : new Set(dismissedFor(a.key()));
    const all = result.findings.map((f, i) => ({ ...f, id: `${seq}.${i}`, print: printOf(f, snap.text) }));
    d.findings = gone.size ? all.filter((f) => !gone.has(f.print)) : all;
    d.hidden = all.length - d.findings.length;
    d.checking = false;
    a.show(d.findings, snap.map);
    emit(state.active === a ? { card: null } : {});
  } catch {
    d.checking = false;
    if (state.active === a) emit();
  }
}

// ---------------------------------------------------------------------------------------------- the card

const find = (id: string | null) => (id ? state.findings.find((f) => f.id === id) ?? null : null);

export function openCard(a: Adapter, id: string): void {
  if (!docs.get(a)?.findings.some((f) => f.id === id)) return;
  emit({ active: a, card: id });
}
export const closeCard = () => { if (state.card) emit({ card: null }); };

/** Jump to a finding from the side panel: scroll to it and open its card. */
export function focusFinding(id: string): void {
  const a = state.active;
  if (!a || !find(id)) return;
  a.reveal(id);
  emit({ card: id });
}

export function step(delta: number): void {
  const a = state.active;
  const marked = state.findings.filter((f) => a?.range(f.id));
  if (!a || !marked.length) return;
  const i = marked.findIndex((f) => f.id === state.card);
  const next = marked[(i + delta + marked.length) % marked.length] ?? marked[0];
  a.reveal(next.id);
  emit({ card: next.id });
}

function drop(a: Adapter, keep: (f: UiFinding) => boolean): void {
  const d = docs.get(a);
  if (!d) return;
  d.findings = d.findings.filter(keep);
  a.prune(new Set(d.findings.map((f) => f.id)));
}

/** Put a suggestion in. An empty suggestion removes the words and the space they leave behind. */
export function applyFix(id: string, replacement: string): void {
  const a = state.active;
  const f = find(id);
  const r = a?.range(id);
  if (!a || !f || !r) return;
  let { from, to } = r;
  let text = replacement;
  if (!replacement) {
    const after = a.textAt(to, to + 2);
    const before = a.textAt(Math.max(0, from - 1), from);
    const opens = !before || before === '\n' || /[.!?]\s?$/.test(a.textAt(Math.max(0, from - 2), from));
    if (after.startsWith(' ') && (opens || before === ' ')) {
      to += 1;
      // The removed words opened the sentence: the next word takes the capital.
      if (opens && /^[A-Z]/.test(a.textAt(from, to)) && /[a-z]/.test(after[1] ?? '')) { text = after[1].toUpperCase(); to += 1; }
    }
  }
  a.replace(from, to, text);
  drop(a, (x) => x.id !== id);
  emit({ card: null });
  schedule(a, 40);
}

export function dismiss(id: string): void {
  const a = state.active;
  const f = find(id);
  if (!a || !f) return;
  // Remembered in .drift/grammar.json, so it stays dismissed after the page is closed (until those words change).
  if (isBox(a)) boxGone.set(a, (boxGone.get(a) ?? new Set()).add(f.print)); else void addDismissed(a.key(), f.print);
  const d = docs.get(a);
  if (d) d.hidden += 1;
  drop(a, (x) => x.id !== id);
  emit({ card: null });
}

/** Bring back everything dismissed on this page. */
export function restoreDismissed(): void {
  const a = state.active;
  if (!a) return;
  if (isBox(a)) boxGone.delete(a); else void clearDismissed(a.key());
  schedule(a, 0);
}

/** Turn Grammar off (or back on) for the page that is open. */
export function togglePage(): void {
  const a = state.active;
  if (!a || isBox(a)) return;
  const off = !isSkipped(a.key());
  void setSkipped(a.key(), off);
  toast(off ? 'Grammar is off for this page.' : 'Grammar is checking this page again.');
}

export function addToDictionary(id: string): void {
  const a = state.active;
  const r = a?.range(id);
  if (!a || !r) return;
  const word = a.textAt(r.from, r.to).trim();
  if (!word) return;
  drop(a, (x) => x.id !== id);
  emit({ card: null });
  void addWord(word).then(() => toast(`“${word}” added to your dictionary.`));
}

export function ignoreThisRule(id: string): void {
  const a = state.active;
  const f = find(id);
  if (!a || !f) return;
  drop(a, (x) => x.rule_id !== f.rule_id);
  emit({ card: null });
  void ignoreRule(f.rule_id).then(() => toast(`“${f.title}” turned off. Turn it back on in Settings > Grammar.`));
}

// ---------------------------------------------------------------------------------------------- quicker ways in

/** Ctrl+. : open the suggestion the cursor is on, or the next one after it (the first one if none follows). */
export function openAtCaret(): void {
  const a = state.active;
  if (!a) return;
  const at = a.caret();
  const placed = state.findings.map((f) => ({ f, r: a.range(f.id) })).filter((x): x is { f: UiFinding; r: { from: number; to: number } } => !!x.r).sort((x, y) => x.r.from - y.r.from);
  const pick = placed.find((x) => x.r.from <= at && at <= x.r.to) ?? placed.find((x) => x.r.from >= at) ?? placed[0];
  if (!pick) { toast('No suggestions on this page.'); return; }
  a.reveal(pick.f.id);
  emit({ card: pick.f.id, cardKeys: true });
}

/** Enter / Tab on a card opened with Ctrl+. */
export function applyFirst(): boolean {
  const f = find(state.card);
  if (!f || !f.replacements.length) return false;
  applyFix(f.id, f.replacements[0]);
  return true;
}

/** Fixes with one right answer: safe to put in all at once. */
const SURE = new Set(['SPELL_CONTRACTION', 'CAP_I', 'CAP_SENTENCE', 'CAP_PROPER_NOUN', 'PUNCT_DOUBLE_SPACE', 'PUNCT_SPACE_BEFORE', 'PUNCT_MISSING_SPACE',
  'PUNCT_REPEATED', 'PUNCT_DOUBLE_PERIOD', 'GRAM_REPEATED_WORD', 'GRAM_A_AN', 'GRAM_THERE_IS', 'GRAM_ITS_APOSTROPHE']);
export const isSure = (f: UiFinding) => f.replacements.length > 0 && !!f.replacements[0]
  && (SURE.has(f.rule_id) || (f.replacements.length === 1 && f.confidence >= 0.88 && /^(?:SPELL_MISSPELLED|SPELL_DIALECT|GRAM_HOMOPHONE|GRAM_PHRASE|GRAM_VERB_FORM|GRAM_SUBJECT_VERB|GRAM_DOUBLE_COMPARATIVE)$/.test(f.rule_id)));

/** Put in every sure fix on the page, as one undo step. */
export function fixSure(): void {
  const a = state.active;
  if (!a) return;
  const list: { id: string; from: number; to: number; text: string }[] = [];
  for (const f of state.findings.filter(isSure)) {
    const r = a.range(f.id);
    // Two findings on the same words: the first one wins, the other is checked again afterwards.
    if (r && !list.some((x) => r.from < x.to && r.to > x.from)) list.push({ id: f.id, ...r, text: f.replacements[0] });
  }
  if (!list.length) return;
  a.replaceMany(list);
  const done = new Set(list.map((x) => x.id));
  drop(a, (x) => !done.has(x.id));
  emit({ card: null });
  schedule(a, 40);
  toast(`${list.length} ${list.length === 1 ? 'fix' : 'fixes'} put in. Ctrl+Z undoes ${list.length === 1 ? 'it' : 'them'}.`);
}

export const FEEDBACK_FILE = '.drift/grammar-feedback.md';
/** "Wrong?" on a card: hide it, and note it down in the notes folder so the rule can be fixed. Nothing is sent anywhere. */
export function reportWrong(id: string): void {
  const a = state.active;
  const f = find(id);
  const r = a?.range(id);
  if (!a || !f || !r) return;
  const one = (t: string) => t.replace(/\s+/g, ' ').replace(/\|/g, '/');
  const line = `| ${new Date().toISOString().slice(0, 10)} | ${f.rule_id} | ${one(a.textAt(r.from - 40, r.from))}**${one(a.textAt(r.from, r.to))}**${one(a.textAt(r.to, r.to + 30))} | ${one(f.replacements[0] ?? '')} |\n`;
  dismiss(id);
  void (async () => {
    try {
      if (!(await fs.exists('.drift'))) await fs.mkdir('.drift');
      const head = '# Grammar: suggestions marked wrong\n\nEach line is a suggestion you marked "Wrong?". Hand this file to Claude to get the rules fixed.\n\n| Date | Rule | Words (the flagged part in bold) | It suggested |\n|---|---|---|---|\n';
      const old = (await fs.exists(FEEDBACK_FILE)) ? await fs.readText(FEEDBACK_FILE) : head;
      await fs.writeText(FEEDBACK_FILE, old + line);
      toast('Marked as wrong and hidden. Saved in .drift/grammar-feedback.md.');
    } catch { toast('Hidden. The note about it could not be saved.'); }
  })();
}

/** Right-click on an underline: the fixes go at the top of Drift's own menu. */
export function menuFor(target: EventTarget | null): MenuEntry[] {
  const id = (target as HTMLElement | null)?.closest?.('.gr-mark[data-gr]')?.getAttribute('data-gr');
  if (!id) return [];
  const owner = [...docs].find(([, d]) => d.findings.some((f) => f.id === id))?.[0];
  const f = owner && docs.get(owner)?.findings.find((x) => x.id === id);
  if (!owner || !f) return [];
  const act = (run: () => void) => () => { if (state.active !== owner) emit({ active: owner, card: null }); run(); };
  const out: MenuEntry[] = f.replacements.slice(0, 3).map((r) => ({ label: r ? `Change to “${r}”` : 'Take these words out', run: act(() => applyFix(id, r)) }));
  if (!out.length) out.push({ label: f.title || 'Suggestion', disabled: true });
  if (f.rule_id.startsWith('SPELL_') || f.rule_id === 'ENG_ALL_CAPS') out.push({ label: 'Add to dictionary', run: act(() => addToDictionary(id)) });
  out.push({ label: 'Dismiss', run: act(() => dismiss(id)) }, { label: 'More about this…', run: act(() => emit({ card: id })) }, 'sep');
  return out;
}

// ---------------------------------------------------------------------------------------------- rewrite

export async function runRewrite(mode: string): Promise<void> {
  const a = state.active;
  if (!a) return;
  const target = a.target();
  if (!target.text.trim()) { toast('Nothing to rewrite yet.'); return; }
  emit({ rewrite: { mode, busy: true, scope: target.scope, alternatives: [], target } });
  try {
    const res = await grammarApi.rewrite(target.text, a.kind(), mode, checkOptions());
    if (state.rewrite?.target !== target) return;
    emit({ rewrite: { mode, busy: false, scope: target.scope, alternatives: res.alternatives, target } });
  } catch {
    emit({ rewrite: null });
    toast("Couldn't rewrite that.");
  }
}

export function applyRewrite(index: number): void {
  const rw = state.rewrite;
  const alt = rw?.alternatives[index];
  if (!rw?.target || !alt) return;
  if (!rw.target.apply(alt.edits)) { toast('The page changed since this rewrite. Run it again.'); emit({ rewrite: null }); return; }
  toast(`${alt.label} rewrite applied. Ctrl+Z undoes it.`);
  emit({ rewrite: null });
}
export const clearRewrite = () => emit({ rewrite: null });

/** Dictated text: turns spoken "period", "comma", "new paragraph" into the marks, in the selected text. */
export async function cleanDictation(): Promise<void> {
  const target = state.active?.target();
  if (!target || target.scope !== 'selection') { toast('Select the dictated text first.'); return; }
  const out = await grammarApi.voice(target.text);
  if (out === target.text) { toast('Nothing to change.'); return; }
  if (!target.apply([{ start: 0, end: target.text.length, text: out }])) toast('The page changed. Try again.');
}
