"""Every voice the app can use, your own saved voices, auditions and voice design."""
import json, re, shutil, subprocess, sys, tempfile, time, uuid
from pathlib import Path
from . import langs, llm, logs, text
from .config import DATA, env

MY = DATA / "voices"
PREVIEWS = DATA / "previews"
WORKER = Path(__file__).parent / "tts_worker.py"
SAMPLE_SAY = "क्या आप जानते हैं, सैंतालीस बिलियन डॉलर की कंपनी एक महीने में कैसे डूब गई? आज की कहानी, ऑर्बिट डेस्क।"

KOKORO = {
    "Hindi (recommended)": "hf_alpha hf_beta hm_omega hm_psi",
    "English US": "af_heart af_alloy af_aoede af_bella af_jessica af_kore af_nicole af_nova af_river af_sarah af_sky "
                  "am_adam am_echo am_eric am_fenrir am_liam am_michael am_onyx am_puck am_santa",
    "English UK": "bf_alice bf_emma bf_isabella bf_lily bm_daniel bm_fable bm_george bm_lewis",
    "Spanish": "ef_dora em_alex em_santa", "French": "ff_siwis", "Italian": "if_sara im_nicola",
    "Japanese": "jf_alpha jf_gongitsune jf_nezumi jf_tebukuro jm_kumo", "Portuguese": "pf_dora pm_alex pm_santa",
    "Chinese": "zf_xiaobei zf_xiaoni zf_xiaoxiao zf_xiaoyi zm_yunjian zm_yunxi zm_yunxia zm_yunyang",
}
XTTS = ("Claribel Dervla,Daisy Studious,Gracie Wise,Tammie Ema,Alison Dietlinde,Ana Florence,Annmarie Nele,Asya Anara,"
        "Brenda Stern,Gitta Nikolina,Henriette Usha,Sofia Hellen,Tammy Grit,Tanja Adelina,Vjollca Johnnie,Andrew Chipper,"
        "Badr Odhiambo,Dionisio Schuyler,Royston Min,Viktor Eka,Abrahan Mack,Adde Michal,Baldur Sanjin,Craig Gutsy,"
        "Damien Black,Gilberto Mathias,Ilkin Urbano,Kazuhiko Atallah,Ludvig Milivoj,Suad Qasim,Torcull Diarmuid,"
        "Viktor Menelaos,Zacharie Aimilios,Nova Hogarth,Maja Ruoho,Uta Obando,Lidiya Szekeres,Chandra MacFarland,"
        "Szofi Granger,Camilla Holmström,Lilya Stainthorpe,Zofija Kendrick,Narelle Moon,Barbora MacLean,"
        "Alexandra Hisakawa,Alma María,Rosemary Okafor,Ige Behringer,Filip Traverse,Damjan Chapman,Wulf Carlevaro,"
        "Aaron Dreschner,Kumar Dahl,Eugenio Mataracı,Ferran Simen,Xavier Hayasaka,Luis Moray,Marcos Rudaski").split(",")
SVARA_LANGS = ["Hindi", "English (Indian)", "Bengali", "Marathi", "Telugu", "Kannada", "Tamil", "Gujarati", "Punjabi",
               "Malayalam", "Bhojpuri", "Magahi", "Chhattisgarhi", "Maithili", "Assamese", "Bodo", "Dogri", "Nepali",
               "Sanskrit"]
EDGE = ["hi-IN-MadhurNeural", "hi-IN-SwaraNeural", "en-IN-PrabhatNeural", "en-IN-NeerjaNeural",
        "en-IN-NeerjaExpressiveNeural"]
