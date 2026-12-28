// The word counter. Kept tiny so the app opens fast. The markdown renderer is in mdhtml.ts and loads when needed.
export function countWords(text: string): number {
  const m = text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu);
  return m ? m.length : 0;
}

/** Markdown -> HTML, loaded on first use (preview, print, Make a doc, export). */
export async function mdToHtml(md: string): Promise<string> {
  return (await import('./mdhtml')).render(md);
}
