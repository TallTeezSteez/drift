// "New from template": a gallery of designed templates (each in six looks and four colors, from designs.ts) plus
// the plain required formats (MLA, APA, Chicago, manuscripts) from templates.ts. Loaded only when opened.
import { useMemo, useRef, useState } from 'react';
import { LayoutTemplate, Search, X } from 'lucide-react';
import { TEMPLATES, fillTemplate, type DocTemplate } from '../lib/templates';
import { DESIGNS, DESIGN_GROUPS, LOOKS, PALETTES, fillDesign, lookById, render, type DesignSpec, type Group, type LookId } from '../lib/designs';
import { pageVars, type PageStyle } from '../lib/page';

type Tab = 'All' | Group | 'Formats';
type Pick = { kind: 'design'; spec: DesignSpec } | { kind: 'plain'; tpl: DocTemplate };
interface Choice { look: LookId; color: string }

const fill = (html: string) => fillDesign(fillTemplate(html));

function Page({ html, page, zoom }: { html: string; page: PageStyle; zoom: number }) {
  return (
    <div className={`tplpage${page.indent ? ' indented' : ''}${page.design ? ' dz' : ''}`} style={{ ...(pageVars(page) as React.CSSProperties), zoom }}
      dangerouslySetInnerHTML={{ __html: html || '<p class="muted">Empty page.</p>' }} />
  );
}

