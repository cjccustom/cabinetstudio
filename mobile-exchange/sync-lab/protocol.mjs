import { createHash, createPublicKey, verify } from 'node:crypto';

export const audience = 'cabinet-studio.consultation.sync-lab';
export const maxPayloadBytes = 256 * 1024 * 1024;
export const chunkBytes = 128 * 1024;
const id = /^[A-Za-z0-9._:-]{1,128}$/;
const hex = /^[a-f0-9]{64}$/;
const token = /^[A-Za-z0-9_-]{43}$/;
const operations = ['enroll', 'begin', 'finalize', 'approve', 'reject', 'cancel', 'renew-credential'];
const base = ['actorID', 'audience', 'deviceKeyID', 'expiresAt', 'issuedAt', 'nonce', 'operation', 'organizationID', 'version'];
const project = ['projectAuthority', 'projectID', 'direction', 'issueFingerprint', 'packageID', 'manifestDigest', 'fileDigest', 'byteLength'];
const fields = {
  "renew-credential": base,
  enroll: [...base, 'publicKeyDigest'],
  begin: [...base, ...project],
  finalize: [...base, ...project, 'uploadID'],
  approve: [...base, ...project, 'candidateID', 'archiveGeneration'],
  reject: [...base, ...project, 'candidateID'],
  cancel: [...base, ...project, 'candidateID'],
};

export const sha256 = data => createHash('sha256').update(data).digest('hex');

export function insist(condition, message) {
  if (!condition) throw new Error(message);
}

export function canonicalEnvelope(value) {
  insist(value && typeof value === 'object' && operations.includes(value.operation), 'Unknown signed operation');
  const keys = Object.keys(value).sort();
  insist(JSON.stringify(keys) === JSON.stringify([...fields[value.operation]].sort()), 'Invalid signed envelope fields');
  insist(value.version === 1 && value.audience === audience && token.test(value.nonce), 'Invalid signed envelope context');
  for (const key of ['actorID', 'deviceKeyID', 'organizationID']) {
    insist(typeof value[key] === 'string' && id.test(value[key]), 'Invalid identity');
  }
  for (const key of ['issuedAt', 'expiresAt']) {
    insist(typeof value[key] === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value[key]) &&
      Number.isFinite(Date.parse(value[key])) && new Date(value[key]).toISOString() === value[key], 'Invalid timestamp');
  }
  if (value.operation === 'enroll') {
    insist(typeof value.publicKeyDigest === 'string' && hex.test(value.publicKeyDigest), 'Invalid enrollment key digest');
  } else if (value.operation !== 'renew-credential') {
    for (const key of ['projectAuthority', 'projectID', 'packageID']) {
      insist(typeof value[key] === 'string' && id.test(value[key]), 'Invalid project identity');
    }
    for (const key of ['issueFingerprint', 'manifestDigest', 'fileDigest']) {
      insist(typeof value[key] === 'string' && hex.test(value[key]), 'Invalid package digest');
    }
    insist(['project', 'scanTransfer', 'visitReturn'].includes(value.direction) && Number.isSafeInteger(value.byteLength) &&
      value.byteLength > 0 && value.byteLength <= maxPayloadBytes, 'Invalid lab package direction or size');
    for (const key of ['uploadID', 'candidateID']) {
      if (key in value) insist(typeof value[key] === 'string' && id.test(value[key]), 'Invalid staged object ID');
    }
    if ('archiveGeneration' in value) {
      insist(Number.isSafeInteger(value.archiveGeneration) && value.archiveGeneration >= 0, 'Invalid archive generation');
    }
  }
  // All keys are ASCII and all signed values are validated scalars. Sorting and JSON encoding
  // this restricted object is the RFC 8785 representation.
  return Buffer.from(JSON.stringify(Object.fromEntries(keys.map(key => [key, value[key]]))));
}

export function readSignedEnvelope(bytes, signature, publicKey) {
  insist(Buffer.isBuffer(bytes) && bytes.length <= 4096, 'Invalid signed envelope bytes');
  const value = JSON.parse(bytes.toString('utf8'));
  // Round-trip comparison rejects duplicate keys, whitespace and alternate JSON encodings.
  insist(canonicalEnvelope(value).equals(bytes), 'Noncanonical signed envelope');
  insist(Buffer.isBuffer(signature) && signature.length === 64 &&
    verify('sha256', bytes, {key: publicKey, dsaEncoding: 'ieee-p1363'}, signature), 'Invalid device signature');
  return value;
}

export function parsePublicKey(spki) {
  insist(Buffer.isBuffer(spki) && spki.length <= 200, 'Invalid device public key');
  const key = createPublicKey({format: 'der', type: 'spki', key: spki});
  insist(key.asymmetricKeyType === 'ec' && key.asymmetricKeyDetails.namedCurve === 'prime256v1' &&
    key.export({format: 'der', type: 'spki'}).equals(spki), 'Expected a P-256 SPKI public key');
  return key;
}

export function packageDescriptor(value) {
  return Object.fromEntries(project.map(field => [field, value[field]]));
}
