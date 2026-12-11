// W9 stages 4–5: reference scans and field measurements from the approved exchange archive, read-only.
//
// Everything here is Codex's scan-to-design code (31594d1) run unchanged over the in-memory workspace:
//   • readRoomPlanExchange: the original RoomPlan JSON of one scan revision, checked against its approved
//     return and exact issued revision, normalised in meters (standing: estimated);
//   • proposeRoom: the rectangle test, the estimated width/depth/height and openings in the design's inches,
//     and the issues that leave geometry unresolved. It is a pure preview with no write path;
//   • readFieldObservations + compareFieldMeasurements: the field readings (tape or laser, manual or verified,
//     observer and time) from approved visit returns, compared with the scan's estimates.
// What the desktop adds: which revision and which alignment to show, the meters → inches conversion of the
// drawn geometry (once, here), and a cache that is dropped whenever the folder, the scan revision, the
// alignment or the room's design changes. Nothing is written to the design, the project file or the archive.
// Codex's room-application.mjs (apply and undo) is not used: applying waits for revision-based conflict protection.
import { transformPoint, type Matrix, type NormalizedScan, type Point, type ScanFeature } from '../../vendor/mobile-exchange/scan-to-design/roomplan.mjs';
import { digestJSON, proposeRoom, readRoomPlanExchange, type Alignment, type RoomProposal } from '../../vendor/mobile-exchange/scan-to-design/room-proposal.mjs';
import { compareFieldMeasurements, readFieldObservations, type FieldComparison, type FieldObservation } from '../../vendor/mobile-exchange/scan-to-design/field-review.mjs';
import { currentGeneration, issuedPath, openedProject, returnPath, type ExchangeWorkspace } from './port';
import { AUTHORITY, sameLocation, type Location } from '../model/exchange';
import type { Project } from '../model/types';

export const INCHES_PER_METER = 1 / 0.0254;
const toInches = (m: number) => m * INCHES_PER_METER;

/** One scan revision in the approved archive for a location. */
export interface ScanRevision {
  scanID: string; revisionID: string; previousRevisionID: string | null; recordedAt: string; format: string;
  returnFile: string; issuedFile: string | null; issuedRevisionID: string;
  /** The latest revision of its scan (nothing in the archive supersedes it). */
  latest: boolean;
  /** Captured against an issued revision that is no longer the current one. */
  earlierIssue: boolean;
  /** 1-based position in its scan's chain, and the chain's length. */
  number: number; of: number;
  sharedCaptureSpace: boolean;
}

export type AlignMode = 'fit' | 'capture';
export interface AlignChoice { mode: AlignMode; quarter: 0 | 1 | 2 | 3 }

/** Geometry to draw, in the design's inches: x along the back wall, z from the back wall toward the front, y up. */
export type P3 = [number, number, number];
export interface RefFeature { id: string; kind: ScanFeature['kind']; outline: P3[]; closed: boolean; unresolved: string | null }
export interface ReferenceOverlay {
  revision: ScanRevision;
  alignment: { id: string; mode: AlignMode; quarter: number; matrix: Matrix; text: string };
  kind: RoomProposal['kind'];
  features: RefFeature[];
  /** Estimated room dimensions (inches) and the design's own, from proposeRoom. */
  estimates: { subject: 'width' | 'depth' | 'height'; estimate: number; design: number }[];
  /** Why parts of the capture can't be placed: Codex's issue codes, in words. */
  unresolved: { code: string; text: string; featureIDs: string[] }[];
  proposalSHA256: string;
  proposal: RoomProposal;
}

export const ISSUE_TEXT: Record<string, string> = {
  'room-requires-reference-geometry': 'The room isn’t a plain four-wall rectangle: its size is shown for reference only.',
  'unresolved-opening-parent': 'An opening whose wall wasn’t recognised in the capture.',
  'opening-off-parent-plane': 'An opening that doesn’t sit in its wall.',
  'opening-outside-parent': 'An opening that runs past the end of its wall.',
  'overlapping-captured-openings': 'Two captured openings overlap.',
  'too-many-openings-for-rectangle': 'Too many openings to place.',
  'curved-wall': 'A curved wall: drawn as a straight line between its ends, reference only.',
  'object': 'Furniture or fixtures the capture found: reference only.',
};

