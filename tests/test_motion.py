"""Motion scenes: the sanitiser, keyword fallback, the AI designer with and without a model, catalog coercion."""
from unittest import mock
from backend import catalog, motionspec, llm, director


def ok(name, cond):
    print(("PASS " if cond else "FAIL ") + name)
    assert cond, name


# the keyword fallback picks a sensible scene
ok("black hole keyword", motionspec.guess("explain black holes and gravity") == "blackhole")
ok("snow keyword", motionspec.guess("a snowfall at night") == "snow")
ok("nothing matches", motionspec.guess("quarterly invoice") in (None, ""))

# the sanitiser clamps and drops anything unsafe
spec = motionspec.clean({"preset": "snow", "layers": [
    {"kind": "particles", "mode": "snow", "count": 99999, "evil": "x"},
    {"kind": "path", "d": "M0 0 L10 10 <script>", "fill": "#fff"},
    {"kind": "nonsense"},
]})
ok("preset kept", spec.get("preset") == "snow")
counts = [l.get("count") for l in spec.get("layers", []) if l.get("kind") == "particles"]
ok("particle budget clamped", counts and max(counts) <= 1200)
ok("unsafe path dropped", not any("script" in str(l.get("d", "")) for l in spec.get("layers", [])))
ok("unknown kind dropped", not any(l.get("kind") == "nonsense" for l in spec.get("layers", [])))
ok("unknown field dropped", not any("evil" in l for l in spec.get("layers", [])))
ok("bad input is empty", motionspec.clean("not a dict") in ({}, None) or not motionspec.clean("not a dict"))

# the designer: no AI -> nearest preset
with mock.patch.object(llm, "chat_json", side_effect=RuntimeError("offline")), mock.patch.object(llm, "unload", lambda: None):
    r = motionspec.make("falling snow over a village")
ok("fallback by rules", r["by"] == "rules" and r["spec"].get("preset") == "snow")

# the designer: a model reply is used, after being cleaned
reply = {"title": "Deep space", "caption": "Light cannot escape", "spec": {"preset": "blackhole", "layers": [{"kind": "particles", "mode": "stars", "count": 50000}]}}
with mock.patch.object(llm, "chat_json", return_value=reply), mock.patch.object(llm, "unload", lambda: None):
    r = motionspec.make("a black hole", context="Nothing escapes it")
ok("ai spec used", r["by"] == "ai" and r["spec"].get("preset") == "blackhole" and r["title"] == "Deep space")
ok("ai spec clamped", all(l.get("count", 0) <= 1200 for l in r["spec"].get("layers", []) if l.get("kind") == "particles"))

# catalog coercion for every new kind
m = catalog.clean("motion", {"preset": "neural", "title": "Neurons"})
ok("motion cleaned", m and m["spec"].get("preset") == "neural")
ok("motion needs a scene", catalog.clean("motion", {"title": "x"}) is None or catalog.clean("motion", {"title": "x"}).get("spec"))
c = catalog.clean("code", {"code": "print(1)\nprint(2)", "lang": "python", "mode": "type"})
ok("code kept", c and "print(2)" in c["code"])
ok("bad choice dropped", (catalog.clean("code", {"code": "x", "mode": "explode"}) or {}).get("mode") is None)
ch = catalog.clean("chart", {"chartType": "candles", "items": [{"label": "a", "value": 5, "open": 3, "high": 6, "low": 2}] * 3})
ok("candles extras kept", ch and ch["items"][0].get("high") == 6)
ok("picture is not directable", "picture" not in catalog.DIRECTABLE)
ok("ambient is a backdrop", "ambient" in catalog.BACKDROPS and "motion" in catalog.DIRECTABLE)
ok("globe controls kept", (catalog.clean("globe3d", {"style": "night", "glow": 30, "focus": "India"}) or {}).get("style") == "night")

# the director gives an ambient backdrop a scene that fits the words
beats = [{"id": "b1", "show": "It snowed all night over the village", "chip": ""}]
plan = director.validate({"beats": [{"id": "b1", "visuals": [{"type": "statement", "props": {"text": "Snow"}}], "backdrop": "ambient"}]}, beats, [])
bd = plan["b1"]["backdrop"]
ok("ambient backdrop fitted", bd and bd["type"] == "ambient" and bd["props"].get("spec", {}).get("preset") == "snow")
print("motion OK")

# a model that sends whole numbers where a bound is an int must not crash the sanitiser
r = motionspec.clean({"layers": [{"kind": "particles", "mode": "snow", "count": 5, "speed": 0, "size": [1, 2], "opacity": 1, "rotate": 0}, {"kind": "shape", "shape": "circle", "r": 1, "x": 0}]})
ok("int bounds do not crash", len(r.get("layers", [])) == 2)
