#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
xcrun swiftc -swift-version 5 -module-cache-path "$scratch/modules" Mobile/Scan/LegacyRoomScan.swift Mobile/Scan/RoomScanArchive.swift \
    Mobile/Scan/RoomScanLibrary.swift Mobile/Scan/RoomScanPlanLayout.swift \
    Mobile/Scan/RoomPlanGeometry.swift Mobile/Scan/RoomCaptureLifecycle.swift \
    Tests/RoomScanFoundation.swift -o "$scratch/check-room-scan"
"$scratch/check-room-scan" Tests/Fixtures/RoomScan "$scratch/archive"
