import { sign, verify } from 'node:crypto';
import { audience, insist, maxPayloadBytes, packageDescriptor, sha256 } from './protocol.mjs';

const ids = /^[A-Za-z0-9._:-]{1,128}$/;
const digest = /^[a-f0-9]{64}$/;
const fields = ['version', 'audience', 'serverKeyID', 'status', 'sequence', 'organizationID', 'candidateID',
  'actorID', 'reviewerID', 'issuedAt', 'projectAuthority', 'projectID', 'direction', 'issueFingerprint',
  'packageID', 'manifestDigest', 'fileDigest', 'byteLength'].sort();

function receiptBytes(value) {
  const expected = Object.keys(value).sort();
  insist(JSON.stringify(expected) === JSON.stringify(fields) && value.version === 1 && value.audience === audience,
    'Invalid signed receipt fields');
  for (const key of ['organizationID', 'candidateID', 'actorID', 'projectID', 'projectAuthority', 'packageID']) {
    insist(typeof value[key] === 'string' && ids.test(value[key]), 'Invalid receipt identity');
  }
  for (const key of ['serverKeyID', 'issueFingerprint', 'manifestDigest', 'fileDigest']) {
    insist(typeof value[key] === 'string' && digest.test(value[key]), 'Invalid receipt digest');
  }
  insist(['project', 'scanTransfer', 'visitReturn'].includes(value.direction) &&
    Number.isSafeInteger(value.byteLength) && value.byteLength > 0 && value.byteLength <= maxPayloadBytes &&
    Number.isSafeInteger(value.sequence) &&
    (value.status === 'submitted' ? value.sequence === 0 && value.reviewerID === null :
      value.status === 'published' && value.sequence > 0 && typeof value.reviewerID === 'string' &&
      ids.test(value.reviewerID) && value.reviewerID !== value.actorID) &&
    typeof value.issuedAt === 'string' && Number.isFinite(Date.parse(value.issuedAt)) &&
    new Date(value.issuedAt).toISOString() === value.issuedAt, 'Invalid receipt value');
  return Buffer.from(JSON.stringify(Object.fromEntries(fields.map(key => [key, value[key]]))));
}

export function serverKeyID(key) {
  return sha256(key.export({format: 'der', type: 'spki'}));
}

export function signReceipt(privateKey, keyID, details, binding) {
  const bytes = receiptBytes({...packageDescriptor(binding), ...details, version: 1, audience, serverKeyID: keyID});
  return {body: bytes.toString('utf8'), signature: sign('sha256', bytes,
    {key: privateKey, dsaEncoding: 'ieee-p1363'}).toString('base64url')};
}

export function verifyReceipt(receipt, pinnedPublicKey) {
  insist(typeof receipt?.body === 'string' && Buffer.byteLength(receipt.body) <= 4096 &&
    typeof receipt.signature === 'string' && /^[A-Za-z0-9_-]{86}$/.test(receipt.signature), 'Malformed signed receipt');
  const value = JSON.parse(receipt.body);
  const bytes = receiptBytes(value);
  const signature = Buffer.from(receipt.signature, 'base64url');
  insist(value.serverKeyID === serverKeyID(pinnedPublicKey) && bytes.toString() === receipt.body &&
    signature.toString('base64url') === receipt.signature &&
    verify('sha256', bytes, {key: pinnedPublicKey, dsaEncoding: 'ieee-p1363'}, signature), 'Invalid server receipt');
  return value;
}
