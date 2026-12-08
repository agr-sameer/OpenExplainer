"""Trend research, scored the way the trend-analyst skill does it: verify, score brand fit 1-5 on
four things, skip anything under 12/20, give three angles and commit to one."""
import datetime
from pathlib import Path
from . import config, langs, llm, research, skills, store

PROMPT = (Path(__file__).parent / "prompts" / "trends.md")
QUERIES = ["surprising science discovery this week", "technology news today", "viral story explained",
           "history mystery solved news", "health research new study"]
SCORES = ("relevance", "audience", "risk", "speed")


def headlines(theme, report=lambda *a: None):
    queries = [f"{theme} news", f"{theme} story this week", f"{theme} controversy OR launch"] if theme else QUERIES
    seen, rows, errors = set(), [], []
    for i, q in enumerate(queries):
        report(f"Searching: {q}", 0.05 + 0.4 * i / len(queries))
        try:
            hits = research.search(q, 8, news=True)
        except RuntimeError as e:
            errors.append(str(e))
            continue
        for h in hits:
            key = h["title"].lower()[:60]
            if h.get("url") and key not in seen:
                seen.add(key)
                rows.append({"id": f"H{len(rows) + 1}", "title": h["title"][:160], "url": h["url"],
                             "date": str(h.get("date", ""))[:25], "snippet": (h.get("snippet") or "")[:220]})
    if not rows:
        raise RuntimeError(errors[0] if errors else "No headlines found.")
    return rows[:32]


def _score(v):
    try:
        return max(1, min(5, int(round(float(v)))))
    except (TypeError, ValueError):
        return 1


def clean(raw, rows):
    """Code, not the model, adds up the score and decides what is skipped."""
    by_id = {r["id"]: r for r in rows}
    out = []
    for t in raw.get("trends") or []:
        if not isinstance(t, dict) or not str(t.get("trend", "")).strip():
            continue
        links = [by_id[i] for i in t.get("headlines") or [] if i in by_id]
        if not links:  # a trend no headline supports is not a trend
            continue
        scores = {k: _score((t.get("scores") or {}).get(k)) for k in SCORES}
        total = sum(scores.values())
        angles = [{k: str(a.get(k, ""))[:240] for k in ("angle", "why", "format", "hook", "effort")}
                  for a in (t.get("angles") or [])[:3] if isinstance(a, dict) and a.get("angle")]
        try:
            pick = max(0, min(len(angles) - 1, int(t.get("recommended", 0))))
        except (TypeError, ValueError):
            pick = 0
        out.append({"trend": str(t["trend"])[:120], "what": str(t.get("what", ""))[:300],
                    "lifecycle": str(t.get("lifecycle", "unknown"))[:20], "scores": scores, "total": total,
                    "verdict": "ride" if total >= 12 and angles and t.get("lifecycle") != "declined" else "skip",
                    "postBy": str(t.get("postBy", ""))[:60], "risk": str(t.get("riskNote", ""))[:240],
                    "angles": angles, "recommended": pick,
                    "headlines": [{k: h[k] for k in ("title", "url", "date")} for h in links[:3]]})
    return sorted(out, key=lambda x: (x["verdict"] != "ride", -x["total"]))


def research_trends(theme="", report=lambda *a: None, language=None):
    language = langs.key(language or config.env("DEFAULT_LANGUAGE", langs.DEFAULT))
    rows = headlines(theme, report)
    report("Scoring brand fit", 0.55)
    done = [p["topic"] for p in store.listing()][:20]
    listing = "\n".join(f'[{r["id"]}] {r["date"]} {r["title"]} :: {r["snippet"]}' for r in rows)

    def check(o):
        if not clean(o, rows):
            raise ValueError("no usable trends: each needs headline ids from the list")

    raw = llm.chat_json(langs.apply(PROMPT.read_text(encoding="utf-8"), language, config.brand_name()) + skills.block("trends", language),
                        f"TODAY: {datetime.date.today().isoformat()}\nTHEME: {theme or 'any'}\n"
                        f"ALREADY DONE: {done}\nHEADLINES:\n{listing}", check, label="Scoring trends for your brand")
    llm.unload()
    return {"trends": clean(raw, rows), "checked": datetime.datetime.now().strftime("%d %b %Y, %H:%M")}
