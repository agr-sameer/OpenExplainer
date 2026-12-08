"""Your channel's identity, kept in placeholders/ (git-ignored): brand.json, logo.<ext>, wordmark.<ext>.

Everything here is edited from Settings > Brand. New reels pick it up; reels already made keep their own copy."""
import json, re
from . import config, logs

LOGO_EXT = (".png", ".svg", ".jpg", ".jpeg")
KINDS = ("logo", "wordmark", "corner")  # corner: the small logo top right
PROFILE = {  # the channel profile the AI is given at every step, and fills the example skills
    "niche": ("What the channel covers", "any topic, explained simply"),
    "audience": ("Who watches", "curious adults who like clear explanations"),
    "tone": ("How it sounds", "calm, clear, confident, a little witty"),
    "cta": ("The one thing you ask for at the end", "follow for more"),
    "banned": ("Words and habits to avoid", "clickbait, 'game changer', 'in this video'"),
    "nogo": ("Topics the channel never touches", "politics of the day, tragedy, medical advice"),
    "series": ("Series or recurring format", ""),
    "platforms": ("Where it is posted", "Instagram Reels, YouTube Shorts"),
}
TEXTS = ("name", "nameSay", "handle", "disclaimer", "lockup")  # lockup: both, mark or wordmark
COLORS = ("bg", "panel", "text", "highlight", "muted", "primary", "accent", "peri")
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
MAX = 3_000_000


def _file():
    return config.PLACEHOLDERS / "brand.json"


def asset(kind):
    for ext in LOGO_EXT:
        f = config.PLACEHOLDERS / (kind + ext)
        if f.is_file():
            return f
    return None


def profile():
    raw = config._json(_file()).get("profile")
    return {k: " ".join(str(v).split())[:400] for k, v in (raw or {}).items() if k in PROFILE and str(v).strip()}


def view():
    brand = config.placeholder_brand()
    return {
        "brand": {**{k: brand.get(k, "") for k in TEXTS}, **{k: brand.get(k) or config.DEFAULT_BRAND.get(k, "") for k in COLORS}},
        "profile": {k: profile().get(k, "") for k in PROFILE},
        "profileFields": {k: {"label": v[0], "example": v[1]} for k, v in PROFILE.items()},
        "palettes": [{"id": p["id"], "name": p["name"], "colors": p["colors"]} for p in config.PALETTES],
        "logo": {k: (asset(k).name if asset(k) else None) for k in KINDS},
        "hasArt": bool(config._json(config.PLACEHOLDERS / "logo.json")),
    }


def _drop_override(*keys):
    """Settings is the source of truth: forget older "use for new reels" copies of what it just set."""
    f = config.DATA / "brand.json"
    old = config._json(f)
    if old and any(k in old for k in keys):
        for k in keys:
            old.pop(k, None)
        f.write_text(json.dumps(old, ensure_ascii=False, indent=1), encoding="utf-8")


def save(body):
    cur = config._json(_file())
    for k in TEXTS:
        if k in body:
            v = " ".join(str(body[k] or "").split())[:80]
            if k == "lockup" and v not in ("both", "mark", "wordmark"):
                v = ""
            if v:
                cur[k] = v
            else:
                cur.pop(k, None)
    for k in COLORS:
        if k in body:
            if not HEX.match(str(body[k])):
                raise logs.Problem(f"{k}: use a colour like #F4B63F.")
            cur[k] = str(body[k]).upper()
    if isinstance(body.get("profile"), dict):
        prof = {k: " ".join(str(v or "").split())[:400] for k, v in body["profile"].items() if k in PROFILE}
        cur["profile"] = {k: v for k, v in prof.items() if v}
        if not cur["profile"]:
            cur.pop("profile")
    config.PLACEHOLDERS.mkdir(parents=True, exist_ok=True)
    _file().write_text(json.dumps(cur, ensure_ascii=False, indent=2), encoding="utf-8")
    _drop_override(*[k for k in (*TEXTS, *COLORS) if k in body])
    return view()


def _safe_svg(data):
    text = data[:200_000].decode("utf-8", "ignore").lower()
    if "<svg" not in text:
        raise logs.Problem("That file is not an SVG picture.")
    if "<script" in text or "javascript:" in text or re.search(r"\son\w+\s*=", text) or "<foreignobject" in text:
        raise logs.Problem("That SVG contains scripts, so it was not accepted.", "Export it again as a plain SVG.")


def upload(kind, filename, data):
    import os
    ext = os.path.splitext(filename or "")[1].lower()
    if kind not in KINDS or ext not in LOGO_EXT:
        raise logs.Problem("Use a png, svg or jpg file.")
    if not data or len(data) > MAX:
        raise logs.Problem("The logo must be under 3 MB.")
    if ext == ".svg":
        _safe_svg(data)
    elif ext == ".png" and not data.startswith(b"\x89PNG"):
        raise logs.Problem("That is not a real PNG file.")
    elif ext in (".jpg", ".jpeg") and not data.startswith(b"\xff\xd8"):
        raise logs.Problem("That is not a real JPG file.")
    remove(kind, quiet=True)
    config.PLACEHOLDERS.mkdir(parents=True, exist_ok=True)
    (config.PLACEHOLDERS / (kind + ext)).write_bytes(data)
    if kind == "logo":  # old vector art would no longer match the new picture
        (config.PLACEHOLDERS / "logo.json").unlink(missing_ok=True)
    _drop_override(kind)
    return view()


def remove(kind, quiet=False):
    if kind not in KINDS:
        raise logs.Problem("Unknown picture.")
    for ext in LOGO_EXT:
        (config.PLACEHOLDERS / (kind + ext)).unlink(missing_ok=True)
    if kind == "logo" and not quiet:
        (config.PLACEHOLDERS / "logo.json").unlink(missing_ok=True)
    return view()


def profile_text():
    """The channel profile as a few lines for the start of every AI prompt ('' when nothing is filled in)."""
    p, name = profile(), config.brand_name()
    if not p and name == config.DEFAULT_BRAND["name"]:
        return ""
    lines = [f"CHANNEL: {name}."]
    lines += [f"- {PROFILE[k][0]}: {v}" for k, v in p.items()]
    return "\n".join(lines)
