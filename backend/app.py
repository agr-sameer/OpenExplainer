"""Local web server. Run:  python -m backend.app"""
import hashlib, re, shutil, tempfile, traceback
from pathlib import Path
from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from . import (ai_edit, checks, footage, jobs, llm, logs, mcp, readiness, recordings, render, research, script_agent,
               brandkit, motionspec, settings, sfxkit, skills, store, timeline, trends, voices)
from .config import ROOT, PORT, env
from .voice import write_wav

app = FastAPI(title="OpenExplainer")
LOCAL = re.compile(r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$")
app.add_middleware(CORSMiddleware, allow_origin_regex=LOCAL.pattern, allow_methods=["*"], allow_headers=["*"])


@app.middleware("http")
async def local_only(request: Request, call_next):
    """Stop other websites open in your browser from driving this server."""
    host = (request.headers.get("host") or "").rsplit(":", 1)[0]
    origin = request.headers.get("origin")
    if host not in ("localhost", "127.0.0.1") or (origin and not LOCAL.match(origin)):
        return JSONResponse({"detail": "local requests only"}, 403)
    return await call_next(request)


@app.exception_handler(KeyError)
async def missing(_, exc):
    return JSONResponse({"detail": str(exc)}, 404)


@app.exception_handler(RuntimeError)
async def failed(request, exc):
    logs.warn(f"{request.method} {request.url.path}: {exc}")
    return JSONResponse({"detail": str(exc), "hint": getattr(exc, "hint", ""),
                         "more": logs.redact(getattr(exc, "detail", ""))[-2000:]}, 400)


@app.exception_handler(Exception)
async def crashed(request, exc):
    logs.error(f"{request.method} {request.url.path} crashed: {exc!r}", "".join(traceback.format_exception(exc)))
    return JSONResponse({"detail": "Something went wrong in the app.", "hint": "The activity log has the details.",
                         "more": logs.redact(repr(exc))}, 500)


@app.get("/api/health")
def health():
    cmd = mcp.command()
    return {"llm": llm.provider(), "vision": llm.vision_model(), "search": "MCP " + cmd[0] if cmd else "fallback",
            "ffmpeg": bool(shutil.which("ffmpeg")), "node": bool(shutil.which("node")),
            "pexels": bool(env("PEXELS_API_KEY")), "library": env("MEDIA_LIBRARY")}


@app.get("/api/projects")
def projects():
    return store.listing()


@app.post("/api/projects")
def new_project(body: dict):
    topic = str(body.get("topic", "")).strip()
    if not topic:
        raise HTTPException(400, "topic is required")
    return store.create(topic, str(body.get("angle", "")), int(body.get("seconds", 50)), str(body.get("language", "")), str(body.get("source", "")), str(body.get("format", "9:16")))


@app.delete("/api/projects/{pid}")
def delete_project(pid: str):
    store.load(pid)
    store.remove(pid)
    return {"ok": True}


@app.get("/api/projects/{pid}")
def get_project(pid: str):
    p = store.load(pid)
    name = script_agent.brand_names(p.get("brand") or {})[0]
    return {**p, "blockers": render.blockers(p), "overlayFlags": render.overlay_flags(p),
            "approvedScenes": render.approved_scenes(p), "takes": recordings.status(p),
            "scriptChecks": checks.run(p.get("script"), p.get("seconds", 50), name)}


EDITABLE = ("topic", "language", "source", "angle", "seconds", "brand", "voice", "captions", "audio", "script", "scenes", "seriesTag",
            "rightsConfirmed", "tracks", "hide", "notes", "markers", "bar")


@app.put("/api/projects/{pid}")
def put_project(pid: str, body: dict):
    p = store.load(pid)
    if "markers" in body:
        body["markers"] = [{"t": round(float(m["t"]), 2), "label": str(m.get("label") or "")[:60]}
                           for m in (body["markers"] or [])[:200] if isinstance(m, dict) and isinstance(m.get("t"), (int, float))]
    if "notes" in body:  # your own research: links and pasted text
        body["notes"] = [{k: str(n.get(k) or "")[:6000 if k == "text" else 500] for k in ("title", "url", "text")}
                         for n in (body["notes"] or [])[:8] if isinstance(n, dict)]
    for k in EDITABLE:
        if k in body:
            p[k] = body[k]
    if p.get("script"):
        p["script"] = script_agent.normalise_edit(p["script"], p["sources"])
    for s in p.get("scenes", []):
        s["duration"] = round(max(0.5, float(s["duration"])), 3)
    store.save(p)
    if p.get("scenes") and ("scenes" in body or "audio" in body or "tracks" in body):
        try:  # so the preview plays exactly the sound the export will have
            timeline.render_audio(p)
            store.save(p)
        except (RuntimeError, OSError, ValueError) as e:
            logs.warn(f"Sound mix skipped: {e}")
    return get_project(pid)


@app.post("/api/topics")
def topics(body: dict):
    theme = str(body.get("theme", ""))
    return jobs.submit("topics", None, lambda rep: script_agent.suggest_topics(theme, rep, str(body.get("language", ""))))


@app.post("/api/projects/{pid}/script")
def make_script(pid: str):
    store.load(pid)
    return jobs.submit("script", pid, lambda rep: script_agent.write(pid, rep))


PROVIDERS = ("library", "pexels", "youtube_cc", "youtube")


@app.post("/api/projects/{pid}/ai-edit")
def edit_with_ai(pid: str, body: dict):
    store.load(pid)
    instruction = str(body.get("instruction") or "").strip()
    scene = str(body.get("scene") or "")
    if not instruction or not scene:
        raise HTTPException(400, "Say what to change, and in which scene.")
    overlays = body.get("overlays") if isinstance(body.get("overlays"), list) else None
    target = str(body.get("overlay") or "") or None
    return jobs.submit("ai-edit", pid, lambda rep: ai_edit.run(pid, scene, instruction, overlays, target, rep))


@app.post("/api/projects/{pid}/graphic")
def design_graphic(pid: str, body: dict):
    """The AI designs a moving graphic from a description (or redesigns the one given)."""
    store.load(pid)
    prompt = str(body.get("prompt") or "").strip()
    if not prompt:
        raise HTTPException(400, "Say what the graphic should show.")
    context = str(body.get("context") or "")[:600]
    current = body.get("current") if isinstance(body.get("current"), dict) else None
    return jobs.submit("graphic", pid, lambda rep: motionspec.make(prompt, context, current, rep))


@app.get("/api/skills")
def list_skills():
    return skills.view()


@app.post("/api/projects/{pid}/build")
def build(pid: str, body: dict = None):
    store.load(pid)
    body = body or {}
    providers = [x for x in body.get("providers") or [] if x in PROVIDERS] or None
    return jobs.submit("build", pid, lambda rep: timeline.build(
        pid, rep, body.get("footage", True), bool(body.get("redirect")), providers))


@app.get("/api/projects/{pid}/renders")
def renders(pid: str):
    """Every finished video or end frame of this reel, newest first, so the Export page still lists them after a reload."""
    store.load(pid)
    out = store.pdir(pid) / "out"
    rows = []
    for f in sorted(out.glob("reel-*"), key=lambda x: -x.stat().st_mtime) if out.is_dir() else []:
        if f.suffix.lower() in (".mp4", ".png") and ".master" not in f.name:
            st = f.stat()
            rows.append({"file": f"out/{f.name}", "name": f.name, "bytes": st.st_size, "at": st.st_mtime})
    return {"folder": str(out), "files": rows}


@app.post("/api/projects/{pid}/captions-hinglish")
def captions_hinglish(pid: str):
    store.load(pid)
    return jobs.submit("captions", pid, lambda rep: script_agent.convert_captions(pid, rep))


@app.post("/api/projects/{pid}/voice-fx")
def voice_fx(pid: str):
    store.load(pid)
    return jobs.submit("voicefx", pid, lambda rep: timeline.apply_voice_fx(pid, rep))


@app.post("/api/projects/{pid}/cut-words")
def cut_words(pid: str, body: dict):
    store.load(pid)
    try:
        sid, a, b = str(body["scene"]), int(body["first"]), int(body["last"])
    except (KeyError, TypeError, ValueError):
        raise HTTPException(400, "scene, first and last are needed")
    return jobs.submit("cutwords", pid, lambda rep: timeline.cut_words(pid, sid, a, b, rep))


@app.post("/api/projects/{pid}/format")
def set_format(pid: str, body: dict):
    """Change the video size, then cut the footage again to fit it."""
    p = store.load(pid)
    fmt = str(body.get("format", ""))
    if fmt not in store.FORMATS:
        raise HTTPException(400, "unknown video size")
    p["format"] = fmt
    store.save(p)
    return jobs.submit("refit", pid, lambda rep: footage.refit(pid, rep))


@app.post("/api/projects/{pid}/render")
def do_render(pid: str, body: dict = None):
    store.load(pid)
    opts = body or {}
    if opts.get("format", "") not in ("", "vertical", "square", *store.FORMATS) or opts.get("kind", "video") not in ("video", "still"):
        raise HTTPException(400, "bad render options")
    return jobs.submit("render", pid, lambda rep: render.run(pid, opts, rep))


@app.get("/api/jobs")
def job_list():
    return jobs.listing()


@app.get("/api/jobs/{jid}")
def job(jid: str):
    return jobs.view(jobs.JOBS[jid])


@app.post("/api/jobs/{jid}/cancel")
def job_cancel(jid: str):
    return jobs.cancel(jid)


@app.get("/api/logs")
def log_lines(lines: int = 300):
    return {"lines": logs.tail(max(10, min(2000, lines))), "file": str(logs.FILE)}


@app.get("/api/logs/download")
def log_file():
    if not logs.FILE.is_file():
        raise HTTPException(404)
    return FileResponse(logs.FILE, filename="openexplainer.log", media_type="text/plain")


# ---- the AI service
@app.get("/api/models")
def models(provider: str = ""):
    if provider not in ("", "nvidia", "google", "ollama"):
        raise HTTPException(400, "unknown provider")
    return llm.list_models(provider or None)


@app.post("/api/llm/test")
def llm_test():
    return jobs.submit("test", None, lambda rep: llm.test_connection())


@app.get("/api/readiness")
def ready():
    return readiness.check()


# ---- your own skills
@app.post("/api/skills")
def add_skill(body: dict):
    return skills.add(body.get("name"), body.get("description"), body.get("stages"), body.get("body"))


@app.get("/api/skills/examples")
def skill_examples():
    return skills.examples()


@app.post("/api/skills/examples")
def install_skill_examples(body: dict):
    return skills.install_examples(body.get("names") or None, bool(body.get("overwrite")))


@app.get("/api/skills/{name}")
def get_skill(name: str):
    return skills.get(name)


@app.delete("/api/skills/{name}")
def delete_skill(name: str):
    return skills.remove(name)


# ---- your own voiceover
@app.post("/api/projects/{pid}/recording")
def add_recording(pid: str, beat: str = "", source: str = "upload", file: UploadFile = File(...)):
    """With `beat`, one scene's take. Without, a reading of the whole script, split at the pauses."""
    store.load(pid)
    ext = Path(file.filename or "").suffix.lower()
    if ext not in recordings.EXT:
        raise HTTPException(400, "use wav, mp3, m4a, ogg, flac or a browser recording")
    data = file.file.read(recordings.MAX_BYTES + 1)
    if len(data) > recordings.MAX_BYTES:
        raise HTTPException(400, "the file is over 60 MB")
    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / ("take" + ext)
        src.write_bytes(data)
        result = recordings.save_take(pid, beat, src, "mic" if source == "mic" else "upload") if beat \
            else recordings.split(pid, src)
    return {"result": result, "project": get_project(pid)}


@app.delete("/api/projects/{pid}/recording")
def delete_recording(pid: str, beat: str = ""):
    recordings.remove(pid, beat)
    return get_project(pid)


@app.get("/api/footage")
def find_footage(q: str, provider: str = "pexels"):
    if provider not in PROVIDERS:
        raise HTTPException(400, "unknown provider")
    if provider == "pexels" and not env("PEXELS_API_KEY"):
        raise RuntimeError("Add a Pexels key in Settings to search Pexels.")
    if provider == "library" and not env("MEDIA_LIBRARY"):
        raise RuntimeError("Set MEDIA_LIBRARY in .env to a folder of your own clips.")
    hits = footage.search(q, [provider])
    return footage.rank(hits, q, q, use_vision=False)


@app.post("/api/projects/{pid}/footage")
def use_footage(pid: str, body: dict):
    """Chop one shot of the wanted length out of a search result or a link."""
    store.load(pid)
    item = dict(body.get("item") or {})
    if item.get("provider") not in PROVIDERS:
        raise HTTPException(400, "unknown provider")
    if item["provider"] != "library" and not research._public(str(item.get("url", ""))):
        raise HTTPException(400, "need a public http(s) link")
    if item["provider"] == "youtube":
        item["license"] = "unverified - make sure you may use it"
    seconds = max(1.0, min(30.0, float(body.get("seconds", 5))))
    start = body.get("start")
    start = None if start in (None, "") else max(0.0, float(start))
    if start is not None and item["provider"] in ("youtube", "youtube_cc"):
        item["start"], start = start, 0.0  # download that section, then cut from its beginning
    return jobs.submit("footage", pid, lambda rep: footage.make_shot(
        pid, item, seconds, str(body.get("sentence", "")), str(body.get("query", "")), start))


@app.post("/api/projects/{pid}/refind")
def refind(pid: str, body: dict):
    """Let the footage director try again for one scene."""
    p = store.load(pid)
    scene = next((s for s in p["scenes"] if s["id"] == body.get("scene")), None)
    if not scene:
        raise HTTPException(404, "no such scene")
    beat = next(b for b in p["script"]["beats"] if b["id"] == scene["id"])
    query = str(body.get("query", "")).strip()
    queries = [query] if query else (p.get("direction", {}).get(scene["id"], {}).get("shots") or [beat.get("footage") or p["topic"]])
    want = {"id": scene["id"], "seconds": scene["duration"], "words": scene["words"], "sentence": beat["show"], "queries": queries}
    providers = [x for x in body.get("providers") or [] if x in PROVIDERS] or None
    return jobs.submit("refind", pid, lambda rep: footage.direct(pid, [want], providers, rep)[scene["id"]])


@app.post("/api/projects/{pid}/upload")
def upload(pid: str, role: str = "", file: UploadFile = File(...)):
    d = store.pdir(pid)
    store.load(pid)
    name = Path(file.filename or "upload").name
    ext = Path(name).suffix.lower()
    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / ("in" + ext)
        with open(src, "wb") as f:
            shutil.copyfileobj(file.file, f)
        if ext in (".mp3", ".wav", ".m4a"):
            (d / "audio").mkdir(exist_ok=True)
            tag = hashlib.sha1(src.read_bytes()).hexdigest()[:10]
            kept = ("fx-" if role == "sfx" else "music-") + tag + ext
            shutil.copy(src, d / "audio" / kept)
            return {"kind": "audio", "src": "audio/" + kept, "name": name[:60]}
        return footage.ingest(pid, src, name)


@app.get("/media/{pid}/{path:path}")
def media_file(pid: str, path: str):
    base = store.pdir(pid).resolve()
    f = (base / path).resolve()
    if base not in f.parents or not f.is_file() or f.suffix == ".json":
        raise HTTPException(404)
    # an uploaded SVG opened directly must not be able to run script on this origin
    headers = {"Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'"} \
        if f.suffix.lower() == ".svg" else None
    return FileResponse(f, headers=headers)


@app.get("/previews/{name}")
def preview_file(name: str):
    if not re.fullmatch(r"[a-f0-9]{12}\.wav", name) or not (voices.PREVIEWS / name).is_file():
        raise HTTPException(404)
    return FileResponse(voices.PREVIEWS / name)


# ---- make draft -> review -> approve
@app.post("/api/projects/{pid}/draft")
def draft(pid: str, body: dict = None):
    """One button: write the script if there is none, then voice, graphics and footage."""
    store.load(pid)
    body = body or {}
    providers = [x for x in body.get("providers") or [] if x in PROVIDERS] or None

    def work(report):
        if body.get("rewrite") or not store.load(pid).get("script"):
            script_agent.write(pid, lambda m, f=None: report(m, None if f is None else f * 0.4))
        p = store.load(pid)
        p["status"], p["approved"] = "draft", {}
        store.save(p)
        return timeline.build(pid, lambda m, f=None: report(m, None if f is None else 0.4 + f * 0.6), True, False, providers)

    return jobs.submit("draft", pid, work)


@app.post("/api/projects/{pid}/approve")
def approve(pid: str, body: dict):
    p = store.load(pid)
    beats = {b["id"]: b for b in (p.get("script") or {}).get("beats", [])}
    wanted, value = body.get("scene", "all"), bool(body.get("value", True))
    marks = p.get("approved") or {}
    for s in p.get("scenes", []):
        if wanted in ("all", s["id"]):
            if value:
                marks[s["id"]] = render.signature(s, beats.get(s["id"]))
            else:
                marks.pop(s["id"], None)
    p["approved"] = marks
    done = p.get("scenes") and len(render.approved_scenes(p)) == len(p["scenes"])
    p["status"] = "approved" if done else "draft"
    store.save(p)
    return get_project(pid)


@app.post("/api/projects/{pid}/hook")
def hook(pid: str, body: dict):
    script_agent.use_hook(pid, int(body.get("index", -1)))
    return get_project(pid)


@app.post("/api/trends")
def find_trends(body: dict):
    theme = str(body.get("theme", ""))[:120]
    return jobs.submit("trends", None, lambda rep: trends.research_trends(theme, rep, str(body.get("language", ""))))


# ---- source seeking and re-cutting
@app.post("/api/projects/{pid}/source")
def source_view(pid: str, body: dict):
    store.load(pid)
    return footage.source_view(pid, str(body.get("source", "")))


@app.post("/api/projects/{pid}/recut")
def recut(pid: str, body: dict):
    store.load(pid)
    source = str(body.get("source", ""))
    footage.timeline_path(pid, source)
    start, seconds = max(0.0, float(body.get("start", 0))), max(0.4, min(60.0, float(body.get("seconds", 4))))
    x = body.get("x")
    return jobs.submit("recut", pid, lambda rep: footage.recut(pid, source, start, seconds, None if x is None else float(x)))


# ---- sound library
def _pack(pack):
    return pack if pack in sfxkit.PACKS else "basic"


@app.get("/api/sfx")
def sfx_library(pack: str = "launch"):
    return {"cues": sfxkit.library(_pack(pack)), "earshot": bool(sfxkit.command()),
            "cardSound": timeline.CARD_SOUND, "counts": sorted(timeline.COUNTS), "lists": sorted(timeline.LISTS)}


@app.get("/api/sfx/take")
def sfx_take(cue: str, pack: str = "launch", take: int = 0):
    if cue not in sfxkit.CUES:
        raise HTTPException(404)
    sig, _, level = sfxkit.sample(_pack(pack), cue, max(0, take))
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
        name = Path(f.name)
    write_wav(name, sig * min(1.0, level))
    data = name.read_bytes()
    name.unlink(missing_ok=True)
    return Response(data, media_type="audio/wav")


# ---- brand assets
@app.post("/api/projects/{pid}/logo")
def logo(pid: str, kind: str = "logo", file: UploadFile = File(...)):
    store.load(pid)
    ext = Path(file.filename or "").suffix.lower()
    if kind not in ("logo", "wordmark", "corner") or ext not in (".png", ".jpg", ".jpeg", ".webp", ".svg"):
        raise HTTPException(400, "use a png, jpg, webp or svg file")
    data = file.file.read(3_000_001)
    if len(data) > 3_000_000:
        raise HTTPException(400, "logo must be under 3 MB")
    d = store.pdir(pid) / "assets"
    d.mkdir(exist_ok=True)
    name = f"{kind}-{hashlib.sha1(data).hexdigest()[:10]}{ext}"
    (d / name).write_bytes(data)
    return {"src": f"assets/{name}"}


@app.post("/api/projects/{pid}/brand-default")
def brand_default(pid: str):
    return store.save_default_brand(pid)


# ---- your channel (stored in placeholders/)
@app.get("/api/brand")
def get_brand():
    return brandkit.view()


@app.put("/api/brand")
def put_brand(body: dict):
    return brandkit.save(body)


@app.post("/api/brand/logo")
def put_brand_logo(kind: str = "logo", file: UploadFile = File(...)):
    return brandkit.upload(kind, file.filename, file.file.read(brandkit.MAX + 1))


@app.delete("/api/brand/logo/{kind}")
def del_brand_logo(kind: str):
    return brandkit.remove(kind)


@app.get("/api/brand/logo/{kind}")
def show_brand_logo(kind: str):
    f = brandkit.asset(kind) if kind in brandkit.KINDS else None
    if not f:
        raise HTTPException(404, "no such picture")
    return FileResponse(f, headers={"Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'"})


# ---- settings
@app.get("/api/settings")
def get_settings():
    return settings.view()


@app.put("/api/settings")
def put_settings(body: dict, request: Request):
    return settings.update(body, from_app=request.headers.get("x-openexplainer") == "1")


@app.post("/api/settings/check")
def check_setting(body: dict):
    return settings.check(str(body.get("key", "")))


# ---- voices
@app.get("/api/voices")
def list_voices():
    return voices.catalogue()


@app.post("/api/voices/preview")
def voice_preview(body: dict):
    engine, voice = str(body.get("engine", "")), str(body.get("voice", ""))[:200]
    line = str(body.get("text", ""))[:300]
    return jobs.submit("preview", None, lambda rep: voices.preview(engine, voice, line, rep))


@app.post("/api/voices/design")
def voice_design(body: dict):
    description, line = str(body.get("description", "")), str(body.get("text", ""))
    return jobs.submit("design", None, lambda rep: voices.design(description, line, 3, rep))


@app.post("/api/voices/keep")
def voice_keep(body: dict):
    return voices.keep_take(body.get("name"), body.get("file"), body.get("transcript", ""), body.get("description", ""))


@app.post("/api/voices/upload")
def voice_upload(name: str, consent: bool = False, transcript: str = "", file: UploadFile = File(...)):
    if not consent:
        raise HTTPException(400, "confirm this is your own voice, or that you have the speaker's written permission")
    ext = Path(file.filename or "").suffix.lower()
    if ext not in (".wav", ".mp3", ".m4a", ".flac", ".ogg"):
        raise HTTPException(400, "use wav, mp3, m4a, flac or ogg")
    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / ("ref" + ext)
        src.write_bytes(file.file.read(30_000_000))
        return voices.save(name, src, transcript, "", "your recording")


@app.post("/api/voices/eleven")
def eleven_add(body: dict):
    return voices.eleven_add(body.get("id"), body.get("name", ""))


@app.delete("/api/voices/eleven/{vid}")
def eleven_remove(vid: str):
    return voices.eleven_remove(vid)


@app.delete("/api/voices/{vid}")
def voice_delete(vid: str):
    voices.delete(vid)
    return {"ok": True}


@app.post("/api/voices/refresh")
def voice_refresh(body: dict):
    engine = str(body.get("engine", ""))
    return jobs.submit("voices", None, lambda rep: voices.refresh(engine, rep))


@app.post("/api/voices/status")
def voice_status(body: dict):
    return voices.status(str(body.get("engine", "")))


@app.post("/api/voices/setup")
def voice_setup(body: dict):
    engine = str(body.get("engine", ""))
    return jobs.submit("setup", None, lambda rep: voices.setup(engine, rep))


@app.post("/api/voices/download")
def voice_download(body: dict):
    engine = str(body.get("engine", ""))
    return jobs.submit("download", None, lambda rep: voices.download(engine, rep))


dist = ROOT / "studio" / "dist"
if dist.exists():
    app.mount("/", StaticFiles(directory=dist, html=True), name="ui")

if __name__ == "__main__":
    import uvicorn
    logs.info(f"OpenExplainer: http://127.0.0.1:{PORT}  (log file: {logs.FILE})")
    uvicorn.run(app, host="127.0.0.1", port=PORT, access_log=False)  # the app polls every second
