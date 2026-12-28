// A page's cover picture as an address an <img> can show. Shared by the Books shelf and the database Cards view.
// Only two kinds of cover are shown: an https: address, or a picture file inside the notes folder, written relative to the
// page (the way book pages keep theirs in `attachments`). Files are read through fs.readBytes, which the Rust side only
// allows inside the notes folder, and shown as a blob address. Nothing else (http:, data:, file:) is ever put in src.
import { useEffect, useState } from 'react';
import { dirName, fs, join } from './fs';

const covers = new Map<string, string>(); // cover path -> blob address (kept while Drift runs)

function fullOf(path: string, cover: string | null): string {
  if (!cover) return '';
  if (/^https:\/\//.test(cover)) return cover;
  let rel = cover;
  try { rel = decodeURI(cover); } catch { /* a stray % in a hand-typed name: use it as written */ }
  return join(dirName(path), rel);
}

/** `cover` = the page's cover property. Pass null while the picture isn't needed yet (off screen) and nothing is read.
 *  `onFail` is told when the file can't be read (missing, outside the notes folder). */
export function useCover(path: string, cover: string | null, onFail?: () => void): string | null {
  const full = fullOf(path, cover);
  const [url, setUrl] = useState<string | null>(() => (full.startsWith('https://') ? full : covers.get(full) || null));
  useEffect(() => {
    if (!full) return setUrl(null);
    if (full.startsWith('https://')) return setUrl(full);
    if (covers.get(full)) return setUrl(covers.get(full)!);
    let live = true;
    void fs.readBytes(full).then((b) => {
      const type = b[0] === 0x89 ? 'image/png' : 'image/jpeg';
      const u = URL.createObjectURL(new Blob([b as BlobPart], { type }));
      covers.set(full, u);
      if (live) setUrl(u);
    }).catch(() => { if (live) { setUrl(null); onFail?.(); } });
    return () => { live = false; };
  }, [full]); // onFail left out on purpose: it is a new function each render
  return url;
}

/** The same, outside React: the address now if it is ready, else null, and `then` is called once it has been read. */
export function coverNow(path: string, cover: string, then: () => void): string | null {
  const full = fullOf(path, cover);
  if (!full) return null;
  if (full.startsWith('https://')) return full;
  const got = covers.get(full);
  if (got !== undefined) return got || null;
  covers.set(full, ''); // reading: ask only once
  void fs.readBytes(full).then((b) => {
    const type = b[0] === 0x89 ? 'image/png' : b[0] === 0x47 ? 'image/gif' : b[0] === 0x52 ? 'image/webp' : 'image/jpeg';
    covers.set(full, URL.createObjectURL(new Blob([b as BlobPart], { type })));
    then();
  }).catch(() => { /* missing: the band stays empty */ });
  return null;
}
