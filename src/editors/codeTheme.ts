// Code colors and the code languages Drift knows. Used by the note editor (while typing) and by the finished page
// (preview, print, export), so code looks the same in both. The colors themselves live in the shared theme
// (theme/tokens.css --syn-*, theme/components.css .syn-*). Kept tiny: it sits in the main bundle.
import { tagHighlighter, tags as t } from '@lezer/highlight';

/** Puts a .syn-* class on every piece of code. Markdown's own marks (headings, links, **bold**) are left to mdStyle. */
export const codeHighlighter = tagHighlighter([
  { tag: [t.keyword, t.controlKeyword, t.definitionKeyword, t.moduleKeyword, t.operatorKeyword, t.modifier], class: 'syn-keyword' },
  { tag: [t.string, t.docString, t.character, t.attributeValue], class: 'syn-string' },
  { tag: [t.escape, t.regexp, t.special(t.string)], class: 'syn-escape' },
  { tag: [t.comment, t.lineComment, t.blockComment, t.docComment], class: 'syn-comment' },
  { tag: [t.number, t.integer, t.float, t.bool, t.null, t.atom, t.unit, t.color, t.constant(t.variableName)], class: 'syn-number' },
  { tag: [t.typeName, t.className, t.namespace, t.definition(t.typeName)], class: 'syn-type' },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.function(t.definition(t.variableName)), t.macroName], class: 'syn-function' },
  { tag: [t.propertyName, t.definition(t.propertyName)], class: 'syn-property' },
  { tag: [t.self, t.standard(t.variableName), t.special(t.variableName)], class: 'syn-builtin' },
  { tag: [t.operator, t.derefOperator, t.arithmeticOperator, t.logicOperator, t.bitwiseOperator, t.compareOperator, t.updateOperator, t.definitionOperator, t.typeOperator, t.controlOperator], class: 'syn-operator' },
  { tag: [t.punctuation, t.separator, t.bracket, t.angleBracket, t.squareBracket, t.paren, t.brace], class: 'syn-punct' },
  { tag: [t.tagName], class: 'syn-tag' },
  { tag: [t.attributeName], class: 'syn-attr' },
  { tag: [t.annotation, t.meta, t.processingInstruction, t.labelName], class: 'syn-meta' },
  { tag: t.inserted, class: 'syn-added' },
  { tag: t.deleted, class: 'syn-removed' },
  { tag: t.invalid, class: 'syn-invalid' },
]);

/** The languages offered after ``` (label = what gets typed, name = what it is). All are colored. */
export const CODE_LANGS: { label: string; name: string }[] = [
  { label: 'html', name: 'HTML' }, { label: 'css', name: 'CSS' }, { label: 'scss', name: 'Sass (SCSS)' }, { label: 'less', name: 'LESS' },
  { label: 'js', name: 'JavaScript' }, { label: 'ts', name: 'TypeScript' }, { label: 'jsx', name: 'React JSX' }, { label: 'tsx', name: 'React TSX' },
  { label: 'json', name: 'JSON' }, { label: 'python', name: 'Python' }, { label: 'java', name: 'Java' },
  { label: 'c', name: 'C' }, { label: 'cpp', name: 'C++' }, { label: 'csharp', name: 'C#' }, { label: 'objc', name: 'Objective-C' },
  { label: 'rust', name: 'Rust' }, { label: 'go', name: 'Go' }, { label: 'kotlin', name: 'Kotlin' }, { label: 'swift', name: 'Swift' },
  { label: 'dart', name: 'Dart' }, { label: 'php', name: 'PHP' }, { label: 'ruby', name: 'Ruby' }, { label: 'lua', name: 'Lua' },
  { label: 'r', name: 'R' }, { label: 'julia', name: 'Julia' }, { label: 'scala', name: 'Scala' }, { label: 'groovy', name: 'Groovy' },
  { label: 'perl', name: 'Perl' }, { label: 'haskell', name: 'Haskell' }, { label: 'fsharp', name: 'F#' }, { label: 'ocaml', name: 'OCaml' },
  { label: 'clojure', name: 'Clojure' }, { label: 'erlang', name: 'Erlang' }, { label: 'elm', name: 'Elm' },
  { label: 'vb.net', name: 'Visual Basic .NET' }, { label: 'vbscript', name: 'VBScript' }, { label: 'fortran', name: 'Fortran' },
  { label: 'pascal', name: 'Pascal' }, { label: 'cobol', name: 'COBOL' }, { label: 'verilog', name: 'Verilog' },
  { label: 'sql', name: 'SQL' }, { label: 'postgresql', name: 'PostgreSQL' }, { label: 'bash', name: 'Bash / shell' },
  { label: 'powershell', name: 'PowerShell' }, { label: 'yaml', name: 'YAML' }, { label: 'toml', name: 'TOML' },
  { label: 'ini', name: 'INI / config' }, { label: 'xml', name: 'XML' }, { label: 'markdown', name: 'Markdown' },
  { label: 'latex', name: 'LaTeX' }, { label: 'dockerfile', name: 'Dockerfile' }, { label: 'nginx', name: 'nginx config' },
  { label: 'cmake', name: 'CMake' }, { label: 'http', name: 'HTTP request' }, { label: 'vue', name: 'Vue' },
  { label: 'diff', name: 'Diff / patch' }, { label: 'text', name: 'Plain text (no colors)' },
];

/** What people type after ``` -> the name the language list knows it by. */
export const LANG_ALIAS: Record<string, string> = {
  'c++': 'cpp', 'c#': 'csharp', cs: 'csharp', 'f#': 'fsharp', py: 'python', python3: 'python', rb: 'ruby', sh: 'bash',
  shell: 'bash', zsh: 'bash', console: 'bash', ps: 'powershell', ps1: 'powershell', pwsh: 'powershell', yml: 'yaml',
  md: 'markdown', rs: 'rust', kt: 'kotlin', golang: 'go', javascript: 'js', typescript: 'ts', node: 'js', mjs: 'js',
  docker: 'dockerfile', htm: 'html', svelte: 'html', svg: 'xml', vb: 'vb.net', vbnet: 'vb.net', conf: 'ini', cfg: 'ini',
  'objective-c': 'objc', h: 'c', hpp: 'cpp', cc: 'cpp', jl: 'julia', tex: 'latex', psql: 'postgresql', postgres: 'postgresql',
};
export const langKey = (raw: string) => { const l = raw.trim().toLowerCase(); return LANG_ALIAS[l] ?? l; };
