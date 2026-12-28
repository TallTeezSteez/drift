// Code-style text files opened in Notepad mode (YAML, JSON, XML, INI, TOML): colors, line numbers, 2-space indents,
// and a problem check (red underline + a marker in the gutter, F8 = next problem, hover for the message).
// Loaded only when one of these files is open, so notes and plain .txt never pay for it.
import type { Extension } from '@codemirror/state';
import { EditorState } from '@codemirror/state';
import { keymap } from '@codemirror/view';
// Only parts of @codemirror/language the startup bundle already has (folding and bracket matching would grow it).
import { LanguageDescription, indentUnit, indentOnInput, syntaxHighlighting } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { linter, lintGutter, lintKeymap, type Diagnostic } from '@codemirror/lint';
import { codeHighlighter } from './codeTheme';

/** File types that get the code treatment (by extension, lower case). */
export const CODE_EXTS = ['yaml', 'yml', 'json', 'xml', 'ini', 'cfg', 'toml'] as const;

export function codeExtOf(path: string): string | null {
  const x = path.split('.').pop()?.toLowerCase() ?? '';
  return (CODE_EXTS as readonly string[]).includes(x) ? x : null;
}

const cache = new Map<string, Promise<Extension>>();

/** Everything a code-style file needs, built once per file type. */
export function codeFileExtension(path: string): Promise<Extension> {
  const x = codeExtOf(path);
  if (!x) return Promise.resolve([]);
  let p = cache.get(x);
  if (!p) { p = build(x); cache.set(x, p); }
  return p;
}

async function build(x: string): Promise<Extension> {
  const d = LanguageDescription.matchFilename(languages, `file.${x === 'cfg' ? 'ini' : x}`);
  let lang: Extension = [];
  try { if (d) lang = await d.load(); } catch { /* plain text it is */ }
  const yamlish = x === 'yaml' || x === 'yml';
  const check = yamlish ? yamlProblems : x === 'json' ? jsonProblems : null;
  return [
    lang,
    syntaxHighlighting(codeHighlighter),
    // YAML doesn't allow tab characters, so Tab puts in two spaces (JSON and the rest too, for tidy files).
    indentUnit.of('  '), EditorState.tabSize.of(2),
    indentOnInput(),
    keymap.of(lintKeymap),
    check ? [linter(check, { delay: 400 }), lintGutter()] : [],
  ];
}

async function yamlProblems(view: import('@codemirror/view').EditorView): Promise<Diagnostic[]> {
  const text = view.state.doc.toString();
  if (!text.trim()) return [];
  const { parseAllDocuments } = await import('yaml');
  const out: Diagnostic[] = [];
  const len = text.length;
  for (const doc of parseAllDocuments(text, { prettyErrors: false })) {
    if (!('errors' in doc)) continue;
    for (const [list, severity] of [[doc.errors, 'error'], [doc.warnings, 'warning']] as const) {
      for (const e of list) {
        const from = Math.min(e.pos?.[0] ?? 0, len);
        const to = Math.max(from, Math.min(e.pos?.[1] ?? from, len));
        out.push({ from, to: to === from && from < len ? from + 1 : to, severity, message: plainYamlMessage(e.message) });
      }
    }
  }
  return out;
}

/** The yaml package's messages, trimmed to the useful first line. */
function plainYamlMessage(m: string): string {
  const first = m.split('\n')[0].replace(/ at line \d+, column \d+:?$/, '');
  return /^Tabs are not allowed/.test(first) ? 'YAML can\'t indent with tabs. Use spaces (the Tab key puts in two).' : first;
}

function jsonProblems(view: import('@codemirror/view').EditorView): Diagnostic[] {
  const text = view.state.doc.toString();
  if (!text.trim()) return [];
  try { JSON.parse(text); return []; } catch (e) {
    const msg = String((e as Error).message);
    const at = /position (\d+)/.exec(msg);
    const lc = /line (\d+) column (\d+)/.exec(msg);
    let from = at ? +at[1] : 0;
    if (!at && lc) { const line = view.state.doc.line(Math.min(+lc[1], view.state.doc.lines)); from = line.from + +lc[2] - 1; }
    from = Math.min(from, text.length);
    return [{ from, to: Math.min(from + 1, text.length), severity: 'error', message: msg.replace(/^JSON\.parse: /, '') }];
  }
}
