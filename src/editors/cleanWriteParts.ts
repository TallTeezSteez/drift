// The plain parts of cleanWrite.ts (no editor needed): `npm run test:write`.
export interface Prefix { kind: 'head' | 'bullet' | 'task' | 'quote'; from: number; to: number; done?: boolean }
/** The mark at the start of a line that the editor hides or draws: # heading, - bullet, - [ ] task, > quote. */
export function linePrefix(text: string): Prefix | null {
  let m = /^ {0,3}(#{1,6} +)(?=\S|$)/.exec(text);
  if (m) return { kind: 'head', from: m[0].length - m[1].length, to: m[0].length };
  m = /^(\s*)(?:[-*+]|\d+[.)]) \[([ xX])\](?: |$)/.exec(text);
  if (m) return { kind: 'task', from: m[1].length, to: m[0].length, done: m[2] !== ' ' };
  if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(text)) return null; // --- is a line across the page
  m = /^(\s*)[-*+] /.exec(text);
  if (m) return { kind: 'bullet', from: m[1].length, to: m[0].length };
  m = /^ {0,3}(?:> ?)+/.exec(text);
  if (m) return { kind: 'quote', from: 0, to: m[0].length };
  return null;
}
/** A line that is only a picture, board or table put in the page: ![[name]] or ![words](file). Gives what it points at, or null. */
export function embedLine(text: string): string | null {
  const m = /^\s*(?:!\[\[([^\[\]|]+)(?:\|[^\[\]]*)?\]\]|!\[[^\]]*\]\(([^)\s]+)\))\s*$/.exec(text);
  if (!m) return null;
  let target = (m[1] ?? m[2]).trim();
  if (m[2]) try { target = decodeURI(target); } catch { /* a stray % in a hand-typed name */ }
  return !/^[a-z][a-z0-9+.-]*:/i.test(target) && /\.(png|jpe?g|gif|webp|svg|excalidraw|dbase)$/i.test(target) ? target : null;
}
/** A web address alone on a line (link cards): `https://…` or `<https://…>`, nothing else on it. */
export function cardLine(text: string): string | null {
  const m = /^\s*<?(https?:\/\/[^\s<>()\[\]"'`]+)>?\s*$/i.exec(text);
  if (!m || !/^https?:\/\/[^/?#\s]+\.[^/?#\s]+/i.test(m[1])) return null;
  return m[1].replace(/[.,;:!?]+$/, '');
}
export interface Cell { text: string; from: number; to: number }
/** A markdown table's rows (the dashes row left out), each cell with where its text sits in the source. */
export function tableCells(src: string): { rows: Cell[][]; align: ('left' | 'center' | 'right' | null)[] } {
  const rows: Cell[][] = []; let align: ('left' | 'center' | 'right' | null)[] = []; let at = 0;
  src.split('\n').forEach((line, i) => {
    const cells: Cell[] = []; let start = 0, s = line;
    const lead = /^\s*\|/.exec(s); if (lead) start = lead[0].length;
    for (let j = start, from = start; j <= s.length; j++) {
      if (j === s.length || (s[j] === '|' && s[j - 1] !== '\\')) {
        const raw = s.slice(from, j);
        if (j < s.length || raw.trim()) {
          const lead2 = raw.trim() ? raw.length - raw.trimStart().length : Math.min(1, raw.length);
          cells.push({ text: raw.trim().replace(/\\\|/g, '|'), from: at + from + lead2, to: at + from + lead2 + raw.trim().length });
        }
        from = j + 1;
      }
    }
    if (i === 1) align = cells.map((c) => (/^:-+:$/.test(c.text) ? 'center' : /^-+:$/.test(c.text) ? 'right' : /^:-+$/.test(c.text) ? 'left' : null));
    else if (cells.length) rows.push(cells);
    at += line.length + 1;
  });
  return { rows, align };
}
/** The table's text after one cell changed, or with a row or column added. Every row comes back full and evenly spaced. */
export function tableText(src: string, change: { cell?: [number, number, string]; addRow?: boolean; addCol?: boolean; dropRow?: number; dropCol?: number }): string {
  const { rows, align } = tableCells(src);
  let n = Math.max(1, ...rows.map((r) => r.length));
  let cells = rows.map((r) => Array.from({ length: n }, (_, i) => r[i]?.text ?? ''));
  let al = Array.from({ length: n }, (_, i) => align[i] ?? null);
  if (change.cell) { const [r, c, t] = change.cell; if (cells[r] && c < n) cells[r][c] = t.replace(/\s*\n\s*/g, ' ').trim(); }
  if (change.addRow) cells.push(Array(n).fill(''));
  if (change.addCol) { cells = cells.map((r) => [...r, '']); al = [...al, null]; n++; }
  if (change.dropRow !== undefined && change.dropRow > 0) cells.splice(change.dropRow, 1);
  if (change.dropCol !== undefined && n > 1) { const k = change.dropCol; cells = cells.map((r) => r.filter((_, i) => i !== k)); al = al.filter((_, i) => i !== k); }
  const row = (r: string[]) => `| ${r.map((t) => t.replace(/\|/g, '\\|')).join(' | ')} |`;
  return [row(cells[0]), `| ${al.map((a) => (a === 'center' ? ':---:' : a === 'right' ? '---:' : a === 'left' ? ':---' : '---')).join(' | ')} |`, ...cells.slice(1).map(row)].join('\n');
}
/** A cell's words with their marks taken off: bold, italic, code and links keep their look, nothing else. */
export function cellParts(text: string): { text: string; tag?: 'strong' | 'em' | 'code' | 's' }[] {
  const t = text.replace(/\[\[([^\[\]|]+\|)?([^\[\]]+)\]\]/g, '$2').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/<br\s*\/?>/gi, ' ');
  return t.split(/(\*\*[^*]+\*\*|`[^`]+`|~~[^~]+~~|\*[^*\s][^*]*\*)/).filter(Boolean).map((p) =>
    /^\*\*.+\*\*$/.test(p) ? { text: p.slice(2, -2), tag: 'strong' as const } : /^`.+`$/.test(p) ? { text: p.slice(1, -1), tag: 'code' as const }
      : /^~~.+~~$/.test(p) ? { text: p.slice(2, -2), tag: 's' as const } : /^\*.+\*$/.test(p) ? { text: p.slice(1, -1), tag: 'em' as const } : { text: p });
}
