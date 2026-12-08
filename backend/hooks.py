"""Hooks, using the ig-reel skill's own tools (MIT, see vendor/ig_reel/LICENSE):
26 formulas, a local hook scorer and a beat timer. The scorer measures properties of strong hooks;
it does not predict views, and it was tuned on English, so treat Hinglish scores as a rough filter."""
import json
from pathlib import Path
from .vendor.ig_reel import beats, hookscore

LIB = json.loads((Path(__file__).parent / "vendor" / "ig_reel" / "hooks.json").read_text(encoding="utf-8"))
FORMULAS = {h["id"]: h for h in LIB["hooks"]}
# the ones that work for a told story (the rest need your face, a demo or your own results)
FOR_STORIES = (3, 5, 8, 12, 17, 21, 22, 23, 24, 25, 26)


def menu():
    return "\n".join(f'#{i} {FORMULAS[i]["name"]}: {FORMULAS[i]["template"]} (e.g. {FORMULAS[i]["example"]})'
                     for i in FOR_STORIES if i in FORMULAS)


def score(line: str):
    _, overall, verdict, flags = hookscore.run(line)
    return {"score": round(overall), "verdict": verdict, "flags": [str(f) for f in flags][:4]}


def timing(lines, target):
    """Beat sheet for the on-screen (Latin) script."""
    return beats.analyse("\n".join(lines), 165, target)
