// W9: a synthetic exchange workspace, made the way Cabinet Studio Exchange makes one: by Codex's own
// workspace.mjs, under Node, with Codex's fictional fixtures. check:exchange then reads it in the browser
// port and compares what it sees with what Node reported here (expected.json).
//
//   node scripts/exchange/make-workspace.mjs OUT_DIR
//
// Everything is fictional: Codex's demo design (CSX-DEMO-912, example.invalid contact), made-up visits.
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hash, inspect } from '../../vendor/mobile-exchange/adapter.mjs';
import { workspace } from '../../vendor/mobile-exchange/desktop/workspace.mjs';
import { proposeRoom, readRoomPlanExchange } from '../../vendor/mobile-exchange/scan-to-design/room-proposal.mjs';
import { compareFieldMeasurements, readFieldObservations } from '../../vendor/mobile-exchange/scan-to-design/field-review.mjs';

const out = resolve(process.argv[2] ?? 'node_modules/.cache/exchange-fixture');
const fixtures = fileURLToPath(new URL('../../vendor/mobile-exchange/fixtures/', import.meta.url));
const time = '2026-12-08T15:00:00Z';
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// The packet the desktop's "Consultation packet" writes (as in Codex's workspace.test.mjs)
const packet = resolve(out, 'packet');
mkdirSync(packet);
const files = [];
const put = (name, data) => { writeFileSync(resolve(packet, name), data); const sha256 = hash(data); files.push({ name, sha256 }); return { sha256 }; };
const design = put('Cabinet Studio design (as sent).json', readFileSync(resolve(fixtures, 'cabinet-studio-design.json')));
const sent = put('1 Proposal v1 as sent.html', Buffer.from('<h1>Fictional issued Alder Kitchen</h1>'));
put('1 Proposal v1 as sent.pdf', readFileSync(resolve(fixtures, 'issued-proposal.pdf')));
put('2 Drawings.pdf', readFileSync(resolve(fixtures, 'issued-drawings.pdf')));
writeFileSync(resolve(packet, 'manifest.json'), JSON.stringify({ design, proposal: sent, files }));

const root = resolve(out, 'Alder Kitchen exchange');
const first = workspace(root, 'issue', packet);
workspace(root, 'add-room', 'Primary property', 'Main floor', 'Pantry');
workspace(root, 'add-room', 'Primary property', 'Lower level', 'Mudroom');
const second = workspace(root, 'issue', packet);

function makeReturn(target, issued, id, rooms) {
  const [kitchen, pantry] = rooms;
  const visit = { visitID: id, revisionID: id + ':1', visitedAt: time, recordedAt: time,
    discussion: 'Reviewed the fictional plans on site', decisions: 'Pantry shelves adjustable',
    selections: [{ id: id + ':sel', item: 'Door style', choice: 'Shaker', status: 'selected' }],
    measurements: [
      { id: id + ':m1', label: 'Pantry wall width', location: pantry.location, value: 48.25, unit: 'in', provenance: 'tapeVerified' },
      { id: id + ':m2', label: 'Kitchen ceiling height', location: kitchen.location, value: 96.5, unit: 'in', provenance: 'estimated' },
    ],
    utilities: [{ id: id + ':u1', location: kitchen.location, kind: 'plumbing', description: 'Sink supply on the back wall' }],
    followUps: [{ id: id + ':f1', action: 'Confirm the pantry door swing', owner: 'Shop', completed: false }],
    issuedDocumentRevisionIDs: [] };
  const { project, projectRevisionID, format } = issued.manifest;
  const manifest = { format, version: 2, direction: 'visitReturn', packageID: id, createdAt: time, project, projectRevisionID,
    issuedFingerprint: issued.fingerprint, visits: [visit], assets: [], scans: [] };
  const bytes = Buffer.from(JSON.stringify(manifest));
  writeFileSync(target, Buffer.concat([Buffer.from('CSX2\n' + bytes.length.toString(16).padStart(8, '0') + '\n'), bytes]));
}

