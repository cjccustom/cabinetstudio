import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { inspect, packSelected, readJSON } from '../adapter.mjs';
import { SyncLab } from './exchange.mjs';
import { canonicalEnvelope, parsePublicKey, readSignedEnvelope, sha256 } from './protocol.mjs';

const fixtures = fileURLToPath(new URL('../fixtures/', import.meta.url));
const timestamp = '2026-12-08T18:00:00Z';
const keyPair = () => generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
const signature = (bytes, key) => sign('sha256', bytes, {key, dsaEncoding: 'ieee-p1363'});

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), 'cabinet-sync-fixtures-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const design = readJSON(join(fixtures, 'cabinet-studio-design.json'));
  const config = readJSON(join(fixtures, 'desktop-export-map.json'));
  const issue = join(root, 'issued.csx');
  packSelected(design, config, ['issued-proposal.pdf', 'issued-drawings.pdf'].map(name => join(fixtures, name)), issue);
  let time = Date.parse(timestamp);
  const sync = new SyncLab({
    now: () => time,
    accounts: [
      {organization: 'fictional-shop', actor: 'visitor'},
      {organization: 'fictional-shop', actor: 'reviewer'},
      {organization: 'fictional-shop', actor: 'observer'},
      {organization: 'different-shop', actor: 'visitor'},
    ],
    projects: [{
      organization: 'fictional-shop', issued: issue,
      members: [{actor: 'visitor', roles: ['submit']}, {actor: 'reviewer', roles: ['review']}],
    }],
  });
  t.after(() => sync.close());
  const issued = inspect(issue);
  return {
    sync, issued, advance: amount => { time += amount; },
    visitor: enroll(sync, 'fictional-shop', 'visitor'),
    reviewer: enroll(sync, 'fictional-shop', 'reviewer'),
  };
}

function enroll(sync, organization, actor) {
  const pair = keyPair();
  const publicKey = pair.publicKey.export({type: 'spki', format: 'der'});
  const identity = sync.session(organization, actor);
  const challenge = sync.enrollmentChallenge(identity, publicKey);
  const device = sync.enroll(identity, publicKey, challenge, signature(challenge, pair.privateKey));
  return {token: sync.session(organization, actor, device), key: pair.privateKey, device};
}

function visitFile(issued, packageID, note = 'Fictional visit') {
  const {project, projectRevisionID, format, version} = issued.manifest;
  const capture = Buffer.from('{"fictionalRoom":"Alder Kitchen"}');
  const model = Buffer.from('fictional model bytes for integrity testing');
  const jsonID = packageID + ':capture';
  const usdzID = packageID + ':model';
  const makeAsset = (id, title, role, mediaType, bytes) =>
    ({id, title, role, mediaType, byteCount: bytes.length, sha256: sha256(bytes)});
  const manifest = {
    format, version, project, projectRevisionID, direction: 'visitReturn', packageID, createdAt: timestamp,
    issuedFingerprint: issued.fingerprint,
    assets: [
      makeAsset(jsonID, 'Original RoomPlan JSON', 'scanJSON', 'application/json', capture),
      makeAsset(usdzID, 'Original USDZ', 'scanUSDZ', 'model/vnd.usdz+zip', model),
    ],
    scans: [{
      scanID: packageID + ':room-scan', revisionID: packageID + ':scan-v1',
      location: issued.manifest.snapshot.rooms[0].location, recordedAt: timestamp,
      format: 'roomPlan', standing: 'estimated', jsonAssetID: jsonID, usdzAssetID: usdzID,
    }],
    visits: [{
      visitID: packageID, revisionID: packageID + ':v1', visitedAt: timestamp, recordedAt: timestamp,
      discussion: note, decisions: '', selections: [], measurements: [], utilities: [],
      followUps: [], issuedDocumentRevisionIDs: [],
    }],
  };
  const body = Buffer.from(JSON.stringify(manifest));
  const file = Buffer.concat([Buffer.from('CSX2\n' + body.length.toString(16).padStart(8, '0') + '\n'), body, capture, model]);
  return {file, fields: {
    projectAuthority: project.authority, projectID: project.id, direction: manifest.direction,
    issueFingerprint: issued.fingerprint, packageID, manifestDigest: sha256(body),
    fileDigest: sha256(file), byteLength: file.length,
  }};
}

function begin(sync, actor, fields) {
  const request = sync.beginChallenge(actor.token, fields);
  return sync.begin(actor.token, request, signature(request, actor.key));
}
function finalize(sync, actor, id) {
  const request = sync.finalizeChallenge(actor.token, id);
  return sync.finalize(actor.token, request, signature(request, actor.key));
}
function submit(sync, actor, {file, fields}) {
  const id = begin(sync, actor, fields);
  sync.append(actor.token, id, 0, file);
  return finalize(sync, actor, id);
}
function decide(sync, actor, challenge) {
  return sync.approve(actor.token, challenge, signature(challenge, actor.key));
}