# ready-made starting points for designing a voice that is yours
DESIGNS = [
    "A middle-aged Indian man, deep warm voice, calm confident storyteller, natural Hindi with English words, medium pace",
    "A young Indian woman, bright clear voice, curious and engaging, conversational Hinglish, slightly fast",
    "An Indian man in his thirties, relaxed friendly baritone, like explaining something to a friend over chai",
    "An Indian woman, low mellow voice, documentary narrator, measured pauses, serious but warm",
]
ENGINES = {
    "voxcpm": {"label": "VoxCPM2 (design or clone a voice)", "licence": "Apache 2.0", "vram": "about 8 GB",
               "clone": True, "python": "VOXCPM_PYTHON", "note": "Best option for a voice nobody else has set up."},
    "svara": {"label": "svara-TTS v1 (Indian languages)", "licence": "Apache 2.0", "vram": "4-8 GB",
              "clone": True, "python": "SVARA_PYTHON", "note": "Trained on Indian speech; try it for Hindi."},
    "xtts_v2": {"label": "XTTS v2", "licence": "Coqui CPML: non-commercial only", "vram": "about 4 GB",
                "clone": True, "python": "XTTS_PYTHON", "note": "Check the licence before using it on a page that earns."},
    "kokoro": {"label": "Kokoro", "licence": "Apache 2.0", "vram": "light", "clone": False,
               "python": "KOKORO_PYTHON", "note": "Fastest and lightest."},
    "elevenlabs": {"label": "ElevenLabs (online, paid key)", "licence": "ElevenLabs terms: check your plan for commercial use",
                   "vram": "none", "clone": False, "python": "EDGE_PYTHON",
                   "note": "Natural voices in Hindi and English. Needs an API key in Settings; every line uses your credits."},
    "edge": {"label": "Edge online voices", "licence": "Microsoft online service", "vram": "none", "clone": False,
             "python": "EDGE_PYTHON", "note": "Needs internet; check Microsoft's terms for publishing."},
}


ELEVEN_VOICES = [("JBFqnCBsd6RMkjVDRZzb", "George (warm narrator)"), ("pNInz6obpgDQGcFmaJgB", "Adam (deep)"),
                 ("EXAVITQu4vr4xnSDxMaL", "Sarah (soft)"), ("21m00Tcm4TlvDq8ikWAM", "Rachel (calm)"),
                 ("TX3LPaxmHKxFdv7VOQHJ", "Liam (young)")]
ELEVEN_URL = "https://api.elevenlabs.io/v1"


def _eleven_key():
    key = env("ELEVENLABS_API_KEY")
    if not key:
        raise logs.Problem("No ElevenLabs key.", "Paste your ElevenLabs API key under Settings > API keys.")
    return key


def _eleven_error(r):
    body = r.text[:300]
    hint = ("The key was refused: check it under Settings > API keys." if r.status_code in (401, 403)
            else "You are out of ElevenLabs credits, or the plan does not allow this voice or model." if r.status_code in (402, 422)
            else "Too many requests at once: wait a minute and try again." if r.status_code == 429 else "")
    return logs.Problem(f"ElevenLabs answered {r.status_code}.", hint, body)


def _eleven(job, report=lambda *a: None):
    """Online voices: no model files, no Python packages. Writes mp3 data, which ffmpeg reads whatever the name."""
    import requests
    key = _eleven_key()
    if job.get("list"):
        rows, token = [], None
        for _ in range(20):  # the v2 list pages through every voice in the account
            r = requests.get(ELEVEN_URL.replace("/v1", "/v2") + "/voices", headers={"xi-api-key": key}, timeout=30,
                             params={"page_size": 100, **({"next_page_token": token} if token else {})})
            if not r.ok:
                raise _eleven_error(r)
            data = r.json()
            rows += [{"id": v["voice_id"], "label": f'{v["name"]} ({(v.get("labels") or {}).get("gender", "")})'.replace(" ()", "")}
                     for v in data.get("voices", [])]
            token = data.get("next_page_token")
            if not data.get("has_more") or not token:
                break
        Path(job["list"]).write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
        return
    voice = job.get("voice") or ELEVEN_VOICES[0][0]
    if not re.fullmatch(r"[A-Za-z0-9]{10,40}", voice):
        raise logs.Problem("That is not an ElevenLabs voice.", "Pick a voice from the list for ElevenLabs in the Voice step.")
    model = env("ELEVENLABS_MODEL", "eleven_multilingual_v2")
    speed = max(0.7, min(1.2, float(job.get("speed") or 1.0)))
    for n, it in enumerate(job["items"], 1):
        logs.check_cancel()
        with logs.step("voice", f"ElevenLabs line {n} of {len(job['items'])}", model=model):
            r = requests.post(f"{ELEVEN_URL}/text-to-speech/{voice}", params={"output_format": "mp3_44100_128"},
                              headers={"xi-api-key": key, "accept": "audio/mpeg"}, timeout=120,
                              json={"text": it["text"], "model_id": model,
                                    "voice_settings": {"stability": 0.5, "similarity_boost": 0.75, "speed": speed}})
            if not r.ok:
                raise _eleven_error(r)
            Path(it["out"]).write_bytes(r.content)
        logs.live(f"{n} of {len(job['items'])} lines ready")


