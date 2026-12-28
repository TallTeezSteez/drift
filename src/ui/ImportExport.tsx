import { useRef, useState } from 'react';
import { Download, FileDown, FolderInput, Upload, X } from 'lucide-react';
import { FORMATS, type FormatId } from '../lib/formats';
import { isMac } from '../lib/platform';
import { importFiles, exportZip, type ImportReport, type InFile } from '../lib/importer';
import { saveCopy } from '../lib/system';

const SOURCES = [
  { name: 'Obsidian vault or any folder', how: 'Pick the folder. Notes, subfolders, tags and properties come across as they are.' },
  { name: 'Notion', how: 'In Notion: Settings > Export > Markdown & CSV. Pick the .zip here.' },
  { name: 'Evernote', how: 'In Evernote: select notes > Export > .enex. Pick the .enex here.' },
  { name: 'Google Keep', how: 'takeout.google.com > Keep. Unzip it and pick the Keep folder.' },
  { name: 'Apple Notes', how: 'Use the free "Exporter" app on the Mac to save notes as Markdown, then pick that folder.' },
  { name: 'OneNote', how: 'In OneNote (the desktop app): File > Export > Page or Section > Single File Web Page (.mht). Pick the .mht files here: each becomes a page, pictures included.' },
  { name: 'Word, web pages, text files', how: 'Pick .docx, .html, .md or .txt files.' },
];

export function ImportDialog({ folders, defaultInto, onDone, onClose }: {
  folders: string[]; defaultInto: string; onDone(rep: ImportReport): void; onClose(): void;
}) {
  const [into, setInto] = useState(defaultInto);
  const [busy, setBusy] = useState('');
  const filesIn = useRef<HTMLInputElement>(null);
  const folderIn = useRef<HTMLInputElement>(null);

  async function run(list: FileList | null) {
    if (!list?.length) return;
    setBusy(`Reading ${list.length} ${list.length === 1 ? 'file' : 'files'}…`);
    const files: InFile[] = [];
    for (const f of [...list]) files.push({ rel: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name, data: new Uint8Array(await f.arrayBuffer()) });
    setBusy('Bringing them into Drift…');
    const rep = await importFiles(files.filter((f) => !f.rel.split('/').some((p) => p.startsWith('.'))), into);
    setBusy('');
    onDone(rep);
    onClose();
  }

  return (
    <div className="scrim" onMouseDown={onClose}>
      <div className="dialog" style={{ width: 620 }} onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <header><Upload className="icon" />Import notes<span className="grow" /><button className="iconbtn" onClick={onClose}><X className="icon" /></button></header>
        <div className="bodypad">
          <div className="field"><label>Put them in</label>
            <select value={into} onChange={(e) => setInto(e.target.value)}>{folders.map((f) => <option key={f}>{f}</option>)}</select></div>
          <div style={{ display: 'flex', gap: 10, margin: '14px 0' }}>
            <button className="btn primary" disabled={!!busy} onClick={() => folderIn.current?.click()}><FolderInput className="icon" />Import a folder…</button>
            <button className="btn" disabled={!!busy} onClick={() => filesIn.current?.click()}><Upload className="icon" />Import files…</button>
            {busy && <span className="muted" style={{ alignSelf: 'center' }}>{busy}</span>}
          </div>
          <input ref={filesIn} type="file" multiple hidden accept=".md,.markdown,.txt,.html,.htm,.mht,.mhtml,.docx,.ddoc,.enex,.zip,.json,.png,.jpg,.jpeg,.gif,.webp,.pdf" onChange={(e) => void run(e.target.files)} />
          <input ref={folderIn} type="file" hidden {...({ webkitdirectory: '', directory: '' } as any)} onChange={(e) => void run(e.target.files)} />
          <div className="sources">
            {SOURCES.map((s) => <div key={s.name}><b>{s.name}</b><span className="muted">{s.how}</span></div>)}
          </div>
          <p className="muted" style={{ marginBottom: 0 }}>Nothing is replaced: if a name is taken, the import gets "2" on the end.</p>
        </div>
      </div>
    </div>
  );
}

export function ExportDialog({ current, folders, onExportCurrent, onClose }: {
  current: { title: string; kind: 'md' | 'txt' | 'ddoc' } | null; folders: string[];
  onExportCurrent(format: FormatId): void; onClose(): void;
}) {
  const [folder, setFolder] = useState('');
  const [word, setWord] = useState(true);
  const [busy, setBusy] = useState('');
  async function zipAll() {
    setBusy('Packing…');
    const data = await exportZip(folder, word, (n, t) => setBusy(`Packing ${n} of ${t}…`));
    const where = await saveCopy(`Drift ${folder ? folder.split('/').pop() + ' ' : ''}export ${new Date().toISOString().slice(0, 10)}.zip`, 'zip', data, 'application/zip');
    setBusy(where ? `Saved: ${where.split(/[\\/]/).pop()}` : '');
  }
  const fmt = (f: FormatId, label: string, hint: string) => (
    <button key={f} className="exportopt" onClick={() => { onExportCurrent(f); onClose(); }}><FileDown className="icon" /><b>{label}</b><span className="muted">{hint}</span></button>
  );
  return (
    <div className="scrim" onMouseDown={onClose}>
      <div className="dialog" style={{ width: 620 }} onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <header><Download className="icon" />Export<span className="grow" /><button className="iconbtn" onClick={onClose}><X className="icon" /></button></header>
        <div className="bodypad">
          {current && (
            <>
              <h4 className="sechead">Save this {current.kind === 'ddoc' ? 'doc' : 'note'} as… ({current.title})</h4>
              <div className="exportgrid">
                {FORMATS.map((x) => fmt(x.id, x.label, x.id === 'pdf' ? (isMac ? 'Print box > PDF > Save as PDF' : 'Print box > Microsoft Print to PDF') : x.hint))}
              </div>
            </>
          )}
          <h4 className="sechead">Everything (or one folder) as a .zip</h4>
          <div className="field"><label>What</label>
            <select value={folder} onChange={(e) => setFolder(e.target.value)}><option value="">All notes, docs and files</option>{folders.map((f) => <option key={f}>{f}</option>)}</select></div>
          <div className="field"><label>Add a Word copy of every doc</label>
            <label className="toggle"><input type="checkbox" checked={word} onChange={(e) => setWord(e.target.checked)} /><span /></label></div>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 12 }}>
            <button className="btn primary" disabled={busy.startsWith('Packing')} onClick={() => void zipAll()}><Download className="icon" />Save .zip…</button>
            <span className="muted">{busy}</span>
          </div>
          <p className="muted" style={{ marginBottom: 0 }}>The .zip opens in Obsidian (unzip and open as a vault), Notion (Import &gt; Markdown) and most note apps.</p>
        </div>
      </div>
    </div>
  );
}
