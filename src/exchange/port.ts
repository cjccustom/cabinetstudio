// W9 stage 1: the exchange port. The one place the desktop app talks to the mobile exchange.
//
// Runtime, as verified for W9: Cabinet Studio is a browser app (a Vite build opened from file:// or https). It
// has no Node process and no native bridge; it reads files the user picks (<input type=file>, a folder with
// webkitdirectory). Codex's exchange modules are Node modules. Cabinet Studio Exchange on the Mac runs them
// under Node and is the only place the archive is written. So the port:
//   • runs Codex's own read-only commands (workspace.mjs `catalog` and `review`, adapter.mjs `inspect`)
//     unchanged, over the files the user picked, held in memory (src/exchange/node);
//   • never writes the archive or the registry: approving a return, issuing and changing room locations
//     stay in Cabinet Studio Exchange (owner decision 3);
//   • keeps nothing between sessions: the picked folder is read again each time (manual, offline exchange).
//
// Everything here must be bundled with the node:* stand-ins (vite.config.ts; check:exchange passes the same
// aliases to esbuild). Without them, Codex's modules would read the real disk and the in-memory folder
// would be ignored.
import { inspect, type Manifest, type ReviewResult, type Scan, type Visit } from '../../vendor/mobile-exchange/adapter.mjs';
import type { Registry, RegistryRoom } from '../../vendor/mobile-exchange/desktop/workspace-identity.mjs';
import { workspace } from '../../vendor/mobile-exchange/desktop/workspace.mjs';
import { add, mount, readdirSync, existsSync } from './node/fs';
import { AUTHORITY, validateRegistry } from '../model/exchange';

/** The desktop's authority in package manifests (workspace.mjs `authority`; it isn't exported there). */
export { AUTHORITY };
const ROOT = '/workspace';
const PICKED = '/picked';
/** A package or folder larger than this is refused before it is read (Codex's per-package limit). */
export const MAX_BYTES = 256 * 1024 * 1024;

export type { RegistryRoom, Visit, Scan };
export interface ExchangeFile { path: string; bytes: Uint8Array }

export interface IssuedRevision {
  file: string; revisionID: string; previousRevisionID: string | null; createdAt: string; fingerprint: string;
  phase?: string; head: boolean; rooms: number; documents: { role: string; title?: string }[];
}
export interface ArchivedReturn {
  file: string; fingerprint: string; packageID: string; createdAt: string; projectRevisionID: string;
  visits: Visit[]; scans: Scan[]; photos: number;
}
export interface ExchangeWorkspace {
  /** The folder's name as picked. */
  name: string;
  projectID?: string;
  /** The registry's rooms (property, floor, room names and their location tuple), retired ones included. */
  locations: RegistryRoom[];
  issued: IssuedRevision[];
  returns: ArchivedReturn[];
  /** Why the workspace can't be used for binding or review (empty when it can). Codex's own messages. */
  problems: string[];
  /** Which opening of a folder this is: derived data (scans, comparisons) is cached per generation. */
  generation: number;
}
export interface ReturnPreview extends ReviewResult { issuedRevisionID: string; file: string }

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** The workspace opened last, as checked: previews are refused unless it opened cleanly. */
let opened: { projectID: string } | null = null;
/** Bumped each time a folder is opened: the in-memory files are replaced, so anything read from the old ones is stale. */
let generation = 0;
export const currentGeneration = () => generation;
/** Where a workspace's packages are in the in-memory file system (for the reference module). */
export const issuedPath = (file: string) => `${ROOT}/Issued/${file}`;
export const returnPath = (file: string) => `${ROOT}/Approved Returns/${file}`;
/** The workspace's project, when it opened without problems (null otherwise). */
export const openedProject = () => opened?.projectID ?? null;
const foreign = (m: { project?: { id?: string; authority?: string } }, projectID?: string) => m.project?.authority !== AUTHORITY || !projectID || m.project?.id !== projectID;
const csx = (dir: string) => (existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith('.csx')).sort() : []);

/**
 * Read an exchange workspace folder: `identity.json`, `Issued/*.csx`, `Approved Returns/*.csx`, with paths
 * relative to the folder (as `webkitRelativePath` gives them, the folder's own name first, or without it).
 */
