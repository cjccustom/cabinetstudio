import { closeSync, openSync, readSync } from 'node:fs';
import { hash, inspect, validateReturnAgainst } from '../adapter.mjs';
import { normalizeRoomPlan, requireID, requireValue, rigidMatrix, transformPoint } from './roomplan.mjs';

const metersPerInch = 0.0254;
const toleranceMeters = 0.02;
const axisTolerance = Math.sin(0.5 * Math.PI / 180);
const openingKinds = new Set(['door', 'window', 'opening']);
const roomFields = ['width', 'depth', 'height'];
const locationFields = ['propertyID', 'floorID', 'roomID'];
const near = (a, b) => Math.abs(a - b) <= toleranceMeters;
const inches = meters => meters / metersPerInch;
export const digestJSON = value => hash(JSON.stringify(value, (_, entry) =>
  entry && typeof entry === 'object' && !Array.isArray(entry)
    ? Object.fromEntries(Object.keys(entry).sort().map(key => [key, entry[key]])) : entry));
const span = (points, axis) => {
  const values = points.map(point => point[axis]);
  return [Math.min(...values), Math.max(...values)];
};

export function readRoomPlanExchange(issuedFile, returnFile, revisionID) {
  const issued = inspect(issuedFile);
  const { manifest, offsets } = inspect(returnFile);
  validateReturnAgainst(issued, manifest);
  requireValue(manifest.issuedFingerprint === issued.fingerprint, 'Return needs an explicit exact issued fingerprint');
  const scan = manifest.scans.find(entry => entry.revisionID === revisionID);
  requireValue(scan?.format === 'roomPlan', 'RoomPlan revision not in the selected return');
  const original = manifest.assets.find(asset => asset.id === scan.jsonAssetID);
  const model = manifest.assets.find(asset => asset.id === scan.usdzAssetID);
  requireValue(original.byteCount <= 32 * 1024 * 1024, 'RoomPlan JSON exceeds 32 MiB');
  const bytes = Buffer.alloc(original.byteCount);
  const file = openSync(returnFile, 'r');
  try {
    const offset = offsets.get(original.id);
    let read = 0;
    while (read < bytes.length) {
      const count = readSync(file, bytes, read, bytes.length - read, offset + read);
      requireValue(count > 0, 'RoomPlan JSON changed while reading');
      read += count;
    }
  } finally { closeSync(file); }
  return normalizeRoomPlan(bytes, {
    project: manifest.project, location: scan.location, issuedRevisionID: manifest.projectRevisionID,
    issuedFingerprint: issued.fingerprint, scanID: scan.scanID, scanRevisionID: scan.revisionID,
    jsonSHA256: original.sha256, usdzSHA256: model.sha256, captureSpace: scan.captureSpace,
  });
}

function placeGeometry(scan, alignment) {
  requireID(alignment?.id, 'alignment ID');
  requireValue(alignment.scanRevisionID === scan.source.scanRevisionID, 'Alignment is for a different scan revision');
  const matrix = rigidMatrix(alignment.matrix, 'capture-to-design transform');
  requireValue(Math.abs(matrix[4]) < 1e-4 && Math.abs(matrix[5] - 1) < 1e-4 &&
    Math.abs(matrix[6]) < 1e-4, 'Room alignment must keep Y up');
  const place = point => transformPoint(matrix, point);
  return {
    alignment: { id: alignment.id, scanRevisionID: alignment.scanRevisionID, matrix },
    features: scan.features.map(feature => {
      const local = point => place(transformPoint(feature.transform, point));
      const halfWidth = feature.dimensionsMeters[0] / 2;
      const halfHeight = feature.dimensionsMeters[1] / 2;
      return {
        ...feature, center: place(feature.centerCaptureMeters), axisEnds: feature.axisEndsCaptureMeters.map(place),
        verticalEnds: [-halfHeight, halfHeight].map(y => local([0, y, 0])),
        corners: feature.cornersCaptureMeters.map(place), up: local([0, 1, 0]),
      };
    }),
  };
}

function straightBox(feature) {
  const [width, height] = feature.dimensionsMeters;
  const up = feature.up.map((value, i) => value - feature.center[i]);
  const level = Math.abs(feature.axisEnds[0][1] - feature.axisEnds[1][1]) <= width * axisTolerance;
  const vertical = Math.abs(up[0]) <= axisTolerance && Math.abs(up[2]) <= axisTolerance && up[1] >= 1 - axisTolerance;
  if (feature.curve || !level || !vertical || width <= 0 || height <= 0) return false;
  if (!feature.corners.length) return true;
  const expected = [-width / 2, width / 2].flatMap(x => [-height / 2, height / 2].map(y => [x, y, 0]));
  return feature.corners.length === 4 && expected.every(point => feature.cornersLocalMeters.some(corner =>
    point.every((value, axis) => near(value, corner[axis]))));
}

