// The read-only file views a library tab can hold: the Word exact view (`::lib:word:<path>`) and the PDF viewer (`::lib:pdf:<path>`).
// Picking one here, in its own small chunk, keeps the wiring out of the startup bundle. Files opened from outside Drift (File > Open,
// File Explorer) are `outside/<n>/<name>`; their bytes (and where they are) wait in `outside` while Drift runs.
import { lazy } from 'react';
import { fs } from '../lib/fs';

const DocxView = lazy(() => import('./DocxView'));
const PdfTab = lazy(() => import('./PdfView'));

export type Outside = Map<string, { data: Uint8Array; path: string | null }>;

export default function FileView({ path, outside, onOpenLink, onEditCopy, toast }: {
  path: string;
  outside: Outside;
  onOpenLink(url: string): void;
  /** Word view's "Edit a copy" (gets the notes path or `outside/<n>/<name>`). */
  onEditCopy(key: string): void;
  toast(text: string): void;
}) {
  const pdf = path.startsWith('::lib:pdf:');
  const k = path.slice(pdf ? 10 : 11);
  if (pdf) return <PdfTab tab={k} outside={outside} onOpenLink={onOpenLink} toast={toast} />;
  return (
    <DocxView name={k.split('/').pop() ?? k}
      load={async () => (k.startsWith('outside/') ? outside.get(k.slice(8))?.data ?? null : fs.readBytes(k))}
      onEditCopy={() => onEditCopy(k)} onOpenLink={onOpenLink} />
  );
}
