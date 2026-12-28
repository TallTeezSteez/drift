/** Dialog keys and focus that work no matter where the cursor was left.
 *  - When a dialog opens and the cursor is still in the page behind (Settings from the gear or Ctrl+,), the cursor
 *    moves into the dialog, so typing can't land in the note behind it.
 *  - Escape closes the top dialog (same as clicking outside it), even when the note behind would grab Escape
 *    first (text selected in a note did that). The cursor then goes back where it was.
 *  - Tab moves into the dialog instead of walking the page behind it.
 *  Costs nothing while typing: dialogs are spotted by their opening animation, not by watching the page.
 *  Shared copy for the other apps: theme/dialog-keys.js. Keep the two in step. */
const FOCUSABLE = 'input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';

let before: HTMLElement | null = null; // where the cursor was when the top dialog opened
let lastOutside: HTMLElement | null = null; // the last place the cursor sat outside any dialog

const topScrim = () => {
  const all = document.querySelectorAll<HTMLElement>('.scrim');
  return all[all.length - 1] ?? null;
};

/** Move the cursor into a dialog that just opened, unless it already put it somewhere inside itself. */
function enter(scrim: HTMLElement) {
  before = lastOutside; // a dialog that focuses its own text box (Ctrl+K) moved the cursor before this runs
  if (scrim.contains(document.activeElement)) return;
  const box = scrim.querySelector<HTMLElement>('.dialog') ?? scrim;
  if (!box.hasAttribute('tabindex')) box.setAttribute('tabindex', '-1');
  box.focus({ preventScroll: true });
}

/** After a dialog closes, put the cursor back where it was (if nothing else took it). */
function restoreSoon() {
  const back = before;
  requestAnimationFrame(() => {
    if (topScrim()) return;
    if (back?.isConnected && (document.activeElement === document.body || !document.activeElement)) back.focus({ preventScroll: true });
    before = null;
  });
}

export function installDialogKeys() {
  // Remember where the cursor was outside dialogs. Fires only when the cursor moves, never per key.
  document.addEventListener('focusin', (e) => {
    const el = e.target as HTMLElement;
    if (el instanceof HTMLElement && !el.closest('.scrim')) lastOutside = el;
  });
  // Every .scrim plays the theme's "theme-scrim" animation when it appears (a 1 ms one with Reduce Motion).
  document.addEventListener('animationstart', (e) => {
    if (e.animationName !== 'theme-scrim') return;
    const scrim = e.target as HTMLElement;
    if (scrim.classList?.contains('scrim')) enter(scrim);
  });

  // Capture phase: runs before the editor behind the dialog gets the key.
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' && e.key !== 'Tab') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const top = topScrim();
    if (!top) return;
    if (top.contains(document.activeElement)) {
      // The dialog handles its own keys (a text box inside it may use Escape first). Just bring the cursor back after.
      if (e.key === 'Escape') restoreSoon();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Tab') {
      top.querySelector<HTMLElement>(FOCUSABLE)?.focus();
      return;
    }
    top.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    restoreSoon();
  }, true);
}
