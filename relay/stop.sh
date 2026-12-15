#!/bin/sh
# Stop what start.sh started.
cd "$(dirname "$0")"
for p in cloudflared relay; do
  if [ -f ".run/$p.pid" ] && kill "$(cat ".run/$p.pid")" 2>/dev/null; then echo "$p: stopped"; else echo "$p: not running"; fi
  rm -f ".run/$p.pid"
done
