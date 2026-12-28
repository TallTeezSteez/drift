// Version history (lazy): the list of older copies of a page, a read-only look at one, and Restore / Copy text /
// Open as a new page. Also Settings > Editor > Version history (the three settings + "Pages that are gone").
// The copies themselves: src/lib/history.ts + src-tauri/src/history.rs.
import { useEffect, useMemo, useState } from 'react';
import { History as HistoryIcon, X, RotateCcw, Copy, FilePlus2 } from 'lucide-react';
import { fs, freeName, dirName, baseName, stem, type Version } from '../lib/fs';
import { countWords } from '../lib/md';
import { setSettings, useSettings } from '../lib/settings';
import { ago, everyMinutes, keepDays, nameTime, versionFileName, EVERY_CHOICES, KEEP_CHOICES } from '../lib/historyRules';
import { list, read, gone } from '../lib/history';
import { confirmBox, toast } from './store';

const when = (v: Version) => nameTime(v.name) ?? new Date(v.modified);
const dayTime = (d: Date) => d.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
/** Words are only counted for copies this size or smaller (bigger ones show their size). */
const WORDS_UP_TO = 300_000;

export default function HistoryDialog({ path, shared, canRestore, plain, onRestore, onOpenFile, onClose }: {
  path: string;
  /** Notes, text files and docs. Whiteboards, forms, databases and diagrams: Open as a new page only. */
  canRestore: boolean;
  /** Shared live: the text comes from the room, so Restore is off. */
  shared: boolean;
  /** Plain text of a saved copy (a doc's words, a note without its front matter). */
  plain(raw: string): string;
  onRestore(raw: string): Promise<void>;
  onOpenFile(path: string): void;
  onClose(): void;
}) {
  const s = useSettings();
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void list(path).then((l) => { if (!live) return; setVersions(l); setPick(l[0]?.name ?? null); }).catch(() => live && setVersions([]));
    return () => { live = false; };
  }, [path]);
  // Read the copies one by one in the background (word counts in the list; the picked one first).
  useEffect(() => {
    if (!versions) return;
    let live = true;
    void (async () => {
      const order = [...versions].sort((a, b) => (a.name === pick ? -1 : b.name === pick ? 1 : 0));
      for (const v of order) {
        if (!live) return;
        if (texts[v.name] !== undefined || (v.size > WORDS_UP_TO && v.name !== pick)) continue;
        const raw = await read(path, v.name).catch(() => '');
        if (live) setTexts((t) => ({ ...t, [v.name]: raw }));
      }
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versions, pick, path]);

  const words = useMemo(() => {
    const out: Record<string, number> = {};
    for (const [k, raw] of Object.entries(texts)) out[k] = countWords(plain(raw));
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texts]);
  const cur = versions?.find((v) => v.name === pick) ?? null;
  const raw = pick ? texts[pick] : undefined;
  const shown = useMemo(() => (raw === undefined ? '' : plain(raw)), [raw, plain]);

  const restore = async () => {
    if (!cur || raw === undefined || shared || !canRestore) return;
    const ok = await confirmBox('Restore this version?', `The page goes back to how it was ${dayTime(when(cur))}. Its text right now is kept in Version history first, so you can undo this.`, 'Restore');
    if (!ok) return;
    setBusy(true);
    try { await onRestore(raw); toast(`Restored the version from ${dayTime(when(cur))}.`); onClose(); }
    catch (e) { toast(String((e as Error).message ?? e)); }
    setBusy(false);
  };
  const copyText = async () => {
    try { await navigator.clipboard.writeText(shown); toast('Copied the text of that version.'); } catch { toast("Couldn't copy."); }
  };
  const openNew = async () => {
    if (!cur || raw === undefined) return;
    try {
      const to = await freeName(dirName(path), versionFileName(path, when(cur)));
      await fs.writeText(to, raw);
      onOpenFile(to);
    } catch (e) { toast(`Couldn't make the page: ${String((e as Error).message ?? e)}`); }
  };

  return (
    <div className="scrim" onMouseDown={onClose}>
      <div className="dialog histdlg" role="dialog" aria-label="Version history" onMouseDown={(e) => e.stopPropagation()}>
        <header><HistoryIcon className="icon" />Version history<span className="muted histname">{stem(path).replace(/\.drawio$/i, '')}</span>
          <span className="grow" /><button className="iconbtn" title="Close" onClick={onClose}><X className="icon" /></button></header>
        <div className="histcols">
          <div className="histlist" role="listbox" aria-label="Versions">
            {versions === null ? <p className="muted histempty">Looking…</p> : !versions.length ? (
              <p className="muted histempty">No older copies yet. Drift keeps one the first time you change a page after starting, then one every {everyMinutes(s.historyEvery)} minute{everyMinutes(s.historyEvery) === 1 ? '' : 's'} while you edit.</p>
            ) : versions.map((v) => (
              <button key={v.name} role="option" aria-selected={v.name === pick} className={`histrow${v.name === pick ? ' on' : ''}`} onClick={() => setPick(v.name)}>
                <span className="histwhen">{dayTime(when(v))}</span>
                <span className="histsub">{ago(v.modified)} · {words[v.name] !== undefined ? `${words[v.name].toLocaleString()} words` : v.size > WORDS_UP_TO ? `${Math.round(v.size / 1024).toLocaleString()} kB` : '…'}</span>
              </button>
            ))}
          </div>
          <div className="histview">
            <div className="histbar">
              <button className="btn primary small" disabled={!cur || raw === undefined || shared || !canRestore || busy} onClick={() => void restore()}
                title={shared ? 'This page is shared live: its text comes from the shared room, so it can\'t be restored here. Open as a new page instead.' : 'Put this version back (the text right now is kept as a version first)'}>
                <RotateCcw className="icon" />Restore</button>
              <button className="btn small" disabled={raw === undefined} onClick={() => void copyText()}><Copy className="icon" />Copy text</button>
              <button className="btn small" disabled={raw === undefined} onClick={() => void openNew()}><FilePlus2 className="icon" />Open as a new page</button>
            </div>
            {!canRestore && <p className="muted histnote">Restore works on notes, text files and docs. For this kind of page, open the version as a new page.</p>}
            {shared && <p className="muted histnote">Shared live: Restore is off because this page's text comes from the shared room. Copy the text or open it as a new page.</p>}
            {cur ? (raw === undefined ? <p className="muted histnote">Opening…</p> : <pre className="histtext" tabIndex={0}>{shown || '(empty)'}</pre>) : null}
          </div>
        </div>
        <footer className="muted histfoot">Copies live in .drift/history inside your notes folder and stay on this device (they don't sync). Kept {keepDays(s.historyKeep)} days, the newest always stays.</footer>
      </div>
    </div>
  );
}

/** Settings > Editor > Version history. */
export function HistorySettings({ onOpenFile }: { onOpenFile?(path: string): void }) {
  const s = useSettings();
  const on = s.historyOn !== false;
  const [lost, setLost] = useState<string[] | null>(null);
  const bringBack = async (page: string) => {
    try {
      const v = (await list(page))[0];
      if (!v) return toast('No copy of that page is left.');
      const to = await freeName(dirName(page), baseName(page));
      await fs.writeText(to, await read(page, v.name));
      toast(`Brought back ${stem(to)} (the version from ${dayTime(when(v))}).`);
      onOpenFile?.(to);
    } catch (e) { toast(`Couldn't bring it back: ${String((e as Error).message ?? e)}`); }
  };
  return (
    <>
      <div className="field"><label>Version history<div className="hint">Drift keeps older copies of each page while you edit, so you can look back or restore one
        (History button on the page, View &gt; Version history). Copies live in .drift/history inside your notes folder and stay on this device.</div></label>
        <label className="toggle"><input type="checkbox" checked={on} onChange={(e) => setSettings({ historyOn: e.target.checked })} /><span /></label></div>
      {on && (
        <>
          <div className="field"><label>Version history: a copy every</label>
            <select value={everyMinutes(s.historyEvery)} onChange={(e) => setSettings({ historyEvery: Number(e.target.value) })}>
              {EVERY_CHOICES.map((n) => <option key={n} value={n}>{n} minute{n === 1 ? '' : 's'}</option>)}</select></div>
          <div className="field"><label>Version history: keep copies for<div className="hint">Older ones are removed once a day; the newest copy of a page always stays.</div></label>
            <select value={keepDays(s.historyKeep)} onChange={(e) => setSettings({ historyKeep: Number(e.target.value) })}>
              {KEEP_CHOICES.map((n) => <option key={n} value={n}>{n} days</option>)}</select></div>
        </>
      )}
      <div className="field"><label>Pages that are gone<div className="hint">Deleted pages that still have copies. Bring one back as a page.</div></label>
        {lost === null && <button className="btn small" onClick={() => void gone().then(setLost).catch(() => setLost([]))}>Show</button>}</div>
      {lost && (
        <div className="histgone">
          {lost.length ? lost.map((p) => (
            <div key={p} className="histgonerow">
              <span className="histgonename" title={p}>{stem(p)}<span className="muted"> {dirName(p)}</span></span>
              <button className="btn small" onClick={() => void bringBack(p)}><FilePlus2 className="icon" />Open as a new page</button>
            </div>
          )) : <p className="muted">None. Every page with copies is still there.</p>}
        </div>
      )}
    </>
  );
}
