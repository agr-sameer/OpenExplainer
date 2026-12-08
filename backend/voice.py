"""Voice per beat: only changed beats are re-voiced, silence is trimmed, slow voices are re-paced."""
import hashlib, json, subprocess, wave
from pathlib import Path
import numpy as np
from . import align, langs, logs, recordings, store, text, voices
from .config import env

SR = 48000
PAD = 0.15
TARGET_WPS = 2.45


def duration(path) -> float:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of",
                        "default=nw=1:nk=1", str(path)], capture_output=True, text=True, check=True)
    return float(r.stdout.strip())


def decode(path, sr=SR) -> np.ndarray:
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-f", "s16le", "-ac", "1", "-ar", str(sr), "-"],
                       capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.int16).astype(np.float32) / 32768


def write_wav(path, x, sr=SR, channels=1):
    with wave.open(str(path), "wb") as w:
        w.setnchannels(channels)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes())


def trim(src, dst):
    """Cut leading silence and leave PAD seconds after the last sound."""
    x = decode(src)
    loud = np.flatnonzero(np.abs(x) > max(0.006, 0.02 * float(np.max(np.abs(x)) or 1)))
    if len(loud):
        x = x[max(0, loud[0] - int(0.02 * SR)): min(len(x), loud[-1] + int(PAD * SR))]
    write_wav(dst, x)


def _speak(d: Path, v: dict, speed: float, texts: list, report, lang=None):
    """Returns one trimmed wav per text, from cache where possible."""
    engine, files, todo = v["engine"], [], []
    for t in texts:
        key = [engine, v.get("name"), speed, v.get("style", ""), t, env("XTTS_SPEAKER_WAV"), env("XTTS_SPEAKER")] + ([lang] if lang == "english" else [])
        h = hashlib.sha1(json.dumps(key, ensure_ascii=False).encode()).hexdigest()[:12]
        out = d / "audio" / f"{h}.wav"
        files.append(out)
        raw = d / "audio" / f"{h}.raw.wav"
        if not out.exists() and not any(x["out"] == str(raw) for x in todo):
            todo.append({"text": t, "out": str(raw)})
    if len(texts) - len(todo):
        logs.info(f"Voice: {len(texts) - len(todo)} of {len(texts)} lines already made, reusing them")
    if todo:
        report(f"Generating voice for {len(todo)} beats with {engine}", 0.1)
        with logs.step("voice", f"Voice: {len(todo)} line(s) with {engine}", cached=len(texts) - len(todo)):
            voices.run(voices.job_for(engine, v.get("name"), speed, todo, v.get("style", ""), lang), report)
        for it in todo:
            raw = Path(it["out"])
            done = raw.with_name(raw.name.replace(".raw.wav", ".wav"))
            trim(raw, done)
            raw.unlink()
            if engine in ("svara", "voxcpm"):  # no speed control of their own
                voices.atempo(done, speed)
    return files


def synth(pid: str, report=lambda *a: None):
    """{beat id: {file, duration, words}}. Your own takes are used where you have them."""
    p = store.load(pid)
    if not p.get("script"):
        raise RuntimeError("Write a script first.")
    v = p["voice"]
    d = store.pdir(pid)
    (d / "audio").mkdir(exist_ok=True)
    beats = p["script"]["beats"]
    mine = recordings.current(p)
    todo = [b for b in beats if b["id"] not in mine]
    if todo and v["engine"] == "own":
        numbers = ", ".join(str(i + 1) for i, b in enumerate(beats) if b["id"] not in mine)
        raise logs.Problem(f"Your voiceover is missing for scene {numbers}.",
                           "Record or upload those lines in the Voice step, or choose an AI voice to fill the gaps.")
    if mine:
        logs.info(f"Your own voice for {len(mine)} of {len(beats)} scenes")
    shows = {b["id"]: text.for_screen(b["show"]) for b in beats}
    files = {bid: d / t["file"] for bid, t in mine.items()}
    if todo:
        lang = langs.key(p.get("language"))
        says = [text.for_voice(b["say"], lang) for b in todo]
        speed = float(v.get("speed", 1.15))
        if v.get("autoPace", True) and v["engine"] != "test":
            # The pace is worked out once per voice and remembered, so lines made earlier are reused
            # instead of being regenerated at a slightly different speed.
            memo = d / "audio" / "pace.json"
            pk = json.dumps([v["engine"], v.get("name"), speed, v.get("style", "")], ensure_ascii=False)
            try:
                known = json.loads(memo.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                known = {}
            if pk in known:
                speed = float(known[pk])
                logs.info(f"Reusing the remembered voice speed {speed}")
            else:
                first = _speak(d, v, speed, says[:1], report, lang)[0]
                wps = len(shows[todo[0]["id"]].split()) / max(0.5, duration(first))
                if wps < TARGET_WPS * 0.9 or wps > TARGET_WPS * 1.15:
                    speed = round(min(1.5, max(0.85, speed * TARGET_WPS / wps)), 2)
                    report(f"Voice ran at {wps:.1f} words/s, using speed {speed}")
                known[pk] = speed
                memo.write_text(json.dumps(known), encoding="utf-8")
        files.update({b["id"]: f for b, f in zip(todo, _speak(d, v, speed, says, report, lang))})
    out = {}
    real = bool(mine) or v["engine"] != "test"
    with logs.step("align", f"Timing captions for {len(beats)} scenes"):
        for i, b in enumerate(beats):
            f = files[b["id"]]
            dur = duration(f)
            report(f"Timing captions {i + 1}/{len(beats)}", 0.2 + 0.2 * i / len(beats))
            out[b["id"]] = {"file": f"audio/{f.name}", "duration": round(dur, 3),
                            "words": align.align(f, shows[b["id"]], dur, real and (v["engine"] != "test" or b["id"] in mine), langs.get(p.get("language"))["whisper"])}
    return out
