// Forms: build a form, fill it in, and see the answers. Loaded only when a .dform file is opened.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Copy, Download, Eye, FilePlus2, GripVertical, ListChecks, Monitor,
  Plus, RefreshCw, Search, Smartphone, Star, Trash2, Undo2, Wrench, GitBranch, CornerDownRight, Flag, Share2, Link2, Mail, MessageSquare, Code2, QrCode, CloudDownload,
} from 'lucide-react';
import { fs, dirName, stem, join, freeName, type Entry } from '../lib/fs';
import { confirmBox, openMenu, toast } from '../ui/store';
import {
  HAS_OPTIONS, TYPE_LABEL, answerFile, cleanAnswers, answerQuestions, asText, check, isEmpty, newQuestion, parseAnswerFile, qid, stamp,
  toCsv, JUMPS, CORE_VERSION, needsCore2, type AnswerValue, type Answers, type FormDoc, type Page, type QType, type Question, type SavedAnswer, type Systems,
} from './types';
import { ANY_CHECK_Q, END, NUM_OPS, OPS, allQuestions, ending, nextPage, pipe, resolve, ruleQuestions, ruleText, type Cond, type Op, type Rule } from './logic';
import { Field, Filler, FormHostContext, type FormHost } from './Fill';
import { fingerprint, newShareId, publish, pull, shareLink, shareReady, testServer, unpublish } from './share';
import { getSettings, setSettings, useSettings } from '../lib/settings';
import './forms.css';

export { readForm, NEW_FORM } from './types';

type Tab = 'build' | 'fill' | 'answers' | 'share';
const I = { size: 15, strokeWidth: 2 } as const;
const TYPES: QType[] = ['short', 'long', 'number', 'email', 'phone', 'date', 'time', 'dropdown', 'choice', 'checkbox', 'yesno', 'rating', 'scale', 'address', 'grid', 'photo', 'group', 'text', 'calc'];
/** Question types allowed inside a repeat group. */
const SUB_TYPES: QType[] = ['short', 'long', 'number', 'dropdown', 'choice', 'checkbox', 'yesno', 'photo', 'date'];

export const answersDir = (formPath: string) => join(dirName(formPath), `${stem(formPath)} answers`);

