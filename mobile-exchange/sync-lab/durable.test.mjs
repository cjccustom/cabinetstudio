import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { inspect, packSelected, readJSON } from '../adapter.mjs';
import { chunkBytes, DurableSyncLab } from './durable.mjs';
import { describePackage, downloadPackage, resumePackage, signChallenge, submitPackage, verifyFeedPage } from './desktop-client.mjs';
import { maxPayloadBytes, sha256 } from './protocol.mjs';
import { verifyReceipt } from './receipts.mjs';

const fixtures = fileURLToPath(new URL('../fixtures/', import.meta.url));
const worker = fileURLToPath(new URL('./worker.test-helper.mjs', import.meta.url));
const stamp = '2026-12-09T12:00:00Z';
const pairs = () => generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
const organization = 'fictional-org';

function setup(t, limits = {}, guarded = false) {
  const root = mkdtempSync(join(tmpdir(), 'durable-sync-test-'));
  const db = join(root, 'store');
  const authorityDirectory = guarded ? join(root, 'authority') : null;
  const keys = pairs();
  const design = readJSON(join(fixtures, 'cabinet-studio-design.json'));
  const map = readJSON(join(fixtures, 'desktop-export-map.json'));
  const scope = {organizationID: organization, projectAuthority: map.authority, projectID: design.projectId};
  function issue(suffix, previous) {
    const target = join(root, suffix + '.csx');
    packSelected(design, {...map, createdAt: stamp, packageID: suffix, projectRevisionID: suffix,
      previousProjectRevisionID: previous}, ['issued-proposal.pdf', 'issued-drawings.pdf'].map(name => join(fixtures, name)), target);
    return target;
  }
  let now = Date.parse(stamp);
  const open = (folder = db, authority = authorityDirectory) => new DurableSyncLab(folder,
    {signer: keys.privateKey, now: () => now, limits, authorityDirectory: authority});
  let current = open();
  const actors = ['issuer', 'visitor', 'reviewer', 'reader'];
  current.provision({
    accounts: [...actors.map(actor => ({organization, actor})), {organization: 'other-fictional-org', actor: 'reader'}],
    projects: [{organization, ...scope, members: actors.map((actor, i) => ({actor, role: ['issue', 'submit', 'review', 'read'][i]}))}],
  });
  t.after(() => { current?.close(); rmSync(root, {recursive: true, force: true}); });
  return {
    get lab() { return current; }, root, db, keys, scope, issue, open,
    restart() { current.close(); current = open(); },
    advance(ms) { now += ms; },
    actor(actor, org = organization) {
      const {privateKey, publicKey} = pairs();
      const spki = publicKey.export({format:'der', type:'spki'});
      const session = current.session(org, actor);
      const proof = current.enrollmentChallenge(session, spki);
      const device = current.enroll(session, spki, proof, signChallenge(proof, privateKey));
      return {device, token: current.session(org, actor, device), key: privateKey};
    },
    worker(call) {
      const child = spawn(process.execPath, [worker], {stdio: ['pipe', 'pipe', 'pipe']});
      const input = {...call, root: db, limits, time: now, authorityDirectory,
        signer: Buffer.from(keys.privateKey.export({format:'pem', type:'pkcs8'})).toString('base64')};
      return new Promise((resolve, reject) => {
        let stdout = '', stderr = '';
        child.stdout.setEncoding('utf8').on('data', value => { stdout += value; });
        child.stderr.setEncoding('utf8').on('data', value => { stderr += value; });
        child.on('error', reject);
        child.on('close', (code, signal) => {
          if (signal) resolve({signal});
          else if (code) reject(new Error(stderr));
          else resolve(JSON.parse(stdout));
        });
        child.stdin.end(JSON.stringify(input));
      });
    },
  };
}

function start(lab, actor, fields) {
  const proof = lab.beginChallenge(actor.token, fields);
  return lab.begin(actor.token, proof, signChallenge(proof, actor.key));
}
function candidate(lab, actor, file) {
  const receipt = submitPackage(lab, actor.token, actor.key, file);
  return JSON.parse(receipt.body).candidateID;
}
function approved(lab, actor, id) {
  const {challenge} = lab.review(actor.token, id);
  return lab.approve(actor.token, challenge, signChallenge(challenge, actor.key));
}
function publishedIssue(s, issuer, reviewer) {
  const file = s.issue('issue-1');
  approved(s.lab, reviewer, candidate(s.lab, issuer, file));
  return file;
}

