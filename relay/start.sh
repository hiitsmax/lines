#!/bin/sh
# Start the Lines relay (127.0.0.1:8775, relay.ts) and its own Cloudflare quick tunnel.
# Env file: ${LINES_ENV:-~/.config/lines/relay.env} (mode 600; relay.ts makes it with a random LINES_TOKEN if missing).
# The tunnel URL goes into it as LINES_URL, and into phone.env next to it if there is one (phone/build.sh reads that).
# Own pid and log files in relay/.run/ (gitignored).  After a new URL: phone/build.sh.
#   relay/start.sh relay    restart only the relay (the tunnel URL stays)
set -eu
cd "$(dirname "$0")"
umask 077
ENV_FILE=${LINES_ENV:-$HOME/.config/lines/relay.env}
RUN=.run
mkdir -p "$RUN"

running() { [ -f "$RUN/$1.pid" ] && kill -0 "$(cat "$RUN/$1.pid")" 2>/dev/null; }
health() { curl -s http://127.0.0.1:8775/health | grep -q '"lines-relay"'; }
set_url() { # file URL: replace the LINES_URL line, values are never printed
  { grep -v '^LINES_URL=' "$1" || true; echo "LINES_URL=$2"; } >"$1.new" && mv "$1.new" "$1"; chmod 600 "$1"
}

if [ "${1:-}" = relay ] && running relay; then
  kill "$(cat "$RUN/relay.pid")"; rm -f "$RUN/relay.pid"; sleep 1
fi
if running relay; then echo "relay: already running"; else
  nohup node relay.ts >>"$RUN/relay.log" 2>&1 &
  echo $! >"$RUN/relay.pid"; echo "relay: started (pid $!)"
fi
i=0; until health || [ $i -ge 15 ]; do i=$((i + 1)); sleep 1; done
# Never tunnel a port that is not our relay.
health || { echo "relay: does not answer on 8775, see relay/$RUN/relay.log"; exit 1; }

if running cloudflared; then echo "cloudflared: already running -> $(cat "$RUN/url.txt")"; exit 0; fi
: >"$RUN/cloudflared.log"
nohup cloudflared tunnel --no-autoupdate --url http://127.0.0.1:8775 --http-host-header 127.0.0.1 \
  >>"$RUN/cloudflared.log" 2>&1 &
echo $! >"$RUN/cloudflared.pid"
CF=""; i=0
while [ -z "$CF" ] && [ $i -lt 30 ]; do
  sleep 1; i=$((i + 1))
  CF=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$RUN/cloudflared.log" | head -1 || true)
done
[ -n "$CF" ] || { echo "cloudflared: no URL after 30 s, see relay/$RUN/cloudflared.log"; exit 1; }
echo "$CF" >"$RUN/url.txt"
set_url "$ENV_FILE" "$CF:8443"
[ -f "$(dirname "$ENV_FILE")/phone.env" ] && set_url "$(dirname "$ENV_FILE")/phone.env" "$CF:8443"
echo "cloudflared: started -> $CF:8443 (env file updated, rebuild: phone/build.sh)"