def eleven_mine():
    f = DATA / "voices-elevenlabs-added.json"
    try:
        return json.loads(f.read_text(encoding="utf-8")) if f.exists() else []
    except ValueError:
        return []


def eleven_add(voice_id, name=""):
    """Add an ElevenLabs voice by its ID (from your account or a library voice you have added there)."""
    import requests
    vid = str(voice_id or "").strip()
    if not re.fullmatch(r"[A-Za-z0-9]{10,40}", vid):
        raise logs.Problem("That is not a voice ID.", "Copy the ID from ElevenLabs: Voices, the voice's menu, Copy voice ID.")
    r = requests.get(f"{ELEVEN_URL}/voices/{vid}", headers={"xi-api-key": _eleven_key()}, timeout=30)
    if r.status_code in (400, 404):
        raise logs.Problem("ElevenLabs does not know that voice for your account.",
                           "Open the voice in ElevenLabs and press Add to My Voices first, then copy its ID.")
    if not r.ok:
        raise _eleven_error(r)
    found = r.json().get("name") or ""
    label = " ".join(str(name or found or vid).split())[:60]
    rows = [v for v in eleven_mine() if v["id"] != vid] + [{"id": vid, "label": label}]
    (DATA / "voices-elevenlabs-added.json").write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    return catalogue()


def eleven_remove(voice_id):
    rows = [v for v in eleven_mine() if v["id"] != voice_id]
    (DATA / "voices-elevenlabs-added.json").write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    return catalogue()


def python_for(engine):
    spec = ENGINES.get(engine)
    return env(spec["python"], sys.executable) if spec else sys.executable


def mine():
    out = []
    for f in sorted(MY.glob("*/voice.json")):
        try:
            out.append(json.loads(f.read_text(encoding="utf-8")))
        except ValueError:
            continue
    return out


def my_voice(name):
    """'my:<id>' -> (record, reference wav path)"""
    vid = str(name).removeprefix("my:")
    if not re.fullmatch(r"[a-f0-9]{8}", vid):
        raise RuntimeError("unknown saved voice")
    f = MY / vid / "voice.json"
    if not f.exists():
        raise RuntimeError("that saved voice was deleted")
    return json.loads(f.read_text(encoding="utf-8")), MY / vid / "ref.wav"


def catalogue():
    lists = {
        "kokoro": [{"id": v, "label": v, "group": g} for g, vs in KOKORO.items() for v in vs.split()],
        "xtts_v2": [{"id": v, "label": v, "group": "Built-in speakers"} for v in XTTS],
        "svara": [{"id": f"{lang} ({g})", "label": f"{lang} ({g})", "group": lang}
                  for lang in SVARA_LANGS for g in ("Male", "Female")],
        "voxcpm": [{"id": f"design:{i}", "label": d[:70] + "…", "group": "Described (may vary line to line)"}
                   for i, d in enumerate(DESIGNS)],
        "edge": [{"id": v, "label": v, "group": "Indian voices"} for v in EDGE],
        "elevenlabs": [{"id": v, "label": n, "group": "Ready-made"} for v, n in ELEVEN_VOICES],
    }
    for engine in ("xtts_v2", "edge", "elevenlabs"):  # a list refreshed from your own install wins
        f = DATA / f"voices-{engine}.json"
        if f.exists():
            lists[engine] = [{**v, "group": "From your install"} for v in json.loads(f.read_text(encoding="utf-8"))]
    if engine_added := eleven_mine():  # voices you added by ID come first
        lists["elevenlabs"] = [{**v, "group": "Added by ID"} for v in engine_added] + [
            v for v in lists["elevenlabs"] if v["id"] not in {a["id"] for a in engine_added}]
    saved = [{"id": f"my:{v['id']}", "label": v["name"], "group": "My voices"} for v in mine()]
    for engine, spec in ENGINES.items():
        if spec["clone"]:
            lists[engine] = saved + lists[engine]
    return {"engines": {k: {**v, "voices": lists[k]} for k, v in ENGINES.items()}, "mine": mine(),
            "designs": DESIGNS, "sample": SAMPLE_SAY}


