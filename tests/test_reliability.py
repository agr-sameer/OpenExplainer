"""The failures users hit: a slow or erroring model service, dead search services, own voiceover.

Run:  python -m tests.test_reliability      (no internet, keys or models needed)"""
import json, os, tempfile, threading, time, wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

os.environ["OE_DATA"] = os.path.join(tempfile.mkdtemp(), "data")
os.environ["OE_PLACEHOLDERS"] = tempfile.mkdtemp()
os.environ["NVIDIA_API_KEY"] = "nvapi-secret-key-123456"
os.environ["LLM_PROVIDER"] = "nvidia"
os.environ["LLM_IDLE_TIMEOUT"] = "10"
os.environ.pop("OLLAMA_API_KEY", None)

PLAN, SEEN = [], []


class Fake(BaseHTTPRequestHandler):
    """A stand-in for NIM that fails the ways the real one does."""

    def log_message(self, *a):
        pass

    def _send(self, code, body, kind="application/json", headers=()):
        self.send_response(code)
        self.send_header("content-type", kind)
        for k, v in headers:
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body.encode())

    def do_GET(self):
        self._send(200, json.dumps({"data": [{"id": "meta/llama-3.2-11b-vision-instruct"}, {"id": "minimaxai/minimax-m3.1-flash"},
                                             {"id": "nvidia/nv-embedqa-e5-v5"}]}))

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["content-length"])))
        SEEN.append(body)
        step = PLAN.pop(0) if PLAN else "ok"
        if step == "day-quota":
            return self._send(429, '[{"error":{"message":"Quota exceeded: GenerateRequestsPerDayPerProjectPerModel"}}]')
        if step == "bad-key":
            return self._send(400, '[{"error":{"message":"API key not valid. Please pass a valid API key."}}]')
        if step == "ok":
            chunks = ['{"ok":', " true}"]
            out = "".join(f'data: {json.dumps({"choices": [{"delta": {"content": c}}]})}\n\n' for c in chunks)
            return self._send(200, out + 'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n', "text/event-stream")
        if step == "slow":
            self.send_response(200)
            self.send_header("content-type", "text/event-stream")
            self.end_headers()
            for _ in range(100):
                try:
                    self.wfile.write(b'data: {"choices":[{"delta":{"content":"x"}}]}\n\n')
                    self.wfile.flush()
                except OSError:
                    return
                time.sleep(0.2)
            return
        if step == "refuse-extras":
            return self._send(400, '{"error":"unknown field chat_template_kwargs"}')
        code = int(step)
        self._send(code, '{"detail":"nope"}', headers=[("retry-after", "1")])


server = ThreadingHTTPServer(("127.0.0.1", 0), Fake)
threading.Thread(target=server.serve_forever, daemon=True).start()
os.environ["NVIDIA_URL"] = f"http://127.0.0.1:{server.server_port}/v1"

from backend import checks, director, jobs, llm, logs, recordings, research, store, voice  # noqa: E402


def wait(job):
    while jobs.JOBS[job["id"]]["status"] in ("queued", "running"):
        time.sleep(0.05)
    return jobs.view(jobs.JOBS[job["id"]])


def expect(error, fn):
    try:
        fn()
    except error as e:
        return e
    raise AssertionError(f"expected {error.__name__}")


# ---- NIM
PLAN[:] = ["503", "429"]
assert llm.parse_json(llm.chat("s", "u")) == {"ok": True} and len(SEEN) == 3, "busy server is retried"
assert SEEN[-1]["stream"] and SEEN[-1]["chat_template_kwargs"]["enable_thinking"] is False
PLAN[:] = ["refuse-extras"]
SEEN.clear()
llm.chat("s", "u")
assert "chat_template_kwargs" not in SEEN[-1] and len(SEEN) == 2, "a model that refuses the switch still works"
for code, words in (("401", "API key"), ("404", "does not offer"), ("410", "does not offer")):
    PLAN[:] = [code]
    e = expect(logs.Problem, lambda: llm.chat("s", "u"))
    assert words in str(e) and e.hint and code in e.detail, (code, e)
