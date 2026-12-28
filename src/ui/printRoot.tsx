import { createPortal } from 'react-dom';

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** The hidden print copy lives outside the app so printing never shows the sidebar or toolbars. */
export function PrintRoot() {
  return createPortal(<><style id="print-page-style" /><div id="print-root" /></>, document.body);
}
