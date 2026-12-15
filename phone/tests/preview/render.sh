#!/usr/bin/env bash
# Host preview of the real Board on Java2D stubs: PNGs in apps/lines_mini/preview/.
set -euo pipefail
H=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
A=$(CDPATH='' cd -- "$H/../.." && pwd)
R=$(CDPATH='' cd -- "$A/../../.." && pwd)
J=${JAVA8_HOME:-$R/tools/.deps/zulu8/Contents/Home}
T=$(mktemp -d)
node --no-warnings "$R/../timeline/export-mini.mjs" "$T/lines.txt" "${DB:-$T/none.db}" >/dev/null
find "$H/stubs" "$H/../rms" -name "*.java" > "$T/src"
"$J/bin/javac" -nowarn -d "$T" @"$T/src" "$A/src/LinesData.java" "$A/src/LinesMini.java" "$A/src/LinesSettings.java" "$H/LinesLog.java" "$H/LinesNet.java" "$H/LinesSec.java" "$A/../bg_peek/src/BgCore.java" "$H/Render.java"
O=${OUT:-$A/preview}; mkdir -p "$O"
"$J/bin/java" -Djava.awt.headless=true -Dapp.Nokia-MIDlet-no-exit=true -Ddata="$T/lines.txt" -Dout="$O" -cp "$T" Render "$@"