function returnPackage(s, issue, packageID, direction = 'scanTransfer', previousRevisionID) {
  const base = inspect(issue);
  const json = Buffer.from('{"room":"Fictional Alder Kitchen"}');
  const model = Buffer.alloc(chunkBytes + 110, 12);
  const {manifest: {format, version, project, projectRevisionID, snapshot}, fingerprint} = base;
  const makeAsset = (id, title, role, mediaType, data) =>
    ({id, title, role, mediaType, byteCount: data.length, sha256: sha256(data)});
  const record = {
    format, version, project, projectRevisionID, packageID, direction, createdAt: stamp, issuedFingerprint: fingerprint,
    assets: [
      makeAsset(packageID + ':capture', 'Original capture', 'scanJSON', 'application/json', json),
      makeAsset(packageID + ':model', 'Original model', 'scanUSDZ', 'model/vnd.usdz+zip', model),
    ],
    scans: [{scanID: direction === 'scanTransfer' ? 'fixture-scan' : packageID + ':scan',
      revisionID: packageID + ':revision', previousRevisionID, location: snapshot.rooms[0].location,
      recordedAt: stamp, format: 'roomPlan', standing: 'estimated',
      jsonAssetID: packageID + ':capture', usdzAssetID: packageID + ':model'}],
    visits: direction === 'scanTransfer' ? [] : [{
      visitID: packageID + ':visit', revisionID: packageID + ':visit-1',
      visitedAt: stamp, recordedAt: stamp, discussion: 'Fictional visit', decisions: '',
      selections: [], measurements: [], utilities: [], followUps: [], issuedDocumentRevisionIDs: [],
    }],
  };
  const manifest = Buffer.from(JSON.stringify(record));
  const target = join(s.root, packageID + '.csx');
  writeFileSync(target, Buffer.concat([Buffer.from('CSX2\n' + manifest.length.toString(16).padStart(8, '0') + '\n'), manifest, json, model]));
  return target;
}

test('all three directions publish signed ordered receipts across restart and download byte-exact originals', t => {
  const s = setup(t);
  const issuer = s.actor('issuer'), visitor = s.actor('visitor'), reviewer = s.actor('reviewer'), reader = s.actor('reader');
  const r1 = publishedIssue(s, issuer, reviewer);
  const original = returnPackage(s, r1, 'scan-1');
  const scan = submitPackage(s.lab, visitor.token, visitor.key, original);
  const claim = verifyReceipt(scan, s.keys.publicKey);
  assert.equal(claim.sequence, 0);
  assert.throws(() => s.lab.readChunk(reader.token, s.scope, 2, 0), /unavailable/);
  approved(s.lab, reviewer, claim.candidateID);
  const r2 = s.issue('issue-2', 'issue-1');
  approved(s.lab, reviewer, candidate(s.lab, issuer, r2));
  const nextScan = returnPackage(s, r2, 'scan-2', 'scanTransfer', 'scan-1:revision');
  approved(s.lab, reviewer, candidate(s.lab, visitor, nextScan));
  const visit = returnPackage(s, r2, 'visit-1', 'visitReturn');
  approved(s.lab, reviewer, candidate(s.lab, visitor, visit));
  s.restart();
  assert.deepEqual(submitPackage(s.lab, visitor.token, visitor.key, original), scan);
  const entries = s.lab.feed(reader.token, s.scope, 0, 2);
  const nextEntries = s.lab.feed(reader.token, s.scope, 2, 64);
  const page = verifyFeedPage([...entries, ...nextEntries], s.keys.publicKey, s.scope, 0);
  assert.deepEqual(page.map(r => r.direction), ['project', 'scanTransfer', 'project', 'scanTransfer', 'visitReturn']);
  assert.throws(() => verifyFeedPage(nextEntries, s.keys.publicKey, s.scope, 0), /order/);
  assert.throws(() => verifyFeedPage(entries, pairs().publicKey, s.scope, 0), /server receipt/);
  const file = join(s.root, 'destination.csx');
  downloadPackage(s.lab, reader.token, page[1], file);
  assert.deepEqual(readFileSync(file), readFileSync(original));
  assert.throws(() => downloadPackage(s.lab, reader.token, page[1], file), /EEXIST/);
  if (process.env.CABINET_DURABLE_VECTOR_DIRECTORY) {
    const out = process.env.CABINET_DURABLE_VECTOR_DIRECTORY;
    writeFileSync(join(out, 'vector.json'), JSON.stringify({scope: s.scope, receipts: [...entries, ...nextEntries],
      publicKey: s.keys.publicKey.export({format:'der', type:'spki'}).toString('base64')}));
    writeFileSync(join(out, 'transfer.csx'), readFileSync(original));
  }
});

