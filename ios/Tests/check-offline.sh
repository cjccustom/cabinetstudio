#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
cat > "$scratch/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
    <key>CFBundleIdentifier</key><string>com.cjccustomcarpentry.shopclock.offline-test</string>
    <key>AppGroup</key><string>com.cjccustomcarpentry.shopclock.offline-test.$(basename "$scratch")</string>
    <key>ClockMode</key><string>demo</string>
</dict></plist>
PLIST
xcrun swiftc -swift-version 5 -D DEBUG \
    ShopClock/Shared/Models.swift ShopClock/Shared/ClockStore.swift ShopClock/Shared/DemoClock.swift \
    Tests/ClockOfflineReplay.swift \
    -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker "$scratch/Info.plist" \
    -o "$scratch/offline"
"$scratch/offline" queue "$scratch/preferences.plist"
"$scratch/offline" replay "$scratch/preferences.plist"
