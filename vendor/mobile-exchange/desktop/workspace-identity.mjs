import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inspect, readJSON, stable, withLock } from '../adapter.mjs';

export function writeIdentity(path, value) {
  const pending = path + '.' + randomUUID();
  try {
    writeFileSync(pending, JSON.stringify(value), { flag: 'wx', mode: 0o600 });
    renameSync(pending, path);
  } finally { rmSync(pending, { force: true }); }
}

export function issuedHead(folder, authority, projectID) {
  const files = existsSync(folder) ? readdirSync(folder).filter(name => name.endsWith('.csx')) : [];
  const revisions = new Map();
  let project = projectID;
  for (const file of files) {
    const path = resolve(folder, file);
    const revision = { path, ...inspect(path) };
    const issue = revision.manifest;
    project ??= issue.project.id;
    if (issue.direction !== 'project' || issue.project.id !== project || issue.project.authority !== authority ||
        revisions.has(issue.projectRevisionID)) throw new Error('The archive contains another project or a duplicate revision.');
    revisions.set(issue.projectRevisionID, revision);
  }
  if (!revisions.size) return null;
  const parents = new Set(Array.from(revisions.values(), issue => issue.manifest.previousProjectRevisionID));
  const heads = Array.from(revisions.values()).filter(issue => !parents.has(issue.manifest.projectRevisionID));
  if (heads.length !== 1) throw new Error('The issued archive does not have one current revision.');
  let issue = heads[0];
  const visited = new Set();
  while (issue && !visited.has(issue.manifest.projectRevisionID)) {
    visited.add(issue.manifest.projectRevisionID);
    const parent = issue.manifest.previousProjectRevisionID;
    if (parent == null) break;
    issue = revisions.get(parent);
  }
  if (visited.size !== revisions.size || !issue || issue.manifest.previousProjectRevisionID != null) {
    throw new Error('The issued archive is incomplete or has divergent history.');
  }
  return { ...heads[0], fingerprints: Array.from(revisions.values(), revision => revision.fingerprint) };
}

export function claim(index, root, projectID, issue, recovering = false) {
  if (!index) return;
  const workspacePath = realpathSync(root);
  withLock(index + '.lock', () => {
    const records = existsSync(index) ? readJSON(index) : [];
    const known = records.find(record => record.projectID === projectID);
    const fingerprint = issue?.fingerprint;
    if (known && known.path !== workspacePath &&
        (!recovering || existsSync(known.path) || !fingerprint || fingerprint !== known.head)) {
      throw new Error('This project already belongs to the workspace at ' + known.path + '. Use that folder or recover an intact moved archive.');
    }
    if (known?.head && !issue?.fingerprints.includes(known.head)) {
      throw new Error('The workspace archive is stale or divergent. Restore the full issued archive containing the last published revision.');
    }
    const head = fingerprint ?? known?.head ?? null;
    if (!known || known.path !== workspacePath || known.head !== head) {
      writeIdentity(index, [...records.filter(record => record.projectID !== projectID), { projectID, path: workspacePath, head }]);
    }
  });
}

export function validateIdentity(identity, head, authority) {
  if (!identity || identity.authority !== authority || !Array.isArray(identity.locations) ||
      (head && identity.projectID !== head.manifest.project.id)) {
    throw new Error('Workspace identity is invalid. Recover it from the verified issued archive.');
  }
  const places = identity.locations.map(room => stable(room.location));
  const active = identity.locations.filter(room => room.retired !== true).map(room => room.location?.roomID);
  if (new Set(places).size !== places.length || new Set(active).size !== active.length ||
      identity.locations.some(room => !room.location?.propertyID || !room.location?.floorID ||
        !room.location?.roomID || !active.includes(room.location.roomID)) ||
      head?.manifest.snapshot.rooms.some(room => !places.includes(stable(room.location)))) {
    throw new Error('Workspace room identities are incomplete or conflicting. Recover from the issued archive.');
  }
}
