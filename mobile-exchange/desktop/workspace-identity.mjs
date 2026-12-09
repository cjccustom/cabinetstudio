import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inspect, readJSON, withLock } from '../adapter.mjs';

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
  return heads[0];
}

export function claim(index, root, projectID, fingerprint, recovering = false) {
  if (!index) return;
  const workspacePath = realpathSync(root);
  withLock(index + '.lock', () => {
    const records = existsSync(index) ? readJSON(index) : [];
    const known = records.find(record => record.projectID === projectID);
    if (known && known.path !== workspacePath &&
        (!recovering || existsSync(known.path) || !fingerprint || fingerprint !== known.head)) {
      throw new Error('This project already belongs to the workspace at ' + known.path + '. Use that folder or recover an intact moved archive.');
    }
    const head = fingerprint ?? known?.head ?? null;
    if (!known || known.path !== workspacePath || known.head !== head) {
      writeIdentity(index, [...records.filter(record => record.projectID !== projectID), { projectID, path: workspacePath, head }]);
    }
  });
}
