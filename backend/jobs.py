"""A single worker thread: only one heavy task (LLM, TTS, whisper, render) at a time.
That is what keeps an 8 GB GPU / 16 GB RAM laptop from running out of memory."""
import queue, threading, time, traceback, uuid
from . import logs

JOBS = {}
_q: "queue.Queue" = queue.Queue()
KEEP = 40


def submit(kind, pid, fn):
    jid = uuid.uuid4().hex[:8]
    JOBS[jid] = {"id": jid, "kind": kind, "project": pid, "status": "queued", "message": "", "progress": 0.0,
                 "result": None, "created": time.time(), "started": 0.0, "finished": 0.0, "cancel": False,
                 "steps": [], "log": [], "warnings": [], "error": None}
    for old in sorted(JOBS.values(), key=lambda j: j["created"])[:-KEEP]:
        if old["status"] not in ("queued", "running"):
            JOBS.pop(old["id"], None)
    _q.put((jid, fn))
    return view(JOBS[jid])


def view(job, full=True):
    """What the browser sees, with the times filled in."""
    now = time.time()
    end = job["finished"] or now
    out = {k: v for k, v in job.items() if k not in ("steps", "log")}
    out["elapsed"] = round(end - job["started"], 1) if job["started"] else 0.0
    out["totals"] = logs.totals(job["steps"], end)
    if full:
        out["steps"] = [{**{k: v for k, v in s.items() if k != "start"},
                         "seconds": s["seconds"] if s["status"] != "running" else round(now - s["start"], 1)}
                        for s in list(job["steps"])]
        out["log"] = list(job["log"])
    return out


def listing():
    return [view(j, False) for j in sorted(list(JOBS.values()), key=lambda j: -j["created"])]


def cancel(jid):
    job = JOBS[jid]
    if job["status"] == "queued":
        job.update(status="stopped", message="Stopped by you.")
    elif job["status"] == "running":
        job["cancel"] = True
        job["message"] = "Stopping..."
    return view(job)


def _run(job, fn):
    job.update(status="running", started=time.time())
    logs.bind(job)

    def report(message, progress=None):
        logs.check_cancel()
        if message != job["message"]:
            logs.info(message)
        job["message"] = logs.redact(message)
        if progress is not None:
            job["progress"] = progress

    logs.info(f"Job started: {job['kind']}" + (f" (project {job['project']})" if job["project"] else ""))
    status, message = "done", job["message"]
    try:
        job["result"] = fn(report)
        job["progress"] = 1.0
    except logs.Cancelled:
        status, message = "stopped", "Stopped by you."
    except Exception as e:
        status, message = "error", logs.redact(e)[:2000]
        detail = logs.redact(traceback.format_exc())
        job["error"] = {"message": message, "hint": getattr(e, "hint", ""),
                        "detail": logs.redact(getattr(e, "detail", "") or detail)[-4000:]}
        logs.error(f"Job failed: {message}", detail)
    job["finished"] = time.time()
    split = ", ".join(f"{t['label']} {t['seconds']}s" for t in logs.totals(job["steps"]))
    logs.info(f"Job {status} in {job['finished'] - job['started']:.1f}s" + (f". Time: {split}" if split else ""))
    logs.bind(None)
    job["message"] = message
    job["status"] = status  # last, so a poller never sees "done" with half the data


def _worker():
    while True:
        jid, fn = _q.get()
        job = JOBS.get(jid)
        if job and job["status"] == "queued":
            _run(job, fn)


threading.Thread(target=_worker, daemon=True).start()
