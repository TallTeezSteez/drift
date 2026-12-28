/// <reference lib="webworker" />
// Read aloud: the Kokoro voice runs here, off the main thread, so typing never waits for it.
// The model never goes online: every file it needs is asked of the page (which reads it from Drift's app data through
// voice.rs), transformers.js has remote models off, onnxruntime's engine comes from the app (`ORT_WASM`), and this
// worker's fetch refuses any address that isn't the app's own.
// Words become sounds with Drift's own English phonemizer (phonemize.ts, MIT, from HeadTTS + the CMU dictionary);
// no eSpeak and no GPL code. The model is driven directly through transformers.js, the way kokoro-js does it.
import { gunzipSync } from 'fflate';
import type { PreTrainedTokenizer, StyleTextToSpeech2Model } from '@huggingface/transformers';
import { English } from './phonemize';
import dictUrl from './en-us.txt.gz?url';

export type ToWorker =
  | { type: 'init'; gpu: boolean }
  | { type: 'gen'; id: number; epoch: number; text: string; voice: string; speed: number }
  /** Everything asked before this epoch is no longer wanted (skipped, stopped, voice or speed changed). */
  | { type: 'epoch'; n: number }
  | { type: 'file'; id: number; data?: ArrayBuffer; error?: string };
export type FromWorker =
  | { type: 'ready'; device: 'webgpu' | 'wasm' }
  | { type: 'failed'; message: string }
  | { type: 'audio'; id: number; data: Float32Array; rate: number }
  | { type: 'error'; id: number; message: string }
  | { type: 'file'; id: number; name: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;
const REPO = 'onnx-community/Kokoro-82M-v1.0-ONNX';
/** The files transformers.js may ask for, as named in voice.rs. */
const MODEL_FILES = ['config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model_quantized.onnx'];
/** onnxruntime-web's engine, shipped in the app (Vite copies it into dist/assets once); transformers.js would take it from a CDN. */
const ORT_WASM = new URL('../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm', import.meta.url).href;
const RATE = 24000;
/** Kokoro's voice files hold one 256-number style per length of input, up to 510 tokens. */
const STYLE = 256;

// Nothing in here may reach the internet: only the app's own files (onnxruntime's .wasm / .mjs) can be fetched.
const ownFetch = scope.fetch.bind(scope);
scope.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  let u: URL;
  try { u = new URL(href, scope.location.href); } catch { return Promise.reject(new TypeError('Bad address')); }
  if (u.protocol + '//' + u.host !== new URL(scope.location.href).protocol + '//' + new URL(scope.location.href).host) return Promise.reject(new TypeError('The voice works offline only.'));
  return ownFetch(input, init);
}) as typeof fetch;

const send = (m: FromWorker, move?: Transferable[]) => scope.postMessage(m, move ?? []);

let asks = 0;
const asked = new Map<number, { ok(b: ArrayBuffer): void; no(e: Error): void }>();
function ask(name: string): Promise<ArrayBuffer> {
  const id = ++asks;
  return new Promise((ok, no) => { asked.set(id, { ok, no }); send({ type: 'file', id, name }); });
}
/** "…/onnx-community/Kokoro-82M-v1.0-ONNX/(resolve/<rev>/)onnx/model_quantized.onnx" → "onnx/model_quantized.onnx". */
function fileOf(key: string): string | null {
  const k = String(key);
  return MODEL_FILES.find((f) => k.endsWith(`/${f}`)) ?? null;
}

const voices = new Map<string, Float32Array>();
async function voiceData(id: string): Promise<Float32Array> {
  if (!/^[a-z]{2}_[a-z]+$/.test(id)) throw new Error('Not a voice.');
  let v = voices.get(id);
  if (!v) { v = new Float32Array(await ask(`voices/${id}.bin`)); voices.set(id, v); }
  return v;
}

interface Voice { model: StyleTextToSpeech2Model; tokenizer: PreTrainedTokenizer; tf: typeof import('@huggingface/transformers') }
let tts: Voice | null = null;
let english: Promise<English> | null = null;

/** The pronouncing dictionary, shipped with the app (gzipped; a server may already have unpacked it). */
function words(): Promise<English> {
  english ??= (async () => {
    const r = await fetch(new URL(dictUrl, scope.location.href));
    if (!r.ok) throw new Error("Couldn't load the word list.");
    let bytes = new Uint8Array(await r.arrayBuffer());
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = gunzipSync(bytes);
    return new English(new TextDecoder().decode(bytes));
  })();
  english.catch(() => { english = null; });
  return english;
}

