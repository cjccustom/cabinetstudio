#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
for mode in demo portal; do
    cat > "$scratch/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>com.cjccustomcarpentry.shopclock.smoke</string>
  <key>AppGroup</key><string>com.cjccustomcarpentry.shopclock.smoke.$(basename "$scratch")</string>
  <key>ClockMode</key><string>$mode</string>
</dict></plist>
PLIST
    if [ "$mode" = demo ]; then set -- -D DEBUG; else set --; fi
    xcrun swiftc -swift-version 5 "$@" \
        ShopClock/Shared/Models.swift ShopClock/Shared/ClockStore.swift ShopClock/Shared/DemoClock.swift \
        Tests/ClockDemoSmoke.swift \
        -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker "$scratch/Info.plist" \
        -o "$scratch/clock-smoke"
    if [ "$mode" = demo ]; then
        "$scratch/clock-smoke"
    else
        "$scratch/clock-smoke" --portal-disabled
    fi
done
