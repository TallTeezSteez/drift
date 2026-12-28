// Screen layouts: desktop (mouse and keyboard), tablet (touch first, sidebar slides in, big buttons, write with a
// pen like paper) and phone (one thing at a time). "Auto" picks from the device: computers with a mouse or trackpad
// always stay desktop, even with a touchscreen.
import { useEffect, useState } from 'react';
import { getSettings, useSettings } from './settings';

export type Layout = 'desktop' | 'tablet' | 'phone';

const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
/** iPhone or iPad (iPads say "Macintosh" but have touch). */
export const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1);

export function detectLayout(pref = getSettings().layout ?? 'auto'): Layout {
  if (pref !== 'auto') return pref;
  if (typeof window === 'undefined') return 'desktop';
  const w = window.innerWidth, h = window.innerHeight;
  const touchOnly = !window.matchMedia('(any-pointer: fine)').matches && window.matchMedia('(pointer: coarse)').matches;
  if (Math.min(w, h) < 560 && (touchOnly || w < 560)) return 'phone';
  if (touchOnly || isIOS) return 'tablet';
  return 'desktop';
}

export function useLayout(): Layout {
  const pref = useSettings().layout ?? 'auto';
  const [layout, setLayout] = useState<Layout>(() => detectLayout(pref));
  useEffect(() => {
    const update = () => setLayout(detectLayout(pref));
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => { window.removeEventListener('resize', update); window.removeEventListener('orientationchange', update); };
  }, [pref]);
  useEffect(() => {
    document.documentElement.dataset.layout = layout;
    document.documentElement.dataset.ios = isIOS ? '1' : '';
  }, [layout]);
  return layout;
}

/** On touch screens, press and hold = right-click (menus for files, tabs, notes). */
export function installLongPress(): () => void {
  let timer = 0;
  let start: { x: number; y: number; target: EventTarget | null } | null = null;
  const cancel = () => { clearTimeout(timer); start = null; };
  const down = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    const t = e.target as HTMLElement;
    if (t.closest('.ink, input, textarea, .cm-content, .ProseMirror, .xterm')) return; // drawing and typing keep their own touch
    start = { x: e.clientX, y: e.clientY, target: e.target };
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      if (!start) return;
      start.target?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: start.x, clientY: start.y }));
      navigator.vibrate?.(10);
      start = null;
    }, 520);
  };
  const move = (e: PointerEvent) => { if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) cancel(); };
  window.addEventListener('pointerdown', down, true);
  window.addEventListener('pointermove', move, true);
  window.addEventListener('pointerup', cancel, true);
  window.addEventListener('pointercancel', cancel, true);
  return () => {
    window.removeEventListener('pointerdown', down, true);
    window.removeEventListener('pointermove', move, true);
    window.removeEventListener('pointerup', cancel, true);
    window.removeEventListener('pointercancel', cancel, true);
  };
}
