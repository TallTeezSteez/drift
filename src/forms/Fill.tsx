// Filling in a form. Used inside Drift (Preview & fill) and by the shared web page (forms-web), so it must not
// import anything from the app (files, menus, settings): only the form types, logic and styles.
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, ChevronLeft, ChevronRight, Plus, Star, X } from 'lucide-react';
import { answerQuestions, asText, check, type AnswerValue, type Answers, type FormDoc, type Page, type Question, type Systems } from './types';
import { END, ending, nextPage, pageQuestions, pipe, resolve } from './logic';
import './forms.css';

const I = { size: 15, strokeWidth: 2 } as const;

/** What the app hosting the form can do with photos. No host (the web page) = photo questions say "add it in the app". */
export interface FormHost {
  addPhoto(file: File): Promise<string>; // saves it, returns the reference kept in the answer
  photoUrl(ref: string): Promise<string | undefined>; // something an <img> can show
}
export const FormHostContext = createContext<FormHost | null>(null);

export function startAnswers(doc: FormDoc): Answers {
  const a: Answers = {};
  for (const q of answerQuestions(doc)) if (q.defaultValue) a[q.id] = q.defaultValue;
  return a;
}

type Sys = { name: string; raw: Answers };

export function Filler({ doc, onSubmit, onAgain, onError, multiSystem }: {
  doc: FormDoc; onSubmit(a: Answers, systems?: Systems): Promise<void>; onAgain?(): void; onError?(msg: string): void;
  multiSystem?: boolean; // the host can save more than one system (the web page can't)
}) {
  const host = useContext(FormHostContext);
  const perSys = !!(multiSystem && doc.perSystem);
  const onePage = !!doc.onePage || perSys;
  const sysWord = doc.perSystem?.label || 'System';
  const [systems, setSystems] = useState<Sys[]>(() => [{ name: `${sysWord} 1`, raw: startAnswers(doc) }]);
  const [si, setSi] = useState(0);
  const raw = systems[Math.min(si, systems.length - 1)].raw;
  const shared = new Set(doc.perSystem?.shared ?? []);
  const setA = (fn: (x: Answers) => Answers, id?: string) => setSystems((all) => {
    const cur = fn(all[si].raw);
    return all.map((s, i) => (i === si ? { ...s, raw: cur } : id && shared.has(id) ? { ...s, raw: { ...s.raw, [id]: cur[id] } } : s));
  });
  const [trail, setTrail] = useState<string[]>([]); // pages already passed (for Back and for what gets saved)
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const r = useMemo(() => resolve(doc, raw), [doc, raw]);
  const firstId = doc.pages.find((x) => r.shownP.has(x.id))?.id;
  const [cur, setCur] = useState<string | undefined>(trail.length ? undefined : firstId);
  const pid = cur && r.shownP.has(cur) ? cur : cur ? nextAfter(cur) : firstId;
  function nextAfter(id: string) { // the page we were on got hidden: move to the next showing one
    const i = doc.pages.findIndex((x) => x.id === id);
    return doc.pages.slice(i + 1).find((x) => r.shownP.has(x.id))?.id;
  }
  const p: Page | undefined = doc.pages.find((x) => x.id === pid);
  const next = onePage ? END : p ? nextPage(doc, p, r.answers, r.shownP, r.shownQ) : END;
  const last = next === END;
  const total = onePage ? 1 : trail.length + 1 + (last ? 0 : doc.pages.slice(doc.pages.findIndex((x) => x.id === next)).filter((x) => r.shownP.has(x.id)).length);
  const pagesNow = onePage ? doc.pages.filter((x) => r.shownP.has(x.id)) : p ? [p] : [];

  const errorsFor = (rr: ReturnType<typeof resolve>, pages: Page[]) => {
    const e: Record<string, string> = {};
    for (const pg of pages) for (const q of pageQuestions(pg, rr)) {
      if (q.type === 'photo' && !host) continue; // can't add photos here, so they can't be required
      const m = check(q, rr.answers[q.id], rr.answers); if (m) e[q.id] = m;
    }
    return e;
  };
  const showErrs = (e: Record<string, string>) => {
    setErrs(e);
    if (!Object.keys(e).length) return true;
    setTimeout(() => top.current?.querySelector(`[data-q="${Object.keys(e)[0]}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 0);
    return false;
  };
  const go = (id: string | undefined, back = false) => {
    if (back) setTrail((t) => t.slice(0, -1)); else if (pid) setTrail((t) => [...t, pid]);
    setCur(id); setErrs({});
    top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  /** Only what was on the pages they went through (skipped pages and hidden questions stay out). */
  const collect = (rr: ReturnType<typeof resolve>, path: Set<string> | null): Answers => {
    const out: Answers = {};
    for (const pg of doc.pages) if (!path || path.has(pg.id)) for (const q of pageQuestions(pg, rr)) if (q.type !== 'text') out[q.id] = rr.answers[q.id] ?? null;
    return out;
  };
  const submit = async () => {
    if (perSys) { // check every system; open the first one with something missing
      for (let i = 0; i < systems.length; i++) {
        const rr = i === si ? r : resolve(doc, systems[i].raw);
        const e = errorsFor(rr, doc.pages.filter((x) => rr.shownP.has(x.id)));
        if (Object.keys(e).length) { setSi(i); showErrs(e); return; }
      }
    } else if (!showErrs(errorsFor(r, pagesNow))) return;
    const path = onePage ? null : new Set([...trail, p!.id]);
    const out = collect(r, path);
    const extra: Systems | undefined = perSys && systems.length > 1
      ? systems.slice(1).map((s) => ({ name: s.name, answers: collect(resolve(doc, s.raw), null) })) : undefined;
    const main = perSys ? collect(resolve(doc, systems[0].raw), null) : out;
    setBusy(true);
    try { await onSubmit(main, extra); setDone(ending(doc, main)); } catch (e) { onError?.(`Couldn't send: ${e instanceof Error ? e.message : e}`); } finally { setBusy(false); }
  };

  if (done !== null) return (
    <div className="formdone" ref={top}>
      <div className="formdonecheck">✓</div>
      <p>{done}</p>
      {onAgain && <button className="btn" onClick={onAgain}>Fill it in again</button>}
    </div>
  );
  if (!p && !pagesNow.length) return <div className="formempty">This form has no questions yet. Add some on the Build tab.</div>;

  const pipeT = (t: string) => pipe(t, r.answers, doc);
  const change = (q: Question, v: AnswerValue) => {
    setA((x) => ({ ...x, [q.id]: v }), q.id);
    if (errs[q.id]) setErrs((x) => { const y = { ...x }; delete y[q.id]; return y; });
  };
  const one = (q: Question, small = false) => (
    <div key={q.id} data-q={q.id} className={`formfillq formappear${small ? ' formsub-q' : ''}${errs[q.id] ? ' bad' : ''}`}>
      {q.type === 'text' ? <p className="formtextblock">{pipeT(q.label)}</p> : q.type === 'calc' ? <>
        <label className="formqlabel">{pipeT(q.label)}</label>
        <div className="formcalc">{asText(q, r.answers[q.id]) || '—'}</div>
      </> : <>
        <label className="formqlabel">{pipeT(small ? q.short ?? q.label : q.label)}{q.required && !q.either && <span className="formstar">*</span>}</label>
        {q.help && <div className="formhelp">{pipeT(q.help)}</div>}
        <Field q={q} value={raw[q.id]} onChange={(v) => change(q, v)} />
        {errs[q.id] && <div className="formerr">{errs[q.id]}</div>}
      </>}
    </div>
  );
  const items = (pg: Page) => pg.items.filter((q) => r.shownQ.has(q.id)).map((q) => q.type !== 'group' ? one(q) : (
    <div key={q.id} className="formgroup" data-q={q.id}>
      <div className="formqlabel">{pipeT(q.label)}</div>
      {!(r.copies.get(q.id) ?? []).length && <div className="formhelp">{q.countFrom ? 'Answer how many above and a card shows for each.' : 'None.'}</div>}
      {(r.copies.get(q.id) ?? []).map((c) => (
        <div key={c.k} className="formcopy">
          <div className="formcopyhead">{q.unit || 'Copy'} {c.k}</div>
          <div className="formcopygrid">{c.qs.map((x) => one(x, true))}</div>
        </div>
      ))}
    </div>
  ));
  return (
    <div ref={top}>
      {(!trail.length || onePage) && <div className="formfillhead"><h1>{doc.title}</h1>{doc.desc && <p>{pipeT(doc.desc)}</p>}</div>}
      {perSys && (
        <div className="formsystems" role="tablist">
          {systems.map((s, i) => <button key={i} role="tab" aria-selected={i === si} className={i === si ? 'on' : ''} onClick={() => { setSi(i); setErrs({}); }}>{s.name}</button>)}
          <button className="formlinkbtn" onClick={() => {
            const base: Answers = startAnswers(doc);
            for (const id of shared) if (systems[0].raw[id] !== undefined) base[id] = systems[0].raw[id];
            setSystems((all) => [...all, { name: `${sysWord} ${all.length + 1}`, raw: base }]); setSi(systems.length);
          }}><Plus {...I} />Add {sysWord.toLowerCase()}</button>
          {systems.length > 1 && <RemoveSys name={systems[si].name} onRemove={() => { setSystems((all) => all.filter((_, i) => i !== si).map((s, i) => ({ ...s, name: /^\D+ \d+$/.test(s.name) ? `${sysWord} ${i + 1}` : s.name }))); setSi(0); }} />}
        </div>
      )}
      {!onePage && doc.progress && total > 1 && (
        <div className="formprogress" title={`Step ${trail.length + 1} of ${total}`}>
          <div style={{ width: `${((trail.length + 1) / total) * 100}%` }} />
          <span>Step {trail.length + 1} of {total}</span>
        </div>
      )}
      {pagesNow.map((pg) => (
        <section key={pg.id} className={onePage ? 'formsection' : undefined}>
          {(onePage ? doc.pages.length > 1 : total > 1) && <div className="formfillpage"><h2>{pipeT(pg.title)}</h2>{pg.desc && <p>{pipeT(pg.desc)}</p>}</div>}
          {items(pg)}
        </section>
      ))}
      <div className="formnav">
        {!onePage && trail.length > 0 && <button className="btn" onClick={() => go(trail[trail.length - 1], true)}><ChevronLeft {...I} />Back</button>}
        <span className="formgrow" />
        {!last && <button className="btn primary" onClick={() => { if (showErrs(errorsFor(r, pagesNow))) go(next); }}>Next<ChevronRight {...I} /></button>}
        {last && <button className="btn primary" disabled={busy} onClick={submit}>{busy ? 'Sending…' : 'Submit'}</button>}
      </div>
    </div>
  );
}

function RemoveSys({ name, onRemove }: { name: string; onRemove(): void }) {
  const [sure, setSure] = useState(false);
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(false), 3000); return () => clearTimeout(t); }, [sure]);
  return <button className={`formlinkbtn${sure ? ' danger' : ''}`} onClick={() => (sure ? onRemove() : setSure(true))}><X {...I} />{sure ? `Tap again to remove ${name}` : `Remove ${name}`}</button>;
}

