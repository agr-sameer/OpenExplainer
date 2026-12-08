#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
[ -f .env ] || cp .env.example .env
[ -d .venv ] || python3 -m venv .venv
.venv/bin/pip install -q -r requirements.txt
# optional extra: only tried while it is missing, and gives up quickly when GitHub is unreachable
.venv/bin/python -c "import earshot" 2>/dev/null || .venv/bin/pip install -q --retries 0 --timeout 15 -r requirements-sfx.txt 2>/dev/null || echo "Better sound effects not installed; the app will use basic tones."
(cd studio && node check-node.cjs && { [ -d node_modules ] || npm install; } && npm run build)
.venv/bin/python -m backend.app
