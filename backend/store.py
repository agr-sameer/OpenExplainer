"""One folder per reel: data/projects/<id>/project.json plus its media."""
import json, os, re, shutil, threading, time, uuid
from pathlib import Path
from . import config, langs

_lock = threading.RLock()
ID_RE = re.compile(r"^[a-f0-9]{10}$")


FORMATS = {"9:16": (1080, 1920), "4:5": (1080, 1350), "3:4": (1080, 1440), "1:1": (1080, 1080), "16:9": (1920, 1080)}


def size_of(p: dict):
    """(width, height) of the video this reel is made at."""
    return FORMATS.get(p.get("format") or "9:16", FORMATS["9:16"])


def pdir(pid: str) -> Path:
    if not ID_RE.match(pid or ""):
        raise KeyError("bad project id")
    return config.PROJECTS / pid


def save(p: dict) -> dict:
    with _lock:
        d = pdir(p["id"])
        d.mkdir(parents=True, exist_ok=True)
        p["updated"] = time.time()
        tmp = d / "project.json.tmp"
        tmp.write_text(json.dumps(p, ensure_ascii=False, indent=1), encoding="utf-8")
        os.replace(tmp, d / "project.json")
    return p


def load(pid: str) -> dict:
    f = pdir(pid) / "project.json"
    if not f.exists():
        raise KeyError("no such project")
    with _lock:
        p = json.loads(f.read_text(encoding="utf-8"))
    brand = p.get("brand") or {}
    if "art" not in brand:
        mine = config.placeholder_brand()
        if mine.get("art") and brand.get("name") == mine.get("name"):
            brand["art"] = mine["art"]
    return p


VOICE_FOR = {"kokoro": "hm_omega", "svara": "Hindi (Male)", "voxcpm": "design:0", "xtts_v2": "Damien Black",
             "edge": "hi-IN-MadhurNeural", "elevenlabs": "JBFqnCBsd6RMkjVDRZzb"}
BRAND_FILE = config.DATA / "brand.json"
BRAND_ASSETS = config.DATA / "brand-assets"


def default_brand():
    """Built-in placeholder < your private placeholders folder < "use for new reels"."""
    brand = {**config.DEFAULT_BRAND, **config.placeholder_brand()}
    brand.update(config._json(BRAND_FILE))
    return brand


def _placeholder_image(key):
    """placeholders/logo.png (or wordmark.svg, ...) is used as an image logo."""
    for ext in (".svg", ".png", ".webp", ".jpg", ".jpeg"):
        f = config.PLACEHOLDERS / (key + ext)
        if f.is_file():
            return f
    return None


def save_default_brand(pid: str):
    brand = load(pid)["brand"]
    BRAND_ASSETS.mkdir(parents=True, exist_ok=True)
    for key in ("logo", "wordmark", "corner"):
        src = pdir(pid) / str(brand.get(key) or "")
        if brand.get(key) and src.is_file():
            shutil.copy(src, BRAND_ASSETS / src.name)
    BRAND_FILE.write_text(json.dumps(brand, ensure_ascii=False, indent=1), encoding="utf-8")
    return brand


def create(topic: str, angle: str = "", seconds: int = 55, language: str = "", source: str = "", fmt: str = "9:16") -> dict:
    language = langs.key(language or config.env("DEFAULT_LANGUAGE", langs.DEFAULT))
    pid = uuid.uuid4().hex[:10]
    brand = default_brand()
    for key in ("logo", "wordmark", "corner"):
        asset = BRAND_ASSETS / Path(str(brand.get(key) or "")).name
        if not (brand.get(key) and asset.is_file()):
            asset = None if brand.get(key) else _placeholder_image(key)
        if asset:
            (pdir(pid) / "assets").mkdir(parents=True, exist_ok=True)
            shutil.copy(asset, pdir(pid) / "assets" / asset.name)
            brand[key] = f"assets/{asset.name}"
    engine = config.env("TTS_ENGINE", "kokoro")
    voice_name = config.env("TTS_VOICE") or langs.voice_for(engine, language) or VOICE_FOR.get(engine, "")
    return save({
        "id": pid,
        "topic": topic,
        "angle": angle,
        "language": language,
        "source": source if source in ("auto", "web", "ai") else config.env("DEFAULT_SOURCE", "auto"),
        "seconds": seconds,
        "format": fmt if fmt in FORMATS else "9:16",
        "created": time.time(),
        "brand": brand,
        "voice": {"engine": engine, "name": voice_name, "style": "",
                  "speed": 1.15 if engine == "kokoro" else 1.0, "autoPace": True},
        "status": "new",
        "approved": {},
        "captions": {"style": "karaoke", "wordsPerPage": 4, "y": 1390, "size": 60},
        "audio": {"music": "", "musicVolume": 0.2, "sfx": True, "sfxVolume": 0.45, "sfxPack": "launch",
                  "musicStart": 0, "musicOffset": 0, "fadeIn": 0.8, "fadeOut": 1.8, "duck": 1},
        "tracks": {},
        "hide": {},
        "sources": [],
        "direction": {},
        "rightsConfirmed": False,
        "script": None,
        "scenes": [],
        "credits": [],
    })


def listing():
    out = []
    for d in config.PROJECTS.iterdir():
        f = d / "project.json"
        if f.exists():
            p = json.loads(f.read_text(encoding="utf-8"))
            row = {k: p.get(k) for k in ("id", "topic", "created", "updated", "language")}
            row.update({"script": bool(p.get("script")), "scenes": len(p.get("scenes") or []), "approved": len(p.get("approvedScenes") or []),
                        "seconds": round(sum(s.get("duration", 0) for s in p.get("scenes") or []), 1)})
            out.append(row)
    return sorted(out, key=lambda x: -(x["updated"] or 0))


def remove(pid: str):
    """Delete a reel and everything made for it."""
    d = pdir(pid)
    if not (d / "project.json").exists():
        raise FileNotFoundError(pid)
    shutil.rmtree(d)
