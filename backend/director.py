"""AI motion director: picks the graphic, the moment it appears and the footage queries per beat.
The model proposes; code validates against the catalogue and the sources, and falls back to rules."""
import json, re
from pathlib import Path
from . import catalog, config, facts, llm, logs, motionspec, sfxkit, skills, text

PROMPT = Path(__file__).parent / "prompts" / "director.md"
TRANSITIONS = {"cut", "fade", "wipe", "zoom", "slide", "zoomIn", "slideLeft", "slideUp", "slideDown", "flash", "blur", "spin", "glitch"}
MONEY = re.compile(r"[$₹]\s?(\d[\d,]*(?:\.\d+)?)\s*(billion|million|crore|lakh|bn|mn|B|M)?\b", re.I)
THREE_D = {"coins3d", "globe3d", "particles3d", "tunnel3d"}
RAISED = re.compile(r"raise|invest|funding|valuation|unicorn|revenue|kama|profit|paise|crore|billion|million|daal|lagaye|ipo", re.I)
LOSS = re.compile(r"loss|nuksaan|debt|karz|write.?off|ghata|bankrupt|crash", re.I)
GLOBAL = re.compile(r"global|world|duniya|countries|country|desh|videsh|international|expan", re.I)
TURN = re.compile(r"\blekin\b|\bphir\b|\bpar tab\b|suddenly|achanak|badal|turning|pivot|crash|crisis|lockdown|pandemic", re.I)
WIN = re.compile(r"unicorn|record|ipo|listing|jeet|success|profitable|number one|no\. ?1|sabse bada|milestone|launch hua", re.I)
CHARTS = {"chart", "lineChart", "barChart", "donut", "compare", "flow", "list", "timeline", "stamp", "lossCard", "collapse"}
SHORT = {"billion": "B", "bn": "B", "b": "B", "million": "M", "mn": "M", "m": "M", "crore": " Cr", "lakh": " L"}


def _money(show):
    m = MONEY.search(show)
    if not m:
        return None
    cur = m.group(0)[0]
    num = float(m.group(1).replace(",", ""))
    suf = SHORT.get((m.group(2) or "").lower(), "")
    return cur, (int(num) if num.is_integer() else num), suf


def rules(beat, prev_type=None):
    """Keyword based choice, used when the model is unavailable or its pick is rejected."""
    show = beat.get("show", "")
    low = show.lower()
    money = _money(show)
    found = []
    pct = re.search(r"(\d+(?:\.\d+)?)\s*(%|percent)", low)
    count = re.search(r"\b(\d[\d,]{1,})\s*\+?\s+(buildings?|stores?|offices?|users?|cities|city|employees?|log|outlets?|countries)\b", low)
    if re.search(r"bankrupt|chapter 11|shut ?down|band ho|ban lag|resign", low):
        word = "CHAPTER 11" if "chapter 11" in low else "RESIGNED" if "resign" in low else "BANKRUPT" if "bankrupt" in low else "BAND"
        found.append(("stamp", {"text": word}))
    if money and re.search(r"loss|nuksaan|burn|debt|karz|write.?off|ghata", low):
        found.append(("lossCard", {"value": f"-{money[0]}{money[1]}{money[2]}", "title": "NET LOSS"}))
    if money and re.search(r"daal|invest|raise|funding|paise|liye|diye|kharch|deal|khareed", low):
        found.append(("moneyStack", {"prefix": money[0], "value": money[1], "suffix": money[2], "kicker": ""}))
    if count:
        found.append(("dotField", {"value": count.group(1).replace(",", ""), "label": count.group(2), "suffix": ""}))
    if pct:
        found.append(("donut", {"value": pct.group(1), "label": ""}))
    if money:
        found.append(("hookStat", {"value": f"{money[0]}{money[1]}{money[2]}", "label": beat.get("chip", "")}))
    first = re.split(r"(?<=[.?,])\s", show.strip())[0]
    short = " ".join(first.split()[:7]).rstrip(".,")
    found += [("kinetic", {"text": short}), ("statement", {"text": short})]
    for t, props in found:
        c = catalog.clean(t, props)
        if t != prev_type and c is not None:
            return [{"type": t, "at_word": "", "props": c}]
    return [{"type": "statement", "at_word": "", "props": {"text": short}}]


