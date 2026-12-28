// A picture, board, diagram or table shown inside a page (the spot is held by src/editors/cleanWrite.ts). Drawn by the app itself
// through a portal, so a table in a page is the same live table as in its own tab.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ext, fs } from '../lib/fs';
import { boardPicture } from '../views/boardPicture';
import { KindIcon, pageName } from './bits';

export interface EmbedSpot { id: number; el: HTMLElement; target: string; path: string | null }
export default function PageEmbeds({ spots, stamp, table, onOpen }: { spots: EmbedSpot[]; stamp(path: string): number; table(path: string): React.ReactNode; onOpen(path: string): void }) {
  return <>{spots.map((s) => createPortal(<One spot={s} stamp={s.path ? stamp(s.path) : 0} table={table} onOpen={onOpen} />, s.el, String(s.id)))}</>;
}
const TYPES: Record<string, string> = { svg: 'image/svg+xml', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' };
function One({ spot, stamp, table, onOpen }: { spot: EmbedSpot; stamp: number; table(path: string): React.ReactNode; onOpen(path: string): void }) {
  const { path, target } = spot;
  const x = path ? ext(path) : '';
  const drawing = x === 'excalidraw' || /\.drawio\.svg$/i.test(path ?? '');
  const [pic, setPic] = useState<React.ReactNode>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  useEffect(() => {
    if (!path || x === 'dbase') return;
    let gone = false, made = '';
    setBad(false);
    if (drawing) fs.readText(path).then((raw) => { if (!gone) setPic(boardPicture(path, raw)); }).catch(() => { if (!gone) setBad(true); });
    // As an <img> a picture can't run anything, an svg included.
    else fs.readBytes(path).then((b) => { if (gone) return; made = URL.createObjectURL(new Blob([b as BlobPart], { type: TYPES[x] ?? 'image/png' })); setUrl(made); }).catch(() => { if (!gone) setBad(true); });
    return () => { gone = true; if (made) URL.revokeObjectURL(made); };
  }, [path, x, drawing, stamp]);
  if (!path || bad) return <div className="cw-lost">Can't find {target}</div>;
  if (x === 'dbase') return (
    <div className="cw-base"><button className="cw-cap" onClick={() => onOpen(path)}><KindIcon path={path} />{pageName(path)}</button>{table(path)}</div>
  );
  if (drawing) return (
    <div className="cw-board" role="button" tabIndex={0} title="Click to open and draw" onClick={() => onOpen(path)} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(path); }}>
      <span className="cw-cap"><KindIcon path={path} />{pageName(path)}</span>{pic ?? <span className="cw-blank">Nothing drawn yet. Click to open it.</span>}
    </div>
  );
  return url ? <img className="cw-img" src={url} alt={pageName(path)} draggable={false} onError={() => setBad(true)} /> : <div className="cw-wait" />;
}