// ---- the cache: per folder generation; overlays also by the room's design objects (immutable in the store)
type Entry = { deps: unknown[]; value: unknown };
const cache = new Map<string, Entry>();
let cacheGeneration = -1;
export const stats = { hits: 0, misses: 0 };
function memo<T>(key: string, deps: unknown[], make: () => T): T {
  if (cacheGeneration !== currentGeneration()) { cache.clear(); cacheGeneration = currentGeneration(); }
  const hit = cache.get(key);
  if (hit && hit.deps.length === deps.length && hit.deps.every((d, i) => d === deps[i])) { stats.hits++; return hit.value as T; }
  stats.misses++;
  const value = make();
  cache.set(key, { deps, value });
  return value;
}

function usable(ws: ExchangeWorkspace) {
  if (ws.generation !== currentGeneration()) throw new Error('This exchange folder was replaced by another one: open it again.');
  if (ws.problems.length || !ws.projectID || openedProject() !== ws.projectID) throw new Error('The exchange folder didn’t open cleanly, so its scans aren’t read.');
}

/** Every scan revision the approved archive holds for a location, oldest first within each scan. */
export function scanRevisions(ws: ExchangeWorkspace, location: Location): ScanRevision[] {
  usable(ws);
  const head = ws.issued.find((r) => r.head)?.revisionID;
  const all = ws.returns.flatMap((r) => r.scans.map((s) => ({ s, r })));
  const here = all.filter(({ s }) => sameLocation(s.location, location));
  const superseded = new Set(all.map(({ s }) => s.previousRevisionID).filter(Boolean));
  const out: ScanRevision[] = here.map(({ s, r }) => ({
    scanID: s.scanID, revisionID: s.revisionID, previousRevisionID: s.previousRevisionID ?? null, recordedAt: s.recordedAt,
    format: String(s.format ?? ''), returnFile: r.file, issuedRevisionID: r.projectRevisionID,
    issuedFile: ws.issued.find((i) => i.revisionID === r.projectRevisionID)?.file ?? null,
    latest: !superseded.has(s.revisionID), earlierIssue: r.projectRevisionID !== head, number: 0, of: 0,
    sharedCaptureSpace: !!(s.captureSpace as { verification?: string } | undefined)?.verification,
  }));
  for (const scanID of new Set(out.map((x) => x.scanID))) {
    const chain: ScanRevision[] = [];
    const byPrev = new Map(out.filter((x) => x.scanID === scanID).map((x) => [x.previousRevisionID, x]));
    for (let x = byPrev.get(null); x && !chain.includes(x); x = byPrev.get(x.revisionID)) chain.push(x);
    const rest = out.filter((x) => x.scanID === scanID && !chain.includes(x)).sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
    [...chain, ...rest].forEach((x, i, list) => { x.number = i + 1; x.of = list.length; });
  }
  return out.sort((a, b) => a.scanID.localeCompare(b.scanID) || a.number - b.number);
}

/** The scan revision's original geometry, read and checked by Codex's code (meters, estimated). */
export function loadScan(ws: ExchangeWorkspace, rev: ScanRevision): NormalizedScan {
  usable(ws);
  return memo(`scan|${rev.returnFile}|${rev.revisionID}`, [], () => {
    if (rev.format !== 'roomPlan') throw new Error('This scan isn’t a RoomPlan capture; it can only be listed.');
    if (!rev.issuedFile) throw new Error('The issued revision this scan was captured against isn’t in the folder.');
    const scan = readRoomPlanExchange(issuedPath(rev.issuedFile), returnPath(rev.returnFile), rev.revisionID);
    if (scan.source.project.authority !== AUTHORITY || scan.source.project.id !== ws.projectID) throw new Error('This scan belongs to another project.');
    return scan;
  });
}

