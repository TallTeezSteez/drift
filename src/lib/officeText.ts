// The words in a Word, Excel or PowerPoint file: they are zip files with XML inside. Only the parts with words are unpacked.
import { strFromU8, unzipSync } from 'fflate';

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s: string) => s.replace(/<[^>]*>/g, '').replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => { if (e[0] !== '#') return ENT[e] ?? m; const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)); return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ''; });
const MAX = 80 * 1024 * 1024; // a small zip can unpack to something huge

export function officeText(path: string, data: Uint8Array): string {
  const x = path.split('.').pop()!.toLowerCase();
  const want = x === 'docx' ? /^word\/(document|footnotes|endnotes)\d*\.xml$/ : x === 'pptx' ? /^ppt\/slides\/slide\d+\.xml$/ : /^xl\/(sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/;
  let left = MAX;
  const parts = unzipSync(data, { filter: (f) => want.test(f.name) && (left -= f.originalSize) > 0 });
  const num = (n: string) => Number(/(\d+)\.xml$/.exec(n)?.[1] ?? 0), names = Object.keys(parts).sort((a, b) => num(a) - num(b) || a.localeCompare(b));
  const xml = (n: string) => strFromU8(parts[n]);
  if (x === 'docx') return names.map((n) => plain(xml(n).replace(/<w:(tab|br)\b[^>]*>/g, ' ').replace(/<\/w:p>/g, '\n'))).join('\n');
  if (x === 'pptx') return names.map((n) => plain(xml(n).replace(/<\/a:p>/g, '\n'))).join('\f');
  // Excel: the words are in one shared list (plus the few cells that hold their own).
  return names.map((n) => (n.endsWith('sharedStrings.xml') ? plain(xml(n).replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').replace(/<\/si>/g, '\n')) : [...xml(n).matchAll(/<is>([\s\S]*?)<\/is>/g)].map((m) => plain(m[1])).join('\n'))).filter(Boolean).join('\n');
}
