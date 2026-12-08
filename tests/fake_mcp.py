"""A stand-in for the DuckDuckGo MCP server, for tests."""
import json, sys

for line in sys.stdin:
    m = json.loads(line)
    if "id" not in m:
        continue
    if m["method"] == "initialize":
        r = {"protocolVersion": "2024-11-05", "capabilities": {}, "serverInfo": {"name": "fake", "version": "1"}}
    elif m["method"] == "tools/list":
        r = {"tools": [{"name": "duckduckgo_search"}]}
    else:
        r = {"content": [{"type": "text", "text": json.dumps(
            [{"title": "From MCP: " + m["params"]["arguments"]["query"], "url": "https://example.com/a", "snippet": "s"}])}]}
    print(json.dumps({"jsonrpc": "2.0", "id": m["id"], "result": r}), flush=True)
