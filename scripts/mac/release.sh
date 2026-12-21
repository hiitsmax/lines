#!/bin/bash
# Releases Lines on this Mac: builds Next from this working tree, puts the build in the runtime that
# com.hiitsmax.lines-next serves on 127.0.0.1:8797 (what Lines.app shows), and restarts it.
# The build before stays in next-runtime/.next.old: swap the two folders back and restart to undo.
set -euo pipefail
cd "$(dirname "$0")/../.."
RT="$HOME/Library/Application Support/Lines/next-runtime"
JOB="gui/$(id -u)/com.hiitsmax.lines-next"
PORT=${LINES_PORT:-8797}

[ -d "$RT" ] || { echo "No runtime at $RT"; exit 1; }
npx next build

# Dependencies changed: the runtime installs them again (it has the same package.json as the repo).
if ! cmp -s package.json "$RT/package.json" || ! cmp -s package-lock.json "$RT/package-lock.json"; then
  cp package.json package-lock.json "$RT/"
  (cd "$RT" && npm ci --no-audit --no-fund)
fi

rm -rf "$RT/.next.new"
rsync -a --exclude cache .next/ "$RT/.next.new/"
rsync -a --delete public/ "$RT/public/"
cp next.config.ts "$RT/"
rm -rf "$RT/.next.old"; mv "$RT/.next" "$RT/.next.old"; mv "$RT/.next.new" "$RT/.next"

launchctl kickstart -k "$JOB"
for _ in $(seq 30); do curl -sf -o /dev/null "http://127.0.0.1:$PORT/" && break; sleep 1; done
curl -sf -o /dev/null "http://127.0.0.1:$PORT/" || { echo "Server not up on :$PORT. See ~/Library/Logs/Lines/next.err"; exit 1; }
echo "Released build $(cat "$RT/.next/BUILD_ID") on :$PORT. In Lines.app: View › Reload (⌘R)."
