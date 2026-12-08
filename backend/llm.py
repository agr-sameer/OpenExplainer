"""Writer model. Ollama (local), NVIDIA NIM or Google AI Studio (both online, OpenAI-compatible).

Both are read as a stream, so you can see the model working, stop it, and give up early on a
connection that has gone quiet instead of waiting ten minutes."""
import base64, json, re, time
import requests
from . import logs
from .config import env

NVIDIA_DEFAULT = "minimaxai/minimax-m3.1-flash"
GOOGLE_DEFAULT = "gemini-3.8-flash"
GOOGLE_VISION_DEFAULT = "gemini-3.5-flash-lite"  # many small calls: keep them off the writer's quota
NAMES = {"nvidia": "NVIDIA", "google": "Google AI Studio", "ollama": "Ollama"}
RETRY_ON = {429, 500, 502, 503, 504}
_no_extras = set()  # models that refused the "don't think out loud" switch


def provider():
    return env("LLM_PROVIDER", "ollama")


def model_name():
    if provider() == "nvidia":
        return env("NVIDIA_MODEL", NVIDIA_DEFAULT)
    if provider() == "google":
        return env("GOOGLE_MODEL", GOOGLE_DEFAULT)
    return env("OLLAMA_MODEL", "gemma4:latest")


def api_key(which):
    if which == "google":
        return env("GOOGLE_API_KEY") or env("GEMINI_API_KEY")
    return env("NVIDIA_API_KEY") if which == "nvidia" else ""


def _cloud_url(which):
    if which == "google":
        return env("GOOGLE_URL", "https://generativelanguage.googleapis.com/v1beta/openai").rstrip("/")
    return _nvidia_url()


def fast():
    return env("QUALITY", "full") == "fast"


def _nvidia_url():
    return env("NVIDIA_URL", "https://integrate.api.nvidia.com/v1")


def _ollama_url():
    return env("OLLAMA_URL", "http://127.0.0.1:11434")


def _seconds(name, default):
    try:
        return max(10.0, float(env(name, str(default))))
    except ValueError:
        return float(default)


def _retry_delay(headers, body):
    """Seconds the service asks us to wait: a header, or Google's "retryDelay": "34s"."""
    found = re.search(r'"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"', body or "")
    try:
        return float(headers.get("retry-after") or found.group(1))
    except (ValueError, TypeError, AttributeError):
        return None


def _daily_quota(body):
    return bool(re.search(r"per ?day", body or "", re.I))


def _google_problem(status, body, model):
    detail = f"HTTP {status}: {body[:800]}"
    low = body.lower()
    if "location is not supported" in low:
        return logs.Problem("Google AI Studio is not available from your location.", "Use Ollama or NVIDIA instead.", detail)
    if status in (401, 403) or (status == 400 and ("api key" in low or "api_key" in low)):
        return logs.Problem(f"Google refused the API key ({status}).",
                            "Create a key at aistudio.google.com, paste it in Settings, and press Test connection.", detail)
    if status == 404:
        return logs.Problem(f"Google does not offer the model '{model}' to this key (404).",
                            "Open Settings and pick a model from the list.", detail)
    if status == 429 and _daily_quota(body):
        return logs.Problem(f"Today's Google quota for '{model}' is used up (429).",
                            "Pick another Gemini model (each has its own quota), switch service, or wait for the daily reset.", detail)
    if status == 429:
        return logs.Problem(f"Google's rate limit for '{model}' was reached (429).",
                            "Wait a minute, or set Speed to Fast. Your limits are shown in AI Studio.", detail)
    if status >= 500:
        return logs.Problem(f"Google's servers could not run '{model}' ({status}).",
                            "This is on their side. Try again shortly, or pick another model in Settings.", detail)
    return logs.Problem(f"Google rejected the request ({status}) for '{model}'.",
                        "Pick another model in Settings. The full reply is in the details.", detail)


