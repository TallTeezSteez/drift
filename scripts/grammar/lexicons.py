"""Writes src/grammar/engine/lexicons.ts from the (fixed) Wordly engine, so no word list is retyped by hand.

    PYTHONPATH=<fixed-wordly-copy>:<folder with pyspellchecker> python scripts/grammar/lexicons.py
"""
import sys
from pathlib import Path
import json, re
from wordly.engine import rules, rewrite, spell, tone, tokenizer
from wordly import dictation
def j(v): return json.dumps(v, ensure_ascii=False)
def lines(name, typ, items):
    return "\n".join([f"export const {name}: {typ} = ["] + ["  " + j(it) + "," for it in items] + ["];"])
def obj(name, d, typ="Record<string, string>"):
    return "\n".join([f"export const {name}: {typ} = {{"] + [f"  {j(k)}: {j(v)}," for k, v in d.items()] + ["};"])
def arr(name, items): return f"export const {name}: string[] = {j(list(items))};"
homo = []
for pat, repl, msg, expl, conf in rules.HOMOPHONES:
    if callable(repl): repl = "@peace"
    homo.append([pat, repl, msg, expl, conf])
parts = [
"// Wordly's word lists and patterns. Generated from the original Python engine (wordly/engine/*.py, with the fixes",
"// listed in docs/GRAMMAR.md) so nothing was retyped by hand. Patterns are regular-expression text; replacements",
"// use \\1, \\2 for the matched groups.",
"export type Phrase = [pattern: string, replacements: string[], message: string];",
"export type Homophone = [pattern: string, replacement: string, message: string, explanation: string, confidence: number];",
"",
lines("WORDY", "Phrase[]", [list(x) for x in rules.WORDY]),
lines("JARGON", "Phrase[]", [list(x) for x in rules.JARGON]),
arr("CLICHES", rules.CLICHES),
lines("INCLUSIVE", "Phrase[]", [list(x) for x in rules.INCLUSIVE]),
arr("ABSOLUTES", rules.ABSOLUTES),
arr("HEDGES", rules.HEDGES),
obj("OVERUSED", rules.OVERUSED, "Record<string, number>"),
arr("WEAK_VERBS", sorted(rules.WEAK_VERBS)),
obj("FORMAL_CONTRACTIONS", rules.FORMAL_CONTRACTIONS),
obj("CASUAL_WORDS", rules.CASUAL_WORDS),
arr("LOWERCASE_BRANDS", sorted(rules.LOWERCASE_BRANDS)),
arr("DAYS_MONTHS", rules.DAYS_MONTHS),
arr("LANGUAGES", rules.LANGUAGES),
arr("PASSIVE_PARTICIPLES", sorted(sorted(rules.PASSIVE_PARTICIPLES), key=len, reverse=True)),
obj("NOMINALIZATION_VERBS", rules.NOMINALIZATION_VERBS),
lines("REDUNDANT_ACRONYMS", "[string, string][]", [list(x) for x in rules.REDUNDANT_ACRONYMS]),
lines("HOMOPHONES", "Homophone[]", homo),
arr("BASE_VERBS", sorted(sorted(rules.BASE_VERBS), key=len, reverse=True)),
arr("HELPER_VERBS", sorted(rules.HELPER_VERBS)),
arr("COMPARATIVES", sorted(rules.COMPARATIVES)),
arr("ABBREVIATIONS", sorted(tokenizer.ABBREVIATIONS)),
"",
"// spelling",
arr("BUILTIN_WORDS", sorted(set(w.lower() for w in spell.BUILTIN_WORDS))),
obj("BRITISH_TO_US", spell.BRITISH_TO_US),
obj("CONTRACTIONS", spell.CONTRACTIONS),
arr("SKIP_CAPS", sorted(spell.SKIP_CAPS)),
"",
"// tone",
obj("TONE_LEXICON", tone.LEXICON, "Record<string, string[]>"),
"",
"// rewrite",
arr("FILLERS", rewrite.FILLERS),
arr("REWRITE_HEDGES", rewrite.HEDGES),
obj("SIMPLE_WORDS", rewrite.SIMPLE_WORDS),
obj("FORMALIZE", rewrite.FORMALIZE),
obj("CASUALIZE", rewrite.CASUALIZE),
"",
"// spoken punctuation (dictation clean-up)",
obj("VOICE_COMMANDS", dictation.VOICE_COMMANDS),
"",
]
out = Path(__file__).resolve().parents[2] / 'src' / 'grammar' / 'engine' / 'lexicons.ts'
out.write_text("\n".join(parts), encoding='utf-8')
print('wrote', out)