def _accept(v, beat, sources):
    if not isinstance(v, dict) or v.get("type") not in catalog.DIRECTABLE:
        return None
    props = catalog.clean(v["type"], v.get("props") or {})
    if props is None:
        return None
    # numbers must be in the sentence itself or in a cited source
    extra = facts.missing(facts.shown_text(props), sources, beat.get("sources"))
    if [n for n in extra if n not in facts.NUM.findall(beat.get("show", ""))]:
        return None
    out = {"type": v["type"], "at_word": str(v.get("at_word") or ""), "props": props}
    if catalog.style_of(v.get("style")):
        out["style"] = catalog.style_of(v["style"])
    if v.get("sound") == "none" or v.get("sound") in sfxkit.CUES:
        out["sound"] = v["sound"]
    return out


def _coins(beat, visual):
    """The beat's sum of money as a coin-rain card, or None."""
    money = _money(beat.get("show", ""))
    props = visual.get("props") or {}
    if money:
        value = f"{money[0]}{money[1]}{money[2]}"
    elif visual.get("type") in ("moneyStack", "counter") and props.get("value") is not None:
        value = f"{props.get('prefix', '')}{props['value']}{props.get('suffix', '')}"
    else:
        value = str(props.get("value", "")) if visual.get("type") == "hookStat" else ""
    if not re.search(r"[$\u20b9]|rupee|crore|lakh|billion|million", f"{value} {beat.get('show', '')}", re.I) or not re.search(r"\d", value):
        return None
    clean = catalog.clean("coins3d", {"value": value, "label": str(props.get("label", ""))[:40], "kicker": str(props.get("kicker", ""))[:30]})
    if clean is None:
        return None
    return {"type": "coins3d", "at_word": visual.get("at_word", ""), "props": clean}


def accents(plan, beats, level="some"):
    """Make sure the 3D and particle graphics are actually used where the story calls for them.

    The model (and the rule fallback) mostly pick flat cards, so code adds the moments:
    coins for money coming in, a globe for expansion, a tunnel at a turning point, particles behind
    a money or tech line, and a burst on a win. level: off | some | more."""
    if level == "off":
        for beat in beats:
            row = plan[beat["id"]]
            row["backdrop"] = None if row.get("backdrop") and row["backdrop"]["type"] in THREE_D else row.get("backdrop")
            row["visuals"] = [v for v in row["visuals"] if v["type"] not in THREE_D] or rules(beat)
        return plan
    cap = {"some": {"coins3d": 1, "globe3d": 1, "backdrop": 2, "burst": 1},
           "more": {"coins3d": 2, "globe3d": 1, "backdrop": 4, "burst": 2}}["more" if level == "more" else "some"]
    used = {k: sum(v["type"] == k for r in plan.values() for v in r["visuals"]) for k in ("coins3d", "globe3d")}
    inner = beats[1:-1]
    # money beats whose card is already about the sum come first
    for beat in sorted(inner, key=lambda b: plan[b["id"]]["visuals"][0]["type"] not in ("moneyStack", "hookStat", "counter")):
        row, show = plan[beat["id"]], beat.get("show", "")
        first = row["visuals"][0]
        if used["coins3d"] >= cap["coins3d"] or first["type"] in CHARTS | THREE_D:
            continue
        if RAISED.search(show) and not LOSS.search(show):
            coins = _coins(beat, first)
            if coins:
                row["visuals"][0] = coins
                used["coins3d"] += 1
    for beat in inner:
        row = plan[beat["id"]]
        if used["globe3d"] >= cap["globe3d"]:
            break
        if GLOBAL.search(beat.get("show", "")) and row["visuals"][0]["type"] in ("kinetic", "statement", "dotField", "bigWord"):
            value = row["visuals"][0]["props"].get("value")
            row["visuals"][0] = {"type": "globe3d", "at_word": "", "props": catalog.clean("globe3d", {"value": value, "label": "expansion"}) or {}}
            used["globe3d"] += 1

    def free(beat):
        row = plan[beat["id"]]
        return not row.get("backdrop") and not any(v["type"] in THREE_D | {"chart", "lineChart", "barChart"} for v in row["visuals"])

    count = sum(bool(r.get("backdrop")) for r in plan.values())
    for kind, wanted in (("tunnel3d", TURN), ("particles3d", RAISED), ("particles3d", re.compile(r"tech|app\b|ai\b|internet|online|data", re.I))):
        for beat in inner:
            if count < cap["backdrop"] and free(beat) and wanted.search(beat.get("show", "")):
                plan[beat["id"]]["backdrop"] = {"type": kind, "at_word": "", "props": {}}
                count += 1
                break
    if not count:  # a story with none of those words still gets one moving 3D layer
        for beat in inner:
            if free(beat):
                plan[beat["id"]]["backdrop"] = {"type": "particles3d", "at_word": "", "props": {}}
                break
    bursts = sum(bool(r.get("accent")) for r in plan.values())
    for beat in beats[1:]:
        row, hit = plan[beat["id"]], WIN.search(beat.get("show", ""))
        if bursts < cap["burst"] and hit and not row.get("accent"):
            row["accent"] = {"type": "burst", "at_word": hit.group(0), "props": {}}
            bursts += 1
    return plan


