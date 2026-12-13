import json
from . import motionspec
from .config import ROOT

CATALOG = json.loads((ROOT / "studio" / "src" / "video" / "catalog.json").read_text(encoding="utf-8"))
# everything the AI may choose; "auto" cards (welcome, title, end card...) are placed by the app
DIRECTABLE = {k: v for k, v in CATALOG.items() if not v.get("auto") and not v.get("manual")}
BACKDROPS = {k for k, v in DIRECTABLE.items() if v.get("backdrop")}
CHART_TYPES = ("bar", "hbar", "line", "area", "donut", "pie", "bar3d", "number", "gauge", "funnel", "radar", "scatter", "waterfall", "treemap", "candles")
ENTER = ("own", "fade", "rise", "drop", "slideLeft", "slideRight", "pop", "wipe", "blur", "spin", "zoomIn", "bounce")  # as in video/layer.tsx
EXIT = ("cut", "fade", "sink", "slideLeft", "slideRight", "shrink", "blur", "spin", "zoomOut")


def style_of(v):
    """The animation choices a model may set."""
    st = v if isinstance(v, dict) else {}
    out = {}
    if st.get("enter") in ENTER and st["enter"] != "own":
        out["enter"] = st["enter"]
    if st.get("exit") in EXIT and st["exit"] != "cut":
        out["exit"] = st["exit"]
    if st.get("align") in ("left", "center", "right"):
        out["align"] = st["align"]
    return out


def menu():
    return "\n".join(f'- {k}: {v.get("when", v["label"])}. props: {json.dumps(v["props"])}' + (f' ({v["hint"]})' if v.get("hint") else "") for k, v in DIRECTABLE.items())


def clean(type_, props):
    """Coerce model output to what the component expects; None if it cannot be used."""
    spec = CATALOG.get(type_)
    if not spec or not isinstance(props, dict):
        return None
    out = {}
    for name, kind in spec["props"].items():
        v = props.get(name)
        if kind == "number":
            try:
                v = float(str(v).replace(",", "").strip().lstrip("$₹"))
                v = int(v) if v.is_integer() else v
            except (ValueError, TypeError):
                v = None
        elif kind == "items":
            rows = []
            for it in v if isinstance(v, list) else []:
                if isinstance(it, str):
                    it = {"label": it}
                if not isinstance(it, dict) or not str(it.get("label", "")).strip():
                    continue
                row = {"label": str(it["label"])[:40], "display": str(it.get("display", "") or "")[:40]}
                for extra in spec.get("extras", []):
                    try:
                        row[extra] = float(str(it[extra]).replace(",", "")) if it.get(extra) not in (None, "") else None
                    except (ValueError, TypeError):
                        row[extra] = None
                    if row[extra] is None:
                        del row[extra]
                try:
                    row["value"] = float(str(it.get("value", 0) or 0).replace(",", ""))
                except ValueError:
                    row["value"] = 0
                rows.append(row)
            v = rows[: spec.get("maxItems", 5)]
            if len(v) < spec.get("minItems", 1):
                v = None
        elif kind == "long":
            v = "\n".join(line.rstrip()[:90] for line in str(v).replace("\r", "").split("\n")[:16]).strip("\n") if isinstance(v, str) else None
        elif kind == "choice":
            v = v if v in spec.get("options", {}).get(name, ()) else None
        elif kind == "json":
            v = motionspec.clean(v) or None
        else:
            v = str(v)[:90] if isinstance(v, (str, int, float)) and not isinstance(v, bool) else None
        if v not in (None, ""):
            out[name] = v
    if type_ == "chart" and out.get("chartType") not in CHART_TYPES:
        out["chartType"] = "bar"
    if any(k not in out for k in spec.get("required", [])):
        return None
    if type_ in ("motion", "ambient"):
        scene = out.get("spec") or {}
        if not scene.get("preset") and out.get("preset") in motionspec.PRESETS:
            scene = {**scene, "preset": out["preset"]}
        if not scene.get("preset") and not scene.get("layers"):
            return None
        out["spec"] = scene
        out["preset"] = scene.get("preset") or out.get("preset") or ""
        out.pop("preset") if not out["preset"] else None
    return out
