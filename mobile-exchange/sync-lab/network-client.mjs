import { randomUUID } from 'node:crypto';
import { closeSync, constants, copyFileSync, existsSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync,
  readFileSync, readSync, readdirSync, renameSync, rmSync, truncateSync, writeFileSync, writeSync } from 'node:fs';
import { request } from 'node:https';
import { dirname, join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { describePackage, signChallenge, verifyFeedPage } from './desktop-client.mjs';
import { canonicalEnvelope, chunkBytes, insist, sha256 } from './protocol.mjs';
import { verifyReceipt } from './receipts.mjs';
import { extract, inspect } from '../adapter.mjs';
import { privateIPv4 } from './network.mjs';

export class NetworkFailure extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export class LabTransport {
  constructor(origin, ca, {privateLab = false} = {}) {
    const base = new URL(origin);
    insist(base.protocol === 'https:' && (base.hostname === '127.0.0.1' || privateLab && privateIPv4(base.hostname)) && base.port &&
      base.href === base.origin + '/' && !base.username && !base.password, 'Use the loopback TLS lab');
    insist(ca, 'A trusted lab certificate is required');
    this.origin = base;
    this.ca = ca;
  }

  send(method, route, token, data, query = {}) {
    const url = new URL(route, this.origin);
    insist(url.origin === this.origin.origin, 'Request left the lab origin');
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
    const payload = data === undefined ? null : Buffer.isBuffer(data) ? data : Buffer.from(JSON.stringify(data));
    return new Promise((resolve, reject) => {
      const headers = {Authorization: 'Bearer ' + token};
      if (payload) {
        headers['Content-Length'] = payload.length;
        headers['Content-Type'] = Buffer.isBuffer(data) ? 'application/octet-stream' : 'application/json';
      }
      const req = request(url, {method, headers, ca: this.ca, timeout: 8000}, res => {
        const parts = [];
        let length = 0;
        res.on('data', chunk => {
          length += chunk.length;
          if (length > 3 * 1024 * 1024) res.destroy(new NetworkFailure(0, 'Response exceeds lab limit'));
          else parts.push(chunk);
        });
        res.on('error', error => reject(new NetworkFailure(0, error.message)));
        res.on('end', () => {
          try {
            const bytes = Buffer.concat(parts);
            if (res.headers['content-type'] === 'application/octet-stream' && res.statusCode === 200) return resolve(bytes);
            const decoded = JSON.parse(bytes.toString());
            if (res.statusCode === 200) resolve(decoded);
            else reject(new NetworkFailure(res.statusCode, decoded.error));
          } catch (error) { reject(error); }
        });
      });
      req.on('timeout', () => req.destroy(new Error('Local request timed out')));
      req.on('error', error => reject(new NetworkFailure(0, error.message)));
      req.end(payload ?? undefined);
    });
  }
}

const descriptorMatches = (actual, expected) => Object.keys(expected).every(key => actual[key] === expected[key]);
const transient = error => error instanceof NetworkFailure &&
  (error.status === 0 || [408, 429, 502, 503, 504].includes(error.status));
const params = fields => ({projectAuthority: fields.projectAuthority, projectID: fields.projectID});

function checkpoint(file) {
  const fd = openSync(file, 'r');
  try { fsyncSync(fd); } finally { closeSync(fd); }
}

function replace(file, state) {
  const temp = file + '.' + randomUUID();
  try {
    writeFileSync(temp, JSON.stringify(state), {flag: 'wx', mode: 0o600});
    checkpoint(temp);
    renameSync(temp, file);
    checkpoint(dirname(file));
  } finally { rmSync(temp, {force: true}); }
}

function readFileChunk(file, offset, length) {
  const fd = openSync(file, 'r');
  const data = Buffer.alloc(length);
  try {
    for (let read = 0; read < length;) {
      const count = readSync(fd, data, read, length - read, offset + read);
      insist(count > 0, 'Queued package ended before its recorded length');
      read += count;
    }
  } finally { closeSync(fd); }
  return data;
}

export async function enrollNetworkDevice(transport, invite, pair) {
  const spki = pair.publicKey.export({format: 'der', type: 'spki'}).toString('base64url');
  const {challenge} = await transport.send('POST', '/v1/enroll/challenge', invite, {spki});
  const envelope = Buffer.from(challenge, 'base64url');
  return transport.send('POST', '/v1/enroll/complete', invite,
    {spki, envelope: challenge, signature: signChallenge(envelope, pair.privateKey).toString('base64url')});
}

// A small persistent, single-client desktop queue. Caller supplies the device key
// and refresh credential each run; the state file contains only workflow data.
export class DesktopNetworkSync {
  #session;
  #state;
  #reviewed = new Set();
  #running = false;
  constructor({transport, key, refresh, serverKey, scope, root, retryDelay = 80}) {
    mkdirSync(root, {recursive: true, mode: 0o700});
    const info = lstatSync(root);
    insist(info.isDirectory() && (info.mode & 0o077) === 0, 'Use a private client directory (0700)');
    Object.assign(this, {transport, key, refresh, serverKey, scope, root, retryDelay});
    this.statePath = join(root, 'state.json');
    const namespace = JSON.stringify([scope.organizationID, scope.projectAuthority, scope.projectID]);
    this.#state = existsSync(this.statePath) ? JSON.parse(readFileSync(this.statePath)) : {namespace, cursor: 0, outbox: {}};
    insist(this.#state.namespace === namespace, 'Local state belongs to another project');
    for (const name of readdirSync(root)) {
      const match = /^([a-f0-9]{64})\.outbox\.csx$/.exec(name);
      if (match && !this.#state.outbox[match[1]]) rmSync(join(root, name), {force: true});
    }
  }

  get cursor() { return this.#state.cursor; }
  get pendingCount() { return Object.keys(this.#state.outbox).length; }

  enqueue(file) {
    insist(!this.#running, 'Client operation is already active');
    const binding = describePackage(file);
    insist(descriptorMatches(binding, params(this.scope)), 'Package is outside the client project');
    const job = sha256(binding.packageID);
    const existing = this.#state.outbox[job];
    if (existing) {
      insist(descriptorMatches(binding, existing.binding), 'Queued package identity changed');
      return job;
    }
    const staged = Object.values(this.#state.outbox);
    insist(staged.length < 16 && staged.reduce((sum, item) => sum + item.binding.byteLength, binding.byteLength) <= 512 * 1024 * 1024,
      'Local outbox quota exhausted');
    const path = join(this.root, job + '.outbox.csx');
    try { copyFileSync(file, path, constants.COPYFILE_EXCL); } catch (error) { if (error.code !== 'EEXIST') throw error; }
    insist(descriptorMatches(describePackage(path), binding), 'Queued bytes changed');
    checkpoint(path);
    this.#state.outbox[job] = {binding, upload: null};
    this.#save();
    return job;
  }

  async flush() {
    return this.#exclusive(async () => {
      const receipts = [];
      for (const key of Object.keys(this.#state.outbox)) {
        receipts.push(await this.#retry(() => this.#sendJob(key)));
      }
      return receipts;
    });
  }

  async #sendJob(key) {
    const item = this.#state.outbox[key];
    const binding = item.binding;
    let {receipt} = await this.#call('POST', '/v1/upload/recover', binding);
    if (!receipt) {
      if (!item.upload) {
        const {challenge} = await this.#call('POST', '/v1/upload/challenge', binding);
        item.upload = (await this.#signed('/v1/upload/begin', challenge, 'begin', binding)).upload;
        this.#save();
      }
      const upload = item.upload;
      let offset;
      try {
        offset = (await this.#call('GET', '/v1/upload/offset', undefined, {upload})).offset;
      } catch (error) {
        if (error.status !== 403) throw error;
        item.upload = null;
        this.#save();
        // The current project role is also checked on the fresh begin.
        const {challenge} = await this.#call('POST', '/v1/upload/challenge', binding);
        item.upload = (await this.#signed('/v1/upload/begin', challenge, 'begin', binding)).upload;
        this.#save();
        offset = 0;
      }
      const path = join(this.root, key + '.outbox.csx');
      while (offset < binding.byteLength) {
        const data = readFileChunk(path, offset, Math.min(chunkBytes, binding.byteLength - offset));
        const next = (await this.#call('PUT', '/v1/upload/chunk', data, {upload: item.upload, offset})).offset;
        insist(next === offset + data.length, 'Server did not acknowledge this chunk');
        offset = next;
      }
      const {challenge} = await this.#call('POST', '/v1/upload/finish-challenge', {upload: item.upload});
      receipt = await this.#signed('/v1/upload/finish', challenge, 'finalize', {...binding, uploadID: item.upload});
    }
    const claim = verifyReceipt(receipt, this.serverKey);
    insist(claim.organizationID === this.scope.organizationID && descriptorMatches(claim, binding),
      'Submission receipt is outside the local outbox');
    delete this.#state.outbox[key];
    this.#save();
    rmSync(join(this.root, key + '.outbox.csx'), {force: true});
    return receipt;
  }

  async pull(consume = async () => {}) {
    return this.#exclusive(() => this.#retry(async () => {
      const {entries} = await this.#call('GET', '/v1/feed', undefined, {...params(this.scope), after: this.cursor, limit: 32});
      const page = verifyFeedPage(entries, this.serverKey, this.scope, this.cursor);
      for (const record of page) {
        const file = await this.#download(record, '/v1/feed/chunk',
          {...params(this.scope), sequence: record.sequence});
        await consume(record, file);
        this.#state.cursor = record.sequence;
        this.#save();
      }
      return page;
    }));
  }

  async inbox() {
    return this.#exclusive(() => this.#retry(async () => {
      const {entries} = await this.#call('GET', '/v1/inbox', undefined, {...params(this.scope), limit: 64});
      return entries.map(receipt => {
        const claim = verifyReceipt(receipt, this.serverKey);
        insist(claim.status === 'submitted' && claim.organizationID === this.scope.organizationID &&
          descriptorMatches(claim, params(this.scope)), 'Inbox candidate is outside the approved project');
        return claim;
      });
    }));
  }

  async review(candidate) {
    return this.#exclusive(() => this.#retry(async () => {
      const result = await this.#call('POST', '/v1/review', {candidate});
      const claim = verifyReceipt(result.submission ?? result.receipt, this.serverKey);
      insist(claim.organizationID === this.scope.organizationID && descriptorMatches(claim, params(this.scope)) &&
        claim.candidateID === candidate, 'Review candidate is outside this project');
      if (!result.challenge) return result;
      const file = await this.#download(claim, '/v1/review/chunk', {candidate});
      const challenged = this.#bound(result.challenge, 'approve', {...describePackage(file), candidateID: candidate});
      this.#reviewed.clear();
      this.#reviewed.add(result.challenge);
      return {...result, manifest: inspect(file).manifest, challenge: challenged.toString('base64url'), file};
    }));
  }

  extractReviewedAsset(opened, assetID, destination) {
    insist(this.#reviewed.has(opened.challenge), 'Open the exact candidate before extracting');
    const claim = verifyReceipt(opened.submission, this.serverKey);
    const binding = describePackage(opened.file);
    this.#bound(opened.challenge, 'approve', {...binding, candidateID: claim.candidateID});
    insist(descriptorMatches(claim, binding), 'Reviewed package bytes changed');
    return extract(opened.file, assetID, destination);
  }

  async approve(challenge) {
    return this.#exclusive(async () => {
      insist(this.#reviewed.has(challenge), 'Open the exact candidate before approving');
      const {candidateID} = JSON.parse(Buffer.from(challenge, 'base64url'));
      let receipt;
      try { receipt = await this.#signed('/v1/approve', challenge, 'approve', {candidateID}); }
      catch (error) {
        if (!transient(error)) throw error;
        // Recover the outcome, but never sign a fresh approval behind the reviewer's back.
        receipt = (await this.#retry(() => this.#call('POST', '/v1/review', {candidate: candidateID}))).receipt;
        if (!receipt) throw error;
      }
      const record = verifyReceipt(receipt, this.serverKey);
      insist(record.status === 'published' && record.organizationID === this.scope.organizationID &&
        record.candidateID === candidateID && descriptorMatches(record, params(this.scope)), 'Approval receipt changed');
      this.#reviewed.delete(challenge);
      return receipt;
    });
  }

  async decide(candidate, operation) {
    return this.#exclusive(async () => {
      const value = await this.#call('POST', '/v1/decision/challenge', {candidate, operation});
      const receipt = value.receipt ?? await this.#signed('/v1/decision/resolve', value.challenge, operation,
        {candidateID: candidate}, {operation});
      const record = verifyReceipt(receipt, this.serverKey);
      insist(record.organizationID === this.scope.organizationID && record.candidateID === candidate &&
        descriptorMatches(record, params(this.scope)), 'Decision receipt changed');
      return receipt;
    });
  }

  async #download(record, route, params) {
    const name = sha256(JSON.stringify([record.organizationID, record.projectID, record.fileDigest]));
    const file = join(this.root, name + '.received.csx');
    if (existsSync(file)) {
      insist(descriptorMatches(record, describePackage(file)), 'Cached package fails receipt validation');
      return file;
    }
    const partial = file + '.part';
    const length = existsSync(partial) ? lstatSync(partial).size : 0;
    const offset = length <= record.byteLength && length === record.byteLength ? length :
      Math.trunc(Math.min(length, record.byteLength) / chunkBytes) * chunkBytes;
    if (length !== offset) truncateSync(partial, offset);
    const fd = openSync(partial, 'a+', 0o600);
    try {
      for (let position = offset; position < record.byteLength; position += chunkBytes) {
        const data = await this.#call('GET', route, undefined, {...params, offset: position});
        insist(Buffer.isBuffer(data) && data.length === Math.min(chunkBytes, record.byteLength - position), 'Download chunk length mismatch');
        for (let sent = 0; sent < data.length;) sent += writeSync(fd, data, sent, data.length - sent);
        fsyncSync(fd);
      }
    } finally { closeSync(fd); }
    try {
      insist(descriptorMatches(record, describePackage(partial)), 'Downloaded bytes do not match the signed receipt');
      linkSync(partial, file);
      checkpoint(this.root);
      return file;
    } finally { rmSync(partial, {force: true}); }
  }

  #bound(challenge, operation, expected) {
    const bytes = Buffer.from(challenge, 'base64url');
    const value = JSON.parse(bytes);
    insist(bytes.length <= 4096 && canonicalEnvelope(value).equals(bytes) && value.operation === operation &&
      value.organizationID === this.scope.organizationID && descriptorMatches(value, params(this.scope)) &&
      descriptorMatches(value, expected), 'Challenge did not bind the intended operation');
    return bytes;
  }

  #signed(route, challenge, operation, expected, extra = {}) {
    return this.#call('POST', route, {...extra, envelope: challenge,
      signature: signChallenge(this.#bound(challenge, operation, expected), this.key).toString('base64url')});
  }

  #save() { replace(this.statePath, this.#state); }

  async #call(method, route, data, query) {
    if (!this.#session || this.#session.expiresAt <= Date.now()) {
      this.#session = await this.transport.send('POST', '/v1/session', this.refresh);
    }
    try { return await this.transport.send(method, route, this.#session.token, data, query); }
    catch (error) {
      if (error.status === 401) {
        this.#session = null;
        if (method === 'GET') {
          this.#session = await this.transport.send('POST', '/v1/session', this.refresh);
          return this.transport.send(method, route, this.#session.token, data, query);
        }
      }
      throw error;
    }
  }

  async #exclusive(perform) {
    insist(!this.#running, 'Client operation is already active');
    this.#running = true;
    try { return await perform(); }
    finally { this.#running = false; }
  }

  async #retry(perform) {
    for (let attempt = 0;; attempt++) {
      try { return await perform(); }
      catch (error) {
        if ((!transient(error) && !(error.status === 401 && attempt === 0)) || attempt >= 3) throw error;
        await setTimeout(this.retryDelay * 2 ** attempt);
      }
    }
  }
}
