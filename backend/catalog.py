import json
from .config import ROOT

CATALOG = json.loads((ROOT / "studio" / "src" / "video" / "catalog.json").read_text(encoding="utf-8"))
# everything the AI may choose; "auto" cards (welcome, title, end card...) are placed by the app
DIRECTABLE = {k: v for k, v in CATALOG.items() if not v.get("auto")}
BACKDROPS = {k for k, v in DIRECTABLE.items() if v.get("backdrop")}
CHART_TYPES = ("bar", "hbar", "line", "area", "donut", "pie", "bar3d", "number")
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
    return "\n".join(f'- {k}: {v.get("when", v["label"])}. props: {json.dumps(v["props"])}' for k, v in DIRECTABLE.items())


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
                try:
                    row["value"] = float(str(it.get("value", 0) or 0).replace(",", ""))
                except ValueError:
                    row["value"] = 0
                rows.append(row)
            v = rows[:5]
            if len(v) < spec.get("minItems", 1):
                v = None
        else:
            v = str(v)[:90] if isinstance(v, (str, int, float)) and not isinstance(v, bool) else None
        if v not in (None, ""):
            out[name] = v
    if type_ == "chart" and out.get("chartType") not in CHART_TYPES:
        out["chartType"] = "bar"
    if any(k not in out for k in spec.get("required", [])):
        return None
    return out
