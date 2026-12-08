"""ElevenLabs engine (mocked), repeated-ending clean-up and beat splitting rules."""
import os, pathlib, tempfile
from unittest import mock
os.environ["ELEVENLABS_API_KEY"] = "k" * 20
from backend import script_agent, voices


class R:
    ok, status_code, content, text = True, 200, b"ID3x", ""


d = pathlib.Path(tempfile.mkdtemp())
with mock.patch("requests.post", return_value=R()) as post:
    voices.run(voices.job_for("elevenlabs", "JBFqnCBsd6RMkjVDRZzb", 1.5, [{"text": "hi", "out": str(d / "a.wav")}]))
assert (d / "a.wav").read_bytes() == b"ID3x" and post.call_args.kwargs["json"]["voice_settings"]["speed"] == 1.2
assert voices.status("elevenlabs")["ok"]
sc = {"subject": "X", "lesson": "", "beats": [{"id": "b1", "say": "Hook line here now.", "show": "Hook line here now."},
      {"id": "b2", "say": "It lost money. Follow us for more. Comment below.", "show": "It lost money. Follow us for more. Comment below."}]}
last = script_agent.brand_lines(sc, "X", {"name": "Orbit Desk"}, "english")["beats"][-1]["show"]
assert last.count("Follow") == 1 and "Comment below" not in last, last
r = script_agent.dedupe({"beats": [{"say": "Same thing said here.", "show": "a b c d"}, {"say": "Same thing said here!", "show": "z"}]})
assert r["beats"][1]["say"] == "Same thing said here!"  # a beat is never emptied
print("eleven OK")

# ---- English captions are converted to Hinglish from the voice text
from backend import llm, store, logs
def fake_json(system, user, check=None, **k):
    import json as _j
    d = _j.loads(user)
    o = {"beats": [{"id": b["id"], "show": "Ek company 9 din mein khatam ho gayi"} for b in d["beats"]], "postCaption": "Ek company ki kahani"}
    if check: check(o)
    return o
orig = llm.chat_json
llm.chat_json = fake_json
q = store.create("T", language="hinglish")
q["script"] = {"subject": "T", "lesson": "", "beats": [{"id": "b1", "role": "hook", "say": "एक कंपनी नौ दिन में खत्म हो गई।", "show": "A company ended in nine days and nobody knew about it.", "sources": []}], "postCaption": "A company story", "hashtags": ["#a"]}
store.save(q)
script_agent.convert_captions(q["id"])
q = store.load(q["id"])
assert q["script"]["beats"][0]["show"].startswith("Ek company") and q["script"]["postCaption"] == "Ek company ki kahani", q["script"]
llm.chat_json = orig
print("hinglish OK")