def _problem(status, body, model, which="nvidia"):
    if which == "google":
        return _google_problem(status, body, model)
    detail = f"HTTP {status}: {body[:800]}"
    if status in (401, 403):
        return logs.Problem(f"NVIDIA refused the API key ({status}).",
                            "Open Settings, paste the key again, and press Test connection. "
                            "Some models also need access to be enabled for your account.", detail)
    if status in (404, 410):
        return logs.Problem(f"NVIDIA does not offer the model '{model}' to this key ({status}).",
                            "Open Settings and pick a model from the list.", detail)
    if status == 429:
        return logs.Problem("NVIDIA's rate limit was reached (429).",
                            "Wait a minute and try again. Fast mode in Settings makes fewer requests.", detail)
    if status >= 500:
        return logs.Problem(f"NVIDIA's servers could not run '{model}' ({status}).",
                            "This is on their side. Try again shortly, or pick another model in Settings.", detail)
    return logs.Problem(f"NVIDIA rejected the request ({status}) for '{model}'.",
                        "Pick another model in Settings. The full reply is in the details.", detail)


def _wait(seconds, why):
    logs.warn(f"{why}. Trying again in {seconds}s")
    for _ in range(int(seconds * 4)):
        logs.check_cancel()
        time.sleep(0.25)


class _Meter:
    """Shows what is arriving from the model, and enforces the total time limit."""

    def __init__(self, model, total):
        self.model, self.total = model, total
        self.t0 = time.time()
        self.first = None
        self.shown = 0.0
        self.text, self.thought = [], 0

    def add(self, content="", thinking=""):
        logs.check_cancel()
        now = time.time()
        if (content or thinking) and self.first is None:
            self.first = now - self.t0
            logs.info(f"First words from {self.model} after {self.first:.1f}s")
        if content:
            self.text.append(content)
        self.thought += len(thinking)
        if now - self.shown > 1:
            self.shown = now
            n = sum(map(len, self.text))
            logs.live(f"{n:,} characters written" if n else f"model is thinking ({self.thought:,} characters)")
        if now - self.t0 > self.total:
            raise logs.Problem(f"'{self.model}' was still writing after {int(self.total)}s, so it was stopped.",
                               "Pick a faster model in Settings, turn on Fast mode, or raise LLM_TIMEOUT in .env.")

    def result(self):
        return "".join(self.text)


def _sse_stream(r, meter):
    """Reads server-sent events. Returns finish_reason."""
    if "text/event-stream" not in r.headers.get("content-type", ""):
        choice = r.json()["choices"][0]
        meter.add(choice["message"].get("content") or "", choice["message"].get("reasoning_content") or "")
        return choice.get("finish_reason")
    finish = None
    for line in r.iter_lines():
        if not line.startswith(b"data:"):
            meter.add()
            continue
        data = line[5:].strip()
        if data == b"[DONE]":
            break
        try:
            choice = (json.loads(data.decode("utf-8")).get("choices") or [{}])[0]
        except (ValueError, AttributeError):
            continue
        delta = choice.get("delta") or {}
        meter.add(delta.get("content") or "", delta.get("reasoning_content") or delta.get("reasoning") or "")
        finish = choice.get("finish_reason") or finish
    if finish is None and not meter.result():
        raise requests.exceptions.ChunkedEncodingError("the stream ended without an answer")
    return finish