const yaw = (a: number, t: number[] = [0, 0, 0]): Matrix => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, t[0], t[1], t[2], 1]; };

/**
 * The alignment from capture space to the design's room. "fit" is the desktop's estimate, never saved: the
 * capture turned so its longest wall runs along x (then by quarter turns, picked by the person), moved so the
 * scan's corner nearest the back left is at the design's origin and its floor at 0. "capture" shows it as captured.
 */
export function alignmentFor(scan: NormalizedScan, choice: AlignChoice): Alignment & { text: string } {
  const rev = scan.source.scanRevisionID;
  if (choice.mode === 'capture') return { id: `capture-${rev}`.slice(0, 128), scanRevisionID: rev, matrix: yaw(0), text: 'Capture coordinates (not aligned to the design)' };
  const walls = scan.features.filter((f) => f.kind === 'wall');
  const longest = walls.reduce((a, b) => (a.dimensionsMeters[0] >= b.dimensionsMeters[0] ? a : b), walls[0]);
  const [a, b] = longest.axisEndsCaptureMeters;
  const turn = -Math.atan2(b[2] - a[2], b[0] - a[0]) + (choice.quarter * Math.PI) / 2;
  const R = yaw(turn);
  const pts = scan.features.filter((f) => f.kind !== 'object').flatMap((f) => [...f.axisEndsCaptureMeters, ...f.cornersCaptureMeters]).map((p) => transformPoint(R, p));
  const floors = scan.features.filter((f) => f.kind === 'floor').map((f) => transformPoint(R, f.centerCaptureMeters)[1]);
  const base = floors.length ? Math.min(...floors) : Math.min(...walls.map((w) => transformPoint(R, transformPoint(w.transform, [0, -w.dimensionsMeters[1] / 2, 0]))[1]));
  const m = yaw(turn, [-Math.min(...pts.map((p) => p[0])), -base, -Math.min(...pts.map((p) => p[2]))]);
  // Codex's IDs: letters, digits and . _ : - (no spaces), up to 128
  return { id: `fit-q${choice.quarter}-${rev}`.slice(0, 128), scanRevisionID: rev, matrix: m, text: `Fitted by the desktop to the room’s back-left corner${choice.quarter ? `, turned ${choice.quarter * 90}°` : ''} (an estimate, not saved)` };
}

/** What Codex's proposeRoom checks the design against: this room's own state, with an ID it accepts. */
export function designTarget(p: Project, scan: NormalizedScan) {
  const s = scan.source;
  const room = { width: p.room.width, depth: p.room.depth, height: p.room.height };
  const state = { room, openings: p.openings ?? [], cabinets: p.cabinets ?? [] };
  return {
    project: s.project, location: s.location, issuedRevisionID: s.issuedRevisionID, issuedFingerprint: s.issuedFingerprint,
    design: { id: `design-${digestJSON([p.projectId ?? '', p.roomId ?? ''])}`.slice(0, 71), revisionID: `state-${digestJSON(state)}`.slice(0, 70), ...state },
  };
}

