import { randomBytes, randomUUID } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { approve, inspect, review } from '../adapter.mjs';
import { audience, canonicalEnvelope, insist, parsePublicKey, readSignedEnvelope, sha256 } from './protocol.mjs';

const lifetime = 60_000;
const randomToken = () => randomBytes(32).toString('base64url');
const principal = (organization, actor) => JSON.stringify([organization, actor]);
const projectKey = (organization, authority, project) => JSON.stringify([organization, authority, project]);
const same = (a, b) => a.organization === b.organization && a.actor === b.actor;
const descriptor = value => Object.fromEntries(['projectAuthority', 'projectID', 'direction', 'issueFingerprint',
  'packageID', 'manifestDigest', 'fileDigest', 'byteLength'].map(field => [field, value[field]]));

// Deliberately in-process. Its caller supplies disposable identities and fictional issued files.
// This implementation does not listen on a network port or share the Shop Clock identity system.
export class SyncLab {
  #root = mkdtempSync(join(tmpdir(), 'cabinet-sync-lab-'));
  #clock;
  #accounts = new Set();
  #projects = new Map();
  #sessions = new Map();
  #keys = new Map();
  #nonces = new Map();
  #uploads = new Map();
  #candidates = new Map();
  #committed = new Map();

  constructor({ accounts, projects, now = Date.now }) {
    this.#clock = now;
    try {
      for (const account of accounts) this.#accounts.add(principal(account.organization, account.actor));
      for (const project of projects) {
        const directory = join(this.#root, randomUUID());
        mkdirSync(directory, {mode: 0o700});
        const issued = join(directory, 'issued.csx');
        copyFileSync(project.issued, issued);
        const { manifest, fingerprint } = inspect(issued);
        insist(manifest.direction === 'project', 'Expected a fictional issued base');
        const key = projectKey(project.organization, manifest.project.authority, manifest.project.id);
        insist(!this.#projects.has(key), 'Duplicate lab project authority');
        const members = new Map(project.members.map(member => [member.actor, new Set(member.roles)]));
        this.#projects.set(key, { issued, fingerprint, members, archive: join(directory, 'approved'), generation: 0 });
      }
    } catch (error) {
      this.close();
      throw error;
    }
  }

  close() {
    for (const value of [this.#accounts, this.#projects, this.#sessions, this.#keys, this.#nonces,
      this.#uploads, this.#candidates, this.#committed]) value.clear();
    rmSync(this.#root, {recursive: true, force: true});
  }

  // The tests stand in for the organization's identity provider and administrator.
  session(organization, actor, deviceKeyID = null) {
    insist(this.#accounts.has(principal(organization, actor)), 'Unknown lab actor');
    if (deviceKeyID) this.#key({organization, actor, deviceKeyID});
    const token = randomToken();
    this.#sessions.set(token, {organization, actor, deviceKeyID, expires: this.#clock() + 10 * lifetime});
    return token;
  }

  revokeDevice(deviceKeyID) { this.#keys.delete(deviceKeyID); }

  removeMember(organization, authority, project, actor) {
    this.#projects.get(projectKey(organization, authority, project))?.members.delete(actor);
  }

  enrollmentChallenge(token, spki) {
    const owner = this.#session(token);
    insist(!owner.deviceKeyID, 'Use the identity-provider session to enroll');
    parsePublicKey(spki);
    return this.#challenge(owner, 'enroll', { publicKeyDigest: sha256(spki) }, randomUUID());
  }

  enroll(token, spki, bytes, signature) {
    const owner = this.#session(token);
    insist(!owner.deviceKeyID, 'Use the identity-provider session to enroll');
    const key = parsePublicKey(spki);
    const signed = this.#verify(owner, 'enroll', key, bytes, signature);
    insist(signed.publicKeyDigest === sha256(spki) && !this.#keys.has(signed.deviceKeyID), 'Enrollment key changed');
    this.#keys.set(signed.deviceKeyID, { ...owner, key });
    this.#nonces.delete(signed.nonce);
    return signed.deviceKeyID;
  }

  beginChallenge(token, fields) {
    const owner = this.#device(token);
    const binding = descriptor(fields);
    insist(binding.direction === "visitReturn", "This prototype accepts only visit returns");
    this.#project(owner, binding, 'submit');
    return this.#challenge(owner, 'begin', binding);
  }

  begin(token, bytes, signature) {
    const owner = this.#device(token);
    const signed = this.#verify(owner, 'begin', owner.key, bytes, signature);
    this.#project(owner, signed, 'submit');
    const uploadID = randomUUID();
    this.#uploads.set(uploadID, {owner, fields: descriptor(signed), chunks: [], offset: 0,
      expires: this.#clock() + 5 * lifetime});
    this.#nonces.delete(signed.nonce);
    return uploadID;
  }

  uploadOffset(token, id) { return this.#upload(token, id).offset; }

  append(token, id, offset, bytes) {
    const open = this.#upload(token, id);
    insist(Buffer.isBuffer(bytes) && bytes.length > 0 && offset === open.offset &&
      open.offset + bytes.length <= open.fields.byteLength, 'Invalid upload offset or chunk size');
    open.chunks.push(Buffer.from(bytes));
    open.offset += bytes.length;
    return open.offset;
  }

  finalizeChallenge(token, uploadID) {
    const upload = this.#upload(token, uploadID);
    return this.#challenge(upload.owner, 'finalize', {...upload.fields, uploadID});
  }

  finalize(token, bytes, signature) {
    const owner = this.#device(token);
    const signed = this.#verify(owner, 'finalize', owner.key, bytes, signature);
    const upload = this.#upload(token, signed.uploadID);
    const project = this.#project(owner, signed, 'submit');
    const payload = Buffer.concat(upload.chunks, upload.offset);
    insist(payload.length === signed.byteLength && sha256(payload) === signed.fileDigest, 'Upload bytes do not match the signed descriptor');
    const id = JSON.stringify([owner.organization, signed.projectAuthority, signed.projectID, signed.packageID]);
    const prior = this.#committed.get(id);
    if (prior) {
      insist(JSON.stringify(prior.fields) === JSON.stringify(descriptor(signed)) && same(prior.owner, owner), 'Package ID belongs to another submission');
      this.#uploads.delete(signed.uploadID);
      this.#nonces.delete(signed.nonce);
      return prior.candidateID;
    }
    const candidateID = randomUUID();
    const path = join(this.#root, candidateID + '.csx');
    try {
      writeFileSync(path, payload, {flag: 'wx', mode: 0o600});
      const { manifest, fingerprint } = inspect(path);
      insist(manifest.project.id === signed.projectID && manifest.project.authority === signed.projectAuthority &&
        manifest.packageID === signed.packageID && manifest.direction === signed.direction &&
        manifest.issuedFingerprint === signed.issueFingerprint && fingerprint === signed.manifestDigest,
        'CSX manifest does not match the signed descriptor');
      review(project.issued, path, project.archive);
      const candidate = {candidateID, owner, fields: descriptor(signed), path, approval: null};
      this.#candidates.set(candidateID, candidate);
      this.#committed.set(id, candidate);
      this.#uploads.delete(signed.uploadID);
      this.#nonces.delete(signed.nonce);
      return candidateID;
    } catch (error) {
      rmSync(path, {force: true});
      throw error;
    }
  }

  review(token, candidateID) {
    const {owner, candidate, project} = this.#candidate(token, candidateID);
    const preview = this.#reviewCandidate(project, candidate);
    const challenge = this.#challenge(owner, 'approve', {...candidate.fields, candidateID,
      archiveGeneration: project.generation});
    return {status: candidate.approval ? 'approved' : preview.status, additions: preview.additions, challenge};
  }

  approve(token, bytes, signature) {
    const owner = this.#device(token);
    const signed = this.#verify(owner, 'approve', owner.key, bytes, signature);
    const {candidate, project} = this.#candidate(token, signed.candidateID);
    if (candidate.approval) {
      this.#nonces.delete(signed.nonce);
      return candidate.approval;
    }
    insist(signed.archiveGeneration === project.generation, 'Archive changed since review');
    const preview = this.#reviewCandidate(project, candidate);
    const result = approve(project.issued, candidate.path, project.archive, preview.approvalToken);
    // There are no suspension points between validation, filesystem publication and generation update.
    if (result.status === 'approved') project.generation++;
    candidate.approval = Object.freeze({candidateID: signed.candidateID, status: result.status, generation: project.generation});
    this.#nonces.delete(signed.nonce);
    return candidate.approval;
  }

  #reviewCandidate(project, candidate) {
    insist(sha256(readFileSync(candidate.path)) === candidate.fields.fileDigest, 'Staged candidate bytes changed');
    const preview = review(project.issued, candidate.path, project.archive);
    insist(preview.fingerprint === candidate.fields.manifestDigest, 'Staged candidate manifest changed');
    return preview;
  }

  #session(token) {
    const session = this.#sessions.get(token);
    insist(session && session.expires > this.#clock(), 'Session missing or expired');
    return session;
  }

  #key(owner) {
    const record = this.#keys.get(owner.deviceKeyID);
    insist(record && same(record, owner), 'Device key missing or revoked');
    return record.key;
  }

  #device(token) {
    const owner = this.#session(token);
    return {...owner, key: this.#key(owner)};
  }

  #project(owner, fields, role) {
    const found = this.#projects.get(projectKey(owner.organization, fields.projectAuthority, fields.projectID));
    insist(found?.members.get(owner.actor)?.has(role), 'Project role denied');
    insist(found.fingerprint === fields.issueFingerprint, 'Issued base does not match');
    return found;
  }

  #challenge(owner, operation, fields, deviceKeyID = owner.deviceKeyID) {
    const nonce = randomToken();
    const now = this.#clock();
    const value = {...fields, operation, nonce, version: 1, audience, deviceKeyID,
      actorID: owner.actor, organizationID: owner.organization,
      issuedAt: new Date(now).toISOString(), expiresAt: new Date(now + lifetime).toISOString()};
    const bytes = canonicalEnvelope(value);
    for (const [id, pending] of this.#nonces) if (pending.expires <= now) this.#nonces.delete(id);
    this.#nonces.set(nonce, {bytes, expires: now + lifetime});
    return Buffer.from(bytes);
  }

  #verify(owner, operation, key, bytes, signature) {
    const signed = readSignedEnvelope(bytes, signature, key);
    insist(signed.operation === operation && signed.actorID === owner.actor &&
      signed.organizationID === owner.organization && (!owner.deviceKeyID || signed.deviceKeyID === owner.deviceKeyID),
      'Signed operation disagrees with session');
    const issued = this.#nonces.get(signed.nonce);
    insist(issued && issued.expires > this.#clock() && issued.bytes.equals(bytes), 'Challenge expired, used, or changed');
    return signed;
  }

  #upload(token, id) {
    const owner = this.#device(token);
    const found = this.#uploads.get(id);
    insist(found && found.expires > this.#clock() && same(found.owner, owner) &&
      found.owner.deviceKeyID === owner.deviceKeyID, 'Upload missing or not authorized');
    this.#project(owner, found.fields, 'submit');
    return found;
  }

  #candidate(token, id) {
    const owner = this.#device(token);
    const candidate = this.#candidates.get(id);
    insist(candidate && candidate.owner.organization === owner.organization, 'Candidate missing or not authorized');
    return {owner, candidate, project: this.#project(owner, candidate.fields, 'review')};
  }
}