def _cloud_chat(which, msgs, temperature, model):
    name, key = NAMES[which], api_key(which)
    if not key:
        raise logs.Problem(f"No {name} API key yet.", "Add it in Settings, or switch the AI to Ollama.")
    # Gemini counts its hidden reasoning against max_tokens, so it gets more room
    max_tokens, ceiling = (16000, 32000) if which == "google" else (8000, 16000)
    idle, total = _seconds("LLM_IDLE_TIMEOUT", 150), _seconds("LLM_TIMEOUT", 480)
    attempt, timeouts = 0, 0
    while True:
        logs.check_cancel()
        why = hint = ""
        body = {"model": model, "messages": msgs, "temperature": temperature, "top_p": 0.95,
                "max_tokens": max_tokens, "stream": True}
        # long hidden reasoning is the usual reason a reply takes minutes
        extra = {}
        if model not in _no_extras:
            if which == "nvidia" and env("NVIDIA_THINKING", "off") == "off":
                extra = {"chat_template_kwargs": {"enable_thinking": False, "thinking": False}}
            elif which == "google" and env("GOOGLE_THINKING", "low") == "low" and model.startswith("gemini"):
                extra = {"reasoning_effort": "low"}
        body.update(extra)
        meter = _Meter(model, total)
        try:
            with requests.post(_cloud_url(which) + "/chat/completions", json=body, stream=True, timeout=(15, idle),
                               headers={"Authorization": f"Bearer {key}", "Accept": "text/event-stream"}) as r:
                logs.debug(f"{name} answered {r.status_code} after {time.time() - meter.t0:.1f}s")
                if r.status_code in (400, 422) and extra and "key" not in r.text.lower() and "location" not in r.text.lower():
                    _no_extras.add(model)
                    logs.info(f"{model} does not accept the thinking switch; sending without it")
                    continue
                if which == "nvidia" and r.status_code == 400 and max_tokens > 4096 and "max_tokens" in r.text:
                    max_tokens = 4096
                    continue
                spent = r.status_code == 429 and _daily_quota(r.text)  # waiting will not help
                if r.status_code in RETRY_ON and attempt < 3 and not spent:
                    attempt += 1
                    after = _retry_delay(r.headers, "" if r.ok else r.text)
                    _wait((3, 8, 20)[attempt - 1] if after is None else min(60, after), f"{name} said {r.status_code}")
                    continue
                if not r.ok:
                    raise _problem(r.status_code, r.text, model, which)
                finish = _sse_stream(r, meter)
        except requests.exceptions.ConnectTimeout as e:
            why, hint, error = f"Could not connect to {name}", "Check your internet connection and DNS.", e
        except requests.exceptions.ReadTimeout as e:
            why, error = f"No reply from {model} for {int(idle)}s", e
            hint = "The model is probably queued or overloaded. Pick another model in Settings."
            timeouts += 1
        except (requests.ConnectionError, requests.exceptions.ChunkedEncodingError) as e:
            if "timed out" in str(e).lower():
                why = f"{model} went quiet for {int(idle)}s"
                hint = "Pick another model in Settings."
                timeouts += 1
            else:
                why = f"The connection to {name} dropped"
                hint = "Check your internet connection and DNS, then try again."
            error = e
        else:
            text = meter.result()
            if finish == "length" and max_tokens < ceiling:
                logs.warn("The reply was cut off; asking again with more room")
                max_tokens = ceiling
                continue
            if not text.strip() and attempt < 2:
                attempt += 1
                _wait(3, f"{model} sent an empty reply")
                continue
            return text
        # only reached after a network error
        attempt += 1
        if attempt >= 3 or timeouts >= 2:
            raise logs.Problem(why + ".", hint, str(error)[:800])
        _wait((3, 8, 20)[attempt - 1], why)


