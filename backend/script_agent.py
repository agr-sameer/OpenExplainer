"""topic -> research -> script -> fact flags."""
import json
import re
from pathlib import Path
from . import catalog, checks, config, facts, hooks, langs, llm, logs, research, skills, store, text

PROMPTS = Path(__file__).parent / "prompts"
VISUALS = set(catalog.DIRECTABLE) | {"none"}
LATIN = re.compile(r"[A-Za-z]")


def default_language():
    return langs.key(config.env("DEFAULT_LANGUAGE", langs.DEFAULT))


def suggest_topics(theme: str, report=lambda *a: None, language=None):
    language = langs.key(language or default_language())
    report("Reading recent headlines", 0.2)
    heads = []
    for q in ([theme] if theme else ["surprising science news", "history mystery", "how things work", "tech news"]):
        try:
            heads += [h["title"] for h in research.search(q, 8, news=True)]
        except logs.Problem as e:
            logs.warn(f"No headlines for '{q}': {e}")
    done = [p["topic"] for p in store.listing()]
    report("Asking the model for angles", 0.5)

    def check(o):
        assert_(isinstance(o["topics"], list) and o["topics"], "topics list is empty")

    out = llm.chat_json(langs.apply((PROMPTS / "topics.md").read_text(encoding="utf-8"), language, config.brand_name()) + skills.block("topics", language),
                        f"THEME: {theme or 'any'}\nDONE: {done}\nHEADLINES:\n- " + "\n- ".join(heads[:24]) +
                        "\nGive 8 topics.", check, label="Suggesting topics")
    llm.unload()
    return out["topics"]


def assert_(cond, msg):
    if not cond:
        raise ValueError(msg)


def check_script(o, lang=None):
    beats = o["beats"]
    assert_(isinstance(beats, list) and 4 <= len(beats) <= 80, "need 4 to 80 beats")
    for i, b in enumerate(beats):
        assert_(str(b.get("say", "")).strip() and str(b.get("show", "")).strip(), f"beat {i + 1} needs say and show")
        assert_(langs.say_ok(lang, b["say"]), f"beat {i + 1} 'say' must be entirely Devanagari, no Latin letters")
    words = sum(len(text.for_screen(str(b["show"])).split()) for b in beats)
    assert_(words <= 165, f"the script is {words} spoken words, cut it to 130")


def normalise(script: dict, sources: list) -> dict:
    for i, b in enumerate(script["beats"]):
        b.setdefault("id", f"b{i + 1}")
        v = b.get("visual")
        if not isinstance(v, dict) or v.get("type") not in VISUALS:
            b["visual"] = {"type": "none"}
        b["sources"] = [s for s in (b.get("sources") or []) if any(x["id"] == s for x in sources)]
        flags = facts.number_flags(b, sources) if sources else []  # nothing to check numbers against
        if flags != b.get("flags"):
            b["verified"] = False
        b["flags"] = flags
        b.setdefault("verified", False)
    return script


def _sentences(s):
    return [x for x in re.split(r"(?<=[.?।])\s+", s.strip()) if x]


CALL = re.compile(r"follow|subscribe|फॉलो|फोलो|सब्सक्राइब", re.I)
COMMENT = re.compile(r"comment|कमेंट", re.I)


def _is_call(sentence):
    """The writer's own "follow us" line (or a bare "comment below") goes; a question that asks for comments stays."""
    if CALL.search(sentence):
        return True
    return bool(COMMENT.search(sentence)) and not sentence.rstrip().endswith(("?", "؟"))


def _norm(sentence):
    return re.findall(r"\w+", sentence.lower())


def _same(a, b):
    """Two sentences that say the same thing: identical words, or nearly all words shared."""
    x, y = set(a), set(b)
    if not x or not y:
        return False
    return a == b or (min(len(x), len(y)) >= 3 and len(x & y) / len(x | y) >= 0.75)


