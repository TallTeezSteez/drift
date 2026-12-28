"""Writes scripts/grammar/golden.json: sample texts and the answers the (fixed) Wordly Python engine gives for them.
`npm run test:grammar` checks that Drift's engine gives the same answers.

    PYTHONPATH=<fixed-wordly-copy>:<folder with pyspellchecker> python scripts/grammar/golden.py
"""
import json, random, tempfile
from pathlib import Path
from wordly.engine import WritingEngine
from wordly.dictation import postprocess_transcript

BASE = [
 "", " ", "This is definately wrong.", "Their is a better way.", "She ate a apple.", "I has a plan.", "He go to work.",
 "i think this works.", "this is a sentence.", "Two  spaces.", "Space before , comma.", "Missing space.After period.",
 "We did this in order to save time.", "This is a sentence that goes on and on, " * 6 + "and then it finally stops.",
 "The chairman will join us.", "I has a apple and Their is a problem.",
 "We will deliver the plan today. The team is ready and confident.",
 "wordly is a local writing assistant that runs entirely on this computer. It checks spelling, grammar, clarity, tone, and delivery without sending your text anywhere.\n\nTheir is no account and no cloud. You can write in the editor, click a underline to see a suggestion, or dictate with your voice. The engine also offers rewrites when a sentence needs to be more concise.\n\nTry the suggestions on the right, or press Ctrl+Alt+G to toggle checking.",
 "I just wanted to touch base and circle back on the launch plan. Due to the fact that we have a large number of moving parts, it is important to note that we should prioritize the low-hanging fruit first.\n\nThe team has the ability to make a decision by Friday, and we will leverage the new dashboard in order to move the needle.",
 "The door was open, it was cold. However, we need more water. I do agree. We made a decision and he has an understanding. It happens everyday. It maybe true. All units are more better. He have peace of mind, I think.",
 "Their is a problem. It is a apple and i may go in may 2026. Did he go? He go to work. An HVAC unit at 3 p.m. in notes.md is ready.The end. We'll see. There are many things.",
 "The the report was was written by the team on monday. its' a good one!! Really really good..  Send it to bob@example.com or see https://example.com/a?b=c for `code here` details.",
 "Everyone are here. Each are ready. They is late and we was early. I is tired. It don't work, she weren't there. There is many problems and there was several issues.",
 "Your welcome. Its a nice day and it's color is blue. I have to much work. That is more then enough. We might possibly go. Would of, could of, should of.",
 "The ATM machine ate my PIN number. Irregardless, alot of people could care less. Between you and I, this is different than before. The reason is because less people came.",
 "I think maybe we should sort of consider it. It seems that perhaps this is kind of important. I believe it is somewhat useful. Arguably it works.",
 "This is very very good. It is really really great. The thing is just a thing. Very nice. Really nice. Just great. Actually, it is actually basically fine.",
 "Sorry to bother you, but I just wanted to ask. Apologies for the delay. Everyone always says nobody ever listens. It is definitely, absolutely, completely true.",
 "The fireman and the policeman spoke to the chairman about manpower. The stewardess helped the elderly. We should whitelist it and blacklist that.",
 "WE NEED THIS DONE NOW! Why is this taking so long?! Stop!!! Do it! Now! Please! Thanks!",
 "The report was written by the committee. The data was quickly reviewed by three engineers. It was approved. Mistakes were made. The house is being built.",
 "We need to make a decision. They provide assistance. She gave a presentation and took a decision. He did an analysis. They conducted an investigation and performed an evaluation. Making an improvement is hard.",
 "Honestly, obviously, clearly, really, basically and literally everything is totally and completely fine, definitely.",
 "He said (this is fine. She replied [no it is not. They wrote {maybe}. An extra ) here.",
 "Dr. Smith and Mr. Jones met at 5 p.m. on Jan. 5 in St. Louis. e.g. this, i.e. that, etc. and so on. J. K. Rowling wrote it. It costs 3.50 dollars.",
 "The colour of the theatre was grey. We organise and analyse. My favourite neighbour travelled to the centre.",
 "dont worry, I cant go and I wont stay. Thats fine. Lets go. Im here and Ive seen it. Youre right, theyre wrong.",
 "teh quick brown fox jumpd over the lazzy dog. Recieve the pakage untill tommorow. Thier wierd freind occured seperate.",
 "This sentence starts the same. This sentence also starts the same. This sentence is the third. This one too. This is five. This is six.",
 "one. two. three. four. five. six. seven. eight.",
 "It is what it is. There is a way. It was fine. There were three. It are bad.",
 "We utilize synergy to leverage our paradigm. We facilitate and endeavor to commence. At the end of the day, we think outside the box and push the envelope. It is a game changer.",
 "more better, most best, more easier, most easiest, more faster, less taller, most biggest, more water, most interest, least paper.",
 "A hour ago, an university student saw an one-time offer. A apple, an banana, a honest man, an European, a umbrella, an FBI agent, a NASA launch, a X-ray.",
 "the team met on tuesday and wednesday in march. we spoke english and french. in may we go. he may come. i speak spanish, polish the car, and march on.",
 "Maybe we should go. Anyway we are done. Everyday use is fine. I go there everyday. We work everyday, and it may be late. He maybe late.",
 "Let it go. Did she have time? Make it work. Will he come? It make sense. She do the work. He have a car. It seem fine. Does it need more? If he want, he can.",
 "In 2020, we were ready. Today, I am tired. The pump is old, it needs replacing. We tried it, they did not like it. Yes, I have. When I arrived, he was gone.",
 "I do. I does. I has. i do not know. I are. I is.",
 "Visit www.example.org or C:\\Users\\jamie\\file.txt now. Node.js and example.com are fine. Email me at a.b@c.io. The ``inline`` code and `more` code.",
 "\u201cSmart quotes\u201d don\u2019t break things. It\u2019s fine \u2014 really. The caf\u00e9\u2019s na\u00efve r\u00e9sum\u00e9 is here\u2026 and \u201ctheir is\u201d a problem.",
 "Line one has no period\nLine two has none either\n\nNew paragraph here. it continues\n- list item one\n- list item two",
 "    indented code-like line\n\ttabbed line.  Two spaces after.\n\n\n\nMany blank lines.",
 "Whose going? Who's car is this? You're house is big. They're dog ran. Weather or not we go. In the passed, we lost. Quiet a lot. Loose the game. A peace of cake and a piece of mind.",
 "CEO's and CTO's met. The 1990's were fun. The API's are down. DVD disc and CD disc. HIV virus. GPS system.",
 "This is a test of a really long paragraph. " * 40,
 "Short one. A much longer sentence follows here with many more words than the first one had in it. Tiny. Another fairly long sentence appears in the text to add some variety for readers. End.",
 "He quickly, quietly, carefully and slowly walked. She happily and loudly sang really badly.",
 "Formal test: don't, can't, won't, it's, I'm, we're. Casual test: kids got a lot of stuff, pretty cool and super awesome things.",
 "A number of the units in the back of the shop is broken. The dog chased its' tail. He made the the same mistake.",
 "The tech's found a issue with the condenser, its leaking. Me and him was going to replaced the coil but the part have not arrived. We was told it would of been here.",
]
VOICE = ["hello there period this is a test comma right question mark", "um so new paragraph uh the pump failed exclamation point open quote done close quote",
         "first item new line second item colon detail semicolon more dash end", ""]

