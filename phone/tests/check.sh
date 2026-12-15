#!/usr/bin/env bash
# Host check of the parser and the rows on the export of the demo life. Needs node (export) and JDK 8.
# S40_HOME: the "homebrew" directory of a s40homebrew checkout (phone/sdk.lock); only its JDK 8 (tools/.deps) is used here.
: "${S40_HOME:?set S40_HOME to the homebrew directory of the s40homebrew checkout}"
set -euo pipefail
A=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
J=${JAVA8_HOME:-$S40_HOME/../tools/.deps/zulu8/Contents/Home}
T=$(mktemp -d)
node --no-warnings "$A/../relay/export.ts" "$T/lines.txt" "$T/none.db" # the demo: fixed counts
"$J/bin/javac" -nowarn -cp "$A/tests/preview" -d "$T" "$A/src/LinesData.java" "$A/src/LinesSettings.java" "$A/tests/rms/RecordStore.java" "$A/tests/preview/LinesLog.java" "$A/tests/CheckLines.java"
"$J/bin/java" -cp "$T" CheckLines "$T/lines.txt"
