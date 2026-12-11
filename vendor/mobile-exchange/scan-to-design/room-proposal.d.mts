// Desktop-written types for Codex's room-proposal.mjs (31594d1).
import type { NormalizedScan, ScanSource, Matrix } from './roomplan.mjs';
export interface Alignment { id: string; scanRevisionID: string; matrix: Matrix }
export interface DesignTarget {
  project: { authority: string; id: string }; location: { propertyID: string; floorID: string; roomID: string };
  issuedRevisionID: string; issuedFingerprint: string;
  design: { id: string; revisionID: string; room: { width: number; depth: number; height: number }; openings: unknown[]; cabinets: unknown[] };
}
export interface ProposalIssue { code: string; featureID?: string; featureIDs?: string[] }
export interface ProposedDimension {
  subject: 'width' | 'depth' | 'height'; currentInches: number;
  estimate: { valueMeters: number; valueInches: number; standing: 'estimated'; featureIDs: string[] };
  observations: unknown[]; requiresObservationReview: boolean;
}
export interface ProposedOpening { featureID: string; parentID: string; kind: string; wall: string; offset: number; width: number; height: number; sill: number; standing: 'estimated' }
export interface RoomProposal {
  schemaVersion: 1; parserVersion: string; source: ScanSource; design: { id: string; revisionID: string; stateSHA256: string };
  alignment: Alignment; standing: 'estimated'; units: 'in'; referenceGeometrySHA256: string;
  kind: 'rectangular-preview' | 'reference-only';
  referenceBoundsMeters: { minX: number; maxX: number; minZ: number; maxZ: number; bottom: number; top: number } | null;
  dimensions: ProposedDimension[]; openings: ProposedOpening[]; issues: ProposalIssue[]; observations: unknown[];
  existing: { openings: number; cabinets: number }; proposalSHA256: string;
}
export const digestJSON: (value: unknown) => string;
export function readRoomPlanExchange(issuedFile: string, returnFile: string, revisionID: string): NormalizedScan;
export function proposeRoom(scan: NormalizedScan, target: DesignTarget, alignment: Alignment, measurements?: unknown[]): RoomProposal;
export function revalidateRoomProposal(reviewed: RoomProposal, scan: NormalizedScan, target: DesignTarget, alignment: Alignment, measurements?: unknown[]): RoomProposal;
