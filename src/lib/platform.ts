// Windows vs Mac: shortcuts are shown the way each system writes them (Ctrl+Shift+N on Windows, ⇧⌘N on a Mac),
// and on a Mac the window buttons are Apple's own, on the left. The keys themselves already work both ways:
// Drift treats Cmd on a Mac like Ctrl on Windows.
import { isIOS } from './layout';

const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
export const isMac = /Macintosh|Mac OS X/.test(ua) && !isIOS;
export const isWindows = /Windows/.test(ua);

const MAC_KEY: Record<string, string> = { Ctrl: '⌘', Alt: '⌥', Shift: '⇧', Enter: '↩', Backspace: '⌫', Delete: '⌦', Tab: '⇥', Escape: '⎋', PageUp: '⇞', PageDown: '⇟' };
const MAC_ORDER = ['⌃', '⌥', '⇧', '⌘'];

/** "Ctrl+Shift+N" -> "⇧⌘N" on a Mac; unchanged on Windows. */
export function fmtKeys(keys: string): string {
  if (!isMac || !keys) return keys;
  return keys.replace(/\b(?:(?:Ctrl|Alt|Shift)\+)+[^\s,)]+/g, (combo) => {
    const parts = combo.split('+');
    const key = parts.pop()!;
    const mods = parts.map((m) => MAC_KEY[m] ?? m).sort((a, b) => MAC_ORDER.indexOf(a) - MAC_ORDER.indexOf(b));
    return mods.join('') + (MAC_KEY[key] ?? key);
  });
}

/** On a Mac, rewrite shortcut text everywhere it shows: tooltips, menu hints, key caps and the shortcut sheet. */
export function installMacKeyLabels(): void {
  if (!isMac || typeof document === 'undefined') return;
  const fixTitle = (el: Element) => {
    const t = el.getAttribute('title');
    if (t && /(Ctrl|Alt|Shift)\+/.test(t)) { const f = fmtKeys(t); if (f !== t) el.setAttribute('title', f); }
  };
  const fixText = (n: Node) => {
    const p = n.parentElement;
    if (!p || !n.nodeValue || !/(Ctrl|Alt|Shift)\+/.test(n.nodeValue)) return;
    if (p.closest('.cm-content, .ProseMirror, textarea, input, .preview, .xterm')) return; // never touch your own writing
    const f = fmtKeys(n.nodeValue);
    if (f !== n.nodeValue) n.nodeValue = f;
  };
  const walk = (root: Node) => {
    if (root.nodeType === 3) return fixText(root);
    if (root.nodeType !== 1) return;
    const el = root as Element;
    fixTitle(el);
    el.querySelectorAll('[title]').forEach(fixTitle);
    const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let t = tw.nextNode(); t; t = tw.nextNode()) fixText(t);
  };
  const mo = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'attributes' && m.target.nodeType === 1) fixTitle(m.target as Element);
      else if (m.type === 'characterData') fixText(m.target);
      else m.addedNodes.forEach(walk);
    }
  });
  mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['title'] });
  walk(document.body);
  document.documentElement.classList.add('mac');
}