def dedupe(script: dict) -> dict:
    """A sentence repeated (or reworded a little) near the end of a script is dropped, keeping the first."""
    seen = {"say": [], "show": []}
    for b in script["beats"]:
        for key in ("say", "show"):
            keep = []
            for sentence in _sentences(b.get(key) or ""):
                n = _norm(sentence)
                if any(_same(n, old) for old in seen[key][-12:]):
                    logs.info(f"Removed a repeated line from the script: {sentence[:80]}")
                    continue
                seen[key].append(n)
                keep.append(sentence)
            if keep:  # never empty a beat
                b[key] = " ".join(keep)
    return script


def brand_names(brand: dict):
    """(name on screen, name for the voice)"""
    name = str(brand.get("name") or config.brand_name()).strip()
    say = str(brand.get("nameSay") or "").strip()
    if LATIN.search(say):
        say = ""
    return name, say


def brand_lines(script: dict, topic: str, brand: dict = None, lang=None) -> dict:
    """The welcome, the lesson and the follow line are brand rules, so code guarantees them."""
    L = langs.get(lang)
    name, name_say = brand_names(brand or {})
    if not L["say_latin"] and not name_say:
        name_say = name if L["show_deva"] and not LATIN.search(name) else ""
    subject = str(script.get("subject") or topic).strip()
    script["subject"] = subject
    subject_say = str(script.get("subjectSay") or "").strip()
    if L["say_latin"]:
        subject_say = subject
    elif not subject_say or LATIN.search(subject_say):
        subject_say = ""
    fill = dict(name=name, name_say=name_say or name, subject=subject, subject_say=subject_say)
    show_fill = dict(fill, name_say=name_say or name, subject_say=subject_say or subject) if L["show_deva"] else fill
    first, last = script["beats"][0], script["beats"][-1]
    welcome_show = L["welcome"].format(**show_fill)
    if welcome_show.lower().rstrip(".।") not in first["show"].lower():
        if subject_say or L["say_latin"]:
            story_show, story_say = L["story"].format(**show_fill), L["story_say"].format(**fill)
        else:  # the voice cannot say the subject name, so the story line is generic
            story_show, story_say = L["story_plain"], "सुनिए आज की कहानी।"
        first["show"] = f'{first["show"].rstrip()} {welcome_show} {story_show}'
        hello = L["hello_say"].format(**fill) + " " if (name_say or L["say_latin"]) else ""
        first["say"] = f'{first["say"].rstrip()} {hello}{story_say}'
    lesson, lesson_say = str(script.get("lesson") or "").strip(), str(script.get("lessonSay") or "").strip()
    if L["say_latin"] and lesson and not lesson_say:
        lesson_say = lesson
    if lesson and not L["show_deva"] and re.search(r"[\u0900-\u097F]", lesson):
        lesson = script["lesson"] = ""  # a Devanagari lesson cannot go into on-screen Latin text, and the beat already carries one
    if lesson and text.find_run(last["show"].split(), lesson) is None:
        if lesson_say and langs.say_ok(lang, lesson_say):
            parts, says = _sentences(last["show"]), _sentences(last["say"])
            at = max(0, len(parts) - 1)
            last["show"] = " ".join(parts[:at] + [lesson] + parts[at:])
            last["say"] = " ".join(says[:at] + [lesson_say] + says[at:])
        else:
            script["lesson"] = ""
    mark = L["follow_mark"].format(**show_fill).lower()
    if mark not in last["show"].lower():
        parts, says = _sentences(last["show"]), _sentences(last["say"])
        # the writer often adds its own "follow us" line, and a second one would repeat the ending
        parts = [x for x in parts if not _is_call(x)]
        says = [x for x in says if not _is_call(x)]
        # the question stays where the writer put it (viewers answer it in the comments); the follow line closes
        parts.append(L["only"].format(**show_fill))
        says.append(L["only_say"].format(**fill) if (name_say or L["say_latin"]) else L["no_name_only"])
        last["show"], last["say"] = " ".join(parts), " ".join(says)
    return dedupe(script)


