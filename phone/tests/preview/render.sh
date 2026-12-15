#!/usr/bin/env bash
# Host preview of the real Board on Java2D stubs: PNGs in phone/preview/ (OUT=dir to change), from the demo life
# (DB=store.db to use a store instead: do not commit those).
# S40_HOME: the "homebrew" directory of a s40homebrew checkout (phone/sdk.lock); only its JDK 8 (tools/.deps) is used here.
: "${S40_HOME:?set S40_HOME to the homebrew directory of the s40homebrew checkout}"
set -euo pipefail
H=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
A=$(CDPATH='' cd -- "$H/../.." && pwd)
J=${JAVA8_HOME:-$S40_HOME/../tools/.deps/zulu8/Contents/Home}
T=$(mktemp -d)
node --no-warnings "$A/../relay/export.ts" "$T/lines.txt" "${DB:-$T/none.db}" >/dev/null
find "$H/stubs" "$H/../rms" -name "*.java" > "$T/src"
"$J/bin/javac" -nowarn -d "$T" @"$T/src" "$A/src/LinesData.java" "$A/src/LinesMini.java" "$A/src/LinesSettings.java" "$H/LinesLog.java" "$H/LinesNet.java" "$H/LinesSec.java" "$A/vendor/BgCore.java" "$H/Render.java"
O=${OUT:-$A/preview}; mkdir -p "$O"
"$J/bin/java" -Djava.awt.headless=true -Dapp.Nokia-MIDlet-no-exit=true -Ddata="$T/lines.txt" -Dout="$O" -cp "$T" Render "$@"
