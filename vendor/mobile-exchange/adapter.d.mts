// Types for Codex's adapter.mjs (vendored unchanged; see PROVENANCE.json). Written on the desktop side,
// for the calls the desktop makes; the module itself is not modified.
export interface Asset { id: string; role: string; mediaType: string; sha256: string; byteCount: number; title?: string; sourceRevisionID?: string }
export interface Location { propertyID: string; floorID: string; roomID: string }
export interface Manifest {
  format: string; version: number; direction: 'project' | 'visitReturn' | 'scanTransfer';
  packageID: string; createdAt: string; project: { id: string; authority: string };
  projectRevisionID: string; previousProjectRevisionID?: string | null; issuedFingerprint?: string;
  phase?: string;
  snapshot?: { rooms: { propertyName: string; floorName: string; roomName: string; location: Location; retired?: boolean }[]; [k: string]: unknown };
  assets: Asset[]; visits: Visit[]; scans: Scan[]; sitePhotos?: { assetID: string; location: Location; [k: string]: unknown }[];
}
export interface Reading { location: Location; [k: string]: unknown }
export interface Visit {
  visitID: string; revisionID: string; previousRevisionID?: string | null; visitedAt: string; recordedAt: string;
  discussion: string; decisions: string; selections: unknown[]; measurements: Reading[]; utilities: Reading[];
  followUps: unknown[]; issuedDocumentRevisionIDs: string[]; [k: string]: unknown;
}
export interface Scan { scanID: string; revisionID: string; previousRevisionID?: string | null; location: Location; recordedAt: string; jsonAssetID: string; usdzAssetID?: string; [k: string]: unknown }
export interface Inspected { manifest: Manifest; fingerprint: string; offsets: Map<string, number> }
export interface ReviewResult {
  direction: string; project: { id: string; authority: string }; projectRevisionID: string; visits: number; scans: number;
  attachments: { id: string; role: string; sha256: string }[];
  status: 'preview' | 'duplicate' | 'approved'; additions: { visits: number; scans: number; assets: number };
  fingerprint: string; approvalToken: string; visitRecords: Visit[]; scanRecords: Scan[]; sitePhotos: unknown[];
}
export function inspect(file: string): Inspected;
export function review(issued: string, returned: string, archive: string, reviewedToken?: string): ReviewResult;
export function approve(issued: string, returned: string, archive: string, reviewedToken: string): ReviewResult;
export function stable(value: unknown): string;
export function hash(buffer: Uint8Array): string;
export function readJSON(path: string): unknown;
export function validateReturnAgainst(issued: { manifest: Manifest; fingerprint: string }, m: Manifest): void;
export function validateReturnHistory(history: Manifest[], m: Manifest): { duplicate: boolean; additions: { visits: number; scans: number; assets: number } };
export function withLock<T>(path: string, action: () => T): T;
export function extract(file: string, assetID: string, output: string): unknown;
export function packPacket(...args: unknown[]): unknown;
export function packSelected(...args: unknown[]): unknown;
