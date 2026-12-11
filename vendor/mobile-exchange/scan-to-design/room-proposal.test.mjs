import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { approve, hash, inspect, packSelected, readJSON, review } from '../adapter.mjs';
import { normalizeRoomPlan, transformPoint } from './roomplan.mjs';
import { proposeRoom, readRoomPlanExchange, revalidateRoomProposal } from './room-proposal.mjs';

const fixture = name => fileURLToPath(new URL('../fixtures/' + name, import.meta.url));
const rad = Math.PI / 6;
const capturedFromDesign = yaw(rad, [15, 2, -8]);
const capturedOrigin = transformPoint(yaw(-rad), [-15, -2, 8]);
const matrix = yaw(-rad, capturedOrigin);
const time = '2026-12-09T12:00:00Z';
const reference = {
  project: { authority: 'synthetic', id: 'project' },
  location: { propertyID: 'site', floorID: 'first', roomID: 'kitchen' },
  issuedRevisionID: 'issue-1', issuedFingerprint: 'f'.repeat(64), scanID: 'scan', scanRevisionID: 'scan-1',
  usdzSHA256: 'a'.repeat(64), captureSpace: { id: 'shared', method: 'continuousARSession', verification: 'delegateObservedV2' },
};
const target = {
  project: reference.project, location: reference.location,
  issuedRevisionID: reference.issuedRevisionID, issuedFingerprint: reference.issuedFingerprint,
  design: { id: 'initial-design', revisionID: 'draft-1', room: { width: 150, height: 100, depth: 115 },
    openings: [], cabinets: [{ id: 'existing', wall: 'left', offset: 15 }] },
};
const alignment = { id: 'explicit-alignment', scanRevisionID: 'scan-1', matrix };

function yaw(angle, [x, y, z] = [0, 0, 0]) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, x, y, z, 1];
}

function feature(identifier, center, dimensions, angle = 0, extra = {}) {
  return { identifier, transform: yaw(rad + angle, transformPoint(capturedFromDesign, center)), dimensions, ...extra };
}

function syntheticRoom() {
  return {
    identifier: 'captured-room', story: 0,
    walls: [
      feature('right', [4, 1.25, 1.5], [3, 2.5, 0], Math.PI / 2),
      feature('back', [2, 1.25, 0], [4, 2.5, 0], Math.PI),
      feature('front', [2, 1.25, 3], [4, 2.5, 0]),
      feature('left', [0, 1.25, 1.5], [3, 2.5, 0], -Math.PI / 2),
    ],
    floors: [feature('floor', [2, 0, 1.5], [4, 0, 3], 0, {
      polygonCorners: [[-2, 0, -1.5], [2, 0, -1.5], [2, 0, 1.5], [-2, 0, 1.5]],
    })],
    doors: [feature('door', [1, 1, 0], [0.9, 2, 0], 0, { parentIdentifier: 'back' })],
    windows: [feature('window', [3, 1.5, 3], [0.6, 1, 0], Math.PI, { parentIdentifier: 'front' })],
    openings: [feature('passage', [0, 1, 2], [0.8, 2, 0], Math.PI / 2, { parentIdentifier: 'left' })],
    objects: [feature('furniture', [2, 0.5, 2], [1, 1, 0.5], 0, { category: { table: {} } })],
    futureFields: { example: ['preserve', null] },
  };
}

function normalized(room = syntheticRoom(), source = reference) {
  const bytes = Buffer.from(JSON.stringify(room));
  return normalizeRoomPlan(bytes, { ...source, jsonSHA256: hash(bytes) });
}

function equalInches(actual, meters) {
  assert.ok(Math.abs(actual - meters / 0.0254) < 1e-9, actual + ' inches for ' + meters + ' meters');
}

test('rotated capture produces deterministic dimensions and desktop opening offsets', () => {
  const room = syntheticRoom();
  const before = JSON.stringify(room);
  const scan = normalized(room);
  for (const wall of room.walls) wall.transform = [0, 4, 8, 12].map(index => wall.transform.slice(index, index + 4));
  const alternate = normalized(room);
  assert.deepEqual(alternate.features.map(f => f.transform), scan.features.map(f => f.transform));
  const proposal = proposeRoom(scan, target, alignment);
  assert.equal(proposal.kind, 'rectangular-preview');
  assert.deepEqual(proposeRoom(normalized(JSON.parse(before)), target, alignment), proposal);
  assert.deepEqual(scan.native.futureFields, room.futureFields);
  assert.throws(() => { scan.features[0].dimensionsMeters[0] = 0; }, TypeError);
  assert.deepEqual(scan.features.find(f => f.id === 'furniture').native.category, { table: {} });
  assert.equal(scan.source.captureSpace.verification, 'delegateObservedV2');
  for (const [index, length] of [4, 3, 2.5].entries()) {
    assert.equal(proposal.dimensions[index].estimate.standing, 'estimated');
    equalInches(proposal.dimensions[index].estimate.valueInches, length);
  }
  const [door, passage, window] = proposal.openings;
  assert.deepEqual([door.wall, passage.wall, window.wall], ['back', 'left', 'front']);
  assert.deepEqual([door.kind, passage.kind, window.kind], ['door', 'open', 'window']);
  for (const [actual, expected] of [[door.offset, 0.55], [passage.offset, 0.6], [window.offset, 0.7],
    [door.width, 0.9], [window.height, 1], [window.sill, 1]]) equalInches(actual, expected);
  assert.equal(proposal.existing.cabinets, 1);
  assert.equal(proposal.openings.find(o => o.featureID === 'door').parentID, 'back');
  assert.equal(target.design.cabinets[0].offset, 15);
});

