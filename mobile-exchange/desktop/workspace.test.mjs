import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { hash, inspect } from '../adapter.mjs';
import { workspace } from './workspace.mjs';

const fixtures = fileURLToPath(new URL('../fixtures/', import.meta.url));
const command = fileURLToPath(new URL('./workspace.mjs', import.meta.url));
const asSent = 'Cabinet Studio design (as sent).json';
const proposal = '1 Proposal v1 as sent.pdf';
const drawing = '2 Drawings.pdf';
const time = '2026-12-08T15:00:00Z';

function outbox(path) {
  mkdirSync(path);
  const files = [];
  function put(name, data) {
    writeFileSync(resolve(path, name), data);
    const sha256 = hash(data);
    files.push({ name, sha256 });
    return { sha256 };
  }
  const design = put(asSent, readFileSync(resolve(fixtures, 'cabinet-studio-design.json')));
  const sent = put('1 Proposal v1 as sent.html', Buffer.from('<h1>Fictional issued Alder Kitchen</h1>'));
  put(proposal, readFileSync(resolve(fixtures, 'issued-proposal.pdf')));
  put(drawing, readFileSync(resolve(fixtures, 'issued-drawings.pdf')));
  writeFileSync(resolve(path, 'manifest.json'), JSON.stringify({ design, proposal: sent, files }));
}
function makeReturn(target, issued, id) {
  const person = { visitID: id, revisionID: id + ':1', visitedAt: time, recordedAt: time,
    discussion: 'Review fictional plans', decisions: '', selections: [], measurements: [], utilities: [],
    followUps: [], issuedDocumentRevisionIDs: [] };
  const { project, projectRevisionID, format } = issued.manifest;
  const returnManifest = { format, version: 2, direction: 'visitReturn', packageID: id,
    createdAt: time, project, projectRevisionID, issuedFingerprint: issued.fingerprint,
    visits: [person], assets: [], scans: [] };
  const bytes = Buffer.from(JSON.stringify(returnManifest));
  writeFileSync(target, Buffer.concat([Buffer.from('CSX2\n' + bytes.length.toString(16).padStart(8, '0') + '\n'), bytes]));
}

test('desktop workspace assigns and retains IDs, creates exact issues, and approves a bound visit', t => {
  const tmp = mkdtempSync(resolve(tmpdir(), 'exchange-workspace-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const root = resolve(tmp, 'workspace');
  const packet = resolve(tmp, 'packet');
  outbox(packet);
  const first = workspace(root, 'issue', packet);
  assert.equal(first.projectID, 'CSX-DEMO-912');
  const firstBytes = readFileSync(first.path);
  const retry = workspace(root, 'issue-files', resolve(packet, asSent), resolve(packet, proposal), resolve(packet, drawing));
  assert.equal(retry.path, first.path);
  assert.equal(retry.reused, true);
  assert.deepEqual(retry.locations, first.locations);
  const catalog = workspace(root, 'add-room', 'Primary property', 'Main floor', 'Pantry');
  const [primary, pantry] = catalog.locations;
  assert.equal(primary.location.propertyID, pantry.location.propertyID);
  assert.equal(primary.location.floorID, pantry.location.floorID);
  assert.notEqual(primary.location.roomID, pantry.location.roomID);
  const opened = JSON.parse(execFileSync(process.execPath, [command, root, 'catalog'], { encoding: 'utf8' }));
  assert.deepEqual(opened.locations, catalog.locations);
  const next = workspace(root, 'issue', packet);
  assert.equal(inspect(next.path).manifest.previousProjectRevisionID, first.revision);
  assert.deepEqual(firstBytes, readFileSync(first.path));
  const path = resolve(tmp, 'visit.csx');
  makeReturn(path, inspect(first.path), 'visit-1');
  const preview = workspace(root, 'review', path);
  assert.equal(preview.issuedPath, first.path);
  assert.equal(preview.status, 'preview');
  assert.throws(() => workspace(root, 'approve', path, 'unreviewed'), /changed since review/);
  assert.equal(workspace(root, 'approve', path, preview.approvalToken).status, 'approved');
  assert.equal(workspace(root, 'review', path).status, 'duplicate');
  const wrong = JSON.parse(readFileSync(resolve(packet, asSent), 'utf8'));
  writeFileSync(resolve(tmp, 'wrong.json'), JSON.stringify({ ...wrong, projectId: 'wrong-project' }));
  assert.throws(() => workspace(root, 'issue-files', resolve(tmp, 'wrong.json'), resolve(packet, proposal),
    resolve(packet, drawing)), /already bound/);
});
