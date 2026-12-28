// Spoken punctuation for dictated text (Wordly's dictation post-processor): "period", "comma", "new paragraph"…
// become the marks, "um" and "uh" are dropped, and the first letter is capitalized.
import { VOICE_COMMANDS } from './lexicons';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const COMMANDS = Object.entries(VOICE_COMMANDS).sort((a, b) => b[0].length - a[0].length)
  .map(([phrase, symbol]) => [new RegExp(`\\s+${esc(phrase)}\\s+`, 'gi'), symbol] as [RegExp, string]);

export function postprocessTranscript(text: string): string {
  if (!text) return '';
  let out = ` ${text.trim()} `;
  for (const [re, symbol] of COMMANDS) out = out.replace(re, () => ` ${symbol} `);
  out = out.replace(/\b(?:um|uh|erm|ah)\b[,]?\s*/gi, '');
  out = out.replace(/\s+([,.;:!?])/g, '$1');
  out = out.replace(/([,.;:!?])([A-Za-z])/g, '$1 $2');
  out = out.replace(/[ \t]{2,}/g, ' ').trim();
  return out ? out[0].toUpperCase() + out.slice(1) : out;
}
