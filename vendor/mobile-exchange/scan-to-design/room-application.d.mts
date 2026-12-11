// Desktop-written types for Codex's room-application.mjs (31594d1).
import type { NormalizedScan } from './roomplan.mjs';
import type { Alignment, DesignTarget, RoomProposal } from './room-proposal.mjs';
import type { FieldObservation, ComparedReading } from './field-review.mjs';
export type Subject = 'width' | 'depth' | 'height';
export interface MeasurementChoice { subject: Subject; action: 'keep-design' | 'use-verified'; observationID?: string; reason?: string }
export interface Choices { comparisonSHA256: string; entries: MeasurementChoice[] }
export interface ResolvedDimension { subject: Subject; action: 'keep-design' | 'use-verified'; valueInches: number; reason: string | null; observation?: ComparedReading }
export interface Conflict { code: string; cabinetID?: string; cabinetIDs?: string[]; openingID?: string }
type Room = DesignTarget['design']['room'];
export interface RoomAction {
  version: 1; proposalSHA256: string; comparisonSHA256: string; base: RoomProposal['design'];
  previous: Room; next: Room; dimensions: ResolvedDimension[]; conflicts: Conflict[]; changed: boolean; actionSHA256: string;
}
export interface ApplicationInput { reviewedProposal: RoomProposal; scan: NormalizedScan; target: DesignTarget; alignment: Alignment; observations: FieldObservation[]; choices: Choices }
export interface Receipt { version: 1; actionSHA256: string; designID: string; appliedRevisionID: string; appliedDesignSHA256: string; previous: Room; receiptSHA256: string }
export function planRoomApplication(input: ApplicationInput): RoomAction;
export function applyRoomApplication(reviewed: RoomAction, input: ApplicationInput): { design: DesignTarget['design']; receipt: Receipt };
export function undoRoomApplication(design: DesignTarget['design'], receipt: Receipt): DesignTarget['design'];