export default function FormView({ docKey, doc, onChange, onOpen, onFiles }: {
  docKey: string; doc: FormDoc; onChange(d: FormDoc): void; onOpen(path: string): void; onFiles(): void;
}) {
  const [tab, setTab] = useState<Tab>('build');
  const [count, setCount] = useState<number | null>(null);
  const docRef = useRef(doc);
  docRef.current = doc;
  /** Pulls new answers from the forms site into "<form> answers/" (one .md each). Returns how many came in. */
  const pulling = useRef<Promise<number> | null>(null);
  const pulledTo = useRef(0); // newest answer id written this session (the doc save can lag behind)
  const pullNow = useCallback((): Promise<number> => (pulling.current ??= (async () => {
    const d = docRef.current;
    if (!d.share || !shareReady()) return 0;
    const since = Math.max(d.share.lastId ?? 0, pulledTo.current);
    const list = (await pull({ ...d.share, lastId: since })).filter((x) => x.id > since);
    if (!list.length) return 0;
    const dir = answersDir(docKey);
    await fs.mkdir(dir);
    for (const x of list) await fs.writeText(await freeName(dir, `${stamp(x.at)}.md`), answerFile(d, cleanAnswers(d, x.answers), Number(x.at) || Date.now()));
    const lastId = Math.max(since, ...list.map((x) => x.id));
    pulledTo.current = lastId;
    onChange({ ...docRef.current, share: { ...docRef.current.share!, lastId } });
    onFiles();
    return list.length;
  })().finally(() => { pulling.current = null; })), [docKey, onChange, onFiles]);
  useEffect(() => { if (doc.share && shareReady()) pullNow().then((n) => { if (n) toast(`${n} new answer${n === 1 ? '' : 's'} pulled in.`); }).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="formview">
      <div className="formtabs">
        <button className={tab === 'build' ? 'on' : ''} onClick={() => setTab('build')}><Wrench {...I} />Build</button>
        <button className={tab === 'fill' ? 'on' : ''} onClick={() => setTab('fill')}><Eye {...I} />Preview &amp; fill</button>
        <button className={tab === 'answers' ? 'on' : ''} onClick={() => setTab('answers')}><ListChecks {...I} />Answers{count ? <span className="formcount">{count}</span> : null}</button>
        <button className={tab === 'share' ? 'on' : ''} onClick={() => setTab('share')}><Share2 {...I} />Share{doc.share?.open ? <span className="dotlive" /> : null}</button>
      </div>
      <div className="formscroll">
        {tab === 'build' && <Builder key={docKey} doc={doc} onChange={onChange} />}
        {tab === 'fill' && <FillFrame doc={doc} host={photoHost(docKey)} onSubmit={async (a, systems) => {
          if (!doc.saveAnswers) return;
          const dir = answersDir(docKey);
          const at = Date.now();
          await fs.mkdir(dir);
          await fs.writeText(await freeName(dir, `${stamp(at)}.md`), answerFile(doc, a, at, systems));
          onFiles();
          setCount((c) => (c ?? 0) + 1);
        }} />}
        {tab === 'answers' && <AnswersView docKey={docKey} doc={doc} onOpen={onOpen} onFiles={onFiles} onCount={setCount} pull={doc.share ? pullNow : undefined} />}
        {tab === 'share' && <SharePanel doc={doc} onChange={onChange} pullNow={pullNow} />}
      </div>
    </div>
  );
}

/** Photos from Preview & fill go in "<form> answers/photos/" as plain image files; the answer keeps the file name. */
const hosts = new Map<string, FormHost>();
function photoHost(formPath: string): FormHost {
  let h = hosts.get(formPath);
  if (h) return h;
  const dir = join(answersDir(formPath), 'photos');
  const urls = new Map<string, string>();
  h = {
    async addPhoto(file) {
      await fs.mkdir(dir);
      const safe = (file.name || 'photo.jpg').replace(/[^\w.\- ]+/g, '').slice(-60) || 'photo.jpg';
      const path = await freeName(dir, `${stamp(Date.now())} ${safe}`);
      await fs.writeBytes(path, new Uint8Array(await file.arrayBuffer()));
      const name = path.slice(dir.length + 1);
      urls.set(name, URL.createObjectURL(file));
      return name;
    },
    async photoUrl(ref) {
      if (urls.has(ref)) return urls.get(ref);
      try {
        const u = URL.createObjectURL(new Blob([(await fs.readBytes(join(dir, ref))) as Uint8Array<ArrayBuffer>]));
        urls.set(ref, u); return u;
      } catch { return undefined; }
    },
  };
  hosts.set(formPath, h);
  return h;
}

/* ---------------- Build ---------------- */

function Builder({ doc, onChange }: { doc: FormDoc; onChange(d: FormDoc): void }) {
  const undo = useRef<FormDoc[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const drag = useRef<{ id: string } | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const edit = useCallback((fn: (d: FormDoc) => void, group?: string) => {
    const last = undo.current[undo.current.length - 1] as (FormDoc & { _g?: string }) | undefined;
    if (!group || last?._g !== group) {
      const snap = structuredClone(doc) as FormDoc & { _g?: string };
      snap._g = group;
      undo.current.push(snap);
      if (undo.current.length > 100) undo.current.shift();
    }
    const d = structuredClone(doc);
    fn(d);
    if (needsCore2(d)) d.core = CORE_VERSION; // older Drift builds see this and know the form uses newer parts
    onChange(d);
  }, [doc, onChange]);

  const doUndo = useCallback(() => {
    const prev = undo.current.pop();
    if (!prev) { toast('Nothing to undo.'); return; }
    const { _g, ...rest } = prev as FormDoc & { _g?: string };
    void _g;
    onChange(rest as FormDoc);
  }, [onChange]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
        if ((e.target as HTMLElement)?.closest?.('.formbuild')) { e.preventDefault(); doUndo(); }
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [doUndo]);

  const find = (d: FormDoc, id: string) => {
    for (const p of d.pages) { const i = p.items.findIndex((q) => q.id === id); if (i >= 0) return { p, i }; }
    return null;
  };
  const setQ = (id: string, patch: Partial<Question>, group?: string) => edit((d) => { const f = find(d, id); if (f) Object.assign(f.p.items[f.i], patch); }, group);
  const addQ = (pageId: string, type: QType, after?: string) => {
    const q = newQuestion(type);
    edit((d) => {
      const p = d.pages.find((x) => x.id === pageId) ?? d.pages[0];
      const i = after ? p.items.findIndex((x) => x.id === after) : -1;
      p.items.splice(i >= 0 ? i + 1 : p.items.length, 0, q);
    });
    setSel(q.id);
  };
  const typeMenu = (e: React.MouseEvent, pick: (t: QType) => void) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    openMenu({ clientX: r.left, clientY: r.bottom + 4, preventDefault() {}, stopPropagation() {} } as any,
      TYPES.map((t) => ({ label: TYPE_LABEL[t], run: () => pick(t) })));
  };
  const move = (id: string, dir: -1 | 1) => edit((d) => {
    const f = find(d, id); if (!f) return;
    const j = f.i + dir;
    const pi = d.pages.indexOf(f.p);
    if (j >= 0 && j < f.p.items.length) { const [q] = f.p.items.splice(f.i, 1); f.p.items.splice(j, 0, q); return; }
    const np = d.pages[pi + dir]; if (!np) return; // move to the next/previous page
    const [q] = f.p.items.splice(f.i, 1);
    if (dir > 0) np.items.unshift(q); else np.items.push(q);
  });
  const dropOn = (targetId: string | null, pageId: string) => {
    const src = drag.current?.id; drag.current = null; setOver(null);
    if (!src || src === targetId) return;
    edit((d) => {
      const f = find(d, src); if (!f) return;
      const [q] = f.p.items.splice(f.i, 1);
      const p = d.pages.find((x) => x.id === pageId)!;
      const i = targetId ? p.items.findIndex((x) => x.id === targetId) : p.items.length;
      p.items.splice(i < 0 ? p.items.length : i, 0, q);
    });
  };

  return (
    <div className="formbuild">
      <div className="formcard formhead">
        <input className="formtitle" value={doc.title} placeholder="Form title" onChange={(e) => edit((d) => { d.title = e.target.value; }, 'title')} />
        <textarea className="formdesc" value={doc.desc ?? ''} rows={2} placeholder="Description (optional)" onChange={(e) => edit((d) => { d.desc = e.target.value; }, 'desc')} />
        <div className="formopts">
          <label><input type="checkbox" checked={doc.progress} onChange={(e) => edit((d) => { d.progress = e.target.checked; })} /> Progress bar</label>
          <label><input type="checkbox" checked={doc.saveAnswers} onChange={(e) => edit((d) => { d.saveAnswers = e.target.checked; })} /> Save answers as files</label>
          <label title="Every page shows as a section on one scroll, with one Submit at the bottom"><input type="checkbox" checked={!!doc.onePage} onChange={(e) => edit((d) => { d.onePage = e.target.checked || undefined; })} /> One page with sections</label>
          <label title="Fill one copy for each system on the job (System 1, System 2…)"><input type="checkbox" checked={!!doc.perSystem} onChange={(e) => edit((d) => { d.perSystem = e.target.checked ? { label: 'System', shared: [] } : undefined; if (e.target.checked) d.onePage = true; })} /> One copy per system</label>
          {doc.perSystem && <input className="formsysname" value={doc.perSystem.label ?? ''} placeholder="System" title="What one copy is called" onChange={(e) => edit((d) => { d.perSystem!.label = e.target.value; }, 'sysl')} />}
          <span className="formgrow" />
          <button className="btn" title="Undo (Ctrl+Z)" onClick={doUndo}><Undo2 {...I} />Undo</button>
        </div>
      </div>

      {doc.pages.map((p, pi) => (
        <div key={p.id} className="formpage">
          <div className="formpagehead">
            <span className="formpagenum">{pi + 1}</span>
            <input value={p.title} onChange={(e) => edit((d) => { d.pages[pi].title = e.target.value; }, 'pt' + p.id)} />
            {doc.pages.length > 1 && <>
              <button className="iconbtn" title="Move page up" disabled={pi === 0} onClick={() => edit((d) => { const [x] = d.pages.splice(pi, 1); d.pages.splice(pi - 1, 0, x); })}><ArrowUp {...I} /></button>
              <button className="iconbtn" title="Move page down" disabled={pi === doc.pages.length - 1} onClick={() => edit((d) => { const [x] = d.pages.splice(pi, 1); d.pages.splice(pi + 1, 0, x); })}><ArrowDown {...I} /></button>
              <button className="iconbtn" title="Delete page" onClick={async () => {
                if (p.items.length && !(await confirmBox(`Delete "${p.title}"?`, `Its ${p.items.length} question(s) go too. Undo brings them back.`, 'Delete page', true))) return;
                edit((d) => { d.pages.splice(pi, 1); });
              }}><Trash2 {...I} /></button>
            </>}
          </div>
          <PageLogic doc={doc} page={p} pageIndex={pi} set={(showIf) => edit((d) => { d.pages[pi].showIf = showIf; }, 'ps' + p.id)} />
          <input className="formpagedesc" value={p.desc ?? ''} placeholder="Page description (optional)" onChange={(e) => edit((d) => { d.pages[pi].desc = e.target.value; }, 'pd' + p.id)} />

          {p.items.map((q) => (
            <div key={q.id} className={`formcard formq${sel === q.id ? ' sel' : ''}${over === q.id ? ' over' : ''}`}
              onClick={() => setSel(q.id)}
              onDragOver={(e) => { if (drag.current) { e.preventDefault(); setOver(q.id); } }}
              onDragLeave={() => setOver((o) => (o === q.id ? null : o))}
              onDrop={(e) => { e.preventDefault(); dropOn(q.id, p.id); }}>
              <div className="formqbar">
                <span className="formgrip" draggable title="Drag to move"
                  onDragStart={(e) => { drag.current = { id: q.id }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', q.id); }}
                  onDragEnd={() => { drag.current = null; setOver(null); }}><GripVertical {...I} /></span>
                <button className="formtype" onClick={(e) => typeMenu(e, (t) => setQ(q.id, { ...newQuestion(t), id: q.id, label: q.label, help: q.help, required: q.required }))}>{TYPE_LABEL[q.type]} ▾</button>
                {q.keep && <span className="formkeep" title="Keep wording: another tool reads this label">★ keep wording</span>}
                <span className="formgrow" />
                {q.type !== 'text' && q.type !== 'group' && <label className="formreq"><input type="checkbox" checked={!!q.required} onChange={(e) => setQ(q.id, { required: e.target.checked })} /> Required</label>}
                <button className="iconbtn" title="Move up" onClick={(e) => { e.stopPropagation(); move(q.id, -1); }}><ArrowUp {...I} /></button>
                <button className="iconbtn" title="Move down" onClick={(e) => { e.stopPropagation(); move(q.id, 1); }}><ArrowDown {...I} /></button>
                <button className="iconbtn" title="Duplicate" onClick={(e) => { e.stopPropagation(); edit((d) => { const f = find(d, q.id)!; f.p.items.splice(f.i + 1, 0, { ...structuredClone(q), id: qid() }); }); }}><Copy {...I} /></button>
                <button className="iconbtn" title="Delete (Undo brings it back)" onClick={(e) => { e.stopPropagation(); edit((d) => { const f = find(d, q.id)!; f.p.items.splice(f.i, 1); }); }}><Trash2 {...I} /></button>
              </div>
              {q.type === 'text'
                ? <textarea className="formlabel" rows={2} value={q.label} onChange={(e) => setQ(q.id, { label: e.target.value }, 'l' + q.id)} />
                : <input className="formlabel" value={q.label} placeholder="Question" onChange={(e) => setQ(q.id, { label: e.target.value }, 'l' + q.id)} />}
              {sel === q.id && <QuestionSettings q={q} doc={doc} pageIndex={pi} set={(patch, g) => setQ(q.id, patch, g)} sharedOn={doc.perSystem ? (doc.perSystem.shared ?? []).includes(q.id) : undefined}
                setShared={(on) => edit((d) => { const l = new Set(d.perSystem!.shared ?? []); if (on) l.add(q.id); else l.delete(q.id); d.perSystem!.shared = [...l]; })} />}
              {sel === q.id && <QuestionLogic doc={doc} q={q} pageIndex={pi} set={(patch, g) => setQ(q.id, patch, g)} />}
              {sel !== q.id && <LogicBadges doc={doc} q={q} />}
              <div className="formsample"><Field q={q} value={q.defaultValue ?? undefined} onChange={() => {}} disabled /></div>
            </div>
          ))}
          <div className={`formdropend${over === 'end' + p.id ? ' over' : ''}`}
            onDragOver={(e) => { if (drag.current) { e.preventDefault(); setOver('end' + p.id); } }}
            onDrop={(e) => { e.preventDefault(); dropOn(null, p.id); }}>
            <button className="btn" onClick={(e) => typeMenu(e, (t) => addQ(p.id, t))}><Plus {...I} />Add question</button>
            <button className="btn" onClick={() => addQ(p.id, 'short')}>Quick: short answer</button>
            <button className="btn" onClick={() => addQ(p.id, 'choice')}>Quick: multiple choice</button>
          </div>
        </div>
      ))}

      <div className="formactions">
        <button className="btn" onClick={() => edit((d) => { d.pages.push({ id: 'p' + qid(), title: `Page ${d.pages.length + 1}`, items: [] }); })}><FilePlus2 {...I} />Add page (step)</button>
      </div>

      <div className="formcard">
        <div className="formsub">Thank-you message (shown after Submit)</div>
        <textarea className="formdesc" rows={2} value={doc.thanks} onChange={(e) => edit((d) => { d.thanks = e.target.value; }, 'thanks')} />
        <div className="formmuted">Tip: put a question's name in curly brackets to fill in their answer, like "Thanks, {'{'}Your name{'}'}!"</div>
      </div>
      <Endings doc={doc} edit={edit} />
    </div>
  );
}

function QuestionSettings({ q, doc, pageIndex, set, sharedOn, setShared }: {
  q: Question; doc: FormDoc; pageIndex: number; set(p: Partial<Question>, group?: string): void; sharedOn?: boolean; setShared(on: boolean): void;
}) {
  const num = (v: string) => (v === '' ? undefined : Number(v));
  const earlier = before(doc, pageIndex, q.id).filter((x) => x.type !== 'group');
  return (
    <div className="formsettings" onClick={(e) => e.stopPropagation()}>
      {q.type !== 'text' && (
        <div className="formrow formflags">
          <label className="formcheck" title="Another tool reads this label: change it only if you change that tool too"><input type="checkbox" checked={!!q.keep} onChange={(e) => set({ keep: e.target.checked || undefined })} /> Keep wording</label>
          {q.type === 'yesno' && <label className="formcheck" title="Answering No opens the what's-not-done box (any rule on &quot;Any done right? check&quot;)"><input type="checkbox" checked={!!q.check} onChange={(e) => set({ check: e.target.checked || undefined })} /> "Done right?" check</label>}
          {q.type === 'choice' && <label className="formcheck"><input type="checkbox" checked={!!q.buttons} onChange={(e) => set({ buttons: e.target.checked || undefined })} /> Show as buttons</label>}
          {sharedOn !== undefined && q.type !== 'group' && <label className="formcheck" title="Typed once, the same on every system"><input type="checkbox" checked={sharedOn} onChange={(e) => setShared(e.target.checked)} /> Same on every system</label>}
          {q.required && q.type !== 'group' && earlier.length > 0 && (
            <label className="formcheck">Or answer instead
              <select value={q.either ?? ''} onChange={(e) => set({ either: e.target.value || undefined })}>
                <option value="">— (this one is needed)</option>
                {earlier.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
              </select>
            </label>
          )}
        </div>
      )}
      {q.type === 'group' && <GroupSettings q={q} doc={doc} earlier={earlier} set={set} />}
      {q.type !== 'text' && <input value={q.help ?? ''} placeholder="Help text under the question (optional)" onChange={(e) => set({ help: e.target.value }, 'h' + q.id)} />}
      {['short', 'long', 'number', 'email', 'phone'].includes(q.type) && (
        <input value={q.placeholder ?? ''} placeholder="Placeholder (grey hint inside the box)" onChange={(e) => set({ placeholder: e.target.value }, 'ph' + q.id)} />
      )}
      {['short', 'long', 'number', 'email', 'phone', 'date', 'time', 'dropdown'].includes(q.type) && (
        <input value={q.defaultValue ?? ''} placeholder="Default answer (optional)" onChange={(e) => set({ defaultValue: e.target.value }, 'dv' + q.id)} />
      )}
      {HAS_OPTIONS.includes(q.type) && (
        <OptionList title={q.type === 'grid' ? 'Columns' : 'Options'} list={q.options ?? []} onChange={(options) => set({ options })} />
      )}
      {q.type === 'grid' && <OptionList title="Rows" list={q.rows ?? []} onChange={(rows) => set({ rows })} />}
      {(q.type === 'choice' || q.type === 'checkbox') && (
        <label className="formcheck"><input type="checkbox" checked={!!q.other} onChange={(e) => set({ other: e.target.checked })} /> Add an "Other" box</label>
      )}
      <div className="formrow">
        {(q.type === 'number' || q.type === 'scale') && <>
          <label>Min <input type="number" value={q.min ?? ''} onChange={(e) => set({ min: num(e.target.value) }, 'mn' + q.id)} /></label>
          <label>Max <input type="number" value={q.max ?? ''} onChange={(e) => set({ max: num(e.target.value) }, 'mx' + q.id)} /></label>
        </>}
        {q.type === 'rating' && <label>Stars <input type="number" min={3} max={10} value={q.max ?? 5} onChange={(e) => set({ max: Math.min(10, Math.max(3, Number(e.target.value) || 5)) })} /></label>}
        {q.type === 'checkbox' && <>
          <label>Pick at least <input type="number" min={0} value={q.min ?? ''} onChange={(e) => set({ min: num(e.target.value) }, 'mn' + q.id)} /></label>
          <label>at most <input type="number" min={0} value={q.max ?? ''} onChange={(e) => set({ max: num(e.target.value) }, 'mx' + q.id)} /></label>
        </>}
        {(q.type === 'short' || q.type === 'long') && <label>Max characters <input type="number" min={0} value={q.max ?? ''} onChange={(e) => set({ max: num(e.target.value) }, 'mx' + q.id)} /></label>}
      </div>
      {q.type === 'short' && (
        <div className="formrow">
          <label className="formwide">Must match
            <select value={q.pattern ?? ''} onChange={(e) => set({ pattern: e.target.value || undefined })}>
              <option value="">Anything</option>
              <option value="^\d{5}(-\d{4})?$">ZIP code</option>
              <option value="^[A-Za-z\s'-]+$">Letters only</option>
              <option value="^\d+$">Digits only</option>
              <option value="^https?://\S+$">Web link</option>
            </select>
          </label>
        </div>
      )}
    </div>
  );
}

function OptionList({ title, list, onChange }: { title: string; list: string[]; onChange(l: string[]): void }) {
  return (
    <div className="formoptions">
      <div className="formsub">{title}</div>
      {list.map((o, i) => (
        <div key={i} className="formoption">
          <input value={o} onChange={(e) => { const l = [...list]; l[i] = e.target.value; onChange(l); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); const l = [...list]; l.splice(i + 1, 0, ''); onChange(l); setTimeout(() => (e.target as HTMLInputElement).parentElement?.nextElementSibling?.querySelector('input')?.focus(), 0); } }} />
          <button className="iconbtn" title="Remove" onClick={() => onChange(list.filter((_, j) => j !== i))}><Trash2 {...I} /></button>
        </div>
      ))}
      <button className="btn" onClick={() => onChange([...list, `${title === 'Rows' ? 'Row' : 'Option'} ${list.length + 1}`])}><Plus {...I} />Add</button>
    </div>
  );
}

/* ---------------- Logic (builder) ---------------- */

const answerable = (q: Question) => q.type !== 'text' && q.type !== 'group';
/** Questions that come before this spot in the form (rules can only look back). A "done right?" check adds "Any done right? check". */
function before(doc: FormDoc, pageIndex: number, qid?: string): Question[] {
  const out: Question[] = [];
  const done = () => (out.some((q) => q.check) ? [...out, ANY_CHECK_Q] : out);
  for (let i = 0; i <= pageIndex && i < doc.pages.length; i++) {
    for (const q of doc.pages[i].items) {
      if (q.id === qid) return done();
      if (i < pageIndex || qid) { if (answerable(q)) out.push(q); }
    }
  }
  return done();
}
function GroupSettings({ q, earlier, set }: { q: Question; doc: FormDoc; earlier: Question[]; set(p: Partial<Question>, group?: string): void }) {
  const counts = earlier.filter((x) => ['number', 'dropdown', 'choice'].includes(x.type));
  const items = q.items ?? [];
  const setItems = (l: Question[], g?: string) => set({ items: l }, g);
  const setItem = (i: number, patch: Partial<Question>, g?: string) => setItems(items.map((x, j) => (j === i ? { ...x, ...patch } : x)), g);
  return (
    <div className="formoptions formgroupedit">
      <div className="formrow">
        <label>One copy is called <input value={q.unit ?? ''} placeholder="Run" onChange={(e) => set({ unit: e.target.value }, 'gu' + q.id)} /></label>
        <label>Most copies <input type="number" min={1} max={50} value={q.max ?? 12} onChange={(e) => set({ max: Math.min(50, Math.max(1, Number(e.target.value) || 1)) })} /></label>
      </div>
      <div className="formrow">
        <label className="formwide">How many
          <select value={q.countFrom ?? ''} onChange={(e) => set({ countFrom: e.target.value || undefined })}>
            <option value="">Always show {q.min ?? 1}</option>
            {counts.map((x) => <option key={x.id} value={x.id}>The answer to "{x.label}"</option>)}
          </select>
        </label>
        {!q.countFrom && <label>Copies <input type="number" min={0} value={q.min ?? 1} onChange={(e) => set({ min: Math.max(0, Number(e.target.value) || 0) })} /></label>}
        <label title="Answers are saved as <key><number><question key>, like s1n">Answer key <input value={q.prefix ?? ''} placeholder={q.id} onChange={(e) => set({ prefix: e.target.value.replace(/[^\w]/g, '') || undefined }, 'gp' + q.id)} /></label>
      </div>
      <div className="formsub">In each {(q.unit || 'copy').toLowerCase()}</div>
      {items.map((it, i) => {
        const sib = items.slice(0, i);
        const c = it.showIf?.conds[0];
        const target = sib.find((x) => '@' + x.id === c?.q);
        const ch = choicesOf(target);
        return (
          <div key={i} className="formsubitem">
            <div className="formrow">
              <select value={it.type} onChange={(e) => setItem(i, { type: e.target.value as QType, options: HAS_OPTIONS.includes(e.target.value as QType) ? it.options ?? ['Option 1', 'Option 2'] : undefined })}>
                {SUB_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
              </select>
              <input className="formwide" value={it.label} placeholder="Question" onChange={(e) => setItem(i, { label: e.target.value }, 'gl' + q.id + i)} />
              <input className="formkey" value={it.id} title="Key (part of the saved answer name)" onChange={(e) => setItem(i, { id: e.target.value.replace(/[^\w]/g, '') || it.id }, 'gk' + q.id + i)} />
              <button className="iconbtn" title="Move up" disabled={!i} onClick={() => { const l = [...items]; [l[i - 1], l[i]] = [l[i], l[i - 1]]; setItems(l); }}><ArrowUp {...I} /></button>
              <button className="iconbtn" title="Remove" onClick={() => setItems(items.filter((_, j) => j !== i))}><Trash2 {...I} /></button>
            </div>
            {HAS_OPTIONS.includes(it.type) && <OptionList title="Options" list={it.options ?? []} onChange={(options) => setItem(i, { options })} />}
            {sib.length > 0 && (
              <div className="formrow formcond">
                <span className="formruleword">Shows if</span>
                <select value={c?.q ?? ''} onChange={(e) => setItem(i, { showIf: e.target.value ? { conds: [{ q: e.target.value, op: 'is', value: '' }] } : undefined })}>
                  <option value="">Always</option>
                  {sib.map((x) => <option key={x.id} value={'@' + x.id}>{x.label || x.id}</option>)}
                </select>
                {c && <>
                  <select value={c.op} onChange={(e) => setItem(i, { showIf: { conds: [{ ...c, op: e.target.value as Op }] } })}>
                    {OPS.filter((o) => !ch || !NUM_OPS.includes(o.op)).map((o) => <option key={o.op} value={o.op}>{o.label}</option>)}
                  </select>
                  {OPS.find((o) => o.op === c.op)?.needs && (ch
                    ? <select value={c.value ?? ''} onChange={(e) => setItem(i, { showIf: { conds: [{ ...c, value: e.target.value }] } })}><option value="">Pick…</option>{ch.map((o) => <option key={o} value={o}>{o}</option>)}</select>
                    : <input value={c.value ?? ''} placeholder="answer" onChange={(e) => setItem(i, { showIf: { conds: [{ ...c, value: e.target.value }] } }, 'gv' + q.id + i)} />)}
                </>}
              </div>
            )}
          </div>
        );
      })}
      <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => { let k = items.length + 1; while (items.some((x) => x.id === 'f' + k)) k++; setItems([...items, { id: 'f' + k, type: 'short', label: '' }]); }}><Plus {...I} />Add to each {(q.unit || 'copy').toLowerCase()}</button>
    </div>
  );
}

const choicesOf = (q?: Question) => (!q ? null : q.type === 'yesno' ? ['Yes', 'No'] : ['choice', 'dropdown', 'checkbox'].includes(q.type) ? q.options ?? [] : q.type === 'rating' ? Array.from({ length: q.max ?? 5 }, (_, i) => String(i + 1)) : null);

function RuleEditor({ rule, from, onChange, what }: { rule?: Rule; from: Question[]; onChange(r: Rule | undefined): void; what: string }) {
  const conds = rule?.conds ?? [];
  const set = (c: Cond[], any = rule?.any) => onChange(c.length ? { any, conds: c } : undefined);
  if (!from.length) return <div className="formmuted">Add a question above this first: rules look at earlier answers.</div>;
  return (
    <div className="formrule">
      {conds.map((c, i) => {
        const q = from.find((x) => x.id === c.q);
        const ch = choicesOf(q);
        const needs = OPS.find((o) => o.op === c.op)?.needs ?? true;
        return (
          <div key={i} className="formcond">
            <span className="formruleword">{i === 0 ? `Show ${what} if` : rule?.any ? 'or' : 'and'}</span>
            <select value={c.q} onChange={(e) => { const l = [...conds]; l[i] = { q: e.target.value, op: 'is', value: '' }; set(l); }}>
              {!q && <option value="">Pick a question…</option>}
              {from.map((x) => <option key={x.id} value={x.id}>{x.label || '(no name)'}</option>)}
            </select>
            <select value={c.op} onChange={(e) => { const l = [...conds]; l[i] = { ...c, op: e.target.value as Op }; set(l); }}>
              {OPS.filter((o) => (ch ? !NUM_OPS.includes(o.op) : true) || q?.type === 'rating').map((o) => <option key={o.op} value={o.op}>{o.label}</option>)}
            </select>
            {needs && (ch
              ? <select value={c.value ?? ''} onChange={(e) => { const l = [...conds]; l[i] = { ...c, value: e.target.value }; set(l); }}>
                  <option value="">Pick…</option>{ch.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              : <input value={c.value ?? ''} placeholder="answer" onChange={(e) => { const l = [...conds]; l[i] = { ...c, value: e.target.value }; set(l); }} />)}
            <button className="iconbtn" title="Remove" onClick={() => set(conds.filter((_, j) => j !== i))}><Trash2 {...I} /></button>
          </div>
        );
      })}
      <div className="formrow">
        <button className="btn" onClick={() => set([...conds, { q: from[from.length - 1].id, op: 'is', value: '' }])}><Plus {...I} />{conds.length ? 'Add another' : `Show ${what} only if…`}</button>
        {conds.length > 1 && (
          <div className="formseg">
            <button className={!rule?.any ? 'on' : ''} onClick={() => set(conds, false)}>All must match</button>
            <button className={rule?.any ? 'on' : ''} onClick={() => set(conds, true)}>Any can match</button>
          </div>
        )}
      </div>
    </div>
  );
}

function QuestionLogic({ doc, q, pageIndex, set }: { doc: FormDoc; q: Question; pageIndex: number; set(p: Partial<Question>, g?: string): void }) {
  const from = before(doc, pageIndex, q.id);
  const later = doc.pages.slice(pageIndex + 1);
  const keys = q.type === 'yesno' ? ['Yes', 'No'] : q.options ?? [];
  const nums = allQuestions(doc).filter((x) => x.id !== q.id && ['number', 'rating', 'scale', 'calc', 'checkbox'].includes(x.type));
  return (
    <div className="formsettings formlogic" onClick={(e) => e.stopPropagation()}>
      <div className="formsub"><GitBranch {...I} /> Logic</div>
      <RuleEditor rule={q.showIf} from={from} what="this question" onChange={(showIf) => set({ showIf })} />
      {JUMPS.includes(q.type) && (
        <div className="formjumps">
          <div className="formsub">After they answer, go to…</div>
          {keys.map((k) => (
            <div key={k} className="formcond">
              <span className="formruleword">{k} →</span>
              <select value={q.jumps?.[k] ?? ''} onChange={(e) => {
                const j = { ...(q.jumps ?? {}) };
                if (e.target.value) j[k] = e.target.value; else delete j[k];
                set({ jumps: Object.keys(j).length ? j : undefined });
              }}>
                <option value="">Next page (normal)</option>
                {later.map((pg, i) => <option key={pg.id} value={pg.id}>Skip to page {pageIndex + i + 2}: {pg.title}</option>)}
                <option value={END}>End the form (Submit)</option>
              </select>
            </div>
          ))}
          {!later.length && <div className="formmuted">Add more pages to skip ahead to them.</div>}
        </div>
      )}
      {q.type === 'calc' && (
        <div className="formoptions">
          <div className="formsub">Math (use + − × ÷ as + - * /)</div>
          <input value={q.formula ?? ''} placeholder="{Tons} * 400 + 150" onChange={(e) => set({ formula: e.target.value }, 'f' + q.id)} />
          {nums.length > 0 && <div className="formrow">{nums.map((x) => (
            <button key={x.id} className="formchipbtn" onClick={() => set({ formula: `${q.formula ?? ''}{${x.label}}` })}>{`{${x.label}}`}</button>
          ))}</div>}
          {!nums.length && <div className="formmuted">Add a Number, Rating or Scale question to use in the math.</div>}
        </div>
      )}
    </div>
  );
}

function PageLogic({ doc, page, pageIndex, set }: { doc: FormDoc; page: Page; pageIndex: number; set(r: Rule | undefined): void }) {
  const [open, setOpen] = useState(false);
  if (pageIndex === 0) return null;
  const from = before(doc, pageIndex);
  if (!page.showIf && !open) return <button className="formlink" onClick={() => setOpen(true)}><GitBranch {...I} />Show this page only if…</button>;
  return <div className="formpagelogic"><RuleEditor rule={page.showIf ?? { conds: [{ q: from[from.length - 1]?.id ?? '', op: 'is', value: '' }] }} from={from} what="this page" onChange={(r) => { set(r); if (!r) setOpen(false); }} /></div>;
}

function LogicBadges({ doc, q }: { doc: FormDoc; q: Question }) {
  const byId = useMemo(() => new Map(ruleQuestions(doc).map((x) => [x.id, x])), [doc]);
  const jumps = Object.entries(q.jumps ?? {});
  if (!q.showIf?.conds.length && !jumps.length) return null;
  const pageName = (id: string) => (id === END ? 'End' : `Page ${doc.pages.findIndex((x) => x.id === id) + 1}`);
  return (
    <div className="formbadges">
      {!!q.showIf?.conds.length && <span className="formbadge"><GitBranch size={12} />Shows if {ruleText(q.showIf, byId)}</span>}
      {jumps.map(([k, t]) => <span key={k} className="formbadge"><CornerDownRight size={12} />{k} → {pageName(t)}</span>)}
    </div>
  );
}

function Endings({ doc, edit }: { doc: FormDoc; edit(fn: (d: FormDoc) => void, g?: string): void }) {
  const from = answerQuestions(doc);
  const list = doc.endings ?? [];
  return (
    <div className="formcard">
      <div className="formsub"><Flag {...I} /> Different endings (optional)</div>
      <div className="formmuted">Show a different thank-you message depending on answers. The first one that matches wins; if none match, the message above shows.</div>
      {list.map((e, i) => (
        <div key={e.id} className="formending">
          <div className="formrow">
            <textarea className="formdesc" rows={2} value={e.message} placeholder="Message" onChange={(x) => edit((d) => { d.endings![i].message = x.target.value; }, 'em' + e.id)} />
            <button className="iconbtn" title="Delete ending" onClick={() => edit((d) => { d.endings!.splice(i, 1); })}><Trash2 {...I} /></button>
          </div>
          <RuleEditor rule={e.showIf} from={from} what="this ending" onChange={(r) => edit((d) => { d.endings![i].showIf = r; })} />
        </div>
      ))}
      <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => edit((d) => { d.endings = [...(d.endings ?? []), { id: qid(), message: 'Thanks! We\'ll be in touch.' }]; })}><Plus {...I} />Add an ending</button>
    </div>
  );
}

/* ---------------- Fill ---------------- */

function FillFrame({ doc, onSubmit, host }: { doc: FormDoc; onSubmit(a: Answers, systems?: Systems): Promise<void>; host: FormHost }) {
  const [phone, setPhone] = useState(false);
  const [run, setRun] = useState(0);
  return (
    <div className="formfillwrap">
      <div className="formdevice">
        <button className={`iconbtn${!phone ? ' on' : ''}`} title="Computer size" onClick={() => setPhone(false)}><Monitor {...I} /></button>
        <button className={`iconbtn${phone ? ' on' : ''}`} title="Phone size" onClick={() => setPhone(true)}><Smartphone {...I} /></button>
        <button className="iconbtn" title="Start over" onClick={() => setRun((r) => r + 1)}><RefreshCw {...I} /></button>
      </div>
      <div className={`formfill${phone ? ' phone' : ''}`}>
        <FormHostContext.Provider value={host}>
          <Filler key={run} doc={doc} multiSystem onSubmit={onSubmit} onAgain={() => setRun((r) => r + 1)} onError={(m) => toast(m)} />
        </FormHostContext.Provider>
      </div>
    </div>
  );
}

/* ---------------- Share ---------------- */

function SharePanel({ doc, onChange, pullNow }: { doc: FormDoc; onChange(d: FormDoc): void; pullNow(): Promise<number> }) {
  const st = useSettings();
  const [busy, setBusy] = useState('');
  const [qr, setQr] = useState('');
  const sh = doc.share;
  const ready = !!st.formsServer && !!st.formsKey;
  const dirty = !!sh && sh.published !== fingerprint(doc);
  const link = sh ? shareLink(sh) : '';
  const set = (patch: Partial<NonNullable<FormDoc['share']>>) => onChange({ ...doc, share: { ...sh!, ...patch } });
  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    try { await fn(); } catch (e) { toast(e instanceof Error ? e.message : String(e)); } finally { setBusy(''); }
  };
  const doPublish = (d: FormDoc) => run('publish', async () => {
    await publish(d);
    onChange({ ...d, share: { ...d.share!, published: fingerprint(d) } });
    toast(d.share!.open ? 'Published. The link is live.' : 'Saved. The link shows "not taking answers".');
  });
  useEffect(() => {
    if (!link) { setQr(''); return; }
    let live = true;
    void import('qrcode-generator').then(({ default: qrcode }) => {
      const q = qrcode(0, 'M'); q.addData(link); q.make();
      if (live) setQr(q.createDataURL(6, 2));
    });
    return () => { live = false; };
  }, [link]);

  if (!ready) return <ShareSetup />;
  if (!sh) return (
    <div className="formbuild">
      <div className="formcard formhead">
        <div className="formqlabel"><Share2 {...I} /> Share this form by link</div>
        <p className="formmuted" style={{ margin: 0 }}>Anyone with the link can fill it in on a phone or computer, no Drift needed. Answers come back into this form's answers folder.</p>
        <button className="btn primary" style={{ alignSelf: 'flex-start' }} disabled={!!busy} onClick={() => doPublish({ ...doc, share: { id: newShareId(), open: true } })}>
          <Link2 {...I} />{busy ? 'Making the link…' : 'Make a link'}
        </button>
      </div>
    </div>
  );
  const subject = encodeURIComponent(doc.title);
  const body = encodeURIComponent(`Please fill this in: ${link}`);
  return (
    <div className="formbuild">
      <div className="formcard formhead">
        <div className="formrow">
          <span className={`formstatus ${sh.open ? 'on' : ''}`}>{sh.open ? 'Taking answers' : 'Closed'}</span>
          {dirty && <span className="formbadge">Changes not published yet</span>}
          <span className="formgrow" />
          <button className="btn primary" disabled={!!busy} onClick={() => doPublish(doc)}>{busy === 'publish' ? 'Publishing…' : dirty ? 'Publish changes' : 'Publish again'}</button>
        </div>
        <div className="formlinkrow">
          <input readOnly value={link} onFocus={(e) => e.target.select()} />
          <button className="btn" onClick={() => { void navigator.clipboard.writeText(link); toast('Link copied.'); }}><Copy {...I} />Copy</button>
        </div>
        <div className="formrow">
          <a className="btn" href={`mailto:?subject=${subject}&body=${body}`}><Mail {...I} />Email</a>
          <a className="btn" href={`sms:?&body=${body}`}><MessageSquare {...I} />Text</a>
          <button className="btn" onClick={() => { void navigator.clipboard.writeText(`<iframe src="${link}?embed=1" width="100%" height="800" style="border:0"></iframe>`); toast('Embed code copied. Paste it into a web page.'); }}><Code2 {...I} />Embed code</button>
          <button className="btn" disabled={!!busy} onClick={() => run('pull', async () => { const n = await pullNow(); toast(n ? `${n} new answer${n === 1 ? '' : 's'} pulled in.` : 'No new answers.'); })}><CloudDownload {...I} />{busy === 'pull' ? 'Checking…' : 'Get new answers'}</button>
        </div>
        {qr && <div className="formqr"><img src={qr} alt="QR code for the link" /><div className="formmuted"><QrCode size={12} /> Scan with a phone camera. Right-click the code to copy or save it.</div></div>}
      </div>

      <div className="formcard">
        <div className="formsub">Who can answer, and when</div>
        <label className="formcheck"><input type="checkbox" checked={sh.open} onChange={(e) => set({ open: e.target.checked })} /> Taking answers (turn off to close the form)</label>
        <div className="formrow">
          <label>Close on <input type="datetime-local" style={{ width: 210 }} value={sh.closesAt ?? ''} onChange={(e) => set({ closesAt: e.target.value || undefined })} /></label>
          <label>Stop after <input type="number" min={1} value={sh.max ?? ''} placeholder="no limit" style={{ width: 100 }} onChange={(e) => set({ max: e.target.value ? Number(e.target.value) : undefined })} /> answers</label>
        </div>
        <div className="formrow">
          <label className="formwide">Password <input value={sh.password ?? ''} placeholder="none (anyone with the link)" onChange={(e) => set({ password: e.target.value || undefined })} /></label>
        </div>
        <label className="formcheck"><input type="checkbox" checked={!!sh.onePerDevice} onChange={(e) => set({ onePerDevice: e.target.checked })} /> One answer per phone or computer</label>
        <div className="formmuted">Changes here take effect when you press Publish changes.</div>
      </div>

      <div className="formcard">
        <div className="formsub">Stop sharing</div>
        <div className="formmuted">Takes the link down. Answers already pulled into your folder stay. Answers not pulled yet are pulled first.</div>
        <button className="btn" style={{ alignSelf: 'flex-start' }} disabled={!!busy} onClick={async () => {
          if (!(await confirmBox('Stop sharing this form?', 'The link stops working. You can make a new link any time.', 'Stop sharing', true))) return;
          await run('stop', async () => { await pullNow(); await unpublish(sh); const { share: _gone, ...rest } = doc; void _gone; onChange(rest as FormDoc); toast('Link taken down.'); });
        }}><Trash2 {...I} />Stop sharing</button>
      </div>
    </div>
  );
}

function ShareSetup() {
  const st = useSettings();
  const [server, setServer] = useState(st.formsServer ?? '');
  const [key, setKey] = useState(st.formsKey ?? '');
  const [busy, setBusy] = useState(false);
  return (
    <div className="formbuild">
      <div className="formcard formhead">
        <div className="formqlabel"><Share2 {...I} /> Set up sharing (one time)</div>
        <p className="formmuted" style={{ margin: 0 }}>Shared forms live on your Drift Forms site (Vercel). Paste its address and key here. They're saved on this computer only.</p>
        <label className="formsub">Forms site address<input value={server} placeholder="https://drift-forms.vercel.app" onChange={(e) => setServer(e.target.value)} /></label>
        <label className="formsub">Key<input type="password" value={key} placeholder="the DRIFT_FORMS_KEY from Vercel" onChange={(e) => setKey(e.target.value)} /></label>
        <button className="btn primary" style={{ alignSelf: 'flex-start' }} disabled={busy || !server.trim() || !key.trim()} onClick={async () => {
          const before = { formsServer: getSettings().formsServer, formsKey: getSettings().formsKey };
          setSettings({ formsServer: server.trim().replace(/\/+$/, ''), formsKey: key.trim() });
          setBusy(true);
          try { await testServer(); toast('Connected. You can share forms now.'); }
          catch (e) { setSettings(before); toast(e instanceof Error ? e.message : String(e)); }
          finally { setBusy(false); }
        }}>{busy ? 'Checking…' : 'Connect'}</button>
      </div>
    </div>
  );
}

/* ---------------- Answers ---------------- */

function findDir(list: Entry[], path: string): Entry | null {
  for (const e of list) {
    if (e.path === path) return e;
    if (e.dir && e.children && path.startsWith(e.path + '/')) { const f = findDir(e.children, path); if (f) return f; }
  }
  return null;
}

function AnswersView({ docKey, doc, onOpen, onFiles, onCount, pull }: { docKey: string; doc: FormDoc; onOpen(p: string): void; onFiles(): void; onCount(n: number): void; pull?(): Promise<number> }) {
  const [rows, setRows] = useState<SavedAnswer[] | null>(null);
  const [view, setView] = useState<'summary' | 'table'>('summary');
  const [q, setQ] = useState('');
  const qs = useMemo(() => answerQuestions(doc), [doc]);

  const load = useCallback(async (fromServer = true) => {
    if (fromServer && pull) { try { await pull(); } catch (e) { toast(`Couldn't get answers from the link: ${e instanceof Error ? e.message : e}`); } }
    const dir = findDir(await fs.tree(), answersDir(docKey));
    const files = (dir?.children ?? []).filter((e) => !e.dir && e.name.endsWith('.md'));
    const out: SavedAnswer[] = [];
    for (const f of files) { const r = parseAnswerFile(f.path, await fs.readText(f.path)); if (r) out.push(r); }
    out.sort((x, y) => y.at - x.at);
    setRows(out);
    onCount(out.length);
  }, [docKey, onCount, pull]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [docKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => {
    if (!rows || !q.trim()) return rows ?? [];
    const n = q.toLowerCase();
    return rows.filter((r) => qs.some((x) => asText(x, r.answers[x.id]).toLowerCase().includes(n)));
  }, [rows, q, qs]);

  if (!rows) return <div className="formempty">Loading answers…</div>;
  return (
    <div className="formanswers">
      <div className="formansbar">
        <div className="formseg">
          <button className={view === 'summary' ? 'on' : ''} onClick={() => setView('summary')}>Summary</button>
          <button className={view === 'table' ? 'on' : ''} onClick={() => setView('table')}>Table</button>
        </div>
        <div className="formsearch"><Search {...I} /><input value={q} placeholder="Search answers" onChange={(e) => setQ(e.target.value)} /></div>
        <span className="formgrow" />
        <span className="formmuted">{rows.length} answer{rows.length === 1 ? '' : 's'}</span>
        <button className="iconbtn" title="Reload" onClick={() => void load()}><RefreshCw {...I} /></button>
        <button className="btn" disabled={!rows.length} onClick={async () => {
          const path = await freeName(dirName(docKey), `${stem(docKey)} answers.csv`);
          await fs.writeText(path, toCsv(doc, shown));
          onFiles();
          toast(`Saved ${path.split('/').pop()} (opens in Excel).`);
        }}><Download {...I} />Export CSV</button>
      </div>
      {!rows.length && <div className="formempty">No answers yet. Fill the form in on the Preview tab to try it.</div>}
      {!!rows.length && view === 'summary' && qs.map((x) => <Summary key={x.id} q={x} rows={shown} />)}
      {!!rows.length && view === 'table' && (
        <div className="formtablewrap">
          <table className="formtable">
            <thead><tr><th>Submitted</th>{qs.map((x) => <th key={x.id}>{x.label}</th>)}</tr></thead>
            <tbody>{shown.map((r) => (
              <tr key={r.path} onDoubleClick={() => onOpen(r.path)} title="Double-click to open this answer">
                <td>{new Date(r.at).toLocaleString()}</td>
                {qs.map((x) => <td key={x.id}>{asText(x, r.answers[x.id])}</td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Summary({ q, rows }: { q: Question; rows: SavedAnswer[] }) {
  const vals = rows.map((r) => r.answers[q.id]).filter((v) => !isEmpty(v));
  let body: React.ReactNode;
  if (['choice', 'dropdown', 'checkbox', 'yesno', 'rating', 'scale'].includes(q.type)) {
    const counts = new Map<string, number>();
    const keys = q.type === 'yesno' ? ['Yes', 'No'] : q.type === 'rating' ? Array.from({ length: q.max ?? 5 }, (_, i) => String(i + 1))
      : q.type === 'scale' ? Array.from({ length: Math.max(1, (q.max ?? 10) - (q.min ?? 1) + 1) }, (_, i) => String((q.min ?? 1) + i)) : [...(q.options ?? [])];
    keys.forEach((k) => counts.set(k, 0));
    for (const v of vals) for (const x of Array.isArray(v) ? v : [String(v)]) counts.set(x === '\u0000' ? 'Other' : x, (counts.get(x) ?? 0) + 1);
    const max = Math.max(1, ...counts.values());
    const nums = vals.map(Number).filter((n) => !Number.isNaN(n));
    body = <>
      {(q.type === 'rating' || q.type === 'scale') && nums.length > 0 && <div className="formavg">Average {(nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1)}</div>}
      {[...counts].map(([k, n]) => (
        <div key={k} className="formbar"><span className="formbarlabel">{q.type === 'rating' ? '★'.repeat(Number(k)) : k}</span><div className="formbartrack"><div style={{ width: `${(n / max) * 100}%` }} /></div><span className="formbarn">{n}</span></div>
      ))}
    </>;
  } else if (q.type === 'number') {
    const nums = vals.map(Number).filter((n) => !Number.isNaN(n));
    body = nums.length ? <div className="formavg">Average {(nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2)} · Low {Math.min(...nums)} · High {Math.max(...nums)} · Total {nums.reduce((a, b) => a + b, 0)}</div> : null;
  } else {
    body = <ul className="formlist">{vals.slice(0, 8).map((v, i) => <li key={i}>{asText(q, v)}</li>)}{vals.length > 8 && <li className="formmuted">…and {vals.length - 8} more (see Table)</li>}</ul>;
  }
  return (
    <div className="formcard">
      <div className="formqlabel">{q.label}</div>
      <div className="formmuted">{vals.length} of {rows.length} answered</div>
      {body}
    </div>
  );
}
