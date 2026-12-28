// Markdown highlighting (and code-block languages). Loaded right after startup instead of before it, so Drift
// opens faster; a note shows as plain text for a moment, then the colors appear.
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { LanguageDescription } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { langKey } from './codeTheme';

/** The language after ``` -> its colors. Short names people type (py, sh, ps1, c#, yml…) work too. */
export const findLanguage = (info: string) => {
  const key = langKey(info.split(/\s/)[0] ?? '');
  return key && key !== 'text' ? LanguageDescription.matchLanguageName(languages, key, true) : null;
};

export const mdLanguage = markdown({ base: markdownLanguage, codeLanguages: findLanguage });
