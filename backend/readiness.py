"""What this computer has and what is missing, in plain words."""
import importlib.util, shutil, subprocess, time
import requests
from . import llm, mcp, sfxkit, voices
from .config import env

_cache = {"at": 0.0, "key": None, "value": None}
ENGINE_MODULE = {"kokoro": "kokoro", "xtts_v2": "TTS", "edge": "edge_tts", "svara": "snac", "voxcpm": "voxcpm"}


def _has(python, module):
    try:
        return subprocess.run([python, "-c", f"import importlib.util,sys;sys.exit(0 if importlib.util.find_spec('{module}') else 1)"],
                              capture_output=True, timeout=20).returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


def _ai():
    model = llm.model_name()
    if llm.provider() in ("nvidia", "google"):
        name, ok = llm.NAMES[llm.provider()], bool(llm.api_key(llm.provider()))
        return ok, f"{name}, {model}", "" if ok else f"Add your {name} API key in Settings."
    url = env("OLLAMA_URL", "http://127.0.0.1:11434")
    try:
        names = [m.get("name") for m in requests.get(url + "/api/tags", timeout=3).json().get("models", [])]
    except (requests.RequestException, ValueError):
        return False, "Ollama is not running", "Start Ollama, or choose an online service in Settings."
    if model not in names and f"{model}:latest" not in names:
        return False, f"Ollama has no '{model}'", "Pick an installed model in Settings."
    return True, f"Ollama, {model}", ""


def check():
    key = (llm.provider(), llm.model_name(), env("TTS_ENGINE", "kokoro"), bool(llm.api_key(llm.provider())))
    if _cache["key"] == key and time.time() - _cache["at"] < 30:
        return _cache["value"]
    items = []

    def add(id_, label, ok, detail, fix="", needed=True):
        items.append({"id": id_, "label": label, "ok": bool(ok), "detail": detail, "fix": "" if ok else fix, "needed": needed})

    ok, detail, fix = _ai()
    add("ai", "AI writer", ok, detail, fix)
    add("ffmpeg", "FFmpeg", shutil.which("ffmpeg"), "found" if shutil.which("ffmpeg") else "not found",
        "Install FFmpeg and add it to PATH.")
    add("node", "Node.js (video export)", shutil.which("node"), "found" if shutil.which("node") else "not found",
        "Install Node.js 20 or newer.")
    engine = env("TTS_ENGINE", "kokoro")
    has = bool(env("ELEVENLABS_API_KEY")) if engine == "elevenlabs" else _has(voices.python_for(engine), ENGINE_MODULE.get(engine, engine))
    add("voice", f"AI voice ({engine})", has, "installed" if has else "not installed",
        "Install it (see README), or record your own voiceover.", False)
    cmd = mcp.command()
    names = (["your MCP server"] if cmd else []) + (["Ollama web search"] if env("OLLAMA_API_KEY") else []) \
        + (["DuckDuckGo"] if importlib.util.find_spec("ddgs") else []) + ["Google News", "Bing", "Wikipedia"]
    add("search", "Web search", True, "tries " + ", ".join(names), needed=False)
    whisper = importlib.util.find_spec("faster_whisper")
    add("whisper", "Caption timing (Whisper)", whisper, "installed" if whisper else "using pauses",
        "pip install faster-whisper for word-exact captions.", False)
    sfx = sfxkit.command()
    add("sfx", "Sound effects (earshot)", sfx, "installed" if sfx else "basic tones",
        "Optional: pip install -r requirements-sfx.txt", False)
    value = {"ok": all(i["ok"] for i in items if i["needed"]), "items": items}
    _cache.update(at=time.time(), key=key, value=value)
    return value
