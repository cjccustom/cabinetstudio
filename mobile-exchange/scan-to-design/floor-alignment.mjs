import { requireID, requireValue, rigidMatrix, transformPoint } from './roomplan.mjs';

const floorIdentity = source => [source.project.authority, source.project.id, source.issuedRevisionID,
  source.issuedFingerprint, source.location.propertyID, source.location.floorID];

/** Floor alignments are meter-based, Y-up and bound to an exact archived anchor. */
export function alignRoomReferences(scans, alignments = []) {
  const floors = new Map();
  const anchors = new Map();
  for (const alignment of alignments) {
    requireID(alignment.id, 'floor alignment ID');
    const key = alignment.scanRevisionID;
    requireValue(!anchors.has(key), 'Duplicate floor anchor');
    const matrix = rigidMatrix(alignment.matrix, 'floor alignment transform');
    requireValue(Math.hypot(matrix[4], matrix[5] - 1, matrix[6]) <= 1e-4, 'Floor alignment must keep Y up');
    anchors.set(key, { ...alignment, matrix });
  }

  const seen = new Set();
  for (const scan of scans) {
    const source = scan.source;
    requireValue(!seen.has(source.scanRevisionID), 'Duplicate scan revision');
    seen.add(source.scanRevisionID);
    const identity = floorIdentity(source);
    const key = JSON.stringify(identity);
    if (!floors.has(key)) floors.set(key, { identity, groups: new Map() });
    const { groups } = floors.get(key);
    const space = source.captureSpace;
    const shared = space?.method === 'continuousARSession' && Boolean(space.verification);
    const origin = JSON.stringify(shared ? ['verified-shared', space.id, scan.nativeReferenceOrigin ?? null] : ['independent', source.scanRevisionID]);
    if (!groups.has(origin)) groups.set(origin, []);
    const anchor = anchors.get(source.scanRevisionID);
    if (anchor) {
      requireValue(anchor.jsonSHA256 === source.jsonSHA256 && JSON.stringify(anchor.floorIdentity) === key,
        'Floor alignment anchor does not match the exact archive and floor');
    }
    groups.get(origin).push({ scan, anchor });
  }
  requireValue([...anchors.keys()].every(key => seen.has(key)), 'Floor alignment references an unknown scan');

  return [...floors.keys()].sort().map(key => {
    const { identity, groups } = floors.get(key);
    return { identity, units: 'm', groups: [...groups.keys()].sort().map(origin => {
      const rooms = groups.get(origin).sort((a, b) => a.scan.source.scanRevisionID < b.scan.source.scanRevisionID ? -1 : 1);
      const groupAnchors = rooms.flatMap(room => room.anchor ? [room.anchor] : []);
      const anchor = groupAnchors[0] ?? null;
      requireValue(!anchor || groupAnchors.every(item => JSON.stringify(item.matrix) === JSON.stringify(anchor.matrix)),
        'Conflicting alignments for one verified capture origin');
      const [standing, originID] = JSON.parse(origin);
      const place = point => anchor ? transformPoint(anchor.matrix, point) : point;
      return {
        originID, standing, nativeReferenceOrigin: rooms[0].scan.nativeReferenceOrigin,
        frame: anchor ? { kind: 'floor', alignmentID: anchor.id, scanRevisionID: anchor.scanRevisionID, matrix: anchor.matrix }
          : { kind: 'capture' },
        rooms: rooms.map(({ scan }) => ({
          source: scan.source,
          features: scan.features.map(feature => ({
            id: feature.id, parentID: feature.parentID, kind: feature.kind, curve: feature.curve, arcRadians: feature.arcRadians,
            localToCapture: feature.transform, cornersLocalMeters: feature.cornersLocalMeters,
            center: place(feature.centerCaptureMeters),
            axisEnds: feature.axisEndsCaptureMeters.map(place),
            polygon: feature.cornersCaptureMeters.map(place),
          })),
        })),
      };
    }) };
  });
}
