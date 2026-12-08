"""End to end without internet or models: fake writer, director and voice; real footage cutting,
rendering and delivery encode.
python -m tests.test_pipeline            (add --render to also render the MP4)"""
import json, os, subprocess, sys, tempfile, threading, time

HERE = os.path.dirname(os.path.abspath(__file__))
TMP = tempfile.mkdtemp()
LIB = os.path.join(TMP, "library")
os.makedirs(LIB)
os.environ.update(OE_DATA=os.path.join(TMP, "data"), PORT=os.environ.get("TEST_PORT", "8765"), MEDIA_LIBRARY=LIB,
                  VISION_MODEL="off", OE_PLACEHOLDERS=os.path.join(TMP, "placeholders"), FOOTAGE_PROVIDERS="library", DDG_MCP_COMMAND=f'"{sys.executable}" "{os.path.join(HERE, "fake_mcp.py")}"')
sys.path.insert(0, os.path.dirname(HERE))

from backend import logs, catalog, director, footage, llm, research, script_agent, store, timeline, render, text  # noqa: E402
from tests.sample import DIRECTOR, SCRIPT, SOURCE  # noqa: E402

# ---- writing rules
assert text.for_screen("$47 billion") == "forty seven billion dollar"
assert text.for_screen("2019 mein 12.8 aur 50%") == "twenty nineteen mein twelve point eight aur fifty percent"
assert text.for_screen("August 2019, Orbit Desk ne 1,200, phir") == "August twenty nineteen, Orbit Desk ne one thousand two hundred, phir"
assert text.for_screen("fourty seven in august") == "forty seven in August"
assert text.for_screen("twelve dollar. eight billion ki") == "twelve point eight billion ki"
assert text.for_voice("2019 में $47 अरब!") == "ट्वेंटी नाइनटीन में फ़ोर्टी सेवन डॉलर अरब।"

# ---- the DuckDuckGo MCP path
assert research.search("orbitdesk", 3)[0]["title"] == "From MCP: orbitdesk"

# ---- synthetic library clips (landscape, so the smart crop has work to do)
names = ["coworking office interior", "city buildings aerial", "bank investment meeting", "stock exchange floor",
         "office building night", "empty office door", "empty desks office", "closed office"]
for i, n in enumerate(names):
    src = f"gradients=s=1280x720:c0=0x{['5b6e8c','7a5c48','3f6b5a','6b4a6e','2f4668','8a7a5a','56707a','744b4b'][i]}:c1=0x101820:speed=0.03:d=9:r=30"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", src, "-vf",
                    f"drawbox=x={300 + i * 60}:y=200:w=260:h=420:color=0x00000066:t=fill,noise=alls=6:allf=t",
                    "-t", "9", "-pix_fmt", "yuv420p", os.path.join(LIB, n + ".mp4")], check=True)

# ---- chopping picks a window without the hard cut
import numpy as np  # noqa: E402
rng = np.random.default_rng(1)
a, b = rng.integers(40, 200, (90, 50)).astype(np.float32), rng.integers(40, 200, (90, 50)).astype(np.float32)
clip = np.stack([a] * 12 + [b] * 28)  # cut at 3.0 s
start = footage.windows(clip, 4.0)[0][0]
assert start >= 3.0, start
assert footage.shot_lengths(10, [{"start": x} for x in (0.2, 3.1, 6.9)]) == [(0.0, 3.1), (3.1, 3.8), (6.9, 3.1)]

# ---- the vision model reorders candidates and penalises burned-in text
cands = [{"provider": "pexels", "title": "office", "url": u, "thumb": u} for u in ("https://x/a", "https://x/b")]
footage._thumb_bytes = lambda u: u.encode()
llm.look = lambda prompt, images: {"score": 9, "burned_in_text": images[0].endswith(b"a"), "reason": "ok"}
assert footage.rank(cands, "office", "office", use_vision=True)[0]["url"] == "https://x/b"

