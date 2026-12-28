// "Write only if the file is still what was read": Links panel's Link it and Merge / Split pages. Loaded only by them
// (kept out of the startup bundle). In the app: Rust `write_text_if` → `syncsafe::write_if_stamped` (its own temp file,
// synced, the stamp compared again right before the swap under one lock; `null` = only if nothing is there yet).
import { fs, isTauri } from './fs';
import { sameStamp, type Stamp } from './syncSafe';

/** 'changed' = nothing was written (the file changed, appeared, or is gone). */
export async function writeIf(path: string, text: string, expect: Stamp | null): Promise<Stamp | null | 'changed'> {
  if (isTauri) {
    const { invoke } = await import('@tauri-apps/api/core');
    try { return await invoke<Stamp | null>('write_text_if', { path, text, expect }); } catch (e) { if (String(e) === 'changed') return 'changed'; throw e; }
  }
  // Browser preview (localStorage stand-in): look, then write. Same answers as the app's.
  const now = await fs.stamp(path);
  if (expect ? !sameStamp(now, expect) : now || (await fs.exists(path))) return 'changed';
  return fs.writeStamped(path, text);
}
