"""Settings saved from the UI. Keys stay on this computer and are never sent back to the browser.

Every option the app reads is listed in FIELDS, so the Settings screen can show all of them and nobody has to
edit .env. Fields marked "exec" decide which program runs or where a key is sent; they are only accepted from
the app's own page (the X-OpenExplainer header, plus the local-only check in app.py) and a path must exist."""
import json, os, re, shutil, subprocess
from . import config

SECRETS = {
    "NVIDIA_API_KEY": "NVIDIA NIM (script writing and vision)",
    "GOOGLE_API_KEY": "Google AI Studio (script writing and vision)",
    "PEXELS_API_KEY": "Pexels (free stock footage)",
    "OLLAMA_API_KEY": "Ollama web search (research fallback)",
    "ELEVENLABS_API_KEY": "ElevenLabs (online voiceover)",
    "HF_TOKEN": "Hugging Face (model downloads)",
    "GEMINI_API_KEY": "Gemini key (same as the Google AI Studio key; use only one)",
}
CHOICES = {
    "LLM_PROVIDER": ["ollama", "nvidia", "google"],
    "VISION_PROVIDER": ["auto", "ollama", "nvidia", "google", "off"],
    "TTS_ENGINE": ["kokoro", "svara", "voxcpm", "xtts_v2", "edge", "elevenlabs"],
    "QUALITY": ["full", "fast"],
    "EFFECTS_3D": ["some", "more", "off"],
    "NVIDIA_THINKING": ["off", "on"],
    "GOOGLE_THINKING": ["low", "default"],
    "SKILL_DETAIL": ["auto", "full", "essentials"],
}
FIELDS = [
    # group, key, label, help, kind (text|path|command|url|number|choice|toggle), extras
    ("Connections", "OLLAMA_URL", "Ollama address", "Where Ollama runs. The default is http://127.0.0.1:11434.", "url", {"exec": True}),
    ("Connections", "NVIDIA_URL", "NVIDIA API address", "Only change this for a proxy. Your key is sent to this address.", "url", {"exec": True}),
    ("Connections", "GOOGLE_URL", "Google AI Studio address", "Only change this for a proxy. Your key is sent to this address.", "url", {"exec": True}),
    ("Web search", "DDG_MCP_COMMAND", "Search server command", "The DuckDuckGo MCP server the app starts, for example: uvx --python \">=3.10,<3.14\" web-forager serve", "command", {"exec": True}),
    ("Web search", "DDG_MCP_TOOL", "Search tool name", "Leave empty to pick the search tool automatically.", "text", {}),
    ("Web search", "DEFAULT_SOURCE", "Where facts come from", "auto: search the web and let the AI write it when nothing is found. web: web only. ai: the AI writes it (stories).", "choice", {"choices": ["auto", "web", "ai"]}),
    ("Web search", "AUTO_INSTALL", "Install missing helpers automatically", "Installs the free search package (ddgs) by itself when it is missing.", "choice", {"choices": ["on", "off"]}),
    ("Voice", "DEFAULT_LANGUAGE", "Language for new reels", "English, Hindi (Devanagari) or Hinglish. You can still choose per reel.", "choice", {"choices": ["english", "hindi", "hinglish"]}),
    ("Voice", "TTS_VOICE", "Starting voice name", "Used for new reels. Empty = the engine's usual voice for the language.", "text", {}),
    ("Voice", "KOKORO_PYTHON", "Python for Kokoro", "A python.exe that has Kokoro installed. Empty = the app's own Python.", "path", {"exec": True}),
    ("Voice", "SVARA_PYTHON", "Python for Svara", "A python.exe that has Svara TTS installed.", "path", {"exec": True}),
    ("Voice", "VOXCPM_PYTHON", "Python for VoxCPM", "A python.exe that has VoxCPM installed.", "path", {"exec": True}),
    ("Voice", "XTTS_PYTHON", "Python for XTTS v2", "A python.exe that has Coqui TTS installed.", "path", {"exec": True}),
    ("Voice", "EDGE_PYTHON", "Python for Edge voices", "A python.exe that has edge-tts installed.", "path", {"exec": True}),
    ("Voice", "SVARA_4BIT", "Svara in 4-bit", "Saves graphics memory (8 GB cards). Needs bitsandbytes.", "toggle", {}),
    ("Voice", "SVARA_MODEL", "Svara model", "A Hugging Face model id. Empty = the default.", "text", {}),
    ("Voice", "XTTS_SPEAKER", "XTTS built-in speaker", "Used when no reference recording is chosen.", "text", {}),
    ("Voice", "XTTS_SPEAKER_WAV", "XTTS reference recording", "A clean 6 to 20 second recording of the voice to copy. Upload one in the Voice step, or paste its path.", "path", {}),
    ("Voice", "WHISPER_MODEL", "Caption timing model", "Listens to the voice to time the captions. Bigger is slower and more exact.", "choice", {"choices": ["tiny", "base", "small", "medium", "large-v3"]}),
    ("Rendering", "RENDER_CONCURRENCY", "Frames drawn at once", "1 is the safe default; higher is faster but dropped text and cards in testing.", "number", {"min": 1, "max": 8}),
    ("Rendering", "BROWSER_EXECUTABLE", "Browser for rendering", "Chrome or Chromium used to draw frames. Empty = download one automatically.", "path", {"exec": True}),
    ("Rendering", "REMOTION_GL", "Graphics mode", "Empty uses angle. If 3D graphics render black, try vulkan.", "choice", {"choices": ["", "angle", "vulkan", "swangle", "egl"]}),
    ("Sound", "EARSHOT_BIN", "Earshot sound-effect tool", "Path to the earshot program. Empty = find it automatically.", "path", {"exec": True}),
    ("Limits and logs", "VISION_TIMEOUT", "Vision timeout per picture (seconds)", "Give up on one picture after this long.", "number", {"min": 10, "max": 600}),
    ("Limits and logs", "VISION_SLOW_SECONDS", "Slow vision limit (seconds)", "Two pictures slower than this switch vision off for 30 minutes so footage stays fast.", "number", {"min": 10, "max": 600}),
    ("Limits and logs", "FOOTAGE_SCENE_SECONDS", "Picture-look budget per scene (seconds)", "After this long on one scene the rest is cut without the vision model.", "number", {"min": 30, "max": 1800}),
    ("Limits and logs", "LLM_IDLE_TIMEOUT", "Silence limit for one AI reply (seconds)", "How long to wait with no words arriving.", "number", {"min": 10, "max": 3600}),
    ("Limits and logs", "LLM_TIMEOUT", "Total limit for one AI reply (seconds)", "The longest one reply may take.", "number", {"min": 30, "max": 7200}),
    ("Limits and logs", "OLLAMA_NUM_CTX", "Ollama context size", "Empty = sized to each request (12288 to 32768). Higher uses more memory.", "number", {"min": 2048, "max": 262144}),
    ("Limits and logs", "LOG_LEVEL", "Log detail", "debug writes more to data/logs/openexplainer.log.", "choice", {"choices": ["", "info", "debug"]}),
    ("Limits and logs", "PORT", "Port", "The address of this app. Takes effect after you restart it.", "number", {"min": 1024, "max": 65535, "restart": True}),
]
FIELD = {f[1]: f for f in FIELDS}
TEXT = ("OLLAMA_MODEL", "VISION_MODEL", "NVIDIA_MODEL", "NVIDIA_VISION_MODEL", "GOOGLE_MODEL", "GOOGLE_VISION_MODEL", "FOOTAGE_PROVIDERS", "ELEVENLABS_MODEL", "MEDIA_LIBRARY", "SKILLS_OFF")
DEFAULTS = {
    "LLM_PROVIDER": "ollama", "VISION_PROVIDER": "auto", "TTS_ENGINE": "kokoro",
    "OLLAMA_MODEL": "gemma4:latest", "VISION_MODEL": "gemma4:latest", "ELEVENLABS_MODEL": "eleven_multilingual_v2",
    "NVIDIA_MODEL": "minimaxai/minimax-m3.1-flash", "NVIDIA_VISION_MODEL": "meta/llama-3.2-11b-vision-instruct",
    "FOOTAGE_PROVIDERS": "library,youtube_cc,youtube,pexels", "MEDIA_LIBRARY": "",
    "QUALITY": "full", "EFFECTS_3D": "some", "NVIDIA_THINKING": "off",
    "GOOGLE_MODEL": "gemini-3.8-flash", "GOOGLE_VISION_MODEL": "gemini-3.5-flash-lite", "GOOGLE_THINKING": "low",
    "SKILL_DETAIL": "auto", "DEFAULT_LANGUAGE": "hinglish", "DEFAULT_SOURCE": "auto", "AUTO_INSTALL": "on", "WHISPER_MODEL": "small", "RENDER_CONCURRENCY": "1",
    "OLLAMA_URL": "http://127.0.0.1:11434",
}


