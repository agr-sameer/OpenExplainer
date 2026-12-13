"""Motion scenes: plain data that the app draws (studio/src/video/motion.tsx).

The AI writes a scene as JSON: a ready-made preset, or layers it composes itself (particles, shapes, paths, orbits,
waves, a black hole...). Nothing here runs code from that data. `clean` keeps only known kinds and fields, clamps
every number and drops anything else, so a bad or hostile reply can only ever draw a picture."""
import json
import re

from . import llm, logs
from .config import ROOT

LIB = json.loads((ROOT / "studio" / "src" / "video" / "motionLibrary.json").read_text(encoding="utf-8"))
PRESETS = tuple(LIB)
PROMPT = ROOT / "backend" / "prompts" / "motion.md"

HEX = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")
PALETTE = ("highlight", "primary", "accent", "peri", "muted", "text", "bg", "panel")
PATH_OK = re.compile(r"^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]+$")
MODES = ("snow", "rain", "embers", "bubbles", "confetti", "fireflies", "stars", "dust", "leaves", "sparks", "sparkle", "matrix")
SHAPES = ("circle", "rect", "ring", "line", "triangle", "polygon", "star", "arrow")
EASES = ("linear", "out", "in", "inout")
REPEATS = ("none", "loop", "pingpong")


def N(lo, hi):
    return ("n", lo, hi)


C = ("c",)
B = ("b",)


def E(*opts):
    return ("e", opts)


def S(n=60):
    return ("s", n)


COMMON = {"x": N(-600, 2600), "y": N(-600, 2600), "opacity": N(0, 1), "glow": N(0, 80), "blur": N(0, 80), "rotate": N(-3600, 3600), "scale": N(0.01, 40)}
KINDS = {
    "particles": {"mode": E(*MODES), "count": N(1, 600), "speed": N(0, 4000), "dir": N(-360, 360), "wind": N(-600, 600), "color": C, "twinkle": N(0, 1), "len": N(2, 400),
                  "rate": N(0, 8), "shape": E("circle", "square", "ring", "streak", "star", "leaf", "char"), "sway": N(0, 300), "wander": N(0, 300)},
    "blackhole": {"r": N(20, 600), "tilt": N(0.05, 1), "spin": N(-3, 3), "rays": N(40, 700)},
    "galaxy": {"r": N(50, 900), "arms": N(1, 6), "stars": N(10, 900), "spin": N(-1, 1), "tilt": N(0.15, 1)},
    "orbit": {"tilt": N(0.05, 1), "rot": N(-180, 180), "rings": B, "ringColor": C},
    "wave": {"amp": N(0, 400), "freq": N(0.1, 12), "speed": N(-8, 8), "layers": N(1, 10), "gap": N(0, 300), "stroke": C, "strokeW": N(0.5, 300), "fill": C},
    "network": {"w": N(100, 1080), "h": N(100, 1600), "color": C, "color2": C, "speed": N(0, 8)},
    "helix": {"h": N(100, 1800), "w": N(40, 800), "turns": N(0.5, 8), "speed": N(-4, 4), "color": C, "color2": C},
    "radar": {"r": N(50, 700), "color": C, "speed": N(-4, 4)},
    "bolt": {"h": N(200, 1900), "color": C, "rate": N(0.2, 5)},
    "fireworks": {"count": N(1, 10), "speed": N(0.2, 4)},
    "grid": {"mode": E("plane", "dots"), "color": C, "speed": N(-4, 4), "spacing": N(20, 300)},
    "rays": {"n": N(3, 60), "r": N(100, 3000), "color": C, "speed": N(-2, 2)},
    "planet": {"r": N(20, 600), "color": C, "bands": N(0, 12), "ring": B, "spin": N(-2, 2)},
    "shape": {"shape": E(*SHAPES), "r": N(1, 1000), "w": N(1, 2000), "h": N(1, 2000), "sides": N(3, 12), "fill": C, "stroke": C, "strokeW": N(0, 200), "radius": N(0, 200)},
    "path": {"d": ("d",), "stroke": C, "fill": C, "strokeW": N(0, 100), "dash": N(0, 1), "draw": N(0, 1)},
    "text": {"text": S(80), "size": N(10, 400), "weight": N(100, 900), "color": C},
}
ANIM_PROPS = ("x", "y", "r", "w", "h", "scale", "rotate", "opacity", "draw", "dashOffset")


