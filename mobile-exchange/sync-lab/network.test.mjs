import assert from 'node:assert/strict';
import { execFileSync, execFile } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import { inspect, packSelected, readJSON } from '../adapter.mjs';
import { DurableSyncLab } from './durable.mjs';
import { chunkBytes, sha256 } from './protocol.mjs';
import { createNetworkLab } from './network.mjs';
import { DesktopNetworkSync, enrollNetworkDevice, LabTransport } from './network-client.mjs';
import { describePackage, signChallenge } from './desktop-client.mjs';
import { verifyReceipt } from './receipts.mjs';

const fixtures = fileURLToPath(new URL('../fixtures/', import.meta.url));
const paired = () => generateKeyPairSync('ec', {namedCurve: 'prime256v1'});

async function setup(t, options = {}) {
  const root = mkdtempSync(join(tmpdir(), 'cabinet-network-test-'));
  const cert = join(root, 'ca.pem'), leaf = join(root, 'leaf.pem'), tlsKey = join(root, 'tls.pem');
  const caKey = join(root, 'ca-key.pem'), csr = join(root, 'leaf.csr'), extensions = join(root, 'extensions');
  const openssl = args => execFileSync('openssl', args, {stdio: 'ignore'});
  openssl(['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1',
    '-nodes', '-keyout', caKey, '-out', cert, '-days', '1', '-subj', '/CN=Cabinet Fictional CA',
    '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,cRLSign']);
  openssl(['req', '-new', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1',
    '-nodes', '-keyout', tlsKey, '-out', csr, '-subj', '/CN=127.0.0.1']);
  writeFileSync(extensions, 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\nsubjectAltName=IP:127.0.0.1\n');
  openssl(['x509', '-req', '-in', csr, '-CA', cert, '-CAkey', caKey, '-CAcreateserial',
    '-out', leaf, '-days', '1', '-extfile', extensions]);
  const signing = paired();
  let offset = 0;
  const clock = () => Date.now() + offset;
  const store = join(root, 'database');
  const lab = new DurableSyncLab(store, {signer: signing.privateKey, now: clock});
  const design = readJSON(join(fixtures, 'cabinet-studio-design.json'));
  const map = readJSON(join(fixtures, 'desktop-export-map.json'));
  const scope = {organizationID: 'fictional-network', projectAuthority: map.authority, projectID: design.projectId};
  const actor = 'one-owner';
  lab.provision({accounts: [{organization: scope.organizationID, actor}, {organization: 'other-fictional', actor}],
    projects: [{organization: scope.organizationID, ...scope, members: [{actor, role:'owner'}]}]});
  const issue = join(root, 'issue.csx');
  packSelected(design, map, ['issued-proposal.pdf', 'issued-drawings.pdf'].map(name => join(fixtures, name)), issue);
  const network = createNetworkLab(lab, {key: readFileSync(tlsKey), cert: readFileSync(leaf), ...options});
  const origin = await network.listen();
  t.after(async () => { await network.close(); lab.close(); rmSync(root, {recursive:true, force:true}); });
  const transport = new LabTransport(origin, readFileSync(cert));
  const a = paired(), b = paired();
  const workInvite = lab.invite(scope.organizationID, actor, 'work');
  const work = await enrollNetworkDevice(transport, workInvite, a);
  const review = await enrollNetworkDevice(transport, lab.invite(scope.organizationID, actor, 'review'), b);
  const client = (name, credential, keys, settings = {}) =>
    new DesktopNetworkSync({transport, key: keys.privateKey, refresh: credential.refresh, serverKey: signing.publicKey,
      scope, root: join(root, name), retryDelay: 2, ...settings});
  return {root, cert, lab, signing, scope, actor, issue, transport, origin, work, review, workInvite, a, b, client,
    advance(ms) { offset += ms; }};
}

function scanTransfer(s, name, size = chunkBytes + 389) {
  const base = inspect(s.issue);
  const source = Buffer.from('{"name":"Fictional kitchen"}');
  const model = Buffer.alloc(size, 30);
  const attach = (id, title, role, mediaType, bytes) =>
    ({id,title,role,mediaType,byteCount:bytes.length,sha256:sha256(bytes)});
  const body = Buffer.from(JSON.stringify({
    format:base.manifest.format,version:2,direction:'scanTransfer',
    packageID:name,createdAt:base.manifest.createdAt,project:base.manifest.project,
    projectRevisionID:base.manifest.projectRevisionID,issuedFingerprint:base.fingerprint,visits:[],
    scans:[{scanID:name+'-scan',revisionID:name+'-rev',recordedAt:base.manifest.createdAt,
      location:base.manifest.snapshot.rooms[0].location,format:'roomPlan',standing:'estimated',
      jsonAssetID:name+'-json',usdzAssetID:name+'-model'}],
    assets:[attach(name+'-json','Capture','scanJSON','application/json',source),
      attach(name+'-model','Model','scanUSDZ','model/vnd.usdz+zip',model)],
  }));
  const path=join(s.root,name+'.csx');
  writeFileSync(path,Buffer.concat([Buffer.from('CSX2\n'+body.length.toString(16).padStart(8,'0')+'\n'),body,source,model]));
  return path;
}

async function submit(s, name, file) {
  const client = s.client(name, s.work, s.a);
  client.enqueue(file);
  const [receipt] = await client.flush();
  return verifyReceipt(receipt,s.signing.publicKey).candidateID;
}

test('localhost TLS, same-owner separate keys, interrupted outbox and feed import, and exact review bytes', async t => {
  let dropChunk = false, dropFinish = false, dropDownload = false, dropApproval = false;
  const s = await setup(t, {dropResponse(route) {
    if (route === 'PUT /v1/upload/chunk' && dropChunk) { dropChunk = false; return true; }
    if (route === 'POST /v1/upload/finish' && dropFinish) { dropFinish = false; return true; }
    if (route === 'POST /v1/approve' && dropApproval) { dropApproval = false; return true; }
    if (route === 'GET /v1/feed/chunk' && dropDownload) { dropDownload = false; return true; }
    return false;
  }});
  const issued = await submit(s, 'work-client', s.issue);
  const desk = s.client('review-client', s.review, s.b);
  assert.deepEqual((await desk.inbox()).map(item => item.candidateID), [issued]);
  const issueReview = await desk.review(issued);
  assert.deepEqual(readFileSync(issueReview.file), readFileSync(s.issue));
  const issuedProposal = issueReview.manifest.assets.find(asset => asset.role === 'proposal');
  const pdf = join(s.root, 'reviewed.pdf');
  desk.extractReviewedAsset(issueReview, issuedProposal.id, pdf);
  assert.equal(sha256(readFileSync(pdf)), issuedProposal.sha256);
  const issuedReceipt = verifyReceipt(await desk.approve(issueReview.challenge), s.signing.publicKey);
  assert.equal(issuedReceipt.actorID, issuedReceipt.reviewerID);
  assert.notEqual(issuedReceipt.actorDeviceID, issuedReceipt.reviewerDeviceID);
  assert.equal(issuedReceipt.sequence, 1);

  const file = scanTransfer(s, 'scan-a');
  const work = s.client('work-client', s.work, s.a);
  work.enqueue(file);
  dropChunk = dropFinish = true;
  const resumed = s.client('work-client', s.work, s.a);
  assert.equal(resumed.pendingCount,1);
  const [scan] = await resumed.flush();
  assert.equal(resumed.pendingCount,0);
  assert.equal(s.client('work-client', s.work, s.a).pendingCount,0);
  const candidateID = verifyReceipt(scan,s.signing.publicKey).candidateID;
  await assert.rejects(() => resumed.review(candidateID), error => error.status === 403);
  assert.deepEqual((await desk.inbox()).map(item => item.candidateID), [candidateID]);
  const scanned = await desk.review(candidateID);
  assert.equal(scanned.manifest.assets.length,2);
  assert.deepEqual(readFileSync(scanned.file),readFileSync(file));
  const originalCapture = scanned.manifest.assets.find(asset => asset.role === 'scanJSON');
  const extracted = join(s.root, 'reviewed-scan.json');
  desk.extractReviewedAsset(scanned, originalCapture.id, extracted);
  assert.equal(sha256(readFileSync(extracted)), originalCapture.sha256);
  dropApproval = true;
  assert.equal(verifyReceipt(await desk.approve(scanned.challenge),s.signing.publicKey).sequence,2);
  assert.deepEqual(await desk.inbox(),[]);
  await assert.rejects(() => resumed.inbox(), error => error.status === 403);

  const reader = s.client('reader-client',s.work,s.a);
  dropDownload = true;
  await assert.rejects(() => reader.pull(async () => { throw new Error('simulated import interruption'); }), /import interruption/);
  assert.equal(reader.cursor,0);
  const restarted = s.client('reader-client',s.work,s.a);
  const imported = [];
  await restarted.pull((entry, importedFile) => { imported.push([entry.sequence, inspect(importedFile).manifest.packageID]); });
  assert.deepEqual(imported, [[1,inspect(s.issue).manifest.packageID],[2,'scan-a']]);
  assert.equal(s.client('reader-client',s.work,s.a).cursor,2);
  assert.deepEqual(await restarted.pull(),[]);
});

test('scoped routes, bound invitations, strict TLS, request and enrollment limits', async t => {
  const s = await setup(t);
  const request = (...args) => s.transport.send(...args);
  await assert.rejects(() => request('POST','/v1/session','X'.repeat(43)), error => error.status === 401);
  await assert.rejects(() => enrollNetworkDevice(s.transport,s.workInvite,paired()),error=>error.status===401);
  const sameKey = s.lab.invite(s.scope.organizationID,s.actor,'review');
  await assert.rejects(() => enrollNetworkDevice(s.transport,sameKey,s.a),error=>error.status === 403);
  const auth = (await request('POST','/v1/session',s.work.refresh)).token;
  await assert.rejects(() => request('GET','/v1/feed',auth,undefined,{projectAuthority:s.scope.projectAuthority,
    projectID:'other-project',after:0,limit:1}),error=>error.status===403);
  await assert.rejects(() => request('PUT','/v1/upload/chunk',auth,Buffer.alloc(chunkBytes+1),{upload:'a',offset:0}),
    error => error.status === 413);
  await assert.rejects(() => request('POST','/v1/admin/restore',auth,{}),error=>error.status===404);
  const untrusted = new LabTransport(s.origin,execFileSync('openssl',['req','-x509','-newkey','ec','-pkeyopt',
    'ec_paramgen_curve:prime256v1','-nodes','-keyout',join(s.root,'wrong.pem'),'-days','1','-subj','/CN=Wrong fictional CA'],
    {stdio:['ignore','pipe','ignore']}));
  await assert.rejects(() => untrusted.send('POST','/v1/session',s.work.refresh),error=>error.status===0);
  for (let i=0; i<2; i++) {
    await enrollNetworkDevice(s.transport,s.lab.invite(s.scope.organizationID,s.actor,'work'),paired());
  }
  await assert.rejects(() => enrollNetworkDevice(s.transport,s.lab.invite(s.scope.organizationID,s.actor,'work'),paired()),
    error=>error.status===429);
  s.lab.revoke(s.work.device);
  await assert.rejects(() => request('POST','/v1/session',s.work.refresh),error=>error.status===401);
});

test('candidate rejection, cancellation, retention and online snapshot restoration', async t => {
  const s = await setup(t);
  const desk = s.client('review-client',s.review,s.b);
  const worker = s.client('sender',s.work,s.a);
  const issue = await submit(s,'work-client',s.issue);
  await desk.approve((await desk.review(issue)).challenge);
  const rejected = await submit(s,'work-client',scanTransfer(s,'rejected-scan'));
  const opened = await desk.review(rejected);
  const status = await desk.decide(rejected,'reject');
  assert.equal(verifyReceipt(status,s.signing.publicKey).status,'rejected');
  await assert.rejects(() => desk.approve(opened.challenge),error=>error.status===409);
  assert.deepEqual(await desk.decide(rejected,'reject'),status);
  const cancelled = await submit(s,'work-client',scanTransfer(s,'cancelled-scan'));
  assert.equal(verifyReceipt(await worker.decide(cancelled,'cancel'),s.signing.publicKey).status,'cancelled');
  await assert.rejects(() => worker.decide(issue,'cancel'),error=>error.status===409);
  assert.equal((await worker.pull()).length,1);
  const unfinished = scanTransfer(s,'incomplete-scan');
  const stageToken = s.lab.renew(s.work.refresh).token;
  const challenge = s.lab.beginChallenge(stageToken, describePackage(unfinished));
  const upload = s.lab.begin(stageToken, challenge, signChallenge(challenge,s.a.privateKey));
  const bytes = readFileSync(unfinished);
  s.lab.append(stageToken, upload, 0, bytes.subarray(0,chunkBytes));
  const restore = join(s.root,'restore'); mkdirSync(restore,{mode:0o700});
  const snap = join(restore,'sync.sqlite');
  s.lab.backup(snap);
  assert.throws(() => s.lab.backup(snap),/EEXIST/);
  const copy = new DurableSyncLab(restore,{signer:s.signing.privateKey});
  try {
    const owner = copy.renew(s.review.refresh).token;
    assert.deepEqual(copy.review(owner,rejected).receipt,status);
    assert.equal(copy.feed(owner,s.scope).length,1);
    assert.deepEqual(copy.readChunk(owner,s.scope,1,0),readFileSync(s.issue));
    const token = copy.renew(s.work.refresh).token;
    assert.equal(copy.offset(token,upload),chunkBytes);
    copy.append(token,upload,chunkBytes,bytes.subarray(chunkBytes));
    const finish = copy.finalizeChallenge(token,upload);
    const receipt = copy.finalize(token,finish,signChallenge(finish,s.a.privateKey));
    assert.equal(verifyReceipt(receipt,s.signing.publicKey).fileDigest,sha256(bytes));
  } finally { copy.close(); }
  s.advance(24*60*60_000+10_000);
  assert.equal(s.lab.cleanup().candidatePayloads,2);
  const fresh = await enrollNetworkDevice(s.transport,s.lab.invite(s.scope.organizationID,s.actor,'review'),paired());
  const token = (await s.transport.send('POST','/v1/session',fresh.refresh)).token;
  assert.deepEqual((await s.transport.send('POST','/v1/review',token,{candidate:rejected})).receipt,status);
  await assert.rejects(() => s.transport.send('GET','/v1/review/chunk',token,undefined,{candidate:rejected,offset:0}),
    error=>error.status===403);
});

test('loopback request budget rejects excess requests and resets', async t => {
  let slot = 0;
  const s = await setup(t,{requestBudget:5,now:()=>slot});
  const req = () => s.transport.send('POST','/v1/session',s.work.refresh);
  await req();
  await assert.rejects(req,error=>error.status===429);
  slot=60_000;
  await req();
});

test('provable lifetime renewal, same-key recovery, and pinned project membership stay scoped', async t => {
  const s = await setup(t);
  const second = {...s.scope, projectID: 'fictional-second'};
  const hidden = {...s.scope, projectID: 'fictional-hidden'};
  s.lab.addProject(s.scope.organizationID, second, [{actor: s.actor, role: 'owner'}]);
  s.lab.addProject(s.scope.organizationID, hidden, []);
  s.lab.addProject('other-fictional', {...second, projectID: 'different-organization'}, [{actor: s.actor, role: 'owner'}]);
  const request = (...args) => s.transport.send(...args);
  s.advance(12 * 3600_000);
  const old = (await request('POST', '/v1/session', s.work.refresh)).token;
  const projects = (await request('GET', '/v1/projects', old)).projects;
  assert.deepEqual(new Set(projects.map(project => project.projectID)), new Set([s.scope.projectID, second.projectID]));
  assert.ok(projects.every(project => project.organizationID === s.scope.organizationID));
  const {challenge} = await request('POST', '/v1/credential/challenge', old);
  const envelope = Buffer.from(challenge, 'base64url');
  const signed = key => ({envelope: challenge, signature: signChallenge(envelope, key).toString('base64url')});
  await assert.rejects(() => request('POST', '/v1/credential/renew', old, signed(s.b.privateKey)), error => error.status === 401);
  await request('POST', '/v1/credential/renew', old, signed(s.a.privateKey));
  await assert.rejects(() => request('POST', '/v1/credential/renew', old, signed(s.a.privateKey)), error => error.status === 401);
  s.advance(13 * 3600_000);
  await request('POST', '/v1/session', s.work.refresh);
  s.advance(12 * 3600_000);
  await assert.rejects(() => request('POST', '/v1/session', s.work.refresh), error => error.status === 401);
  const recovery = () => enrollNetworkDevice(s.transport, s.lab.invite(s.scope.organizationID, s.actor, 'work'), s.a);
  const recovered = await recovery();
  assert.equal(recovered.device, s.work.device);
  assert.notEqual(recovered.refresh, s.work.refresh);
  const checked = (await request('POST', '/v1/session', recovered.refresh)).token;
  await assert.rejects(() => request('POST', '/v1/session', s.work.refresh), error => error.status === 401);
  await assert.rejects(() => request('GET','/v1/feed',checked,undefined,
    {projectAuthority: second.projectAuthority, projectID: hidden.projectID, after:0, limit:1}), error => error.status === 403);
  s.lab.revoke(s.work.device);
  await assert.rejects(recovery, error => error.status === 401);
  await assert.rejects(() => request('GET','/v1/projects',checked), error => error.status === 401);
});

test('Swift queue and verified cursor interoperate with real Node TLS routes after client recreation',
  {skip: !process.env.CABINET_SWIFT_NETWORK_CHECK}, async t => {
  let dropChunk = false, dropFinish = false, dropApproval = false;
  const s = await setup(t, {dropResponse(route) {
    if (route === 'PUT /v1/upload/chunk' && dropChunk) { dropChunk = false; return true; }
    if (route === 'POST /v1/upload/finish' && dropFinish) { dropFinish = false; return true; }
    if (route === 'POST /v1/approve' && dropApproval) { dropApproval = false; return true; }
    return false;
  }});
  const issued = await submit(s,'work-client',s.issue);
  const desk = s.client('review-client',s.review,s.b);
  await desk.approve((await desk.review(issued)).challenge);
  const secondary = {...s.scope, projectID:'fictional-swift-second'};
  s.lab.addProject(s.scope.organizationID, secondary, [{actor:s.actor, role:'owner'}]);
  const path = scanTransfer(s,'swift-origin', 12 * 1024 * 1024 + 389);
  const invitation = purpose => ({
    endpoint: s.origin.toString(), scope: s.scope, actorID: s.actor, purpose,
    invitation: s.lab.invite(s.scope.organizationID, s.actor, purpose),
    receiptSPKI: s.signing.publicKey.export({type:'spki', format:'der'}).toString('base64'),
    authorityCertificate: execFileSync('openssl',['x509','-in',s.cert,'-outform','DER']).toString('base64'),
  });
  const fixture = {work: invitation('work'), review: invitation('review'), recovery: invitation('work'),
    secondary, source: pathToFileURL(path).toString()};
  writeFileSync(join(s.root,'fixture.json'), JSON.stringify(fixture), {mode: 0o600});
  dropChunk = dropFinish = dropApproval = true;
  const {stdout} = await promisify(execFile)(process.env.CABINET_SWIFT_NETWORK_CHECK,[s.root],{timeout:30000});
  const result = JSON.parse(stdout);
  assert.equal(result.cursor,2);
  const submitted = verifyReceipt(result.submissions[0],s.signing.publicKey);
  assert.equal(submitted.packageID,'swift-origin');
  assert.equal(dropApproval, false);
  assert.ok(submitted.byteLength > 8 * 1024 * 1024);
  const receivingDevice = s.client('second-device',s.work,s.a);
  await receivingDevice.pull((entry, downloaded) => {
    if (entry.direction === 'scanTransfer') assert.deepEqual(readFileSync(downloaded),readFileSync(path));
  });
  assert.equal(receivingDevice.cursor,2);

});
