"""One place that records what the app is doing and how long each part takes.

Everything goes to the console, to data/logs/openexplainer.log, and (inside a job) to the job's
own list of steps, which the Activity panel in the app shows live. Keys are never written."""
import logging, sys, threading, time
from contextlib import contextmanager
from logging.handlers import RotatingFileHandler
from . import config

DIR = config.DATA / "logs"
FILE = DIR / "openexplainer.log"
DIR.mkdir(parents=True, exist_ok=True)

log = logging.getLogger("openexplainer")
if not log.handlers:
    log.setLevel(logging.DEBUG if config.env("LOG_LEVEL").lower() == "debug" else logging.INFO)
    fmt = logging.Formatter("%(asctime)s %(levelname)-7s %(message)s", "%Y-%m-%d %H:%M:%S")
    for handler in (RotatingFileHandler(FILE, maxBytes=2_000_000, backupCount=3, encoding="utf-8"),
                    logging.StreamHandler(sys.stdout)):
        handler.setFormatter(fmt)
        log.addHandler(handler)
    log.propagate = False

_here = threading.local()
MAX_LINES = 400
# the kinds of work a job's time is split into
KINDS = {"llm": "AI writing", "vision": "AI looking at footage", "search": "Web search", "page": "Reading pages",
         "voice": "Voice", "align": "Caption timing", "footage": "Footage download and cutting",
         "audio": "Sound mix", "render": "Video render", "other": "Other"}


class Cancelled(BaseException):
    """Not an Exception on purpose: the many "carry on if this part fails" handlers must not swallow it."""


class Problem(RuntimeError):
    """An error written for the person using the app: what happened and what to do."""

    def __init__(self, message, hint="", detail=""):
        super().__init__(message)
        self.hint, self.detail = hint, detail


def redact(text):
    out = str(text)
    for name in ("NVIDIA_API_KEY", "GOOGLE_API_KEY", "GEMINI_API_KEY", "PEXELS_API_KEY", "OLLAMA_API_KEY", "ELEVENLABS_API_KEY", "HF_TOKEN"):
        value = config.env(name)
        if len(value) >= 6:
            out = out.replace(value, f"<{name}>")
    return out


def bind(job):
    _here.job = job


def job():
    return getattr(_here, "job", None)


def check_cancel():
    j = job()
    if j and j.get("cancel"):
        raise Cancelled("Stopped by you.")


def _keep(level, message):
    j = job()
    if j is None:
        return
    j["log"].append({"t": round(time.time() - j["started"], 1), "level": level, "text": message[:600]})
    del j["log"][:-MAX_LINES]


def _write(level, name, message):
    message = redact(message)
    j = job()
    log.log(level, (f"[{j['kind']} {j['id']}] " if j else "") + message)
    _keep(name, message)


def info(message):
    _write(logging.INFO, "info", message)


def warn(message):
    _write(logging.WARNING, "warn", message)
    j = job()
    if j is not None:
        text = redact(message)[:300]
        if text not in j["warnings"]:
            j["warnings"].append(text)


def error(message, detail=""):
    _write(logging.ERROR, "error", message)
    if detail:
        log.error(redact(detail))


def debug(message):
    log.debug(redact(message))


def live(message):
    """What the current step is doing right now (shown, not logged)."""
    j = job()
    if j and j["steps"]:
        for s in reversed(j["steps"]):
            if s["status"] == "running":
                s["live"] = redact(message)[:200]
                return


@contextmanager
def step(kind, title, **detail):
    """Time one piece of work.  with step("llm", "Writing hooks") as s: s["detail"] = "..." """
    check_cancel()
    j = job()
    stack = getattr(_here, "stack", None)
    if stack is None:
        stack = _here.stack = []
    s = {"kind": kind, "title": title, "status": "running", "seconds": 0.0, "live": "", "inner": 0.0,
         "detail": ", ".join(f"{k} {v}" for k, v in detail.items()), "start": time.time()}
    if j is not None:
        s["at"] = round(s["start"] - j["started"], 1)
        j["steps"].append(s)
        del j["steps"][:-MAX_LINES]
    info(f"> {title}" + (f" ({s['detail']})" if s["detail"] else ""))
    stack.append(s)
    try:
        yield s
        s["status"] = "done" if s["status"] == "running" else s["status"]
    except Cancelled:
        s["status"] = "stopped"
        raise
    except BaseException as e:
        s["status"] = "failed"
        s["detail"] = redact(str(e))[:300]
        raise
    finally:
        stack.pop()
        s["seconds"] = round(time.time() - s["start"], 1)
        if stack:
            stack[-1]["inner"] += s["seconds"]
        s["live"] = ""
        word = {"done": "done", "failed": "FAILED", "stopped": "stopped", "skipped": "skipped"}[s["status"]]
        extra = f" - {s['detail']}" if s["detail"] else ""
        _write(logging.WARNING if s["status"] == "failed" else logging.INFO,
               "warn" if s["status"] == "failed" else "info", f"< {title}: {word} in {s['seconds']}s{extra}")


def totals(steps, now=None):
    """Seconds per kind of work, longest first."""
    out = {}
    for s in steps:
        seconds = s["seconds"] if s["status"] != "running" else (now or time.time()) - s["start"]
        seconds = max(0.0, seconds - s.get("inner", 0))  # time inside a smaller step is counted there
        label = KINDS.get(s["kind"], KINDS["other"])
        out[label] = out.get(label, 0) + seconds
    return [{"label": k, "seconds": round(v, 1)} for k, v in sorted(out.items(), key=lambda x: -x[1])]


def tail(lines=300):
    try:
        with open(FILE, "rb") as f:
            f.seek(0, 2)
            f.seek(max(0, f.tell() - 400_000))
            return f.read().decode("utf-8", "replace").splitlines()[-lines:]
    except OSError:
        return []
