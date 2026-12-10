import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { hash } from '../adapter.mjs';
import { normalizeRoomPlan } from './roomplan.mjs';
import { alignRoomReferences } from './floor-alignment.mjs';
import { digestJSON, proposeRoom } from './room-proposal.mjs';
import { compareFieldMeasurements, measurementScope } from './field-review.mjs';
import { applyRoomApplication, planRoomApplication, undoRoomApplication } from './room-application.mjs';

const realWireFixture = file => readFileSync(new URL('./fixtures/' + file, import.meta.url));
const roomJSON = realWireFixture('catalyst-room.json');
const source = {
  project: { authority: 'fictional-space', id: 'project' },
  location: { propertyID: 'site', floorID: 'main', roomID: 'kitchen' },
  issuedRevisionID: 'issue', issuedFingerprint: 'e'.repeat(64), scanID: 'scan', scanRevisionID: 'r1',
  captureSpace: { id: 'ar-space', method: 'continuousARSession', verification: 'delegateObservedV2' },
  usdzSHA256: 'd'.repeat(64),
};
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function read(bytes = roomJSON, reference = source) {
  return normalizeRoomPlan(bytes, { ...reference, jsonSHA256: hash(bytes) });
}

function editBytes(bytes, mutate) {
  const copy = JSON.parse(bytes);
  mutate(copy);
  return Buffer.from(JSON.stringify(copy));
}

test('consumes Apple Catalyst CapturedRoom encoding without a root UUID and retains native curve units', () => {
  const scan = read();
  assert.equal(scan.nativeRoomID, null);
  assert.equal(scan.nativeVersion, 2);
  assert.deepEqual(scan.nativeReferenceOrigin, identity);
  const window = scan.features.find(feature => feature.kind === 'window');
  assert.ok(scan.features.some(feature => feature.id === window.parentID && feature.kind === 'wall'));
  const floor = scan.features.find(feature => feature.kind === 'floor');
  assert.deepEqual(floor.cornersCaptureMeters, [[0, 0, 0], [4, 0, 0], [4, 0, 3], [0, 0, 3]]);
  const curved = read(realWireFixture('catalyst-curved-room.json'));
  const wall = curved.features.find(feature => feature.arcRadians);
  assert.equal(wall.arcRadians.radiusMeters, 2);
  assert.equal(wall.arcRadians.start, Math.PI / 12);
  assert.equal(wall.arcRadians.end, Math.PI / 2);
  assert.throws(() => read(editBytes(roomJSON, room => { room.rooms = []; })), /individual CapturedRoom/);
});

function neighbor(revision, location, captureSpace = source.captureSpace, bytes = roomJSON) {
  return read(bytes, { ...source, scanRevisionID: revision, location: { ...source.location, ...location }, captureSpace });
}

test('aligns verified rooms only within an exact issued property and floor', () => {
  const first = read();
  const second = neighbor('r2', { roomID: 'pantry' });
  const upper = neighbor('r3', { floorID: 'upper', roomID: 'office' });
  const independent = neighbor('r4', { roomID: 'hall' }, { ...source.captureSpace, verification: null });
  const changedOrigin = neighbor('r5', { roomID: 'den' }, source.captureSpace, editBytes(roomJSON, room => {
    room.referenceOriginTransform[12] = 1;
  }));
  const [main, upstairs] = alignRoomReferences([first, second, upper, independent, changedOrigin]);
  const group = main.groups.find(item => item.rooms.length === 2);
  assert.equal(group.standing, 'verified-shared');
  assert.equal(group.frame.kind, 'capture');
  assert.deepEqual(main.groups.map(item => item.rooms.length).sort(), [1, 1, 2]);
  assert.equal(upstairs.groups.length, 1);
  assert.equal(upstairs.groups[0].frame.kind, 'capture');
  const offset = identity.slice();
  offset[12] = 10;
  const anchor = { id: 'floor-transform', scanRevisionID: 'r1', jsonSHA256: first.source.jsonSHA256,
    floorIdentity: main.identity, matrix: offset };
  const [placed, sameUpper] = alignRoomReferences([second, upper, independent, changedOrigin, first], [anchor]);
  const moved = placed.groups.find(item => item.rooms.length === 2);
  for (const [index, room] of moved.rooms.entries()) {
    assert.equal(room.features[0].center[0], group.rooms[index].features[0].center[0] + 10);
  }
  assert.deepEqual(upstairs, sameUpper);
  assert.equal(placed.groups.find(item => item.originID === 'r4').frame.kind, 'capture');
  assert.throws(() => alignRoomReferences([first, upper], [{ ...anchor, floorIdentity: upstairs.identity }]), /exact archive and floor/);
  assert.throws(() => alignRoomReferences([first, second], [anchor, {
    ...anchor, scanRevisionID: 'r2', jsonSHA256: second.source.jsonSHA256, matrix: identity,
  }]), /Conflicting alignments/);
});

function context(overrides = {}) {
  const scan = read();
  const alignment = { id: 'alignment', scanRevisionID: 'r1', matrix: identity };
  const design = {
    id: 'design', revisionID: 'before', room: { width: 150, depth: 115, height: 98 },
    cabinets: [{ id: 'base', wall: 'back', width: 24, depth: 24, height: 36, offset: 8, elevation: 0 }],
    openings: [], ...overrides,
  };
  const target = { ...measurementScope(source), design };
  const reviewedProposal = proposeRoom(scan, target, alignment);
  assert.equal(reviewedProposal.kind, 'rectangular-preview');
  return { scan, alignment, target, reviewedProposal };
}

