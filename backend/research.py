"""Web access for the agent. The code does the searching, the model only reads.

No single free search service is dependable, so several are tried in turn. One that cannot be
reached is skipped for a few minutes instead of being waited for on every query."""
import hashlib, html, ipaddress, json, re, socket, time
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote, urlparse, urljoin
from xml.etree import ElementTree
import requests
from . import config, logs, mcp
from .config import env

UA = {"User-Agent": "OpenExplainer/0.1 (local research tool)"}
BROWSER = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
                         "Chrome/125.0 Safari/537.36", "Accept-Language": "en-IN,en;q=0.9"}
CACHE = config.DATA / "cache" / "search.json"
CACHE_HOURS = {False: 24, True: 2}
REST_SECONDS = 300
_resting = {}  # provider -> (until, why)


def _row(title, url, snippet="", date=""):
    clean = lambda v: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", str(v or "")))).strip()
    return {"title": clean(title)[:200], "url": str(url or "").strip(), "snippet": clean(snippet)[:800],
            "date": str(date or "")[:40]}


def _mcp(query, n, news):
    cmd = mcp.command()
    if not cmd:
        return None
    client = mcp.Client(cmd)
    try:
        names = client.tools()
        wanted = [env("DDG_MCP_TOOL")] if env("DDG_MCP_TOOL") else (
            ["duckduckgo_news_search"] if news else []) + ["duckduckgo_search", "search"]
        tool = next((t for t in wanted if t in names), None) or next((t for t in names if "search" in t.lower()), None)
        if not tool:
            raise RuntimeError("the MCP server has no search tool")
        return mcp.parse_results(client.call(tool, {"query": query, "max_results": n}))
    finally:
        client.close()


def _ollama(query, n, news):
    key = env("OLLAMA_API_KEY")
    if not key or news:
        return None
    r = requests.post("https://ollama.com/api/web_search", headers={"Authorization": f"Bearer {key}"},
                      json={"query": query, "max_results": min(n, 10)}, timeout=30)
    r.raise_for_status()
    return [_row(x.get("title"), x.get("url"), x.get("content")) for x in r.json().get("results", [])]


_tried_install = set()


def _ensure(module, package):
    """Import a helper, installing it once by itself when it is missing (turn off in Settings)."""
    try:
        return __import__(module, fromlist=["x"])
    except ImportError:
        if package in _tried_install or config.env("AUTO_INSTALL", "on") != "on":
            return None
    _tried_install.add(package)
    import subprocess, sys
    with logs.step("setup", f"Installing {package} (free, one time)"):
        r = subprocess.run([sys.executable, "-m", "pip", "install", "--quiet", package], capture_output=True, text=True, timeout=300)
        if r.returncode:
            r = subprocess.run([sys.executable, "-m", "pip", "install", "--quiet", "--break-system-packages", package],
                               capture_output=True, text=True, timeout=300)
        if r.returncode:
            logs.warn(f"Could not install {package}: {(r.stderr or r.stdout)[-200:]}")
            return None
    import importlib
    importlib.invalidate_caches()
    try:
        return __import__(module, fromlist=["x"])
    except ImportError:
        return None


def _ddgs(query, n, news):
    if not _ensure("ddgs", "ddgs"):
        return None
    from ddgs import DDGS
    with DDGS(timeout=10) as d:
        rows = d.news(query, max_results=n) if news else d.text(query, max_results=n)
    return [_row(x.get("title"), x.get("href") or x.get("url"), x.get("body"), x.get("date")) for x in rows]


def _rss(url):
    r = requests.get(url, headers=BROWSER, timeout=15)
    r.raise_for_status()
    if "<rss" not in r.text[:600] and "<?xml" not in r.text[:100]:
        raise RuntimeError("did not return a feed")
    root = ElementTree.fromstring(r.content)
    return [_row(i.findtext("title"), i.findtext("link"), i.findtext("description"), i.findtext("pubDate"))
            for i in root.iter("item")]