def view():
    secrets = {}
    for name, label in SECRETS.items():
        value = config.env(name)
        secrets[name] = {"label": label, "set": bool(value), "hint": "…" + value[-4:] if len(value) >= 12 else ""}
    values = {k: config.env(k, DEFAULTS.get(k, "")) for k in (*CHOICES, *TEXT, *FIELD)}
    fields = [{"group": g, "key": k, "label": l, "help": h, "kind": kind, "choices": x.get("choices"), "exec": bool(x.get("exec")),
               "restart": bool(x.get("restart")), "min": x.get("min"), "max": x.get("max"), "default": DEFAULTS.get(k, "")}
              for g, k, l, h, kind, x in FIELDS]
    return {"secrets": secrets, "values": values, "choices": CHOICES, "fields": fields}


def _runs(path):
    return bool(path) and (os.path.isfile(path) or shutil.which(path))


def check(name):
    """Does this path or command work? Python paths are asked for their version."""
    f = FIELD.get(name)
    if not f or f[4] not in ("path", "command", "url"):
        raise RuntimeError("nothing to check for that setting")
    value = config.env(name)
    if not value:
        return {"ok": True, "detail": "Empty: the app's default is used."}
    if f[4] == "url":
        import requests
        try:
            requests.get(value, timeout=4)
            return {"ok": True, "detail": "The address answered."}
        except requests.RequestException as e:
            return {"ok": False, "detail": f"No answer: {str(e)[:160]}"}
    first = value if f[4] == "path" else (re.findall(r'"[^"]+"|\S+', value) or [""])[0].strip('"')
    if not _runs(first):
        return {"ok": False, "detail": f"Not found: {first}"}
    if name.endswith("_PYTHON"):
        try:
            out = subprocess.run([first, "--version"], capture_output=True, text=True, timeout=10)
            return {"ok": out.returncode == 0, "detail": (out.stdout or out.stderr).strip()[:100]}
        except (OSError, subprocess.SubprocessError) as e:
            return {"ok": False, "detail": str(e)[:160]}
    return {"ok": True, "detail": "Found."}


