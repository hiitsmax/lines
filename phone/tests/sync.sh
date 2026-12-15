#!/usr/bin/env bash
# Host check of the phone's sync path through the live tunnel (relay/start.sh must be running)
# S40_HOME: the "homebrew" directory of a s40homebrew checkout (phone/sdk.lock); only its JDK 8 (tools/.deps) is used here.
: "${S40_HOME:?set S40_HOME to the homebrew directory of the s40homebrew checkout}".
set -euo pipefail
A=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
J=${JAVA8_HOME:-$S40_HOME/../tools/.deps/zulu8/Contents/Home}
E=${LINES_ENV:-$HOME/.config/lines/phone.env}
T=$(mktemp -d)
node --no-warnings "$A/../relay/export.ts" "$T/lines.txt" ${LINES_DB:+"$LINES_DB"} 2>/dev/null  # LINES_DB: as the relay was started
"$J/bin/javac" -nowarn -d "$T" "$A"/tests/net/javax/microedition/io/*.java "$A/tests/rms/RecordStore.java" "$A/tests/preview/LinesLog.java" \
    "$A/src/LinesData.java" "$A/src/LinesNet.java" "$A"/vendor/Tls*.java "$A/tests/CheckSync.java" 2>&1 | grep -v '^Note:' || true
"$J/bin/java" -cp "$T" CheckSync "$(sed -n 's/^LINES_URL=//p' "$E")" "$(sed -n 's/^LINES_TOKEN=//p' "$E")" "$T/lines.txt"
