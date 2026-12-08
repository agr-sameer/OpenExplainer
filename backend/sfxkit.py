"""Sound effects. Uses earshot (https://github.com/Leonxlnx/earshot, MIT) when it is installed: a kit of
short takes made in code, each placed by its measured onset or peak. Without it, simple built-in tones.

An effect on the timeline is {cue, at, take, gain, mute, file?}: `at` is the moment it should be heard to
land, so the lead-in of a whoosh or riser starts earlier by itself."""
import importlib.util, json, shutil, subprocess, sys
from functools import lru_cache
import numpy as np
from . import config
from .voice import SR, decode

PACKS = ("launch", "crisp", "calm", "minimal")
CUES = {"whoosh": "Whoosh", "whoosh_big": "Big whoosh", "impact": "Impact", "drop": "Drop", "land": "Land",
        "tock": "Tock", "pop": "Pop", "tick": "Tick", "count": "Counting ticks", "chime": "Chime", "bell": "Bell",
        "riser": "Riser", "swell": "Swell", "click": "Click", "snap": "Snap"}
# our cue -> kit roles, first one the pack has wins
ROLES = {
    "whoosh": ("whoosh.short", "whoosh.long"), "whoosh_big": ("whoosh.long", "whoosh.short"),
    "impact": ("hit", "drop", "land"), "drop": ("drop", "hit"), "land": ("land", "tock"), "tock": ("tock", "land.light"),
    "pop": ("pop", "land.light"), "tick": ("tick", "tick.crisp"), "chime": ("click.confirm", "bell"),
    "bell": ("bell", "text"), "riser": ("riser", "swell"), "swell": ("swell", "riser"), "click": ("click", "snap"),
    "snap": ("snap", "click"),
}
# without earshot, every cue falls back to one of five simple tones
BASIC = {"whoosh": "whoosh", "whoosh_big": "whoosh", "impact": "impact", "drop": "impact", "chime": "chime",
         "bell": "chime", "riser": "riser", "swell": "riser", "tick": "tick", "pop": "tick", "tock": "tick",
         "land": "tick", "click": "tick", "snap": "tick"}
COUNT_STEPS, COUNT_GAP = 11, 0.08


def command():
    exe = config.env("EARSHOT_BIN") or shutil.which("earshot")
    if exe:
        return [exe]
    return [sys.executable, "-m", "earshot"] if importlib.util.find_spec("earshot") else None


def kit(pack: str):
    """(lock data, folder) of a rendered kit, or None when earshot cannot be used."""
    cmd = command()
    if pack not in PACKS or not cmd:
        return None
    root = config.DATA / "sfxkit" / pack
    lock = root / "takes" / "kit.lock.json"
    if not lock.exists():
        root.mkdir(parents=True, exist_ok=True)
        try:
            if not (root / "kit.json").exists():
                subprocess.run(cmd + ["kit", "init", "--preset", pack, "-o", str(root / "kit.json")],
                               check=True, capture_output=True, timeout=300)
            # the first run compiles the synthesis loops, which takes a while
            subprocess.run(cmd + ["kit", "render", str(root / "kit.json"), "--out", str(root / "takes")],
                           check=True, capture_output=True, timeout=900)
        except (OSError, subprocess.SubprocessError):
            return None
    try:
        return json.loads(lock.read_text(encoding="utf-8")), root / "takes"
    except (OSError, ValueError):
        return None


@lru_cache(maxsize=256)
def _load(path, mtime):
    return decode(path)


def _tone(kind):
    """(samples, seconds before the moment it should land)"""
    rng = np.random.default_rng(7)
    lengths = {"whoosh": 0.36, "tick": 0.07, "chime": 0.9, "impact": 0.8, "riser": 1.0}
    tt = np.arange(int(lengths[kind] * SR)) / SR
    lead = 0.0
    if kind == "whoosh":
        noise = np.convolve(rng.normal(0, 1, len(tt)), np.ones(40) / 40, "same")
        s, lead = noise * np.sin(np.pi * tt / tt[-1]) ** 2 * 1.6, 0.2
    elif kind == "tick":
        s = np.sin(2 * np.pi * 2200 * tt) * np.exp(-tt * 70) * 0.3
    elif kind == "chime":
        s = (np.sin(2 * np.pi * 1318 * tt) + 0.5 * np.sin(2 * np.pi * 1976 * tt)) * np.exp(-tt * 6) * 0.3
    elif kind == "riser":
        noise = np.convolve(rng.normal(0, 1, len(tt)), np.ones(12) / 12, "same")
        s, lead = noise * (tt / tt[-1]) ** 3 * 0.7, 1.0
    else:
        s = np.sin(2 * np.pi * np.cumsum(30 + 50 * np.exp(-tt * 5)) / SR) * np.exp(-tt * 4) * 0.8
    return s.astype(np.float32), lead


def sample(pack: str, cue: str, take: int = 0):
    """(samples, seconds before the landing moment, level) for one effect."""
    if cue == "count":
        one, lead, gain = sample(pack, "tick", take)
        out = np.zeros(int((COUNT_STEPS * COUNT_GAP + 0.2) * SR) + len(one), np.float32)
        for k in range(COUNT_STEPS):
            hit = sample(pack, "tick", take + k)[0]
            i = int(k * COUNT_GAP * SR)
            out[i:i + len(hit)] += hit[:len(out) - i]
        return out, lead, gain
    found = kit(pack) if pack != "basic" else None
    if found:
        data, folder = found
        roles = data["roles"]
        name = next((r for r in ROLES.get(cue, ()) if (roles.get(r) or {}).get("takes")), None)
        if name:
            role = roles[name]
            t = role["takes"][int(take) % len(role["takes"])]
            sync = t["peak_s"] if role.get("align") == "peak" else t["onset_s"]
            f = folder / t["file"]
            return (_load(str(f), f.stat().st_mtime), sync - (role.get("offset_ms") or 0) / 1000,
                    10 ** ((role.get("level_db") or 0) / 20))
    s, lead = _tone(BASIC.get(cue, "tick"))
    return s, lead, 1.0


def library(pack: str):
    """What the sound panel shows."""
    out = []
    for cue, label in CUES.items():
        sig, lead, _ = sample(pack, cue)
        found = kit(pack) if pack != "basic" else None
        takes = 1
        if found:
            takes = next((len(found[0]["roles"][r]["takes"]) for r in ROLES.get(cue, ())
                          if (found[0]["roles"].get(r) or {}).get("takes")), 1)
        out.append({"cue": cue, "label": label, "takes": takes, "seconds": round(len(sig) / SR, 3), "lead": round(lead, 3)})
    return out


def mix(total: float, items: list, pack: str):
    """items: [{t, cue, take, gain, file}] -> the effects track as samples."""
    buf = np.zeros(int(total * SR), np.float32)
    for item in items:
        if item.get("file"):  # your own sound
            sig, lead, level = _load(str(item["file"]), item["file"].stat().st_mtime), 0.0, 1.0
        else:
            sig, lead, level = sample(pack, item["cue"], item.get("take", 0))
        i = int((item["t"] - lead) * SR)
        part = sig[-i:] if i < 0 else sig
        i = max(0, i)
        j = min(len(buf), i + len(part))
        if j > i:
            buf[i:j] += part[:j - i] * level * float(item.get("gain", 1))
    return buf * min(1.0, 0.9 / (float(np.max(np.abs(buf))) or 1))
