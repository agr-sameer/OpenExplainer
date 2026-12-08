import json, os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _load_env():
    f = ROOT / ".env"
    if f.exists():
        for line in f.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip())


_load_env()

DATA = Path(os.environ.get("OE_DATA") or ROOT / "data")
PROJECTS = DATA / "projects"
PROJECTS.mkdir(parents=True, exist_ok=True)
SETTINGS = DATA / "settings.json"
# your own brand files; never committed (see placeholders.example/)
PLACEHOLDERS = Path(os.environ.get("OE_PLACEHOLDERS") or ROOT / "placeholders")


def _json(path):
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
        return value if isinstance(value, dict) else {}
    except (OSError, ValueError):
        return {}


def placeholder_brand():
    """brand.json plus the vector logo art from your private folder ({} when there is none)."""
    brand = _json(PLACEHOLDERS / "brand.json")
    art = _json(PLACEHOLDERS / "logo.json")
    if art:
        art.setdefault("for", brand.get("name"))
        brand["art"] = art
    return brand


def saved():
    """Values set from the Settings screen. They win over .env."""
    try:
        return json.loads(SETTINGS.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def env(name, default=""):
    return saved().get(name) or os.environ.get(name) or default


PORT = int(env("PORT", "8000"))

# Every colour a video uses. A palette is just these seven.
PALETTES = json.loads((ROOT / "studio" / "src" / "video" / "palettes.json").read_text(encoding="utf-8"))
DEFAULT_BRAND = {
    "name": "Your Channel",
    "nameSay": "",
    "handle": "@yourhandle",
    **PALETTES[0]["colors"],
    "disclaimer": "Sirf educational purpose ke liye. Financial advice nahi.",
}


def brand_name():
    """The channel name used in prompts."""
    name = _json(DATA / "brand.json").get("name") or placeholder_brand().get("name") or DEFAULT_BRAND["name"]
    return str(name).replace("\n", " ")[:60]
