// "Clean up text": fixes the junk that comes with copy and paste (from web pages, PDFs, emails, Word).
// Notes and text files: plain-text fixes. Docs also lose odd fonts, sizes, colors and highlights.

/** Plain-text clean-up. Keeps your words and line breaks; fixes spacing, invisible characters and stray bullets. */
export function cleanText(s: string): string {
  return s
    .replace(/\r\n?/g, '\n')
    .replace(/[   ]/g, ' ') // no-break spaces
    .replace(/[​-‍⁠﻿­]/g, '') // invisible characters, soft hyphens
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/…/g, '...')
    .replace(/^[ \t]*[•◦▪▫●○■□►▶‣⁃∙·][ \t]*/gm, '- ') // bullets pasted as characters
    .replace(/^([ \t]*)(\d+)[.)][ \t]+/gm, '$1$2. ') // "1)" numbered lines
    .replace(/(\S)[ \t]{2,}(?=\S)/g, '$1 ') // double spaces inside a line
    .replace(/[ \t]+$/gm, '') // trailing spaces
    .replace(/\n{3,}/g, '\n\n') // more than one empty line
    .replace(/^\n+/, '');
}