def job_for(engine, voice, speed, items, style="", lang=None):
    """The worker job for one batch, with saved voices and settings resolved."""
    job = {"engine": engine, "voice": voice, "speed": speed, "items": items, "style": style,
           "speaker_wav": "", "speaker": env("XTTS_SPEAKER", "Damien Black"),
           "four_bit": env("SVARA_4BIT") in ("1", "true", "yes"), "lang": langs.key(lang),
           "xtts_lang": langs.get(lang)["xtts"]}
    if str(voice).startswith("my:"):
        record, wav = my_voice(voice)
        job.update(speaker_wav=str(wav), voice="", transcript=record.get("transcript", ""))
    elif engine == "voxcpm":
        i = int(str(voice).split(":")[-1]) if str(voice).startswith("design:") else 0
        job["describe"] = DESIGNS[i % len(DESIGNS)]
    elif engine == "xtts_v2":
        job["speaker_wav"] = "" if voice else env("XTTS_SPEAKER_WAV")
    if engine == "svara":
        job["model"] = env("SVARA_MODEL", "")
    return job


def _tail(path):
    """The last line of a worker's output (a download progress bar, usually)."""
    try:
        raw = Path(path).read_bytes()[-600:].decode("utf-8", "replace")
    except OSError:
        return ""
    lines = [x.strip() for x in re.split(r"[\r\n]+", raw) if x.strip()]
    return lines[-1][:140] if lines else ""


def run(job, report=lambda *a: None, timeout=3600):
    if job["engine"] == "elevenlabs":
        if job.get("download"):
            return
        return _eleven(job, report)
    llm.unload()
    with tempfile.TemporaryDirectory() as tmp:
        jf = Path(tmp) / "job.json"
        jf.write_text(json.dumps(job, ensure_ascii=False), encoding="utf-8")
        extra = {k: env(k) for k in ("HF_TOKEN", "HF_HOME", "TTS_HOME", "HF_ENDPOINT") if env(k)}
        extra["COQUI_TOS_AGREED"] = "1"  # XTTS asks a licence question on first use, which a background job cannot answer
        extra["HF_HUB_DISABLE_TELEMETRY"] = "1"
        import os
        out = Path(tmp) / "worker.log"
        with open(out, "wb") as sink:
            proc = subprocess.Popen([python_for(job["engine"]), str(WORKER), str(jf)], stdout=sink, stderr=subprocess.STDOUT,
                                    env={**os.environ, **extra, "PYTHONUTF8": "1"})
            started, items = time.time(), job.get("items") or []
            try:
                while proc.poll() is None:
                    logs.check_cancel()
                    done = sum(Path(i["out"]).exists() for i in items)
                    if items:
                        logs.live(f"{done} of {len(items)} lines ready" if done else "loading the voice model")
                    elif job.get("download"):
                        logs.live(_tail(out) or "starting")
                    if time.time() - started > timeout:
                        raise RuntimeError(f"{job['engine']} voice did not finish within {timeout // 60} minutes.")
                    time.sleep(0.5)
            finally:
                if proc.poll() is None:
                    proc.kill()
                    proc.wait()
        said = out.read_text(encoding="utf-8", errors="replace")[-1500:]
        logs.debug(f"voice worker output: {said}")
    if proc.returncode:
        low = said.lower()
        if "no module named" in low:
            hint = "A package is missing for this voice. Open Settings > Voice engines and press Install and download."
        elif any(k in low for k in ("getaddrinfo", "connectionerror", "max retries", "timed out", "offline")):
            hint = "The model could not be downloaded: check the internet connection, then press Download model in the Voice step."
        elif "401" in low or "403" in low or "gated" in low:
            hint = "The model needs a Hugging Face token. Add HF_TOKEN in .env."
        elif "out of memory" in low:
            hint = "The GPU ran out of memory. Close other GPU apps, or use SVARA_4BIT=1 / a smaller voice engine."
        else:
            hint = f"Check it is installed in {python_for(job['engine'])}, or pick another voice engine (or record your own voice)."
        lines = [x.strip() for x in said.splitlines() if x.strip()]
        reason = lines[-1][:200] if lines else "no output"
        logs.error(f"{job['engine']} worker exit code {proc.returncode}. Last output:\n" + "\n".join(lines[-15:]), "")
        raise logs.Problem(f"The {job['engine']} voice failed: {reason}", hint, said)


def atempo(path: Path, speed: float):
    """Pace engines that have no speed control, without changing pitch."""
    if abs(speed - 1) < 0.02:
        return
    tmp = path.with_suffix(".tempo.wav")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(path), "-af", f"atempo={speed:.3f}", str(tmp)], check=True)
    tmp.replace(path)