function observation(measurementID, subject, value, unit, standing) {
  const record = { visitRevisionID: 'visit-1', measurementID, returnFingerprint: 'a'.repeat(64) };
  return { subject, value, unit, standing, record, scope: measurementScope(source),
    id: digestJSON([record.visitRevisionID, record.measurementID]),
    instrument: 'tape', observer: standing === 'verified' ? 'Fictional surveyor' : '',
    verifiedAt: standing === 'verified' ? '2026-12-09T12:00:00Z' : null,
    reference: 'Opening left corner to marked opposite return',
  };
}

function inputFor(model, subject = 'height', value = 97) {
  const reading = observation('chosen', subject, value, 'in', 'verified');
  const other = observation('alternate', subject, value + 0.1, 'in', 'verified');
  const manual = observation('entered', subject, value + 1, 'in', 'manual');
  const observations = [manual, other, reading];
  const comparison = compareFieldMeasurements(model.reviewedProposal, observations);
  const choices = { comparisonSHA256: comparison.comparisonSHA256,
    entries: ['width', 'depth', 'height'].map(field => field === subject
      ? { subject: field, action: 'use-verified', observationID: reading.id, reason: 'Verified against the marked points' }
      : { subject: field, action: 'keep-design' }),
  };
  return { ...model, observations, choices };
}

test('shows scan and field differences and requires explicit verified selection with a reason', () => {
  const model = context();
  const input = inputFor(model);
  const comparison = compareFieldMeasurements(model.reviewedProposal, input.observations);
  const height = comparison.rows.find(row => row.subject === 'height');
  assert.equal(height.estimate.standing, 'estimated');
  assert.equal(height.scanDisagreement, true);
  assert.equal(height.verifiedDisagreement, true);
  assert.ok(height.field.every(row => Number.isFinite(row.deltaFromScanInches)));
  const inReading = observation('in', 'depth', 1, 'in', 'verified');
  const metricReading = observation('mm', 'depth', 25.4, 'mm', 'verified');
  assert.equal(compareFieldMeasurements(model.reviewedProposal, [inReading, metricReading])
    .rows.find(row => row.subject === 'depth').verifiedDisagreement, false);
  const invalidChoice = structuredClone(input);
  invalidChoice.choices.entries[2].observationID = input.observations[0].id;
  assert.throws(() => planRoomApplication(invalidChoice), /exact field-verified/);
  invalidChoice.choices.entries[2] = { subject: 'height', action: 'keep-design' };
  assert.throws(() => planRoomApplication(invalidChoice), /Explain each/);
  assert.throws(() => compareFieldMeasurements(model.reviewedProposal,
    [{ ...metricReading, scope: { ...metricReading.scope, location: { ...source.location, floorID: 'wrong' } } }]), /different issued room/);
});

test('applies exact verified dimensions deterministically and undoes only the untouched applied revision', () => {
  const input = inputFor(context());
  const action = planRoomApplication(input);
  assert.equal(action.changed, true);
  assert.deepEqual(action.conflicts, []);
  const applied = applyRoomApplication(action, input);
  assert.deepEqual(applyRoomApplication(action, { ...input, observations: [...input.observations].reverse() }), applied);
  assert.equal(applied.design.room.height, 97);
  assert.deepEqual(applied.design.cabinets, input.target.design.cabinets);
  assert.deepEqual(applied.design.openings, input.target.design.openings);
  assert.equal(input.target.design.room.height, 98);
  const restored = undoRoomApplication(applied.design, applied.receipt);
  assert.deepEqual(restored.room, input.target.design.room);
  assert.notEqual(restored.revisionID, input.target.design.revisionID);
  assert.throws(() => undoRoomApplication({ ...applied.design, room: { ...applied.design.room, height: 99 } }, applied.receipt),
    /exact applied revision/);
  assert.throws(() => applyRoomApplication(action, { ...input, target: { ...input.target, design: restored } }), /changed since review/);
});

test('rejects room edits that move cabinets, collide, cross an opening or modify sloped rooms', () => {
  const base = context().target.design.cabinets[0];
  const widthEdit = inputFor(context({ cabinets: [{ ...base, wall: 'right' }] }), 'width', 149);
  const move = planRoomApplication(widthEdit);
  assert.equal(move.conflicts[0].code, 'cabinet-would-move');
  assert.throws(() => applyRoomApplication(move, widthEdit), /Resolve room application conflicts/);
  const layout = context({
    room: { width: 150, depth: 115, height: 98, slopes: { back: { knee: 84, pitch: 4 } } },
    cabinets: [base, { ...base, id: 'collision', offset: 20 }, { ...base, id: 'tall', offset: 90, height: 98 }],
    openings: [{ id: 'door', wall: 'back', offset: 8, width: 30, height: 80, sill: 0 }],
  });
  const collision = planRoomApplication(inputFor(layout));
  for (const code of ['cabinet-collision', 'cabinet-opening-collision', 'cabinet-outside-room', 'existing-sloped-room']) {
    assert.ok(collision.conflicts.some(issue => issue.code === code), code);
  }
});