test('real killed processes roll back chunk, finalization, and approval transactions', async t => {
  const s = setup(t);
  const issuer = s.actor('issuer'), visitor = s.actor('visitor'), reviewer = s.actor('reviewer');
  const transfer = returnPackage(s, publishedIssue(s, issuer, reviewer), 'scan-1');
  const fields = describePackage(transfer);
  const upload = start(s.lab, visitor, fields);
  const payload = readFileSync(transfer);
  assert.equal((await s.worker({operation:'append', token:visitor.token, upload, offset:0,
    bytes:payload.subarray(0, chunkBytes).toString('base64'), kill:'append-before-commit'})).signal, 'SIGKILL');
  s.restart();
  assert.equal(s.lab.offset(visitor.token, upload), 0);
  const chunk = {operation:'append', token:visitor.token, upload, offset:0,
    bytes:payload.subarray(0, chunkBytes).toString('base64')};
  const racing = await Promise.all([s.worker(chunk), s.worker(chunk)]);
  assert.equal(racing.filter(result => result.result === chunkBytes).length, 1);
  assert.equal(racing.filter(result => /offset/.test(result.error)).length, 1);
  s.lab.append(visitor.token, upload, chunkBytes, payload.subarray(chunkBytes));
  function workerCall(operation, actor, proof, settings) {
    return s.worker({operation, token:actor.token, envelope:proof.toString('base64'),
      signature:signChallenge(proof, actor.key).toString('base64'), ...settings});
  }
  const finalProof = s.lab.finalizeChallenge(visitor.token, upload);
  assert.equal((await workerCall('finalize', visitor, finalProof, {kill:'verification-before-inspect'})).signal, 'SIGKILL');
  assert.ok(existsSync(join(s.db, 'verify.csx')));
  s.restart();
  assert.ok(!existsSync(join(s.db, 'verify.csx')));
  assert.equal((await workerCall('finalize', visitor, finalProof, {kill:'finalize-before-commit'})).signal, 'SIGKILL');
  s.restart();
  assert.equal(s.lab.recoverSubmission(visitor.token, fields), null);
  assert.equal((await workerCall('finalize', visitor, finalProof, {drop:true})).signal, 'SIGKILL');
  s.restart();
  const submitted = s.lab.recoverSubmission(visitor.token, fields);
  const id = verifyReceipt(submitted, s.keys.publicKey).candidateID;
  const review = s.lab.review(reviewer.token, id).challenge;
  assert.equal((await workerCall('approve', reviewer, review, {kill:'approve-before-commit'})).signal, 'SIGKILL');
  s.restart();
  assert.equal(s.lab.feed(reviewer.token, s.scope, 1).length, 0);
  assert.equal((await workerCall('approve', reviewer, review, {drop:true})).signal, 'SIGKILL');
  s.restart();
  const receipt = s.lab.feed(reviewer.token, s.scope, 1)[0];
  assert.equal(verifyReceipt(receipt, s.keys.publicKey).candidateID, id);
  s.restart();
  assert.deepEqual(s.lab.review(reviewer.token, id).receipt, receipt);
  assert.throws(() => s.lab.approve(reviewer.token, review, signChallenge(review, reviewer.key)), /used/);
});

test('independent processes serialize competing reviews and duplicate nonce consumption', async t => {
  const s = setup(t);
  const issuer = s.actor('issuer'), visitor = s.actor('visitor'), reviewer = s.actor('reviewer');
  const first = publishedIssue(s, issuer, reviewer);
  const ids = ['visit-a', 'visit-b'].map(id => candidate(s.lab, visitor, returnPackage(s, first, id, 'visitReturn')));
  const proofs = ids.map(id => s.lab.review(reviewer.token, id).challenge);
  const commands = proofs.map(proof => ({operation:'approve', token:reviewer.token, envelope:proof.toString('base64'),
    signature:signChallenge(proof, reviewer.key).toString('base64')}));
  const outcomes = await Promise.all(commands.map(command => s.worker(command)));
  assert.equal(outcomes.filter(result => result.result).length, 1);
  assert.equal(outcomes.filter(result => /Archive changed/.test(result.error)).length, 1);
  const unfinished = outcomes.findIndex(outcome => outcome.error);
  const proof = s.lab.review(reviewer.token, ids[unfinished]).challenge;
  const command = {operation:'approve', token:reviewer.token, envelope:proof.toString('base64'),
    signature:signChallenge(proof, reviewer.key).toString('base64')};
  const replay = await Promise.all([s.worker(command), s.worker(command)]);
  assert.equal(replay.filter(result => result.result).length, 1);
  assert.equal(replay.filter(result => /used/.test(result.error)).length, 1);
  assert.equal(s.lab.feed(reviewer.token, s.scope).length, 3);
});

