// Grammar in the app's small text boxes: the quick note, the Inbox jot box on Home, the pinned quick-note window,
// doc comments, form questions and answers. A text box can't hold underlines itself, so while one has the cursor a
// see-through copy of its text sits exactly on top of it and carries them. Nothing in those boxes' own code changes.
import { openCard, register, schedule, setActive, unregister, type Adapter, type UiFinding } from './controller';
import type { TextEdit } from './engine';
import './grammar.css';

/** Text boxes that are not prose: share codes, text on a drawing, the terminal, and anything marked data-nogrammar. */
const SKIP = '.sharecode, .ink-edit, .xterm textarea, .gr-panel textarea, [data-nogrammar], [data-nogrammar] textarea';
/** Everything that decides where each letter lands. */
const COPY = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariant', 'fontStretch', 'lineHeight', 'letterSpacing', 'wordSpacing', 'textTransform',
  'textIndent', 'textAlign', 'tabSize', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'direction', 'wordBreak'] as const;

let count = 0;

class Box {
  readonly adapter: Adapter;
  private layer = document.createElement('div');
  private inner = document.createElement('div');
  private findings: UiFinding[] = [];
  private timer = 0;
  private spell: boolean;
  private watch: ResizeObserver;
  private stop: (() => void)[] = [];