# ---- writer -> director -> voice -> footage -> timeline
research.gather = lambda *a, **k: [{"id": "S1", "title": "Sample", "url": "https://www.example.com/a", "text": SOURCE}]
def fake_chat(system, *a, **k):
    if system.startswith("You are the motion"):
        o = DIRECTOR
    elif system.startswith("You write hooks"):
        b = SCRIPT["beats"][0]
        o = {"hooks": [{"formula": f, "say": b["say"], "show": b["show"], "onScreen": "$47B to zero"} for f in (3, 23, 24)]}
    elif system.startswith("You are a tough"):
        o = {"scores": {k: 4 for k in ("hook", "promise", "pace", "spoken", "filmable")}, "swipe": {"beat": 3, "why": "x"}, "fixes": []}
    else:
        o = json.loads(json.dumps(SCRIPT))
    return "<think>x</think>```json\n" + json.dumps(o, ensure_ascii=False) + "\n```"


llm.chat = fake_chat
llm.unload = lambda: None

p = store.create("Orbit Desk rise and fall")
script_agent.write(p["id"])
p = store.load(p["id"])
assert "Welcome to Your Channel. Aaj ki kahani: Orbit Desk." in p["script"]["beats"][0]["show"]
last_show = p["script"]["beats"][-1]["show"]
assert last_show.rstrip().endswith("Aur jaanne ke liye Your Channel ko follow karo.") and "?" in last_show, last_show
assert last_show.lower().count("follow") == 1
# ---- facts from the AI: no web call for "ai", and "auto" falls back when the web gives nothing
seen = []
orig_gather, orig_chat = research.gather, llm.chat
def must_not(*a, **k): raise AssertionError("the web must not be searched")
def spy(system, *a, **k):
    seen.append(system)
    return fake_chat(system, *a, **k)
llm.chat = spy
research.gather = must_not
q = store.create("A bedtime story about a fox", source="ai")
script_agent.write(q["id"])
q = store.load(q["id"])
assert q["source"] == "ai" and q["script"]["aiWritten"] and q["sources"] == [] and all(not b["flags"] for b in q["script"]["beats"])
assert any("NO WEB SOURCES" in x for x in seen)
def nothing(*a, **k): raise logs.Problem("Web search found nothing about this topic.", "x")
research.gather = nothing
q = store.create("Some very obscure topic", source="auto")
script_agent.write(q["id"])
assert store.load(q["id"])["script"]["aiWritten"]
q = store.create("Some very obscure topic", source="web")
try:
    script_agent.write(q["id"]); raise SystemExit("web-only must fail when nothing is found")
except logs.Problem:
    pass
research.gather, llm.chat = orig_gather, orig_chat

p["voice"]["engine"] = "test"
store.save(p)
print(timeline.build(p["id"]))
p = store.load(p["id"])
types = [[o["type"] for o in s["overlays"]] for s in p["scenes"]]
print(types)
assert types[0] == ["hookStat", "welcome", "title"], types[0]
assert types[1][:2] == ["flow", "dotField"] and "lowerThird" in types[1]
assert types[-1][-3:] == ["lesson", "cta", "endCard"] and "counter" not in types[-1], "unsourced AI graphic must be dropped"
cta, end = (next(o for o in p["scenes"][-1]["overlays"] if o["type"] == t) for t in ("cta", "endCard"))
assert cta["at"] + cta["dur"] <= end["at"] - 0.15, "CTA must leave before the end card"
for s in p["scenes"]:
    assert s["shots"] and abs(sum(x["dur"] for x in s["shots"]) - s["duration"]) < 0.01, s["id"]
    assert all(x["src"].startswith("clips/") for x in s["shots"])
