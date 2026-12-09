import { createHash, randomUUID, sign } from 'node:crypto';
import { closeSync, fstatSync, linkSync, openSync, readSync, rmSync, writeSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { inspect } from '../adapter.mjs';
import { chunkBytes, insist, maxPayloadBytes } from './protocol.mjs';
import { verifyReceipt } from './receipts.mjs';

export function signChallenge(bytes, key) {
  return sign('sha256', bytes, {key, dsaEncoding: 'ieee-p1363'});
}

function readChunk(fd, size, offset) {
  const bytes = Buffer.alloc(Math.min(chunkBytes, size - offset));
  for (let read = 0; read < bytes.length;) {
    const next = readSync(fd, bytes, read, bytes.length - read, offset + read);
    insist(next > 0, 'Source ended during upload');
    read += next;
  }
  return bytes;
}

export function describePackage(file) {
  const fd = openSync(file, 'r');
  try {
    const info = fstatSync(fd);
    const {size} = info;
    insist(info.isFile() && size > 0 && size <= maxPayloadBytes, 'File exceeds sync lab bounds');
    const hash = createHash('sha256');
    for (let offset = 0; offset < size; offset += chunkBytes) hash.update(readChunk(fd, size, offset));
    const {manifest, fingerprint} = inspect(file);
    return {projectAuthority: manifest.project.authority, projectID: manifest.project.id, direction: manifest.direction,
      issueFingerprint: manifest.direction === 'project' ? fingerprint : manifest.issuedFingerprint,
      packageID: manifest.packageID, manifestDigest: fingerprint, fileDigest: hash.digest('hex'), byteLength: size};
  } finally { closeSync(fd); }
}

export function resumePackage(lab, token, key, uploadID, file) {
  const fd = openSync(file, 'r');
  try {
    const {size} = fstatSync(fd);
    for (let offset = lab.offset(token, uploadID); offset < size;) {
      offset = lab.append(token, uploadID, offset, readChunk(fd, size, offset));
    }
  } finally { closeSync(fd); }
  const proof = lab.finalizeChallenge(token, uploadID);
  return lab.finalize(token, proof, signChallenge(proof, key));
}

export function submitPackage(lab, token, key, file) {
  const fields = describePackage(file);
  const receipt = lab.recoverSubmission(token, fields);
  if (receipt) return receipt;
  const proof = lab.beginChallenge(token, fields);
  return resumePackage(lab, token, key, lab.begin(token, proof, signChallenge(proof, key)), file);
}

export function verifyFeedPage(receipts, pinnedPublicKey, {organizationID, projectAuthority, projectID}, after) {
  return receipts.map((receipt, index) => {
    const info = verifyReceipt(receipt, pinnedPublicKey);
    insist(info.status === 'published' && info.sequence === after + index + 1 && info.organizationID === organizationID &&
      info.projectAuthority === projectAuthority && info.projectID === projectID, 'Feed scope or order mismatch');
    return info;
  });
}

// The caller checks the full receipt page before invoking this helper and advances its cursor only after import.
export function downloadPackage(lab, token, published, output) {
  const path = resolve(output);
  const pending = join(dirname(path), '.sync-' + randomUUID());
  try {
    const fd = openSync(pending, 'wx', 0o600);
    try {
      for (let offset = 0; offset < published.byteLength; offset += chunkBytes) {
        const bytes = lab.readChunk(token, published, published.sequence, offset);
        insist(bytes.length === Math.min(chunkBytes, published.byteLength - offset), 'Download chunk length mismatch');
        for (let sent = 0; sent < bytes.length;) sent += writeSync(fd, bytes, sent, bytes.length - sent);
      }
    } finally { closeSync(fd); }
    const received = describePackage(pending);
    insist(Object.keys(received).every(key => received[key] === published[key]), 'Download does not match signed receipt');
    linkSync(pending, path);
  } finally { rmSync(pending, {force: true}); }
}