def validate(raw, beats, sources):
    by_id = {str(b.get("id")): b for b in (raw or {}).get("beats", []) if isinstance(b, dict)}
    plan, prev = {}, None
    for b in beats:
        r = by_id.get(b["id"]) or {}
        picked = [x for x in (_accept(v, b, sources) for v in (r.get("visuals") or [])[:4]) if x]
        visuals = [x for x in picked if x["type"] not in catalog.BACKDROPS and x["type"] != "burst"][:2]
        accent = next((x for x in picked if x["type"] == "burst"), None)
        wanted = r.get("backdrop")
        backdrop = next((x for x in picked if x["type"] in catalog.BACKDROPS), None)
        if not backdrop and wanted in catalog.BACKDROPS:
            backdrop = {"type": wanted, "at_word": "", "props": {}}
        if backdrop and backdrop["type"] == "ambient" and not backdrop["props"].get("spec"):  # a mood needs a scene, pick the one that fits the words
            backdrop["props"] = catalog.clean("ambient", {"preset": motionspec.guess(b.get("show", "")) or "dust"}) or {}
        by = "ai"
        if not visuals:
            by = "rules"
            own = b.get("visual") or {}
            mine = _accept({"type": own.get("type"), "props": {k: x for k, x in own.items() if k != "type"}}, b, sources)
            visuals = [mine] if mine and mine["type"] != prev else rules(b, prev)
        prev = visuals[-1]["type"]
        shots = [str(q)[:80] for q in (r.get("shots") or []) if isinstance(q, str) and q.strip()][:3]
        if b.get("footage") and b["footage"] not in shots:
            shots.append(b["footage"])
        lt = r.get("lowerThird") or b.get("lowerThird") or {}
        lt = catalog.clean("lowerThird", lt) if isinstance(lt, dict) else None
        if lt and facts.missing(facts.shown_text(lt), sources, b.get("sources")):
            lt = None
        plan[b["id"]] = {"visuals": visuals, "shots": shots, "lowerThird": lt, "by": by, "backdrop": backdrop, "accent": accent,
                         "transition": r.get("transition") if r.get("transition") in TRANSITIONS else "fade"}
    return plan


def direct(project, report=lambda *a: None):
    """Returns {beat id: plan}."""
    beats = project["script"]["beats"]
    sources = project.get("sources", [])
    sounds = ", ".join(f"{k} ({v})" for k, v in sfxkit.CUES.items())
    lines = []
    for i, b in enumerate(beats):
        facts_text = " ".join(s["text"][:500] for s in sources if s["id"] in (b.get("sources") or []))[:900]
        lines.append(json.dumps({"id": b["id"], "role": b.get("role"), "caption": b["show"], "facts": facts_text,
                                 "writer_idea": b.get("visual"), "footage_idea": b.get("footage")}, ensure_ascii=False))
    raw, note = None, ""
    report("Director: choosing graphics and shots", 0.05)
    try:
        def check(o):
            if not isinstance(o.get("beats"), list):
                raise ValueError("need a beats list")
        raw = llm.chat_json(PROMPT.read_text(encoding="utf-8").replace("{BRAND}", config.brand_name()) + skills.block("director"),
                            f"TOPIC: {project['topic']}\n\nCATALOGUE:\n{catalog.menu()}\n\nSOUNDS: {sounds}\n\nBEATS:\n" + "\n".join(lines), check, tries=2, label="AI director: graphics and shots")
    except RuntimeError as e:
        note = f"The AI director did not answer, so simple rules chose the graphics ({str(e)[:200]}). Use 'Redo graphics' to ask again."
        logs.warn(note)
    finally:
        llm.unload()
    plan = accents(validate(raw, beats, sources), beats, config.env("EFFECTS_3D", "some"))
    used = [v["type"] for r in plan.values() for v in [*r["visuals"], r.get("backdrop"), r.get("accent")] if v]
    logs.info(f"Graphics chosen: {', '.join(used)} ({sum(r['by'] == 'ai' for r in plan.values())}/{len(plan)} scenes by the AI)")
    project["directorNote"] = note
    return plan


def anchor(words, phrase):
    """Start time of the word a graphic is tied to (numbers are matched in their spoken form)."""
    if not phrase:
        return None
    texts = [w["text"] for w in words]
    for candidate in (phrase, text.for_screen(phrase)):
        run = text.find_run(texts, candidate)
        if run:
            return words[run[0]]["start"]
    return None