def _context_size(msgs):
    """Ollama silently drops the start of a prompt that does not fit, so size the window to the request."""
    text = "".join(m["content"] for m in msgs)
    hindi = len(re.findall(r"[\u0900-\u097f]", text))
    need = int((len(text) - hindi) / 3.5 + hindi / 1.5) + 4000  # room for the reply
    chosen = env("OLLAMA_NUM_CTX")
    if chosen:
        if need > int(chosen):
            logs.warn(f"This request needs about {need:,} tokens but OLLAMA_NUM_CTX is {chosen}; part of it may be dropped")
        return int(chosen)
    size = max(12288, min(32768, -(-need // 4096) * 4096))
    if size > 12288:
        logs.info(f"Large request: using a {size:,} token context (slower, more memory)")
    return size


def _ollama_chat(msgs, temperature, model):
    url = _ollama_url()
    total = _seconds("LLM_TIMEOUT", 900)
    meter = _Meter(model, total)
    try:
        with requests.post(url + "/api/chat", stream=True, timeout=(10, _seconds("LLM_IDLE_TIMEOUT", 600)), json={
                "model": model, "messages": msgs, "stream": True, "format": "json", "think": False,
                "options": {"temperature": temperature, "num_ctx": _context_size(msgs)}}) as r:
            if r.status_code == 404:
                raise logs.Problem(f"Ollama has no model called '{model}'.",
                                   f"Pick an installed model in Settings, or run: ollama pull {model}", r.text[:500])
            if not r.ok:
                raise logs.Problem(f"Ollama could not run '{model}' ({r.status_code}).",
                                   "A smaller model may fit your graphics memory better.", r.text[:800])
            last = {}
            for line in r.iter_lines():
                if not line:
                    continue
                last = json.loads(line.decode("utf-8"))
                if last.get("error"):
                    raise logs.Problem(f"Ollama stopped: {str(last['error'])[:200]}",
                                       "A smaller model may fit your graphics memory better.")
                part = last.get("message") or {}
                meter.add(part.get("content") or "", part.get("thinking") or "")
            if last.get("eval_count") and last.get("eval_duration"):
                logs.info(f"Ollama speed: {last['eval_count'] / (last['eval_duration'] / 1e9):.1f} tokens/s, "
                          f"model load {last.get('load_duration', 0) / 1e9:.1f}s")
    except requests.exceptions.ReadTimeout as e:
        raise logs.Problem(f"Ollama sent nothing for too long with '{model}'.", "Try a smaller model.", str(e))
    except requests.ConnectionError as e:
        raise logs.Problem(f"Ollama is not running at {url}.", "Start Ollama, then try again.", str(e))
    return meter.result()


def chat(system: str, user: str, temperature=0.7) -> str:
    msgs = [{"role": "system", "content": system}, {"role": "user", "content": user}]
    model = model_name()
    if provider() in ("nvidia", "google"):
        return _cloud_chat(provider(), msgs, temperature, model)
    return _ollama_chat(msgs, temperature, model)


def unload():
    """Free the GPU before TTS or rendering."""
    models = set()
    if vision_provider() == "ollama":
        models.add(vision_model())
    if provider() == "ollama":
        models.add(env("OLLAMA_MODEL", "gemma4:latest"))
    for m in filter(None, models):
        try:
            requests.post(_ollama_url() + "/api/generate", json={"model": m, "keep_alive": 0}, timeout=10)
        except requests.RequestException:
            return


def parse_json(text: str):
    text = re.sub(r"<think>.*?</think>", "", text, flags=re.S)
    start = text.find("{")
    if start < 0:
        raise ValueError("model returned no JSON")
    obj, _ = json.JSONDecoder().raw_decode(text[start:])
    return obj


def chat_json(system, user, check=None, tries=3, label="AI request"):
    err = ""
    for n in range(tries):
        extra = f"\n\nYour previous reply was rejected: {err}\nReturn corrected JSON only." if err else ""
        name = label if not n else f"{label} (try {n + 1} of {tries})"
        with logs.step("llm", name, model=model_name(), sent=f"{len(system) + len(user + extra):,} characters") as s:
            raw = chat(system, user + extra)
            s["detail"] = f"{model_name()}, {len(system) + len(user + extra):,} characters in, {len(raw):,} out"
        try:
            obj = parse_json(raw)
            if check:
                check(obj)
            return obj
        except (ValueError, KeyError, TypeError, AttributeError) as e:
            err = str(e)[:300]
            logs.warn(f"{label}: the reply was not usable ({err[:200]})")
    raise logs.Problem(f"{label}: the model could not produce a usable reply after {tries} tries.",
                       "Try again, or pick a stronger model in Settings.", err)


# ---------------------------------------------------------------- which models can I pick?
VISION_HINT = re.compile(r"vision|-vl\b|vlm|llava|neva|vila|paligemma|multimodal|fuyu|kosmos|gemma-?[34]|"
                         r"llama-4|qwen2\.5-?vl|pixtral|minicpm-v|moondream", re.I)
NOT_CHAT = re.compile(r"embed|rerank|retriev|guard|safety|reward|parakeet|whisper|tts|asr|clip|ocdr|ocr|"
                      r"translate|parse|detector|pii", re.I)


GOOGLE_NOT_CHAT = re.compile(r"embed|tts|image|audio|live|transcribe|translate|robotics|computer-use|omni", re.I)


def list_models(which=None):
    """[{id, vision, chat, note}] as the chosen service reports them right now."""
    which = which or provider()
    if which in ("nvidia", "google"):
        key, name = api_key(which), NAMES[which]
        if which == "google" and not key:
            raise logs.Problem("Add your Google AI Studio key to see its models.", "Create one at aistudio.google.com.")
        try:
            r = requests.get(_cloud_url(which) + "/models", timeout=20,
                             headers={"Authorization": f"Bearer {key}"} if key else {})
        except requests.RequestException as e:
            raise logs.Problem(f"Could not reach {name} to list models.", "Check your internet connection.", str(e))
        if not r.ok:
            raise _problem(r.status_code, r.text, "model list", which)
        ids = sorted({str(m["id"]).removeprefix("models/") for m in r.json().get("data", []) if m.get("id")})
        if which == "google":
            out = []
            for i in ids:
                usable = i.startswith(("gemini", "gemma")) and not GOOGLE_NOT_CHAT.search(i)
                sees = usable and (i.startswith("gemini") or bool(VISION_HINT.search(i)))
                out.append({"id": i, "vision": sees, "chat": usable, "note": ""})
            return out
        return [{"id": i, "vision": bool(VISION_HINT.search(i)), "chat": not NOT_CHAT.search(i), "note": ""} for i in ids]
    url = _ollama_url()
    try:
        r = requests.get(url + "/api/tags", timeout=10)
        r.raise_for_status()
        rows = r.json().get("models", [])
    except (requests.RequestException, ValueError) as e:
        raise logs.Problem(f"Ollama is not answering at {url}.", "Start Ollama, then press Refresh.", str(e))
    out = []
    for m in rows:
        name = m.get("name") or m.get("model")
        if not name:
            continue
        caps = None
        try:
            caps = requests.post(url + "/api/show", json={"model": name}, timeout=10).json().get("capabilities")
        except (requests.RequestException, ValueError):
            pass
        size = m.get("size") or 0
        out.append({"id": name, "vision": "vision" in caps if caps else bool(VISION_HINT.search(name)),
                    "chat": "completion" in caps if caps else not NOT_CHAT.search(name),
                    "note": f"{size / 1e9:.1f} GB" if size else ""})
    return sorted(out, key=lambda m: m["id"])


def test_connection():
    """One tiny request to the chosen model."""
    t0 = time.time()
    with logs.step("llm", "Testing the AI connection", model=model_name()):
        reply = chat("Reply with JSON only.", 'Reply with exactly {"ok": true}', 0.0)
        try:
            parse_json(reply)
        except ValueError:
            raise logs.Problem(f"'{model_name()}' answered, but not in the JSON the app needs.",
                               "Pick another model.", reply[:500])
    return {"ok": True, "model": model_name(), "provider": provider(), "seconds": round(time.time() - t0, 1)}


def vision_provider():
    """Who looks at frames: google or nvidia (online), ollama (local) or off."""
    p = env("VISION_PROVIDER", "auto")
    if p == "auto":
        if env("VISION_MODEL").lower() == "off":
            return "off"
        return provider() if provider() in ("nvidia", "google") and api_key(provider()) else "ollama"
    return p


def vision_model():
    p = vision_provider()
    if p == "off":
        return ""
    if p == "nvidia":
        return env("NVIDIA_VISION_MODEL", "meta/llama-3.2-11b-vision-instruct")
    if p == "google":
        return env("GOOGLE_VISION_MODEL", GOOGLE_VISION_DEFAULT)
    m = env("VISION_MODEL", env("OLLAMA_MODEL", "gemma4:latest") if provider() == "ollama" else "gemma4:latest")
    return "" if m.lower() == "off" else m


def _mime(b: bytes):
    return "image/png" if b[:4] == b"\x89PNG" else "image/webp" if b[8:12] == b"WEBP" else "image/jpeg"


_vision_fails = {"n": 0, "until": 0.0}


def look(prompt: str, images: list) -> dict:
    """Ask the vision model about JPEG/PNG bytes. Raises RuntimeError when it cannot."""
    model = vision_model()
    if not model:
        raise RuntimeError("vision is off")
    if time.time() < _vision_fails["until"]:
        raise RuntimeError("vision paused after repeated failures")
    began = time.time()
    try:
        with logs.step("vision", "Looking at a frame", model=model):
            if vision_provider() in ("nvidia", "google"):
                out = _look_cloud(vision_provider(), model, prompt, images)
            else:
                r = requests.post(_ollama_url() + "/api/chat", timeout=120, json={
                    "model": model, "stream": False, "format": "json", "think": False,
                    "options": {"temperature": 0.1, "num_ctx": 4096},
                    "messages": [{"role": "user", "content": prompt,
                                  "images": [base64.b64encode(i).decode() for i in images]}]})
                if not r.ok:
                    raise RuntimeError(f"vision {r.status_code}: {r.text[:200]}")
                out = parse_json(r.json()["message"]["content"])
        _vision_fails["n"] = 0
        took = time.time() - began
        limit = _seconds("VISION_SLOW_SECONDS", 25)
        logs.info(f"Vision answered in {took:.1f}s ({model})")
        if took > limit:
            _vision_fails["slow"] = _vision_fails.get("slow", 0) + 1
            if _vision_fails["slow"] >= 2:  # a model this slow turns one reel into hours
                _vision_fails.update(slow=0, until=time.time() + 1800)
                logs.warn(f"The vision model needs {took:.0f}s per picture, so footage is ranked without it for 30 minutes. "
                          "Pick a faster vision model in Settings (a small non-reasoning one) or raise 'Slow vision limit'.")
        else:
            _vision_fails["slow"] = 0
        return out
    except (requests.RequestException, ValueError, KeyError, RuntimeError) as e:
        _vision_fails["n"] += 1
        if _vision_fails["n"] >= 3:  # do not wait out a timeout on every single frame
            _vision_fails.update(n=0, until=time.time() + 600)
            logs.warn(f"The vision model failed 3 times in a row, so footage is ranked without it for 10 minutes ({str(e)[:150]})")
        raise RuntimeError(f"vision unavailable: {e}")


def _look_cloud(which, model, prompt, images):
    name, key = NAMES[which], api_key(which)
    if not key:
        raise RuntimeError(f"add a {name} API key in Settings to use it for vision")
    content = [{"type": "text", "text": prompt}] + [
        {"type": "image_url", "image_url": {"url": f"data:{_mime(i)};base64,{base64.b64encode(i).decode()}"}}
        for i in images]
    body = {"model": model, "messages": [{"role": "user", "content": content}],
            "temperature": 0.1, "max_tokens": 4000, "stream": False}
    if which == "google" and model.startswith("gemini"):
        body["reasoning_effort"] = "low"
    if which == "nvidia":  # reasoning vision models otherwise spend the budget thinking and return nothing
        body["chat_template_kwargs"] = {"enable_thinking": False, "thinking": False}
    strict = False
    for attempt in range(3):
        logs.check_cancel()
        r = requests.post(_cloud_url(which) + "/chat/completions", headers={"Authorization": f"Bearer {key}"},
                          timeout=_seconds("VISION_TIMEOUT", 45), json=body)
        if r.status_code in (400, 422) and ("reasoning_effort" in body or "chat_template_kwargs" in body):
            body.pop("reasoning_effort", None)
            body.pop("chat_template_kwargs", None)
            continue
        if r.status_code == 429 and not _daily_quota(r.text):
            _wait(min(30, _retry_delay(r.headers, r.text) or 5 * (attempt + 1)), f"{name} vision rate limit")
            continue
        if not r.ok:
            raise RuntimeError(f"{name} vision {r.status_code}: {r.text[:200]}")
        msg = r.json()["choices"][0]["message"]
        text = msg.get("content") or ""
        if "{" not in text:  # some reasoning models put the answer in a side field
            text = msg.get("reasoning_content") or msg.get("reasoning") or text
        try:
            return parse_json(text)
        except ValueError:
            logs.debug(f"{name} vision reply had no JSON: {text[:200]!r}")
            if not strict:
                strict = True  # one more try, stricter wording
                body["messages"][0]["content"][0]["text"] = prompt + "\n\nReply with ONE JSON object only. No explanation, no markdown."
                continue
            raise
    raise RuntimeError(f"{name} rate limit")
