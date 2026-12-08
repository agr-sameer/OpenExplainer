"""Your own voiceover: one take per scene (recorded or uploaded), or one file for the whole script
that is split at your pauses. A take belongs to the exact line it was read from; edit the line and
the app asks for a new take instead of playing words that are no longer on screen."""
import hashlib, subprocess, tempfile
from pathlib import Path
import numpy as np
from . import align, logs, store, text
from .config import env

EXT = {".wav", ".mp3", ".m4a", ".mp4", ".aac", ".ogg", ".oga", ".opus", ".webm", ".flac"}
MAX_BYTES = 60_000_000


def line_hash(beat):
    return hashlib.sha1(text.for_voice(beat["say"]).encode()).hexdigest()[:10]


def current(p):
    """{beat id: take} for takes that still match their line."""
    takes, d = p.get("recordings") or {}, store.pdir(p["id"])
    out = {}
    for b in (p.get("script") or {}).get("beats", []):
        t = takes.get(b["id"])
        if t and t.get("line") == line_hash(b) and (d / t["file"]).is_file():
            out[b["id"]] = t
    return out


def status(p):
    takes, ok = p.get("recordings") or {}, current(p)
    return [{"beat": b["id"], "state": "ready" if b["id"] in ok else "changed" if b["id"] in takes else "missing",
             **({k: ok[b["id"]][k] for k in ("file", "duration", "source", "notes")} if b["id"] in ok else {})}
            for b in (p.get("script") or {}).get("beats", [])]


def _read(src):
    """Any audio the browser or a phone makes -> 48 kHz mono samples, rumble removed."""
    from .voice import SR
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(src), "-vn", "-af", "highpass=f=70", "-f", "s16le",
                        "-ac", "1", "-ar", str(SR), "-"], capture_output=True)
    if r.returncode or len(r.stdout) < SR // 2:
        raise logs.Problem("That file has no usable audio.", "Record again, or upload a WAV, MP3 or M4A.",
                           r.stderr.decode("utf-8", "replace")[-600:])
    return np.frombuffer(r.stdout, np.int16).astype(np.float32) / 32768