function PhotoField({ q, value, onChange, disabled }: { q: Question; value: AnswerValue | undefined; onChange(v: AnswerValue): void; disabled?: boolean }) {
  const host = useContext(FormHostContext);
  const list = Array.isArray(value) ? value : [];
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    if (host) for (const ref of list) if (!urls[ref]) host.photoUrl(ref).then((u) => { if (live && u) setUrls((x) => ({ ...x, [ref]: u })); });
    return () => { live = false; };
  }, [host, list.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!host) return <div className="formhelp">{disabled ? 'Photo' : 'Photos are added in the app.'}</div>;
  return (
    <div className="formphotos">
      {list.map((ref) => (
        <span key={ref} className="formthumb">
          {urls[ref] ? <img src={urls[ref]} alt="" /> : <span className="formthumbwait" />}
          {!disabled && <button type="button" title="Remove photo" onClick={() => onChange(list.filter((x) => x !== ref))}><X size={12} /></button>}
        </span>
      ))}
      <label className={`btn small${disabled || busy ? ' disabled' : ''}`}>
        <Camera {...I} />{busy ? 'Adding…' : list.length ? 'Add another' : `Add photo`}
        <input type="file" accept="image/*" multiple hidden disabled={disabled || busy} aria-label={`Add photo: ${q.label}`} onChange={async (e) => {
          const files = [...(e.target.files ?? [])]; e.target.value = '';
          if (!files.length) return;
          setBusy(true);
          try { const refs: string[] = []; for (const f of files) refs.push(await host.addPhoto(f)); onChange([...list, ...refs]); } finally { setBusy(false); }
        }} />
      </label>
    </div>
  );
}

