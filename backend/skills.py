"""Craft notes handed to the AI at each step.

A skill is a Markdown file with a short header:

    ---
    name: sound-design
    description: when to use which effect
    stages: director, ai-edit
    ---

skills/ ships with the app. placeholders/skills/ is yours (git-ignored) and is read first.
Small local models have little room, so each stage has a size budget; what does not fit is
reported in Settings rather than silently half-sent."""
import re
from . import brandkit, config, llm, logs

STAGES = ("topics", "trends", "hooks", "script", "critic", "director", "ai-edit", "footage")
# characters: (all skills of one step, one skill) when sending them whole
FULL = (90_000, 30_000)
LOCAL_FIT = 12_000      # automatic mode on Ollama: what a small model's context comfortably holds
FOOTAGE_LOCAL = 900     # the local vision call runs with a very small context
ONLINE = ("nvidia", "google")

def _folders():
    return [(config.PLACEHOLDERS / "skills", True), (config.ROOT / "skills", False)]


def parse(text):
    meta, body = {}, text.strip()
    if body.startswith("---"):
        head, sep, rest = body[3:].partition("\n---")
        if sep:
            body = rest.strip()
            for line in head.splitlines():
                key, colon, value = line.partition(":")
                if colon:
                    meta[key.strip().lower()] = value.strip().strip("\"'")
    return meta, body


def all_skills():
    out, seen = [], set()
    for folder, private in _folders():
        if not folder.is_dir():
            continue
        files = sorted(folder.glob("*.md"), key=lambda f: ("brand" not in f.stem, f.name)) + sorted(folder.glob("*/SKILL.md"))  # a brand profile leads
        for f in files:
            if f.name.lower() == "readme.md":
                continue
            try:
                meta, body = parse(f.read_text(encoding="utf-8"))
            except (OSError, UnicodeDecodeError):
                continue
            name = meta.get("name") or (f.parent.name if f.name == "SKILL.md" else f.stem)
            if name in seen or not body:
                continue
            seen.add(name)
            stages = [s.strip() for s in meta.get("stages", "").strip("[]").split(",") if s.strip() in STAGES]
            out.append({"name": name, "description": meta.get("description", ""), "stages": stages,
                        "private": private, "body": body})
    return out


def disabled():
    return {n.strip() for n in config.env("SKILLS_OFF", "").split(",") if n.strip()}


def _cut(body, limit):
    if len(body) <= limit:
        return body
    part = body[:limit]
    at = part.rfind("\n")
    return part[:at if at > limit * 0.5 else limit].rstrip()


def essentials(body):
    """The "## Essentials" section of a skill; the opening of it when there is no such section."""
    found = re.search(r"^##\s+Essentials\s*\n(.*?)(?=^##\s|\Z)", body, flags=re.S | re.M | re.I)
    return found.group(1).strip() if found else _cut(body, 900)


def _plan(stage):
    """(mode, budget): full = whole skills, essentials = short parts only, fit = short, then whole where room."""
    detail = config.env("SKILL_DETAIL", "auto")
    if stage == "footage":  # read by the vision model, which may not be the writer
        if llm.vision_provider() not in ONLINE:
            return "essentials", FOOTAGE_LOCAL
        return ("essentials" if detail == "essentials" else "full"), FULL[0]
    if detail == "essentials":
        return "essentials", FULL[0]
    if detail == "full" or llm.provider() in ONLINE:
        return "full", FULL[0]
    return "fit", LOCAL_FIT


LANG_ONLY = {"hinglish-voice": {"hinglish", "hindi"}}  # skills that only make sense for some languages


def pick(stage, lang=None):
    """(skills that will be sent, names that did not fit) for one stage."""
    mode, total = _plan(stage)
    off, used, chosen, left_out = disabled(), 0, [], []
    for s in all_skills():
        if stage not in s["stages"] or s["name"] in off:
            continue
        if lang and s["name"] in LANG_ONLY and lang not in LANG_ONLY[s["name"]]:
            continue
        body = _cut(s["body"], FULL[1]) if mode == "full" else essentials(s["body"])
        if used + len(body) > total:
            left_out.append(s["name"])
            continue
        used += len(body)
        chosen.append({**s, "body": body, "full": s["body"]})
    if mode == "fit":  # your own skills come first, so they are the first to be sent whole
        for s in chosen:
            more = len(s["full"]) - len(s["body"])
            if used + more <= total:
                used += more
                s["body"] = s["full"]
    for s in chosen:
        full = s.pop("full")
        s["shortened"] = len(s["body"]) < len(full)
    return chosen, left_out


def block(stage, lang=None):
    """Text to append to a system prompt ('' when there is nothing)."""
    chosen, left = pick(stage, lang)
    who = brandkit.profile_text()
    who = ("\n\n" + who) if who else ""
    if left:
        logs.info(f"Skills too big to send for '{stage}': {', '.join(left)}")
    if not chosen:
        logs.info(f"No skills used for '{stage}'")
        return who
    logs.info(f"Skills for '{stage}' ({sum(len(s['body']) for s in chosen):,} characters): "
              + ", ".join(s["name"] + (" (essentials)" if s["shortened"] else "") for s in chosen))
    notes = "\n\n".join(f'# SKILL: {s["name"]}\n{s["body"]}' for s in chosen)
    return (who + "\n\nSKILLS - craft notes to apply while doing the task above. The reply format, the fact rules and "
            "the limits above always win over anything in these notes. Where two skills disagree, the one listed "
            "first wins. Skip any step you cannot do from here. Examples in these notes may be in another language "
            "than the reel's: copy the method, not the words.\n\n" + notes)


