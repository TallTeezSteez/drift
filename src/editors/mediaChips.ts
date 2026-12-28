// In markdown notes, audio clips (![name](attachments/clip.m4a) or ![[clip.m4a]]) and Updraft dictation links show
// as chips with a waveform. Put the cursor on one to see and edit the text behind it.
import { RangeSetBuilder } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { audioChip, dictationChip, dictationTime, isAudio } from '../ui/mediaChip';

export interface MediaHooks {
  /** A playable URL for an audio file written in this note (relative to the note). */
  audioUrl(target: string): Promise<string>;
  open(target: string): void;
  /** Draws a picture, board or table into `el`; gives back what to call when it's taken out again. */
  embed?(el: HTMLElement, target: string): () => void;
  /** Link cards: the card for a web address alone on a line (src/lib/linkCards.ts). Left out = such lines stay plain links. */
  card?(url: string): Promise<{ title: string; text: string; image: string; site: string } | null>;
}

class AudioWidget extends WidgetType {
  constructor(readonly target: string, readonly name: string, readonly hooks: () => MediaHooks | undefined) { super(); }
  eq(o: AudioWidget) { return o.target === this.target && o.name === this.name; }
  toDOM() { return audioChip(this.name, () => this.hooks()?.audioUrl(this.target) ?? Promise.reject(new Error('no file'))); }
  ignoreEvent() { return true; }
}
class DictationWidget extends WidgetType {
  constructor(readonly target: string, readonly label: string, readonly hooks: () => MediaHooks | undefined) { super(); }
  eq(o: DictationWidget) { return o.target === this.target && o.label === this.label; }
  toDOM() { return dictationChip(this.label, dictationTime(this.target), () => this.hooks()?.open(this.target)); }
  ignoreEvent() { return true; }
}

const RE = /!\[([^\]\n]*)\]\(([^)\s]+)\)|!\[\[([^\]|\n]+)(?:\|[^\]\n]*)?\]\]|\[\[(updraft:dictation\/[^\]|\n]+)(?:\|([^\]\n]*))?\]\]/g;

function build(view: EditorView, hooks: () => MediaHooks | undefined): DecorationSet {
  const b = new RangeSetBuilder<Decoration>();
  const sel = view.state.selection.main;
  for (const { from, to } of view.visibleRanges) {
    const text = view.state.doc.sliceString(from, to);
    for (const m of text.matchAll(RE)) {
      const start = from + (m.index ?? 0), end = start + m[0].length;
      if (sel.from <= end && sel.to >= start) continue; // the cursor is on it: show the text
      if (m[4]) { b.add(start, end, Decoration.replace({ widget: new DictationWidget(m[4], m[5] ?? 'dictation', hooks) })); continue; }
      const target = m[2] ? decodeURI(m[2]) : m[3];
      if (!target || !isAudio(target)) continue;
      const name = m[1] || target.split('/').pop() || 'Audio';
      b.add(start, end, Decoration.replace({ widget: new AudioWidget(target, name, hooks) }));
    }
  }
  return b.finish();
}

export function mediaChips(hooks: () => MediaHooks | undefined) {
  return ViewPlugin.fromClass(class {
    decorations: DecorationSet;
    constructor(v: EditorView) { this.decorations = build(v, hooks); }
    update(u: ViewUpdate) { if (u.docChanged || u.viewportChanged || u.selectionSet) this.decorations = build(u.view, hooks); }
  }, { decorations: (v) => v.decorations });
}

