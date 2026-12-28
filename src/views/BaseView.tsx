// Database view (like Obsidian Bases): a table, board, cards or list of notes, built from their properties.
// Saved as a small .dbase file, so you can make as many as you want (Jobs, Projects, Reading list…).
// Cards, List, folding groups and the Table's totals row come with `baseViews` (Settings > Editor, on unless switched off).
// The math for totals and groups is in baseMath.ts (npm run test:bases).
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, BarChart3, CalendarDays, ChevronDown, ChevronRight, Columns3, Filter, GanttChart, KanbanSquare, LayoutGrid, List, Plus, Sigma, SlidersHorizontal, Table2, X } from 'lucide-react';
import type { PropDef, PropValue, Props } from '../lib/tags';
import { PropertyValue, guessDef, PRESETS } from '../ui/Properties';
import { chipStyle } from '../ui/Tags';
import { useSettings } from '../lib/settings';
import { openMenu } from '../ui/store';
import { useCover } from '../lib/coverUrl';
import Calendar from './Calendar';
import { asText, cleanTotals, fits, groupKeys, groupRows, total, totalKinds, TOTAL_LABEL, type TotalKind, rowsOf, sourceOf } from './baseMath';
import { cleanMore, cleanTemplates, linkNames, nest, workOut, workedNames, type Worked } from './baseMore';
import CalcEditor, { type CalcEdit } from './CalcEditor';
import Timeline from './Timeline';
import Chart from './Chart';
import { chartData, cleanChart, type Scale } from './baseTime';
import './bases.css';

export interface BaseConfig {
  drift: 1;
  folder: string; // '' = everywhere
  tag: string; // '' = any
  /** 'cards' and 'list' need `baseViews`; with it off (or in an older Drift) they open as Table / Board, and the file keeps the value. */
  view: 'table' | 'board' | 'cards' | 'list' | 'calendar' | 'timeline' | 'chart';
  columns: string[];
  sort: { key: string; dir: 1 | -1 };
  groupBy: string;
  filters: { key: string; op: 'is' | 'is not' | 'has' | 'empty' | 'not empty' | 'before' | 'after'; value: string }[];
  // Optional, added Nov 30, 2026 (baseViews). Older files don't have them; older Drifts leave them alone.
  cardProps?: string[]; // what Cards (up to 4) and List (first 3) show under the name; missing = the first Table columns
  totals?: Record<string, string>; // Table's bottom row: column -> TotalKind ('count', 'sum'…); checked with cleanTotals()
  dateBy?: string; // Calendar: the date property that places a page on a day (missing = due, or the first date property)
  folded?: string[]; // folded groups in Cards / List (group values; '' = the "No value" group)
  // Worked-out columns (Dec 18, 2026, the tables round; baseMore.ts). Never written into pages.
  formulas?: Record<string, string>; // column -> formula, worked out in this order
  backlinks?: Record<string, { from: string }>; // "Linked from" column -> the link property other pages point here with
  rollups?: Record<string, { via: string; prop: string; kind: string }>; // column -> total of `prop` over the pages linked through `via`
  startBy?: string; endBy?: string; timeScale?: 'day' | 'week' | 'month'; // Timeline: the dates a bar runs between, and how wide a day is
  chart?: { type: 'bar' | 'line' | 'donut'; by: string; value: string; how: 'sum' | 'avg' }; // Chart: what it counts (baseTime.ts cleanChart)
  subBy?: string; // Table: a link property that puts a page under another as a sub-item ('' = off)
  subShut?: string[]; // Table: parents whose sub-items are folded away (paths)
  templates?: { name: string; props: Props; body: string }[]; // New page ▾: ready-made pages (properties + starting words)
}
export const NEW_BASE: BaseConfig = { drift: 1, folder: 'Notes', tag: '', view: 'table', columns: ['status', 'due', 'category'], sort: { key: 'name', dir: 1 }, groupBy: 'status', filters: [] };

export interface BaseRow { path: string; name: string; props: Props; tags: string[]; modified?: number }

const MAX_CARD_PROPS = 4;
const GREY = '#9399B2'; // a tag or choice with no color of its own (the same grey the board always used)

/** One watcher per scroll box (Cards' `.bmany`): a card asks to be told when it comes within 300 px of the box's visible part,
 *  so covers are read just before they scroll in, and only for cards he gets to. */