test('unsupported geometry keeps source polygons, curves, hierarchy and estimated standing', () => {
  const mutations = [
    r => { r.walls[0].curve = { center: [1, 0], radius: 1, startAngle: { value: 0 }, endAngle: { value: 90 } }; },
    r => { r.walls[0].polygonCorners = [[-1.5, -1.25, 0], [1.5, -1.25, 0], [1.5, 1.25, 0], [-1.5, 0.6, 0]]; },
    r => { r.walls.push(feature('alcove', [1, 1.25, 2], [1, 2.5, 0], Math.PI / 4)); },
    r => { r.floors[0].polygonCorners.push([0, 0, 1]); },
    r => { r.walls[0] = feature('right', [4, 1.25, 1.5], [2.85, 2.5, 0], Math.PI / 2); },
  ];
  for (const change of mutations) {
    const room = syntheticRoom();
    change(room);
    const scan = normalized(room);
    assert.deepEqual(scan.native, room);
    assert.equal(scan.features.find(f => f.id === 'door').parentID, 'back');
    const proposal = proposeRoom(scan, target, alignment);
    assert.equal(proposal.kind, 'reference-only');
    assert.equal(proposal.standing, 'estimated');
    assert.deepEqual(proposal.dimensions, []);
  }
});

test('refuses absent or geometrically invalid opening parents and exposes overlapping openings', () => {
  const room = syntheticRoom();
  room.doors[0].parentIdentifier = 'missing';
  room.openings[0].parentIdentifier = 'right';
  room.windows.push(feature('duplicated-window', [3, 1.5, 3], [0.6, 1, 0], 0, { parentIdentifier: 'front' }));
  const proposal = proposeRoom(normalized(room), target, alignment);
  assert.equal(proposal.kind, 'reference-only');
  assert.deepEqual(proposal.issues.map(issue => issue.code),
    ['unresolved-opening-parent', 'opening-off-parent-plane', 'overlapping-captured-openings']);
  assert.equal(proposal.openings.some(o => o.featureID === 'door' || o.featureID === 'passage'), false);
});

test('binds review to exact capture, project, floor, issue, alignment, measurements and cabinet state', () => {
  const scan = normalized();
  const manual = { id: 'm1', designID: target.design.id, roomID: 'kitchen', subject: 'width', standing: 'manual',
    valueInches: 154, by: 'fictional owner', at: time, method: 'tape' };
  const verified = { ...manual, id: 'm2', standing: 'verified', valueInches: 153 };
  const proposal = proposeRoom(scan, target, alignment, [verified, manual]);
  assert.deepEqual(proposal.dimensions[0].observations.map(m => m.standing), ['manual', 'verified']);
  assert.equal(proposal.dimensions[0].requiresObservationReview, true);
  equalInches(proposal.dimensions[0].estimate.valueInches, 4);
  assert.deepEqual(revalidateRoomProposal(proposal, scan, target, alignment, [manual, verified]), proposal);
  const edited = structuredClone(target);
  edited.design.cabinets[0].offset++;
  assert.throws(() => revalidateRoomProposal(proposal, scan, edited, alignment, [manual, verified]), /changed/);
  edited.design.revisionID = 'draft-2';
  assert.throws(() => revalidateRoomProposal(proposal, scan, edited, alignment, [manual, verified]), /changed/);
  assert.throws(() => revalidateRoomProposal(proposal, scan, target, { ...alignment, id: 'new-align' },
    [manual, verified]), /changed/);
  assert.throws(() => revalidateRoomProposal(proposal, scan, target, alignment, [manual]), /changed/);
  const changed = normalized({ ...syntheticRoom(), story: 1 });
  assert.throws(() => revalidateRoomProposal(proposal, changed, target, alignment, [manual, verified]), /changed/);
  assert.throws(() => proposeRoom(scan, { ...target, issuedRevisionID: 'other-issue' }, alignment), /exact issued/);
  assert.throws(() => proposeRoom(scan, { ...target, issuedFingerprint: 'c'.repeat(64) }, alignment), /exact issued/);
  assert.throws(() => proposeRoom(scan, { ...target, project: { ...target.project, authority: 'other' } }, alignment), /exact issued/);
  assert.throws(() => proposeRoom(scan, { ...target, location: { ...target.location, floorID: 'second' } }, alignment), /exact issued/);
  assert.throws(() => proposeRoom(scan, target, { ...alignment, scanRevisionID: 'another-scan' }), /different scan/);
  assert.throws(() => proposeRoom(scan, target, alignment, [{ ...verified, roomID: 'wrong' }]), /different design or room/);
});

