// Fix common typos as you type (Settings > Grammar, off by default). The list and the rules are in
// engine/autocorrect.ts; this is the part that knows the setting and your dictionary. It runs when you finish a word
// (space or punctuation), and Ctrl+Z right after puts your own typing back.
import { getSettings } from '../lib/settings';
import { fixWord } from './engine/autocorrect';
import { getUser } from './user';

export { ENDS_WORD, WORD_BEFORE, inCode } from './engine/autocorrect';
export const autocorrectOn = () => !!getSettings().grammarAutocorrect;
export const fixFor = (word: string, end: string) => fixWord(word, end, (low) => getUser().words.some((w) => w.toLowerCase() === low));
