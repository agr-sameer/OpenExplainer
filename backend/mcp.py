"""Minimal MCP stdio client, so research can go through your DuckDuckGo MCP server (web-forager)."""
import json, os, queue, shlex, shutil, subprocess, threading
from .config import env


def command():
    """DDG_MCP_COMMAND, else web-forager if it is on PATH, else None."""
    c = env("DDG_MCP_COMMAND")
    if c.lower() == "off":
        return None
    if c:
        parts = shlex.split(c, posix=os.name != "nt")
        return [p.strip('"') for p in parts]
    exe = shutil.which("web-forager")
    return [exe, "serve"] if exe else None


class Client:
    def __init__(self, cmd, timeout=90):
        exe = shutil.which(cmd[0]) or cmd[0]
        self.timeout, self._id = timeout, 0
        try:
            self.p = subprocess.Popen([exe, *cmd[1:]], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                      stderr=subprocess.DEVNULL, text=True, encoding="utf-8", errors="replace")
        except OSError as e:
            raise RuntimeError(f"Could not start the MCP server {cmd[0]!r}: {e}")
        self.q = queue.Queue()
        threading.Thread(target=self._pump, daemon=True).start()
        try:
            self.request("initialize", {"protocolVersion": "2024-11-05", "capabilities": {},
                                        "clientInfo": {"name": "openexplainer", "version": "2"}})
            self._send({"jsonrpc": "2.0", "method": "notifications/initialized"})
        except Exception:
            self.close()
            raise

    def _pump(self):
        for line in self.p.stdout:
            self.q.put(line)
        self.q.put(None)

    def _send(self, msg):
        try:
            self.p.stdin.write(json.dumps(msg) + "\n")
            self.p.stdin.flush()
        except OSError:
            raise RuntimeError("MCP server stopped")

    def request(self, method, params=None):
        self._id += 1
        self._send({"jsonrpc": "2.0", "id": self._id, "method": method, "params": params or {}})
        while True:
            try:
                line = self.q.get(timeout=self.timeout)
            except queue.Empty:
                raise RuntimeError(f"MCP server did not answer {method}")
            if line is None:
                raise RuntimeError("MCP server stopped")
            try:
                msg = json.loads(line)
            except ValueError:
                continue
            if msg.get("id") == self._id and "method" not in msg:
                if "error" in msg:
                    raise RuntimeError(f"MCP {method}: {msg['error'].get('message')}")
                return msg.get("result") or {}

    def call(self, tool, args):
        r = self.request("tools/call", {"name": tool, "arguments": args})
        text = "\n".join(c.get("text", "") for c in r.get("content", []) if c.get("type") == "text")
        if r.get("isError"):
            raise RuntimeError(f"MCP tool {tool}: {text[:300]}")
        return text

    def tools(self):
        return [t["name"] for t in self.request("tools/list").get("tools", [])]

    def close(self):
        try:
            self.p.kill()
            self.p.wait(timeout=5)
        except Exception:
            pass


def parse_results(text):
    """Accept the shapes different search servers return: JSON list/object, or numbered text blocks."""
    import re
    try:
        data = json.loads(text)
        if isinstance(data, dict):
            data = data.get("results") or data.get("data") or []
        rows = [{"title": str(x.get("title", "")), "url": str(x.get("url") or x.get("href") or x.get("link") or ""),
                 "snippet": str(x.get("snippet") or x.get("body") or x.get("description") or x.get("content") or "")}
                for x in data if isinstance(x, dict)]
        return [r for r in rows if r["url"].startswith("http")]
    except ValueError:
        pass
    rows = []
    for block in re.split(r"\n\s*\n", text):
        m = re.search(r"https?://\S+", block)
        if m:
            lines = [re.sub(r"^\s*(\d+\.\s*|Title:\s*|URL:\s*|Summary:\s*|Snippet:\s*)", "", l).strip()
                     for l in block.splitlines() if l.strip()]
            title = next((l for l in lines if not l.startswith("http")), m.group(0))
            rows.append({"title": title, "url": m.group(0).rstrip(").,"),
                         "snippet": " ".join(l for l in lines if l != title and not l.startswith("http"))})
    return rows