models = {m["id"]: m for m in llm.list_models("nvidia")}
assert models["meta/llama-3.2-11b-vision-instruct"]["vision"] and not models["nvidia/nv-embedqa-e5-v5"]["chat"]
assert llm.test_connection()["ok"]

# ---- Google AI Studio uses the same connection, with its own switches and errors
os.environ.update(LLM_PROVIDER="google", GOOGLE_API_KEY="google-secret-key-987654", GOOGLE_URL=os.environ["NVIDIA_URL"])
SEEN.clear()
PLAN[:] = ["503"]
assert llm.test_connection()["provider"] == "google" and len(SEEN) == 2
assert SEEN[-1]["model"] == "gemini-3.8-flash" and SEEN[-1]["reasoning_effort"] == "low" and "chat_template_kwargs" not in SEEN[-1]
SEEN.clear()
PLAN[:] = ["day-quota"]
e = expect(logs.Problem, lambda: llm.chat("s", "u"))
assert "quota" in str(e) and len(SEEN) == 1, "a used-up daily quota is not retried"
SEEN.clear()
PLAN[:] = ["bad-key"]
e = expect(logs.Problem, lambda: llm.chat("s", "u"))
assert "API key" in str(e) and len(SEEN) == 1, e
PLAN[:] = ["refuse-extras"]
SEEN.clear()
llm.chat("s", "u")
assert "reasoning_effort" not in SEEN[-1] and len(SEEN) == 2
assert llm.vision_provider() == "google" and llm.vision_model() == "gemini-3.5-flash-lite"
assert "google-secret" not in logs.redact("key google-secret-key-987654")
assert llm._retry_delay({}, '{"retryDelay": "34s"}') == 34
listed = Fake.do_GET
Fake.do_GET = lambda self: self._send(200, json.dumps({"data": [{"id": "models/gemini-3.8-flash"}, {"id": "models/gemini-embedding-2"},
                                                            {"id": "models/gemini-3.8-flash-tts"}]}))
found = {m["id"]: m for m in llm.list_models("google")}
assert found["gemini-3.8-flash"]["chat"] and found["gemini-3.8-flash"]["vision"]
assert not found["gemini-embedding-2"]["chat"] and not found["gemini-3.8-flash-tts"]["chat"]
Fake.do_GET = listed
os.environ["LLM_PROVIDER"] = "nvidia"
llm._no_extras.clear()

# Stop works in the middle of a reply, and the job says where the time went
PLAN[:] = ["slow"]
job = jobs.submit("script", None, lambda rep: llm.chat_json("s", "u", label="Writing the script"))
time.sleep(1.5)
jobs.cancel(job["id"])
done = wait(job)
assert done["status"] == "stopped" and done["elapsed"] < 8, done
assert done["steps"][0]["title"] == "Writing the script" and done["totals"][0]["label"] == "AI writing"

PLAN[:] = ["500"] * 4
failed = wait(jobs.submit("trends", None, lambda rep: llm.chat_json("s", "key is " + os.environ["NVIDIA_API_KEY"])))
assert failed["status"] == "error" and "NVIDIA's servers" in failed["error"]["message"] and failed["error"]["hint"], failed["error"]
text = logs.FILE.read_text(encoding="utf-8")
assert os.environ["NVIDIA_API_KEY"] not in text + json.dumps(failed), "keys are never logged"

# ---- search: dead services are skipped, and rested instead of being waited for again
calls = []


def dead(q, n, news):
    calls.append("dead")
    raise RuntimeError("error sending request for url (https://www.mojeek.com/) > operation timed out")


def good(q, n, news):
    calls.append("good")
    return [{"title": "Fresh Basket story", "url": "https://example.com/freshbasket", "snippet": "Fresh Basket " * 30, "date": ""}]