test('rejects mismatched original bytes, invalid rigid transforms, and duplicate native identities', () => {
  const room = syntheticRoom();
  assert.throws(() => normalizeRoomPlan(Buffer.from(JSON.stringify(room)), { ...reference, jsonSHA256: '0'.repeat(64) }),
    /does not match/);
  room.windows[0].identifier = 'door';
  assert.throws(() => normalized(room), /Duplicate native/);
  room.windows[0].transform[5] = 2;
  assert.throws(() => normalized(room), /right-handed rigid/);
  room.windows[0].dimensions[0] = Infinity;
  assert.throws(() => normalized(room), /Invalid window dimensions/);
});

function writePackage(path, manifest, ...attachments) {
  const bytes = Buffer.from(JSON.stringify(manifest));
  const header = Buffer.from('CSX2\n' + bytes.length.toString(16).padStart(8, '0') + '\n');
  writeFileSync(path, Buffer.concat([header, bytes, ...attachments]));
}

test('reads an existing CSX approval unchanged and checks original JSON and USDZ against exact issued base', t => {
  const root = mkdtempSync(join(tmpdir(), 'roomplan-proposal-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const issuedFile = join(root, 'issue.csx');
  const returned = join(root, 'return.csx');
  const archive = join(root, 'approved');
  mkdirSync(archive);
  const design = readJSON(fixture('cabinet-studio-design.json'));
  const config = readJSON(fixture('desktop-export-map.json'));
  packSelected(design, config, [fixture('issued-proposal.pdf'), fixture('issued-drawings.pdf')], issuedFile);
  const issued = inspect(issuedFile);
  const { format, project, projectRevisionID } = issued.manifest;
  const json = Buffer.from(JSON.stringify(syntheticRoom()));
  const model = Buffer.from('fictional USDZ original bytes for transport integrity');
  const asset = (id, role, mediaType, bytes) => ({ id, title: id, role, mediaType, byteCount: bytes.length, sha256: hash(bytes) });
  const manifest = {
    format, version: 2, direction: 'visitReturn', packageID: 'visit', createdAt: time, project, projectRevisionID,
    issuedFingerprint: issued.fingerprint,
    visits: [{ visitID: 'visit-1', revisionID: 'visit-1:r1', visitedAt: time, recordedAt: time,
      discussion: 'Fictional notes', decisions: '', issuedDocumentRevisionIDs: [], selections: [],
      measurements: [], utilities: [], followUps: [] }],
    scans: [{ scanID: 'scan', revisionID: 'r1', recordedAt: time, format: 'roomPlan', standing: 'estimated',
      location: issued.manifest.snapshot.rooms[0].location, jsonAssetID: 'json', usdzAssetID: 'model' }],
    assets: [asset('json', 'scanJSON', 'application/json', json), asset('model', 'scanUSDZ', 'model/vnd.usdz+zip', model)],
  };
  writePackage(returned, manifest, json, model);
  const preview = review(issuedFile, returned, archive);
  const result = approve(issuedFile, returned, archive, preview.approvalToken);
  const approvedPath = join(archive, result.fingerprint + '.csx');
  const preserved = readFileSync(approvedPath);
  const scan = readRoomPlanExchange(issuedFile, approvedPath, 'r1');
  assert.equal(scan.source.jsonSHA256, hash(json));
  assert.equal(scan.source.usdzSHA256, hash(model));
  assert.equal(scan.source.issuedFingerprint, issued.fingerprint);
  assert.deepEqual(readFileSync(approvedPath), preserved);
  assert.throws(() => readRoomPlanExchange(issuedFile, approvedPath, 'r2'), /not in the selected return/);
  assert.equal(review(issuedFile, returned, archive).status, 'duplicate');
  writePackage(returned, { ...manifest, direction: 'scanTransfer', packageID: 'scans', visits: [] }, json, model);
  assert.deepEqual(readRoomPlanExchange(issuedFile, returned, 'r1'), scan);
  writePackage(returned, { ...manifest, issuedFingerprint: '0'.repeat(64) }, json, model);
  assert.throws(() => readRoomPlanExchange(issuedFile, returned, 'r1'), /different issued package bytes/);
  writePackage(returned, manifest, json, Buffer.alloc(model.length, 1));
  assert.throws(() => readRoomPlanExchange(issuedFile, returned, 'r1'), /Attachment SHA-256 mismatch/);
});
