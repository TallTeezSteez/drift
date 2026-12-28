"""The fixes Drift's Grammar engine has on top of Wordly's Python engine.

Run it on a COPY of the Wordly folder (never the original):

    python scripts/grammar/wordly-fixes.py <copy-of-wordly>

It edits <copy>/wordly/engine/*.py in place. lexicons.py and golden.py then read that fixed copy, so Drift's word
lists and its test answers always come from the same source as Wordly, plus exactly the fixes listed here.
Each fix is explained in docs/GRAMMAR.md.
"""
import re, sys
from pathlib import Path
root = Path(sys.argv[1])

def patch(rel, old, new, count=1):
    p = root / rel
    s = p.read_text(encoding="utf-8")
    assert s.count(old) >= 1, f"not found in {rel}: {old[:60]!r}"
    s = s.replace(old, new) if count == 0 else s.replace(old, new, count)
    p.write_text(s, encoding="utf-8")

R = "wordly/engine/rules.py"
# 1. expletive rule: the verb group was missing, so the rule crashed and never fired.
patch(R, r'(?:^|[.!?]\s+)(There|It)[ \t]+(?:is|are|was|were)\b', r'(?:^|[.!?]\s+)(There|It)[ \t]+(is|are|was|were)\b')
# 3. may / march / polish are ordinary words; only flag the months next to a date word.
patch(R, '''    for word in DAYS_MONTHS + LANGUAGES:
        for m in re.finditer(r"\\b" + word + r"\\b", ctx.text):
            if m.group(0)[:1].isupper():
                continue
''', '''    for word in DAYS_MONTHS + LANGUAGES:
        for m in re.finditer(r"\\b" + word + r"\\b", ctx.text):
            if m.group(0)[:1].isupper():
                continue
            if word == "polish":
                continue
            if word in ("may", "march"):
                after = re.match(r"[ \\t]+\\d{1,4}\\b", ctx.text[m.end():m.end() + 6])
                before = re.search(r"\\b(?:in|on|of|by|last|next|this|since|until|during|early|late|mid)[ \\t]+$",
                                   ctx.text[max(0, m.start() - 10):m.start()], re.IGNORECASE)
                if not after and not before:
                    continue
''')
# 4. a / an: leave ALL-CAPS acronyms alone (an HVAC unit, an SOP, a NASA launch are all fine).
patch(R, '''        article, word = m.group(1), m.group(2)
        want = "an" if _vowel_sound(word) else "a"
''', '''        article, word = m.group(1), m.group(2)
        if len(word) > 1 and word.isupper():
            continue
        want = "an" if _vowel_sound(word) else "a"
''')
# 5. missing space after a period: only "word.Next" (not file.txt, p.m., U.S., Node.js).
patch(R, '''        if m.start() > 0 and ctx.text[m.start() - 1] in "\\\\/":
            continue
''', '''        if m.start() > 0 and ctx.text[m.start() - 1] in "\\\\/":
            continue
        if not (m.group(1).isupper() and m.start() > 0 and (ctx.text[m.start() - 1].islower() or ctx.text[m.start() - 1] in ")]\\"'\\u201d\\u2019")):
            continue
''')
# 6. he / she / it + base verb: skip after a helper verb ("Did he go", "let it run", "make it work").
patch(R, '''        subj, verb = m.group(1), m.group(2)
        repl = _apply_case(verb, _third_person(verb))
''', '''        subj, verb = m.group(1), m.group(2)
        prev = re.search(r"([A-Za-z']+)[ \\t]+$", ctx.text[max(0, m.start() - 24):m.start()])
        if prev and prev.group(1).lower() in HELPER_VERBS:
            continue
        repl = _apply_case(verb, _third_person(verb))
''')
patch(R, '''def _third_person(verb: str) -> str:''', '''HELPER_VERBS = {
    "did", "does", "do", "didn't", "doesn't", "don't", "will", "would", "can", "could", "should", "shall",
    "may", "might", "must", "won't", "wouldn't", "can't", "couldn't", "shouldn't", "let", "lets", "let's",
    "make", "makes", "made", "making", "help", "helps", "helped", "helping", "see", "saw", "seen", "watch",
    "watched", "hear", "heard", "have", "has", "had", "having", "to", "not",
}


def _third_person(verb: str) -> str:''')
# 7. all caps: words in the personal dictionary are on purpose.
patch(R, '''                    "ASAP", "RSVP", "FYI", "FAQ", "FAQS", "TODO", "NOTE", "WARNING"}:
            continue
''', '''                    "ASAP", "RSVP", "FYI", "FAQ", "FAQS", "TODO", "NOTE", "WARNING"}:
            continue
        if word.lower() in ctx.spell.custom:
            continue
''')
S = "wordly/engine/spell.py"
# 2. "we'll" was listed as needing an apostrophe (it already has one).
patch(S, '''"youll": "you'll", "theyll": "they'll", "we'll": "we'll", "itll": "it'll",''', '''"youll": "you'll", "theyll": "they'll", "itll": "it'll",''')
# 9. show the dialect the way it is written (en-US, not EN-US).
patch(S, '''        self.dialect = dialect
''', '''        self.dialect = {"EN-US": "en-US", "EN-GB": "en-GB"}.get(dialect.upper(), dialect)
''')
W = "wordly/engine/rewrite.py"
# 8. the Simplify button sent "simplified", which no mode matched.
patch(W, '''    mode = (mode or "concise").lower()
''', '''    mode = (mode or "concise").lower()
    if mode == "simplified":
        mode = "simplify"
''')
# 10. "3 p.m. in the shop" is one sentence: a.m., p.m., U.S. and Ph.D. are abbreviations.
patch("wordly/engine/tokenizer.py", '''    "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec",
}''', '''    "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec",
    "a.m", "p.m", "u.s", "ph.d",
}''')
# 11. "I do" is correct; only "I has" / "I does" are wrong.
patch(R, """    for m in re.finditer(r"\\bI[ \\t]+(has|do|does)\\b", ctx.text, re.IGNORECASE):
        repl = {"has": "have", "do": "do", "does": "do"}[m.group(1).lower()]
""", """    for m in re.finditer(r"\\bI[ \\t]+(has|does)\\b", ctx.text, re.IGNORECASE):
        repl = {"has": "have", "does": "do"}[m.group(1).lower()]
""")
# 12. a "fix" that is the same as the text is not a fix.
patch(R, """        self.findings.append(Finding(
            rule_id=rule_id, category=category, severity=severity,
            start=start, end=end, title=title, message=message,
            replacements=[r for r in replacements if r is not None],
""", """        self.findings.append(Finding(
            rule_id=rule_id, category=category, severity=severity,
            start=start, end=end, title=title, message=message,
            replacements=[r for r in replacements if r is not None and r != self.text[start:end]],
""")
# 13. "a number of" is advice, there is nothing to swap in.
patch(R, """                "Subject–verb agreement", "“A number of” takes a plural verb.",
                ["a number of"], """, """                "Subject–verb agreement", "“A number of” takes a plural verb.",
                [], """)
