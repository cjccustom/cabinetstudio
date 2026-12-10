import { hash } from '../adapter.mjs';

const surfaceLists = {
  walls: 'wall', doors: 'door', windows: 'window', openings: 'opening',
  floors: 'floor', ceilings: 'ceiling', objects: 'object',
};
const identifier = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const sha256 = /^[a-f0-9]{64}$/;
const rigidTolerance = 1e-4;
const decoder = new TextDecoder('utf-8', { fatal: true });

export function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

export function requireID(value, name) {
  requireValue(typeof value === 'string' && identifier.test(value), 'Invalid ' + name);
  return value;
}

export function requireDigest(value, name) {
  requireValue(typeof value === 'string' && sha256.test(value), 'Invalid ' + name);
  return value;
}

export const dot = (a, b) => a.reduce((sum, value, index) => sum + value * b[index], 0);
const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];
const close = (a, b) => Math.abs(a - b) <= rigidTolerance;

function vector(value, size, name) {
  requireValue(Array.isArray(value) && value.length === size && value.every(Number.isFinite), 'Invalid ' + name);
  return [...value];
}

export function rigidMatrix(input, name = 'surface transform') {
  const value = Array.isArray(input) && input.length === 4
    ? input.flatMap(column => vector(column, 4, name)) : vector(input, 16, name);
  const axes = [value.slice(0, 3), value.slice(4, 7), value.slice(8, 11)];
  requireValue([3, 7, 11].every(index => value[index] === 0) && value[15] === 1 &&
    axes.every(axis => close(dot(axis, axis), 1)) &&
    close(dot(axes[0], axes[1]), 0) && close(dot(axes[0], axes[2]), 0) && close(dot(axes[1], axes[2]), 0) &&
    close(dot(cross(axes[0], axes[1]), axes[2]), 1), 'Expected a right-handed rigid ' + name);
  return value;
}

export function transformPoint(matrix, [x, y, z]) {
  const point = [0, 1, 2].map(i => matrix[i] * x + matrix[i + 4] * y + matrix[i + 8] * z + matrix[i + 12]);
  requireValue(point.every(Number.isFinite), 'Transformed coordinate is out of range');
  return point;
}

function arcInRadians(curve) {
  if (!curve || !Array.isArray(curve.center) || curve.center.length !== 2 ||
      !curve.center.every(Number.isFinite) || !Number.isFinite(curve.radius) || curve.radius <= 0) return null;
  const radians = angle => {
    const factor = new Map([['°', Math.PI / 180], ['rad', 1], ['grad', Math.PI / 200], ['rev', Math.PI * 2]])
      .get(angle?.unit?.symbol);
    return factor && Number.isFinite(angle.value) ? angle.value * factor : NaN;
  };
  const start = radians(curve.startAngle), end = radians(curve.endAngle);
  return [start, end].every(Number.isFinite)
    ? { centerLocalXZ: [...curve.center], radiusMeters: curve.radius, start, end } : null;
}

function normalizeFeature(raw, kind) {
  const id = requireID(raw?.identifier, kind + ' identifier');
  const parentID = raw.parentIdentifier == null ? null : requireID(raw.parentIdentifier, 'parent identifier');
  const dimensionsMeters = vector(raw.dimensions, 3, kind + ' dimensions');
  requireValue(dimensionsMeters.every(size => size >= 0), 'Negative ' + kind + ' dimensions');
  const transform = rigidMatrix(raw.transform);
  let corners = raw.polygonCorners ?? [];
  requireValue(Array.isArray(corners) && corners.length <= 4096, 'Invalid surface polygon');
  corners = corners.map(point => vector(point, 3, 'polygon point'));
  const curve = raw.curve ?? null;
  requireValue(curve === null || (typeof curve === 'object' && !Array.isArray(curve)), 'Invalid surface curve');
  const width = dimensionsMeters[0] / 2;
  return {
    id, kind, parentID, dimensionsMeters, transform, curve, arcRadians: arcInRadians(curve),
    centerCaptureMeters: transformPoint(transform, [0, 0, 0]),
    axisEndsCaptureMeters: [-width, width].map(x => transformPoint(transform, [x, 0, 0])),
    cornersLocalMeters: corners,
    cornersCaptureMeters: corners.map(point => transformPoint(transform, point)),
    native: raw,
  };
}

