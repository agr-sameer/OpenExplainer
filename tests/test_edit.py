"""Text-based editing: deleting words cuts the voice and closes the gap.   python -m tests.test_edit"""
import os, tempfile, wave, struct, math
os.environ["OE_DATA"] = os.path.join(tempfile.mkdtemp(), "data")
os.environ["OE_PLACEHOLDERS"] = tempfile.mkdtemp()
from backend import store, timeline, logs

p = store.create("Cut")
d = store.pdir(p["id"]); (d / "audio").mkdir(exist_ok=True)
with wave.open(str(d / "audio/v.wav"), "wb") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000)
    w.writeframes(b"".join(struct.pack("<h", int(8000 * math.sin(i / 20))) for i in range(24000 * 4)))
words = [{"text": t, "start": i * 1.0, "end": i * 1.0 + .9} for i, t in enumerate(["ek", "do", "teen", "chaar"])]
p["scenes"] = [{"id": "s1", "duration": 4.5, "voice": "audio/v.wav", "voiceAt": 0, "words": words,
                "shots": [{"at": 0, "dur": 4.5}], "overlays": [{"id": "o", "at": 3.2}], "sfx": [{"id": "x", "at": 0.5}]}]
store.save(p)
r = timeline.cut_words(p["id"], "s1", 1, 1)
s = store.load(p["id"])["scenes"][0]
assert abs(r["removed"] - 1.0) < .01 and [w["text"] for w in s["words"]] == ["ek", "teen", "chaar"]
assert abs(s["words"][1]["start"] - 1.0) < .01 and abs(s["duration"] - 3.5) < .01
assert abs(s["overlays"][0]["at"] - 2.2) < .01 and s["sfx"][0]["at"] == .5
with wave.open(str(d / s["voice"])) as w:
    assert abs(w.getnframes() / w.getframerate() - 3.0) < .1
for bad in [(0, 3), (2, 1), (0, 9)]:
    try: timeline.cut_words(p["id"], "s1", *bad) if bad != (0, 3) else timeline.cut_words(p["id"], "s1", 0, 2)
    except logs.Problem: pass
    else: raise SystemExit(f"should refuse {bad}")
print("edit OK")

# projects list and delete
row = next(r for r in store.listing() if r["id"] == p["id"])
assert row["scenes"] == 1 and row["script"] is False and row["seconds"] > 0
store.remove(p["id"])
assert not any(r["id"] == p["id"] for r in store.listing())
print("projects OK")

# video sizes
q = store.create("Wide", fmt="16:9")
assert q["format"] == "16:9" and store.size_of(q) == (1920, 1080)
assert store.size_of(store.create("Default")) == (1080, 1920) and store.create("Odd", fmt="2:1")["format"] == "9:16"
from backend import footage
assert footage.size_of_aspect(q["id"]) > 1.7
print("sizes OK")