random.seed(7)
sents = []
for t in BASE:
    for s in t.replace("\n", " ").split(". "):
        s = s.strip()
        if 3 < len(s) < 220:
            sents.append(s if s[-1:] in ".!?" else s + ".")
mixed = []
for i in range(70):
    parts = random.sample(sents, random.randint(1, 14))
    mixed.append("".join(p + random.choice([" ", " ", " ", "\n", "\n\n", "  "]) for p in parts).rstrip())
cases = [{"text": t, "options": {}} for t in BASE + mixed]
for t in BASE[14:24] + mixed[:12]:
    cases.append({"text": t, "options": {"formality": "formal"}})
    cases.append({"text": t, "options": {"formality": "casual", "dialect": "en-GB"}})
    cases.append({"text": t, "options": {"categories": ["correctness", "clarity"], "min_severity": "medium", "max_findings": 5}})

engine = WritingEngine(dictionary_path=str(Path(tempfile.mkdtemp()) / "user.json"))
out = []
for c in cases:
    r = engine.check(c["text"], c["options"]).to_dict()
    out.append({
        "text": c["text"], "options": c["options"],
        # rule, start, end, severity, replacements, message: enough to catch any drift
        "findings": [[f["rule_id"], f["start"], f["end"], f["severity"], f["replacements"], f["message"]] for f in r["findings"]],
        "scores": r["stats"]["scores"], "overall": r["stats"]["overall"], "grade": r["stats"]["grade"],
        "words": r["stats"]["words"], "sentences": r["stats"]["sentences"],
        "tone": [[t["label"], t["score"]] for t in r["tone"]],
        "readability": [r["readability"]["flesch_reading_ease"], r["readability"]["grade_level"], r["readability"]["label"]],
    })
dest = Path(__file__).resolve().parent / "golden.json"
dest.write_text(json.dumps({"cases": out, "voice": [[v, postprocess_transcript(v)] for v in VOICE]}, ensure_ascii=False), encoding="utf-8")
print("wrote", dest, len(out), "cases", sum(len(c["findings"]) for c in out), "findings")
