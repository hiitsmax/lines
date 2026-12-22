#!/bin/sh
# npm run demo:agents: the demo life on a real server of its own (data/demo, ports 8781 and 8782), so that agents can
# work on it over MCP. Your own data and server are not touched. The app: http://localhost:5180/#notes
# In another terminal, `npm run demo:agents:act` plays two agents on it (server/check_agents.py, also its check).
set -e
cd "$(dirname "$0")/.."
PY=${LINES_PYTHON:-../bridge/dots-bridge/.venv/bin/python}
[ -x "$PY" ] || PY=python3
export LINES_MODE=demo LINES_DATA="$PWD/data/demo" LINES_CONF="$PWD/data/demo"
rm -rf data/demo # it starts new every time
"$PY" server/lines_server.py seed-demo
for a in Claude Codex; do "$PY" server/lines_server.py identity $a --key-file "data/demo/$a.key"; done
"$PY" server/lines_server.py & S=$!
trap 'kill $S' EXIT INT TERM
LINES_UPSTREAM=http://127.0.0.1:8781 LINES_KEY_FILE="$PWD/data/demo/demo-user.key" npx vite --port 5180 --strictPort