assert max(len(s["shots"]) for s in p["scenes"]) >= 2
assert p["status"] == "draft" and p["scriptReport"]["hooks"][0]["score"] > 0
assert any("approval" in x for x in render.blockers(p))
for s in p["scenes"]:
    p["approved"][s["id"]] = render.signature(s, next(b for b in p["script"]["beats"] if b["id"] == s["id"]))
p["status"] = "approved"
store.save(p)
assert render.blockers(p) == [], render.blockers(p)
changed = json.loads(json.dumps(p))
changed["status"] = "draft"
changed["scenes"][0]["overlays"][0]["props"]["label"] = "changed"
assert len(render.approved_scenes(changed)) == len(p["scenes"]) - 1, "editing a scene must ask for approval again"

# a model that is down still gives a full storyboard
rules = director.validate(None, p["script"]["beats"], p["sources"])
assert all(r["visuals"] and r["by"] == "rules" for r in rules.values())

# edits survive a rebuild; a typed number is caught
p["scenes"][1]["filter"] = "warm"
p["scenes"][1]["overlays"].append({"id": "mine", "type": "stamp", "mine": True, "at": 1, "dur": 1, "props": {"text": "777 DEAD"}})
store.save(p)
timeline.build(p["id"])
p = store.load(p["id"])
assert p["scenes"][1]["filter"] == "warm" and p["scenes"][1]["overlays"][-1]["id"] == "mine"
assert render.overlay_flags(p)[0]["numbers"] == ["777"]
p["scenes"][1]["overlays"].pop()
p["scenes"][0]["shots"][0]["license"] = "unverified - test"
assert any("unknown rights" in x for x in render.blockers(p))
p["scenes"][0]["shots"][0]["license"] = "your library"
store.save(p)

# only local requests are served
from fastapi.testclient import TestClient  # noqa: E402
from backend.app import app  # noqa: E402
c = TestClient(app, base_url="http://127.0.0.1")
assert c.get("/api/projects").status_code == 200
assert c.get("/api/projects", headers={"origin": "https://evil.example"}).status_code == 403
assert c.get("/api/projects", headers={"host": "evil.example"}).status_code == 403
assert c.get(f"/media/{p['id']}/project.json").status_code == 404
assert c.get(f"/media/{p['id']}/%2e%2e/%2e%2e/etc/passwd").status_code == 404
assert c.get(f"/media/{p['id']}/{p['scenes'][0]['voice']}").status_code == 200
assert c.post(f"/api/projects/{p['id']}/footage", json={"item": {"provider": "youtube", "url": "http://127.0.0.1/x"}}).status_code == 400
try:
    footage.download(p["id"], {"provider": "library", "path": "/etc/passwd"})
    raise AssertionError("library path escape")
except RuntimeError:
    pass
print("pipeline OK", p["id"], store.pdir(p["id"]))

# ---- settings: keys are stored, never echoed, and cannot choose programs
from backend import config, settings, slicer, trends, voices  # noqa: E402
r = c.put("/api/settings", json={"NVIDIA_API_KEY": "nvapi-secret-1234567890", "LLM_PROVIDER": "ollama"})
assert r.status_code == 200 and "nvapi-secret" not in r.text and r.json()["secrets"]["NVIDIA_API_KEY"]["set"]
assert "nvapi-secret" not in c.get("/api/settings").text
assert c.put("/api/settings", json={"KOKORO_PYTHON": "/bin/sh"}).status_code == 400
assert c.put("/api/settings", json={"NVIDIA_URL": "https://evil.example"}).status_code == 400
assert config.env("NVIDIA_API_KEY").endswith("7890")
c.put("/api/settings", json={"NVIDIA_API_KEY": None})

# ---- AI slicing: shots are found, laid on one small sheet, and the picked tile gives the start time
import shutil  # noqa: E402
from pathlib import Path  # noqa: E402
film = os.path.join(TMP, "film.mp4")
parts = []
for i, src in enumerate(["testsrc=s=640x360", "testsrc2=s=640x360", "smptebars=s=640x360", "mandelbrot=s=640x360"]):
    parts += ["-f", "lavfi", "-t", "4", "-i", src]
