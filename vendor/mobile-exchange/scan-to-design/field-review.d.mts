// Desktop-written types for Codex's field-review.mjs (31594d1).
import type { RoomProposal } from './room-proposal.mjs';
import type { Location } from '../adapter.mjs';
export interface FieldObservation {
  id: string; scope: unknown; record: { visitRevisionID: string; measurementID: string; returnFingerprint: string };
  unit: 'in' | 'mm'; value: number; subject: 'width' | 'depth' | 'height'; standing: 'manual' | 'verified';
  instrument: 'tape' | 'laser'; observer: string; verifiedAt?: string | null; reference: string; version: 1;
}
export interface ComparedReading {
  id: string; record: FieldObservation['record']; subject: string; standing: 'manual' | 'verified'; value: number; unit: 'in' | 'mm';
  valueInches: number; instrument: 'tape' | 'laser'; observer: string; verifiedAt: string | null; reference: string; deltaFromScanInches: number | null;
}
export interface ComparisonRow {
  subject: 'width' | 'depth' | 'height'; currentInches: number | null;
  estimate: { valueMeters: number; valueInches: number; standing: 'estimated'; featureIDs: string[] } | null;
  field: ComparedReading[]; scanDisagreement: boolean; verifiedDisagreement: boolean;
}
export interface FieldComparison { proposalSHA256: string; scope: unknown; rows: ComparisonRow[]; comparisonSHA256: string }
export const measurementScope: (source: unknown) => unknown;
export function readFieldObservations(issuedFile: string, returnFiles: string[], location: Location): FieldObservation[];
export function compareFieldMeasurements(proposal: RoomProposal, observations: FieldObservation[]): FieldComparison;
