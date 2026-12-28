// Small shared left-menu parts, apart from the menus themselves so each menu only loads when it's the one in use.
export const DRAG_TYPE = 'application/x-drift-path';
/** Several picked items dragged at once (JSON list of paths). */
export const DRAG_MANY = 'application/x-drift-paths';
export type SideFilter = 'all' | 'notes' | 'docs' | 'files';
export const SECTION_DIR: Record<SideFilter, string> = { all: '', notes: 'Notes', docs: 'Docs', files: 'Files' };
export const SECTIONS = ['Notes', 'Docs', 'Files'];
export interface SearchHit { path: string; name: string; folder: string; snippet?: string }

export function matchesFilter(path: string, f: SideFilter): boolean {
  return f === 'all' || path === SECTION_DIR[f] || path.startsWith(SECTION_DIR[f] + '/');
}