function rectangularBounds(features) {
  const walls = features.filter(feature => feature.kind === 'wall');
  if (walls.length !== 4 || !walls.every(straightBox)) return null;
  const pairs = [0, 2].map(normal => walls.filter(wall => {
    const [a, b] = wall.axisEnds;
    return Math.abs(b[normal] - a[normal]) <= wall.dimensionsMeters[0] * axisTolerance;
  }).sort((a, b) => a.center[normal] - b.center[normal]));
  if (pairs.some(pair => pair.length !== 2)) return null;
  const [[left, right], [back, front]] = pairs;
  const [minX, maxX] = [left.center[0], right.center[0]];
  const [minZ, maxZ] = [back.center[2], front.center[2]];
  const [bottom, top] = span(back.verticalEnds, 1);
  if (maxX - minX <= toleranceMeters || maxZ - minZ <= toleranceMeters || top - bottom <= toleranceMeters) return null;
  const spansMatch = (wall, axis, min, max) => {
    const [start, end] = span(wall.axisEnds, axis);
    const [base, cap] = span(wall.verticalEnds, 1);
    return near(start, min) && near(end, max) && near(base, bottom) && near(cap, top);
  };
  if (!pairs[0].every(wall => spansMatch(wall, 2, minZ, maxZ)) ||
      !pairs[1].every(wall => spansMatch(wall, 0, minX, maxX))) return null;
  const horizontalPlanes = features.filter(feature => feature.kind === 'floor' || feature.kind === 'ceiling');
  const cornersMatch = plane => {
    const y = plane.kind === 'floor' ? bottom : top;
    const planeNormalY = Math.abs(plane.up[1] - plane.center[1]);
    // A RoomPlan horizontal surface can use local X/Z or X/Y for its polygon.
    const hasPolygon = plane.corners.length > 0;
    if (plane.curve || !near(plane.center[1], y) || (!hasPolygon && planeNormalY < 1 - axisTolerance)) return false;
    if (!hasPolygon) return true;
    return plane.corners.length === 4 && [minX, maxX].every(x => [minZ, maxZ].every(z =>
      plane.corners.some(point => near(point[0], x) && near(point[1], y) && near(point[2], z))));
  };
  if (horizontalPlanes.some(plane => !cornersMatch(plane)) ||
      ['floor', 'ceiling'].some(kind => horizontalPlanes.filter(plane => plane.kind === kind).length > 1)) return null;
  return { walls: { back, left, right, front }, bounds: { minX, maxX, minZ, maxZ, bottom, top } };
}

function projectOpening(feature, rectangle) {
  const wall = Object.entries(rectangle.walls).find(([, candidate]) => candidate.id === feature.parentID)?.[0];
  if (!wall) return { code: 'unresolved-opening-parent', featureID: feature.id };
  const { minX, maxX, minZ, maxZ, bottom, top } = rectangle.bounds;
  const normal = wall === 'back' || wall === 'front' ? 2 : 0;
  const along = normal === 2 ? 0 : 2;
  const parent = rectangle.walls[wall];
  if (!straightBox(feature) || feature.axisEnds.some(point => !near(point[normal], parent.center[normal])) ||
      Math.abs(feature.axisEnds[1][normal] - feature.axisEnds[0][normal]) > feature.dimensionsMeters[0] * axisTolerance) {
    return { code: 'opening-off-parent-plane', featureID: feature.id };
  }
  const [start, end] = span(feature.axisEnds, along);
  const [base, cap] = span(feature.verticalEnds, 1);
  const origin = [minX, 0, minZ][along];
  const limit = [maxX, 0, maxZ][along];
  if (start < origin - toleranceMeters || end > limit + toleranceMeters ||
      base < bottom - toleranceMeters || cap > top + toleranceMeters) {
    return { code: 'opening-outside-parent', featureID: feature.id };
  }
  const offset = wall === 'back' || wall === 'right' ? start - origin : limit - end;
  return {
    featureID: feature.id, parentID: parent.id, kind: feature.kind === 'opening' ? 'open' : feature.kind, wall,
    offset: inches(Math.max(0, offset)), width: inches(end - start),
    height: inches(cap - base), sill: inches(Math.max(0, base - bottom)),
  };
}

function checkedTarget(source, target) {
  const { project, location, issuedRevisionID, issuedFingerprint, design } = target;
  requireValue(project?.id === source.project.id && project?.authority === source.project.authority &&
    locationFields.every(field => location?.[field] === source.location[field]) &&
    issuedRevisionID === source.issuedRevisionID && issuedFingerprint === source.issuedFingerprint,
  'Design target is not the capture’s exact issued project and location');
  requireID(design?.id, 'design ID');
  requireID(design.revisionID, 'design revision');
  requireValue(roomFields.every(field => Number.isFinite(design.room?.[field]) && design.room[field] > 0) &&
    Array.isArray(design.openings) && Array.isArray(design.cabinets), 'Incomplete current design state');
  return { id: design.id, revisionID: design.revisionID, stateSHA256: digestJSON(design) };
}