# 14. homophones: skip when the text is already right ("peace of mind").
patch(R, """            replacement = _apply_case(m.group(0), replacement)
            ctx.add("GRAM_HOMOPHONE",""", """            replacement = _apply_case(m.group(0), replacement)
            if replacement.lower() == m.group(0).lower():
                continue
            ctx.add("GRAM_HOMOPHONE",""")
# 15. double comparative: only real comparatives ("more better"), not "more water" or "most interest".
patch(R, """        word = m.group(0)
        ctx.add("GRAM_DOUBLE_COMPARATIVE",""", """        word = m.group(0)
        if m.group(2).lower() not in COMPARATIVES:
            continue
        ctx.add("GRAM_DOUBLE_COMPARATIVE",""")
patch(R, """def rule_comparatives(ctx: CheckContext) -> None:""", """_COMP_BASES = (
    "bigger smaller faster slower higher lower easier harder larger older younger stronger weaker cheaper quicker "
    "simpler nicer safer cleaner clearer closer colder cooler darker deeper earlier greater happier heavier hotter "
    "later lighter longer louder newer poorer richer shorter smarter sooner taller thicker thinner tighter warmer "
    "wider busier prettier funnier healthier angrier friendlier luckier riskier quieter brighter fresher kinder "
    "meaner neater ruder sharper smoother softer steeper stricter tougher uglier wealthier dirtier drier wetter "
    "better worse"
).split()
COMPARATIVES = set(_COMP_BASES) | {w[:-1] + "st" for w in _COMP_BASES if w not in ("better", "worse")} | {"best", "worst"}


def rule_comparatives(ctx: CheckContext) -> None:""")
# 16. everyday / maybe: the old patterns flagged correct writing ("Maybe we should", "everyday use").
patch(R, """    patterns = [
        (r"\\beveryday\\b(?=\\s+(?:I|we|you|they|he|she|it|is|are|was|were|do|does|did|go|goes|went|use|uses|used|need|needs|want|wants))",
         ["every day"], "“Every day” is the time phrase."),
        (r"\\bEveryday\\b(?=\\s+(?:I|we|you|they|he|she|it|is|are|was|were|do|does|did|go|goes|went|use|uses|used|need|needs|want|wants))",
         ["Every day"], "“Every day” is the time phrase."),
        (r"\\bmaybe\\b(?=\\s+(?:I|we|you|they|he|she|it|is|are|was|were|will|would|can|could|should|might|must|do|does|did|have|has|had|go|goes|went|be|been|need|needs|want|wants))",
         ["may be"], "“May be” is the verb phrase."),
        (r"\\banyway\\b(?=\\s+(?:I|we|you|they|he|she|it|is|are|was|were|will|would|can|could|should|might|must|do|does|did|have|has|had|go|goes|went|be|been|need|needs|want|wants))",
         ["any way"], "“Any way” means any method."),
    ]
""", """    patterns = [
        (r"\\beveryday\\b(?=[ \\t]*(?:[.,;!?]|$|\\n))",
         ["every day"], "“Every day” is the time phrase."),
        (r"\\b(?:it|he|she|this|that|there|they|we|you|I)[ \\t]+maybe(?=[ \\t]+(?:a|an|the|that|able|late|true|wrong|right|time|possible|better|necessary)\\b)",
         None, "“May be” is the verb phrase."),
    ]
""")
patch(R, """        for m in re.finditer(pattern, ctx.text, re.IGNORECASE):
            ctx.add("GRAM_CONFUSED_WORD", "correctness", "medium", m.start(), m.end(),
                    "Word choice", message,
                    [_apply_case(m.group(0), r) for r in replacements],
""", """        for m in re.finditer(pattern, ctx.text, re.IGNORECASE):
            if replacements is None:
                reps = [m.group(0)[:-5] + "may be"]
            else:
                reps = [_apply_case(m.group(0), r) for r in replacements]
            ctx.add("GRAM_CONFUSED_WORD", "correctness", "medium", m.start(), m.end(),
                    "Word choice", message,
                    reps,
""")
# 17 + 18. comma splice: the fix replaced the words after the comma (deleting them); now it only swaps the comma.
#          And it needs a real clause before the comma ("However, we need" and "In 2020, we were" are fine).
patch(R, """        ctx.add("GRAM_COMMA_SPLICE", "correctness", "medium", m.start(), m.end(),""", """        if not sentence or not re.search(r"\\b" + finite + r"\\b", ctx.text[sentence.start:m.start()], re.IGNORECASE):
            continue
        ctx.add("GRAM_COMMA_SPLICE", "correctness", "medium", m.start(), m.start() + 1,""")
