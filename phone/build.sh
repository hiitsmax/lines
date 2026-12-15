#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
set -euo pipefail
A=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
P=$(CDPATH='' cd -- "$A/../.." && pwd)
R=$(CDPATH='' cd -- "$P/.." && pwd)
APP=lines_mini
ARTIFACT=LinesMini
# shellcheck source=homebrew/tools/midlet_build.sh
source "$P/tools/midlet_build.sh"
# Dot Chat's own TLS 1.2 client, shared, not copied.
# SecCore: Broski's record layout and checks, used by LinesSec (no prompts); BgCore: reads setting 0x30
# (the background gate). Shared, not copied.
SOURCES=("$A"/src/*.java "$P"/apps/dot_chat/src/Tls*.java "$P"/apps/dot_chat/src/SecCore.java
    "$P"/apps/bg_peek/src/BgCore.java)
compile_midlet
# Relay URL + token (bridge/lines.env, written by bridge/lines_start.sh) go into the manifest and JAD.
# Values are never printed; lines.env is parsed, not sourced.
PKG=$A
ENV_FILE=${LINES_ENV:-$R/../bridge/lines.env}
if [[ -f $ENV_FILE ]]; then
    env_value() { sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1 | tr -d '\r'; }
    PKG=$B/package
    mkdir -p "$PKG"
    printf '%s\n' "$(cat "$A/MANIFEST.MF")" > "$PKG/MANIFEST.MF"
    # LINES_RESIDENT=0: same code without Nokia-MIDlet-no-exit (no background; the red key is a plain exit).
    if [[ ${LINES_RESIDENT:-1} == 0 ]]; then
        sed -i '' '/^Nokia-MIDlet-no-exit:/d' "$PKG/MANIFEST.MF"
        printf 'LINES_RESIDENT=0: Nokia-MIDlet-no-exit left out\n'
    fi
    for pair in LINES_URL:Lines-Url LINES_TOKEN:Lines-Token; do
        value=$(env_value "${pair%%:*}")
        if [[ -n $value ]]; then
            printf '%s: %s\n' "${pair#*:}" "$value" >> "$PKG/MANIFEST.MF"
            printf 'Injected %s from lines.env\n' "${pair#*:}"
        else
            printf 'Warning: %s is empty in lines.env, not injected\n' "${pair%%:*}" >&2
        fi
    done
else
    printf 'Warning: no %s: no sync, card/cache only\n' "$ENV_FILE" >&2
fi
python3 "$P/tools/package_midlet.py" "$P" "$PKG" "$B" "$D" "$ARTIFACT"