const watchers = new WeakMap<Element, IntersectionObserver>();
const waiting = new Map<Element, () => void>();
function watcherFor(root: Element | null): IntersectionObserver {
  const key = root ?? document.documentElement;
  let w = watchers.get(key);
  if (!w) {
    const me: IntersectionObserver = new IntersectionObserver((list) => {
      for (const x of list) if (x.isIntersecting) { const f = waiting.get(x.target); waiting.delete(x.target); me.unobserve(x.target); f?.(); }
    }, { root, rootMargin: '300px' });
    w = me;
    watchers.set(key, w);
  }
  return w;
}
function useSeen<T extends Element>(root: React.RefObject<Element | null>): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T | null>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    if (typeof IntersectionObserver === 'undefined') { setSeen(true); return; }
    const w = watcherFor(root.current);
    waiting.set(el, () => setSeen(true));
    w.observe(el);
    return () => { waiting.delete(el); w.unobserve(el); };
  }, [seen, root]);
  return [ref, seen];
}

/** Pages whose `https:` cover Drift already showed before Cards existed: book pages (Books shelf) and article pages (Reading).
 *  Any other page may only use a picture inside the notes folder, so a synced or shared page can't make Drift fetch a remote
 *  picture just by being listed in a database. */
const REMOTE_COVER_TYPES = ['book', 'article'];
function CardCover({ row, root }: { row: BaseRow; root: React.RefObject<Element | null> }) {
  const raw = row.props.cover;
  let cover = typeof raw === 'string' && raw.trim() ? raw.trim() : null;
  if (cover && /^[a-z][a-z0-9+.-]*:/i.test(cover) && !(/^https:\/\//i.test(cover) && REMOTE_COVER_TYPES.includes(String(row.props.type ?? '')))) cover = null;
  return cover ? <CoverPicture key={cover} path={row.path} cover={cover} root={root} /> : null;
}
function CoverPicture({ path, cover, root }: { path: string; cover: string; root: React.RefObject<Element | null> }) {
  const [ref, seen] = useSeen<HTMLDivElement>(root);
  const [bad, setBad] = useState(false); // no such picture, or not a picture: show the card without one
  const url = useCover(path, seen && !bad ? cover : null, () => setBad(true));
  if (bad) return null;
  return <div ref={ref} className="bcover">{url && <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" draggable={false} onError={() => setBad(true)} />}</div>;
}

export default function BaseView({ config, rows, defs, folders, tags, tagColors, onConfig, onOpen, onSetProp, onSetProps, onDefs, onNew, readBody }: {
  config: BaseConfig; rows: BaseRow[]; defs: Record<string, PropDef>; folders: string[]; tags: string[]; tagColors: Record<string, string>;
  onConfig(c: BaseConfig): void; onOpen(path: string): void; onSetProp(path: string, key: string, v: PropValue): void;
  /** Several properties of one page in one write (two writes at once would lose one). */
  onSetProps(path: string, patch: Props): void;
  onDefs(d: Record<string, PropDef>): void; onNew(props: Props, body?: string): void;
  /** A page's words without its front matter (for Save as template). */
  readBody(path: string): Promise<string>;
}) {
  const [showFilters, setShowFilters] = useState(false);
  const more = useSettings().baseViews !== false;
  // Worked-out columns: formulas, Linked from, rollups (off = the plain columns only, the file keeps them).
  // Only this table's own pages are worked out (and can show a mistake); every page counts for links.
  const worked: Worked = useMemo(() => (more ? workOut(config, sourceOf(config, rows), rows) : { rows, errors: {}, kinds: {} }), [more, config, rows]);
  const calcNames = useMemo(() => (more ? workedNames(config) : []), [more, config]);
  const isCalc = (k: string) => calcNames.includes(k);
  const [editing, setEditing] = useState<CalcEdit | null>(null);
  // What shows. The file keeps whatever it says; with the setting off, Cards / List (or a name this Drift doesn't know) show as Table.
  const view: BaseConfig['view'] = config.view === 'board' || config.view === 'table' ? config.view : more && ['cards', 'list', 'calendar', 'timeline', 'chart'].includes(config.view) ? config.view : 'table';
  const set = (patch: Partial<BaseConfig>) => onConfig({ ...config, ...patch });
  const pageKeys = useMemo(() => [...new Set([...Object.keys(defs), ...rows.flatMap((r) => Object.keys(r.props)), ...PRESETS.map((p) => p.name)])].sort(), [defs, rows]);
  const allKeys = useMemo(() => [...new Set([...pageKeys, ...calcNames])].sort(), [pageKeys, calcNames]);
  const defOf = (k: string): PropDef => {
    const c = isCalc(k) ? worked.kinds[k] : undefined;
    if (c) return { type: c === 'links' ? 'multi' : c };
    if (isCalc(k)) return { type: 'text' };
    return defs[k] ?? PRESETS.find((p) => p.name === k)?.def ?? guessDef(rows.find((r) => r.props[k] !== undefined)?.props[k] ?? null);
  };
  const noteNames = useMemo(() => rows.map((r) => r.name), [rows]);
  const cardProps = (Array.isArray(config.cardProps) ? config.cardProps.filter((k) => typeof k === 'string') : config.columns).slice(0, MAX_CARD_PROPS);
  const folded = new Set(Array.isArray(config.folded) ? config.folded : []);
  const totals = useMemo(() => cleanTotals(config.totals), [config.totals]);

  const shown = useMemo(() => rowsOf(config, worked.rows), [worked, config]);

  const sortBy = (key: string) => set({ sort: { key, dir: config.sort.key === key ? (config.sort.dir === 1 ? -1 : 1) : 1 } });
  const arrow = (key: string) => (config.sort.key === key ? (config.sort.dir === 1 ? <ArrowUp className="icon" /> : <ArrowDown className="icon" />) : null);

  // The property groups come from. Cards / List may group by nothing (''); Board always has columns, so it falls back to its
  // usual default and never writes a page under an empty property name.
  const gk = view === 'board' ? config.groupBy || NEW_BASE.groupBy : config.groupBy;
  const groupDef = defOf(gk);
  const choiceNames = groupDef.options?.map((o) => o.name) ?? [];
  const colorOf = (g: string) => groupDef.options?.find((o) => o.name === g)?.color ?? GREY;
  const groups = view === 'board' ? groupKeys(shown, (r) => r.props[gk], choiceNames, true) : [];
  const grouped = (view === 'cards' || view === 'list') && config.groupBy ? groupRows(shown, (r) => r.props[config.groupBy], choiceNames) : null;
  const dates = pageKeys.filter((k) => defOf(k).type === 'date'); // worked-out dates can't be moved, so the Calendar uses real ones
  const dateBy = config.dateBy && dates.includes(config.dateBy) ? config.dateBy : dates.includes('due') ? 'due' : dates[0] ?? 'due';
  const startBy = config.startBy && dates.includes(config.startBy) ? config.startBy : dates.includes('start') ? 'start' : dateBy;
  const endBy = config.endBy !== undefined ? (config.endBy && dates.includes(config.endBy) ? config.endBy : '') : dates.includes('end') && startBy !== 'end' ? 'end' : dates.includes('due') && startBy !== 'due' ? 'due' : '';
  const scale: Scale = config.timeScale === 'day' || config.timeScale === 'month' ? config.timeScale : 'week';
  const chart = cleanChart(config.chart, config.groupBy || 'status');
  const numbers = allKeys.filter((k) => defOf(k).type === 'number');
  // Sub-items: pages under a parent page through a link property (Table only).
  const linkProps = pageKeys.filter((k) => defOf(k).type === 'link');
  const subBy = more && config.subBy && pageKeys.includes(config.subBy) ? config.subBy : '';
  const subShut = useMemo(() => new Set(Array.isArray(config.subShut) ? config.subShut : []), [config.subShut]);
  const tableRows = useMemo(() => (subBy ? nest(shown, subBy, subShut) : shown.map((row) => ({ row, depth: 0, kids: 0 }))), [shown, subBy, subShut]);
  const templates = cleanTemplates(config.templates);
  const toggleSub = (path: string) => { const n = new Set(subShut); if (n.has(path)) n.delete(path); else n.add(path); set({ subShut: [...n] }); };
  const addSub = (r: BaseRow) => onNew({ [subBy]: `[[${r.name}]]` });
  const newMenu = (e: React.MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const at = { clientX: r.left, clientY: r.bottom + 4, preventDefault() {}, stopPropagation() {} };
    openMenu(at, [
      { label: 'Blank page', run: () => onNew({}) },
      ...templates.map((t) => ({ label: t.name, hint: 'template', run: () => onNew({ ...t.props }, t.body) })),
      ...(templates.length ? ['sep' as const, { label: 'Remove a template…', run: () => openMenu(at, templates.map((t, i) => ({ label: `Remove "${t.name}"`, danger: true, run: () => set({ templates: (config.templates ?? []).filter((_, j) => j !== i) }) }))) }] : []),
      ...(!templates.length ? ['sep' as const, { label: 'Make one: right-click a page in the table › Save as template', disabled: true, run: () => {} }] : []),
    ]);
  };
  const saveTemplate = async (r: BaseRow) => {
    const body = await readBody(r.path).catch(() => '');
    // Its own properties only (worked-out columns aren't the page's), without the links that tie it to one parent or job.
    const own = rows.find((x) => x.path === r.path)?.props ?? {};
    const props: Props = {};
    for (const [k, v] of Object.entries(own)) if (k !== subBy && !(k === 'cover' || k === 'icon' || k === 'locked')) props[k] = v;
    let name = r.name, i = 2;
    while (templates.some((t) => t.name === name)) name = `${r.name} ${i++}`;
    set({ templates: [...(config.templates ?? []), { name, props, body }] });
  };
  const rowMenu = (e: React.MouseEvent, r: BaseRow) => {
    e.preventDefault();
    openMenu(e, [
      { label: 'Open', run: () => onOpen(r.path) },
      ...(subBy ? [{ label: 'Add a sub-item', run: () => addSub(r) }] : []),
      { label: 'Save as template', run: () => void saveTemplate(r) },
    ]);
  };
  const groupable = allKeys.filter((k) => ['select', 'checkbox', 'text'].includes(defOf(k).type) && !(view === 'board' && isCalc(k))); // a Board drop writes the value

  /** The total a column shows now: the saved one, if this Drift knows it and it still fits the column's type (Sum on a column
   *  that became text shows nothing; the choice stays in the file and comes back if the type does). */
  const totalOf = (k: string): TotalKind | undefined => (fits(totals[k], defOf(k).type) ? totals[k] : undefined);
  const totalWords: Record<string, string> = {};
  if (more && view === 'table') for (const k of config.columns) { const kind = totalOf(k); if (kind) totalWords[k] = total(kind, shown.map((r) => r.props[k])); }
  const pickTotal = (e: React.MouseEvent, k: string) => {
    const now = totalOf(k) ?? 'none';
    openMenu(e, totalKinds(defOf(k).type).map((kind) => ({
      label: TOTAL_LABEL[kind] + (kind !== 'none' && kind !== now ? `  ${total(kind, shown.map((r) => r.props[k]))}` : ''),
      icon: now === kind ? <span className="totdot on" /> : <span className="totdot" />,
      run: () => {
        // Start from the file's own map, so totals this Drift doesn't know (a later Drift's) stay; only this column changes.
        const saved = config.totals && typeof config.totals === 'object' && !Array.isArray(config.totals) ? config.totals : {};
        const next: Record<string, string> = { ...saved };
        if (kind === 'none') delete next[k]; else next[k] = kind;
        set({ totals: next });
      },
    })));
  };
  const toggleCardProp = (k: string) => {
    const now = cardProps.includes(k) ? cardProps.filter((x) => x !== k) : [...cardProps, k].slice(0, MAX_CARD_PROPS);
    set({ cardProps: now });
  };
  const toggleFold = (g: string) => {
    const next = new Set(folded);
    if (next.has(g)) next.delete(g); else next.add(g);
    set({ folded: [...next] });
  };
  const [picking, setPicking] = useState(false);
  const scroller = useRef<HTMLDivElement | null>(null); // Cards / List scroll box: the root for the cover watcher

  /** A property's value, read-only and quiet, for Cards and List. */
  const valueBit = (r: BaseRow, k: string) => {
    const v = r.props[k];
    if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) return null;
    const def = defOf(k);
    if (def.type === 'checkbox') return <span key={k} className="bval"><span className="bkey">{k}</span>{v === true || v === 'true' ? 'Yes' : 'No'}</span>;
    if (worked.kinds[k] === 'links') return <span key={k} className="bval"><span className="bkey">{k}</span><span className="btext">{linkNames(v).join(', ')}</span></span>;
    if (def.type === 'select' || def.type === 'multi') {
      const names = Array.isArray(v) ? v : [asText(v)];
      return <span key={k} className="bval"><span className="bkey">{k}</span>{names.map((n) => <span key={n} className="chip small" style={chipStyle(def.options?.find((o) => o.name === n)?.color ?? GREY)}>{n}</span>)}</span>;
    }
    return <span key={k} className="bval"><span className="bkey">{k}</span><span className="btext">{asText(v)}</span></span>;
  };

  /** A worked-out cell: page links you can click, or the value as words. */
  const calcCell = (r: BaseRow, k: string) => {
    const v = r.props[k];
    if (worked.kinds[k] === 'links') return linkNames(v).map((n) => <button key={n} className="linkchip" onClick={() => { const hit = rows.find((x) => x.name.toLowerCase() === n.toLowerCase()); if (hit) onOpen(hit.path); }}>{n}</button>);
    if (typeof v === 'boolean') return v ? 'Yes' : 'No';
    if (worked.kinds[k] === 'number' && typeof v === 'number') return v.toLocaleString(undefined, { maximumFractionDigits: 2 });
    return asText(v);
  };
  /** Right-click on a column's name: hide it, or change / delete a worked-out one. */
  const headMenu = (e: React.MouseEvent, k: string) => {
    const kind = cleanMore(config);
    const what: CalcEdit['kind'] | null = kind.formulas[k] !== undefined ? 'formula' : kind.backlinks[k] ? 'links' : kind.rollups[k] ? 'rollup' : null;
    openMenu(e, [
      ...(what ? [{ label: 'Change…', run: () => setEditing({ kind: what, name: k }) }] : []),
      { label: 'Hide this column', run: () => set({ columns: config.columns.filter((c) => c !== k) }) },
      ...(what ? ['sep' as const, { label: 'Delete this column', danger: true, run: () => dropCalc(k) }] : []),
    ]);
  };
  const dropCalc = (k: string) => {
    const strip = <T,>(m: Record<string, T> | undefined) => { if (!m) return m; const n = { ...m }; delete n[k]; return n; };
    set({ formulas: strip(config.formulas), backlinks: strip(config.backlinks), rollups: strip(config.rollups), columns: config.columns.filter((c) => c !== k) });
  };
  /** The editor saved a worked-out column (maybe renamed): put it in its list and in the table, and follow a rename. */
  const saveCalc = (old: string | undefined, name: string, patch: Partial<BaseConfig>) => {
    const ren = (k: string) => (old && k === old ? name : k);
    const without = <T,>(m: Record<string, T> | undefined) => { const n = { ...(m ?? {}) }; if (old) delete n[old]; return n; };
    const next: BaseConfig = { ...config, formulas: without(config.formulas), backlinks: without(config.backlinks), rollups: without(config.rollups) };
    if (patch.formulas) next.formulas = { ...next.formulas, ...patch.formulas };
    if (patch.backlinks) next.backlinks = { ...next.backlinks, ...patch.backlinks };
    if (patch.rollups) next.rollups = { ...next.rollups, ...patch.rollups };
    // A formula that used the old name keeps working: {Old name} / Old_name becomes the new name.
    if (old && old !== name && next.formulas) for (const [f, src] of Object.entries(next.formulas)) next.formulas[f] = src.split(`{${old}}`).join(`{${name}}`);
    if (old && old !== name && next.rollups) for (const r of Object.values(next.rollups)) if (r.via === old) r.via = name;
    const cols = config.columns.map(ren);
    next.columns = cols.includes(name) ? cols : [...cols, name];
    if (old && config.sort.key === old) next.sort = { ...config.sort, key: name };
    if (old && config.totals?.[old]) { const t = { ...config.totals }; t[name] = t[old]; delete t[old]; next.totals = t; }
    onConfig(next);
    setEditing(null);
  };
  const cardsOf = (list: BaseRow[]) => (
    <div className="bcards">
      {list.map((r) => (
        <button key={r.path} className="bcard" onClick={() => onOpen(r.path)} title={r.path}>
          <CardCover row={r} root={scroller} />
          <span className="bname">{r.name}</span>
          {cardProps.length > 0 && <span className="bprops">{cardProps.filter((k) => !(grouped && k === config.groupBy)).map((k) => valueBit(r, k))}</span>}
        </button>
      ))}
    </div>
  );
  const listOf = (list: BaseRow[]) => (
    <div className="blist">
      {list.map((r) => (
        <button key={r.path} className="brow" onClick={() => onOpen(r.path)} title={r.path}>
          <span className="bname">{r.name}</span>
          {cardProps.filter((k) => !(grouped && k === config.groupBy)).slice(0, 3).map((k) => valueBit(r, k))}
        </button>
      ))}
    </div>
  );
  const many = (list: BaseRow[]) => (view === 'cards' ? cardsOf(list) : listOf(list));

  return (
    <div className="base">
      <div className="basebar">
        <div className="segmented mini">
          <button className={view === 'table' ? 'on' : ''} onClick={() => set({ view: 'table' })}><Table2 className="icon" />Table</button>
          <button className={view === 'board' ? 'on' : ''} onClick={() => set({ view: 'board' })}><KanbanSquare className="icon" />Board</button>
          {more && <button className={view === 'cards' ? 'on' : ''} onClick={() => set({ view: 'cards' })}><LayoutGrid className="icon" />Cards</button>}
          {more && <button className={view === 'list' ? 'on' : ''} onClick={() => set({ view: 'list' })}><List className="icon" />List</button>}
          {more && <button className={view === 'calendar' ? 'on' : ''} onClick={() => set({ view: 'calendar' })}><CalendarDays className="icon" />Calendar</button>}
          {more && <button className={view === 'timeline' ? 'on' : ''} onClick={() => set({ view: 'timeline' })}><GanttChart className="icon" />Timeline</button>}
          {more && <button className={view === 'chart' ? 'on' : ''} onClick={() => set({ view: 'chart' })}><BarChart3 className="icon" />Chart</button>}
        </div>
        <label className="bsrc">From <select value={config.folder} onChange={(e) => set({ folder: e.target.value })}>
          <option value="">Everywhere</option>{folders.map((f) => <option key={f} value={f}>{f}</option>)}</select></label>
        <label className="bsrc">Tag <select value={config.tag} onChange={(e) => set({ tag: e.target.value })}>
          <option value="">Any</option>{tags.map((t) => <option key={t} value={t}>#{t}</option>)}</select></label>
        {view === 'board' && (
          <label>Group by <select value={gk} onChange={(e) => set({ groupBy: e.target.value })}>
            {[...new Set([...groupable, gk])].map((k) => <option key={k}>{k}</option>)}</select></label>
        )}
        {view === 'calendar' && dates.length > 1 && (
          <label>By <select value={dateBy} onChange={(e) => set({ dateBy: e.target.value })}>{dates.map((k) => <option key={k}>{k}</option>)}</select></label>
        )}
        {view === 'table' && more && (
          <label title="Put pages under another page through a link property">Sub-items <select value={subBy} onChange={(e) => set({ subBy: e.target.value })}>
            <option value="">Off</option>{linkProps.map((k) => <option key={k}>{k}</option>)}</select></label>
        )}
        {view === 'timeline' && (<>
          <label>Starts <select value={startBy} onChange={(e) => set({ startBy: e.target.value })}>{dates.map((k) => <option key={k}>{k}</option>)}</select></label>
          <label>Ends <select value={endBy} onChange={(e) => set({ endBy: e.target.value })}><option value="">(one day)</option>{dates.filter((k) => k !== startBy).map((k) => <option key={k}>{k}</option>)}</select></label>
          <div className="segmented mini">{(['day', 'week', 'month'] as Scale[]).map((sc) => <button key={sc} className={scale === sc ? 'on' : ''} onClick={() => set({ timeScale: sc })}>{sc[0].toUpperCase() + sc.slice(1)}s</button>)}</div>
        </>)}
        {view === 'chart' && (<>
          <div className="segmented mini">{(['bar', 'line', 'donut'] as const).map((t) => <button key={t} className={chart.type === t ? 'on' : ''} onClick={() => set({ chart: { ...chart, type: t } })}>{t === 'bar' ? 'Bars' : t === 'line' ? 'Line' : 'Donut'}</button>)}</div>
          <label>By <select value={chart.by} onChange={(e) => set({ chart: { ...chart, by: e.target.value } })}>{[...new Set([...allKeys, chart.by])].map((k) => <option key={k}>{k}</option>)}</select></label>
          <label>Shows <select value={chart.value === 'count' ? 'count' : `${chart.how}:${chart.value}`} onChange={(e) => {
            const v = e.target.value;
            set({ chart: v === 'count' ? { ...chart, value: 'count' } : { ...chart, how: v.startsWith('avg:') ? 'avg' : 'sum', value: v.slice(4) } });
          }}><option value="count">How many pages</option>
            {numbers.map((k) => <option key={'s' + k} value={`sum:${k}`}>Sum of {k}</option>)}
            {numbers.map((k) => <option key={'a' + k} value={`avg:${k}`}>Average of {k}</option>)}</select></label>
        </>)}
        {(view === 'cards' || view === 'list') && (
          <label>Group by <select value={config.groupBy} onChange={(e) => set({ groupBy: e.target.value, folded: [] })}>
            <option value="">None</option>{[...new Set([...groupable, ...(config.groupBy ? [config.groupBy] : [])])].map((k) => <option key={k}>{k}</option>)}</select></label>
        )}
        {(view === 'cards' || view === 'list') && (
          <button className={`chipbtn${picking ? ' on' : ''}`} onClick={() => setPicking((v) => !v)} title={view === 'cards' ? 'Pick what each card shows (up to 4)' : 'Pick what each row shows (the first 3)'}>
            <SlidersHorizontal className="icon" />Shows{cardProps.length ? ` (${view === 'list' ? Math.min(3, cardProps.length) : cardProps.length})` : ''}</button>
        )}
        <button className={`chipbtn${showFilters || config.filters.length ? ' on' : ''}`} onClick={() => setShowFilters((v) => !v)}><Filter className="icon" />Filters{config.filters.length ? ` (${config.filters.length})` : ''}</button>
        <span className="grow" />
        <span className="muted">{shown.length} {shown.length === 1 ? 'page' : 'pages'}</span>
        <span className="bnew">
          <button className="btn small primary" onClick={() => onNew({})}><Plus className="icon" />New page</button>
          {more && <button className="btn small primary bnewmore" title="New from a template" aria-label="New from a template" onClick={newMenu}><ChevronDown className="icon" /></button>}
        </span>
      </div>
      {picking && (view === 'cards' || view === 'list') && (
        <div className="bpick">
          <span className="muted">{view === 'cards' ? 'Each card shows (up to 4):' : 'Each row shows (the first 3):'}</span>
          {allKeys.filter((k) => k !== 'cover').map((k) => {
            const on = cardProps.includes(k);
            return <button key={k} className={`bpickchip${on ? ' on' : ''}`} disabled={!on && cardProps.length >= MAX_CARD_PROPS} onClick={() => toggleCardProp(k)}>{on ? `${cardProps.indexOf(k) + 1}. ` : ''}{k}</button>;
          })}
        </div>
      )}
      {showFilters && (
        <div className="filters">
          {config.filters.map((f, i) => (
            <div key={i} className="filterrow">
              <select value={f.key} onChange={(e) => set({ filters: config.filters.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)) })}>{allKeys.map((k) => <option key={k}>{k}</option>)}</select>
              <select value={f.op} onChange={(e) => set({ filters: config.filters.map((x, j) => (j === i ? { ...x, op: e.target.value as BaseConfig['filters'][0]['op'] } : x)) })}>
                {['is', 'is not', 'has', 'empty', 'not empty', 'before', 'after'].map((o) => <option key={o}>{o}</option>)}</select>
              {!['empty', 'not empty'].includes(f.op) && <input value={f.value} placeholder={defOf(f.key).type === 'date' ? '2026-12-31' : 'value'} onChange={(e) => set({ filters: config.filters.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })} />}
              <button className="iconbtn" onClick={() => set({ filters: config.filters.filter((_, j) => j !== i) })}><X className="icon" /></button>
            </div>
          ))}
          <button className="btn small" onClick={() => set({ filters: [...config.filters, { key: allKeys[0] ?? 'status', op: 'is', value: '' }] })}><Plus className="icon" />Add filter</button>
        </div>
      )}

      {editing && (
        <CalcEditor edit={editing} config={config} keys={pageKeys} calc={calcNames} linkKeys={pageKeys.filter((k) => defOf(k).type === 'link' || rows.some((r) => linkNames(r.props[k]).length))}
          sample={shown.slice(0, 3)} all={rows} onSave={saveCalc} onClose={() => setEditing(null)} />
      )}
      {view === 'table' ? (
        <div className="basetable">
          <table>
            <thead>
              <tr>
                <th onClick={() => sortBy('name')}>Name {arrow('name')}</th>
                {config.columns.map((k) => (
                  <th key={k} className={isCalc(k) ? 'calc' : undefined} onClick={() => sortBy(k)} onContextMenu={(e) => { e.preventDefault(); headMenu(e, k); }}
                    title={worked.errors[k] ? `This formula has a mistake: ${worked.errors[k]}` : isCalc(k) ? 'Worked out by Drift. Click to sort, right-click to change or hide' : 'Click to sort, right-click to hide'}>
                    {isCalc(k) && <Sigma className="icon calcmark" />}{k}{worked.errors[k] && <span className="calcerr"> ⚠</span>} {arrow(k)}</th>
                ))}
                <th>Tags</th>
                <th className="addcol">
                  <select value="" title="Show another property" onChange={(e) => {
                    const v = e.target.value;
                    if (v === '::formula' || v === '::links' || v === '::rollup') setEditing({ kind: v.slice(2) as CalcEdit['kind'] });
                    else if (v) set({ columns: [...config.columns, v] });
                  }}>
                    <option value="">+ Column</option>{allKeys.filter((k) => !config.columns.includes(k)).map((k) => <option key={k}>{k}</option>)}
                    {more && <optgroup label="Worked out by Drift">
                      <option value="::formula">New formula…</option>
                      <option value="::links">New Linked from…</option>
                      <option value="::rollup">New rollup…</option>
                    </optgroup>}</select>
                </th>
              </tr>
            </thead>
            <tbody>
              {tableRows.map(({ row: r, depth, kids }) => (
                <tr key={r.path} className={depth ? 'subrow' : undefined}>
                  <td className="namecell" onContextMenu={(e) => more && rowMenu(e, r)} style={depth ? { paddingLeft: 8 + depth * 18 } : undefined}>
                    {subBy && (kids
                      ? <button className="subfold" onClick={() => toggleSub(r.path)} aria-expanded={!subShut.has(r.path)} title={subShut.has(r.path) ? `Show ${kids} sub-item${kids === 1 ? '' : 's'}` : 'Fold the sub-items'}>
                          {subShut.has(r.path) ? <ChevronRight className="icon" /> : <ChevronDown className="icon" />}</button>
                      : <span className="subfold none" />)}
                    <button className="linkbtn" onClick={() => onOpen(r.path)}>{r.name}</button>
                    {subBy && kids > 0 && subShut.has(r.path) && <span className="subcount">{kids}</span>}
                    {subBy && <button className="subadd" title="Add a sub-item" onClick={() => addSub(r)}><Plus className="icon" /></button>}
                  </td>
                  {config.columns.map((k) => isCalc(k) ? (
                    <td key={k} className="calccell">{calcCell(r, k)}</td>
                  ) : (
                    <td key={k}>
                      <PropertyValue name={k} def={defOf(k)} value={r.props[k] ?? null} notes={noteNames} onChange={(v) => onSetProp(r.path, k, v)}
                        onAddOption={(o) => onDefs({ ...defs, [k]: { ...defOf(k), options: [...(defOf(k).options ?? []), { name: o, color: '#B4BEFE' }] } })} />
                    </td>
                  ))}
                  <td>{r.tags.map((t) => <span key={t} className="chip" style={chipStyle(tagColors[t] ?? GREY)}>{t}</span>)}</td>
                  <td />
                </tr>
              ))}
            </tbody>
            {more && shown.length > 0 && (
              <tfoot>
                <tr className="totals">
                  <td className="totname">Totals</td>
                  {config.columns.map((k) => (
                    <td key={k}>
                      <button className={`totbtn${totalOf(k) ? ' set' : ''}`} onClick={(e) => pickTotal(e, k)} title="Pick a total for this column">
                        {totalOf(k) ? <><span className="totkind">{TOTAL_LABEL[totalOf(k)!]}</span><b>{totalWords[k]}</b></> : <span className="totadd">Total</span>}
                      </button>
                    </td>
                  ))}
                  <td /><td />
                </tr>
              </tfoot>
            )}
          </table>
          {!shown.length && <div className="emptytree">No notes match. Add properties to notes (top of any note), or change the folder, tag or filters above.</div>}
        </div>
      ) : view === 'timeline' ? (
        <Timeline rows={shown} startBy={startBy} endBy={endBy} scale={scale}
          colorOf={(r) => (config.groupBy ? defOf(config.groupBy).options?.find((o) => o.name === asText(r.props[config.groupBy]))?.color : undefined)}
          onOpen={onOpen} onSet={(path, bar) => onSetProps(path, endBy ? { [startBy]: bar.start, [endBy]: bar.end } : { [startBy]: bar.start })} />
      ) : view === 'chart' ? (
        <Chart type={chart.type} what={chart.value === 'count' ? 'pages' : `${chart.how === 'avg' ? 'average' : 'sum'} of ${chart.value}`}
          data={chartData(shown, chart, defOf(chart.by).options ?? [], defOf(chart.by).type === 'date')} />
      ) : view === 'calendar' ? (
        <Calendar rows={shown} dateBy={dateBy} colorOf={(r) => (config.groupBy ? defOf(config.groupBy).options?.find((o) => o.name === asText(r.props[config.groupBy]))?.color : undefined)}
          onOpen={onOpen} onMove={(path, day) => onSetProp(path, dateBy, day)} onNew={(day) => onNew({ [dateBy]: day })} />
      ) : view === 'board' ? (
        <div className="board">
          {groups.map((g) => {
            const color = colorOf(g);
            const cards = shown.filter((r) => asText(r.props[gk]) === g);
            return (
              <div key={g || '__none'} className="boardcol"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { const path = e.dataTransfer.getData('text/drift-card'); if (path && gk) onSetProp(path, gk, g || null); }}>
                <div className="boardhead"><span className="chip" style={chipStyle(color)}>{g || 'No ' + gk}</span><span className="muted">{cards.length}</span></div>
                {cards.map((r) => (
                  <div key={r.path} className="card" draggable onDragStart={(e) => e.dataTransfer.setData('text/drift-card', r.path)} onClick={() => onOpen(r.path)}>
                    <div className="cardtitle">{r.name}</div>
                    <div className="cardmeta">
                      {config.columns.filter((k) => k !== gk && r.props[k] !== null && r.props[k] !== undefined && r.props[k] !== '' && !(Array.isArray(r.props[k]) && !(r.props[k] as string[]).length)).map((k) => <span key={k} className="muted">{k}: {worked.kinds[k] === 'links' ? linkNames(r.props[k]).join(', ') : asText(r.props[k])}</span>)}
                    </div>
                    {r.tags.length > 0 && <div>{r.tags.map((t) => <span key={t} className="chip small" style={chipStyle(tagColors[t] ?? GREY)}>{t}</span>)}</div>}
                  </div>
                ))}
                <button className="addcard" onClick={() => onNew(g && gk ? { [gk]: g } : {})}><Plus className="icon" />New</button>
              </div>
            );
          })}
          {!groupDef.options?.length && gk && <div className="emptytree"><Columns3 className="icon" /> "{gk}" has no choices yet. Add some on a note's properties, then they become columns here.</div>}
        </div>
      ) : (
        <div className={`bmany ${view}`} ref={scroller}>
          {!shown.length && <div className="emptytree">No notes match. Add properties to notes (top of any note), or change the folder, tag or filters above.</div>}
          {grouped
            ? grouped.map(({ key: g, rows: list }) => {
              const shut = folded.has(g);
              return (
                <section key={g || '__none'} className={`bgroup${shut ? ' shut' : ''}`}>
                  <button className="bghead" onClick={() => toggleFold(g)} aria-expanded={!shut} title={shut ? 'Show this group' : 'Fold this group'}>
                    {shut ? <ChevronRight className="icon" /> : <ChevronDown className="icon" />}
                    <span className="chip" style={chipStyle(colorOf(g))}>{g || 'No ' + config.groupBy}</span>
                    <span className="muted">{list.length}</span>
                  </button>
                  {!shut && many(list)}
                </section>
              );
            })
            : many(shown)}
        </div>
      )}
    </div>
  );
}
