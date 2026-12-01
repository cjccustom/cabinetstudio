import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const adapter = fileURLToPath(new URL('./adapter.mjs', import.meta.url));
const fixture = name => fileURLToPath(new URL('./fixtures/' + name, import.meta.url));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const run = (...args) => JSON.parse(execFileSync(process.execPath, [adapter, ...args], { encoding: 'utf8' }));
function rejects(pattern, ...args) {
  const result = spawnSync(process.execPath, [adapter, ...args], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, pattern);
}
function encode(path, manifest, payload) {
  const bytes = Buffer.from(JSON.stringify(manifest));
  const header = Buffer.from('CSX2\n' + bytes.length.toString(16).padStart(8, '0') + '\n');
  writeFileSync(path, Buffer.concat([header, bytes, payload]));
}

test('approved review binds issued bytes, return bytes, and archive inventory', t => {
  const root = mkdtempSync(join(tmpdir(), 'cabinet-exchange-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const issued = join(root, 'issued.csx');
  const changedBase = join(root, 'other-issued.csx');
  const returned = join(root, 'return.csx');
  const otherReturn = join(root, 'other-return.csx');
  const archive = join(root, 'archive');
  mkdirSync(archive);
  run('pack', fixture('cabinet-studio-design.json'), fixture('desktop-export-map.json'), issued);
  const file = readFileSync(issued);
  const manifestEnd = 14 + parseInt(file.toString('ascii', 5, 13), 16);
  const manifest = JSON.parse(file.subarray(14, manifestEnd));
  encode(changedBase, { ...manifest, packageID: 'different-issued-package' }, file.subarray(manifestEnd));
  const photo = readFileSync(fixture('photograph.png'));
  const ink = readFileSync(fixture('issued-proposal.pdf'));
  const time = '2026-12-01T12:00:00Z';
  const location = manifest.snapshot.rooms[0].location;
  const visit = { visitID: 'visit-1', revisionID: 'visit-1:r1', visitedAt: time,
    recordedAt: time, discussion: 'Fictional decisions', decisions: '', selections: [],
    measurements: [], utilities: [], followUps: [], issuedDocumentRevisionIDs: [] };
  const packet = { format: manifest.format, version: 2, direction: 'visitReturn', packageID: 'return-1',
    createdAt: time, project: manifest.project, projectRevisionID: manifest.projectRevisionID,
    visits: [visit], scans: [], sitePhotos: [{ assetID: 'photo', visitID: visit.visitID, location, recordedAt: time }],
    assets: [
      { id: 'photo', title: 'Site photo', role: 'photograph', mediaType: 'image/png', byteCount: photo.length, sha256: sha(photo) },
      { id: 'ink', title: 'Marked rendering', role: 'annotatedPDF', mediaType: 'application/pdf', byteCount: ink.length,
        sha256: sha(ink), sourceRevisionID: manifest.assets.find(a => a.role === 'rendering').id },
    ] };
  const payload = Buffer.concat([photo, ink]);
  encode(returned, packet, payload);
  const reviewed = run('review', issued, returned, archive);
  assert.deepEqual(readdirSync(archive), []);
  assert.equal(reviewed.sitePhotos[0].location.roomID, location.roomID);
  rejects(/changed since review/, 'approve', changedBase, returned, archive, reviewed.approvalToken);
  encode(otherReturn, { ...packet, packageID: 'other-return' }, payload);
  rejects(/changed since review/, 'approve', issued, otherReturn, archive, reviewed.approvalToken);
  const exactBase = sha(file.subarray(14, manifestEnd));
  encode(otherReturn, { ...packet, packageID: 'other-return', issuedFingerprint: exactBase,
    visits: [{ ...visit, visitID: 'visit-2', revisionID: 'visit-2:r1' }],
    sitePhotos: [], assets: [] }, Buffer.alloc(0));
  rejects(/different issued package bytes/, 'review', changedBase, otherReturn, archive);
  const other = run('review', issued, otherReturn, archive);
  assert.equal(run('approve', issued, otherReturn, archive, other.approvalToken).status, 'approved');
  rejects(/changed since review/, 'approve', issued, returned, archive, reviewed.approvalToken);
  const refreshed = run('review', issued, returned, archive);
  assert.equal(run('approve', issued, returned, archive, refreshed.approvalToken).status, 'approved');
  assert.equal(run('review', issued, returned, archive).status, 'duplicate');
});
