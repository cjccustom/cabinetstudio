#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
fixtures=mobile-exchange/fixtures
node mobile-exchange/adapter.mjs pack "$fixtures/cabinet-studio-design.json" "$fixtures/desktop-export-map.json" "$scratch/issued.csx" >/dev/null
swiftc -module-cache-path "$scratch/modules" \
  ios/Unified/ProjectWorkspace.swift ios/Unified/Exchange/{ConsultationExchange,ProjectExchange}.swift \
  ios/Unified/ProjectIntegration/ProjectPackage.swift \
  ios/Mobile/Scan/{LegacyRoomScan,RoomPlanGeometry,RoomScanArchive,RoomScanLibrary}.swift \
  ios/Tests/FieldMeasurementCheck.swift -o "$scratch/check"
"$scratch/check" "$scratch"
node --input-type=module - "$scratch" <<'JS'
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { inspect, review, approve } from './mobile-exchange/adapter.mjs';
import { readFieldObservations } from './mobile-exchange/scan-to-design/field-review.mjs';
const scratch = process.argv[2];
const issued = join(scratch, 'issued.csx');
const returned = join(scratch, 'return.csx');
const archive = join(scratch, 'approved');
const location = inspect(issued).manifest.snapshot.rooms[0].location;
const preview = review(issued, returned, archive);
const approval = approve(issued, returned, archive, preview.approvalToken);
const approvedFile = join(archive, approval.fingerprint + '.csx');
const rows = readFieldObservations(issued, [approvedFile, approvedFile], location);
assert.deepEqual(rows.map(row => row.standing).sort(), ['manual', 'verified']);
assert.equal(rows.find(row => row.standing === 'verified').value, 3810);
assert.equal(rows.find(row => row.standing === 'verified').observer, 'Fictional surveyor');
assert.deepEqual(readFileSync(approvedFile), readFileSync(returned));
const corrupt = inspect(returned).manifest;
delete corrupt.visits[0].measurements[1].fieldObservation.verifiedAt;
const bytes = Buffer.from(JSON.stringify(corrupt));
const invalid = join(scratch, 'invalid.csx');
writeFileSync(invalid, Buffer.concat([Buffer.from('CSX2\n' + bytes.length.toString(16).padStart(8, '0') + '\n'), bytes]));
assert.throws(() => inspect(invalid), /Invalid UTC timestamp/);
console.log('PASS Node approval retains exact bytes and excludes unstructured legacy claims from verified comparison');
JS
