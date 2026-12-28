// Tiny shared UI state: right-click menu, confirm box, toast. Any part of the app can open them.
import { useSyncExternalStore, type ReactNode } from 'react';

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  run?: () => void;
  /** A page path: resting the mouse on the row shows the link preview card (src/lib/linkPreview.ts). */
  peek?: string;
}
export type MenuEntry = MenuItem | 'sep';

interface UIState {
  menu: { x: number; y: number; items: MenuEntry[] } | null;
  confirm: { title: string; body: string; ok: string; danger?: boolean; safe?: boolean; resolve(v: boolean): void } | null;
  prompt: { title: string; value: string; ok: string; resolve(v: string | null): void } | null;
  toast: string | null;
}

let state: UIState = { menu: null, confirm: null, prompt: null, toast: null };
const subs = new Set<() => void>();
function set(patch: Partial<UIState>) {
  state = { ...state, ...patch };
  subs.forEach((f) => f());
}
export function useUI(): UIState {
  return useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state);
}

export function openMenu(e: { clientX: number; clientY: number; preventDefault(): void; stopPropagation(): void }, items: MenuEntry[]) {
  e.preventDefault();
  e.stopPropagation();
  const x = Math.min(e.clientX, window.innerWidth - 230);
  const y = Math.max(8, Math.min(e.clientY, window.innerHeight - (items.length * 32 + 20)));
  set({ menu: { x, y, items } });
}
export function closeMenu() {
  if (state.menu) set({ menu: null });
}

/** `safe` = the cursor starts on Cancel: for a box that something outside the app opened, so a key he was already typing can't say yes. */
export function confirmBox(title: string, body: string, ok = 'OK', danger = false, safe = false): Promise<boolean> {
  return new Promise((resolve) => set({ confirm: { title, body, ok, danger, safe, resolve: (v) => { set({ confirm: null }); resolve(v); } } }));
}
export function promptBox(title: string, value: string, ok = 'Save'): Promise<string | null> {
  return new Promise((resolve) => set({ prompt: { title, value, ok, resolve: (v) => { set({ prompt: null }); resolve(v); } } }));
}

let toastTimer = 0;
export function toast(message: string) {
  set({ toast: message });
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => set({ toast: null }), 3200);
}