function sourceReference(source) {
  const { project, location, captureSpace } = source;
  requireValue(captureSpace == null || (captureSpace.method === 'continuousARSession' &&
    [null, undefined, 'continuousTrackingV1', 'delegateObservedV2'].includes(captureSpace.verification)),
  'Invalid capture space');
  return {
    project: { authority: requireID(project?.authority, 'project authority'), id: requireID(project?.id, 'project ID') },
    location: Object.fromEntries(['propertyID', 'floorID', 'roomID'].map(key => [key, requireID(location?.[key], key)])),
    issuedRevisionID: requireID(source.issuedRevisionID, 'issued revision'),
    issuedFingerprint: requireDigest(source.issuedFingerprint, 'issued fingerprint'),
    scanID: requireID(source.scanID, 'scan ID'),
    scanRevisionID: requireID(source.scanRevisionID, 'scan revision'),
    jsonSHA256: requireDigest(source.jsonSHA256, 'RoomPlan JSON digest'),
    usdzSHA256: requireDigest(source.usdzSHA256, 'RoomPlan USDZ digest'),
    captureSpace: captureSpace == null ? null : {
      id: requireID(captureSpace.id, 'capture space ID'), method: captureSpace.method,
      verification: captureSpace.verification ?? null,
    },
  };
}

function freezeGeometry(value) {
  const pending = [value];
  while (pending.length) {
    const item = pending.pop();
    if (!item || typeof item !== 'object' || Object.isFrozen(item)) continue;
    for (const child of Object.values(item)) pending.push(child);
    Object.freeze(item);
  }
  return value;
}

/** Accept original bytes plus their approved archive identity. Derived geometry stays in meters. */
export function normalizeRoomPlan(bytes, reference) {
  const source = sourceReference(reference);
  requireValue(bytes instanceof Uint8Array && bytes.length <= 32 * 1024 * 1024 &&
    hash(bytes) === source.jsonSHA256, 'RoomPlan JSON does not match the approved capture');
  const room = JSON.parse(decoder.decode(bytes));
  requireValue(room && typeof room === 'object' && !Array.isArray(room), 'Invalid CapturedRoom JSON');
  requireValue(room.rooms == null, 'Supply an individual CapturedRoom, not an aggregate structure');
  const nativeRoomID = room.identifier == null ? null : requireID(room.identifier, 'native room identifier');
  const nativeReferenceOrigin = room.referenceOriginTransform == null ? null
    : rigidMatrix(room.referenceOriginTransform, 'native reference origin');
  requireValue(room.version == null || (Number.isSafeInteger(room.version) && room.version > 0), 'Invalid native RoomPlan version');
  requireValue(room.story == null || Number.isSafeInteger(room.story), 'Invalid native story');
  requireValue(Array.isArray(room.walls) && room.walls.length > 0, 'RoomPlan room has no walls');
  const features = Object.entries(surfaceLists).flatMap(([list, kind]) => {
    const entries = room[list] ?? [];
    requireValue(Array.isArray(entries) && entries.length <= 4096, 'Invalid RoomPlan ' + list);
    return entries.map(item => normalizeFeature(item, kind));
  }).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  requireValue(new Set(features.map(feature => feature.id)).size === features.length, 'Duplicate native feature identifier');
  return freezeGeometry({
    schemaVersion: 1, parserVersion: 'roomplan-json-v2', units: 'm', standing: 'estimated',
    source, nativeRoomID, nativeStory: room.story ?? null, nativeVersion: room.version ?? null,
    nativeReferenceOrigin, features, native: room,
  });
}