test('signed upload resumes and exact authenticated retries recover one in-process approval receipt', t => {
  const {sync, issued, visitor, reviewer} = setup(t);
  const packet = visitFile(issued, 'fictional-visit-a');
  const id = begin(sync, visitor, packet.fields);
  assert.equal(sync.append(visitor.token, id, 0, packet.file.subarray(0, 50)), 50);
  assert.throws(() => sync.append(visitor.token, id, 0, packet.file.subarray(50)), /offset/);
  assert.equal(sync.uploadOffset(visitor.token, id), 50);
  sync.append(visitor.token, id, 50, packet.file.subarray(50));
  const candidate = finalize(sync, visitor, id);
  assert.throws(() => sync.review(visitor.token, candidate), /role denied/);
  assert.equal(submit(sync, visitor, packet), candidate);
  assert.throws(() => submit(sync, visitor, visitFile(issued, 'fictional-visit-a', 'Changed notes')), /another submission/);
  const {challenge, additions} = sync.review(reviewer.token, candidate);
  assert.deepEqual(additions, {visits: 1, scans: 1, assets: 2});
  const result = decide(sync, reviewer, challenge);
  assert.deepEqual(result, {candidateID: candidate, status: 'approved', generation: 1});
  assert.throws(() => decide(sync, reviewer, challenge), /used/);
  assert.deepEqual(decide(sync, reviewer, sync.review(reviewer.token, candidate).challenge), result);
});

test('account, device, organization, project, and revocation remain authoritative after staging', t => {
  const {sync, issued, visitor, reviewer} = setup(t);
  const outsider = enroll(sync, 'different-shop', 'visitor');
  const observer = enroll(sync, 'fictional-shop', 'observer');
  const replacement = enroll(sync, 'fictional-shop', 'visitor');
  const packet = visitFile(issued, 'fictional-visit-a');
  assert.throws(() => sync.session('fictional-shop', 'reviewer', visitor.device), /key missing/);
  assert.throws(() => sync.beginChallenge(outsider.token, packet.fields), /role denied/);
  assert.throws(() => sync.beginChallenge(observer.token, packet.fields), /role denied/);
  assert.throws(() => sync.beginChallenge(reviewer.token, packet.fields), /role denied/);
  assert.throws(() => sync.beginChallenge(visitor.token, {...packet.fields, projectID: 'wrong-project'}), /role denied/);
  assert.throws(() => sync.beginChallenge(visitor.token, {...packet.fields, issueFingerprint: '0'.repeat(64)}), /base/);
  const id = begin(sync, visitor, packet.fields);
  assert.throws(() => sync.uploadOffset(replacement.token, id), /not authorized/);
  sync.append(visitor.token, id, 0, packet.file);
  const request = sync.finalizeChallenge(visitor.token, id);
  sync.revokeDevice(visitor.device);
  assert.throws(() => sync.finalize(visitor.token, request, signature(request, visitor.key)), /revoked/);
  const valid = submit(sync, replacement, packet);
  const approval = sync.review(reviewer.token, valid).challenge;
  sync.removeMember('fictional-shop', packet.fields.projectAuthority, packet.fields.projectID, 'reviewer');
  assert.throws(() => decide(sync, reviewer, approval), /role denied/);
});

test('only canonical challenges signed by the enrolled key can advance the upload', t => {
  const {sync, issued, visitor, reviewer, advance} = setup(t);
  const packet = visitFile(issued, 'fictional-visit-a');
  const genuine = sync.beginChallenge(visitor.token, packet.fields);
  assert.throws(() => sync.begin(visitor.token, genuine, signature(genuine, reviewer.key)), /signature/);
  const repeated = Buffer.from(genuine.toString().replace('"version":1', '"version":1,"version":1'));
  assert.throws(() => sync.begin(visitor.token, repeated, signature(repeated, visitor.key)), /Noncanonical/);
  const changed = canonicalEnvelope({...JSON.parse(genuine), fileDigest: '0'.repeat(64)});
  changed.copy(genuine); // Client-side mutation must leave the server's challenge intact.
  assert.throws(() => sync.begin(visitor.token, genuine, signature(genuine, visitor.key)), /changed/);
  const expired = sync.beginChallenge(visitor.token, packet.fields);
  advance(60_001);
  assert.throws(() => sync.begin(visitor.token, expired, signature(expired, visitor.key)), /expired/);
  const identity = sync.session('fictional-shop', 'visitor');
  const publicKey = keyPair().publicKey.export({type: 'spki', format: 'der'});
  const enrollment = sync.enrollmentChallenge(identity, publicKey);
  assert.throws(() => sync.enroll(identity, publicKey, enrollment, signature(enrollment, visitor.key)), /signature/);
});

test('a stale competing review must be refreshed and corrupt upload cannot reserve an ID', t => {
  const {sync, issued, visitor, reviewer} = setup(t);
  const packet = visitFile(issued, 'fictional-visit-a');
  const bad = Buffer.from(packet.file);
  bad[bad.length - 1] ^= 1;
  const id = begin(sync, visitor, {...packet.fields, fileDigest: sha256(bad)});
  sync.append(visitor.token, id, 0, bad);
  assert.throws(() => finalize(sync, visitor, id), /checksum|attachment/i);
  const c1 = submit(sync, visitor, packet);
  const c2 = submit(sync, visitor, visitFile(issued, 'fictional-visit-b'));
  const a = sync.review(reviewer.token, c1).challenge;
  const b = sync.review(reviewer.token, c2).challenge;
  assert.equal(decide(sync, reviewer, a).generation, 1);
  assert.throws(() => decide(sync, reviewer, b), /changed since review/);
  assert.equal(decide(sync, reviewer, sync.review(reviewer.token, c2).challenge).generation, 2);
});

test('the public proof vector verifies the same canonical bytes on Node and Swift', () => {
  const vector = JSON.parse(readFileSync(new URL('./proof-vector.json', import.meta.url), 'utf8'));
  const key = parsePublicKey(Buffer.from(vector.publicSPKI, 'base64'));
  const signed = readSignedEnvelope(Buffer.from(vector.canonicalUTF8), Buffer.from(vector.signature, 'base64'), key);
  assert.equal(signed.operation, 'enroll');
  assert.equal(signed.publicKeyDigest, sha256(Buffer.from(vector.publicSPKI, 'base64')));
});
