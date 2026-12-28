// Read aloud: what is being read, where it is, and the two voices that can read it.
//  - Kokoro (the natural voice): runs in kokoroWorker.ts once it's downloaded (Settings > Editor > Read aloud). One sentence
//    plays while the next one is made, so it starts talking after the first sentence is ready.
//  - The computer's own voice (speechSynthesis), until then, in the browser preview, or if Kokoro can't start. Only voices
//    that run on this computer (`localService`), so the words never go to an online voice service.
// Loaded only when something is read (App.tsx imports it dynamically); the player bar (Player.tsx) watches `subscribe`.
import { getSettings, setSettings } from '../lib/settings';
import { isTauri } from '../lib/fs';
import { sentences, speakable, sentenceAt, type Sentence, type Speakable } from './textParts';
import { DEFAULT_VOICE, KOKORO_VOICES, voiceFile, voiceStatus } from './api';
import type { FromWorker, ToWorker } from './kokoroWorker';

export interface ReadState {
  status: 'idle' | 'loading' | 'playing' | 'paused';
  engine: 'kokoro' | 'system' | null;
  /** Why the computer's voice is reading: not downloaded, Kokoro didn't start, or the browser preview. */
  why: 'missing' | 'failed' | 'browser' | null;
  device: 'webgpu' | 'wasm' | null;
  index: number;
  count: number;
  /** What is being read, in words ("Plan", "Picked text"), and the page it came from. */
  label: string;
  path: string | null;
  whole: boolean;
  error: string | null;
}
const IDLE: ReadState = { status: 'idle', engine: null, why: null, device: null, index: 0, count: 0, label: '', path: null, whole: false, error: null };
let state: ReadState = IDLE;
const subs = new Set<() => void>();
const set = (p: Partial<ReadState>) => {
  state = { ...state, ...p };
  try { job?.follow?.show(state.status === 'idle' ? -1 : state.index); } catch { /* the mark is only a help */ }
  subs.forEach((f) => f());
};
let job: Job | null = null;
/** Lets go of the job's follow-along mark. */
function unfollow() { try { job?.follow?.done(); } catch { /* gone already */ } }
export const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const getState = () => state;
export const active = () => state.status !== 'idle';

export const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];
const rate = () => Math.min(2, Math.max(0.75, Number(getSettings().readRate) || 1));
const kokoroVoice = () => { const v = getSettings().readVoice; return KOKORO_VOICES.some((x) => x.id === v) ? v! : DEFAULT_VOICE; };

/**
 * Follow-along (follow.ts): marks sentence `i` in the editor the words came from while it is read, and lets a click there jump.
 * `show(-1)` / `done()` = nothing marked. It must never throw: the page may have changed or closed meanwhile.
 */
export interface Follower { show(i: number): void; done(): void }
/** What is read: plain text, its sentences (places in that text), and where it came from (`sp` maps them back). */
interface Job { text: string; list: Sentence[]; sp: Speakable | null; label: string; path: string | null; whole: boolean; follow: Follower | null }
/** Bumped by every stop, jump or change, so a step still under way from before knows to quit. */
let token = 0;

// ---------------------------------------------------------------------------------------------------- the natural voice

let worker: Worker | null = null;
let ready: Promise<'webgpu' | 'wasm'> | null = null;
let kokoroBroken: string | null = null;
let ids = 0, epoch = 0, idleTimer = 0;
const waits = new Map<number, { ok(a: { data: Float32Array; rate: number }): void; no(e: Error): void }>();
const post = (m: ToWorker, move?: Transferable[]) => worker?.postMessage(m, move ?? []);

function startWorker(): Promise<'webgpu' | 'wasm'> {
  if (ready) return ready;
  ready = new Promise((ok, no) => {
    const w = new Worker(new URL('./kokoroWorker.ts', import.meta.url), { type: 'module' });
    worker = w;
    w.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      if (m.type === 'file') {
        voiceFile(m.name).then((data) => post({ type: 'file', id: m.id, data }, [data]))
          .catch((err) => post({ type: 'file', id: m.id, error: String((err as Error)?.message ?? err) }));
      } else if (m.type === 'ready') ok(m.device);
      else if (m.type === 'failed') { no(new Error(m.message)); stopWorker(); }
      else if (m.type === 'audio') { waits.get(m.id)?.ok({ data: m.data, rate: m.rate }); waits.delete(m.id); }
      else if (m.type === 'error') { waits.get(m.id)?.no(new Error(m.message)); waits.delete(m.id); }
    };
    w.onerror = (e) => { no(new Error(e.message || 'The voice stopped.')); stopWorker(); };
    post({ type: 'init', gpu: getSettings().readGpu === true });
  });
  return ready;
}
function stopWorker() {
  worker?.terminate();
  worker = null; ready = null;
  for (const w of waits.values()) w.no(new Error('dropped'));
  waits.clear();
}
/** The voice takes memory while loaded: it's let go two minutes after reading stops. */
function idleLater() { clearTimeout(idleTimer); idleTimer = window.setTimeout(() => { if (!active()) stopWorker(); }, 120_000); }

