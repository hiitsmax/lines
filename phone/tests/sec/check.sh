#!/usr/bin/env bash
# LinesSec.patch on fake memory (host JDK).
set -euo pipefail
A=$(CDPATH='' cd -- "$(dirname -- "$0")/../.." && pwd)
T=$(mktemp -d)
J=${JAVA_HOME:-$(/usr/libexec/java_home)}
"$J/bin/javac" -nowarn -d "$T" "$A/tests/sec/javax/microedition/lcdui/Image.java" "$A/../dot_chat/src/SecCore.java" "$A/../bg_peek/src/BgCore.java" \
    "$A/src/LinesSec.java" "$A/tests/sec/CheckSec.java"
"$J/bin/java" -ea -cp "$T" CheckSec