research.PROVIDERS[:] = [("MCP", dead), ("ddgs", dead), ("Bing", good)]
research.page_text = lambda url, limit=6000: ""
assert research.search("freshbasket story")[0]["url"] and calls == ["dead", "dead", "good"]
calls.clear()
research.search("freshbasket revenue")
assert calls == ["good"], "services that timed out are not tried again straight away"
calls.clear()
research.search("freshbasket revenue")
assert not calls, "cached"
got = research.gather("Fresh Basket", "")
assert got[0]["id"] == "S1"
research.PROVIDERS[:] = [("MCP", dead)]
research._resting.clear()
e = expect(logs.Problem, lambda: research.search("anything else"))
assert "paste your own notes" in e.hint
mine = research.gather("Bookly", "", notes=[{"title": "", "url": "", "text": "Bookly began by selling books online in India."}])
assert len(mine) == 1 and mine[0]["yours"], "your notes work without any search"

# ---- 3D and particles are used where the story calls for them
beats = [{"id": f"b{i}", "show": s} for i, s in enumerate([
    "Ek idea, aaj $2B ki company.", "Do doston ne menu scan karke website banayi.", "Investors ne $60 million ka funding diya.",
    "Lekin phir lockdown aa gaya.", "Company 24 countries mein expand hui.", "Aur Fresh Basket unicorn ban gaya.", "Follow karo."])]
plan = director.accents(director.validate(None, beats, []), beats)
kinds = {v["type"] for r in plan.values() for v in r["visuals"]}
assert {"coins3d", "globe3d"} <= kinds, plan
assert plan["b3"]["backdrop"]["type"] == "tunnel3d" and plan["b5"]["accent"]["type"] == "burst", plan
off = director.accents(director.validate(None, beats, []), beats, "off")
assert not any(v["type"] in director.THREE_D for r in off.values() for v in r["visuals"]) and not any(r.get("backdrop") for r in off.values())

# ---- measurable script rules
bad = {"beats": [{"show": "Hello dosto aaj hum baat karenge ek bahut badi company ke baare mein jo sabko pata hai."},
                 {"show": "shabd " * 30}, {"show": "Share karo aur follow karo."}]}
assert {"greeting", "hook-long", "beat-long", "one-ask"} <= {c["id"] for c in checks.run(bad)}, checks.run(bad)

# ---- own voiceover
assert recordings.cut_points([(0, 1, 1), (1.2, 2, .8), (3.5, 5, 1.5), (6.5, 7, .5)], [4, 3, 1]) == [[0, 1], [2], [3]]
expect(logs.Problem, lambda: recordings.cut_points([(0, 1, 1)], [3, 3]))
p = store.create("Test")
p["script"] = {"beats": [{"id": "b1", "show": "Ek do teen", "say": "एक दो तीन"}, {"id": "b2", "show": "Chaar paanch", "say": "चार पाँच"}]}
p["voice"]["engine"] = "own"
store.save(p)
e = expect(logs.Problem, lambda: voice.synth(p["id"]))
assert "scene 1, 2" in str(e)


def tone(parts):
    import numpy as np
    path = tempfile.mktemp(".wav")
    x = np.concatenate([np.concatenate([0.3 * np.sin(np.arange(int(24000 * a)) * 0.07), np.zeros(int(24000 * b))]) for a, b in parts])
    voice.write_wav(path, x, 24000)
    return path


recordings.split(p["id"], tone([(1.4, 0.9), (1.0, 0.3)]))
out = voice.synth(p["id"])
assert [v["file"].startswith("audio/rec-") for v in out.values()] == [True, True] and out["b1"]["duration"] > out["b2"]["duration"]
assert [len(v["words"]) for v in out.values()] == [3, 2]
p = store.load(p["id"])
p["script"]["beats"][1]["say"] = "छह सात"
store.save(p)
assert [t["state"] for t in recordings.status(p)] == ["ready", "changed"]
e = expect(logs.Problem, lambda: recordings.save_take(p["id"], "b2", tone([(0, 2)])))
assert "silent" in str(e)
recordings.save_take(p["id"], "b2", tone([(1.2, 0.2)]))
assert [t["state"] for t in recordings.status(store.load(p["id"]))] == ["ready", "ready"]

server.shutdown()
print("reliability OK")