def _num(v, lo, hi):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    if f != f or f in (float("inf"), float("-inf")):
        return None
    f = float(max(lo, min(hi, f)))
    return int(f) if f.is_integer() else round(f, 3)


def _field(kind, v):
    t = kind[0]
    if t == "n":
        return _num(v, kind[1], kind[2])
    if t == "c":
        s = str(v or "")
        return s if HEX.match(s) or s in PALETTE else None
    if t == "e":
        return v if v in kind[1] else None
    if t == "b":
        return bool(v) if isinstance(v, (bool, int)) else None
    if t == "s":
        s = " ".join(str(v or "").split())[: kind[1]]
        return s or None
    if t == "d":
        s = str(v or "")
        return s if s and len(s) <= 2000 and PATH_OK.match(s) else None
    return None


def _track(a):
    if isinstance(a, (int, float)) and not isinstance(a, bool):
        return _num(a, -1e5, 1e5)
    if isinstance(a, list):
        pts = []
        for k in a[:24]:
            if isinstance(k, (list, tuple)) and len(k) >= 2:
                t, v = _num(k[0], 0, 600), _num(k[1], -1e5, 1e5)
                if t is not None and v is not None:
                    pts.append([t, v])
        return pts or None
    if isinstance(a, dict):
        out = {}
        for key in ("from", "to"):
            v = _num(a.get(key), -1e5, 1e5)
            if v is None:
                return None
            out[key] = v
        for key, lo, hi in (("start", 0, 600), ("dur", 0.05, 600), ("pause", 0, 600)):
            v = _num(a.get(key), lo, hi)
            if v is not None:
                out[key] = v
        if a.get("ease") in EASES:
            out["ease"] = a["ease"]
        if a.get("repeat") in REPEATS:
            out["repeat"] = a["repeat"]
        return out
    return None


def _layer(raw):
    if not isinstance(raw, dict) or raw.get("kind") not in KINDS:
        return None
    kind = raw["kind"]
    out = {"kind": kind}
    for name, spec in {**COMMON, **KINDS[kind]}.items():
        if name not in raw:
            continue
        v = raw[name]
        if name == "size" or name == "region":
            continue
        v = _field(spec, v)
        if v is not None:
            out[name] = v
    if kind == "particles":
        if isinstance(raw.get("size"), list) and raw["size"]:
            lo = _num(raw["size"][0], 0.5, 400)
            hi = _num(raw["size"][1] if len(raw["size"]) > 1 else raw["size"][0], 0.5, 400)
            if lo is not None and hi is not None:
                out["size"] = [lo, hi]
        elif _num(raw.get("size"), 0.5, 400) is not None:
            s = _num(raw["size"], 0.5, 400)
            out["size"] = [s, s]
        if isinstance(raw.get("region"), dict):
            reg = {k: _num(raw["region"].get(k), -1000, 4000) for k in ("x", "y", "w", "h")}
            out["region"] = {k: v for k, v in reg.items() if v is not None}
        cols = [c for c in (_field(C, x) for x in (raw.get("colors") or [])[:8]) if c]
        if cols:
            out["colors"] = cols
        if "mode" not in out:
            out["mode"] = "dust"
    if kind in ("blackhole", "galaxy"):
        cols = [c for c in (_field(C, x) for x in (raw.get("colors") or [])[:2]) if c]
        if cols:
            out["colors"] = cols
    if kind == "network":
        shape = [_num(v, 1, 12) for v in (raw.get("shape") or [])[:8]]
        shape = [int(s) for s in shape if s]
        out["shape"] = shape if len(shape) >= 2 else [3, 5, 5, 2]
    if kind == "orbit":
        bodies = []
        for b in (raw.get("bodies") or [])[:12]:
            if not isinstance(b, dict):
                continue
            row = {}
            for name, spec in (("r", N(10, 1200)), ("size", N(1, 120)), ("speed", N(-4, 4)), ("phase", N(0, 1)), ("color", C), ("label", S(24)), ("trail", B), ("moon", B)):
                v = _field(spec, b.get(name))
                if v is not None:
                    row[name] = v
            if "r" in row:
                bodies.append(row)
        out["bodies"] = bodies
        if not bodies:
            return None
    if kind == "path" and "d" not in out:
        return None
    if kind == "text" and "text" not in out:
        return None
    anim = {}
    if isinstance(raw.get("anim"), dict):
        for prop in ANIM_PROPS:
            if prop in raw["anim"]:
                t = _track(raw["anim"][prop])
                if t is not None:
                    anim[prop] = t
    if anim:
        out["anim"] = anim
    return out