subprocess.run(["ffmpeg", "-y", "-v", "error", *parts, "-filter_complex",
                "[0][1][2][3]concat=n=4:v=1,format=yuv420p[v]", "-map", "[v]", "-r", "30", film], check=True)
found = slicer.shots(Path(film))
assert len(found) >= 3, found
seen = {}
llm.vision_model = lambda: "fake"
llm.look = lambda prompt, images: seen.update(size=len(images[0]), n=len(images)) or {"picks": [{"n": 3, "score": 8, "reason": "bars"}]}
slicer.proxy = lambda pid, item: (Path(film), 0.0)
hit = slicer.find_moment(p["id"], {"url": "https://youtube.com/watch?v=x"}, 3.0, "a line", "bars")
assert abs(hit["start"] - (found[2][0] + 0.15)) < 0.05 and seen["n"] == 1 and seen["size"] < 180_000, (hit, found, seen)

# ---- trends: the score is added up in code and weak or unsupported trends are not recommended
rows = [{"id": "H1", "title": "t", "url": "https://example.com", "date": ""}]
got = trends.clean({"trends": [
    {"trend": "good", "headlines": ["H1"], "scores": {"relevance": 5, "audience": 4, "risk": 4, "speed": 9}, "angles": [{"angle": "a"}]},
    {"trend": "weak", "headlines": ["H1"], "scores": {"relevance": 2, "audience": 2, "risk": 1, "speed": 2}, "angles": [{"angle": "a"}]},
    {"trend": "made up", "headlines": ["H9"], "scores": {}, "angles": [{"angle": "a"}]}]}, rows)
assert [(t["trend"], t["total"], t["verdict"]) for t in got] == [("good", 18, "ride"), ("weak", 7, "skip")], got

# ---- voices
cat = c.get("/api/voices").json()["engines"]
assert len(cat["svara"]["voices"]) >= 38 and len(cat["xtts_v2"]["voices"]) >= 55 and len(cat["kokoro"]["voices"]) >= 50
saved = voices.save("Mine", Path(p_dir := str(store.pdir(p["id"]))) / p["scenes"][0]["voice"])
job = voices.job_for("voxcpm", "my:" + saved["id"], 1.0, [])
assert job["speaker_wav"].endswith("ref.wav")
assert c.delete(f"/api/voices/{saved['id']}").status_code == 200
assert c.post("/api/voices/upload?name=x", files={"file": ("a.wav", b"x")}).status_code == 400  # no consent
print("features OK")

# ---- timeline edits: effects as clips, your edits survive a rebuild
from backend import ai_edit, app as web, sfxkit, skills  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
web_client = TestClient(web.app, base_url=f"http://127.0.0.1:{os.environ['PORT']}")
p = store.load(p["id"])
d = store.pdir(p["id"])
assert all(isinstance(s["sfx"], list) for s in p["scenes"]) and any(s["sfx"] for s in p["scenes"])
before = p["audio"]["sfxFile"] if "sfxFile" in p["audio"] else json.dumps(p["audio"])
first = p["scenes"][0]
first["sfx"] = [{"id": "x1", "cue": "pop", "at": 0.5, "take": 1, "gain": 2, "mute": False, "link": "", "mine": True}]
first["voiceGain"], first["hold"] = 0.5, 0.6
first["duration"] = round(first["duration"] + 0.6, 3)
store.save(p)
timeline.build(p["id"], footage_too=False) if "footage_too" in timeline.build.__code__.co_varnames else timeline.build(p["id"])
q_ = store.load(p["id"])["scenes"][0]
assert [x["id"] for x in q_["sfx"]] == ["x1"] and q_["voiceGain"] == 0.5 and abs(q_["duration"] - first["duration"]) < 0.05, (q_["sfx"], q_["duration"])
timeline.render_audio(store.load(p["id"]))
assert timeline.inside(d, "../../secret.wav") is None and timeline.inside(d, "") is None

