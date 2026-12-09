"""Adding ElevenLabs voices by ID (mocked)."""
import os, pathlib, tempfile
from unittest import mock
os.environ["ELEVENLABS_API_KEY"] = "k" * 20
from backend import voices


class R:
    def __init__(self, code, data=None): self.status_code, self._d, self.ok, self.text = code, data or {}, code < 400, ""
    def json(self): return self._d


voices.DATA = pathlib.Path(tempfile.mkdtemp())
with mock.patch("requests.get", return_value=R(200, {"name": "Aarav"})):
    c = voices.eleven_add("abcdEFGH12345", "")
v = c["engines"]["elevenlabs"]["voices"]
assert v[0] == {"id": "abcdEFGH12345", "label": "Aarav", "group": "Added by ID"}, v[0]
assert voices.eleven_remove("abcdEFGH12345")["engines"]["elevenlabs"]["voices"][0]["group"] == "Ready-made"
for bad in ("", "x y", "short"):
    try: voices.eleven_add(bad); raise SystemExit("accepted " + bad)
    except SystemExit: raise
    except Exception: pass
with mock.patch("requests.get", return_value=R(404)):
    try: voices.eleven_add("abcdEFGH12345"); raise SystemExit("accepted unknown")
    except SystemExit: raise
    except Exception as e: assert "My Voices" in str(getattr(e, "hint", "")), e
print("ok")