def check_hooks(o, lang=None):
    rows = o["hooks"]
    assert_(isinstance(rows, list) and len(rows) >= 3, "give three hooks")
    assert_(len({str(h.get("formula")) for h in rows[:3]}) == 3, "use three different formulas")
    for h in rows[:3]:
        assert_(str(h.get("say", "")).strip() and str(h.get("show", "")).strip(), "each hook needs say and show")
        assert_(langs.say_ok(lang, h["say"]), "'say' must be entirely Devanagari")


def rank_hooks(rows):
    out = []
    for h in rows[:3]:
        try:
            formula = hooks.FORMULAS[int(h.get("formula"))]
        except (KeyError, TypeError, ValueError):
            formula = {"id": 0, "name": "own"}
        show = str(h["show"]).strip()
        out.append({"formula": formula["id"], "name": formula["name"], "say": str(h["say"]).strip(), "show": show,
                    "onScreen": " ".join(str(h.get("onScreen", "")).split()[:6]), **hooks.score(show)})
    return sorted(out, key=lambda h: -h["score"])


def write_hooks(packed, head, report, lang=None):
    report("Writing three hooks", 0.35)
    prompt = langs.apply((PROMPTS / "hooks.md").read_text(encoding="utf-8"), lang) + skills.block("hooks", lang)
    check_hooks_l = lambda o: check_hooks(o, lang)
    user = f"{head}\n\nFORMULAS:\n{hooks.menu()}\n\nSOURCES:\n{packed}"
    ranked = rank_hooks(llm.chat_json(prompt, user, check_hooks_l, label="Writing three hooks")["hooks"])
    if ranked[0]["score"] < 50 and not llm.fast():  # ig-reel: under 50 means there is no hook yet
        report("Hooks scored low, trying again", 0.4)
        again = rank_hooks(llm.chat_json(prompt, user + "\n\nThe last set was weak. Be shorter and more concrete.",
                                         check_hooks_l, label="Writing stronger hooks")["hooks"])
        ranked = sorted(ranked + again, key=lambda h: -h["score"])[:3]
    return ranked


def critique(script, lang=None):
    body = "\n".join(f'{i + 1}. {b["show"]}  [footage: {b.get("footage", "")}]' for i, b in enumerate(script["beats"]))

    def check(o):
        assert_(isinstance(o.get("scores"), dict), "scores missing")

    o = llm.chat_json(langs.apply((PROMPTS / "critic.md").read_text(encoding="utf-8"), lang) + skills.block("critic", lang), body, check, tries=2, label="Editor's review")
    scores = {}
    for k in ("hook", "promise", "pace", "spoken", "filmable"):
        try:
            scores[k] = max(1, min(5, int(round(float(o["scores"].get(k))))))
        except (TypeError, ValueError):
            scores[k] = 3
    swipe = o.get("swipe") if isinstance(o.get("swipe"), dict) else {}
    return {"scores": scores, "swipe": {"beat": swipe.get("beat"), "why": str(swipe.get("why", ""))[:200]},
            "fixes": [str(x)[:200] for x in (o.get("fixes") or [])[:4]]}


def _prepare(script, hook):
    if hook:  # code keeps the chosen hook, whatever the model did with beat 1
        script["beats"][0]["say"], script["beats"][0]["show"] = hook["say"], hook["show"]
    for i, b in enumerate(script["beats"]):
        b["id"] = f"b{i + 1}"
        b["verified"] = False
    return script