async function load(device: 'webgpu' | 'wasm'): Promise<Voice> {
  const tf = await import('@huggingface/transformers');
  const env = tf.env;
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.localModelPath = '/__drift-voice-none__/'; // never used: every file comes from customCache below
  env.useBrowserCache = false;
  env.useFSCache = false;
  env.useCustomCache = true;
  env.customCache = {
    async match(key: string) {
      const f = fileOf(key);
      if (!f) return undefined;
      const data = await ask(f);
      return new Response(data, { status: 200, headers: { 'content-length': String(data.byteLength), 'content-type': 'application/octet-stream' } });
    },
    async put() { /* the files already live in Drift's app data */ },
  };
  const wasm = env.backends.onnx.wasm!;
  wasm.wasmPaths = { wasm: ORT_WASM };
  wasm.proxy = false;
  const [model, tokenizer] = await Promise.all([
    tf.StyleTextToSpeech2Model.from_pretrained(REPO, { dtype: 'q8', device }),
    tf.AutoTokenizer.from_pretrained(REPO),
    words(),
  ]);
  return { model: model as StyleTextToSpeech2Model, tokenizer, tf };
}

/** One sentence to sound: words to phonemes (phonemize.ts), phonemes to tokens, then the model with the voice's style. */
async function say(v: Voice, text: string, voice: string, speed: number): Promise<Float32Array> {
  const phonemes = (await words()).phonemize(text);
  if (!phonemes) return new Float32Array(RATE / 10); // nothing to say: a tenth of a second of quiet
  const { input_ids } = v.tokenizer(phonemes, { truncation: true }) as { input_ids: InstanceType<typeof v.tf.Tensor> };
  const n = input_ids.dims.at(-1) ?? 0;
  const at = STYLE * Math.min(Math.max(n - 2, 0), 509);
  const style = (await voiceData(voice)).slice(at, at + STYLE);
  const { waveform } = await (v.model as unknown as (x: Record<string, unknown>) => Promise<{ waveform: { data: Float32Array } }>)({
    input_ids, style: new v.tf.Tensor('float32', style, [1, STYLE]), speed: new v.tf.Tensor('float32', [speed], [1]),
  });
  return waveform.data;
}

/** A short test line: the graphics card path is only kept when it really makes sound. */
async function sounds(v: Voice): Promise<boolean> {
  const d = await say(v, 'Hello.', 'af_heart', 1);
  if (!d?.length) return false;
  let peak = 0;
  for (let i = 0; i < d.length; i++) { const x = d[i]; if (!Number.isFinite(x)) return false; peak = Math.max(peak, Math.abs(x)); }
  return peak > 0.01;
}

async function gpuWorks(): Promise<boolean> {
  try { const gpu = (navigator as unknown as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu; return !!gpu && !!(await gpu.requestAdapter()); } catch { return false; }
}

async function init(wantGpu: boolean) {
  try {
    if (wantGpu && await gpuWorks()) {
      try {
        const t = await load('webgpu');
        if (await sounds(t)) { tts = t; return send({ type: 'ready', device: 'webgpu' }); }
        await (t.model as unknown as { dispose?(): Promise<void> }).dispose?.();
      } catch { /* the graphics card didn't take it: the processor does it below */ }
    }
    tts = await load('wasm');
    send({ type: 'ready', device: 'wasm' });
  } catch (e) {
    send({ type: 'failed', message: String((e as Error)?.message ?? e) });
  }
}

// One sentence at a time, in order: the page plays one while the next is made.
let chain: Promise<void> = Promise.resolve();
let epoch = 0;
scope.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  if (m.type === 'file') {
    const w = asked.get(m.id);
    asked.delete(m.id);
    if (w) { if (m.data) w.ok(m.data); else w.no(new Error(m.error ?? 'Missing voice file.')); }
  } else if (m.type === 'epoch') {
    epoch = Math.max(epoch, m.n);
  } else if (m.type === 'init') {
    void init(m.gpu);
  } else if (m.type === 'gen') {
    chain = chain.then(async () => {
      if (m.epoch < epoch) return send({ type: 'error', id: m.id, message: 'dropped' });
      try {
        if (!tts) throw new Error('The voice isn’t loaded.');
        const data = await say(tts, m.text, m.voice, m.speed);
        send({ type: 'audio', id: m.id, data, rate: RATE }, [data.buffer]);
      } catch (err) {
        send({ type: 'error', id: m.id, message: String((err as Error)?.message ?? err) });
      }
    });
  }
};