function gen(text: string): Promise<{ data: Float32Array; rate: number }> {
  const id = ++ids;
  return new Promise((ok, no) => { waits.set(id, { ok, no }); post({ type: 'gen', id, epoch, text, voice: kokoroVoice(), speed: rate() }); });
}
/** Made sentences, by their number in the job. */
let made = new Map<number, Promise<{ data: Float32Array; rate: number }>>();
function dropMade() { epoch++; post({ type: 'epoch', n: epoch }); for (const p of made.values()) p.catch(() => undefined); made = new Map(); }
function audioFor(i: number) {
  if (!job || i >= job.list.length) return null;
  let p = made.get(i);
  if (!p) { p = gen(job.list[i].text); p.catch(() => undefined); made.set(i, p); }
  return p;
}

let ctx: AudioContext | null = null;
let playing: AudioBufferSourceNode | null = null;
function playPcm(data: Float32Array, sampleRate: number): Promise<void> {
  ctx ??= new AudioContext();
  const buf = ctx.createBuffer(1, data.length, sampleRate);
  buf.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  playing = src;
  return new Promise((done) => { src.onended = () => { if (playing === src) playing = null; done(); }; src.start(); });
}
function hush() { const p = playing; playing = null; try { p?.stop(); } catch { /* already done */ } }

let opened: (() => void) | null = null;
/** Waits while paused. */
const gate = () => (state.status === 'paused' ? new Promise<void>((go) => { opened = go; }) : Promise.resolve());

async function runKokoro(tok: number, from: number) {
  try {
    set({ device: await startWorker() });
  } catch (e) {
    kokoroBroken = String((e as Error)?.message ?? e);
    if (tok !== token) return;
    set({ engine: 'system', why: 'failed', error: "The natural voice didn't start, so the computer's voice is reading." });
    return runSystem(tok, from);
  }
  let misses = 0;
  for (let i = from; job && i < job.list.length; i++) {
    if (tok !== token) return;
    set({ index: i });
    const now = audioFor(i)!;
    audioFor(i + 1); // the next one is made while this one plays
    let a: { data: Float32Array; rate: number };
    try { a = await now; } catch (e) {
      if (tok !== token) return;
      if (++misses >= 3) { set({ engine: 'system', why: 'failed', error: `The natural voice stopped: ${(e as Error).message}` }); return runSystem(tok, i); }
      continue; // skip a sentence it couldn't say
    }
    misses = 0;
    await gate();
    if (tok !== token) return;
    if (state.status === 'loading') set({ status: 'playing' });
    if (ctx?.state === 'suspended') await ctx.resume();
    await playPcm(a.data, a.rate);
    made.delete(i);
  }
  if (tok === token) stop();
}

// ---------------------------------------------------------------------------------------------- the computer's own voice

const synth = () => (typeof speechSynthesis !== 'undefined' ? speechSynthesis : null);
/** Voices that run on this computer (never an online one: the words would leave the computer). */
export async function systemVoices(): Promise<SpeechSynthesisVoice[]> {
  const s = synth();
  if (!s) return [];
  let list = s.getVoices();
  if (!list.length) {
    await new Promise<void>((done) => { const t = setTimeout(done, 1200); s.addEventListener('voiceschanged', () => { clearTimeout(t); done(); }, { once: true }); });
    list = s.getVoices();
  }
  const local = list.filter((v) => v.localService);
  const lang = (navigator.language || 'en').slice(0, 2).toLowerCase();
  return local.sort((a, b) => +b.lang.toLowerCase().startsWith(lang) - +a.lang.toLowerCase().startsWith(lang) || +b.default - +a.default || a.name.localeCompare(b.name));
}
let sysList: SpeechSynthesisVoice[] = [];
/** Chrome forgets an utterance that nothing holds on to, and then its end never comes. */
let speaking: SpeechSynthesisUtterance | null = null;

async function runSystem(tok: number, from: number) {
  const s = synth();
  sysList = await systemVoices();
  if (tok !== token) return;
  if (!s || !sysList.length) { set({ status: 'idle', error: 'This computer has no voice to read with. Get the natural voice in Settings > Editor > Read aloud.' }); unfollow(); job = null; return; }
  s.cancel();
  const say = (i: number) => {
    if (tok !== token || !job) return;
    if (i >= job.list.length) return stop();
    set({ index: i, status: state.status === 'paused' ? 'paused' : 'playing' });
    const u = new SpeechSynthesisUtterance(job.list[i].text);
    const want = getSettings().readSysVoice;
    const v = sysList.find((x) => x.name === want) ?? sysList[0];
    u.voice = v; u.lang = v.lang; u.rate = rate();
    u.onend = () => { if (tok === token && speaking === u) say(i + 1); };
    u.onerror = (e) => { if (tok === token && speaking === u && e.error !== 'interrupted' && e.error !== 'canceled') say(i + 1); };
    speaking = u;
    s.speak(u);
    if (state.status === 'paused') s.pause();
  };
  say(from);
}