/** The overlay for the room on screen: cached by folder, revision, alignment and the room's design objects. */
export function referenceOverlay(ws: ExchangeWorkspace, rev: ScanRevision, choice: AlignChoice, p: Project): ReferenceOverlay {
  const scan = loadScan(ws, rev);
  return memo(`overlay|${rev.returnFile}|${rev.revisionID}|${choice.mode}|${choice.quarter}`, [p.room, p.openings, p.cabinets, p.projectId, p.roomId], () => {
    const al = alignmentFor(scan, choice);
    const proposal = proposeRoom(scan, designTarget(p, scan), { id: al.id, scanRevisionID: al.scanRevisionID, matrix: al.matrix });
    const flagged = new Map<string, string>();
    for (const i of proposal.issues) for (const id of [i.featureID, ...(i.featureIDs ?? [])].filter(Boolean) as string[]) flagged.set(id, i.code);
    const place = (pt: number[]): P3 => { const q = transformPoint(al.matrix, pt as Point); return [toInches(q[0]), toInches(q[1]), toInches(q[2])]; };
    const local = (f: ScanFeature, pts: number[][]) => pts.map((pt) => place(transformPoint(f.transform, pt as Point)));
    const features: RefFeature[] = scan.features.filter((f) => f.kind !== 'ceiling').map((f) => {
      const [w, h, d] = f.dimensionsMeters.map((x) => x / 2);
      const curved = f.kind === 'wall' && (f.arcRadians || f.curve) ? 'curved-wall' : null;
      const unresolved = flagged.get(f.id) ?? curved ?? (f.kind === 'object' ? 'object' : null);
      if (f.kind === 'floor') return { id: f.id, kind: f.kind, outline: f.cornersCaptureMeters.length ? f.cornersCaptureMeters.map(place) : local(f, [[-w, 0, -d], [w, 0, -d], [w, 0, d], [-w, 0, d]]), closed: true, unresolved };
      if (f.kind === 'object') return { id: f.id, kind: f.kind, outline: local(f, [[-w, -h, -d], [w, -h, -d], [w, -h, d], [-w, -h, d]]), closed: true, unresolved };
      // Walls and openings: the rectangle in their own plane (a curved wall as its chord)
      return { id: f.id, kind: f.kind, outline: local(f, [[-w, -h, 0], [w, -h, 0], [w, h, 0], [-w, h, 0]]), closed: true, unresolved };
    });
    const codes = new Map<string, string[]>();
    for (const f of features) if (f.unresolved) codes.set(f.unresolved, [...(codes.get(f.unresolved) ?? []), f.id]);
    for (const i of proposal.issues) if (!codes.has(i.code)) codes.set(i.code, []);
    return {
      revision: rev, alignment: { id: al.id, mode: choice.mode, quarter: choice.quarter, matrix: al.matrix, text: al.text },
      kind: proposal.kind, features,
      estimates: proposal.dimensions.map((d) => ({ subject: d.subject, estimate: d.estimate.valueInches, design: d.currentInches })),
      unresolved: [...codes].map(([code, featureIDs]) => ({ code, text: ISSUE_TEXT[code] ?? code, featureIDs })),
      proposalSHA256: proposal.proposalSHA256, proposal,
    };
  });
}

/** Field readings for a location from the approved visit returns against one issued revision (Codex's contract). */
export function fieldReadings(ws: ExchangeWorkspace, place: Location, issuedRevisionID?: string): FieldObservation[] {
  usable(ws);
  // Codex compares locations by digest: pass the bare tuple (a bound place also carries names and a time)
  const location: Location = { propertyID: place.propertyID, floorID: place.floorID, roomID: place.roomID };
  const issued = issuedRevisionID ? ws.issued.find((r) => r.revisionID === issuedRevisionID) : ws.issued.find((r) => r.head);
  if (!issued) return [];
  // Visit returns only (a scan-only transfer carries no visits, and Codex's reader takes visit returns)
  const files = ws.returns.filter((r) => r.projectRevisionID === issued.revisionID && r.visits.length).map((r) => returnPath(r.file));
  return memo(`field|${issued.revisionID}|${digestJSON(location)}`, [], () => (files.length ? readFieldObservations(issuedPath(issued.file), files, location) : []));
}

/** The field readings compared with a scan's estimates (Codex's compareFieldMeasurements), cached with the overlay. */
export function compareReadings(ws: ExchangeWorkspace, overlay: ReferenceOverlay): FieldComparison {
  const src = overlay.proposal.source;
  const obs = fieldReadings(ws, src.location, src.issuedRevisionID);
  return memo(`compare|${overlay.proposalSHA256}`, [overlay], () => compareFieldMeasurements(overlay.proposal, obs));
}

/** The return each reading came from, for showing where it was recorded. */
export function readingSource(ws: ExchangeWorkspace, fingerprint: string): string | undefined {
  return ws.returns.find((r) => r.fingerprint === fingerprint)?.file;
}