def write(pid: str, report=lambda *a: None):
    p = store.load(pid)
    brand = p.get("brand") or {}
    lang = langs.key(p.get("language") or default_language())
    check = lambda o: check_script(o, lang)
    mode = p.get("source") or config.env("DEFAULT_SOURCE", "auto")
    sources = []
    if mode != "ai":
        try:
            sources = research.gather(p["topic"], p.get("angle", ""), report, p.get("notes"))
        except logs.Problem as e:
            if mode == "web":
                raise
            logs.warn(f"The web gave nothing usable ({e}). The AI will write this one itself.")
    ai_only = not sources
    if ai_only:
        logs.info("Writing without web sources: the AI uses its own knowledge or invents the story")
    seconds_wanted = int(p.get("seconds", 50))
    words = int(seconds_wanted * 2.4)
    n_beats = 8 if seconds_wanted <= 75 else min(80, max(9, round(seconds_wanted / 8)))
    packed = "\n\n".join(f'[{s["id"]}] {s["title"]}\n{s["text"][:2800]}' for s in sources) or "(none: write from your own knowledge)"
    head = f"TOPIC: {p['topic']}\nANGLE: {p.get('angle') or 'your best'}"
    options = write_hooks(packed, head, report, lang)
    hook = options[0]
    report("Writing the script", 0.5)
    system = langs.apply((PROMPTS / "script.md").read_text(encoding="utf-8"), lang, brand_names(brand)[0]) + skills.block("script", lang)
    if ai_only:
        system += "\n\n" + (PROMPTS / "story.md").read_text(encoding="utf-8")
    user = (f"{head}\nLENGTH: about {p.get('seconds', 50)} seconds, about {words} spoken words, {n_beats} beats."
            + ("" if n_beats == 8 else f"\nThis is a long video: use {n_beats} beats. Keep the hook first and the lesson + question last, and repeat the middle roles (context, key fact, turn, human moment) with new facts in each, so every beat adds something and none repeats. Re-hook every minute or so.")
            + f"\nHOOK say: {hook['say']}\nHOOK show: {hook['show']}\n\nSOURCES:\n{packed}")
    script = _prepare(llm.chat_json(system, user, check, label="Writing the script"), hook)

    report("Quality check", 0.7)
    review, rewritten = None, False
    seconds, name = p.get("seconds", 50), brand_names(brand)[0]
    broken = checks.run(script, seconds, name, lang)
    for c in broken:
        logs.info(f"Script rule: {c['text']}")
    try:
        if not llm.fast():
            review = critique(script, lang)
        fixes = [c["fix"] for c in broken]
        if review and min(review["scores"].values()) < 4:
            fixes += review["fixes"]
        # fast mode rewrites only for the faults that would ruin the reel
        if llm.fast():
            fixes = [c["fix"] for c in broken if c["id"] in ("length", "greeting", "hook-long", "question", "language")]
        if fixes:
            report("Rewriting the weak parts", 0.8)
            second = _prepare(llm.chat_json(system, user + "\n\nAn editor rejected the first draft. Apply:\n- "
                                            + "\n- ".join(fixes), check, label="Rewriting the script"), hook)
            fewer = len(checks.run(second, seconds, name, lang)) < len(broken)
            again = critique(second, lang) if review else None
            better = again and sum(again["scores"].values()) >= sum(review["scores"].values())
            if better or (not again and fewer):
                script, review, rewritten = second, again, True
            else:
                logs.info("The rewrite did not score better, so the first draft was kept")
    except RuntimeError as e:
        logs.warn(f"Quality check skipped: {str(e)[:200]}")
    llm.unload()

    if lang == "hinglish" and any(c["id"] == "language" for c in checks.run(script, seconds, name, lang)):
        try:
            report("Converting English captions to Hinglish", 0.85)
            script = hinglish_fix(script)
        except RuntimeError as e:
            logs.warn(f"Hinglish conversion skipped: {str(e)[:200]}")
    script = brand_lines(script, p["topic"], brand, lang)
    script["language"] = lang
    script["aiWritten"] = ai_only
    timing = hooks.timing([b["show"] for b in script["beats"]], p.get("seconds", 50))
    p = store.load(pid)
    p["sources"], p["script"], p["scenes"], p["direction"] = sources, normalise(script, sources), [], {}
    p["seriesTag"], p["status"], p["approved"] = "", "script", {}
    p["scriptReport"] = {"hooks": options, "chosen": 0, "review": review, "rewritten": rewritten,
                         "seconds": timing.get("total_seconds"), "notes": timing.get("notes", [])[:4]}
    store.save(p)
    return {"beats": len(script["beats"])}