export function openWorkspace(name: string, picked: ExchangeFile[]): ExchangeWorkspace {
  const total = picked.reduce((n, f) => n + f.bytes.length, 0);
  opened = null;
  generation++;
  if (total > MAX_BYTES) return { name, generation, locations: [], issued: [], returns: [], problems: ['This folder is larger than 256 MB; open it in Cabinet Studio Exchange.'] };
  const strip = (p: string) => { const parts = p.split('/').filter(Boolean); return parts.length > 1 && parts[0] === name ? parts.slice(1).join('/') : parts.join('/'); };
  mount(picked.map((f) => ({ path: `${ROOT}/${strip(f.path)}`, bytes: f.bytes })));
  const problems: string[] = [];
  let registry: Registry = { locations: [] };
  try { registry = workspace(ROOT, 'catalog'); } catch (e) { problems.push(message(e)); }
  if (!existsSync(`${ROOT}/identity.json`) && !problems.length) problems.push('This folder has no identity.json: it is not a Cabinet Studio exchange workspace, or nothing has been issued from it yet.');
  // Fail closed on the registry itself (Codex's catalog doesn't validate one without a project ID)
  else if (!problems.length) problems.push(...validateRegistry(registry));
  const issued: IssuedRevision[] = [];
  for (const file of csx(`${ROOT}/Issued`)) {
    try {
      const { manifest: m, fingerprint } = inspect(`${ROOT}/Issued/${file}`);
      if (m.direction !== 'project' || foreign(m, registry.projectID)) { problems.push(`${file}: issued for another project or authority.`); continue; }
      issued.push({ file, revisionID: m.projectRevisionID, previousRevisionID: m.previousProjectRevisionID ?? null, createdAt: m.createdAt, fingerprint,
        phase: m.phase, head: false, rooms: m.snapshot?.rooms.length ?? 0, documents: m.assets.filter((a) => ['proposal', 'drawings'].includes(a.role)).map((a) => ({ role: a.role, title: a.title })) });
    } catch (e) { problems.push(`${file}: ${message(e)}`); }
  }
  const parents = new Set(issued.map((r) => r.previousRevisionID));
  for (const r of issued) r.head = !parents.has(r.revisionID);
  // Oldest first, by the revision chain (two issues can share a timestamp); a broken chain keeps file order
  const byParent = new Map(issued.map((r) => [r.previousRevisionID, r]));
  const chain: IssuedRevision[] = [];
  for (let r = byParent.get(null); r && !chain.includes(r); r = byParent.get(r.revisionID)) chain.push(r);
  if (chain.length === issued.length) issued.splice(0, issued.length, ...chain);
  const returns: ArchivedReturn[] = [];
  for (const file of csx(`${ROOT}/Approved Returns`)) {
    try {
      const { manifest: m, fingerprint } = inspect(`${ROOT}/Approved Returns/${file}`);
      if (m.direction === 'project' || foreign(m, registry.projectID)) { problems.push(`${file}: a return for another project or authority is in the archive.`); continue; }
      returns.push({ file, fingerprint, packageID: m.packageID, createdAt: m.createdAt, projectRevisionID: m.projectRevisionID, visits: m.visits, scans: m.scans, photos: m.sitePhotos?.length ?? 0 });
    } catch (e) { problems.push(`${file}: ${message(e)}`); }
  }
  returns.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  if (!problems.length && registry.projectID) opened = { projectID: registry.projectID };
  return { name, generation, projectID: registry.projectID, locations: registry.locations ?? [], issued, returns, problems };
}

/**
 * Check a visit return against the workspace with Codex's review, without approving it: what it adds,
 * whether it was already approved (duplicate), and its records. Throws Codex's message when it doesn't belong.
 */
export function previewReturn(file: ExchangeFile): ReturnPreview {
  if (file.bytes.length > MAX_BYTES) throw new Error('This package is larger than 256 MB; open it in Cabinet Studio Exchange.');
  if (!opened) throw new Error('Open a valid exchange folder first: returns are only checked against a workspace that opened without problems.');
  const name = file.path.split('/').pop() || 'return.csx';
  const path = `${PICKED}/${name}`;
  add(path, file.bytes);
  const result = workspace(ROOT, 'review', path);
  if (foreign(result, opened.projectID)) throw new Error('This return belongs to another project or authority.');
  const issuedRevisionID = (inspect(result.issuedPath).manifest as Manifest).projectRevisionID;
  return { ...result, issuedRevisionID, file: name };
}

/** One package on its own, for a quick look: what it is and whether its bytes check out. */
export function inspectPackage(file: ExchangeFile): Manifest & { fingerprint: string } {
  const path = `${PICKED}/${file.path.split('/').pop() || 'package.csx'}`;
  add(path, file.bytes);
  const { manifest, fingerprint } = inspect(path);
  return { ...manifest, fingerprint };
}

/** "Property › Floor › Room" for a location, from the registry; undefined when the registry doesn't have it. */
export function placeName(locations: RegistryRoom[], loc: { propertyID: string; floorID: string; roomID: string }): string | undefined {
  const r = locations.find((x) => x.location.propertyID === loc.propertyID && x.location.floorID === loc.floorID && x.location.roomID === loc.roomID);
  return r ? `${r.propertyName} › ${r.floorName} › ${r.roomName}` : undefined;
}