def _finish(d, x):
    """Trim the silence, even out the level, save. -> (relative file, seconds, notes)"""
    from .voice import PAD, SR, write_wav
    peak = float(np.max(np.abs(x))) if len(x) else 0.0
    if peak < 0.02:
        raise logs.Problem("The recording is silent or far too quiet.",
                           "Check which microphone the browser is using, and move closer to it.")
    notes = []
    if np.mean(np.abs(x) > 0.985) > 0.0005:
        notes.append("It distorts in places: record a little further from the microphone.")
    if peak < 0.08:
        notes.append("Very quiet take; background noise may be audible after raising it.")
    loud = np.flatnonzero(np.abs(x) > max(0.006, 0.04 * peak))
    x = x[max(0, loud[0] - int(0.05 * SR)): min(len(x), loud[-1] + int(PAD * SR))]
    speech = x[np.abs(x) > 0.04 * peak]
    rms = float(np.sqrt(np.mean(speech ** 2))) if len(speech) else peak
    x = x * min(0.14 / max(rms, 1e-4), 0.92 / peak)
    fade = min(len(x) // 2, int(0.01 * SR))
    x[:fade] *= np.linspace(0, 1, fade)
    x[-fade:] *= np.linspace(1, 0, fade)
    name = "audio/rec-" + hashlib.sha1(x.tobytes()).hexdigest()[:12] + ".wav"
    (d / "audio").mkdir(exist_ok=True)
    write_wav(d / name, x)
    return name, round(len(x) / SR, 3), notes


def _beats(p):
    beats = (p.get("script") or {}).get("beats")
    if not beats:
        raise logs.Problem("Write the script first.", "The recording is matched to its lines.")
    return beats


def save_take(pid, beat_id, src, source="upload"):
    p = store.load(pid)
    beat = next((b for b in _beats(p) if b["id"] == beat_id), None)
    if not beat:
        raise logs.Problem("That scene no longer exists.")
    name, seconds, notes = _finish(store.pdir(pid), _read(src))
    words = len(text.for_screen(beat["show"]).split())
    if words >= 6 and not 1.2 <= words / max(seconds, 0.1) <= 4.5:
        notes.append(f"{words} words in {seconds:.1f}s is unusual: check you read the whole line, and only it.")
    p = store.load(pid)
    p.setdefault("recordings", {})[beat_id] = {"file": name, "duration": seconds, "line": line_hash(beat),
                                               "source": source, "notes": notes}
    store.save(p)
    logs.info(f"Saved your take for {beat_id}: {seconds}s")
    return {"beat": beat_id, "duration": seconds, "notes": notes}


def cut_points(spans, weights):
    """Where to cut one long reading: the pauses that best match each line's share of the words.

    spans: [(start, end, length)] of speech. Returns len(weights) groups of span indexes."""
    n, m = len(weights), len(spans)
    if m < n:
        raise logs.Problem(f"Found only {m} separate phrases for {n} scenes.",
                           "Pause for about a second between scenes, or record scene by scene.")
    speech = np.cumsum([s[1] - s[0] for s in spans])
    total_words, total = float(sum(weights)), float(speech[-1])
    target = np.cumsum(weights)[:-1] / total_words  # share of speech before each cut
    gaps = [spans[i + 1][0] - spans[i][1] for i in range(m - 1)]
    inf = float("inf")
    cost = np.full((n, m), inf)
    back = np.zeros((n, m), int)
    for k in range(n - 1):  # cut k comes after span j
        for j in range(k, m - (n - 1 - k)):
            here = ((speech[j] / total - target[k]) * 10) ** 2 - min(gaps[j], 1.5)  # long pauses are likely cuts
            if k == 0:
                cost[k, j] = here
                continue
            i = k - 1 + int(np.argmin(cost[k - 1, k - 1:j]))
            cost[k, j], back[k, j] = cost[k - 1, i] + here, i
    cuts = []
    if n > 1:
        j = int(np.argmin(cost[n - 2]))
        for k in range(n - 2, -1, -1):
            cuts.append(j)
            j = int(back[k, j])
    cuts = sorted(cuts)
    edges = [-1, *cuts, m - 1]
    return [list(range(edges[i] + 1, edges[i + 1] + 1)) for i in range(n)]


def split(pid, src):
    """One reading of the whole script -> one take per scene."""
    from .voice import SR, write_wav
    p = store.load(pid)
    beats = _beats(p)
    with logs.step("voice", "Splitting your recording into scenes"):
        x = _read(src)
        with tempfile.TemporaryDirectory() as tmp:
            f = Path(tmp) / "all.wav"
            write_wav(f, x)
            spans = align._energy_spans(f)
        groups = cut_points(spans, [len(text.for_voice(b["say"]).split()) for b in beats])
        takes = {}
        for b, g in zip(beats, groups):
            a = max(0, int((spans[g[0]][0] - 0.08) * SR))
            z = min(len(x), int((spans[g[-1]][1] + 0.12) * SR))
            name, seconds, notes = _finish(store.pdir(pid), x[a:z].copy())
            words, expected = len(text.for_screen(b["show"]).split()), 2.45
            if words >= 6 and not 0.6 * expected <= words / max(seconds, 0.1) <= 1.7 * expected:
                notes = notes + ["The cut may be in the wrong place: listen to it."]
            takes[b["id"]] = {"file": name, "duration": seconds, "line": line_hash(b), "source": "split", "notes": notes}
    p = store.load(pid)
    p["recordings"] = takes
    store.save(p)
    return {"scenes": len(takes), "check": [i + 1 for i, b in enumerate(beats) if takes[b["id"]]["notes"]]}


def remove(pid, beat_id=""):
    p = store.load(pid)
    if beat_id:
        (p.get("recordings") or {}).pop(beat_id, None)
    else:
        p["recordings"] = {}
    store.save(p)
