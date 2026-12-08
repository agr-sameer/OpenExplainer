"""Numbers on screen must come from the cited sources, or be ticked by you."""
import re

NUM = re.compile(r"\d+(?:[.,]\d+)*")
SCALED = re.compile(r"(\d+(?:[.,]\d+)*)\s*(million|billion)", re.I)


def shown_text(props: dict) -> str:
    out = []
    for k, v in (props or {}).items():
        if k == "items" and isinstance(v, list):
            out += [f'{i.get("label", "")} {i.get("display", "")} {i.get("value") or ""}' for i in v]
        elif k not in ("ratio", "color", "colors", "chartType", "variant"):
            out.append(str(v))
    return re.sub(r"(\d)\.0\b", r"\1", " ".join(out))


def missing(text: str, sources: list, cited: list) -> list:
    have = set()
    for s in sources:
        if s["id"] not in (cited or []):
            continue
        body = s["text"] + " " + s["title"]
        have |= {n.replace(",", "") for n in NUM.findall(body)}
        for n, scale in SCALED.findall(body):  # "6 million" also supports "6,000,000"
            have.add(str(round(float(n.replace(",", "")) * {"million": 10**6, "billion": 10**9}[scale.lower()])))
    return sorted({n for n in NUM.findall(text) if n.replace(",", "") not in have and n != "0"})


def number_flags(beat: dict, sources: list) -> list:
    v = beat.get("visual") or {}
    lt = beat.get("lowerThird") or {}
    text = " ".join([beat.get("show", ""), shown_text({k: x for k, x in v.items() if k != "type"}),
                     str(beat.get("lesson", "")), str(lt.get("name", "")), str(lt.get("role", ""))])
    return missing(text, sources, beat.get("sources"))