test('role separation, revoked devices, cross-organization reads, and scope checks survive restart', t => {
  const s = setup(t);
  const issuer = s.actor('issuer'), visitor = s.actor('visitor'), reviewer = s.actor('reviewer');
  const outside = s.actor('reader', 'other-fictional-org');
  const first = publishedIssue(s, issuer, reviewer);
  const packet = returnPackage(s, first, 'scan-1');
  const fields = describePackage(packet);
  const upload = start(s.lab, visitor, fields);
  assert.throws(() => s.lab.feed(outside.token, s.scope), /role denied/);
  assert.throws(() => s.lab.beginChallenge(reviewer.token, fields), /role denied/);
  assert.throws(() => s.lab.beginChallenge(visitor.token, {...fields, issueFingerprint:'0'.repeat(64)}), /base/);
  s.lab.revoke(visitor.device);
  s.restart();
  assert.throws(() => s.lab.offset(visitor.token, upload), /revoked/);
  const replacement = s.actor('visitor');
  const id = candidate(s.lab, replacement, packet);
  assert.throws(() => s.lab.setRole(organization, s.scope, 'visitor', ['review', 'submit']), /role/);
  s.lab.setRole(organization, s.scope, 'visitor', 'review');
  assert.throws(() => s.lab.review(replacement.token, id), /Self-approval/);
  const stale = s.lab.review(reviewer.token, id).challenge;
  s.lab.setRole(organization, s.scope, 'reviewer', null);
  s.restart();
  assert.throws(() => s.lab.approve(reviewer.token, stale, signChallenge(stale, reviewer.key)), /role denied/);
});

test('resource reservations and expiry clean up sessions, challenge rows and staged chunks', t => {
  const s = setup(t, {uploads:1, bytes:chunkBytes * 3, challenges:2, sessions:8});
  const issuer = s.actor('issuer'), visitor = s.actor('visitor'), reviewer = s.actor('reviewer');
  const first = publishedIssue(s, issuer, reviewer);
  const path = returnPackage(s, first, 'scan-1');
  const fields = describePackage(path);
  assert.throws(() => s.lab.beginChallenge(visitor.token, {...fields, byteLength: maxPayloadBytes + 1}), /size/);
  assert.throws(() => start(s.lab, visitor, {...fields, byteLength: chunkBytes * 3}), /bytes quota/);
  s.advance(61_000); // The failed reservation left only a challenge.
  const upload = start(s.lab, visitor, fields);
  assert.throws(() => s.lab.append(visitor.token, upload, 0, Buffer.alloc(chunkBytes + 1)), /chunk size/);
  s.lab.append(visitor.token, upload, 0, readFileSync(path).subarray(0, chunkBytes));
  assert.throws(() => start(s.lab, visitor, fields), /uploads quota/);
  s.lab.beginChallenge(visitor.token, fields);
  assert.throws(() => s.lab.beginChallenge(visitor.token, fields), /challenges quota/);
  s.advance(601_000);
  const cleaned = s.lab.cleanup();
  assert.ok(cleaned.sessions >= 6 && cleaned.challenges >= 2);
  assert.equal(cleaned.uploads, 1);
  s.restart();
  assert.throws(() => s.lab.feed(visitor.token, s.scope), /expired/);
  const nextToken = s.lab.session(organization, 'visitor', visitor.device);
  assert.throws(() => s.lab.offset(nextToken, upload), /expired/);
  const fresh = start(s.lab, {...visitor, token:nextToken}, fields);
  assert.equal(verifyReceipt(resumePackage(s.lab, nextToken, visitor.key, fresh, path), s.keys.publicKey).status, 'submitted');
});

