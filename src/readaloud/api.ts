// Read aloud: talks to src-tauri/src/voice.rs (download the Kokoro voice once, then hand its files to the voice worker).
import { invoke, Channel } from '@tauri-apps/api/core';
import { isTauri } from '../lib/fs';

export interface VoiceStatus { installed: boolean; version: string | null; sizeMb: number | null }
export type Progress =
  | { kind: 'download'; file: string; index: number; count: number; done: number; total: number | null; all: number }
  | { kind: 'done'; version: string };

/** The natural voices Drift downloads (the same list as FILES in voice.rs). */
export const KOKORO_VOICES: { id: string; name: string }[] = [
  { id: 'af_heart', name: 'Heart (American woman)' },
  { id: 'af_bella', name: 'Bella (American woman)' },
  { id: 'am_michael', name: 'Michael (American man)' },
  { id: 'am_fenrir', name: 'Fenrir (American man)' },
];
export const DEFAULT_VOICE = 'af_heart';
/** About how much the download is, for the Settings text. */
export const DOWNLOAD_MB = 95;

let known: Promise<VoiceStatus> | null = null;
export function voiceStatus(fresh = false): Promise<VoiceStatus> {
  if (!isTauri) return Promise.resolve({ installed: false, version: null, sizeMb: null });
  if (fresh || !known) known = invoke<VoiceStatus>('voice_status').catch(() => ({ installed: false, version: null, sizeMb: null }));
  return known;
}

export async function installVoice(onProgress: (p: Progress) => void): Promise<string> {
  if (!isTauri) throw new Error('The natural voice downloads in the Drift app, not the browser preview.');
  const ch = new Channel<Progress>();
  ch.onmessage = onProgress;
  try { return await invoke<string>('voice_install', { onEvent: ch }); } finally { known = null; }
}

export async function removeVoice(): Promise<void> {
  if (isTauri) await invoke('voice_remove');
  known = null;
}

/** One of the voice's files, by its name in voice.rs's list. */
export async function voiceFile(name: string): Promise<ArrayBuffer> {
  const r = await invoke<ArrayBuffer | number[]>('voice_file', { name });
  return r instanceof ArrayBuffer ? r : new Uint8Array(r).buffer;
}
