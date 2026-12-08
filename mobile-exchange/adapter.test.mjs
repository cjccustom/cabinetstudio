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

test('consultation producer outbox exports exact issued PDFs and rejects changed source files', t => {
  const root = mkdtempSync(join(tmpdir(), 'cabinet-consultation-outbox-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const design = 'Cabinet Studio design (as sent).json';
  const sent = '1 Proposal v1 as sent.html';
  const proposal = '1 Proposal v1 as sent.pdf';
  const drawings = '2 Drawings.pdf';
  const sources = {
    [design]: readFileSync(fixture('cabinet-studio-design.json')),
    [sent]: Buffer.from('<h1>Fictional as-sent proposal</h1>'),
    [proposal]: readFileSync(fixture('issued-proposal.pdf')),
    [drawings]: readFileSync(fixture('issued-drawings.pdf')),
  };
  for (const [name, data] of Object.entries(sources)) writeFileSync(join(root, name), data);
  writeFileSync(join(root, 'manifest.json'), JSON.stringify({
    madeOn: '2026-11-30',
    design: { sha256: sha(sources[design]) },
    proposal: { sha256: sha(sources[sent]) },
    files: Object.entries(sources).map(([name, bytes]) => ({ name, sha256: sha(bytes), note: 'Fictional outbox fixture' })),
  }));
  const map = JSON.parse(readFileSync(fixture('desktop-export-map.json')));
  map.assets = map.assets.filter(a => ['proposal', 'drawings'].includes(a.role));
  for (const asset of map.assets) asset.file = asset.role === 'proposal' ? proposal : drawings;
  const mapPath = join(root, 'map.json');
  writeFileSync(mapPath, JSON.stringify(map));
  const issued = join(root, 'issued.csx');
  const result = run('pack-consultation', root, mapPath, issued);
  assert.equal(result.project.id, map.projectID);
  assert.equal(result.projectRevisionID, map.projectRevisionID);
  for (const asset of map.assets) {
    const extracted = join(root, asset.role + '.pdf');
    run('extract', issued, asset.id, extracted);
    assert.deepEqual(readFileSync(extracted), sources[asset.file]);
  }
  const attempted = join(root, 'attempt.csx');
  writeFileSync(join(root, sent), 'changed as-sent markup');
  rejects(/source changed/, 'pack-consultation', root, mapPath, attempted);
  writeFileSync(join(root, sent), sources[sent]);
  writeFileSync(join(root, proposal), 'changed issued PDF');
  rejects(/attachment changed/, 'pack-consultation', root, mapPath, attempted);
  writeFileSync(join(root, proposal), sources[proposal]);
  writeFileSync(mapPath, JSON.stringify({ ...map, projectID: 'another-project' }));
  rejects(/authoritative design project ID/, 'pack-consultation', root, mapPath, attempted);
  assert.ok(!readdirSync(root).includes('attempt.csx'));
});
