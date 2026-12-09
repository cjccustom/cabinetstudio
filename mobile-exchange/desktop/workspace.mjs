import { randomUUID } from 'node:crypto';
import { constants, copyFileSync, mkdirSync, readdirSync, renameSync, rmSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { approve, inspect, packPacket, packSelected, readJSON, review, stable, withLock } from '../adapter.mjs';
import { claim, issuedHead, validateIdentity, writeIdentity } from './workspace-identity.mjs';

const authority = 'cabinet-studio.desktop';
const proposal = '1 Proposal v1 as sent.pdf';
const drawings = '2 Drawings.pdf';
const legacyDesign = 'Cabinet Studio design (as sent).json';

export function workspace(root, action, ...args) {
  const registry = resolve(root, 'identity.json');
  const issued = resolve(root, 'Issued');
  const archive = resolve(root, 'Approved Returns');
  return withLock(resolve(root, '.workspace-lock'), () => {
    const index = process.env.CABINET_EXCHANGE_INDEX;
    if (action === 'recover') {
      const head = issuedHead(issued, authority);
      if (!head) throw new Error('Recovery requires the complete verified Issued archive.');
      const projectID = head.manifest.project.id;
      claim(index, root, projectID, head, true);
      const recovered = { projectID, authority, locations: head.manifest.snapshot.rooms };
      if (existsSync(registry)) {
        try {
          const saved = readJSON(registry);
          validateIdentity(saved, head, authority);
          return saved;
        } catch {}
        const prior = registry + '.before-recovery-' + randomUUID();
        // Keep a backup, including bytes of a corrupted registry.
        copyFileSync(registry, prior, constants.COPYFILE_EXCL);
      }
      writeIdentity(registry, recovered);
      return recovered;
    }
    let identity = existsSync(registry) ? readJSON(registry) : null;
    if (!identity && existsSync(issued) && readdirSync(issued).some(name => name.endsWith('.csx'))) {
      throw new Error('Workspace identity is missing. Recover it from the issued history before changing this workspace.');
    }
    const head = identity?.projectID ? issuedHead(issued, authority, identity.projectID) : null;
    if (identity?.projectID) {
      validateIdentity(identity, head, authority);
      claim(index, root, identity.projectID, head);
    }
    const catalog = () => identity ?? { locations: [] };
    if (action === 'catalog') return catalog();
    if (action === 'add-room' || action === 'edit-room') {
      const [roomID, ...updated] = args;
      const editing = action === 'edit-room';
      const labels = (editing ? updated : args).map(label => label.trim());
      if (labels.length !== 3 || labels.some(label => !label || Buffer.byteLength(label) > 160)) {
        throw new Error('Enter a property, floor and room name (up to 160 bytes each).');
      }
      const [propertyName, floorName, roomName] = labels;
      identity ??= { locations: [] };
      const property = identity.locations.find(room => room.propertyName === propertyName);
      const floor = identity.locations.find(room => room.propertyName === propertyName && room.floorName === floorName);
      const current = editing ? identity.locations.find(room => room.location.roomID === roomID && room.retired !== true) : null;
      if (editing && !current) throw new Error('This room no longer has an active location.');
      const duplicate = identity.locations.some(room => room.retired !== true && room !== current &&
        room.propertyName === propertyName && room.floorName === floorName && room.roomName === roomName);
      if (duplicate) throw new Error('This active room is already in the project catalog.');
      const place = {
        propertyName, floorName, roomName,
        location: { propertyID: property?.location.propertyID ?? randomUUID(),
          floorID: floor?.location.floorID ?? randomUUID(), roomID: current?.location.roomID ?? randomUUID() },
      };
      const previousAtDestination = identity.locations.findIndex(room => stable(room.location) === stable(place.location));
      if (previousAtDestination < 0 && identity.locations.length >= 512) throw new Error('The project room limit has been reached.');
      if (current && stable(current.location) !== stable(place.location)) {
        // Keep the previous tuple in every successor issue so historical visits and captures stay addressable.
        current.retired = true;
      }
      if (previousAtDestination >= 0) identity.locations[previousAtDestination] = place;
      else identity.locations.push(place);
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
      validateIdentity(identity, head, authority);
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
        claim(index, root, identity.projectID, head);
        if (head && stable([head.manifest.snapshot, head.manifest.assets]) === stable([next.snapshot, next.assets])) {
          return { path: head.path, revision: head.manifest.projectRevisionID, reused: true, ...identity };
        }
        // Persist the IDs before publishing. A retry after interruption reuses the registry.
        writeIdentity(registry, identity);
        const path = resolve(issued, 'issue-' + revision + '.csx');
        renameSync(staged, path);
        const published = inspect(path);
        claim(index, root, identity.projectID, {
          fingerprint: published.fingerprint,
          fingerprints: [...(head?.fingerprints ?? []), published.fingerprint],
        });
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
