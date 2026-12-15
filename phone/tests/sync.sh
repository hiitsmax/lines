#!/usr/bin/env bash
# Host check of the phone's sync path through the live tunnel (bridge/lines_start.sh must be running).
set -euo pipefail
A=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
R=$(CDPATH='' cd -- "$A/../../.." && pwd)
J=${JAVA8_HOME:-$R/tools/.deps/zulu8/Contents/Home}
E=$R/../bridge/lines.env
T=$(mktemp -d)
node --no-warnings "$R/../timeline/export-mini.mjs" "$T/lines.txt" ${LINES_DB:+"$LINES_DB"} 2>/dev/null  # LINES_DB: as the relay was started
"$J/bin/javac" -nowarn -d "$T" "$A"/tests/net/javax/microedition/io/*.java "$A/tests/rms/RecordStore.java" "$A/tests/preview/LinesLog.java" \
    "$A/src/LinesData.java" "$A/src/LinesNet.java" "$R"/homebrew/apps/dot_chat/src/Tls*.java "$A/tests/CheckSync.java" 2>&1 | grep -v '^Note:' || true
"$J/bin/java" -cp "$T" CheckSync "$(sed -n 's/^LINES_URL=//p' "$E")" "$(sed -n 's/^LINES_TOKEN=//p' "$E")" "$T/lines.txt"
