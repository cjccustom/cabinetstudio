#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
fixtures=mobile-exchange/fixtures
# Mirror the existing producer's output without depending on Chromium in the Swift test.
node --input-type=module - "$fixtures" "$scratch" <<'JS'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const [fixtures, scratch] = process.argv.slice(2);
const packet = join(scratch, 'packet');
mkdirSync(packet);
const map = JSON.parse(readFileSync(join(fixtures, 'desktop-export-map.json')));
const names = { proposal: '1 Proposal v1 as sent.pdf', drawings: '2 Drawings.pdf' };
const files = [];
function retain(name, bytes) {
  writeFileSync(join(packet, name), bytes);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  files.push({ name, sha256, note: 'Fictional consultation packet' });
  return { sha256 };
}
const design = retain('Cabinet Studio design (as sent).json',
  readFileSync(join(fixtures, 'cabinet-studio-design.json')));
const proposal = retain('1 Proposal v1 as sent.html', '<h1>Fictional issued proposal</h1>');
for (const asset of map.assets) {
  retain(names[asset.role] ?? asset.file, readFileSync(join(fixtures, asset.file)));
  asset.file = names[asset.role] ?? asset.file;
}
writeFileSync(join(packet, 'manifest.json'), JSON.stringify({ madeOn: '2026-11-30', design, proposal, files }));
writeFileSync(join(scratch, 'issue-map.json'), JSON.stringify(map));
JS
node mobile-exchange/adapter.mjs pack-consultation "$scratch/packet" "$scratch/issue-map.json" "$scratch/r1.csx" >/dev/null
node mobile-exchange/adapter.mjs pack "$fixtures/cabinet-studio-design.json" "$fixtures/commissioning-revision-map.json" "$scratch/r2.csx" >/dev/null
node --input-type=module - "$fixtures" "$scratch" <<'JS'
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const [fixtures, scratch] = process.argv.slice(2);
const map = JSON.parse(readFileSync(resolve(fixtures, 'commissioning-revision-map.json')));
map.previousProjectRevisionID = map.projectRevisionID;
map.projectRevisionID += ':relocated';
map.packageID += ':relocated';
const before = map.rooms[0];
map.rooms[0] = { ...before, retired: true };
map.rooms.push({ ...before, roomName: 'Relocated kitchen', floorName: 'Upper Level',
  location: { ...before.location, floorID: 'upper-level' } });
for (const source of map.assets) {
  writeFileSync(resolve(scratch, source.file), readFileSync(resolve(fixtures, source.file)));
}
writeFileSync(resolve(scratch, 'relocated-map.json'), JSON.stringify(map));
JS
node mobile-exchange/adapter.mjs pack "$fixtures/cabinet-studio-design.json" "$scratch/relocated-map.json" "$scratch/r3.csx" >/dev/null
swiftc -module-cache-path "$scratch/modules" \
    ios/Unified/ProjectWorkspace.swift ios/Unified/Exchange/{ConsultationExchange,ProjectExchange,SyncFeedProof}.swift \
    ios/Unified/ProjectIntegration/{ProjectPackage,ProjectCatalog,IntegratedProject,ReceivedScanReturns,SignedLabImport}.swift \
    ios/Mobile/Scan/{LegacyRoomScan,RoomPlanGeometry,RoomScanArchive,RoomScanLibrary,RoomScanPlanLayout}.swift \
    ios/Tests/MeetingBasisCheck.swift -o "$scratch/check"
sips -s format jpeg "$fixtures/photograph.png" --out "$scratch/photograph.jpg" >/dev/null
"$scratch/check" "$scratch/r1.csx" "$scratch/r2.csx" "$scratch/storage" \
    "$fixtures/issued-proposal.pdf" "$scratch/photograph.jpg" "$fixtures/photograph.png" "$scratch/r3.csx"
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

ipad_return=$(find "$scratch/storage/iPad Desktop Handoff" -name '*.csx' -print)
ipad_archive="$scratch/desktop-ipad-review"
ipad_token=$(node mobile-exchange/adapter.mjs review "$scratch/r1.csx" "$ipad_return" "$ipad_archive" |
    node -e 'const r = JSON.parse(require("fs").readFileSync(0)); if (r.status !== "preview" || r.scans !== 2 || r.visits !== 1) process.exit(1); console.log(r.approvalToken)')
node mobile-exchange/adapter.mjs approve "$scratch/r1.csx" "$ipad_return" "$ipad_archive" "$ipad_token" |
    node -e 'if (JSON.parse(require("fs").readFileSync(0)).status !== "approved") process.exit(1)'
echo "PASS desktop approved the single iPad return containing transferred iPhone scans"
