#!/bin/bash
# Lines on the iPhone: `npm run iphone`. Builds the Next PWA, serves it on 127.0.0.1 only, and opens it to
# your tailnet over HTTPS with Tailscale Serve (a service worker needs HTTPS). Needs Lines' server on :8771.
# Undo the Serve mapping: tailscale serve --https=$LINES_HTTPS_PORT off
set -euo pipefail
cd "$(dirname "$0")/.."
PORT=${LINES_PORT:-8797} HTTPS=${LINES_HTTPS_PORT:-10000}
for f in "${LINES_KEY_FILE:-}" ~/.config/lines/user.key ~/.config/path/user.key; do [ -f "$f" ] && export LINES_KEY_FILE=$f && break; done
[ -f "${LINES_KEY_FILE:-}" ] || { echo "No owner key: start Lines' server once (npm run server), it writes ~/.config/lines/user.key."; exit 1; }
ts() { tailscale status --json | python3 -c "import json,sys; s=json.load(sys.stdin); print($1)"; }

curl -sf -o /dev/null -H 'X-Path: 1' -H "Authorization: Bearer $(cat "$LINES_KEY_FILE")" http://127.0.0.1:8771/api/version \
  || { echo "Lines' server does not answer on 127.0.0.1:8771. Start it (npm run server) and retry."; exit 1; }
export LINES_OWNER=${LINES_OWNER:-$(ts 's["User"][str(s["Self"]["UserID"])]["LoginName"]')}
host=$(ts 's["Self"]["DNSName"].rstrip(".")')
export LINES_ORIGIN="https://$host:$HTTPS"

[ -d node_modules/next ] || npm ci
npx next build
tailscale serve --bg --https="$HTTPS" "http://127.0.0.1:$PORT" >/dev/null
echo
echo "  Lines → $LINES_ORIGIN"
echo "  iPhone: Tailscale on, open it in Safari, Share › Add to Home Screen."
echo
exec npx next start -H 127.0.0.1 -p "$PORT"
