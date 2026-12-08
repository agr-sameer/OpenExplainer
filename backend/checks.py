"""The script rules from the writing skills, checked by code.

A small model reads a skill and still forgets it. These are the parts that can be measured, so they
are measured: shown to you next to the script, and sent back to the writer for the rewrite."""
import re
from . import hooks, langs, text

WPS = 2.45  # spoken words per second
STOP = set("the a an of in on to for and hai hain tha thi the ka ki ke ko se mein aur par ek yeh woh kya kaise kyun".split())


def _words(s):
    return text.for_screen(str(s)).split()


def _keys(s):
    return {w.strip(".,?!:;'\"").lower() for w in _words(s)} - STOP - {""}


ENGLISH = set("the is are was were of in on and to that this with for it as by at from has had have be been but not they their its an which what who how when would could will can than then there these those into about over after before while because".split())


def looks_english(text):
    """True when a line is mostly English function words: Hinglish keeps Hindi grammar words (hai, ka, ke, mein, ko)."""
    words = re.findall(r"[A-Za-z']+", text.lower())
    return len(words) >= 5 and sum(w in ENGLISH for w in words) / len(words) >= 0.3


def run(script, seconds=50, brand="", lang=None):
    """[{id, beat, text, fix}] - an empty list means every measurable rule passes."""
    beats = (script or {}).get("beats") or []
    if not beats:
        return []
    out = []
    L = langs.get(lang)
    end = r"(?=\s|[,.!?।:;]|$)"
    greeting = re.compile(r"^\s*" + L["greeting"] + end, re.I)
    extra_ask = re.compile(r"(?<!\w)" + L["extra_ask"] + end, re.I)

    def add(rule, message, fix, beat=None):
        out.append({"id": rule, "beat": beat, "text": message, "fix": fix})

    total = sum(len(_words(b.get("show", ""))) for b in beats)
    estimate = total / WPS + 0.22 * len(beats) + 2
    if estimate > (seconds * 1.2 if seconds > 60 else min(62, seconds * 1.2)):
        add("length", f"About {estimate:.0f}s of speech for a {seconds}s reel ({total} words).",
            f"Cut to about {int((seconds - 4) * WPS)} spoken words.")
    first = str(beats[0].get("show", ""))
    opening = re.split(r"(?<=[.?!])\s+", first.strip())[0]
    if greeting.search(opening):
        add("greeting", "The reel opens with a greeting or an intro.", "Start on the hook: the fact or the tension.", 0)
    if len(_words(opening)) > 12:
        add("hook-long", f"The opening sentence is {len(_words(opening))} words, longer than 3 to 5 seconds.",
            "Make the first sentence 12 words or fewer.", 0)
    for i, b in enumerate(beats[1:-1], 1):
        n = len(_words(b.get("show", "")))
        if n > 24:
            add("beat-long", f"Scene {i + 1} is {n} words, about {n / WPS:.0f}s on one idea.",
                f"Split or trim scene {i + 1} to 24 words or fewer.", i)
    last = str(beats[-1].get("show", ""))
    own = re.sub(r"(?i)follow [^.?!]*[.?!]?", "", last)
    if extra_ask.search(" ".join(str(b.get("show", "")) for b in beats)):
        add("one-ask", "There is more than one request to the viewer.", "Keep only the follow and comment line.", len(beats) - 1)
    if not re.search(r"[?؟]\s*$", re.sub(r"(?i)\s*follow [^.?!]*[.?!]?\s*$", "", last).strip()) and "?" not in last and "؟" not in last:
        add("question", "The ending has no question, so viewers do not know what to write in the comments.",
            "End the last scene with ONE specific question that tells viewers what to answer in the comments.", len(beats) - 1)
    if langs.key(lang) == "hinglish":
        english = [i for i, b in enumerate(beats) if looks_english(re.sub(r"(?i)follow [^.?!]*[.?!]?", "", str(b.get("show", ""))))]
        if script.get("postCaption") and looks_english(str(script["postCaption"])):
            english.append(-1)
        if english:
            add("language", f"{len(english)} caption line(s) are English, not Hinglish.",
                "Rewrite every \"show\" line (and postCaption) as Hindi in English letters, like 'Ek company 9 din mein khatam ho gayi', not as English.",
                english[0] if english[0] >= 0 else None)
    hook_words = _keys(opening) - _keys(brand)
    if hook_words and len(beats) > 2 and not hook_words & _keys(own):
        add("loop", "The ending does not echo the hook, so a replay does not loop.",
            "Repeat one key word of the hook in the last scene.", len(beats) - 1)
    if not any(re.search(r"\d", str(b.get("show", ""))) for b in beats[:2]):
        add("concrete", "No number in the first two scenes.", "If the sources give one, put a concrete number up front.", 0)
    return out
