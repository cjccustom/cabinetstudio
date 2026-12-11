// Desktop-written types for Codex's roomplan.mjs (31594d1). Only what the desktop uses.
import type { Location } from '../adapter.mjs';
export type Matrix = number[];
export type Point = [number, number, number];
export interface ScanSource {
  project: { authority: string; id: string }; location: Location; issuedRevisionID: string; issuedFingerprint: string;
  scanID: string; scanRevisionID: string; jsonSHA256: string; usdzSHA256: string;
  captureSpace: { id: string; method: string; verification: string | null } | null;
}
export interface ScanFeature {
  id: string; kind: 'wall' | 'door' | 'window' | 'opening' | 'floor' | 'ceiling' | 'object'; parentID: string | null;
  dimensionsMeters: Point; transform: Matrix; curve: unknown; arcRadians: { centerLocalXZ: [number, number]; radiusMeters: number; start: number; end: number } | null;
  centerCaptureMeters: Point; axisEndsCaptureMeters: [Point, Point]; cornersLocalMeters: Point[]; cornersCaptureMeters: Point[];
}
export interface NormalizedScan {
  schemaVersion: 1; parserVersion: string; units: 'm'; standing: 'estimated'; source: ScanSource;
  nativeRoomID: string | null; nativeStory: number | null; nativeVersion: number | null; nativeReferenceOrigin: Matrix | null; features: ScanFeature[];
}
export function rigidMatrix(input: unknown, name?: string): Matrix;
export function transformPoint(matrix: Matrix, point: Point | number[]): Point;
export function normalizeRoomPlan(bytes: Uint8Array, reference: unknown): NormalizedScan;
