/** Files opened from File Explorer ("Open with Drift" / double-click). Windows starts Drift with the file's path; Rust keeps it
 *  until the page asks (`launch_files`), and nudges with "drift-open-files" when Drift was already open. Loaded after startup. */
type Opened = { path: string | null; name: string; data: Uint8Array };

export async function watchLaunch(open: (f: Opened) => Promise<void>) {
  const { invoke } = await import('@tauri-apps/api/core');
  const { listen } = await import('@tauri-apps/api/event');
  const take = async () => {
    const files = await invoke<{ path: string; name: string; b64: string }[]>('launch_files').catch(() => []);
    for (const f of files) {
      const bin = atob(f.b64);
      const data = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
      await open({ path: f.path, name: f.name, data }).catch(() => {});
    }
  };
  await listen('drift-open-files', () => { void take(); });
  await take();
}