// --------------------------------------------------------------------------------------------------------- the controls

async function begin(from: number) {
  const tok = ++token;
  hush(); synth()?.cancel(); speaking = null; dropMade();
  if (state.engine === 'kokoro') return runKokoro(tok, from);
  return runSystem(tok, from);
}

async function pickEngine(): Promise<Pick<ReadState, 'engine' | 'why'>> {
  if (!isTauri) return { engine: 'system', why: 'browser' };
  if (!(await voiceStatus()).installed) return { engine: 'system', why: 'missing' };
  if (kokoroBroken) return { engine: 'system', why: 'failed' };
  return { engine: 'kokoro', why: null };
}

/**
 * Reads plain text from `start` (a place in that text). `list` = its sentences (from `sentences`) when the caller has them,
 * `sp` = how the text maps back to the page (step 2). This is the one door every way of reading goes through.
 */
export async function speak(o: { text: string; list?: Sentence[]; sp?: Speakable | null; start?: number; label: string; path?: string | null; whole?: boolean; follow?: Follower | null }) {
  const list = o.list ?? sentences(o.text);
  if (!list.length) { stop(); set({ error: 'There are no words to read here.' }); return; }
  unfollow();
  token++; hush(); synth()?.cancel(); speaking = null; // whatever was reading stops while the new one gets ready
  job = { text: o.text, list, sp: o.sp ?? null, label: o.label, path: o.path ?? null, whole: !!o.whole, follow: o.follow ?? null };
  clearTimeout(idleTimer);
  const from = o.start ? sentenceAt(list, o.start) : 0;
  set({ ...IDLE, status: 'loading', index: from, count: list.length, label: o.label, path: job.path, whole: job.whole, ...(await pickEngine()) });
  return begin(from);
}

/** Reads a page (.md without its symbols, .txt as it is) or picked text from it. */
export function read(o: { src: string; kind: 'md' | 'txt'; picked?: boolean; label: string; path: string }) {
  const sp = speakable(o.src, o.kind, { frontMatter: !o.picked });
  return speak({ text: sp.text, sp, label: o.label, path: o.path, whole: !o.picked });
}

export function pause() {
  if (state.status !== 'playing' && state.status !== 'loading') return;
  set({ status: 'paused' });
  if (state.engine === 'kokoro') void ctx?.suspend(); else synth()?.pause();
}
export function resume() {
  if (state.status !== 'paused') return;
  set({ status: playing || state.engine === 'system' ? 'playing' : 'loading' });
  if (state.engine === 'kokoro') { void ctx?.resume(); opened?.(); opened = null; return; }
  const s = synth();
  s?.resume();
  // Some voices can't pick up where they paused: say the sentence again.
  setTimeout(() => { if (state.status === 'playing' && state.engine === 'system' && !s?.speaking) void begin(state.index); }, 250);
}
export const toggle = () => (state.status === 'paused' ? resume() : pause());
export function jump(by: number) { if (job && active()) jumpTo(state.index + by); }
/** Reads on from sentence i (a click on a sentence in the page, or Back / Forward). */
export function jumpTo(n: number) {
  if (!job || !active()) return;
  const i = Math.min(job.list.length - 1, Math.max(0, n));
  if (state.status === 'paused') { opened?.(); opened = null; }
  set({ index: i, status: state.engine === 'kokoro' ? 'loading' : 'playing' });
  void ctx?.resume();
  void begin(i);
}
export function stop() {
  token++;
  hush(); synth()?.cancel(); speaking = null; dropMade();
  opened?.(); opened = null;
  unfollow();
  job = null;
  set({ ...IDLE, error: null });
  idleLater();
}
/** New speed or voice: the sentence being read starts again with it. */
function again() {
  if (!active()) return;
  const paused = state.status === 'paused';
  if (paused) { opened?.(); opened = null; }
  set({ status: state.engine === 'kokoro' ? 'loading' : 'playing' });
  void ctx?.resume();
  void begin(state.index).then(() => undefined);
  if (paused) pause();
}
export function setRate(r: number) { setSettings({ readRate: r }); again(); }
export function setVoice(v: string) { setSettings(state.engine === 'kokoro' ? { readVoice: v } : { readSysVoice: v }); again(); }
/** After Get the voice / Remove in Settings: the next read picks the voice again. */
export function voiceChanged() { kokoroBroken = null; void voiceStatus(true); if (!active()) stopWorker(); }
