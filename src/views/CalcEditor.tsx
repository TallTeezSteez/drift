// The box for making or changing a worked-out column in a table: a formula, a "Linked from" column, or a rollup
// (baseMore.ts does the work). It shows the answer for the first rows while typing, so a mistake shows before saving.
import { useMemo, useRef, useState } from 'react';
import { Sigma, X } from 'lucide-react';
import type { BaseConfig, BaseRow } from './BaseView';
import { cleanMore, FUNC_HELP, linkNames, ROLL_LABEL, workOut, type RollKind } from './baseMore';
import { asText } from './baseMath';

export interface CalcEdit { kind: 'formula' | 'links' | 'rollup'; name?: string }

const TITLE = { formula: 'Formula', links: 'Linked from', rollup: 'Rollup' };
const HINT = {
  formula: 'Worked out from this row\'s other columns. Examples: price * qty · if(status = "Done", "✓", "") · days(due)',
  links: 'Lists every page whose link property points at this row. Nothing is written to those pages.',
  rollup: 'Totals a column of the pages this row links to (or that link here).',
};
/** How a column is written in a formula: plain if it's one word, else in { }. */
const ref = (k: string) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(k) && !['and', 'or', 'not', 'true', 'false', 'yes', 'no', 'empty'].includes(k.toLowerCase()) ? k : `{${k}}`);

