#!/usr/bin/env bash
# Host check of the parser and the rows on the real export. Needs node (export) and JDK 8.
set -euo pipefail
A=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
R=$(CDPATH='' cd -- "$A/../../.." && pwd)
J=${JAVA8_HOME:-$R/tools/.deps/zulu8/Contents/Home}
T=$(mktemp -d)
node --no-warnings "$R/../timeline/export-mini.mjs" "$T/lines.txt" "$T/none.db" # the demo: fixed counts
"$J/bin/javac" -nowarn -cp "$A/tests/preview" -d "$T" "$A/src/LinesData.java" "$A/src/LinesSettings.java" "$A/tests/rms/RecordStore.java" "$A/tests/preview/LinesLog.java" "$A/tests/CheckLines.java"
"$J/bin/java" -cp "$T" CheckLines "$T/lines.txt"
