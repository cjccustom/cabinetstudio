#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
fixtures=mobile-exchange/fixtures
node mobile-exchange/adapter.mjs pack "$fixtures/cabinet-studio-design.json" "$fixtures/desktop-export-map.json" "$scratch/r1.csx" >/dev/null
node mobile-exchange/adapter.mjs pack "$fixtures/cabinet-studio-design.json" "$fixtures/commissioning-revision-map.json" "$scratch/r2.csx" >/dev/null
swiftc -module-cache-path "$scratch/modules" \
    ios/Unified/ProjectWorkspace.swift ios/Unified/Exchange/{ConsultationExchange,ProjectExchange}.swift \
    ios/Unified/ProjectIntegration/{ProjectPackage,ProjectCatalog,IntegratedProject}.swift \
    ios/Mobile/Scan/{LegacyRoomScan,RoomPlanGeometry,RoomScanArchive,RoomScanLibrary,RoomScanPlanLayout}.swift \
    ios/Tests/MeetingBasisCheck.swift -o "$scratch/check"
sips -s format jpeg "$fixtures/photograph.png" --out "$scratch/photograph.jpg" >/dev/null
"$scratch/check" "$scratch/r1.csx" "$scratch/r2.csx" "$scratch/storage" \
    "$fixtures/issued-proposal.pdf" "$scratch/photograph.jpg"
returned=$(find "$scratch/storage/Exported" -name '*.csx' -print)
archive="$scratch/desktop-review"
if node mobile-exchange/adapter.mjs review "$scratch/r2.csx" "$returned" "$archive" >/dev/null 2>&1; then
    echo "Desktop incorrectly approved the newer issued revision for the R1 return" >&2
    exit 1
fi
token=$(node mobile-exchange/adapter.mjs review "$scratch/r1.csx" "$returned" "$archive" |
    node -e 'const r = JSON.parse(require("fs").readFileSync(0)); if (r.status !== "preview") process.exit(1); console.log(r.approvalToken)')
node mobile-exchange/adapter.mjs approve "$scratch/r1.csx" "$returned" "$archive" "$token" |
    node -e 'if (JSON.parse(require("fs").readFileSync(0)).status !== "approved") process.exit(1)'
echo "PASS standalone desktop review rejected the newer issue and accepted the exact issued base"
node mobile-exchange/adapter.mjs review "$scratch/r1.csx" "$returned" "$archive" |
    node -e 'if (JSON.parse(require("fs").readFileSync(0)).status !== "duplicate") process.exit(1)'
echo "PASS desktop replay is a duplicate"