# ---- sound library
lib = web_client.get("/api/sfx?pack=basic").json()
assert {c["cue"] for c in lib["cues"]} == set(sfxkit.CUES) and lib["cardSound"]["stamp"][0] == "impact"
assert web_client.get("/api/sfx/take?cue=pop&pack=basic").content[:4] == b"RIFF"
assert web_client.get("/api/sfx/take?cue=nope").status_code >= 400

# ---- seek and re-cut: the whole source stays available
up = web_client.post(f"/api/projects/{p['id']}/upload", files={"file": ("my.mp4", open(os.path.join(LIB, names[0] + ".mp4"), "rb"), "video/mp4")}).json()
assert up["source"].startswith("cache/") and up["offset"] == 0, up
view = footage.source_view(p["id"], up["source"])
assert view["duration"] > 8 and (d / view["src"]).is_file()
cut = footage.recut(p["id"], up["source"], 3.0, 2.0, 0.2)
assert cut["offset"] == 2.0 and cut["cutStart"] == 1.0 and cut["cropX"] == 0.2 and (d / cut["src"]).is_file(), cut
assert footage.recut(p["id"], up["source"], 0.5, 2.0)["offset"] == 0.5
for bad in ("../x.mp4", "/etc/passwd", "project.json"):
    try:
        footage.source_view(p["id"], bad)
        raise AssertionError("accepted " + bad)
    except RuntimeError:
        pass
fx = web_client.post(f"/api/projects/{p['id']}/upload?role=sfx", files={"file": ("hit.wav", sfx_bytes if False else web_client.get("/api/sfx/take?cue=tock&pack=basic").content, "audio/wav")}).json()
assert fx["src"].startswith("audio/fx-"), fx

# ---- private brand placeholders reach new projects, and nothing is built in
ph = os.environ["OE_PLACEHOLDERS"]
os.makedirs(ph, exist_ok=True)
with open(os.path.join(ph, "brand.json"), "w", encoding="utf-8") as f:
    json.dump({"name": "Test Page", "handle": "@testpage"}, f)
assert store.create("x")["brand"]["name"] == "Test Page"
os.remove(os.path.join(ph, "brand.json"))
assert store.create("y")["brand"]["name"] == "Your Channel"

# ---- the AI gets every graphic and the skills for its step
assert {"chart", "lowerThird", "tunnel3d", "particles3d", "burst"} <= set(catalog.DIRECTABLE)
assert not {"welcome", "title", "endCard"} & set(catalog.DIRECTABLE)
assert "graphic-selection" in skills.block("director") and skills.block("director") not in ("", None)
assert "story-script" in skills.block("script") and "graphic-selection" not in skills.block("script")
# every shipped skill has an essentials part and a full part
for s in skills.all_skills():
    if not s["private"]:
        assert "## Essentials" in s["body"] and len(s["body"]) > len(skills.essentials(s["body"])) + 200, s["name"]
os.environ["SKILL_DETAIL"] = "full"
chosen, left = skills.pick("script")
assert not left and not any(s["shortened"] for s in chosen), "full mode sends whole skills"
os.environ["SKILL_DETAIL"] = "essentials"
assert all(s["shortened"] for s in skills.pick("script")[0])
os.environ.pop("SKILL_DETAIL")
from backend import llm as _llm
assert _llm._context_size([{"content": "x" * 100}]) == 12288 and _llm._context_size([{"content": "x" * 60000}]) > 20000
os.makedirs(os.path.join(ph, "skills"), exist_ok=True)
with open(os.path.join(ph, "skills", "mine.md"), "w", encoding="utf-8") as f:
    f.write("---\nname: mine\nstages: director\n---\nMY PRIVATE RULE")
