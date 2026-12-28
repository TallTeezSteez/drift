// Keyboard shortcuts and the markdown cheat sheet (Help menu, Ctrl+/). Loaded only when opened.
import { useState } from 'react';
import { Keyboard, X } from 'lucide-react';

const MD: [string, string][] = [
  ['# Heading 1 … ###### Heading 6', 'Headings (6 sizes)'],
  ['**bold**', 'Bold'], ['*italic*', 'Italic'], ['***both***', 'Bold and italic'],
  ['~~crossed out~~', 'Strikethrough'], ['==highlight==', 'Highlight'], ['<u>underline</u>', 'Underline'],
  ['x^2^', 'Superscript'], ['H~2~O', 'Subscript'], ['`code`', 'Code in a line'],
  ['```js … ```', 'Code block (with a language)'], ['> quote', 'Quote'],
  ['> [!note] Title', 'Callout (note, tip, warning, danger, todo…)'], ['> [!tip]- Title', 'Foldable callout'],
  ['- item', 'Bullet list'], ['1. item', 'Numbered list'], ['- [ ] task / - [x] done', 'Checklist'],
  ['  - item (2 spaces)', 'List inside a list'], ['| a | b |\\n| --- | --- |', 'Table'],
  ['[text](https://…)', 'Link to a website'], ['<https://…>', 'Bare web link'], ['[[Note name]]', 'Link to a note'],
  ['[[Note|shown text]]', 'Note link with other text'], ['[[Note#Heading]]', 'Link to a heading (type [[Note# to pick one)'], ['![[Note]] / ![[Note#Heading]]', 'Show a page (or one part) inside this one'],
  ['![alt](picture.png)', 'Picture'], ['![[picture.png|300]]', 'Embed a picture (with width)'],
  ['text[^1] … [^1]: note', 'Footnote'], ['$x^2$', 'Math in a line'], ['$$ … $$', 'Math block'],
  ['```mermaid\\nflowchart LR\\n  A --> B\\n```', 'Diagram from text (shows drawn in Preview)'],
  ['sequenceDiagram / gantt / timeline', 'Other diagram kinds (first line of the block)'],
  ['---', 'Divider line (starts a new slide when you present)'], ['%%hidden%%', 'Hidden comment'], ['<details><summary>…', 'Collapsible section'],
  ['<kbd>Ctrl</kbd>', 'Keyboard key'], ['#tag', 'Tag'], ['two spaces at line end', 'Line break'], ['\\*', 'Show a symbol as-is'],
];

export default function ShortcutSheet({ list, onClose, tab: tab0 = 'keys' }: { list: { keys: string; title: string }[]; onClose(): void; tab?: 'keys' | 'md' }) {
  const [tab, setTab] = useState(tab0);
  return (
    <div className="scrim" onMouseDown={onClose}>
      <div className="dialog" style={{ width: 680 }} onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
        <header><Keyboard className="icon" />{tab === 'keys' ? 'Keyboard shortcuts' : 'Markdown cheat sheet'}
          <span className="segmented mini" style={{ marginLeft: 12 }}>
            <button className={tab === 'keys' ? 'on' : ''} onClick={() => setTab('keys')}>Shortcuts</button>
            <button className={tab === 'md' ? 'on' : ''} onClick={() => setTab('md')}>Markdown</button>
          </span>
          <span className="grow" /><button className="iconbtn" autoFocus onClick={onClose}><X className="icon" /></button></header>
        {tab === 'keys' ? (
          <div className="bodypad" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 24px', maxHeight: '60vh', overflowY: 'auto' }}>
            {list.concat({ keys: '→', title: 'Slides: next (Space too; ← back, O all slides, B black, Esc leaves)' }).map((s) => (
              <div key={s.title} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 30 }}>
                <span style={{ flex: 1 }}>{s.title}</span>
                <span>{s.keys.split('+').map((k, i) => <span key={i}>{i > 0 && '+'}<kbd>{k}</kbd></span>)}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="bodypad" style={{ maxHeight: '60vh', overflowY: 'auto' }}>
            <p className="muted" style={{ marginTop: 0 }}>Type <kbd>/</kbd> in a note to pick any of these, then <kbd>Tab</kbd> to fill it in. The <b>···</b> button on the toolbar has them too.</p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 24px' }}>
              {MD.map(([code, what]) => (
                <div key={what} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 28 }}>
                  <span style={{ flex: 1 }}>{what}</span>
                  <code style={{ fontSize: 12, padding: '1px 6px', borderRadius: 5, background: 'var(--surface)', whiteSpace: 'nowrap' }}>{code}</code>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