export default function CalcEditor({ edit, config, keys, calc, linkKeys, sample, all, onSave, onClose }: {
  edit: CalcEdit; config: BaseConfig; keys: string[]; calc: string[]; linkKeys: string[]; sample: BaseRow[]; all: BaseRow[];
  onSave(old: string | undefined, name: string, patch: Partial<BaseConfig>): void; onClose(): void;
}) {
  const saved = cleanMore(config);
  const [name, setName] = useState(edit.name ?? '');
  const [src, setSrc] = useState(edit.name ? saved.formulas[edit.name] ?? '' : '');
  const [from, setFrom] = useState(edit.name ? saved.backlinks[edit.name]?.from ?? '' : linkKeys[0] ?? '');
  const r0 = edit.name ? saved.rollups[edit.name] : undefined;
  const vias = [...Object.keys(saved.backlinks), ...linkKeys];
  const [via, setVia] = useState(r0?.via ?? vias[0] ?? '');
  const [prop, setProp] = useState(r0?.prop ?? '');
  const [kind, setKind] = useState<RollKind>(r0?.kind ?? 'count');
  const [help, setHelp] = useState(false);
  const box = useRef<HTMLInputElement>(null);

  const clean = name.trim();
  const taken = !!clean && clean !== edit.name && (keys.includes(clean) || calc.includes(clean));
  const bad = /[{}[\]\n]/.test(clean);
  // What it would be, worked out on the first rows with this column in place (and the ones after it left out).
  const patch: Partial<BaseConfig> = edit.kind === 'formula' ? { formulas: { [clean || 'x']: src } }
    : edit.kind === 'links' ? { backlinks: { [clean || 'x']: { from } } } : { rollups: { [clean || 'x']: { via, prop, kind } } };
  const preview = useMemo(() => {
    const k = clean || 'x';
    const tryCfg: BaseConfig = {
      ...config,
      formulas: edit.kind === 'formula' ? { ...Object.fromEntries(Object.entries(saved.formulas).filter(([f]) => f !== edit.name && f !== k)), [k]: src } : config.formulas,
      backlinks: { ...saved.backlinks, ...(edit.kind === 'links' ? { [k]: { from } } : {}) },
      rollups: { ...saved.rollups, ...(edit.kind === 'rollup' ? { [k]: { via, prop, kind } } : {}) },
    };
    const w = workOut(tryCfg, sample, all);
    return { rows: w.rows.map((r) => ({ name: r.name, v: r.props[k] })), error: w.errors[k] };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clean, src, from, via, prop, kind, sample, all]);
  const ready = !!clean && !taken && !bad && (edit.kind === 'formula' ? !!src.trim() && !preview.error : edit.kind === 'links' ? !!from : !!via && (kind === 'count' || !!prop));
  const show = (v: unknown) => (Array.isArray(v) ? v.map((x) => linkNames(x)[0] ?? x).join(', ') : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : asText(v as never)) || '—';
  const insert = (k: string) => {
    const el = box.current;
    const at = el?.selectionStart ?? src.length;
    const next = src.slice(0, at) + ref(k) + src.slice(el?.selectionEnd ?? at);
    setSrc(next);
    requestAnimationFrame(() => { el?.focus(); const p = at + ref(k).length; el?.setSelectionRange(p, p); });
  };

  return (
    <div className="calcbox" role="dialog" aria-label={`${TITLE[edit.kind]} column`} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <div className="calchead"><Sigma className="icon" /><b>{edit.name ? `Change ${TITLE[edit.kind].toLowerCase()} column` : `New ${TITLE[edit.kind].toLowerCase()} column`}</b>
        <span className="grow" /><button className="iconbtn" onClick={onClose} title="Close"><X className="icon" /></button></div>
      <p className="muted calchint">{HINT[edit.kind]}</p>
      <label className="calcrow">Name <input value={name} autoFocus={!edit.name} onChange={(e) => setName(e.target.value)} placeholder={edit.kind === 'links' ? 'Tasks' : edit.kind === 'rollup' ? 'Hours' : 'Cost'} /></label>
      {taken && <p className="calcerr">A column called "{clean}" is already here.</p>}
      {bad && <p className="calcerr">A name can't have {'{ } [ ]'} in it.</p>}

      {edit.kind === 'formula' && (<>
        <label className="calcrow">Formula <input ref={box} className="calcsrc" value={src} autoFocus={!!edit.name} spellCheck={false} data-nogrammar
          onChange={(e) => setSrc(e.target.value)} placeholder='price * qty' onKeyDown={(e) => { if (e.key === 'Enter' && ready) onSave(edit.name, clean, patch); }} /></label>
        <div className="calcchips"><span className="muted">Columns:</span>{['name', ...keys, ...calc.filter((k) => k !== edit.name)].map((k) => <button key={k} className="bpickchip" onClick={() => insert(k)}>{k}</button>)}</div>
        <button className="linkbtn calchelp" onClick={() => setHelp((v) => !v)}>{help ? 'Hide' : 'Show'} what a formula can use</button>
        {help && <div className="calcfuncs muted">
          <p>Math <code>+ - * / %</code> · join words <code>&amp;</code> · compare <code>= != &lt; &lt;= &gt; &gt;=</code> · <code>and or not</code> · text in "quotes" · a column with spaces in {'{ }'}</p>
          <p>{FUNC_HELP.map((h) => <code key={h}>{h}</code>)}</p>
        </div>}
      </>)}

      {edit.kind === 'links' && (
        <label className="calcrow">Pages whose <select value={from} onChange={(e) => setFrom(e.target.value)}>
          {!linkKeys.length && <option value="">(no link columns yet)</option>}
          {linkKeys.map((k) => <option key={k}>{k}</option>)}</select> links here</label>
      )}
      {edit.kind === 'links' && !linkKeys.length && <p className="muted calchint">Give a page a Link property first (Properties › Add › Link to a note), like <code>job: [[Smith furnace]]</code>.</p>}

      {edit.kind === 'rollup' && (<>
        <label className="calcrow">Through <select value={via} onChange={(e) => setVia(e.target.value)}>
          {!vias.length && <option value="">(no links yet)</option>}
          {vias.map((k) => <option key={k} value={k}>{saved.backlinks[k] ? `${k} (Linked from)` : k}</option>)}</select></label>
        <label className="calcrow">Do <select value={kind} onChange={(e) => setKind(e.target.value as RollKind)}>
          {(Object.keys(ROLL_LABEL) as RollKind[]).map((k) => <option key={k} value={k}>{ROLL_LABEL[k]}</option>)}</select></label>
        {kind !== 'count' && <label className="calcrow">Of their <select value={prop} onChange={(e) => setProp(e.target.value)}>
          <option value="">Pick a column</option>{keys.map((k) => <option key={k}>{k}</option>)}</select></label>}
      </>)}

      <div className="calcprev">
        <span className="muted">{preview.error && (edit.kind !== 'formula' || src.trim()) ? '' : 'Comes out as:'}</span>
        {edit.kind === 'formula' && src.trim() && preview.error
          ? <span className="calcerr">⚠ {preview.error}</span>
          : preview.rows.length ? preview.rows.map((r) => <span key={r.name} className="calcone"><span className="muted">{r.name}</span> <b>{show(r.v)}</b></span>)
            : <span className="muted">no rows to try it on yet</span>}
      </div>
      <div className="calcbtns">
        <button className="btn small" onClick={onClose}>Cancel</button>
        <button className="btn small primary" disabled={!ready} onClick={() => onSave(edit.name, clean, patch)}>{edit.name ? 'Save' : 'Add column'}</button>
      </div>
    </div>
  );
}