def preview(engine, voice, line, report=lambda *a: None):
    if engine not in ENGINES:
        raise RuntimeError("unknown engine")
    PREVIEWS.mkdir(parents=True, exist_ok=True)
    name = f"{uuid.uuid4().hex[:12]}.wav"
    report(f"Generating a sample with {engine}", 0.3)
    run(job_for(engine, voice, 1.0, [{"text": text.for_voice(line or SAMPLE_SAY)[:300], "out": str(PREVIEWS / name)}]),
        report)
    for old in sorted(PREVIEWS.glob("*.wav"), key=lambda f: f.stat().st_mtime)[:-40]:
        old.unlink()
    return {"url": f"/previews/{name}", "engine": engine, "voice": voice}


def design(description, line, count=3, report=lambda *a: None):
    """Several takes of a described voice; keep the one you like and it is cloned from then on."""
    description = " ".join(str(description).replace("(", " ").replace(")", " ").split())[:240]
    if not description:
        raise RuntimeError("describe the voice first")
    PREVIEWS.mkdir(parents=True, exist_ok=True)
    said = text.for_voice(line or SAMPLE_SAY)[:300]
    base = int(time.time()) % 100000
    items = [{"text": said, "out": str(PREVIEWS / f"{uuid.uuid4().hex[:12]}.wav"), "seed": base + 101 * i}
             for i in range(max(1, min(4, count)))]
    report("Designing voices with VoxCPM2", 0.2)
    run({"engine": "voxcpm", "voice": "", "speed": 1.0, "items": items, "describe": description}, report)
    return {"takes": [{"file": Path(i["out"]).name, "url": f"/previews/{Path(i['out']).name}"} for i in items],
            "transcript": said, "description": description}


def save(name, wav: Path, transcript="", description="", source="designed"):
    vid = uuid.uuid4().hex[:8]
    d = MY / vid
    d.mkdir(parents=True)
    r = subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(wav), "-t", "20", "-ac", "1", "-ar", "24000",
                        str(d / "ref.wav")], capture_output=True)
    if r.returncode:
        shutil.rmtree(d)
        raise RuntimeError("could not read that audio file")
    record = {"id": vid, "name": str(name).strip()[:40] or "My voice", "transcript": transcript[:400],
              "description": description[:240], "source": source, "created": time.time()}
    (d / "voice.json").write_text(json.dumps(record, ensure_ascii=False), encoding="utf-8")
    return record


def keep_take(name, file, transcript, description):
    if not re.fullmatch(r"[a-f0-9]{12}\.wav", str(file)) or not (PREVIEWS / file).exists():
        raise RuntimeError("that take is no longer available")
    return save(name, PREVIEWS / file, str(transcript), str(description))


def delete(vid):
    my_voice(vid)
    shutil.rmtree(MY / str(vid).removeprefix("my:"))


def refresh(engine, report=lambda *a: None):
    if engine not in ("xtts_v2", "edge", "elevenlabs"):
        raise RuntimeError("only XTTS, Edge and ElevenLabs can report their own list")
    out = DATA / f"voices-{engine}.json"
    report("Asking the engine for its voices", 0.3)
    run({"engine": engine, "list": str(out), "items": []}, report)
    return {"voices": len(json.loads(out.read_text(encoding="utf-8")))}


def download(engine, report=lambda *a: None):
    """Fetch an engine's model files now (XTTS, Svara, Kokoro, VoxCPM) so the first line is not slow or blocked."""
    if engine not in ENGINES:
        raise RuntimeError("unknown engine")
    if engine in ("edge", "test", "elevenlabs"):
        return {"ok": True, "note": "this engine needs no download"}
    report(f"Downloading the {engine} model (a few GB the first time)", 0.1)
    with logs.step("voice", f"Downloading the {engine} model"):
        run({**job_for(engine, "", 1.0, []), "download": True}, report, timeout=7200)
    return {"ok": True}


# ---- installing an engine into its own Python
PACKAGES = {
    "kokoro": (["numpy", "soundfile", "kokoro"], {"numpy": "numpy", "soundfile": "soundfile", "kokoro": "kokoro"}, False),
    "xtts_v2": (["soundfile", "coqui-tts"], {"soundfile": "soundfile", "TTS": "coqui-tts"}, True),
    "svara": (["numpy", "soundfile", "transformers", "accelerate", "snac"], {"numpy": "numpy", "soundfile": "soundfile", "snac": "snac", "transformers": "transformers", "accelerate": "accelerate"}, True),
    "voxcpm": (["soundfile", "voxcpm"], {"soundfile": "soundfile", "voxcpm": "voxcpm"}, True),
    "edge": (["edge-tts"], {"edge_tts": "edge-tts"}, False),
}  # engine: (pip packages, {module to import: package}, needs torch)


