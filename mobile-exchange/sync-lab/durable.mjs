import { createHash, createPublicKey, randomBytes, randomUUID } from 'node:crypto';
import { closeSync, openSync, rmSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { inspect, stable, validateReturnAgainst, validateReturnHistory } from '../adapter.mjs';
import { audience, canonicalEnvelope, chunkBytes, insist, maxPayloadBytes, packageDescriptor, parsePublicKey,
  readSignedEnvelope, sha256 } from './protocol.mjs';
import { serverKeyID, signReceipt } from './receipts.mjs';
import { LabStore } from './store.mjs';

export { chunkBytes };
const minute = 60_000;
const defaults = { bytes: 64 * 1024 * 1024, uploads: 8, objects: 256, sessions: 64, challenges: 128 };
const id = /^[A-Za-z0-9._:-]{1,128}$/;
const pack = JSON.stringify;
const decode = JSON.parse;
const digestToken = value => sha256(typeof value === 'string' ? value : '');
const opaque = () => randomBytes(32).toString('base64url');
const scopeOf = (org, fields) => pack([org, fields.projectAuthority, fields.projectID]);
const publisherRole = fields => fields.direction === 'project' ? 'issue' : 'submit';


export class DurableSyncLab {
  #store;
  #scratch;
  #signer;
  #keyID;
  #now;
  #limits;
  #checkpoint;

  constructor(root, { signer, now = Date.now, limits = {}, checkpoint = () => {} }) {
    insist(signer?.type === 'private', 'A disposable server signing key is required');
    const publicKey = createPublicKey(signer);
    parsePublicKey(publicKey.export({ format: 'der', type: 'spki' }));
    this.#signer = signer;
    this.#keyID = serverKeyID(publicKey);
    this.#now = now;
    this.#checkpoint = checkpoint;
    this.#limits = { ...defaults, ...limits };
    insist(Object.keys(this.#limits).length === Object.keys(defaults).length &&
      Object.values(this.#limits).every(n => Number.isSafeInteger(n) && n > 0), 'Invalid lab limits');
    this.#scratch = join(root, 'verify.csx');
    this.#store = new LabStore(root);
    try {
      this.#store.transaction(() => {
        this.#pin('server', this.#keyID);
        this.#pin('limits', stable(this.#limits));
        rmSync(this.#scratch, { force: true });
        this.#cleanup();
      });
    } catch (error) {
      this.close();
      throw error;
    }
  }

  close() { this.#store.close(); }

  // Trusted, local fixture provisioner. This does not stand in for an HTTP authentication endpoint.
  provision({accounts, projects}) {
    this.#store.transaction(() => {
      insist(!this.#store.get("SELECT 1 FROM config WHERE name='provisioned'"), 'Fixture store already provisioned');
      for (const {organization, actor} of accounts) {
        insist([organization, actor].every(value => typeof value === 'string' && id.test(value)), 'Invalid fictional account');
        this.#store.run('INSERT INTO accounts VALUES (?,?)', organization, actor);
      }
      for (const {organization, projectAuthority, projectID, members} of projects) {
        insist([organization, projectAuthority, projectID].every(value => typeof value === 'string' && id.test(value)),
          'Invalid fictional project');
        const scope = scopeOf(organization, {projectAuthority, projectID});
        this.#store.run('INSERT INTO projects (scope) VALUES (?)', scope);
        for (const {actor, role} of members) this.#setRole(organization, scope, actor, role);
      }
      this.#pin('provisioned', '1');
    });
  }

  setRole(organization, project, actor, role) {
    this.#store.transaction(() => this.#setRole(organization, scopeOf(organization, project), actor, role));
  }

  revoke(device) {
    this.#store.transaction(() => {
      this.#store.run('UPDATE devices SET revoked=1 WHERE device=?', device);
      this.#store.run('DELETE FROM sessions WHERE device=?', device);
      this.#store.run('DELETE FROM uploads WHERE device=? AND sealed=0', device);
    });
  }

  session(organization, actor, device = null) {
    return this.#store.transaction(() => {
      this.#cleanup();
      insist(this.#store.get('SELECT 1 FROM accounts WHERE org=? AND actor=?', organization, actor), 'Unknown fictional actor');
      if (device) this.#deviceKey({ org: organization, actor, device });
      this.#quota('sessions', 'SELECT count(*) n FROM sessions');
      const token = opaque();
      this.#store.run('INSERT INTO sessions VALUES (?,?,?,?,?)', digestToken(token), organization, actor, device, this.#now() + 10 * minute);
      return token;
    });
  }

  enrollmentChallenge(token, spki) {
    return this.#store.transaction(() => {
      const owner = this.#session(token);
      insist(!owner.device, 'Enrollment requires the fixture identity session');
      parsePublicKey(spki);
      return this.#challenge(owner, 'enroll', {publicKeyDigest: sha256(spki)}, randomUUID());
    });
  }

  enroll(token, spki, bytes, signature) {
    return this.#store.transaction(() => {
      const owner = this.#session(token);
      insist(!owner.device, 'Enrollment requires the fixture identity session');
      const signed = this.#verify(owner, 'enroll', bytes, signature, parsePublicKey(spki));
      insist(signed.publicKeyDigest === sha256(spki), 'Enrollment key changed');
      this.#store.run('INSERT INTO devices(device,org,actor,spki) VALUES (?,?,?,?)',
        signed.deviceKeyID, owner.org, owner.actor, spki);
      this.#consume(signed);
      return signed.deviceKeyID;
    });
  }

  beginChallenge(token, fields) {
    return this.#store.transaction(() => {
      const owner = this.#device(token);
      const binding = packageDescriptor(fields);
      const project = this.#project(owner, binding, publisherRole(binding));
      this.#base(project, binding);
      return this.#challenge(owner, 'begin', binding);
    });
  }

  begin(token, bytes, signature) {
    return this.#store.transaction(() => {
      const owner = this.#device(token);
      const signed = this.#verify(owner, 'begin', bytes, signature);
      const project = this.#project(owner, signed, publisherRole(signed));
      this.#base(project, signed);
      this.#cleanup();
      this.#quota('uploads', 'SELECT count(*) n FROM uploads WHERE sealed=0');
      this.#quota('bytes', 'SELECT coalesce(sum(size),0) n FROM uploads', signed.byteLength);
      const upload = randomUUID();
      this.#store.run('INSERT INTO uploads(id,scope,actor,device,descriptor,size,expires) VALUES (?,?,?,?,?,?,?)',
        upload, project.scope, owner.actor, owner.device, pack(packageDescriptor(signed)), signed.byteLength, this.#now() + 5 * minute);
      this.#consume(signed);
      return upload;
    });
  }

  offset(token, upload) { return this.#store.transaction(() => this.#upload(token, upload).row.offset); }

  append(token, upload, offset, bytes) {
    return this.#store.transaction(() => {
      const {row} = this.#upload(token, upload);
      insist(Buffer.isBuffer(bytes) && offset === row.offset && bytes.length > 0 &&
        bytes.length === Math.min(chunkBytes, row.size - row.offset), 'Invalid upload offset or chunk size');
      this.#store.run('INSERT INTO chunks VALUES (?,?,?)', upload, offset, bytes);
      const next = offset + bytes.length;
      this.#store.run('UPDATE uploads SET offset=? WHERE id=?', next, upload);
      this.#checkpoint('append-before-commit');
      return next;
    });
  }

  finalizeChallenge(token, upload) {
    return this.#store.transaction(() => {
      const {owner, row} = this.#upload(token, upload);
      return this.#challenge(owner, 'finalize', {...decode(row.descriptor), uploadID: upload});
    });
  }

  finalize(token, bytes, signature) {
    return this.#store.transaction(() => {
      const owner = this.#device(token);
      const signed = this.#verify(owner, 'finalize', bytes, signature);
      const {row} = this.#upload(token, signed.uploadID);
      insist(row.id === signed.uploadID && row.descriptor === pack(packageDescriptor(signed)) && row.size === row.offset,
        'Incomplete or changed upload');
      const project = this.#project(owner, signed, publisherRole(signed));
      const already = this.#submission(project, owner, signed);
      // Verify even exact retries if they used a fresh upload instead of the receipt endpoint.
      const manifest = this.#inspectStaging(row, signed);
      if (already) {
        this.#store.run('DELETE FROM uploads WHERE id=?', row.id);
        this.#consume(signed);
        return already;
      }
      this.#eligible(project, manifest, signed);
      this.#quota('objects', 'SELECT count(*) n FROM candidates');
      const receipt = this.#receipt(owner.org, row.id, owner.actor, null, 0, signed);
      this.#store.run('UPDATE uploads SET sealed=1 WHERE id=?', row.id);
      this.#store.run('INSERT INTO candidates(id,scope,actor,package,direction,descriptor,manifest,submitted) VALUES (?,?,?,?,?,?,?,?)',
        row.id, project.scope, owner.actor, signed.packageID, signed.direction, row.descriptor, pack(manifest), pack(receipt));
      this.#consume(signed);
      this.#checkpoint('finalize-before-commit');
      return receipt;
    });
  }

  recoverSubmission(token, fields) {
    return this.#store.transaction(() => {
      const owner = this.#device(token);
      const project = this.#project(owner, fields, publisherRole(fields));
      return this.#submission(project, owner, fields);
    });
  }

  review(token, candidateID) {
    return this.#store.transaction(() => {
      const {owner, candidate, project, fields} = this.#reviewer(token, candidateID);
      if (candidate.approved) return {receipt: decode(candidate.approved)};
      this.#eligible(project, decode(candidate.manifest), fields);
      return {
        manifest: decode(candidate.manifest),
        challenge: this.#challenge(owner, 'approve', {...fields, candidateID, archiveGeneration: project.generation}),
      };
    });
  }

  approve(token, bytes, signature) {
    return this.#store.transaction(() => {
      const owner = this.#device(token);
      const signed = this.#verify(owner, 'approve', bytes, signature);
      const {candidate, project, fields} = this.#reviewer(token, signed.candidateID);
      insist(pack(fields) === pack(packageDescriptor(signed)), 'Candidate changed since review');
      if (candidate.approved) {
        this.#consume(signed);
        return decode(candidate.approved);
      }
      insist(signed.archiveGeneration === project.generation, 'Archive changed since review');
      this.#eligible(project, decode(candidate.manifest), fields);
      const next = project.generation + 1;
      const receipt = this.#receipt(owner.org, candidate.id, candidate.actor, owner.actor, next, fields);
      this.#store.run('UPDATE candidates SET approved=?,sequence=? WHERE id=?', pack(receipt), next, candidate.id);
      this.#store.run('UPDATE projects SET generation=?,head=? WHERE scope=?', next,
        fields.direction === 'project' ? candidate.id : project.head, project.scope);
      this.#consume(signed);
      this.#checkpoint('approve-before-commit');
      return receipt;
    });
  }

  feed(token, fields, after = 0, limit = 32) {
    return this.#store.transaction(() => {
      const project = this.#project(this.#device(token), fields);
      insist(Number.isSafeInteger(after) && after >= 0 && Number.isSafeInteger(limit) && limit > 0 && limit <= 64,
        'Invalid feed window');
      return this.#store.all('SELECT approved FROM candidates WHERE scope=? AND sequence>? ORDER BY sequence LIMIT ?',
        project.scope, after, limit).map(row => decode(row.approved));
    });
  }

  readChunk(token, fields, sequence, offset) {
    return this.#store.transaction(() => {
      const project = this.#project(this.#device(token), fields);
      insist(Number.isSafeInteger(sequence) && sequence > 0 && Number.isSafeInteger(offset) &&
        offset >= 0 && offset % chunkBytes === 0, 'Invalid download position');
      const row = this.#store.get('SELECT bytes FROM chunks WHERE upload=(SELECT id FROM candidates WHERE scope=? AND sequence=?) AND offset=?',
        project.scope, sequence, offset);
      insist(row, 'Published chunk unavailable');
      return Buffer.from(row.bytes);
    });
  }

  cleanup() { return this.#store.transaction(() => this.#cleanup()); }

  #pin(name, value) {
    const current = this.#store.get('SELECT value FROM config WHERE name=?', name);
    if (current) insist(current.value === value, 'Restart configuration does not match lab database');
    else this.#store.run('INSERT INTO config VALUES (?,?)', name, value);
  }

  #setRole(org, scope, actor, role) {
    insist(this.#store.get('SELECT 1 FROM accounts WHERE org=? AND actor=?', org, actor), 'Unknown fictional actor');
    if (role === null) this.#store.run('DELETE FROM members WHERE scope=? AND actor=?', scope, actor);
    else {
      insist(['read', 'submit', 'issue', 'review'].includes(role), 'Invalid or combined fixture role');
      this.#store.run('INSERT INTO members VALUES (?,?,?) ON CONFLICT(scope,actor) DO UPDATE SET role=excluded.role',
        scope, actor, role);
    }
  }

  #quota(type, query, amount = 1) {
    insist(this.#store.get(query).n + amount <= this.#limits[type], 'Lab ' + type + ' quota exhausted');
  }

  #cleanup() {
    const now = this.#now();
    return {
      challenges: this.#store.run('DELETE FROM challenges WHERE expires<=?', now).changes,
      sessions: this.#store.run('DELETE FROM sessions WHERE expires<=?', now).changes,
      uploads: this.#store.run('DELETE FROM uploads WHERE sealed=0 AND expires<=?', now).changes,
    };
  }

  #session(token) {
    const owner = this.#store.get('SELECT * FROM sessions WHERE token=? AND expires>?', digestToken(token), this.#now());
    insist(owner, 'Session expired, missing or revoked');
    return owner;
  }

  #deviceKey(owner) {
    const dev = this.#store.get('SELECT spki FROM devices WHERE device=? AND org=? AND actor=? AND revoked=0',
      owner.device, owner.org, owner.actor);
    insist(dev, 'Device key missing or revoked');
    return parsePublicKey(Buffer.from(dev.spki));
  }

  #device(token) {
    const owner = this.#session(token);
    insist(owner.device, 'Device session required');
    return {...owner, key: this.#deviceKey(owner)};
  }

  #project(owner, fields, role) {
    const scope = scopeOf(owner.org, fields);
    const project = this.#store.get('SELECT p.*,m.role FROM projects p JOIN members m ON m.scope=p.scope WHERE p.scope=? AND m.actor=?',
      scope, owner.actor);
    insist(project && (role === undefined || project.role === role), 'Project role denied');
    return project;
  }

  #challenge(owner, operation, fields, deviceKeyID = owner.device) {
    const now = this.#now();
    this.#cleanup();
    this.#quota('challenges', 'SELECT count(*) n FROM challenges');
    const nonce = opaque();
    const bytes = canonicalEnvelope({...fields, version: 1, audience, operation, nonce, deviceKeyID,
      actorID: owner.actor, organizationID: owner.org, issuedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + minute).toISOString()});
    this.#store.run('INSERT INTO challenges VALUES (?,?,?,?)', digestToken(nonce), owner.token, bytes, now + minute);
    return bytes;
  }

  #verify(owner, operation, bytes, signature, key = owner.key) {
    const signed = readSignedEnvelope(bytes, signature, key);
    const challenge = this.#store.get('SELECT bytes FROM challenges WHERE nonce=? AND token=? AND expires>?',
      digestToken(signed.nonce), owner.token, this.#now());
    insist(signed.operation === operation && signed.organizationID === owner.org && signed.actorID === owner.actor &&
      (!owner.device || signed.deviceKeyID === owner.device) && challenge && Buffer.from(challenge.bytes).equals(bytes),
    'Challenge expired, used, changed or bound to another session');
    return signed;
  }

  #consume(signed) { this.#store.run('DELETE FROM challenges WHERE nonce=?', digestToken(signed.nonce)); }

  #upload(token, upload) {
    const owner = this.#device(token);
    const row = this.#store.get('SELECT * FROM uploads WHERE id=? AND actor=? AND device=? AND sealed=0 AND expires>?',
      upload, owner.actor, owner.device, this.#now());
    insist(row, 'Upload expired, missing or unauthorized');
    const fields = decode(row.descriptor);
    this.#project(owner, fields, publisherRole(fields));
    return {owner, row};
  }

  #submission(project, owner, fields) {
    const row = this.#store.get('SELECT actor,descriptor,submitted FROM candidates WHERE scope=? AND package=?',
      project.scope, fields.packageID);
    if (!row) return null;
    insist(row.actor === owner.actor && row.descriptor === pack(packageDescriptor(fields)),
      'Package ID is reserved for different submission bytes or actor');
    return decode(row.submitted);
  }

  #reviewer(token, candidateID) {
    const owner = this.#device(token);
    const candidate = this.#store.get('SELECT * FROM candidates WHERE id=?', candidateID);
    insist(candidate, 'Candidate unavailable');
    const fields = decode(candidate.descriptor);
    insist(candidate.scope === scopeOf(owner.org, fields), 'Candidate unavailable');
    const project = this.#project(owner, fields, 'review');
    insist(candidate.actor !== owner.actor, 'Self-approval is forbidden');
    return {owner, candidate, project, fields};
  }

  #base(project, fields) {
    if (fields.direction === 'project') {
      insist(fields.issueFingerprint === fields.manifestDigest, 'Issue must bind its own manifest fingerprint');
      return null;
    }
    const entries = this.#issued(project);
    const issue = entries.find(entry => entry.fingerprint === fields.issueFingerprint);
    insist(issue, 'Exact issued base has not been published');
    return issue;
  }

  #issued(project) {
    return this.#store.all("SELECT id,descriptor,manifest FROM candidates WHERE scope=? AND direction='project' AND sequence IS NOT NULL",
      project.scope).map(row => ({id: row.id, fingerprint: decode(row.descriptor).manifestDigest, manifest: decode(row.manifest)}));
  }

  #eligible(project, manifest, fields) {
    const base = this.#base(project, fields);
    if (fields.direction === 'project') {
      const issues = this.#issued(project);
      const previous = issues.find(issue => issue.id === project.head)?.manifest;
      insist((manifest.previousProjectRevisionID ?? null) === (previous?.projectRevisionID ?? null) &&
        !issues.some(issue => issue.manifest.projectRevisionID === manifest.projectRevisionID), 'Issued predecessor is stale or conflicting');
      const rooms = new Set(manifest.snapshot.rooms.map(room => stable(room.location)));
      insist((previous?.snapshot.rooms ?? []).every(room => rooms.has(stable(room.location))), 'Issued room history was removed');
      const assets = new Map(issues.flatMap(issue => issue.manifest.assets).map(asset => [asset.id, stable(asset)]));
      insist(manifest.assets.every(asset => !assets.has(asset.id) || assets.get(asset.id) === stable(asset)),
        'Immutable issued asset changed');
    } else {
      validateReturnAgainst(base, manifest);
      const history = this.#store.all("SELECT manifest FROM candidates WHERE scope=? AND direction!='project' AND sequence IS NOT NULL",
        project.scope).map(row => decode(row.manifest));
      validateReturnHistory(history, manifest);
      const exact = history.filter(item => item.issuedFingerprint === fields.issueFingerprint);
      const newRecord = [['visits', 'revisionID'], ['scans', 'revisionID'], ['assets', 'id'], ['sitePhotos', 'assetID']]
        .some(([collection, key]) => {
          const known = new Set(exact.flatMap(item => (item[collection] ?? []).map(record => record[key])));
          return (manifest[collection] ?? []).some(record => !known.has(record[key]));
        });
      insist(newRecord, 'This issue already contains those records');
    }
  }

  #inspectStaging(row, signed) {
    rmSync(this.#scratch, { force: true });
    try {
      const fd = openSync(this.#scratch, 'wx', 0o600);
      const hash = createHash('sha256');
      let length = 0;
      try {
        for (const {bytes} of this.#store.chunks(row.id)) {
          hash.update(bytes);
          length += bytes.length;
          for (let sent = 0; sent < bytes.length;) sent += writeSync(fd, bytes, sent, bytes.length - sent);
        }
      } finally { closeSync(fd); }
      insist(length === signed.byteLength && hash.digest('hex') === signed.fileDigest, 'Upload bytes do not match signed descriptor');
      this.#checkpoint('verification-before-inspect');
      const {manifest, fingerprint} = inspect(this.#scratch);
      insist(manifest.project.id === signed.projectID && manifest.project.authority === signed.projectAuthority &&
        manifest.packageID === signed.packageID && manifest.direction === signed.direction &&
        (manifest.direction === 'project' || manifest.issuedFingerprint === signed.issueFingerprint) &&
        fingerprint === signed.manifestDigest, 'CSX manifest does not match signed descriptor');
      return manifest;
    } finally { rmSync(this.#scratch, { force: true }); }
  }

  #receipt(org, candidateID, actorID, reviewerID, sequence, fields) {
    return signReceipt(this.#signer, this.#keyID, {organizationID: org, candidateID, actorID, reviewerID, sequence,
      issuedAt: new Date(this.#now()).toISOString(), status: sequence ? 'published' : 'submitted'}, fields);
  }
}
