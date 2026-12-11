import { compareFieldMeasurements, resolveFieldMeasurements } from './field-review.mjs';
import { digestJSON, revalidateRoomProposal } from './room-proposal.mjs';
import { requireID, requireValue } from './roomplan.mjs';

const poses = {
  back: (_, offset, inset) => [[offset, inset], [1, 0], [0, 1]],
  left: (room, offset, inset) => [[inset, room.depth - offset], [0, -1], [1, 0]],
  right: (room, offset, inset) => [[room.width - inset, offset], [0, 1], [-1, 0]],
  front: (room, offset, inset) => [[room.width - offset, room.depth - inset], [-1, 0], [0, -1]],
};

const finite = values => values.every(Number.isFinite);
const positive = values => values.every(value => Number.isFinite(value) && value > 0);
const overlaps = (a, b) => a[0] < b[1] && b[0] < a[1];
const within = ([start, end], limit) => start >= 0 && end <= limit;

function wallPose(room, wall, offset, inset = 0) {
  requireValue(Object.hasOwn(poses, wall) && finite([offset, inset]), 'Unsupported wall placement');
  return poses[wall](room, offset, inset);
}

function footprint(room, cabinet) {
  const { width, depth, height, elevation, offset, wall, wallInset, island, islandSides, corner } = cabinet;
  requireID(cabinet.id, 'cabinet ID');
  requireValue(positive([width, depth, height]) && Number.isFinite(elevation), 'Incomplete cabinet footprint');
  requireValue(!island || islandSides == null || [1, 2].includes(islandSides), 'Unsupported island profile');
  requireValue(corner == null || positive([corner.width2]), 'Incomplete corner cabinet footprint');
  const [origin, along, out] = wallPose(room, wall, offset, wallInset);
  const front = Math.max(depth, corner?.width2 ?? 0);
  const back = island && islandSides === 2 ? -depth : 0;
  const points = [0, width].flatMap(u => [back, front].map(v => origin.map((value, i) => value + along[i] * u + out[i] * v)));
  const span = axis => [Math.min(...points.map(point => point[axis])), Math.max(...points.map(point => point[axis]))];
  return { id: cabinet.id, origin, x: span(0), y: [elevation, elevation + height], z: span(1) };
}

function openingFootprint(room, opening) {
  const { id, wall, offset, width, height, sill } = opening;
  requireID(id, 'opening ID');
  requireValue(positive([width, height]) && Number.isFinite(sill), 'Incomplete existing opening');
  const [origin, direction] = wallPose(room, wall, offset);
  const axis = direction[0] ? 'x' : 'z';
  const axisIndex = direction[0] ? 0 : 1;
  const edge = origin[axisIndex] + direction[axisIndex] * width;
  return { id, wall, axis, crossAxis: axis === 'x' ? 'z' : 'x', plane: origin[1 - axisIndex],
    along: [Math.min(origin[axisIndex], edge), Math.max(origin[axisIndex], edge)], height: [sill, sill + height] };
}

function layoutConflicts(before, after, design) {
  const conflicts = [];
  if (Object.keys(before.slopes ?? {}).length) conflicts.push({ code: 'existing-sloped-room' });
  const placements = design.cabinets.map(cabinet => ({ before: footprint(before, cabinet), after: footprint(after, cabinet) }));
  const openings = design.openings.map(opening => openingFootprint(after, opening));
  const limits = { x: after.width, y: after.height, z: after.depth };
  for (const [index, placement] of placements.entries()) {
    const box = placement.after;
    if (box.origin.some((coordinate, axis) => coordinate !== placement.before.origin[axis])) {
      conflicts.push({ code: 'cabinet-would-move', cabinetID: box.id });
    }
    if (['x', 'y', 'z'].some(axis => !within(box[axis], limits[axis]))) {
      conflicts.push({ code: 'cabinet-outside-room', cabinetID: box.id });
    }
    for (const { after: other } of placements.slice(index + 1)) {
      if (['x', 'y', 'z'].every(axis => overlaps(box[axis], other[axis]))) {
        conflicts.push({ code: 'cabinet-collision', cabinetIDs: [box.id, other.id] });
      }
    }
    for (const opening of openings) {
      const [start, end] = box[opening.crossAxis];
      if (start <= opening.plane && opening.plane <= end &&
          overlaps(box[opening.axis], opening.along) && overlaps(box.y, opening.height)) {
        conflicts.push({ code: 'cabinet-opening-collision', cabinetID: box.id, openingID: opening.id });
      }
    }
  }
  for (const opening of openings) {
    if (!within(opening.along, limits[opening.axis]) || !within(opening.height, after.height)) {
      conflicts.push({ code: 'opening-outside-room', openingID: opening.id });
    }
  }
  return conflicts;
}

/** Produces a reviewable design-only action. Estimated dimensions never become an applied value. */
export function planRoomApplication({ reviewedProposal, scan, target, alignment, observations, choices }) {
  const proposal = revalidateRoomProposal(reviewedProposal, scan, target, alignment);
  requireValue(proposal.kind === 'rectangular-preview', 'Capture requires reference geometry review');
  const comparison = compareFieldMeasurements(proposal, observations);
  const dimensions = resolveFieldMeasurements(comparison, choices, target.design.room);
  const previous = target.design.room;
  const next = { ...previous, ...Object.fromEntries(dimensions.map(row => [row.subject, row.valueInches])) };
  const conflicts = layoutConflicts(previous, next, target.design);
  const changed = dimensions.some(row => row.valueInches !== previous[row.subject]);
  const action = {
    version: 1, proposalSHA256: proposal.proposalSHA256, comparisonSHA256: comparison.comparisonSHA256,
    base: proposal.design, previous, next, dimensions, conflicts, changed,
  };
  return { ...action, actionSHA256: digestJSON(action) };
}

/** The caller owns authorization, storage and the compare-and-swap. Compute against freshly loaded inputs. */
export function applyRoomApplication(reviewedAction, input) {
  const current = planRoomApplication(input);
  requireValue(reviewedAction?.actionSHA256 === current.actionSHA256 &&
    digestJSON(reviewedAction) === digestJSON(current), 'Room application changed since review');
  requireValue(current.changed && !current.conflicts.length, 'Resolve room application conflicts before applying');
  const design = {
    ...structuredClone(input.target.design), room: structuredClone(current.next),
    revisionID: 'room-apply:' + current.actionSHA256,
  };
  const receipt = {
    version: 1, actionSHA256: current.actionSHA256, designID: design.id,
    appliedRevisionID: design.revisionID, appliedDesignSHA256: digestJSON(design),
    previous: structuredClone(current.previous),
  };
  return { design, receipt: { ...receipt, receiptSHA256: digestJSON(receipt) } };
}

export function undoRoomApplication(design, receipt) {
  const { receiptSHA256, ...binding } = receipt;
  requireValue(binding.version === 1 && digestJSON(binding) === receiptSHA256 &&
    design.id === binding.designID && design.revisionID === binding.appliedRevisionID &&
    digestJSON(design) === binding.appliedDesignSHA256, 'Room undo requires the exact applied revision');
  return { ...structuredClone(design), room: structuredClone(binding.previous), revisionID: 'room-undo:' + receiptSHA256 };
}