def update(body: dict, from_app=True):
    """A string sets a value, null (or empty) removes it, an empty secret leaves the stored one alone."""
    data = config.saved()
    for name, value in body.items():
        if name not in SECRETS and name not in CHOICES and name not in TEXT and name not in FIELD:
            raise RuntimeError(f"{name} cannot be set from the app")
        if FIELD.get(name, (0, 0, 0, 0, 0, {}))[5].get("exec") and not from_app:
            raise RuntimeError(f"{name} can only be changed from the app's own Settings page")
        if value is None or (str(value).strip() == "" and name not in SECRETS):
            data.pop(name, None)
            continue
        value = str(value).strip()
        if any(c in value for c in "\r\n\0") or len(value) > 500:
            raise RuntimeError(f"{name}: invalid value")
        if name in CHOICES and value not in CHOICES[name]:
            raise RuntimeError(f"{name}: choose one of {', '.join(CHOICES[name])}")
        if name in SECRETS and not value:
            continue
        f = FIELD.get(name)
        if f:
            kind, x = f[4], f[5]
            if kind == "choice" and value not in x["choices"]:
                raise RuntimeError(f"{name}: choose one of {', '.join(c or '(empty)' for c in x['choices'])}")
            if kind == "number":
                if not re.fullmatch(r"\d{1,7}", value) or not x["min"] <= int(value) <= x["max"]:
                    raise RuntimeError(f"{name}: enter a whole number from {x['min']} to {x['max']}")
            if kind == "toggle" and value not in ("1", "0"):
                raise RuntimeError(f"{name}: on or off")
            if kind == "url" and not re.match(r"^https?://[^\s/]+", value):
                raise RuntimeError(f"{name}: start with http:// or https://")
            if kind == "path" and not _runs(value):
                raise RuntimeError(f"{name}: no file at {value}")
            if kind == "command" and not _runs((re.findall(r'"[^"]+"|\S+', value) or [""])[0].strip('"')):
                raise RuntimeError(f"{name}: the program at the start of the command was not found")
        data[name] = value
    config.SETTINGS.parent.mkdir(parents=True, exist_ok=True)
    tmp = config.SETTINGS.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
    try:
        os.chmod(tmp, 0o600)
    except OSError:
        pass
    tmp.replace(config.SETTINGS)
    return view()