const issued2 = inspect(second.path);
const rooms = issued2.manifest.snapshot.rooms;
const returns = resolve(out, 'returns');
mkdirSync(returns);
// visit-1: reviewed and approved on the Mac (now in Approved Returns)
makeReturn(resolve(returns, 'visit-1.csx'), issued2, 'visit-1', rooms);
const preview1 = workspace(root, 'review', resolve(returns, 'visit-1.csx'));
workspace(root, 'approve', resolve(returns, 'visit-1.csx'), preview1.approvalToken);
// visit-2: brought back from a later visit, not yet approved
makeReturn(resolve(returns, 'visit-2.csx'), issued2, 'visit-2', rooms);
// against the first issue (still a valid revision of this project)
makeReturn(resolve(returns, 'visit-old.csx'), inspect(first.path), 'visit-old', inspect(first.path).manifest.snapshot.rooms.concat(rooms));
// a return for another project
const foreign = JSON.parse(JSON.stringify(issued2));
foreign.manifest.project = { ...foreign.manifest.project, id: 'CSX-OTHER-001' };
makeReturn(resolve(returns, 'foreign.csx'), foreign, 'visit-foreign', rooms);
// visit-2 with its discussion text edited after recording: a return without attachments has no checksum of
// its own, so Codex's review takes it as a different package (another fingerprint). Recorded for the W9 review.
const good = readFileSync(resolve(returns, 'visit-2.csx'));
const bad = Buffer.from(good); bad[bad.indexOf('Reviewed')] = 'X'.charCodeAt(0);
writeFileSync(resolve(returns, 'edited.csx'), bad);

const attempt = (f) => { try { const r = f(); return { ok: true, value: r }; } catch (e) { return { ok: false, error: e.message }; } };
const expected = {
  root, projectID: first.projectID,
  catalog: workspace(root, 'catalog'),
  issued: [first.path, second.path].map((p) => ({ revisionID: inspect(p).manifest.projectRevisionID, fingerprint: inspect(p).fingerprint })),
  review: Object.fromEntries(['visit-1', 'visit-2', 'visit-old', 'foreign', 'edited'].map((n) => [n, attempt(() => {
    const r = workspace(root, 'review', resolve(returns, n + '.csx'));
    return { status: r.status, additions: r.additions, fingerprint: r.fingerprint, visits: r.visits, issued: inspect(r.issuedPath).manifest.projectRevisionID };
  })])),
};

// A second workspace whose registry is damaged: Codex refuses it until it is recovered on the Mac
const broken = resolve(out, 'Damaged registry');
mkdirSync(resolve(broken, 'Issued'), { recursive: true });
copyFileSync(second.path, resolve(broken, 'Issued', 'issue.csx'));
const identity = JSON.parse(readFileSync(resolve(root, 'identity.json'), 'utf8'));
identity.locations = identity.locations.slice(0, 1);
writeFileSync(resolve(broken, 'identity.json'), JSON.stringify(identity));
expected.broken = { root: broken, catalog: attempt(() => workspace(broken, 'catalog')) };

// A third workspace with one byte of an issued drawing changed: the package's checksum catches it
const damaged = resolve(out, 'Damaged package');
mkdirSync(resolve(damaged, 'Issued'), { recursive: true });
copyFileSync(resolve(root, 'identity.json'), resolve(damaged, 'identity.json'));
copyFileSync(first.path, resolve(damaged, 'Issued', 'issue-1.csx'));
const flipped = readFileSync(second.path); flipped[flipped.length - 20] ^= 0xff;
writeFileSync(resolve(damaged, 'Issued', 'issue-2.csx'), flipped);
expected.damaged = { root: damaged, catalog: attempt(() => workspace(damaged, 'catalog')) };