def _py(engine, code, timeout=60):
    return subprocess.run([python_for(engine), "-c", code], capture_output=True, text=True, timeout=timeout,
                          env={**__import__("os").environ, "PYTHONUTF8": "1"})


def status(engine):
    """Which Python the engine uses and which of its packages are missing there."""
    if engine == "elevenlabs":
        has = bool(env("ELEVENLABS_API_KEY"))
        return {"engine": engine, "python": "online service", "version": "online", "ok": has, "missing": [],
                "detail": "Key saved." if has else "Add your ElevenLabs API key under Settings > API keys."}
    if engine not in PACKAGES:
        raise RuntimeError("unknown engine")
    py = python_for(engine)
    wanted = list(PACKAGES[engine][1]) + (["torch", "torchaudio"] if PACKAGES[engine][2] and engine == "svara" else ["torch"] if PACKAGES[engine][2] else [])
    code = "import importlib.util as u,sys\nprint(sys.version.split()[0])\nfor m in %r:\n    print(m, u.find_spec(m) is not None)" % wanted
    try:
        out = _py(engine, code)
    except (OSError, subprocess.SubprocessError) as e:
        return {"engine": engine, "python": py, "ok": False, "version": "", "missing": [], "detail": f"This Python could not be started: {str(e)[:120]}"}
    if out.returncode:
        return {"engine": engine, "python": py, "ok": False, "version": "", "missing": [], "detail": (out.stderr or "failed").strip()[-160:]}
    rows = out.stdout.split("\n")
    missing = [r.split()[0] for r in rows[1:] if r.endswith("False")]
    return {"engine": engine, "python": py, "version": rows[0], "ok": not missing, "missing": missing,
            "detail": "All packages are installed." if not missing else "Missing: " + ", ".join(missing)}


def _pip(engine, args, report, label):
    cmd = [python_for(engine), "-m", "pip", "install", "--disable-pip-version-check", *args]
    logs.info(f"{label}: " + " ".join(cmd))
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace",
                            env={**__import__("os").environ, "PYTHONUTF8": "1"})
    tail = []
    try:
        for line in proc.stdout:
            line = line.strip()
            if line:
                tail = (tail + [line])[-25:]
                logs.live(f"{label}: {line[:110]}")
            logs.check_cancel()
    except BaseException:
        proc.kill()
        raise
    if proc.wait():
        text = "\n".join(tail)
        hint = ("No internet, or pip could not reach its server." if "getaddrinfo" in text or "Max retries" in text
                else "This Python has no pip. Use a normal python.org install." if "No module named pip" in text
                else "Open the details, or install it by hand: " + " ".join(cmd[:3]) + " ...")
        raise logs.Problem(f"{label} failed.", hint, text)


def _gpu():
    return bool(shutil.which("nvidia-smi"))


def install(engine, report=lambda *a: None):
    """pip-install what the engine needs into its Python. PyTorch comes with CUDA support when an NVIDIA card is present."""
    st = status(engine)
    if engine == "elevenlabs":
        return st
    if not st["version"]:
        raise logs.Problem("That Python cannot be started.", "Set the Python for this engine under All other settings > Voice.", st["detail"])
    pkgs, modules, torch = PACKAGES[engine]
    if torch and ("torch" in st["missing"] or (engine in ("svara",) and "torchaudio" in st["missing"])):
        extra = ["--index-url", "https://download.pytorch.org/whl/cu124"] if _gpu() else []
        with logs.step("voice", f"Installing PyTorch for {engine} (about 2.5 GB)"):
            report("Installing PyTorch (large download, several minutes)", 0.1)
            _pip(engine, ["torch", "torchaudio", *extra], report, "PyTorch")
    need = [modules[m] for m in st["missing"] if m in modules]
    if need:
        with logs.step("voice", f"Installing {', '.join(need)} for {engine}"):
            report("Installing " + ", ".join(need), 0.5)
            _pip(engine, need, report, "Packages")
    after = status(engine)
    if not after["ok"]:
        raise logs.Problem(f"{engine} is still missing packages.", "", after["detail"])
    return after


def setup(engine, report=lambda *a: None):
    """Install what is missing, then download the model files."""
    st = install(engine, report)
    skip = engine in ("edge", "test", "elevenlabs")
    if not skip:
        download(engine, report)
    return {**st, "downloaded": not skip}
