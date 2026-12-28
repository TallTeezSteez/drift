// The note toolbar's "More" menu: every markdown command, so nothing needs remembering. Loaded on first click
// (kept out of the startup bundle).
import {
  ChevronDown, ChevronRight, ImagePlus, Info, Keyboard, Link as LinkIcon, MessageSquareOff, Minus, Pilcrow, Presentation, Sigma, SquareCode,
  Subscript, Superscript, Underline,
} from 'lucide-react';
import type { EditorHandle } from './MarkdownEditor';
import { toast, type MenuEntry } from '../ui/store';
import { getSettings } from '../lib/settings';

/** `present` = the app's Present command (slides, when `slidesOn` isn't switched off). */
export function mdMoreMenu(mref: () => EditorHandle | null | undefined, present?: () => void): MenuEntry[] {
  const I = { className: "icon" };
  const w = (a: string, z = a) => () => mref()?.wrap(a, z);
  const line = (x: string) => () => mref()?.linePrefix(x);
  const ins = (x: string) => () => mref()?.insert(x);
  return [
    { label: 'Heading 4', icon: <Pilcrow {...I} />, hint: '####', run: line('#### ') },
    { label: 'Heading 5', icon: <Pilcrow {...I} />, hint: '#####', run: line('##### ') },
    { label: 'Heading 6', icon: <Pilcrow {...I} />, hint: '######', run: line('###### ') },
    'sep',
    { label: 'Underline', icon: <Underline {...I} />, hint: '<u>', run: w('<u>', '</u>') },
    { label: 'Superscript', icon: <Superscript {...I} />, hint: '^x^', run: w('^') },
    { label: 'Subscript', icon: <Subscript {...I} />, hint: '~x~', run: w('~') },
    { label: 'Keyboard key', icon: <Keyboard {...I} />, hint: '<kbd>', run: w('<kbd>', '</kbd>') },
    'sep',
    { label: 'Code block', icon: <SquareCode {...I} />, hint: '```', run: w('\n```\n', '\n```\n') },
    { label: 'Callout box', icon: <Info {...I} />, hint: '> [!note]', run: ins('\n> [!note] Title\n> Text\n') },
    { label: 'Foldable callout', icon: <ChevronRight {...I} />, hint: '> [!tip]-', run: ins('\n> [!tip]- Click to open\n> Hidden text\n') },
    { label: 'Collapsible section', icon: <ChevronDown {...I} />, hint: '<details>', run: ins('\n<details>\n<summary>Click to open</summary>\n\nHidden text\n\n</details>\n') },
    { label: 'Footnote', icon: <Superscript {...I} />, hint: '[^1]', run: () => { const h = mref(); h?.insert('[^1]'); const txt = h?.getText() ?? ''; if (!/^\[\^1\]:/m.test(txt)) toast('Add the footnote text at the bottom:  [^1]: your note'); } },
    { label: 'Math', icon: <Sigma {...I} />, hint: '$x^2$', run: w('$') },
    { label: 'Math block', icon: <Sigma {...I} />, hint: '$$', run: ins('\n$$\nE = mc^2\n$$\n') },
    { label: 'Divider line', icon: <Minus {...I} />, hint: '---', run: ins('\n---\n') },
    { label: 'Link to a note', icon: <LinkIcon {...I} />, hint: '[[ ]]', run: w('[[', ']]') },
    { label: 'Embed a picture', icon: <ImagePlus {...I} />, hint: '![[ ]]', run: w('![[', ']]') },
    { label: 'Hidden comment', icon: <MessageSquareOff {...I} />, hint: '%% %%', run: w('%%') },
    ...(present && getSettings().slidesOn !== false ? ['sep' as const, { label: 'Present this page (slides)', icon: <Presentation {...I} />, run: present }] : []),
  ];
}