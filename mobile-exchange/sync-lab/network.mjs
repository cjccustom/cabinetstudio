import { createServer } from 'node:https';
import { chunkBytes } from './protocol.mjs';
import { isIP } from 'node:net';

class RequestError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const bad = message => new RequestError(400, message);
const encoded = bytes => bytes.toString('base64url');

function binary(value, limit) {
  if (typeof value !== 'string' || value.length > Math.ceil(limit * 4 / 3) || !/^[A-Za-z0-9_-]+$/.test(value)) {
    throw bad('Malformed proof encoding');
  }
  const bytes = Buffer.from(value, 'base64url');
  if (bytes.length > limit || encoded(bytes) !== value) throw bad('Malformed proof encoding');
  return bytes;
}

function id(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9._:-]{1,128}$/.test(value) || value.trim() !== value) {
    throw bad('Invalid identifier');
  }
  return value;
}

function natural(value) {
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]{0,14})$/.test(value)) throw bad('Invalid numeric position');
  return Number(value);
}

function query(url, keys) {
  if ([...url.searchParams.keys()].length !== keys.length || keys.some(key => url.searchParams.getAll(key).length !== 1)) {
    throw bad('Unexpected query parameters');
  }
  return Object.fromEntries(keys.map(key => [key, url.searchParams.get(key)]));
}

async function body(req, type, maximum) {
  if (req.headers['content-type'] !== type) throw new RequestError(415, 'Unexpected content type');
  const count = natural(req.headers['content-length']);
  if (count > maximum) throw new RequestError(413, 'Request body exceeds lab limit');
  const bytes = Buffer.alloc(count);
  let received = 0;
  for await (const part of req) {
    if (part.length + received > count) throw bad('Incorrect request length');
    part.copy(bytes, received);
    received += part.length;
  }
  if (received !== count) throw bad('Incorrect request length');
  return bytes;
}