export default function TemplatePicker({ onPick, onClose }: {
  onPick(name: string, html: string, page: PageStyle): void;
  onClose(): void;
}) {
  const [tab, setTab] = useState<Tab>('All');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<Pick>({ kind: 'design', spec: DESIGNS[0] });
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [name, setName] = useState('');
  const nameIn = useRef<HTMLInputElement>(null);

  const choiceOf = (sp: DesignSpec): Choice => choices[sp.id] ?? { look: sp.look ?? 'modern', color: lookById(sp.look ?? 'modern').palettes[0] };
  const built = (sp: DesignSpec) => { const ch = choiceOf(sp); const r = render(sp, ch.look, ch.color); return { html: fill(r.html), page: r.page }; };

  const ql = q.trim().toLowerCase();
  const match = (n: string, d: string) => !ql || n.toLowerCase().includes(ql) || d.toLowerCase().includes(ql);
  const designs = DESIGNS.filter((d) => (tab === 'All' || tab === d.group) && match(d.name, d.desc));
  const plains = TEMPLATES.filter((t) => (tab === 'All' || tab === 'Formats' || (tab === 'School' && t.group === 'School')) && match(t.name, t.desc));
  const count = (g: Tab) => g === 'All' ? DESIGNS.length + TEMPLATES.length : g === 'Formats' ? TEMPLATES.length : DESIGNS.filter((d) => d.group === g).length;

  const cur = useMemo(() => (sel.kind === 'design' ? built(sel.spec) : { html: fill(sel.tpl.html), page: sel.tpl.page }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sel, choices]);
  const selName = sel.kind === 'design' ? sel.spec.name : sel.tpl.name;
  const make = (p: Pick = sel) => {
    const out = p.kind === 'design' ? built(p.spec) : { html: fill(p.tpl.html), page: p.tpl.page };
    const n = p.kind === 'design' ? p.spec.name : p.tpl.name;
    onPick(name.trim() || n, out.html, out.page);
  };
  const setChoice = (sp: DesignSpec, patch: Partial<Choice>) => {
    const ch = { ...choiceOf(sp), ...patch };
    if (patch.look && !lookById(patch.look).palettes.includes(ch.color)) ch.color = lookById(patch.look).palettes[0];
    setChoices((m) => ({ ...m, [sp.id]: ch }));
  };
  const isSel = (id: string) => (sel.kind === 'design' ? sel.spec.id : sel.tpl.id) === id;

  return (
    <div className="scrim" onMouseDown={onClose}>
      <div className="dialog tpl gallery" onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => { if (e.key === 'Escape') onClose(); if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'BUTTON') { e.preventDefault(); make(); } }}>
        <header><LayoutTemplate className="icon" />New from a template<span className="grow" /><button className="iconbtn" onClick={onClose}><X className="icon" /></button></header>
        <div className="galbody">
          <nav className="galnav">
            <label className="galsearch"><Search className="icon" /><input type="text" placeholder="Search templates" value={q} onChange={(e) => setQ(e.target.value)} /></label>
            {(['All', ...DESIGN_GROUPS, 'Formats'] as Tab[]).map((g) => (
              <button key={g} className={`galtab${tab === g ? ' on' : ''}`} onClick={() => setTab(g)}>
                {g === 'Formats' ? 'Required formats' : g}<span className="galcount">{count(g)}</span>
              </button>
            ))}
          </nav>
          <div className="galgrid">
            {designs.map((d) => {
              const b = built(d);
              return (
                <button key={d.id} className={`galcard${isSel(d.id) ? ' on' : ''}`} title={d.desc}
                  onClick={() => { setSel({ kind: 'design', spec: d }); nameIn.current?.focus(); }}
                  onDoubleClick={() => make({ kind: 'design', spec: d })}>
                  <div className="galthumb"><Page html={b.html} page={b.page} zoom={0.22} /></div>
                  <span className="galname">{d.name}</span>
                  <span className="galsub">{lookById(choiceOf(d).look).name} · {d.group}</span>
                </button>
              );
            })}
            {plains.length > 0 && <h4 className="galsec">Required formats <span className="muted">— exact style-guide format, no looks</span></h4>}
            {plains.map((t) => (
              <button key={t.id} className={`galcard${isSel(t.id) ? ' on' : ''}`} title={t.desc}
                onClick={() => { setSel({ kind: 'plain', tpl: t }); nameIn.current?.focus(); }}
                onDoubleClick={() => make({ kind: 'plain', tpl: t })}>
                <div className="galthumb"><Page html={fill(t.html)} page={t.page} zoom={0.22} /></div>
                <span className="galname">{t.name}</span>
                <span className="galsub">{t.group}</span>
              </button>
            ))}
            {!designs.length && !plains.length && <p className="muted" style={{ padding: 20 }}>No templates match “{q}”.</p>}
          </div>
          <aside className="galside">
            <div className="galpreview"><Page html={cur.html} page={cur.page} zoom={0.4} /></div>
            <div className="galname big">{selName}</div>
            <p className="muted" style={{ margin: '2px 0 10px' }}>{sel.kind === 'design' ? sel.spec.desc : sel.tpl.desc}</p>
            {sel.kind === 'design' ? (() => {
              const ch = choiceOf(sel.spec);
              const look = lookById(ch.look);
              return (
                <>
                  <h4 className="sechead">Look</h4>
                  <div className="lookchips">
                    {LOOKS.map((l) => (
                      <button key={l.id} className={`lookchip${l.id === ch.look ? ' on' : ''}`} title={l.blurb} onClick={() => setChoice(sel.spec, { look: l.id })}
                        style={{ fontFamily: `'${l.head}'` }}>{l.name}</button>
                    ))}
                  </div>
                  <p className="muted small">{look.blurb}</p>
                  <h4 className="sechead">Color</h4>
                  <div className="swatches">
                    {look.palettes.map((id) => (
                      <button key={id} className={`swatch${id === ch.color ? ' on' : ''}`} title={PALETTES[id].name} aria-label={PALETTES[id].name}
                        style={{ background: `linear-gradient(135deg, ${PALETTES[id].d} 50%, ${PALETTES[id].a} 50%)` }} onClick={() => setChoice(sel.spec, { color: id })} />
                    ))}
                  </div>
                </>
              );
            })() : <p className="muted small">Follows the style guide exactly, so it has no looks or colors.</p>}
            <div className="field" style={{ borderBottom: 0 }}>
              <label>Name</label>
              <input ref={nameIn} type="text" value={name} placeholder={selName} onChange={(e) => setName(e.target.value)} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn" onClick={onClose}>Cancel</button>
              <button className="btn primary" onClick={() => make()}>Create</button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