def clean(raw):
    """Any reply -> a scene the renderer can draw (possibly empty)."""
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except ValueError:
            return {}
    if not isinstance(raw, dict):
        return {}
    out = {}
    if raw.get("preset") in PRESETS:
        out["preset"] = raw["preset"]
    params = {}
    pr = raw.get("params") if isinstance(raw.get("params"), dict) else {}
    for name, spec in (("color", C), ("color2", C), ("speed", N(0.1, 5)), ("density", N(0.1, 3)), ("intensity", N(0, 3))):
        v = _field(spec, pr.get(name))
        if v is not None:
            params[name] = v
    if params:
        out["params"] = params
    bg = raw.get("bg") if isinstance(raw.get("bg"), dict) else {}
    cleaned = {}
    if bg.get("type") in ("none", "space", "gradient"):
        cleaned["type"] = bg["type"]
    cols = [c for c in (_field(C, x) for x in (bg.get("colors") or [])[:2]) if c]
    if cols:
        cleaned["colors"] = cols
    dim = _num(bg.get("dim"), 0, 0.95)
    if dim is not None:
        cleaned["dim"] = dim
    if cleaned:
        out["bg"] = cleaned
    fx = raw.get("fx") if isinstance(raw.get("fx"), dict) else {}
    cleaned_fx = {}
    for name, spec in (("glow", N(0, 60)), ("blur", N(0, 40)), ("vignette", N(0, 1)), ("brightness", N(0.3, 2)), ("saturate", N(0, 3)), ("hue", N(-180, 180))):
        v = _field(spec, fx.get(name))
        if v is not None:
            cleaned_fx[name] = v
    if cleaned_fx:
        out["fx"] = cleaned_fx
    layers = [x for x in (_layer(l) for l in (raw.get("layers") or [])[:30]) if x]
    # keep the whole scene light enough to render quickly
    budget = 1200
    for l in layers:
        if l["kind"] == "particles":
            l["count"] = min(l.get("count", 80), max(10, budget))
            budget -= l["count"]
    if layers:
        out["layers"] = layers
    return out


def guess(text):
    """The preset whose keywords best match some words, or ''. Used when no AI is available."""
    low = (text or "").lower()
    best, score = "", 0
    for pid, row in LIB.items():
        s = sum(len(k) for k in row["keywords"] if re.search(r"\b" + re.escape(k), low))
        if s > score:
            best, score = pid, s
    return best


def menu():
    return "\n".join(f"- {pid}: {row['about']}" for pid, row in LIB.items())


def make(prompt, context="", current=None, report=lambda *a: None):
    """Design a scene for a description. With no AI, the nearest preset. Returns {title, caption, spec, by}."""
    want = " ".join(str(prompt or "").split())[:400]
    if not want:
        raise logs.Problem("Say what the graphic should show.")
    raw = None
    try:
        report("Designing the graphic", 0.2)
        system = PROMPT.read_text(encoding="utf-8").replace("{PRESETS}", menu())
        user = f"REQUEST: {want}\n" + (f"WHAT IS BEING SAID: {context[:500]}\n" if context else "") + (f"CURRENT SCENE (change it as asked): {json.dumps(current)[:3000]}\n" if current else "")

        def check(o):
            if not isinstance(o.get("spec"), dict):
                raise ValueError("need a spec object")
        raw = llm.chat_json(system, user, check, tries=2, label="AI graphic designer")
    except RuntimeError as e:
        logs.warn(f"The AI could not design this graphic ({str(e)[:160]}), so the nearest ready-made scene was used.")
    finally:
        llm.unload()
    try:
        spec = clean((raw or {}).get("spec"))
    except Exception as e:  # a strange reply must never fail the job
        logs.warn(f"The AI's graphic could not be read ({str(e)[:120]}), so the nearest ready-made scene was used.")
        spec = {}
    by = "ai"
    if not spec.get("preset") and not spec.get("layers"):
        preset = guess(want + " " + context) or "particles"
        by = "rules"
        spec = {"preset": preset} if preset in PRESETS else {"preset": "sparkle"}
    return {"title": str((raw or {}).get("title") or "")[:60], "caption": str((raw or {}).get("caption") or "")[:90], "spec": spec, "by": by}