test('discarded and expired candidates release capacity, with bounded receipt retention', t => {
  const s = setup(t, {objects: 2});
  const issuer = s.actor('issuer'), visitor = s.actor('visitor'), reviewer = s.actor('reviewer');
  const issue = publishedIssue(s, issuer, reviewer);
  const rejected = returnPackage(s, issue, 'reject-quota');
  const rejectID = candidate(s.lab, visitor, rejected);
  const decide = (actor, id, decision) => {
    const {challenge} = s.lab.decisionChallenge(actor.token, id, decision);
    return s.lab.decide(actor.token, challenge, signChallenge(challenge, actor.key), decision);
  };
  const receipt = decide(reviewer, rejectID, 'reject');
  const cancelled = candidate(s.lab, visitor, returnPackage(s, issue, 'cancel-quota'));
  decide(visitor, cancelled, 'cancel');
  candidate(s.lab, visitor, returnPackage(s, issue, 'expire-quota'));
  const renewed = () => { visitor.token = s.lab.session(organization, 'visitor', visitor.device); };
  assert.deepEqual(s.lab.decisionChallenge(reviewer.token, rejectID, 'reject').receipt, receipt);
  s.advance(8 * 86400_000);
  assert.ok(s.lab.cleanup().candidatePayloads >= 3);
  renewed();
  candidate(s.lab, visitor, returnPackage(s, issue, 'reuse-quota'));
  s.advance(31 * 86400_000);
  s.lab.cleanup();
  renewed();
  assert.equal(s.lab.recoverSubmission(visitor.token, describePackage(rejected)), null);
  assert.notEqual(candidate(s.lab, visitor, rejected), rejectID);
});

test('separate restore authority blocks revocation rollback and conflicting publication history', t => {
  const s = setup(t, {}, true);
  const issuer = s.actor('issuer'), visitor = s.actor('visitor'), reviewer = s.actor('reviewer');
  publishedIssue(s, issuer, reviewer);
  const snapshot = label => {
    const folder = join(s.root, label);
    mkdirSync(folder, {mode: 0o700});
    s.lab.backup(join(folder, 'sync.sqlite'));
    return folder;
  };
  const old = snapshot('before-revocation');
  const openCopy = s.open(old);
  try {
    assert.equal(openCopy.feed(visitor.token, s.scope).length, 1);
    s.lab.revoke(visitor.device);
    assert.throws(() => openCopy.feed(visitor.token, s.scope), /stale|conflicting/);
    assert.throws(() => s.open(old), /stale|conflicting/);
  } finally { openCopy.close(); }
  const afterRevocation = snapshot('after-revocation');
  const restored = s.open(afterRevocation);
  try {
    assert.throws(() => restored.feed(visitor.token, s.scope), /revoked/);
    assert.equal(restored.feed(reviewer.token, s.scope).length, 1);
  } finally { restored.close(); }
  assert.throws(() => s.open(afterRevocation, null), /authority directory is required/);
  // A copied database cannot publish against a newer authority.
  const next = s.issue('issue-2', 'issue-1');
  approved(s.lab, reviewer, candidate(s.lab, issuer, next));
  assert.throws(() => s.open(afterRevocation), /stale|conflicting/);
  const latest = s.open(snapshot('latest'));
  try {
    assert.deepEqual(latest.feed(reviewer.token, s.scope).map(receipt => verifyReceipt(receipt, s.keys.publicKey).packageID),
      ['issue-1', 'issue-2']);
  } finally { latest.close(); }
});

test('original SQLite file recovers both sides of an interrupted authority commit', async t => {
  const s = setup(t, {}, true);
  const issuer = s.actor('issuer'), reviewer = s.actor('reviewer');
  publishedIssue(s, issuer, reviewer);
  const previous = join(s.root, 'previous');
  mkdirSync(previous, {mode: 0o700});
  s.lab.backup(join(previous, 'sync.sqlite'));
  const id = candidate(s.lab, issuer, s.issue('issue-2', 'issue-1'));
  const proof = s.lab.review(reviewer.token, id).challenge;
  const call = {operation: 'approve', token: reviewer.token, envelope: proof.toString('base64'),
    signature: signChallenge(proof, reviewer.key).toString('base64')};
  assert.equal((await s.worker({...call, kill: 'authority-before-db-commit'})).signal, 'SIGKILL');
  assert.throws(() => s.open(previous), /original database file/);
  assert.throws(() => s.lab.feed(reviewer.token, s.scope), /interrupted/);
  s.restart();
  assert.equal(s.lab.feed(reviewer.token, s.scope).length, 1);
  assert.equal((await s.worker({...call, kill: 'authority-after-db-commit'})).signal, 'SIGKILL');
  assert.throws(() => s.open(previous), /original database file/);
  s.restart();
  assert.deepEqual(s.lab.feed(reviewer.token, s.scope).map(row => verifyReceipt(row, s.keys.publicKey).sequence), [1, 2]);
  assert.throws(() => s.open(previous), /stale|conflicting/);
});
