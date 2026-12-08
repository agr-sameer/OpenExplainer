import hashlib, json, os, shutil, subprocess
from . import deliver, facts, llm, logs, store, timeline
from .config import ROOT, PORT, env

STUDIO = ROOT / "studio"


def overlay_flags(p):
    """Numbers on screen (director or your edits) that are neither sourced nor checked by you."""
    beats = {b["id"]: b for b in (p.get("script") or {}).get("beats", [])}
    out = []
    for i, s in enumerate(p.get("scenes", [])):
        b = beats.get(s["id"])
        if not b:
            continue
        shown = " ".join(facts.shown_text(o["props"]) for o in s["overlays"] if o["type"] not in ("endCard", "cta", "welcome", "burst"))
        nums = set(facts.missing(shown, p["sources"], b.get("sources")))
        if b.get("verified"):  # you checked the sentence, so its numbers are fine on a card too
            nums -= set(facts.NUM.findall(b.get("show", ""))) | set(b.get("flags") or [])
        nums -= set(s.get("checkedNumbers") or [])
        if nums:
            out.append({"scene": s["id"], "index": i + 1, "numbers": sorted(nums)})
    return out


def unverified_footage(p):
    return [i + 1 for i, s in enumerate(p.get("scenes", []))
            if any(str(c.get("license", "")).startswith("unverified") for c in s.get("shots", []))]


def signature(scene, beat=None):
    """What you approved. Any change to the words, pictures, sound or graphics asks again."""
    extra = lambda d, keys: {k: d[k] for k in keys if k in d}
    key = [(beat or {}).get("show"), scene.get("chip"), scene.get("voice"),
           [[s.get("src"), s.get("at"), s.get("dur"), extra(s, ("offset", "speed", "scale", "x", "y", "rotate", "opacity", "fit", "move"))]
            for s in scene.get("shots", [])],
           [[o["type"], o["at"], o["dur"], o["props"], o.get("style") or {}] for o in scene.get("overlays", [])],
           [[x.get("cue"), x.get("at"), x.get("gain"), x.get("mute"), x.get("file")] for x in scene.get("sfx") or []],
           extra(scene, ("voiceGain", "voiceShift"))]
    return hashlib.sha1(json.dumps(key, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:12]


def approved_scenes(p):
    beats = {b["id"]: b for b in (p.get("script") or {}).get("beats", [])}
    marks = p.get("approved") or {}
    return [s["id"] for s in p.get("scenes", []) if marks.get(s["id"]) == signature(s, beats.get(s["id"]))]


def blockers(p):
    out = []
    if not p.get("scenes"):
        return ["Build the video first."]
    if p.get("status") == "draft":
        waiting = len(p["scenes"]) - len(approved_scenes(p))
        if waiting:
            out.append(f"{waiting} scene(s) of the draft still need your approval (Review step).")
    for i, b in enumerate(p["script"]["beats"]):
        if b.get("flags") and not b.get("verified"):
            out.append(f"Beat {i + 1}: check these numbers and tick 'verified': {', '.join(b['flags'])}")
        elif not b.get("sources") and not b.get("verified") and any(c.isdigit() for c in b["show"]):
            out.append(f"Beat {i + 1}: has numbers but no source.")
    out += [f"Scene {x['index']}: on-screen numbers not found in sources: {', '.join(x['numbers'])}"
            for x in overlay_flags(p)]
    built = {s["id"] for s in p["scenes"]}
    if built != {b["id"] for b in p["script"]["beats"]}:
        out.append("The script changed. Press 'Build video' again.")
    risky = unverified_footage(p)
    if risky and not p.get("rightsConfirmed"):
        out.append(f"Scene {', '.join(map(str, risky))} uses footage with unknown rights. Replace it, or tick 'I may use it'.")
    return out


def run(pid, opts, report=lambda *a: None):
    p = store.load(pid)
    problems = blockers(p)
    if problems:
        raise RuntimeError("\n".join(problems))
    llm.unload()
    timeline.render_audio(p)
    store.save(p)
    if opts.get("scenes"):  # cut-down: only the chosen scenes
        p["scenes"] = [s for s in p["scenes"] if s["id"] in opts["scenes"]]
        for scene in p["scenes"]:  # no welcome-era chrome assumptions: the cut keeps its own sound
            scene["transition"] = "cut"
        timeline.render_audio(p)  # music and effects timed to the shorter cut
    d = store.pdir(pid)
    (d / "out").mkdir(exist_ok=True)
    kind, fmt = opts.get("kind", "video"), opts.get("format", "")
    fmt = {"vertical": "9:16", "square": "1:1", "": p.get("format") or "9:16"}.get(fmt, fmt)
    if fmt not in store.FORMATS:
        raise RuntimeError("That video size is not supported.")
    p["format"] = fmt  # the render reads the size from the project
    n = len(list((d / "out").glob("reel-*"))) + 1
    out = d / "out" / f"reel-{n:02d}-{fmt.replace(':', 'x')}.{'png' if kind == 'still' else 'mp4'}"
    master = out if kind == "still" else out.with_name(out.stem + ".master.mp4")
    props = d / "out" / "props.json"
    props.write_text(json.dumps({"project": p, "mediaBase": f"http://127.0.0.1:{PORT}/media/{pid}/"},
                                ensure_ascii=False), encoding="utf-8")
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Node.js is not installed.")
    cmd = [node, "render.mjs", "--props", str(props), "--out", str(master), "--kind", kind, "--format", fmt]
    log = []
    with logs.step("render", f"Rendering the {kind}", format=fmt):
        _render(cmd, log, report)
    if kind == "still":
        return {"file": f"out/{out.name}"}
    with logs.step("audio", "Final loudness pass and checks"):
        checks = deliver.deliver(master, out, *store.FORMATS[fmt], report)
    master.unlink(missing_ok=True)
    return {"file": f"out/{out.name}", "qc": checks}


def _render(cmd, log, report):
    proc = subprocess.Popen(cmd, cwd=STUDIO, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                            encoding="utf-8", errors="replace", env={**os.environ, "RENDER_CONCURRENCY": env("RENDER_CONCURRENCY", "1")})
    try:
        for line in proc.stdout:
            logs.check_cancel()
            line = line.strip()
            if line.startswith("PROGRESS "):
                done = float(line.split()[1])
                logs.live(f"{done:.0%}")
                report("Rendering", done)
            elif line:
                log.append(line)
                report(line[:200])
        code = proc.wait()
    finally:
        if proc.poll() is None:
            proc.kill()
    if code:
        raise logs.Problem("The video render failed.", "The details show Node's last lines.", "\n".join(log[-25:]))