// A copy where, on the Mac, the pantry was renamed and the mudroom moved up to the main floor (Codex's
// edit-room: a rename keeps the location; a move retires the old tuple and keeps the room ID)
const edited = resolve(out, 'Edited registry');
cpSync(root, edited, { recursive: true });
const byName = (n) => workspace(edited, 'catalog').locations.find((r) => r.roomName === n && !r.retired).location.roomID;
workspace(edited, 'edit-room', byName('Pantry'), 'Primary property', 'Main floor', 'Butler pantry');
workspace(edited, 'edit-room', byName('Mudroom'), 'Primary property', 'Main floor', 'Mudroom');
expected.edited = { root: edited, catalog: workspace(edited, 'catalog') };

// W9 stages 4–5: a copy where a later visit brought back RoomPlan captures and field measurements, approved on
// the Mac. The kitchen ("Design room") was captured twice (revision 2 supersedes 1) in a rotated capture frame;
// the pantry is Codex's real-wire curved-wall capture (reference only). Field readings follow Codex's
// fieldObservation contract (tape and laser, verified with observer and time, one manual).
const scanned = resolve(out, 'Scanned exchange');
cpSync(root, scanned, { recursive: true });
{
  const yaw = (a, [x, y, z] = [0, 0, 0]) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, x, y, z, 1]; };
  const apply = (m, [x, y, z]) => [0, 1, 2].map((i) => m[i] * x + m[i + 4] * y + m[i + 8] * z + m[i + 12]);
  // A 4.00 m × 3.00 m room, 2.50 m high, captured turned 30° and offset (the capture frame isn't the design's)
  const room = ({ width = 4, depth = 3, height = 2.5, turn = Math.PI / 6, at = [1.5, 0, -0.8] } = {}) => {
    const frame = yaw(turn, at);
    const f = (identifier, center, dimensions, angle = 0, extra = {}) => ({ identifier, transform: yaw(turn + angle, apply(frame, center)), dimensions, ...extra });
    return {
      identifier: 'captured-kitchen', story: 0, version: 2,
      walls: [
        f('wall-back', [width / 2, height / 2, 0], [width, height, 0], Math.PI),
        f('wall-front', [width / 2, height / 2, depth], [width, height, 0]),
        f('wall-left', [0, height / 2, depth / 2], [depth, height, 0], -Math.PI / 2),
        f('wall-right', [width, height / 2, depth / 2], [depth, height, 0], Math.PI / 2),
      ],
      floors: [f('floor', [width / 2, 0, depth / 2], [width, 0, depth], 0, { polygonCorners: [[-width / 2, 0, -depth / 2], [width / 2, 0, -depth / 2], [width / 2, 0, depth / 2], [-width / 2, 0, depth / 2]] })],
      doors: [f('door-back', [0.9, 1.0, 0], [0.9, 2.0, 0], Math.PI, { parentIdentifier: 'wall-back' })],
      windows: [f('window-front', [2.6, 1.5, depth], [1.0, 1.0, 0], 0, { parentIdentifier: 'wall-front' })],
      // An opening whose parent wall wasn't recognised: the capture can't place it (unresolved)
      openings: [f('passage-unparented', [0, 1.0, 2.2], [0.8, 2.0, 0], -Math.PI / 2, { parentIdentifier: 'wall-missing' })],
      objects: [f('object-table', [2, 0.4, 1.5], [1.2, 0.8, 0.8], 0, { category: { table: {} } })],
    };
  };
  const json1 = Buffer.from(JSON.stringify(room({ width: 3.98, depth: 3.01 })));
  const json2 = Buffer.from(JSON.stringify(room()));
  const curved = readFileSync(resolve(fixtures, '../scan-to-design/fixtures/catalyst-curved-room.json'));
  const usdz = (n) => Buffer.from('fictional USDZ original bytes ' + n);
  const asset = (id, role, mediaType, bytes) => ({ id, title: id, role, mediaType, byteCount: bytes.length, sha256: hash(bytes) });
  const [kitchen, pantry] = rooms;
  const space = { id: 'ar-space-1', method: 'continuousARSession', verification: 'delegateObservedV2' };
  const t1 = '2026-12-09T15:00:00Z', t2 = '2026-12-09T15:20:00Z', rec = '2026-12-09T16:00:00Z';
  const field = (id, subject, value, unit, instrument, standing, extra = {}) => ({
    id, label: `Room ${subject}`, location: kitchen.location, value, unit, provenance: 'estimated',
    fieldObservation: { version: 1, subject, instrument, reference: subject === 'height' ? 'Floor to ceiling at the sink wall' : 'Wall to wall at counter height', observer: standing === 'verified' ? 'Field tech A' : '', standing, ...(standing === 'verified' ? { verifiedAt: rec } : {}), ...extra } });
  const visit = { visitID: 'visit-scan', revisionID: 'visit-scan:1', visitedAt: t1, recordedAt: rec,
    discussion: 'Captured the kitchen and pantry with the iPad; measured the kitchen by hand', decisions: '',
    selections: [], utilities: [], followUps: [], issuedDocumentRevisionIDs: [],
    measurements: [
      field('m-width-tape', 'width', 157.5, 'in', 'tape', 'verified'),
      field('m-width-laser', 'width', 4002, 'mm', 'laser', 'verified'),
      field('m-depth-laser', 'depth', 118.0, 'in', 'laser', 'verified'),
      field('m-height-manual', 'height', 98.5, 'in', 'tape', 'manual'),
    ] };
  const { project, projectRevisionID, format } = issued2.manifest;
  const manifest = { format, version: 2, direction: 'visitReturn', packageID: 'visit-scan', createdAt: rec, project, projectRevisionID,
    issuedFingerprint: issued2.fingerprint, visits: [visit],
    scans: [
      { scanID: 'scan-kitchen', revisionID: 'scan-kitchen-r1', recordedAt: t1, format: 'roomPlan', standing: 'estimated', location: kitchen.location, jsonAssetID: 'k1-json', usdzAssetID: 'k1-usdz', captureSpace: space },
      { scanID: 'scan-kitchen', revisionID: 'scan-kitchen-r2', previousRevisionID: 'scan-kitchen-r1', recordedAt: t2, format: 'roomPlan', standing: 'estimated', location: kitchen.location, jsonAssetID: 'k2-json', usdzAssetID: 'k2-usdz', captureSpace: space },
      { scanID: 'scan-pantry', revisionID: 'scan-pantry-r1', recordedAt: t2, format: 'roomPlan', standing: 'estimated', location: pantry.location, jsonAssetID: 'p1-json', usdzAssetID: 'p1-usdz' },
    ],
    assets: [asset('k1-json', 'scanJSON', 'application/json', json1), asset('k1-usdz', 'scanUSDZ', 'model/vnd.usdz+zip', usdz(1)),
      asset('k2-json', 'scanJSON', 'application/json', json2), asset('k2-usdz', 'scanUSDZ', 'model/vnd.usdz+zip', usdz(2)),
      asset('p1-json', 'scanJSON', 'application/json', curved), asset('p1-usdz', 'scanUSDZ', 'model/vnd.usdz+zip', usdz(3))] };
  const bytes = Buffer.from(JSON.stringify(manifest));
  const file = resolve(returns, 'visit-scan.csx');
  writeFileSync(file, Buffer.concat([Buffer.from('CSX2\n' + bytes.length.toString(16).padStart(8, '0') + '\n'), bytes, json1, usdz(1), json2, usdz(2), curved, usdz(3)]));
  const pre = workspace(scanned, 'review', file);
  workspace(scanned, 'approve', file, pre.approvalToken);
}
expected.scanned = { root: scanned, catalog: workspace(scanned, 'catalog') };
{
  // What Codex's scan-to-design code gives under Node, for the browser port to match (fixed inputs)
  const issuedFile = resolve(scanned, 'Issued', readdirSync(resolve(scanned, 'Issued')).find((n) => inspect(resolve(scanned, 'Issued', n)).manifest.projectRevisionID === issued2.manifest.projectRevisionID));
  const archived = readdirSync(resolve(scanned, 'Approved Returns')).map((n) => resolve(scanned, 'Approved Returns', n));
  const withScans = archived.find((f) => inspect(f).manifest.scans.length);
  const kitchen = rooms[0].location;
  const scan = readRoomPlanExchange(issuedFile, withScans, 'scan-kitchen-r2');
  const c = Math.cos(-Math.PI / 6), s = Math.sin(-Math.PI / 6);
  const matrices = { identity: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], turned: [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0.3, 0, 1.1, 1] };
  const target = { project: scan.source.project, location: kitchen, issuedRevisionID: scan.source.issuedRevisionID, issuedFingerprint: scan.source.issuedFingerprint,
    design: { id: 'design-fixed', revisionID: 'state-fixed', room: { width: 150, depth: 120, height: 96 }, openings: [], cabinets: [] } };
  const proposals = Object.fromEntries(Object.entries(matrices).map(([k, matrix]) => [k, proposeRoom(scan, target, { id: 'fixed-' + k, scanRevisionID: 'scan-kitchen-r2', matrix })]));
  const readings = readFieldObservations(issuedFile, archived.filter((f) => inspect(f).manifest.visits.length), kitchen);
  expected.scanned.reference = { kitchen, matrices, target, features: scan.features.length, jsonSHA256: scan.source.jsonSHA256,
    proposals: Object.fromEntries(Object.entries(proposals).map(([k, p]) => [k, { sha: p.proposalSHA256, kind: p.kind, dimensions: p.dimensions.map((d) => [d.subject, d.estimate.valueInches]), issues: p.issues }])),
    readings: readings.map((r) => r.id).sort(), comparison: compareFieldMeasurements(proposals.turned, readings).comparisonSHA256 };
}

