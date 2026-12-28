// Desktop-only bits (window glass, updates, the quick-note hotkey). Each one quietly does nothing in a plain browser.
import { isTauri } from './fs';

export async function applyWindowGlass(on: boolean): Promise<void> {
  if (!isTauri) return;
  const { getCurrentWindow, Effect } = await import('@tauri-apps/api/window');
  const w = getCurrentWindow();
  try {
    if (on) {
      const mac = navigator.userAgent.includes('Mac');
      await w.setEffects({ effects: [mac ? Effect.UnderWindowBackground : Effect.Acrylic] });
    } else {
      await w.clearEffects();
    }
  } catch { /* older Windows: no blur, the slider still fades the panels */ }
}

export async function windowAction(action: 'min' | 'max' | 'close'): Promise<void> {
  if (!isTauri) return;
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  const w = getCurrentWindow();
  if (action === 'min') await w.minimize();
  else if (action === 'max') await w.toggleMaximize();
  else await w.close();
}

export async function showAndFocus(): Promise<void> {
  if (!isTauri) return;
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  const w = getCurrentWindow();
  await w.unminimize();
  await w.show();
  await w.setFocus();
}

/** App-wide hotkeys that work from any app: quick note (Ctrl+Alt+N). */
export async function registerHotkeys(list: { keys: string; run: () => void; noFocus?: boolean }[]): Promise<() => void> {
  if (!isTauri) return () => {};
  const gs = await import('@tauri-apps/plugin-global-shortcut');
  try { await gs.unregisterAll(); } catch { /* none */ }
  for (const h of list) {
    if (!h.keys) continue;
    try {
      await gs.register(h.keys, (e) => {
        if (e.state !== 'Pressed') return;
        if (h.noFocus) h.run(); else void showAndFocus().then(h.run);
      });
    } catch { /* another app owns that hotkey */ }
  }
  return () => void gs.unregisterAll();
}

export type UpdateResult = { kind: 'none' } | { kind: 'ready'; version: string; notes: string; install(): Promise<void> } | { kind: 'error'; message: string } | { kind: 'dev' };

/** Looks on the Test or Public channel (src-tauri/src/updates.rs); the update stays waiting there for install(). */
export async function checkForUpdates(channel: 'test' | 'public' = 'public'): Promise<UpdateResult> {
  if (!isTauri) return { kind: 'dev' };
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const update = await invoke<{ version: string; notes: string } | null>('update_check', { channel });
    if (!update) return { kind: 'none' };
    return {
      kind: 'ready',
      version: update.version,
      notes: update.notes,
      async install() {
        await invoke('update_install');
        const { relaunch } = await import('@tauri-apps/plugin-process');
        await relaunch();
      },
    };
  } catch (e) {
    return { kind: 'error', message: String((e as Error)?.message ?? e) };
  }
}

export async function appVersion(): Promise<string> {
  if (!isTauri) return '0.1.0 (preview)';
  const { getVersion } = await import('@tauri-apps/api/app');
  return getVersion();
}

export async function pickImageFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

export async function pickAnyFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

