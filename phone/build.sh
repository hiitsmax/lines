#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Builds Lines for the Nokia 301 (RM-840) with the s40homebrew SDK's tools (phone/sdk.lock names the commit).
#   S40_HOME=/path/to/s40/homebrew phone/build.sh        (the jar lands in $S40_HOME/dist/lines_mini/LinesMini.jar)
set -euo pipefail
if [[ -z ${S40_HOME:-} || ! -f ${S40_HOME:-}/tools/midlet_build.sh ]]; then
    printf 'S40_HOME must be the "homebrew" directory of a s40homebrew checkout (see phone/sdk.lock).\n' >&2
    printf 'Set it first: S40_HOME=/path/to/s40/homebrew phone/build.sh\n' >&2
    exit 1
fi
A=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
P=$(CDPATH='' cd -- "$S40_HOME" && pwd)
R=$(CDPATH='' cd -- "$P/.." && pwd)
APP=lines_mini
ARTIFACT=LinesMini
# shellcheck source=/dev/null
source "$P/tools/midlet_build.sh"
# vendor/: the SDK's TLS 1.2 client (Tls*.java), SecCore (record layout and checks, used by LinesSec, no prompts)
# and BgCore (reads setting 0x30, the background gate), copied from the SDK checkout's apps (see vendor/VENDOR.md).
SOURCES=("$A"/src/*.java "$A"/vendor/*.java)
compile_midlet
# Relay URL + token (phone.env: relay/start.sh writes the URL, relay.ts the token) go into the manifest and JAD.
# Values are never printed; the env file is parsed, not sourced.
PKG=$A
ENV_FILE=${LINES_ENV:-$HOME/.config/lines/phone.env}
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
            printf 'Injected %s from the env file\n' "${pair#*:}"
        else
            printf 'Warning: %s is empty in the env file, not injected\n' "${pair%%:*}" >&2
        fi
    done
else
    printf 'Warning: no %s: no sync, card/cache only\n' "$ENV_FILE" >&2
fi
python3 "$P/tools/package_midlet.py" "$P" "$PKG" "$B" "$D" "$ARTIFACT"