// W9 stage 6: a copy whose captures are plain rectangles Codex's proposal accepts ('rectangular-preview'):
// the kitchen ("Design room") for updating an existing room, and the mudroom (no room in the desktop job yet)
// for creating one. The kitchen's field readings disagree on the width (tape against laser), so applying needs
// an explicit choice with a reason. Everything fictional.
const applyRoot = resolve(out, 'Scan-to-design exchange');
cpSync(root, applyRoot, { recursive: true });
{
  const yaw = (a, [x, y, z] = [0, 0, 0]) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, x, y, z, 1]; };
  const apply = (m, [x, y, z]) => [0, 1, 2].map((i) => m[i] * x + m[i + 4] * y + m[i + 8] * z + m[i + 12]);
  const box = (name, { width, depth, height, turn, at, door, window: win }) => {
    const frame = yaw(turn, at);
    const f = (identifier, center, dimensions, angle = 0, extra = {}) => ({ identifier, transform: yaw(turn + angle, apply(frame, center)), dimensions, ...extra });
    return {
      identifier: name, story: 0, version: 2,
      walls: [
        f('wall-back', [width / 2, height / 2, 0], [width, height, 0], Math.PI),
        f('wall-front', [width / 2, height / 2, depth], [width, height, 0]),
        f('wall-left', [0, height / 2, depth / 2], [depth, height, 0], -Math.PI / 2),
        f('wall-right', [width, height / 2, depth / 2], [depth, height, 0], Math.PI / 2),
      ],
      floors: [f('floor', [width / 2, 0, depth / 2], [width, 0, depth], 0, { polygonCorners: [[-width / 2, 0, -depth / 2], [width / 2, 0, -depth / 2], [width / 2, 0, depth / 2], [-width / 2, 0, depth / 2]] })],
      doors: door ? [f('door-back', [door, 1.0, 0], [0.9, 2.0, 0], Math.PI, { parentIdentifier: 'wall-back' })] : [],
      windows: win ? [f('window-front', [win, 1.5, depth], [1.0, 1.0, 0], 0, { parentIdentifier: 'wall-front' })] : [],
      openings: [], objects: [],
    };
  };
  const kitchenJSON = Buffer.from(JSON.stringify(box('captured-kitchen', { width: 4, depth: 3, height: 2.5, turn: Math.PI / 6, at: [1.5, 0, -0.8], door: 0.9, window: 2.6 })));
  const mudJSON = Buffer.from(JSON.stringify(box('captured-mudroom', { width: 2.4, depth: 1.8, height: 2.4, turn: 0, at: [0, 0, 0], door: 0.8 })));
  const usdz = (n) => Buffer.from('fictional USDZ original bytes ' + n);
  const asset = (id, role, mediaType, bytes) => ({ id, title: id, role, mediaType, byteCount: bytes.length, sha256: hash(bytes) });
  const [kitchen, , mudroom] = rooms;
  const space = { id: 'ar-space-2', method: 'continuousARSession', verification: 'delegateObservedV2' };
  const t = '2026-12-10T15:00:00Z', rec = '2026-12-10T16:00:00Z';
  const field = (id, subject, value, unit, instrument, standing) => ({
    id, label: `Room ${subject}`, location: kitchen.location, value, unit, provenance: 'estimated',
    fieldObservation: { version: 1, subject, instrument, reference: subject === 'height' ? 'Floor to ceiling at the sink wall' : 'Wall to wall at counter height', observer: standing === 'verified' ? 'Field tech B' : '', standing, ...(standing === 'verified' ? { verifiedAt: rec } : {}) } });
  const visit = { visitID: 'visit-apply', revisionID: 'visit-apply:1', visitedAt: t, recordedAt: rec,
    discussion: 'Captured the kitchen and the mudroom; measured the kitchen', decisions: '',
    selections: [], utilities: [], followUps: [], issuedDocumentRevisionIDs: [],
    measurements: [
      field('a-width-tape', 'width', 157.5, 'in', 'tape', 'verified'),
      field('a-width-laser', 'width', 4002, 'mm', 'laser', 'verified'),
      field('a-depth-laser', 'depth', 118.0, 'in', 'laser', 'verified'),
      field('a-height-manual', 'height', 98.5, 'in', 'tape', 'manual'),
    ] };
  const { project, projectRevisionID, format } = issued2.manifest;
  const manifest = { format, version: 2, direction: 'visitReturn', packageID: 'visit-apply', createdAt: rec, project, projectRevisionID,
    issuedFingerprint: issued2.fingerprint, visits: [visit],
    scans: [
      { scanID: 'scan-kitchen-b', revisionID: 'scan-kitchen-b-r1', recordedAt: t, format: 'roomPlan', standing: 'estimated', location: kitchen.location, jsonAssetID: 'kb-json', usdzAssetID: 'kb-usdz', captureSpace: space },
      { scanID: 'scan-mudroom', revisionID: 'scan-mudroom-r1', recordedAt: t, format: 'roomPlan', standing: 'estimated', location: mudroom.location, jsonAssetID: 'mb-json', usdzAssetID: 'mb-usdz' },
    ],
    assets: [asset('kb-json', 'scanJSON', 'application/json', kitchenJSON), asset('kb-usdz', 'scanUSDZ', 'model/vnd.usdz+zip', usdz(4)),
      asset('mb-json', 'scanJSON', 'application/json', mudJSON), asset('mb-usdz', 'scanUSDZ', 'model/vnd.usdz+zip', usdz(5))] };
  const bytes = Buffer.from(JSON.stringify(manifest));
  const file = resolve(returns, 'visit-apply.csx');
  writeFileSync(file, Buffer.concat([Buffer.from('CSX2\n' + bytes.length.toString(16).padStart(8, '0') + '\n'), bytes, kitchenJSON, usdz(4), mudJSON, usdz(5)]));
  const pre = workspace(applyRoot, 'review', file);
  workspace(applyRoot, 'approve', file, pre.approvalToken);
  expected.applying = { root: applyRoot, catalog: workspace(applyRoot, 'catalog'), kitchen: kitchen.location, mudroom: mudroom.location };
}

writeFileSync(resolve(out, 'expected.json'), JSON.stringify(expected, null, 2));
console.log(out);
