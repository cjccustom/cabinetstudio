// W9: a synthetic exchange workspace, made the way Cabinet Studio Exchange makes one: by Codex's own
// workspace.mjs, under Node, with Codex's fictional fixtures. check:exchange then reads it in the browser
// port and compares what it sees with what Node reported here (expected.json).
//
//   node scripts/exchange/make-workspace.mjs OUT_DIR
//
// Everything is fictional: Codex's demo design (CSX-DEMO-912, example.invalid contact), made-up visits.
import { cpSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hash, inspect } from '../../vendor/mobile-exchange/adapter.mjs';
import { workspace } from '../../vendor/mobile-exchange/desktop/workspace.mjs';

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

writeFileSync(resolve(out, 'expected.json'), JSON.stringify(expected, null, 2));
console.log(out);