  constructor(readonly el: HTMLTextAreaElement) {
    const key = `box:${++count}`;
    this.layer.className = 'gr-boxlayer';
    this.layer.setAttribute('aria-hidden', 'true');
    this.layer.appendChild(this.inner);
    document.body.appendChild(this.layer);
    // The browser's own red squiggles would double up with ours.
    this.spell = el.spellcheck;
    el.spellcheck = false;

    const on = <K extends keyof HTMLElementEventMap>(type: K, f: (e: HTMLElementEventMap[K]) => void) => { el.addEventListener(type, f); this.stop.push(() => el.removeEventListener(type, f)); };
    on('input', () => { this.findings = []; this.draw(); schedule(this.adapter); });
    on('scroll', () => this.place());
    on('click', () => {
      if (el.selectionStart !== el.selectionEnd) return;
      const at = el.selectionStart;
      const f = this.findings.find((x) => x.start <= at && at <= x.end && !x.tags.includes('document'));
      if (f) openCard(this.adapter, f.id);
    });
    const move = () => this.place();
    window.addEventListener('scroll', move, true);
    window.addEventListener('resize', move);
    this.stop.push(() => { window.removeEventListener('scroll', move, true); window.removeEventListener('resize', move); });
    this.watch = new ResizeObserver(move);
    this.watch.observe(el);
    // Dialogs slide in, and a box can be taken off the page without losing focus first.
    this.timer = window.setInterval(() => { if (el.isConnected) this.place(); else closeBox(this); }, 250);

    const replace = (from: number, to: number, text: string) => {
      el.focus();
      el.setSelectionRange(from, to);
      // Typed in the way a person would, so the box's own undo and its React handler both see it.
      if (!document.execCommand(text ? 'insertText' : 'delete', false, text)) {
        el.setRangeText(text, from, to, 'end');
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    };
    const applyEdits = (base: number, source: string, edits: TextEdit[]) => {
      if (el.value.slice(base, base + source.length) !== source) return false;
      for (const e of [...edits].sort((a, b) => b.start - a.start)) replace(base + e.start, base + e.end, e.text);
      return true;
    };
    this.adapter = {
      key: () => key,
      kind: () => 'txt',
      snapshot: () => ({ text: el.value }),
      show: (findings) => { this.findings = findings; this.draw(); },
      prune: (keep) => { this.findings = this.findings.filter((f) => keep.has(f.id)); this.draw(); },
      range: (id) => { const f = this.findings.find((x) => x.id === id); return f ? { from: f.start, to: f.end } : null; },
      textAt: (from, to) => el.value.slice(Math.max(0, from), Math.max(0, to)),
      rect: (id) => {
        const r = this.inner.querySelector(`[data-gr="${id}"]`)?.getBoundingClientRect();
        return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
      },
      replace,
      replaceMany: (list) => { for (const x of [...list].sort((a, b) => b.from - a.from)) replace(x.from, x.to, x.text); },
      caret: () => el.selectionStart,
      reveal: (id) => { const f = this.findings.find((x) => x.id === id); if (f) { el.focus(); el.setSelectionRange(f.start, f.start); } },
      target: () => {
        const from = el.selectionStart, to = el.selectionEnd;
        if (from !== to) { const text = el.value.slice(from, to); return { text, scope: 'selection', apply: (edits) => applyEdits(from, text, edits) }; }
        const text = el.value;
        return { text, scope: 'page', apply: (edits) => applyEdits(0, text, edits) };
      },
      hasFocus: () => document.activeElement === el,
    };
    this.place();
    register(this.adapter);
    setActive(this.adapter);
  }

  /** Put the see-through copy exactly over the box, scrolled the same way. */
  private place(): void {
    const el = this.el;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    // The browser preview sizes the app with CSS zoom; places come back in screen pixels.
    const z = parseFloat(document.documentElement.style.zoom || '1') || 1;
    const s = this.layer.style;
    s.left = `${r.left / z + el.clientLeft}px`;
    s.top = `${r.top / z + el.clientTop}px`;
    s.width = `${el.clientWidth}px`;
    s.height = `${el.clientHeight}px`;
    const i = this.inner.style;
    for (const k of COPY) i[k] = cs[k];
    i.transform = `translate(${-el.scrollLeft}px, ${-el.scrollTop}px)`;
  }

  private draw(): void {
    const text = this.el.value;
    const marks = this.findings.filter((f) => !f.tags.includes('document') && f.end <= text.length).sort((a, b) => a.start - b.start);
    const parts: Node[] = [];
    let at = 0;
    for (const f of marks) {
      if (f.start < at) continue; // one underline per stretch of words
      if (f.start > at) parts.push(document.createTextNode(text.slice(at, f.start)));
      const span = document.createElement('span');
      span.className = `gr-mark gr-${f.category}`;
      span.dataset.gr = f.id;
      span.textContent = text.slice(f.start, f.end);
      parts.push(span);
      at = f.end;
    }
    // The last line needs something on it to take up room when the text ends with Enter.
    parts.push(document.createTextNode(`${text.slice(at)}​`));
    this.inner.replaceChildren(...parts);
  }

  close(): void {
    window.clearInterval(this.timer);
    this.watch.disconnect();
    for (const f of this.stop) f();
    this.el.spellcheck = this.spell;
    unregister(this.adapter);
    this.layer.remove();
  }
}

let open: Box | null = null;
function closeBox(box: Box): void {
  box.close();
  if (open === box) open = null;
}

/** Start checking whichever text box has the cursor. Returns a function that stops it. */
export function watchBoxes(): () => void {
  const onFocus = (e: FocusEvent) => {
    const el = e.target as HTMLElement | null;
    if (el instanceof HTMLTextAreaElement && !el.matches(SKIP) && !el.readOnly && !el.disabled) {
      if (open?.el === el) { setActive(open.adapter); return; }
      if (open) closeBox(open);
      open = new Box(el);
    } else if (open && !el?.closest?.('.gr-card, .gr-panel')) {
      // The cursor went somewhere else (not into the Grammar card or panel): this box is done.
      closeBox(open);
    }
  };
  // The cursor left the box for nowhere in particular (a click on empty space, another window): done too, a moment
  // later, unless it came straight back or went into the Grammar card or panel.
  const onBlur = (e: FocusEvent) => {
    const box = open;
    if (!box || e.target !== box.el || (e.relatedTarget as HTMLElement | null)?.closest?.('.gr-card, .gr-panel')) return;
    window.setTimeout(() => {
      const at = document.activeElement;
      if (open === box && at !== box.el && !at?.closest?.('.gr-card, .gr-panel')) closeBox(box);
    }, 150);
  };
  document.addEventListener('focusin', onFocus, true);
  document.addEventListener('focusout', onBlur, true);
  const now = document.activeElement;
  if (now instanceof HTMLTextAreaElement) onFocus({ target: now } as unknown as FocusEvent);
  return () => { document.removeEventListener('focusin', onFocus, true); document.removeEventListener('focusout', onBlur, true); if (open) closeBox(open); };
}