assert "MY PRIVATE RULE" in skills.block("director")
os.environ["SKILLS_OFF"] = "mine"
assert "MY PRIVATE RULE" not in skills.block("director")
del os.environ["SKILLS_OFF"]
seen = {}
def spy(system, user, *a, **k):
    seen["system"], seen["user"] = system, user
    return json.dumps({"beats": [{"id": "b1", "visuals": [{"type": "chart", "props": {"chartType": "nonsense", "items": [{"label": "a", "value": 0}]},
                       "style": {"enter": "drop", "exit": "evil"}, "sound": "chime"}], "backdrop": "tunnel3d", "transition": "slide"}]})
llm.chat = spy
beat = {"id": "b1", "show": "Orbit Desk", "sources": []}
plan = director.direct({"topic": "t", "script": {"beats": [beat]}, "sources": []})["b1"]
assert "MY PRIVATE RULE" in seen["system"] and all(f"- {k}:" in seen["user"] for k in catalog.DIRECTABLE)
assert plan["visuals"][0]["style"] == {"enter": "drop"} and plan["visuals"][0]["sound"] == "chime"
assert plan["visuals"][0]["props"]["chartType"] == "bar" and plan["backdrop"]["type"] == "tunnel3d" and plan["transition"] == "slide"

# ---- "ask the AI" edits are checked before they reach the timeline
scene = {"id": "b1", "duration": 5.0}
now = [{"id": "o1", "type": "statement", "at": 0.1, "dur": 3, "props": {"text": "hi"}}]
good = ai_edit.apply({"remove": ["o1", "ghost"], "add": [{"type": "kinetic", "at": 99, "dur": 99, "props": {"text": "naya"}}]}, scene, now, beat, [], "o1")
assert good["replace"] == ["o1"] and good["overlays"][0]["at"] == 4.5 and good["overlays"][0]["dur"] == 0.5
bad = ai_edit.apply({"remove": ["o1"], "add": [{"type": "counter", "props": {"value": 999}}]}, scene, now, beat, [], "o1")
assert bad["replace"] == [] and bad["overlays"] == [] and "999" in bad["note"], bad
llm.chat = lambda *a, **k: json.dumps({"add": [{"type": "burst", "props": {}}], "remove": []})
assert ai_edit.run(p["id"], p["scenes"][0]["id"], "add a burst")["overlays"][0]["type"] == "burst"
llm.chat = fake_chat
# styled graphics, framed and re-timed footage and extra effects go into the export below
p = store.load(p["id"])
sc = p["scenes"][1]
sc["overlays"][0]["style"] = {"x": -60, "y": 120, "scale": 0.8, "rotate": -4, "enter": "slideLeft", "exit": "sink", "speed": 0.7, "colors": {"highlight": "#35d0ff"}}
sc["shots"][0].update(scale=1.4, x=80, speed=0.5, rotate=3)
sc["sfx"].append({"id": "own", "cue": "click", "at": 1.0, "gain": 1.5, "mute": False, "link": "", "mine": True, "file": fx["src"], "name": "hit.wav"})
p["tracks"] = {"captions": {"hidden": False}}
store.save(p)
timeline.render_audio(p)
store.save(p)
print("editor and skills OK")


if "--render" in sys.argv:
    import uvicorn
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=int(os.environ["PORT"]), log_level="warning"))
    threading.Thread(target=server.run, daemon=True).start()
    time.sleep(1.5)
    t = time.time()
    out = render.run(p["id"], {}, lambda *a: None)
    print("rendered", store.pdir(p["id"]) / out["file"], f"{time.time() - t:.0f}s")
    for q in out["qc"]:
        print("  ", "ok " if q["ok"] else "BAD", q["check"], q["value"])
    sq = render.run(p["id"], {"format": "square", "scenes": [p["scenes"][-1]["id"]]}, lambda *a: None)
    print("square cut-down", store.pdir(p["id"]) / sq["file"], [q["check"] for q in sq["qc"] if not q["ok"]])