HINGLISH_FIX = """You turn video captions into Hinglish. For each beat you get "say" (the spoken Hindi in Devanagari) and "show" (the on-screen caption, which may be English).
Write "show" again as Hindi in English letters, following "say" word for word, the way people type Hindi in chat:
"Ek company 9 din mein khatam ho gayi". It is NOT an English translation. Keep English only for words people really say in English (valuation, startup, funding).
Numbers and money as digits ($47 billion, 9 din). Keep the same number of sentences, the same names, and any "Follow ..." line as it is.
Also rewrite "postCaption" the same way (Hinglish, first line is a text version of the hook) and keep the hashtags.
Reply with JSON only: {"beats":[{"id":"b1","show":"..."}],"postCaption":"..."}"""


def hinglish_fix(script: dict) -> dict:
    """Rewrites English captions as Hinglish, using the Devanagari voice text as the source of truth."""
    beats = [{"id": b["id"], "say": b["say"], "show": b["show"]} for b in script["beats"]]
    body = json.dumps({"beats": beats, "postCaption": script.get("postCaption", ""), "hashtags": script.get("hashtags", [])}, ensure_ascii=False)

    def check(o):
        assert_(isinstance(o.get("beats"), list) and len(o["beats"]) == len(beats), "return every beat")
        assert_(all(str(x.get("show", "")).strip() for x in o["beats"]), "every beat needs a show line")
        assert_(not any(re.search(r"[\u0900-\u097F]", str(x["show"])) for x in o["beats"]), "show must use English letters only")
    o = llm.chat_json(HINGLISH_FIX, body, check, label="Converting captions to Hinglish")
    by = {x.get("id"): str(x["show"]).strip() for x in o["beats"]}
    for i, b in enumerate(script["beats"]):
        b["show"] = by.get(b["id"]) or str(o["beats"][i]["show"]).strip()
        b["verified"] = False
    if str(o.get("postCaption", "")).strip():
        script["postCaption"] = str(o["postCaption"]).strip()
    return script


def convert_captions(pid: str, report=lambda *a: None):
    p = store.load(pid)
    if not p.get("script"):
        raise logs.Problem("There is no script yet.", "Write the script first.")
    report("Converting captions to Hinglish", 0.3)
    p["script"] = normalise_edit(hinglish_fix(p["script"]), p.get("sources") or [])
    p["script"]["language"] = "hinglish"
    p["language"] = "hinglish"
    store.save(p)
    return {"beats": len(p["script"]["beats"])}


def use_hook(pid: str, index: int):
    """Swap beat 1's opening line for another of the scored hooks."""
    p = store.load(pid)
    report = p.get("scriptReport") or {}
    options = report.get("hooks") or []
    if not (0 <= index < len(options)) or not p.get("script"):
        raise RuntimeError("no such hook")
    old, new = options[report.get("chosen", 0)], options[index]
    first = p["script"]["beats"][0]
    for key in ("say", "show"):
        if old[key] in first[key]:
            first[key] = first[key].replace(old[key], new[key], 1)
        else:  # you edited it: keep whatever follows the first sentence
            first[key] = " ".join([new[key]] + _sentences(first[key])[1:])
    report["chosen"] = index
    p["script"] = normalise_edit(p["script"], p["sources"])
    store.save(p)
    return p


def normalise_edit(script: dict, sources: list) -> dict:
    """Same checks after you edit by hand; a changed line must be verified again."""
    ids = set()
    for b in script["beats"]:
        n = 1
        while not b.get("id") or b["id"] in ids:
            b["id"] = f"b{n}"
            n += 1
        ids.add(b["id"])
    return normalise(script, sources)