function observationsFor(measurements, source, target) {
  requireValue(Array.isArray(measurements), 'Invalid design measurements');
  const observations = measurements.map(observation => {
    const { id, subject, valueInches, standing, by, at, method } = observation;
    requireID(id, 'observation ID');
    requireValue(roomFields.includes(subject) && Number.isFinite(valueInches) && valueInches > 0 &&
      ['manual', 'verified'].includes(standing) &&
      typeof by === 'string' && by.trim() && typeof method === 'string' && method.trim() &&
      typeof at === 'string' && Number.isFinite(Date.parse(at)), 'Invalid field observation');
    requireValue(observation.designID === target.id && observation.roomID === source.location.roomID,
      'Field observation belongs to a different design or room');
    return { id, subject, valueInches, standing, by, at, method };
  });
  requireValue(new Set(observations.map(observation => observation.id)).size === observations.length,
    'Duplicate field observation');
  return observations.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function projectOpenings(features, rectangle, issues) {
  const shapes = features.filter(feature => openingKinds.has(feature.kind));
  if (shapes.length > 512) {
    issues.push({ code: 'too-many-openings-for-rectangle' });
    return [];
  }
  const openings = [];
  for (const feature of shapes) {
    const candidate = projectOpening(feature, rectangle);
    if (candidate.code) issues.push(candidate);
    else openings.push({ ...candidate, standing: 'estimated' });
  }
  for (const [index, opening] of openings.entries()) {
    const overlap = openings.find((other, position) => position > index && opening.wall === other.wall &&
      opening.offset < other.offset + other.width && other.offset < opening.offset + opening.width &&
      opening.sill < other.sill + other.height && other.sill < opening.sill + opening.height);
    if (overlap) issues.push({ code: 'overlapping-captured-openings', featureIDs: [opening.featureID, overlap.featureID] });
  }
  return openings;
}

/** A pure preview. This module has no room, cabinet, archive or approval write path. */
export function proposeRoom(scan, target, alignment, measurements = []) {
  const design = checkedTarget(scan.source, target);
  const geometry = placeGeometry(scan, alignment);
  const observations = observationsFor(measurements, scan.source, design);
  const rectangle = rectangularBounds(geometry.features);
  const issues = [];
  let dimensions = [];
  let openings = [];
  if (!rectangle) issues.push({ code: 'room-requires-reference-geometry' });
  else {
    const { minX, maxX, minZ, maxZ, bottom, top } = rectangle.bounds;
    const { back, left, right, front } = rectangle.walls;
    const candidates = [
      ['width', maxX - minX, [left.id, right.id]],
      ['depth', maxZ - minZ, [back.id, front.id]],
      ['height', top - bottom, [back.id, left.id, right.id, front.id]],
    ];
    dimensions = candidates.map(([subject, valueMeters, featureIDs]) => ({
      subject, currentInches: target.design.room[subject],
      estimate: { valueMeters, valueInches: inches(valueMeters), standing: 'estimated', featureIDs },
      observations: observations.filter(observation => observation.subject === subject),
      requiresObservationReview: observations.some(observation => observation.subject === subject),
    }));
    openings = projectOpenings(geometry.features, rectangle, issues);
  }
  const proposal = {
    schemaVersion: 1, parserVersion: scan.parserVersion, source: scan.source, design,
    alignment: geometry.alignment, standing: 'estimated', units: 'in',
    referenceGeometrySHA256: digestJSON(geometry.features.map(feature => ({
      id: feature.id, kind: feature.kind, parentID: feature.parentID,
      dimensionsMeters: feature.dimensionsMeters, transform: feature.transform,
      cornersLocalMeters: feature.cornersLocalMeters,
    }))),
    kind: rectangle && !issues.length ? 'rectangular-preview' : 'reference-only',
    referenceBoundsMeters: rectangle?.bounds ?? null,
    dimensions, openings, issues, observations,
    existing: { openings: target.design.openings.length, cabinets: target.design.cabinets.length },
  };
  return { ...proposal, proposalSHA256: digestJSON(proposal) };
}

/** Recompute from the live design and selected capture immediately before an owner review action. */
export function revalidateRoomProposal(reviewed, scan, target, alignment, measurements = []) {
  const current = proposeRoom(scan, target, alignment, measurements);
  requireValue(reviewed?.proposalSHA256 === current.proposalSHA256 &&
    digestJSON(reviewed) === digestJSON(current), 'Room proposal changed since review');
  return current;
}