export function Field({ q, value, onChange, disabled }: { q: Question; value: AnswerValue | undefined; onChange(v: AnswerValue): void; disabled?: boolean }) {
  const s = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  const opts = q.options ?? [];
  switch (q.type) {
    case 'text': return null;
    case 'calc': return <div className="formcalc">{q.formula ? `= ${q.formula}` : 'Set the math under the question.'}</div>;
    case 'photo': return <PhotoField q={q} value={value} onChange={onChange} disabled={disabled} />;
    case 'group': return <div className="formhelp">{q.unit || 'Copy'} 1, {q.unit || 'Copy'} 2… one card each{q.countFrom ? ' (how many comes from an earlier answer)' : ''}.</div>;
    case 'long': return <textarea rows={4} value={s} placeholder={q.placeholder} disabled={disabled} maxLength={q.max || undefined} onChange={(e) => onChange(e.target.value)} />;
    case 'number': return <input type="number" inputMode="decimal" value={s} placeholder={q.placeholder} disabled={disabled} min={q.min} max={q.max} onChange={(e) => onChange(e.target.value)} />;
    case 'email': return <input type="email" inputMode="email" autoComplete="email" value={s} placeholder={q.placeholder ?? 'name@example.com'} disabled={disabled} onChange={(e) => onChange(e.target.value)} />;
    case 'phone': return <input type="tel" inputMode="tel" autoComplete="tel" value={s} placeholder={q.placeholder ?? '(801) 555-0123'} disabled={disabled} onChange={(e) => onChange(e.target.value)} />;
    case 'date': return <input type="date" value={s} disabled={disabled} onChange={(e) => onChange(e.target.value)} />;
    case 'time': return <input type="time" value={s} disabled={disabled} onChange={(e) => onChange(e.target.value)} />;
    case 'dropdown': return (
      <select value={s} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        <option value="">Pick one…</option>
        {opts.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    );
    case 'yesno': return (
      <div className="formpills">
        {['Yes', 'No'].map((o) => <button key={o} type="button" disabled={disabled} className={s === o ? 'on' : ''} onClick={() => onChange(s === o ? null : o)}>{o}</button>)}
      </div>
    );
    case 'choice': {
      if (q.buttons && !q.other) return (
        <div className="formpills">
          {opts.map((o) => <button key={o} type="button" disabled={disabled} className={s === o ? 'on' : ''} onClick={() => onChange(s === o ? null : o)}>{o}</button>)}
        </div>
      );
      const other = s && !opts.includes(s) && s !== '\u0000' ? s : '';
      return (
        <div className="formchoices">
          {opts.map((o) => <label key={o}><input type="radio" disabled={disabled} checked={s === o} onChange={() => onChange(o)} /> {o}</label>)}
          {q.other && <label><input type="radio" disabled={disabled} checked={!!other || s === '\u0000'} onChange={() => onChange('\u0000')} /> Other: <input className="formother" value={other} disabled={disabled} onChange={(e) => onChange(e.target.value || '\u0000')} /></label>}
        </div>
      );
    }
    case 'checkbox': {
      const v = Array.isArray(value) ? value : [];
      const other = v.find((x) => !opts.includes(x)) ?? '';
      const toggle = (o: string) => onChange(v.includes(o) ? v.filter((x) => x !== o) : [...v, o]);
      return (
        <div className="formchoices">
          {opts.map((o) => <label key={o}><input type="checkbox" disabled={disabled} checked={v.includes(o)} onChange={() => toggle(o)} /> {o}</label>)}
          {q.other && <label>Other: <input className="formother" value={other} disabled={disabled} onChange={(e) => onChange([...v.filter((x) => opts.includes(x)), ...(e.target.value ? [e.target.value] : [])])} /></label>}
        </div>
      );
    }
    case 'rating': {
      const n = Number(s) || 0;
      return (
        <div className="formstars">
          {Array.from({ length: q.max ?? 5 }, (_, i) => (
            <button key={i} type="button" disabled={disabled} title={`${i + 1}`} className={i < n ? 'on' : ''} onClick={() => onChange(n === i + 1 ? null : String(i + 1))}><Star size={22} /></button>
          ))}
        </div>
      );
    }
    case 'scale': {
      const lo = q.min ?? 1, hi = Math.max(lo, q.max ?? 10);
      return (
        <div className="formpills scale">
          {Array.from({ length: Math.min(hi - lo + 1, 21) }, (_, i) => String(lo + i)).map((o) => (
            <button key={o} type="button" disabled={disabled} className={s === o ? 'on' : ''} onClick={() => onChange(s === o ? null : o)}>{o}</button>
          ))}
        </div>
      );
    }
    case 'address': {
      const v = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, string>;
      const set = (k: string, x: string) => onChange({ ...v, [k]: x });
      return (
        <div className="formaddress">
          <input placeholder="Street" autoComplete="street-address" value={v.street ?? ''} disabled={disabled} onChange={(e) => set('street', e.target.value)} />
          <div className="formrow">
            <input placeholder="City" autoComplete="address-level2" value={v.city ?? ''} disabled={disabled} onChange={(e) => set('city', e.target.value)} />
            <input placeholder="State" autoComplete="address-level1" value={v.state ?? ''} disabled={disabled} onChange={(e) => set('state', e.target.value)} style={{ maxWidth: 90 }} />
            <input placeholder="ZIP" autoComplete="postal-code" inputMode="numeric" value={v.zip ?? ''} disabled={disabled} onChange={(e) => set('zip', e.target.value)} style={{ maxWidth: 110 }} />
          </div>
        </div>
      );
    }
    case 'grid': {
      const v = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, string>;
      return (
        <div className="formgridwrap">
          <table className="formgrid">
            <thead><tr><th />{opts.map((o) => <th key={o}>{o}</th>)}</tr></thead>
            <tbody>{(q.rows ?? []).map((r) => (
              <tr key={r}><td>{r}</td>{opts.map((o) => (
                <td key={o}><input type="radio" name={q.id + r} disabled={disabled} checked={v[r] === o} onChange={() => onChange({ ...v, [r]: o })} /></td>
              ))}</tr>
            ))}</tbody>
          </table>
        </div>
      );
    }
    default: return <input value={s} placeholder={q.placeholder} disabled={disabled} maxLength={q.max || undefined} onChange={(e) => onChange(e.target.value)} />;
  }
}