def view():
    sent = {}
    short, left = set(), set()
    for stage in STAGES:
        chosen, out = pick(stage)
        left |= set(out)
        for s in chosen:
            sent.setdefault(s["name"], []).append(stage)
            if s["shortened"]:
                short.add(s["name"])
    off = disabled()
    return [{"name": s["name"], "description": s["description"], "private": s["private"], "stages": s["stages"],
             "on": s["name"] not in off, "shortened": s["name"] in short, "tooBig": s["name"] in left}
            for s in all_skills()]


def _slug(name):
    return re.sub(r"[^a-z0-9]+", "-", str(name).lower()).strip("-")[:50]


def add(name, description, stages, body):
    """Save your own skill into the private placeholders folder."""
    meta, rest = parse(str(body or ""))  # an uploaded SKILL.md brings its own header
    name = _slug(name or meta.get("name") or "")
    description = " ".join(str(description or meta.get("description") or "").split())[:300]
    stages = [s for s in stages or [] if s in STAGES]
    if not name or name == "readme":
        raise logs.Problem("Give the skill a name.")
    if not rest.strip():
        raise logs.Problem("The skill has no instructions in it.")
    if not stages:
        raise logs.Problem("Choose at least one step that should use this skill.")
    if len(rest) > 60_000:
        raise logs.Problem("That skill is too long.", "Keep it under 60,000 characters.")
    folder = config.PLACEHOLDERS / "skills"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"{name}.md").write_text(
        f"---\nname: {name}\ndescription: {description}\nstages: {', '.join(stages)}\n---\n\n{rest.strip()}\n",
        encoding="utf-8")
    return view()


def remove(name):
    """Only your own skill files can be deleted from the app."""
    f = config.PLACEHOLDERS / "skills" / f"{_slug(name)}.md"
    if not _slug(name) or not f.is_file():
        raise logs.Problem("Only skills you added can be removed here.")
    f.unlink()
    return view()


# ---- example skills for your channel (placeholders.example/skills/), filled in from Settings > Brand
EXAMPLES = config.ROOT / "placeholders.example" / "skills"


def _tokens():
    from . import langs
    brand = config.placeholder_brand()
    prof = {**{k: v[1] for k, v in brandkit.PROFILE.items()}, **brandkit.profile()}
    return {
        "CHANNEL_NAME": config.brand_name(), "HANDLE": brand.get("handle") or "your handle",
        "NICHE": prof["niche"], "AUDIENCE": prof["audience"], "TONE": prof["tone"], "CTA": prof["cta"],
        "BANNED": prof["banned"], "NO_GO": prof["nogo"], "PLATFORMS": prof["platforms"],
        "SERIES": prof["series"] or "(none: every reel is a one-off)",
        "DISCLAIMER": brand.get("disclaimer") or "For education only.",
        "LANGUAGE": langs.label(config.env("DEFAULT_LANGUAGE", langs.DEFAULT)),
    }


def _fill(text):
    t = _tokens()
    return re.sub(r"\{\{([A-Z_]+)\}\}", lambda m: t.get(m.group(1), m.group(0)), text)


def examples():
    """The example skills shipped with the app, and whether you already have your own copy."""
    out = []
    for f in sorted(EXAMPLES.glob("*.md")):
        meta, body = parse(f.read_text(encoding="utf-8"))
        mine = config.PLACEHOLDERS / "skills" / f.name
        out.append({"name": f.stem, "description": _fill(meta.get("description", "")), "stages": [s.strip() for s in meta.get("stages", "").split(",") if s.strip()],
                    "installed": mine.is_file(), "size": len(body)})
    return out


def install_examples(names=None, overwrite=False):
    """Copy example skills into placeholders/skills/ with the channel profile filled in."""
    folder = config.PLACEHOLDERS / "skills"
    folder.mkdir(parents=True, exist_ok=True)
    done, skipped = [], []
    for f in sorted(EXAMPLES.glob("*.md")):
        if names and f.stem not in names:
            continue
        target = folder / f.name
        if target.exists() and not overwrite:
            skipped.append(f.stem)
            continue
        target.write_text(_fill(f.read_text(encoding="utf-8")), encoding="utf-8")
        done.append(f.stem)
    return {"installed": done, "skipped": skipped, "skills": view()}


def get(name):
    """A skill of your own, whole, for editing."""
    f = config.PLACEHOLDERS / "skills" / f"{_slug(name)}.md"
    if not f.is_file():
        raise logs.Problem("Only skills you added can be edited here.")
    meta, body = parse(f.read_text(encoding="utf-8"))
    return {"name": meta.get("name") or f.stem, "description": meta.get("description", ""),
            "stages": [s.strip() for s in meta.get("stages", "").split(",") if s.strip() in STAGES], "body": body}
