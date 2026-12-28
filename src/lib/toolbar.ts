// Toolbar menu (top bar): pick which buttons show on the note and doc toolbars.
// Buttons are found by their tooltip text, so the editors don't need to know about this. Hidden ones are
// hidden with one small style rule; nothing else changes.

export interface TbItem { key: string; label: string; match: string[] } // match: tooltip starts with any of these
export const NOTE_TB: TbItem[] = [
  { key: 'h1', label: 'Heading 1', match: ['Heading 1'] },
  { key: 'h2', label: 'Heading 2', match: ['Heading 2'] },
  { key: 'h3', label: 'Heading 3', match: ['Heading 3'] },
  { key: 'bold', label: 'Bold', match: ['Bold'] },
  { key: 'italic', label: 'Italic', match: ['Italic'] },
  { key: 'strike', label: 'Strikethrough', match: ['Strikethrough'] },
  { key: 'color', label: 'Text color', match: ['Text color'] },
  { key: 'bullets', label: 'Bullet list', match: ['Bullet list'] },
  { key: 'numbers', label: 'Numbered list', match: ['Numbered list'] },
  { key: 'check', label: 'Checklist', match: ['Checklist'] },
  { key: 'quote', label: 'Quote', match: ['Quote'] },
  { key: 'code', label: 'Code', match: ['Code'] },
  { key: 'link', label: 'Link', match: ['Link'] },
  { key: 'picture', label: 'Insert picture', match: ['Insert picture'] },
  { key: 'highlight', label: 'Highlight', match: ['Highlight'] },
  { key: 'table', label: 'Table', match: ['Insert a table'] },
  { key: 'cleanup', label: 'Clean up text', match: ['Clean up text'] },
  { key: 'more', label: 'All markdown (···)', match: ['All markdown'] },
  { key: 'font', label: 'Font', match: ['Font'] },
  { key: 'size', label: 'Text size', match: ['Text size'] },
  { key: 'outline', label: 'Outline', match: ['Outline'] },
  { key: 'preview', label: 'Preview', match: ['Preview'] },
  { key: 'history', label: 'Version history', match: ['Version history'] },
  { key: 'makedoc', label: 'Make a doc', match: ['Turn this into a Word-style document'] },
];
export const DOC_TB: TbItem[] = [
  { key: 'undo', label: 'Undo', match: ['Undo'] },
  { key: 'redo', label: 'Redo', match: ['Redo'] },
  { key: 'style', label: 'Style (headings)', match: ['Style'] },
  { key: 'font', label: 'Font', match: ['Font'] },
  { key: 'size', label: 'Font size', match: ['Font size'] },
  { key: 'bold', label: 'Bold', match: ['Bold'] },
  { key: 'italic', label: 'Italic', match: ['Italic'] },
  { key: 'underline', label: 'Underline', match: ['Underline'] },
  { key: 'strike', label: 'Strikethrough', match: ['Strikethrough'] },
  { key: 'sup', label: 'Superscript', match: ['Superscript'] },
  { key: 'sub', label: 'Subscript', match: ['Subscript'] },
  { key: 'color', label: 'Text color', match: ['Text color'] },
  { key: 'highlight', label: 'Highlight', match: ['Highlight'] },
  { key: 'align', label: 'Align (left, center, right, justify)', match: ['Align left', 'Center', 'Align right', 'Justify'] },
  { key: 'bullets', label: 'Bullets', match: ['Bullets'] },
  { key: 'numbers', label: 'Numbering', match: ['Numbering'] },
  { key: 'check', label: 'Checklist', match: ['Checklist'] },
  { key: 'indent', label: 'Indent and outdent', match: ['Outdent', 'Indent ('] },
  { key: 'quote', label: 'Quote', match: ['Quote'] },
  { key: 'codeblock', label: 'Code block', match: ['Code block'] },
  { key: 'line', label: 'Line', match: ['Line'] },
  { key: 'pagebreak', label: 'Page break', match: ['Page break'] },
  { key: 'table', label: 'Table', match: ['Insert a table', 'Table:'] },
  { key: 'cleanup', label: 'Clean up text', match: ['Clean up text'] },
  { key: 'comment', label: 'Comment', match: ['Comment'] },
  { key: 'draw', label: 'Draw', match: ['Draw on this doc', 'Stop drawing'] },
  { key: 'link', label: 'Link', match: ['Link'] },
  { key: 'picture', label: 'Insert picture', match: ['Insert picture'] },
  { key: 'page', label: 'Page setup', match: ['Page setup'] },
  { key: 'find', label: 'Find and replace', match: ['Find and replace'] },
];

const esc = (s: string) => s.replace(/["\\]/g, '\\$&');
/** One style rule that hides the picked buttons. Exact titles where a prefix would catch others (Line vs Link). */
export function toolbarCss(hidden: string[]): string {
  const sel: string[] = [];
  for (const [scope, list, aria] of [['note', NOTE_TB, 'Formatting'], ['doc', DOC_TB, 'Document formatting']] as const) {
    for (const it of list) {
      if (!hidden.includes(`${scope}:${it.key}`)) continue;
      for (const m of it.match) {
        const exact = m === 'Line' || m === 'Style' || m === 'Font' || m === 'Code' || m === 'Quote' || m === 'Center' || m === 'Justify' || m === 'Bullets' || m === 'Numbering' || m === 'Strikethrough' && scope === 'doc';
        const at = `.toolbar[aria-label="${aria}"] [title${exact ? '' : '^'}="${esc(m)}"]`;
        sel.push(at, `.toolbar[aria-label="${aria}"] .tgwrap:has(> [title^="${esc(m)}"])`);
      }
    }
  }
  return sel.length ? `${sel.join(',\n')} { display: none !important; }` : '';
}
