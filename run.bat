@echo off
cd /d "%~dp0"
set PYTHONUTF8=1
if not exist .env copy .env.example .env
if not exist .venv ( python -m venv .venv || goto :fail )
.venv\Scripts\python -m pip install -q -r requirements.txt || goto :fail
rem optional extra: only tried while it is missing, and gives up quickly when GitHub is unreachable
.venv\Scripts\python -c "import earshot" 2>nul || .venv\Scripts\python -m pip install -q --retries 0 --timeout 15 -r requirements-sfx.txt 2>nul || echo Better sound effects not installed ^(GitHub unreachable?^); the app will use basic tones.
cd studio
node check-node.cjs || goto :fail
if not exist node_modules ( call npm install || goto :fail )
call npm run build || goto :fail
cd ..
start "" http://127.0.0.1:8000
.venv\Scripts\python -m backend.app
goto :eof
:fail
echo Setup failed. Read the message above.
pause
