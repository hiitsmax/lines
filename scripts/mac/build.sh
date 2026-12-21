#!/bin/bash
# Builds Lines.app (scripts/mac/Lines.swift) into ~/Applications. Needs only the Command Line Tools.
# Icon: icon.png, from icon.svg (rsvg-convert -w 1024 -h 1024 icon.svg -o icon.png).
# The app opens http://127.0.0.1:8797, the Next server that com.hiitsmax.lines-next keeps running.
set -euo pipefail
cd "$(dirname "$0")"
APP=${1:-$HOME/Applications/Lines.app}
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT

rm -rf "$APP"; mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
swiftc -O -o "$APP/Contents/MacOS/Lines" Lines.swift

mkdir "$tmp/Lines.iconset"
for s in 16 32 128 256 512; do
  sips -z $s $s icon.png --out "$tmp/Lines.iconset/icon_${s}x${s}.png" >/dev/null
  sips -z $((s*2)) $((s*2)) icon.png --out "$tmp/Lines.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$tmp/Lines.iconset" -o "$APP/Contents/Resources/Lines.icns"

cat > "$APP/Contents/Info.plist" <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Lines</string>
  <key>CFBundleDisplayName</key><string>Lines</string>
  <key>CFBundleIdentifier</key><string>com.hiitsmax.lines-mac</string>
  <key>CFBundleExecutable</key><string>Lines</string>
  <key>CFBundleIconFile</key><string>Lines</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
EOF
codesign -s - --force "$APP" >/dev/null 2>&1
echo "Lines.app → $APP"
