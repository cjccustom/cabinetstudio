// Types for Codex's workspace-identity.mjs (vendored unchanged; see ../PROVENANCE.json).
import type { Inspected, Location } from '../adapter.mjs';
export interface RegistryRoom { propertyName: string; floorName: string; roomName: string; location: Location; retired?: boolean }
export interface Registry { projectID?: string; authority?: string; locations: RegistryRoom[] }
export interface IssuedHead extends Inspected { path: string; fingerprints: string[] }
export function issuedHead(folder: string, authority: string, projectID?: string): IssuedHead | null;
export function validateIdentity(identity: Registry | null, head: IssuedHead | null, authority: string): void;
export function claim(index: string, root: string, projectID: string, issue: unknown, recovering?: boolean): void;
export function writeIdentity(path: string, value: unknown): void;