export function download(name: string, data: Uint8Array, type: string) {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function revealInFolder(path: string): Promise<void> {
  if (!isTauri) return;
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('reveal_path', { path });
}

// ---- Open / save anywhere (Notepad-style) and printing -----------------------------------------------------------
async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

function fromB64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
function toB64(data: Uint8Array): string {
  let s = '';
  for (let i = 0; i < data.length; i += 0x8000) s += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return btoa(s);
}

/** The Open box. In the desktop app the returned path is a real file anywhere on the PC. */
export async function pickOpenFile(): Promise<{ path: string | null; name: string; data: Uint8Array } | null> {
  if (isTauri) {
    const r = await tauriInvoke<{ path: string; name: string; b64: string } | null>('pick_open_file');
    return r ? { path: r.path, name: r.name, data: fromB64(r.b64) } : null;
  }
  const f = await pickAnyFile('.md,.markdown,.txt,.log,.csv,.json,.docx,.ddoc,.pdf');
  return f ? { path: null, name: f.name, data: new Uint8Array(await f.arrayBuffer()) } : null;
}

export async function readExternal(path: string): Promise<string> {
  return tauriInvoke<string>('read_external', { path });
}
export async function writeExternal(path: string, data: string | Uint8Array): Promise<void> {
  if (typeof data === 'string') return tauriInvoke('write_external', { path, data, base64: false });
  return tauriInvoke('write_external', { path, data: toB64(data), base64: true });
}

/** "Save a copy…": the Save box in the desktop app, a download in the browser preview. Returns where it went. */
export async function saveCopy(name: string, ext: string, data: Uint8Array, mime: string): Promise<string | null> {
  if (isTauri) {
    const path = await tauriInvoke<string | null>('pick_save_path', { name, ext });
    if (!path) return null;
    await writeExternal(path, data);
    return path;
  }
  download(name, data, mime);
  return name;
}

export async function printPage(): Promise<void> {
  if (isTauri) {
    try { await tauriInvoke('print_window'); return; } catch { /* fall back */ }
  }
  window.print();
}

// ---- App size (TVs vs monitors) ----------------------------------------------------------------------------------
// On a TV Windows usually runs at 200–300%, which leaves very few "screen points" and makes every app look zoomed in.
// Auto measures the screen and picks a size; Settings > Look > Screen says what kind of screen it is for a better fit.
/** The zoom Drift last applied (kept across reloads, e.g. switching harbors), so the screen can be measured at 100%. */
const lastZoom = (() => { try { return Number(sessionStorage.getItem('drift-zoom')) || 1; } catch { return 1; } })();
/** Screen size in app pixels at 100% (Windows scaling included, Drift's own zoom taken out). */
const baseWidth = typeof window !== 'undefined' ? Math.round(window.screen.width * lastZoom) : 1920;
const baseHeight = typeof window !== 'undefined' ? Math.round(window.screen.height * lastZoom) : 1080;

/** Screen types: how many app pixels should fit across the screen's long side. Bigger number = smaller everything. */
export const SCREENS: { key: string; label: string; across: number }[] = [
  { key: 'mon1080', label: '1080p monitor (24–27")', across: 2400 },
  { key: 'mon1440', label: '1440p monitor (27–32")', across: 2450 },
  { key: 'mon4k', label: '4K monitor (27–32")', across: 2450 },
  { key: 'laptop', label: 'Laptop (13–16")', across: 1750 },
  { key: 'tv1080', label: '1080p TV', across: 1600 },
  { key: 'tv4k', label: '4K TV (50" and up)', across: 1800 },
];
let screenKey: string | undefined;
export function setScreenType(key: string | undefined) { screenKey = key; }

/** Text sizes for Settings > Look > App text size and View > Text size. */
export const TEXT_SIZES: { v: number; label: string }[] = [
  { v: 0.93, label: 'Small (93%)' }, { v: 1, label: 'Normal (100%)' }, { v: 1.08, label: '108%' }, { v: 1.15, label: 'Medium (115%)' },
  { v: 1.22, label: '122%' }, { v: 1.3, label: 'Large (130%)' }, { v: 1.4, label: 'Extra large (140%)' },
];
/** Words only: every px font size in the styles is multiplied by --tx (see vite.config.ts). */
export function applyTextSize(v: number | undefined) {
  const t = Math.max(0.9, Math.min(1.6, Number(v) || 1.15));
  document.documentElement.style.setProperty('--tx', String(t));
}

export function autoScale(): number {
  // A monitor turned on its side is still the same monitor: go by its long and short sides, not width.
  const long = Math.max(baseWidth, baseHeight), short = Math.min(baseWidth, baseHeight);
  const snap = (x: number) => Math.round(x * 20) / 20;
  const scr = SCREENS.find((x) => x.key === screenKey);
  if (document.documentElement.dataset.fresh === 'on') {
    // The new look is drawn at real size: a 1440p monitor shows it at 100%, the way other apps look there.
    const tv = scr?.key.startsWith('tv');
    if (scr) return Math.max(0.6, Math.min(2.5, snap(long / (tv ? scr.across : scr.key === 'laptop' ? 1650 : scr.key === 'mon1080' ? 2130 : 2560))));
    return long < 1300 ? 0.8 : long < 1500 ? 0.85 : long < 1750 ? 0.9 : Math.max(0.9, Math.min(1.4, snap(short / 1440)));
  }
  if (scr) return Math.max(0.5, Math.min(2.5, snap(long / scr.across)));
  // No screen type picked. Small screens (laptops, TVs that Windows already blew up) stay a little under 100%.
  if (long < 1300) return 0.7;
  if (long < 1500) return 0.75;
  if (long < 1750) return 0.8;
  // Monitors: the more dots a monitor packs in, the smaller each one is, so Drift has to grow with them or everything
  // looks tiny. 1080 tall = 80% (a 27" 1080p looked zoomed in at 100%), 1440 tall = 105%, and so on.
  return Math.max(0.8, Math.min(1.3, snap(short / 1350)));
}
/** The app size in use right now (1 = 100%). Docs use it so "Fit page width" can show the page at its real size. */
let appliedScale = lastZoom;
export function appScaleNow(): number { return appliedScale; }
export async function applyAppScale(setting: 'auto' | number): Promise<number> {
  const f = setting === 'auto' ? autoScale() : setting;
  appliedScale = f;
  const remember = (z: number) => { try { sessionStorage.setItem('drift-zoom', String(z)); } catch { /* ignore */ } };
  if (isTauri) {
    try {
      const { getCurrentWebview } = await import('@tauri-apps/api/webview');
      await getCurrentWebview().setZoom(f);
      remember(f); // webview zoom shrinks screen.width after a reload; CSS zoom doesn't
      document.documentElement.style.removeProperty('zoom');
      return f;
    } catch { /* fall back to CSS */ }
  }
  remember(1);
  document.documentElement.style.setProperty('zoom', String(f));
  document.documentElement.style.setProperty('--ui-zoom', String(f));
  return f;
}