def _bing(query, n, news):
    path = "news/search" if news else "search"
    return _rss(f"https://www.bing.com/{path}?q={quote(query)}&format=rss&setlang=en-IN&cc=IN")[:n]


def _google_news(query, n, news):
    if not news:  # its links open Google, so they are only good as headlines
        return None
    return _rss(f"https://news.google.com/rss/search?q={quote(query)}&hl=en-IN&gl=IN&ceid=IN:en")[:n]


WIKI = "https://en.wikipedia.org/w/api.php"


def _wikipedia(query, n, news):
    if news:
        return None
    words = query.split()
    for take in (len(words), 3, 2, 1):  # long queries find nothing there
        r = requests.get(WIKI, headers=UA, timeout=15, params={
            "action": "query", "list": "search", "srsearch": " ".join(words[:take]), "srlimit": min(n, 4), "format": "json"})
        r.raise_for_status()
        hits = r.json().get("query", {}).get("search", [])
        if hits:
            return [_row(h["title"] + " - Wikipedia", "https://en.wikipedia.org/wiki/" + quote(h["title"].replace(" ", "_")),
                         h.get("snippet")) for h in hits]
    return []


def _clean(html):
    from html import unescape
    return unescape(re.sub(r"<[^>]+>", "", html or "")).strip()


def _lite(query, n, news):
    """DuckDuckGo's plain page: no package and no key, so it still works when ddgs is blocked."""
    if news:
        return None
    r = requests.post("https://lite.duckduckgo.com/lite/", data={"q": query}, headers=BROWSER, timeout=15)
    r.raise_for_status()
    links = re.findall(r"<a[^>]+class=['\"]result-link['\"][^>]*>", r.text)
    out = []
    for tag, title, snip in re.findall(r"(<a[^>]+class=['\"]result-link['\"][^>]*>)(.*?)</a>.*?class=['\"]result-snippet['\"][^>]*>(.*?)</td>", r.text, re.S):
        m = re.search(r"href=['\"]([^'\"]+)", tag)
        url = m.group(1) if m else ""
        if "uddg=" in url:  # a redirect wrapper
            from urllib.parse import parse_qs, urlparse
            url = parse_qs(urlparse(url).query).get("uddg", [url])[0]
        if url.startswith("//"):
            url = "https:" + url
        out.append(_row(_clean(title), url, _clean(snip)))
    if not out and links:
        raise RuntimeError("the page layout changed")
    return out[:n]


def _mojeek(query, n, news):
    """Mojeek has its own independent index and serves plain HTML."""
    if news:
        return None
    r = requests.get("https://www.mojeek.com/search", params={"q": query}, headers=BROWSER, timeout=15)
    r.raise_for_status()
    out = []
    for block in re.findall(r"<li[^>]*>(.*?)</li>", r.text, re.S):
        m = re.search(r"<a[^>]+href=\"(https?://[^\"]+)\"[^>]*class=\"title\"[^>]*>(.*?)</a>", block, re.S) or \
            re.search(r"<a[^>]+class=\"title\"[^>]+href=\"(https?://[^\"]+)\"[^>]*>(.*?)</a>", block, re.S)
        if m:
            snip = re.search(r"<p[^>]*class=\"s\"[^>]*>(.*?)</p>", block, re.S)
            out.append(_row(_clean(m.group(2)), m.group(1), _clean(snip.group(1)) if snip else ""))
    return out[:n]


def _hackernews(query, n, news):
    """Tech and business stories and the discussion around them (free, no key)."""
    r = requests.get("https://hn.algolia.com/api/v1/search" + ("_by_date" if news else ""), headers=UA, timeout=15,
                     params={"query": query, "tags": "story", "hitsPerPage": n})
    r.raise_for_status()
    return [_row(h.get("title"), h.get("url") or f"https://news.ycombinator.com/item?id={h.get('objectID')}",
                 f"{h.get('points', 0)} points on Hacker News", h.get("created_at", "")) for h in r.json().get("hits", [])]


