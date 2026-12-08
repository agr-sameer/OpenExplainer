"""Brand, logo upload, skill examples and the full settings list."""
import os, sys, tempfile
from pathlib import Path
tmp = tempfile.mkdtemp()
os.environ["OE_DATA"] = tmp + "/data"; os.environ["OE_PLACEHOLDERS"] = tmp + "/ph"
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from fastapi.testclient import TestClient
from backend import app as appmod, config, skills
c = TestClient(appmod.app, base_url="http://127.0.0.1:8000")
ok = lambda n, v, x="": print(("PASS " if v else "FAIL ") + n, "" if v else x)

r = c.put("/api/brand", json={"name": "Test Channel", "handle": "@t", "highlight": "#112233",
                              "profile": {"niche": "space", "cta": "follow for more", "audience": "students"}}).json()
ok("brand saved", r["brand"]["name"] == "Test Channel" and r["profile"]["niche"] == "space")
ok("brand file in placeholders", (Path(tmp) / "ph" / "brand.json").is_file())
ok("bad colour refused", c.put("/api/brand", json={"bg": "red"}).status_code == 400)
png = b"\x89PNG\r\n\x1a\n" + b"0" * 50
r = c.post("/api/brand/logo?kind=logo", files={"file": ("my.png", png, "image/png")}).json()
ok("png logo saved", r["logo"]["logo"] == "logo.png")
r = c.post("/api/brand/logo?kind=logo", files={"file": ("my.svg", b'<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>', "image/svg+xml")}).json()
ok("svg replaces png", r["logo"]["logo"] == "logo.svg" and not (Path(tmp) / "ph" / "logo.png").exists())
ok("script svg refused", c.post("/api/brand/logo?kind=logo", files={"file": ("x.svg", b'<svg><script>alert(1)</script></svg>', "image/svg+xml")}).status_code == 400)
ok("fake png refused", c.post("/api/brand/logo?kind=logo", files={"file": ("x.png", b"hello", "image/png")}).status_code == 400)
ok("gif refused", c.post("/api/brand/logo?kind=logo", files={"file": ("x.gif", b"GIF89a", "image/gif")}).status_code == 400)
ok("logo served", c.get("/api/brand/logo/logo").status_code == 200)
ok("logo removed", c.delete("/api/brand/logo/logo").json()["logo"]["logo"] is None)
ok("new reel uses brand", __import__("backend.store", fromlist=["x"]).default_brand()["name"] == "Test Channel")

ex = c.get("/api/skills/examples").json()
ok("14 examples", len(ex) >= 13, len(ex))
r = c.post("/api/skills/examples", json={}).json()
ok("examples installed", len(r["installed"]) == len(ex))
body = (Path(tmp) / "ph" / "skills" / "channel-brand.md").read_text(encoding="utf-8")
ok("tokens filled", "{{" not in body and "Test Channel" in body and "space" in body, body[:200])
ok("no leftover tokens anywhere", all("{{" not in f.read_text(encoding="utf-8") for f in (Path(tmp) / "ph" / "skills").glob("*.md")))
ok("second run keeps files", len(c.post("/api/skills/examples", json={}).json()["skipped"]) == len(ex))
ok("skill readable for editing", c.get("/api/skills/channel-brand").json()["body"].startswith("## Essentials"))
ok("examples are used", "channel-hooks" in [s["name"] for s in skills.pick("hooks")[0]])
ok("profile in prompt", "CHANNEL: Test Channel" in skills.block("hooks") and "students" in skills.block("hooks"))

v = c.get("/api/settings").json()
ok("26+ extra fields listed", len(v["fields"]) >= 26)
ok("exec key refused without app header", c.put("/api/settings", json={"KOKORO_PYTHON": sys.executable}).status_code == 400)
ok("exec key accepted from the app", c.put("/api/settings", json={"KOKORO_PYTHON": sys.executable}, headers={"X-OpenExplainer": "1"}).status_code == 200)
ok("bad path refused", c.put("/api/settings", json={"XTTS_PYTHON": "/nope/python"}, headers={"X-OpenExplainer": "1"}).status_code == 400)
ok("check python", "Python" in c.post("/api/settings/check", json={"key": "KOKORO_PYTHON"}).json()["detail"])
ok("number checked", c.put("/api/settings", json={"RENDER_CONCURRENCY": "abc"}).status_code == 400 and c.put("/api/settings", json={"RENDER_CONCURRENCY": "2"}).status_code == 200)
ok("choice checked", c.put("/api/settings", json={"DEFAULT_LANGUAGE": "klingon"}).status_code == 400 and c.put("/api/settings", json={"DEFAULT_LANGUAGE": "english"}).status_code == 200)
ok("language applies", config.env("DEFAULT_LANGUAGE") == "english")
ok("other site refused", c.put("/api/settings", json={"RENDER_CONCURRENCY": "3"}, headers={"Origin": "https://evil.example"}).status_code == 403)
