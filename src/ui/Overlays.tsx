import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, FileText, Keyboard, NotebookPen, X, Zap } from 'lucide-react';
import { closeMenu, useUI } from './store';

/** A menu that would stick out of the window is pulled back in (menus are as wide as their longest line). */
function keepIn(el: HTMLDivElement | null) {
  if (!el) return;
  const r = el.getBoundingClientRect(), k = r.width / (el.offsetWidth || 1) || 1;
  const dx = r.right - (window.innerWidth - 8), dy = r.bottom - (window.innerHeight - 8);
  if (dx > 0) el.style.left = `${Math.max(8, el.offsetLeft - dx / k)}px`;
  if (dy > 0) el.style.top = `${Math.max(8, el.offsetTop - dy / k)}px`;
}
/** Right-click menu, confirm box, rename box and toast. Rendered once at the top of the app. */
export function GlobalLayers() {
  const ui = useUI();
  useEffect(() => {
    const close = () => closeMenu();
    window.addEventListener('mousedown', close);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    return () => { window.removeEventListener('mousedown', close); window.removeEventListener('blur', close); window.removeEventListener('resize', close); };
  }, []);
  return (
    <>
      {ui.menu && (
        <div className="menu" ref={keepIn} style={{ left: ui.menu.x, top: ui.menu.y }} onMouseDown={(e) => e.stopPropagation()} role="menu">
          {ui.menu.items.map((it, i) =>
            it === 'sep' ? <hr key={i} /> : (
              <button key={i} role="menuitem" className={it.danger ? 'danger' : ''} disabled={it.disabled} data-peek={it.peek}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => { closeMenu(); it.run?.(); }}>
                {it.icon}<span>{it.label}</span>{it.hint && <span className="hint">{it.hint}</span>}
              </button>
            ))}
        </div>
      )}
      {ui.confirm && (
        <div className="scrim" onMouseDown={() => ui.confirm!.resolve(false)}>
          <div className="dialog" style={{ width: 420 }} onMouseDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => { if (e.key === 'Escape') ui.confirm!.resolve(false); }}>
            <header>{ui.confirm.title}</header>
            <div className="bodypad">{ui.confirm.body}</div>
            <footer>
              <span className="grow" />
              <button className="btn" autoFocus={!!ui.confirm.safe} onClick={() => ui.confirm!.resolve(false)}>Cancel</button>
              <button className="btn primary" autoFocus={!ui.confirm.safe} style={ui.confirm.danger ? { background: 'var(--red)', borderColor: 'var(--red)' } : undefined}
                onClick={() => ui.confirm!.resolve(true)}>{ui.confirm.ok}</button>
            </footer>
          </div>
        </div>
      )}
      {ui.prompt && <PromptBox key={ui.prompt.title} />}
      {ui.toast && <div className="toast" role="status">{ui.toast}</div>}
    </>
  );
}

function PromptBox() {
  const ui = useUI();
  const p = ui.prompt!;
  const [v, setV] = useState(p.value);
  return (
    <div className="scrim" onMouseDown={() => p.resolve(null)}>
      <div className="dialog" style={{ width: 420 }} onMouseDown={(e) => e.stopPropagation()}>
        <header>{p.title}</header>
        <div className="bodypad">
          <input autoFocus value={v} onChange={(e) => setV(e.target.value)} onFocus={(e) => e.target.select()}
            onKeyDown={(e) => { if (e.key === 'Enter') p.resolve(v); if (e.key === 'Escape') p.resolve(null); }}
            style={{ width: '100%', height: 36, padding: '0 10px', border: '1px solid var(--line)', borderRadius: 8, background: 'var(--ground)' }} />
        </div>
        <footer><span className="grow" /><button className="btn" onClick={() => p.resolve(null)}>Cancel</button><button className="btn primary" onClick={() => p.resolve(v)}>{p.ok}</button></footer>
      </div>
    </div>
  );
}
