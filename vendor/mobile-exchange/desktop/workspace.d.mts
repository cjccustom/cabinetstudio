// Types for Codex's workspace.mjs (vendored unchanged; see ../PROVENANCE.json).
import type { ReviewResult } from '../adapter.mjs';
import type { Registry } from './workspace-identity.mjs';
export function workspace(root: string, action: 'catalog'): Registry;
export function workspace(root: string, action: 'review', returned: string): ReviewResult & { issuedPath: string; archive: string };
export function workspace(root: string, action: string, ...args: string[]): unknown;
