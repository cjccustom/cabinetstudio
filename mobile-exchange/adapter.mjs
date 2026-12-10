#!/usr/bin/env node
import { createHash, randomUUID } from 'node:crypto';
import { constants, closeSync, copyFileSync, existsSync, fstatSync, linkSync, lstatSync, mkdirSync, openSync, readFileSync,
         readdirSync, readSync, realpathSync, rmdirSync, unlinkSync, writeSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const MiB = 1024 * 1024;
const magic = Buffer.from('CSX2\n');
const format = 'cabinet-studio.project-exchange';
const idPattern = /^[A-Za-z0-9._:-]{1,128}$/;
const checksum = /^[0-9a-f]{64}$/;
const stamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const media = {
  proposal: ['application/pdf'], drawings: ['application/pdf'], annotatedPDF: ['application/pdf'],
  rendering: ['image/png', 'image/jpeg'], photograph: ['image/png', 'image/jpeg', 'image/heic', 'image/heif'],
  scanJSON: ['application/json'], scanUSDZ: ['model/vnd.usdz+zip'],
};

function requireThat(condition, message) { if (!condition) throw new Error(message); }
function id(value) { requireThat(typeof value === 'string' && idPattern.test(value), 'Invalid record identifier'); }
function text(value, optional = false) {
  requireThat(typeof value === 'string' && Buffer.byteLength(value) <= 16384 && (optional || value.trim()), 'Invalid record text');
}
function date(value) {
  requireThat(typeof value === 'string' && stamp.test(value) && Number.isFinite(Date.parse(value)), 'Invalid UTC timestamp');
}
function list(value) { requireThat(Array.isArray(value) && value.length <= 512, 'Invalid record list or count'); }
function unique(values) {
  values.forEach(id);
  requireThat(new Set(values).size === values.length, 'Duplicate identifiers in one package');
}
function location(room) {
  const tuple = [room.propertyID, room.floorID, room.roomID];
  tuple.forEach(id);
  return tuple.join('/');
}
function readJSON(path) {
  requireThat(lstatSync(path).size <= 8 * MiB, 'Adapter input JSON exceeds 8 MiB');
  return JSON.parse(readFileSync(path, 'utf8'));
}
function stable(value) {
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort()
    .filter(key => value[key] != null).map(key => JSON.stringify(key) + ':' + stable(value[key])).join(',') + '}';
  return JSON.stringify(value);
}
function equal(a, b) { return stable(a) === stable(b); }
function sameProject(a, b) { return a?.id === b?.id && a?.authority === b?.authority; }
function hash(buffer) { return createHash('sha256').update(buffer).digest('hex'); }

function validate(m) {
  requireThat(m.format === format && m.version === 2, 'Unsupported project package format');
  [m.project?.authority, m.project?.id, m.packageID, m.projectRevisionID].forEach(id);
  if (m.previousProjectRevisionID != null) id(m.previousProjectRevisionID);
  date(m.createdAt);
  [m.assets, m.visits, m.scans].forEach(list);
  unique(m.assets.map(a => a.id));
  const descriptors = new Map(m.assets.map(a => [a.id, a]));
  for (const asset of m.assets) {
    text(asset.title);
    requireThat(media[asset.role]?.includes(asset.mediaType) && Number.isSafeInteger(asset.byteCount) &&
      asset.byteCount > 0 && asset.byteCount <= 128 * MiB && checksum.test(asset.sha256), 'Invalid asset metadata');
    requireThat((asset.sourceRevisionID != null) === (asset.role === 'annotatedPDF'), 'Invalid annotation source');
    if (asset.sourceRevisionID != null) id(asset.sourceRevisionID);
  }
  if (m.direction === 'project') {
    const p = m.snapshot;
    requireThat(p && !m.visits.length && !m.scans.length && m.issuedFingerprint == null && (m.sitePhotos == null || Array.isArray(m.sitePhotos) && !m.sitePhotos.length) && m.projectRevisionID !== m.previousProjectRevisionID &&
      m.assets.some(a => a.role === 'proposal') &&
      m.assets.every(a => ['proposal', 'drawings', 'photograph', 'rendering'].includes(a.role)), 'Invalid project payload');
    for (const field of [p.name, p.customer?.name]) text(field);
    for (const field of [p.scope, p.phase, p.customer.email ?? '', p.customer.phone ?? '']) text(field, true);
    list(p.rooms);
    const rooms = new Set();
    const labels = new Map();
    for (const r of p.rooms) {
      const key = location(r.location);
      requireThat(!rooms.has(key), 'Duplicate location');
      rooms.add(key);
      [r.propertyName, r.floorName, r.roomName].forEach(value => text(value));
      for (const [id, label] of [[r.location.propertyID, r.propertyName], [r.location.propertyID + '/' + r.location.floorID, r.floorName]]) {
        requireThat(!labels.has(id) || labels.get(id) === label, 'Inconsistent location label');
        labels.set(id, label);
      }
    }
    if (p.rooms.some(room => room.retired === true)) {
      const active = p.rooms.filter(room => room.retired !== true).map(room => room.location.roomID);
      requireThat(new Set(active).size === active.length && p.rooms.every(room => active.includes(room.location.roomID)),
        'A historical room location must have exactly one active location');
    }
    requireThat(p.rooms.every(room => room.retired == null || typeof room.retired === 'boolean'), 'Invalid room retirement flag');
    requireThat(rooms.size, 'Project has no locations');
    return;
  }
  const transferOnly = m.direction === 'scanTransfer';
  const allowedAssets = transferOnly ? ['scanJSON', 'scanUSDZ'] : ['annotatedPDF', 'scanJSON', 'scanUSDZ', 'photograph'];
  requireThat((transferOnly || m.direction === 'visitReturn') && m.snapshot == null && m.previousProjectRevisionID == null &&
    (transferOnly ? !m.visits.length && m.issuedFingerprint != null && m.scans.some(s => s.format === 'roomPlan') : m.visits.length) &&
    m.assets.every(a => allowedAssets.includes(a.role)), 'Invalid visit return or scan-only transfer');
  if (m.issuedFingerprint != null) requireThat(typeof m.issuedFingerprint === 'string' && checksum.test(m.issuedFingerprint), 'Invalid issued fingerprint');
  unique(m.visits.map(v => v.revisionID));
  unique(m.scans.map(s => s.revisionID));
  for (const visit of m.visits) {
    id(visit.visitID);
    if (visit.previousRevisionID != null) id(visit.previousRevisionID);
    date(visit.visitedAt); date(visit.recordedAt);
    requireThat(Date.parse(visit.visitedAt) <= Date.parse(visit.recordedAt), 'Visit recorded before it occurred');
    text(visit.discussion, true); text(visit.decisions, true);
    const rows = [visit.selections, visit.measurements, visit.utilities, visit.followUps];
    [visit.issuedDocumentRevisionIDs, ...rows].forEach(list);
    requireThat(rows.flat().length <= 512, 'Too many visit entries');
    unique(visit.issuedDocumentRevisionIDs);
    unique(rows.flat().map(r => r.id));
    for (const r of visit.selections) {
      text(r.item); text(r.choice);
      requireThat(['proposed', 'selected', 'deferred'].includes(r.status), 'Invalid selection status');
    }
    for (const r of visit.measurements) {
      text(r.label); location(r.location);
      requireThat(Number.isFinite(r.value) && r.value > 0 && ['in', 'mm'].includes(r.unit) &&
        ['estimated', 'tapeVerified', 'laserVerified'].includes(r.provenance), 'Invalid measurement');
      if (r.fieldObservation != null) {
        const field = r.fieldObservation;
        requireThat(r.provenance === 'estimated' && field.version === 1 &&
          ['width', 'depth', 'height'].includes(field.subject) && ['tape', 'laser'].includes(field.instrument) &&
          typeof field.reference === 'string' && field.reference.trim() && Buffer.byteLength(field.reference) <= 256 &&
          typeof field.observer === 'string' && Buffer.byteLength(field.observer) <= 128, 'Invalid field observation');
        if (field.standing === 'verified') {
          date(field.verifiedAt);
          requireThat(field.observer.trim() && Date.parse(field.verifiedAt) <= Date.parse(visit.recordedAt),
            'Invalid field verification');
        } else {
          requireThat(field.standing === 'manual' && field.verifiedAt == null, 'Invalid unverified observation');
        }
      }
    }
    for (const r of visit.utilities) {
      location(r.location); text(r.description);
      requireThat(['electrical', 'plumbing', 'ventilation', 'gas', 'other'].includes(r.kind), 'Invalid utility type');
    }
    for (const r of visit.followUps) {
      text(r.action); text(r.owner, true);
      requireThat(typeof r.completed === 'boolean', 'Invalid follow-up status');
    }
  }
  const photos = m.sitePhotos ?? [];
  list(photos);
  unique(photos.map(photo => photo.assetID));
  const visitIDs = new Set(m.visits.map(v => v.visitID));
  for (const photo of photos) {
    location(photo.location); date(photo.recordedAt);
    requireThat(visitIDs.has(photo.visitID) && descriptors.get(photo.assetID)?.role === 'photograph',
      'A site photograph must reference a visit and a photograph attachment');
  }
  requireThat(photos.length === m.assets.filter(a => a.role === 'photograph').length, 'Unreferenced site photograph');
  const referenced = [];
  for (const s of m.scans) {
    id(s.scanID); location(s.location); date(s.recordedAt);
    if (s.captureSpace != null) {
      id(s.captureSpace.id);
      requireThat(s.format === 'roomPlan' && s.captureSpace.method === 'continuousARSession' &&
        (s.captureSpace.verification == null || ['continuousTrackingV1', 'delegateObservedV2'].includes(s.captureSpace.verification)), 'Invalid AR coordinate-space provenance');
    }
    if (s.previousRevisionID != null) id(s.previousRevisionID);
    requireThat(s.standing === 'estimated' && s.previousRevisionID !== s.revisionID &&
      descriptors.get(s.jsonAssetID)?.role === 'scanJSON' &&
      (s.format === 'legacy' ? s.usdzAssetID == null :
        s.format === 'roomPlan' && descriptors.get(s.usdzAssetID)?.role === 'scanUSDZ'), 'Invalid scan revision');
    referenced.push(s.jsonAssetID, ...[s.usdzAssetID].filter(x => x != null));
  }
  unique(referenced);
  requireThat(referenced.length === m.assets.filter(a => ['scanJSON', 'scanUSDZ'].includes(a.role)).length,
    'Unreferenced original scan attachment');
}

function readExact(fd, count, position) {
  const data = Buffer.alloc(count);
  let used = 0;
  while (used < count) {
    const n = readSync(fd, data, used, count - used, position + used);
    requireThat(n > 0, 'Unexpected end of package');
    used += n;
  }
  return data;
}
function writeExact(fd, data) {
  let written = 0;
  while (written < data.length) written += writeSync(fd, data, written, data.length - written);
}
function transfer(fd, count, offset, destination) {
  const sha = createHash('sha256');
  for (let used = 0; used < count;) {
    const bytes = readExact(fd, Math.min(count - used, 256 * 1024), offset + used);
    sha.update(bytes);
    if (destination != null) writeExact(destination, bytes);
    used += bytes.length;
  }
  return sha.digest('hex');
}
function inspect(file) {
  requireThat(lstatSync(file).isFile(), 'Choose a regular .csx file');
  const fd = openSync(file, 'r');
  try {
    const size = fstatSync(fd).size;
    requireThat(size <= 512 * MiB, 'Package exceeds 512 MiB');
    const prefix = readExact(fd, 14, 0).toString('ascii');
    requireThat(/^CSX2\n[0-9a-f]{8}\n$/.test(prefix), 'Invalid package header');
    const length = parseInt(prefix.slice(5, 13), 16);
    requireThat(length > 0 && length <= 2 * MiB, 'Invalid manifest size');
    const bytes = readExact(fd, length, 14);
    const manifest = JSON.parse(bytes);
    validate(manifest);
    requireThat(14 + length + manifest.assets.reduce((n, a) => n + a.byteCount, 0) === size, 'Package length mismatch');
    let offset = 14 + length;
    const offsets = new Map();
    for (const asset of manifest.assets) {
      requireThat(transfer(fd, asset.byteCount, offset) === asset.sha256, 'Attachment SHA-256 mismatch');
      offsets.set(asset.id, offset);
      offset += asset.byteCount;
    }
    return { manifest, fingerprint: hash(bytes), offsets };
  } finally { closeSync(fd); }
}
function createFile(path, writer) {
  const target = resolve(path);
  const pending = resolve(dirname(target), '.pending-' + randomUUID());
  const fd = openSync(pending, 'wx', 0o600);
  try {
    try { writer(fd); } finally { closeSync(fd); }
    linkSync(pending, target); // Publish without replacing an existing file.
  } finally { unlinkSync(pending); }
}
function fixturePath(file, base) {
  requireThat(typeof file === 'string' && file.length && !isAbsolute(file), 'Use a relative asset path');
  const original = resolve(base, file);
  requireThat(lstatSync(original).isFile(), 'Choose a regular asset file');
  const path = realpathSync(original);
  const rel = relative(realpathSync(base), path);
  requireThat(rel && rel !== '..' && !rel.startsWith('../') && !rel.startsWith('..\\') && !isAbsolute(rel) &&
    lstatSync(path).isFile(), 'An asset path is outside the approved input folder or not a regular file');
  return path;
}

function pack(designPath, configPath, output) {
  return packIssued(readJSON(designPath), readJSON(configPath), dirname(resolve(configPath)), output);
}

function packConsultation(packet, configPath, output) {
  return packPacket(packet, readJSON(configPath), output);
}

function packPacket(packet, config, output) {
  const manifest = readJSON(fixturePath('manifest.json', packet));
  list(manifest.files);
  const descriptions = new Map(manifest.files.map(entry => [entry.name, entry.sha256]));
  requireThat(descriptions.size === manifest.files.length, 'The consultation outbox repeats a file name');
  const designName = 'Cabinet Studio design (as sent).json';
  const proposalName = '1 Proposal v1 as sent.html';
  const verify = (name, expected, read) => {
    requireThat(typeof expected === 'string' && checksum.test(expected) && descriptions.get(name) === expected,
      'Missing consultation packet source checksum');
    const file = fixturePath(name, packet);
    if (read) {
      requireThat(lstatSync(file).size <= 8 * MiB, 'Consultation design exceeds 8 MiB');
      const bytes = readFileSync(file);
      requireThat(hash(bytes) === expected, 'Consultation source changed after packet creation');
      return bytes;
    }
    const fd = openSync(file, 'r');
    try {
      const size = fstatSync(fd).size;
      requireThat(size > 0 && size <= 128 * MiB && transfer(fd, size, 0) === expected,
        'Consultation source changed after packet creation');
    } finally { closeSync(fd); }
  };
  const design = JSON.parse(verify(designName, manifest.design?.sha256, true));
  verify(proposalName, manifest.proposal?.sha256, false);
  list(config.assets);
  requireThat(config.assets.some(a => a.role === 'proposal' && a.file === '1 Proposal v1 as sent.pdf') &&
    config.assets.some(a => a.role === 'drawings' && a.file === '2 Drawings.pdf') &&
    config.assets.every(a => a.role !== 'proposal' || a.file === '1 Proposal v1 as sent.pdf'),
    'Map the producer’s issued proposal and customer drawings');
  return packIssued(design, config, packet, output, descriptions);
}

function packSelected(design, config, files, output) {
  const assets = [
    { role: 'proposal', title: 'Issued proposal', mediaType: 'application/pdf', file: files[0] },
    { role: 'drawings', title: 'Issued drawings', mediaType: 'application/pdf', file: files[1] },
  ];
  requireThat(assets.every(asset => isAbsolute(asset.file) && lstatSync(asset.file).isFile()),
    'Choose two regular issued PDF files.');
  return packIssued(design, { ...config, assets }, null, output);
}

function packIssued(design, config, base, output, expectedHashes) {
  id(design.projectId);
  requireThat(design.projectId === config.projectID, 'Export map does not match the authoritative design project ID');
  list(config.assets);
  const inputs = config.assets.map(input => {
    const file = base == null ? input.file : fixturePath(input.file, base);
    const fd = openSync(file, 'r');
    try {
      const byteCount = fstatSync(fd).size;
      requireThat(byteCount > 0 && byteCount <= 128 * MiB, 'Attachment size limit exceeded');
      const { title, role, mediaType } = input;
      if (base == null) requireThat(readExact(fd, 5, 0).toString() === "%PDF-", "An issued file is not a PDF");
      const sha256 = transfer(fd, byteCount, 0);
      requireThat(!expectedHashes || expectedHashes.get(input.file) === sha256,
        'Issued attachment changed or is missing from the consultation packet manifest');
      const assetID = base == null ? role + ":" + sha256 : input.id;
      return { file, asset: { id: assetID, title, role, mediaType, byteCount, sha256 } };
    } finally { closeSync(fd); }
  });
  const client = design.client ?? {};
  const snapshot = {
    name: design.name, scope: client.scope ?? '', phase: config.phase,
    customer: {
      name: [client.first, client.last].filter(Boolean).join(' '),
      email: client.email || undefined, phone: client.phone || undefined,
    },
    rooms: config.rooms,
  };
  const manifest = {
    format, version: 2, direction: 'project', packageID: config.packageID, createdAt: config.createdAt,
    project: { authority: config.authority, id: design.projectId },
    projectRevisionID: config.projectRevisionID, previousProjectRevisionID: config.previousProjectRevisionID,
    snapshot, assets: inputs.map(x => x.asset), visits: [], scans: [],
  };
  validate(manifest);
  const json = Buffer.from(JSON.stringify(manifest));
  requireThat(json.length <= 2 * MiB && 14 + json.length + manifest.assets.reduce((n, a) => n + a.byteCount, 0) <= 512 * MiB,
    'Package is too large');
  createFile(output, fd => {
    writeExact(fd, magic);
    writeExact(fd, Buffer.from(json.length.toString(16).padStart(8, '0') + '\n'));
    writeExact(fd, json);
    for (const { file, asset } of inputs) {
      const source = openSync(file, 'r');
      try {
        requireThat(fstatSync(source).size === asset.byteCount && transfer(source, asset.byteCount, 0, fd) === asset.sha256,
          'An attachment changed while writing');
      } finally { closeSync(source); }
    }
  });
  return summarize(inspect(output).manifest);
}

function combine(existing, incoming, key) {
  const known = new Map(existing.map(r => [r[key], r]));
  let added = 0;
  for (const next of incoming) {
    if (known.has(next[key])) requireThat(equal(known.get(next[key]), next), 'An immutable record ID already has different content');
    else { known.set(next[key], next); added++; }
  }
  return { records: [...known.values()], added };
}
function validateChains(records, series, origin) {
  const all = new Map(records.map(r => [r.revisionID, r]));
  const roots = new Set();
  const next = new Map();
  for (const record of records) {
    const p = record.previousRevisionID;
    if (p == null) {
      requireThat(!roots.has(record[series]), 'Competing root revisions');
      roots.add(record[series]);
    } else {
      const parent = all.get(p);
      requireThat(parent && parent[series] === record[series] && origin(parent) === origin(record) &&
        parent.recordedAt <= record.recordedAt && !next.has(p), 'Missing or competing revision predecessor');
      next.set(p, record.revisionID);
    }
  }
  let count = 0;
  for (const record of records.filter(r => r.previousRevisionID == null)) {
    for (let key = record.revisionID; key != null; key = next.get(key)) count++;
  }
  requireThat(count === records.length, 'Circular revision history');
}

function validateReturnAgainst({ manifest: project, fingerprint: issuedFingerprint }, m) {
  requireThat(project.direction === 'project' && ['visitReturn', 'scanTransfer'].includes(m.direction) && sameProject(project.project, m.project) &&
    project.projectRevisionID === m.projectRevisionID, 'Return does not belong to the selected issued project revision');
  requireThat(m.issuedFingerprint == null || m.issuedFingerprint === issuedFingerprint, 'Return was recorded against different issued package bytes');
  const rooms = new Set(project.snapshot.rooms.map(r => location(r.location)));
  const docs = new Set(project.assets.filter(a => ['proposal', 'drawings'].includes(a.role)).map(a => a.id));
  const annotatable = new Set([...docs, ...project.assets.filter(a => a.role === 'rendering').map(a => a.id)]);
  requireThat(m.visits.every(v => v.issuedDocumentRevisionIDs.every(d => docs.has(d)) &&
    [...v.measurements, ...v.utilities].every(r => rooms.has(location(r.location)))) &&
    m.scans.every(s => rooms.has(location(s.location))) &&
    (m.sitePhotos ?? []).every(p => rooms.has(location(p.location))) &&
    m.assets.filter(a => a.role === 'annotatedPDF').every(a => annotatable.has(a.sourceRevisionID)),
  'Return references an unknown room or issued document');
}

function validateReturnHistory(history, m) {
  for (const prior of history.filter(r => r.packageID === m.packageID)) {
    requireThat(equal(prior, m), 'An existing package ID has different content');
  }
  const visits = combine(history.flatMap(x => x.visits), m.visits, 'revisionID');
  const scans = combine(history.flatMap(x => x.scans), m.scans, 'revisionID');
  const assets = combine(history.flatMap(x => x.assets), m.assets, 'id');
  validateChains(visits.records, 'visitID', v => v.visitedAt);
  validateChains(scans.records, 'scanID', s => location(s.location));
  const photos = combine(history.flatMap(x => x.sitePhotos ?? []), m.sitePhotos ?? [], 'assetID');
  const duplicate = visits.added + scans.added + assets.added + photos.added === 0;
  return { duplicate, additions: { visits: visits.added, scans: scans.added, assets: assets.added } };
}

function review(issued, returned, archive, reviewedToken) {
  const base = inspect(issued);
  const { manifest: m, fingerprint } = inspect(returned);
  requireThat(m.direction === 'visitReturn', 'Expected a recorded visit return');
  validateReturnAgainst(base, m);
  const issuedFingerprint = base.fingerprint;
  const inventory = existsSync(archive) ? readdirSync(archive).filter(n => n.endsWith('.csx')).sort()
    .map(name => ({ name, ...inspect(resolve(archive, name)) })) : [];
  requireThat(inventory.every(item => item.manifest.direction === 'visitReturn'), 'Unexpected package in return archive');
  const approvalToken = hash(stable({
    purpose: 'cabinet-studio-return-approval-v1',
    archive: resolve(archive),
    issued: issuedFingerprint,
    returned: fingerprint,
    inventory: inventory.map(item => [item.name, item.fingerprint]),
  }));
  const approve = reviewedToken !== undefined;
  if (approve) requireThat(reviewedToken === approvalToken, 'Issued project, return or archive changed since review');
  const history = inventory.map(item => item.manifest).filter(r => sameProject(r.project, m.project));
  const { duplicate, additions } = validateReturnHistory(history, m);
  if (approve && !duplicate) {
    mkdirSync(archive, { recursive: true });
    const target = resolve(archive, fingerprint + '.csx');
    const pending = resolve(archive, '.pending-' + randomUUID());
    try {
      copyFileSync(returned, pending, constants.COPYFILE_EXCL);
      requireThat(inspect(pending).fingerprint === fingerprint, 'Return changed during approval');
      linkSync(pending, target);
    } finally { if (existsSync(pending)) unlinkSync(pending); }
  }
  return { ...summarize(m), status: duplicate ? 'duplicate' : approve ? 'approved' : 'preview',
    additions, fingerprint, approvalToken,
    visitRecords: m.visits, scanRecords: m.scans, sitePhotos: m.sitePhotos ?? [] };
}
function extract(file, assetID, output) {
  const { manifest, offsets } = inspect(file);
  const asset = manifest.assets.find(a => a.id === assetID);
  requireThat(asset, 'The selected attachment does not exist');
  createFile(output, destination => {
    const source = openSync(file, 'r');
    try {
      requireThat(transfer(source, asset.byteCount, offsets.get(assetID), destination) === asset.sha256,
        'Attachment changed while extracting');
    } finally { closeSync(source); }
  });
  return { id: asset.id, role: asset.role, sha256: asset.sha256, byteCount: asset.byteCount };
}

function summarize(m) {
  return { direction: m.direction, project: m.project, projectRevisionID: m.projectRevisionID,
    visits: m.visits.length, scans: m.scans.length, attachments: m.assets.map(a => ({ id: a.id, role: a.role, sha256: a.sha256 })) };
}

function approve(issued, returned, archive, reviewedToken) {
  return withLock(archive + '.approval-lock', () => review(issued, returned, archive, reviewedToken));
}

function withLock(path, action) {
  mkdirSync(dirname(resolve(path)), { recursive: true });
  try { mkdirSync(path); }
  catch (error) {
    if (error.code === 'EEXIST') throw new Error('An operation is already active for this archive. Try again.');
    throw error;
  }
  try { return action(); }
  finally { rmdirSync(path); }
}

export { approve, extract, hash, inspect, packPacket, packSelected, readJSON, review, stable, validateReturnAgainst, validateReturnHistory, withLock };

function main() {
  try {
    const [command, ...args] = process.argv.slice(2);
    let result;
    if (command === 'pack' && args.length === 3) result = pack(...args);
    else if (command === 'pack-consultation' && args.length === 3) result = packConsultation(...args);
    else if (command === 'verify' && args.length === 1) result = summarize(inspect(args[0]).manifest);
    else if (command === 'extract' && args.length === 3) result = extract(...args);
    else if (command === 'review' && args.length === 3) result = review(...args);
    else if (command === 'approve' && args.length === 4) result = approve(...args);
    else throw new Error('Usage: pack DESIGN MAP OUT | pack-consultation PACKET MAP OUT | verify FILE | extract FILE ASSET_ID OUT | review ISSUED RETURN ARCHIVE | approve ISSUED RETURN ARCHIVE APPROVAL_TOKEN');
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  } catch (error) {
    console.error('Exchange: ' + error.message);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