# 19. noun-heavy phrasing: keep the tense ("made a decision" -> "decided", not "decide").
patch(R, """    verbs = r"(?:make|makes|made|making|provide|provides|provided|providing|give|gives|gave|giving|take|takes|took|taking|have|has|had|having|do|does|did|doing|conduct|conducts|conducted|perform|performs|performed)"
    for m in re.finditer(r"\\b" + verbs + r"[ \\t]+(?:a|an|the)?[ \\t]*([A-Za-z]+)\\b", ctx.text, re.IGNORECASE):
        noun = m.group(1).lower()
        verb = NOMINALIZATION_VERBS.get(noun)
        if not verb:
            continue
""", """    verbs = r"(make|makes|made|making|provide|provides|provided|providing|give|gives|gave|giving|take|takes|took|taking|have|has|had|having|do|does|did|doing|conduct|conducts|conducted|perform|performs|performed)"
    for m in re.finditer(r"\\b" + verbs + r"[ \\t]+(?:a|an|the)?[ \\t]*([A-Za-z]+)\\b", ctx.text, re.IGNORECASE):
        noun = m.group(2).lower()
        verb = NOMINALIZATION_VERBS.get(noun)
        if not verb:
            continue
        verb = _apply_case(m.group(1), _inflect(verb, m.group(1)))
""")
patch(R, """def rule_nominalization(ctx: CheckContext) -> None:""", """def _inflect(verb: str, lead: str) -> str:
    lead = lead.lower()
    if lead in {"made", "provided", "gave", "took", "had", "did", "conducted", "performed"}:
        if verb == "understand":
            return "understood"
        if verb == "commit":
            return "committed"
        if verb.endswith("e"):
            return verb + "d"
        if verb.endswith("y") and verb[-2] not in "aeiou":
            return verb[:-1] + "ied"
        return verb + "ed"
    if lead in {"makes", "provides", "gives", "takes", "has", "does", "conducts", "performs"}:
        return _third_person(verb)
    if lead in {"making", "providing", "giving", "taking", "having", "doing"}:
        if verb == "commit":
            return "committing"
        if verb.endswith("e") and not verb.endswith("ee"):
            return verb[:-1] + "ing"
        return verb + "ing"
    return verb


def rule_nominalization(ctx: CheckContext) -> None:""")
# 20. "all", "every" and "none" are ordinary words, not absolute claims.
patch(R, """        if m.group(1).lower() == "must":
            continue
""", """        if m.group(1).lower() in {"must", "all", "every", "none"}:
            continue
""")
# 21. "has an understanding": the pattern read "an" as "a" + "n", so "an …" never matched.
patch(R, """[ \\t]+(?:a|an|the)?[ \\t]*([A-Za-z]+)\\b", ctx.text, re.IGNORECASE):
        noun = m.group(2).lower()""", """[ \\t]+(?:(?:an|a|the)[ \\t]+)?([A-Za-z]+)\\b", ctx.text, re.IGNORECASE):
        noun = m.group(2).lower()""")
# 22. its': the pattern needed a letter after the apostrophe, so "its' color" never matched.
patch(R, """re.finditer(r"\\bits'\\b", ctx.text, re.IGNORECASE)""", """re.finditer(r"\\bits'(?![A-Za-z0-9_])", ctx.text, re.IGNORECASE)""")
# 23. "a lot of parts" became "many of parts": swap the whole phrase.
patch(R, """    "a lot": "many", "lots of": "many", "got": "received", "get": "obtain",
    "cool": "effective\"""", """    "a lot of": "many", "a lot": "many", "lots of": "many", "got": "received", "get": "obtain",
    "cool": "effective\"""")
patch(W, """    "a lot": "many", "lots of": "many", "got": "received", "get": "obtain",""", """    "a lot of": "many", "a lot": "many", "lots of": "many", "got": "received", "get": "obtain",""")
print("patched")
