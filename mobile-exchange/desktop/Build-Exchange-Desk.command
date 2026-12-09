#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
app="$PWD/Cabinet Studio Exchange.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources/desktop"
cache=$(mktemp -d)
trap 'rm -rf "$cache"' EXIT
xcrun swiftc -parse-as-library -target "$(uname -m)-apple-macos14.0" -O -module-cache-path "$cache" "$@" ExchangeDesk.swift DesktopSyncPanel.swift ../../ios/Unified/Exchange/{LabSyncIdentity,NetworkSyncLab,SyncFeedProof}.swift -o "$app/Contents/MacOS/ExchangeDesk"
cp workspace.mjs workspace-identity.mjs "$app/Contents/Resources/desktop/"
cp ../adapter.mjs "$app/Contents/Resources/"
cat > "$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>com.cjccustomcarpentry.cabinetstudio.exchange-desk</string>
  <key>CFBundleExecutable</key><string>ExchangeDesk</string>
  <key>CFBundleName</key><string>Cabinet Studio Exchange</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleVersion</key><string>2</string>
  <key>CFBundleShortVersionString</key><string>0.2</string>
  <key>NSLocalNetworkUsageDescription</key><string>Exchange Desk connects to the owner’s isolated local exchange lab.</string>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
</dict></plist>
PLIST
printf 'Built %s\n' "$app"
