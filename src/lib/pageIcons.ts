// Pages with their own icon (`icon:` in the front matter, src/editors/pageTools.ts) show it wherever a file icon would be
// (KindIcon in src/fresh/bits.tsx, the tabs). Tiny on purpose: App.tsx loads it at startup.
import { useSyncExternalStore } from 'react';
import type { Props } from './tags';

let icons: Record<string, string> = {};
const subs = new Set<() => void>();
/** App.tsx hands over every page's properties whenever they change. */
export function setPageIcons(props: Record<string, Props>) {
  const next: Record<string, string> = {};
  for (const [k, v] of Object.entries(props)) if (typeof v?.icon === 'string' && v.icon) next[k] = v.icon;
  const a = Object.keys(next), b = Object.keys(icons);
  if (a.length === b.length && a.every((k) => icons[k] === next[k])) return;
  icons = next;
  for (const f of subs) f();
}
const watch = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const usePageIcon = (path: string) => useSyncExternalStore(watch, () => icons[path] ?? '');
export const pageIcon = (path: string) => icons[path] ?? '';