PROVIDERS = [("your MCP server", _mcp), ("Ollama web search", _ollama), ("DuckDuckGo (ddgs)", _ddgs),
             ("DuckDuckGo lite", _lite), ("Mojeek", _mojeek), ("Google News", _google_news), ("Bing", _bing),
             ("Hacker News", _hackernews), ("Wikipedia", _wikipedia)]
_NEWS_ORDER = ["your MCP server", "DuckDuckGo (ddgs)", "Google News", "Bing", "Hacker News"]


def _cache():
    try:
        data = json.loads(CACHE.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _remember(key, rows):
    data = _cache()
    data[key] = {"at": time.time(), "rows": rows}
    data = dict(sorted(data.items(), key=lambda kv: -kv[1].get("at", 0))[:200])
    try:
        CACHE.parent.mkdir(parents=True, exist_ok=True)
        CACHE.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    except OSError:
        pass


def _unreachable(error):
    name = type(error).__name__.lower()
    return any(w in name or w in str(error).lower() for w in ("timeout", "timed out", "connect", "getaddrinfo",
                                                            "resolve", "ratelimit", "429", "403"))


def search(query: str, n=6, news=False):
    """-> [{title, url, snippet, date}] from the first service that answers."""
    key = hashlib.sha1(json.dumps([query.lower(), n, news]).encode()).hexdigest()[:16]
    hit = _cache().get(key)
    if hit and time.time() - hit["at"] < CACHE_HOURS[news] * 3600:
        logs.info(f"Search '{query}': {len(hit['rows'])} results from the cache")
        return hit["rows"]
    order = sorted(PROVIDERS, key=lambda p: _NEWS_ORDER.index(p[0]) if p[0] in _NEWS_ORDER else 9) if news else PROVIDERS
    failures = []
    with logs.step("search", f"Searching: {query}") as s:
        for resting_too in (False, True):  # if everything fresh fails, give the resting ones another go
            for name, fn in order:
                resting = _resting.get(name, (0, ""))[0] > time.time()
                if resting != resting_too:
                    continue
                logs.check_cancel()
                logs.live(f"asking {name}")
                t0 = time.time()
                try:
                    rows = fn(query, n, news)
                except Exception as e:  # any one service may be blocked, down or rate limited
                    failures.append(f"{name}: {str(e)[:160]}")
                    logs.warn(f"{name} search failed after {time.time() - t0:.0f}s: {str(e)[:200]}")
                    if _unreachable(e):
                        _resting[name] = (time.time() + REST_SECONDS, str(e)[:100])
                    continue
                if rows is None:  # not set up
                    continue
                rows = [r for r in rows if str(r.get("url", "")).startswith("http")][:n]
                if rows:
                    _resting.pop(name, None)
                    s["detail"] = f"{len(rows)} results from {name}"
                    _remember(key, rows)
                    return rows
                failures.append(f"{name}: no results")
                logs.info(f"{name} had no results")
        raise logs.Problem("Web search failed: no search service answered.",
                           "Check your internet connection. You can also paste your own notes or links under "
                           "'Your sources' and write the script from those.", "\n".join(failures))


def _public(url: str) -> bool:
    u = urlparse(url)
    if u.scheme not in ("http", "https") or not u.hostname:
        return False
    try:
        infos = socket.getaddrinfo(u.hostname, None)
    except OSError:
        return False
    return all(ipaddress.ip_address(i[4][0].split("%")[0]).is_global for i in infos)


def _wiki_text(url, limit):
    title = url.split("/wiki/", 1)[1]
    try:
        r = requests.get(WIKI, headers=UA, timeout=15, params={
            "action": "query", "prop": "extracts", "explaintext": 1, "format": "json", "redirects": 1,
            "titles": requests.utils.unquote(title)})
        page = next(iter(r.json()["query"]["pages"].values()))
        return re.sub(r"\s+", " ", page.get("extract", "")).strip()[:limit]
    except (requests.RequestException, ValueError, KeyError, StopIteration):
        return ""


def page_text(url: str, limit=6000) -> str:
    if url.startswith("https://en.wikipedia.org/wiki/"):
        return _wiki_text(url, limit)
    try:
        for _ in range(4):
            if not _public(url):
                return ""
            r = requests.get(url, headers=UA, timeout=(8, 12), allow_redirects=False, stream=True)
            if r.is_redirect:
                url = urljoin(url, r.headers["location"])
                continue
            if not r.ok or "html" not in r.headers.get("content-type", ""):
                return ""
            raw = r.raw.read(1_500_000, decode_content=True).decode(r.encoding or "utf-8", "replace")
            raw = re.sub(r"(?is)<(script|style|nav|footer|header|aside)\b.*?</\1>", " ", raw)
            paras = re.findall(r"(?is)<(?:p|li|h1|h2)\b[^>]*>(.*?)</(?:p|li|h1|h2)>", raw)
            text = " ".join(html.unescape(re.sub(r"<[^>]+>", "", p)) for p in paras)
            return re.sub(r"\s+", " ", text).strip()[:limit]
    except Exception as e:  # a bad page must never stop the research
        logs.debug(f"could not read {url}: {e}")
    return ""


def _about(topic, hit):
    """Fallback search services sometimes return unrelated pages."""
    words = [w for w in re.findall(r"\w+", topic.lower()) if len(w) > 3]
    text = f"{hit.get('title', '')} {hit.get('snippet', '')} {hit.get('url', '')}".lower()
    return not words or any(w in text for w in words)


def _own(notes):
    """Sources you added yourself: pasted text, or a link to read."""
    out = []
    for n in notes or []:
        url, text = str(n.get("url") or "").strip(), str(n.get("text") or "").strip()
        if url and not text:
            with logs.step("page", f"Reading your link: {urlparse(url).netloc}"):
                text = page_text(url, 6000)
            if not text:
                logs.warn(f"Could not read your link {url}. Paste its text instead.")
        if len(text) > 20:
            out.append({"title": str(n.get("title") or urlparse(url).netloc or "Your notes")[:200], "url": url,
                        "text": text[:6000], "yours": True})
    return out


def gather(topic: str, angle: str, report=lambda *a: None, notes=None):
    sources = _own(notes)
    queries = [f"{topic} {angle}".strip(), f"{topic} founder story timeline", f"{topic} revenue loss valuation numbers"]
    seen, errors, found = {s["url"] for s in sources if s["url"]}, [], 0
    for qi, q in enumerate(queries):
        report(f"Researching ({qi + 1}/3): {q}", 0.05 + qi * 0.08)
        try:
            hits = search(q, 5)
        except logs.Problem as e:
            errors.append(e)
            continue
        hits = [h for h in hits if h["url"] not in seen and _about(topic, h)][:4]
        seen.update(h["url"] for h in hits)
        if not hits:
            continue
        with logs.step("page", f"Reading {len(hits)} pages") as s:
            with ThreadPoolExecutor(4) as pool:
                texts = list(pool.map(lambda h: page_text(h["url"], 3500), hits))
            s["detail"] = f"{sum(map(bool, texts))} of {len(hits)} readable"
        for hit, text in zip(hits, texts):
            text = text or hit["snippet"]
            if len(text) > 80 and found < min(6, 2 * (qi + 1)):
                sources.append({"title": hit["title"], "url": hit["url"], "text": text})
                found += 1
    if not sources:
        if errors:
            raise errors[0]
        raise logs.Problem("Web search found nothing about this topic.",
                           "Try a simpler topic name, or paste your own notes under 'Your sources'.")
    if not found:
        logs.warn("The web search gave nothing usable, so the script uses only your sources.")
    return [{"id": f"S{i + 1}", **s} for i, s in enumerate(sources[:9])]