async function object(req) {
  let value;
  try { value = JSON.parse((await body(req, 'application/json', 16 * 1024)).toString('utf8')); }
  catch (error) { if (error instanceof RequestError) throw error; throw bad('Malformed JSON body'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw bad('Expected JSON object');
  return value;
}

const proof = value => [binary(value.envelope, 4096), binary(value.signature, 64)];
const result = value => value.challenge ? {...value, challenge: encoded(value.challenge)} : value;
const fields = values => ({projectID: id(values.projectID), projectAuthority: id(values.projectAuthority)});
const projectQuery = ['projectAuthority', 'projectID'];

function routeTable(lab) {
  return new Map(Object.entries({
    'POST /v1/enroll/challenge': async (r, _, t) =>
      ({challenge: encoded(lab.enrollmentChallenge(t, binary((await object(r)).spki, 200)))}),
    'POST /v1/enroll/complete': async (r, _, t) => {
      const data = await object(r);
      return lab.enroll(t, binary(data.spki, 200), ...proof(data));
    },
    'POST /v1/session': (_, __, t) => lab.renew(t),
    'GET /v1/projects': (_, __, t) => ({projects: lab.projects(t)}),
    'POST /v1/credential/challenge': (_, __, t) => ({challenge: encoded(lab.credentialChallenge(t))}),
    'POST /v1/credential/renew': async (r, _, t) => lab.renewCredential(t, ...proof(await object(r))),
    'POST /v1/upload/challenge': async (r, _, t) => ({challenge: encoded(lab.beginChallenge(t, await object(r)))}),
    'POST /v1/upload/begin': async (r, _, t) => ({upload: lab.begin(t, ...proof(await object(r)))}),
    'GET /v1/upload/offset': (_, u, t) => ({offset: lab.offset(t, id(query(u, ['upload']).upload))}),
    'PUT /v1/upload/chunk': async (r, u, t) => {
      const p = query(u, ['upload', 'offset']);
      return {offset: lab.append(t, id(p.upload), natural(p.offset), await body(r, 'application/octet-stream', chunkBytes))};
    },
    'POST /v1/upload/finish-challenge': async (r, _, t) =>
      ({challenge: encoded(lab.finalizeChallenge(t, id((await object(r)).upload)))}),
    'POST /v1/upload/finish': async (r, _, t) => lab.finalize(t, ...proof(await object(r))),
    'POST /v1/upload/recover': async (r, _, t) => ({receipt: lab.recoverSubmission(t, await object(r))}),
    'POST /v1/upload/cancel': async (r, _, t) => {
      lab.cancelUpload(t, id((await object(r)).upload));
      return {cancelled: true};
    },
    'GET /v1/feed': (_, u, t) => {
      const p = query(u, [...projectQuery, 'after', 'limit']);
      return {entries: lab.feed(t, fields(p), natural(p.after), natural(p.limit))};
    },
    'GET /v1/feed/chunk': (_, u, t) => {
      const p = query(u, [...projectQuery, 'sequence', 'offset']);
      return lab.readChunk(t, fields(p), natural(p.sequence), natural(p.offset));
    },
    'GET /v1/inbox': (_, u, t) => {
      const p = query(u, [...projectQuery, 'limit']);
      return {entries: lab.inbox(t, fields(p), natural(p.limit))};
    },
    'POST /v1/review': async (r, _, t) => result(lab.review(t, id((await object(r)).candidate))),
    'GET /v1/review/chunk': (_, u, t) => {
      const p = query(u, ['candidate', 'offset']);
      return lab.candidateChunk(t, id(p.candidate), natural(p.offset));
    },
    'POST /v1/approve': async (r, _, t) => lab.approve(t, ...proof(await object(r))),
    'POST /v1/decision/challenge': async (r, _, t) => {
      const data = await object(r);
      if (!['cancel', 'reject'].includes(data.operation)) throw bad('Unknown candidate decision');
      return result(lab.decisionChallenge(t, id(data.candidate), data.operation));
    },
    'POST /v1/decision/resolve': async (r, _, t) => {
      const data = await object(r);
      if (!['cancel', 'reject'].includes(data.operation)) throw bad('Unknown candidate decision');
      return lab.decide(t, ...proof(data), data.operation);
    },
  }));
}

function classify(error) {
  if (error instanceof RequestError) return error;
  const message = error.message ?? '';
  if (/role denied|Self-approval|unauthorized|unavailable|cancellation denied/i.test(message)) {
    return new RequestError(403, 'Project or operation is unavailable to this device');
  }
  if (/credential|session|key missing|revoked|challenge expired|device signature/i.test(message)) {
    return new RequestError(401, 'Authentication or proof is invalid');
  }
  if (/quota|enrollment limit/i.test(message)) return new RequestError(429, 'Lab resource limit reached');
  if (/state|changed|stale|predecessor|offset|incomplete|reserved|conflict|already|exact issued base|closed/i.test(message)) {
    return new RequestError(409, message);
  }
  if (/invalid|unknown|manifest|digest|checksu[m]|attachment|package|encoding|upload bytes|enrollment key/i.test(message)) {
    return bad('Request validation failed');
  }
  if (/locked|busy/i.test(message)) return new RequestError(503, 'Store temporarily busy');
  return new RequestError(500, 'Local exchange operation failed');
}

function writeResponse(res, status, value) {
  const isBytes = Buffer.isBuffer(value);
  const bytes = isBytes ? value : Buffer.from(JSON.stringify(value));
  res.writeHead(status, {'Content-Type': isBytes ? 'application/octet-stream' : 'application/json',
    'Content-Length': bytes.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'});
  res.end(bytes);
}

// Local transport only. Test callers supply disposable TLS material and may simulate a dropped response.
export function privateIPv4(host) {
  if (isIP(host) !== 4) return false;
  const [a, b] = host.split('.').map(Number);
  return host === '127.0.0.1' || a === 10 || a === 192 && b === 168 || a === 172 && b >= 16 && b <= 31;
}

export function createNetworkLab(lab, {key, cert, requestBudget = 6000, now = Date.now, dropResponse = () => false, bindHost = '127.0.0.1', port = 0}) {
  if (!privateIPv4(bindHost)) throw new Error("Bind to loopback or a specific private IPv4 interface");
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("Invalid local listening port");
  const routes = routeTable(lab);
  let window = Math.floor(now() / 60_000);
  let requests = 0;
  const server = createServer({key, cert, minVersion: 'TLSv1.2', requestTimeout: 12_000, headersTimeout: 5000,
    maxHeaderSize: 8192}, async (req, res) => {
    try {
      if (!privateIPv4(req.socket.remoteAddress) || req.headers.host !== bindHost + ':' + server.address().port ||
        req.headers.origin !== undefined || !req.url?.startsWith('/') || req.url.startsWith('//')) {
        throw new RequestError(403, 'This lab only accepts its local client origin');
      }
      const bucket = Math.floor(now() / 60_000);
      if (window !== bucket) { window = bucket; requests = 0; }
      if (++requests > requestBudget) throw new RequestError(429, 'Local request budget exceeded');
      const url = new URL(req.url, 'https://127.0.0.1');
      const key = req.method + ' ' + url.pathname;
      const handler = routes.get(key);
      if (!handler) throw new RequestError(404, 'Unknown sync route');
      const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
      if (!token) throw new RequestError(401, 'Bearer credential required');
      if (url.pathname !== '/v1/session') lab.assertNetworkToken(token, url.pathname.startsWith('/v1/enroll/'));
      const response = await handler(req, url, token);
      if (dropResponse(key, response)) req.socket.destroy();
      else writeResponse(res, 200, response);
    } catch (error) {
      const classified = classify(error);
      res.setHeader('Connection', 'close');
      req.resume();
      if (!res.destroyed) writeResponse(res, classified.status, {error: classified.message});
    }
  });
  server.maxConnections = 16;
  server.keepAliveTimeout = 1500;
  const timer = setInterval(() => { try { lab.cleanup(); } catch {} }, 60_000);
  timer.unref();
  server.on('close', () => clearInterval(timer));
  return {
    listen: () => new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, bindHost, () => {
        server.removeListener('error', reject);
        resolve(new URL('https://' + bindHost + ':' + server.address().port));
      });
    }),
    close: () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
  };
}
