import { randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, renameSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { approve, inspect, packPacket, packSelected, readJSON, review, stable, withLock } from '../adapter.mjs';

const authority = 'cabinet-studio.desktop';
const proposal = '1 Proposal v1 as sent.pdf';
const drawings = '2 Drawings.pdf';
const legacyDesign = 'Cabinet Studio design (as sent).json';

function writeIdentity(path, identity) {
  const pending = path + '.' + randomUUID();
  try {
    writeFileSync(pending, JSON.stringify(identity), { flag: 'wx', mode: 0o600 });
    renameSync(pending, path);
  } finally { rmSync(pending, { force: true }); }
}

export function workspace(root, action, ...args) {
  const registry = resolve(root, 'identity.json');
  const issued = resolve(root, 'Issued');
  const archive = resolve(root, 'Approved Returns');
  return withLock(resolve(root, '.workspace-lock'), () => {
    let identity = existsSync(registry) ? readJSON(registry) : null;
    const catalog = () => identity ?? { locations: [] };
    if (action === 'catalog') return catalog();
    if (action === 'add-room') {
      const labels = args.map(label => label.trim());
      if (labels.length !== 3 || labels.some(label => !label || Buffer.byteLength(label) > 160)) {
        throw new Error('Enter a property, floor and room name (up to 160 bytes each).');
      }
      const [propertyName, floorName, roomName] = labels;
      identity ??= { locations: [] };
      const property = identity.locations.find(room => room.propertyName === propertyName);
      const floor = identity.locations.find(room => room.propertyName === propertyName && room.floorName === floorName);
      const duplicate = identity.locations.some(room =>
        room.propertyName === propertyName && room.floorName === floorName && room.roomName === roomName);
      if (duplicate) throw new Error('This room is already in the project catalog.');
      if (identity.locations.length >= 512) throw new Error('The project room limit has been reached.');
      identity.locations.push({
        propertyName, floorName, roomName,
        location: { propertyID: property?.location.propertyID ?? randomUUID(),
          floorID: floor?.location.floorID ?? randomUUID(), roomID: randomUUID() },
      });
      writeIdentity(registry, identity);
      return identity;
    }
    if (action === 'issue' || action === 'issue-files') {
      const [packetOrDesign, ...pdfs] = args;
      const fromPacket = action === 'issue';
      const design = readJSON(fromPacket ? resolve(packetOrDesign, legacyDesign) : packetOrDesign);
      identity ??= { locations: [] };
      if (!design.projectId) throw new Error('Save this project in Cabinet Studio so its permanent project ID is available.');
      if (identity.projectID && identity.projectID !== design.projectId) {
        throw new Error('This exchange workspace is already bound to a different Cabinet Studio project.');
      }
      identity.projectID = design.projectId;
      identity.authority = authority;
      if (!identity.locations.length) {
        identity.locations = [{ propertyName: 'Primary property', floorName: 'Main floor', roomName: 'Design room',
          location: { propertyID: randomUUID(), floorID: randomUUID(), roomID: randomUUID() } }];
      }
      mkdirSync(issued, { recursive: true });
      const prior = readdirSync(issued).filter(name => name.endsWith('.csx'))
        .map(name => ({ path: resolve(issued, name), ...inspect(resolve(issued, name)) }));
      if (prior.some(item => item.manifest.direction !== 'project' || item.manifest.project.id !== identity.projectID ||
            item.manifest.project.authority !== authority)) throw new Error('The issued archive contains a different project.');
      const parents = new Set(prior.map(item => item.manifest.previousProjectRevisionID));
      const heads = prior.filter(item => !parents.has(item.manifest.projectRevisionID));
      if (prior.length && heads.length !== 1) throw new Error('The issued archive does not have one current revision.');
      const head = heads[0];
      const source = fromPacket ? readJSON(resolve(packetOrDesign, 'manifest.json')) : null;
      const attachment = (file, role, title) => {
        const digest = source.files.find(item => item.name === file)?.sha256;
        if (!/^[a-f0-9]{64}$/.test(digest ?? '')) throw new Error('The packet lacks a required issued document.');
        return { file, role, title, mediaType: 'application/pdf', id: role + ':' + digest };
      };
      const revision = randomUUID();
      const config = {
        projectID: identity.projectID, authority, phase: 'Consultation', rooms: identity.locations,
        projectRevisionID: revision, previousProjectRevisionID: head?.manifest.projectRevisionID,
        packageID: randomUUID(), createdAt: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
        assets: fromPacket ? [attachment(proposal, 'proposal', 'Issued proposal'), attachment(drawings, 'drawings', 'Issued drawings')] : [],
      };
      const staged = resolve(root, '.' + revision + '.pending');
      try {
        if (fromPacket) packPacket(packetOrDesign, config, staged);
        else packSelected(design, config, pdfs, staged);
        const next = inspect(staged).manifest;
        if (head && stable([head.manifest.snapshot, head.manifest.assets]) === stable([next.snapshot, next.assets])) {
          return { path: head.path, revision: head.manifest.projectRevisionID, reused: true, ...identity };
        }
        // Persist the IDs before publishing. A retry after interruption reuses the registry.
        writeIdentity(registry, identity);
        const path = resolve(issued, 'issue-' + revision + '.csx');
        renameSync(staged, path);
        return { path, revision, reused: false, ...identity };
      } finally { rmSync(staged, { force: true }); }
    }
    if (action === 'review' || action === 'approve') {
      const [returned, token] = args;
      const incoming = inspect(returned).manifest;
      if (incoming.direction !== 'visitReturn' || !incoming.issuedFingerprint) {
        throw new Error('Choose a recorded visit return with its exact issued fingerprint.');
      }
      const files = existsSync(issued) ? readdirSync(issued).filter(name => name.endsWith('.csx')) : [];
      const matched = files.map(name => resolve(issued, name)).find(path => inspect(path).fingerprint === incoming.issuedFingerprint);
      if (!matched) throw new Error('The exact issued project is missing from this workspace.');
      if (action === 'approve' && !token) throw new Error('Review the return before approving.');
      const result = action === 'review' ? review(matched, returned, archive) : approve(matched, returned, archive, token);
      return { ...result, issuedPath: matched, archive };
    }
    throw new Error('Unknown workspace operation.');
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { process.stdout.write(JSON.stringify(workspace(...process.argv.slice(2)))); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
