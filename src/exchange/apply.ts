// W9 stage 6, step 2: applying an approved scan to the design, through Codex's own modules (31594d1):
// proposeRoom gives the reviewable proposal, compareFieldMeasurements the field comparison,
// planRoomApplication the action (with Codex's conflicts: cabinets that would move, leave the room or collide,
// openings left outside), applyRoomApplication recomputes it from the live design and refuses any change
// since review, and undoRoomApplication proves the receipt undoes it exactly.
//
// Two workflows:
//  • Update a room bound to the scan's location: its width, depth and height become what the person decides
//    for each, either the design's own value or one exact field-verified reading, with a reason wherever the
//    readings or the scan disagree. Codex never applies an estimate to an existing room, and neither does this.
//  • Create a room for a location no room of the job is bound to yet: the room starts from the scan's
//    estimated rectangle and openings (marked estimated in the provenance), and verified readings can replace
//    the estimates through the same Codex decisions. The new room is bound to the location in the same step.
//
// Only a plain four-wall rectangle Codex classes as 'rectangular-preview' can be applied; anything else stays
// reference-only. Cabinets are never moved: Codex reports any that would move, leave the room or collide, and
// the change is refused until the decisions avoid that. Applying is one undoable step in the store, guarded
// by roomState.ts (revision, project, binding, authority, folder, other windows). Nothing is written to
// manufacturing release: estimates never count as field checks.
import { scannedOpening } from '../model/openingProvenance';
import { digestJSON, proposeRoom, type Alignment, type DesignTarget, type RoomProposal } from '../../vendor/mobile-exchange/scan-to-design/room-proposal.mjs';
import { compareFieldMeasurements, type FieldComparison, type FieldObservation } from '../../vendor/mobile-exchange/scan-to-design/field-review.mjs';
import { applyRoomApplication, planRoomApplication, undoRoomApplication, type Choices, type Conflict, type MeasurementChoice, type Receipt, type RoomAction, type Subject } from '../../vendor/mobile-exchange/scan-to-design/room-application.mjs';
import type { NormalizedScan } from '../../vendor/mobile-exchange/scan-to-design/roomplan.mjs';
import { alignmentFor, fieldReadings, ISSUE_TEXT, loadScan, type AlignChoice, type ScanRevision } from './reference';
import { guardApplication, jobRoomsDigest, registryOf, roomStateDigest } from './roomState';
import type { ExchangeWorkspace } from './port';
import { activeRoomId, activeRoomName, addRoom, ROOM_KEYS } from '../model/rooms';
import { bindRoom, PLACEHOLDER_ROOM, sameLocation, type AppliedDimension, type Location, type ScanApplication } from '../model/exchange';
import { uid } from '../model/defaults';
import { findIssues } from '../model/layout';
import { openingIssues } from '../model/room';
import { doorSwingIssues } from '../model/doorSwing';
import type { Opening, Project } from '../model/types';

export const SUBJECTS: Subject[] = ['width', 'depth', 'height'];
export type ApplyKind = 'update-room' | 'new-room';

/** Everything a preview was made from. Kept with the preview; applying checks that all of it still holds. */
export interface ApplySetup {
  kind: ApplyKind;
  location: Location;
  /** Update: the room on screen. New: null (its id is given when it is created). */
  roomId: string | null;
  roomName: string;
  rev: ScanRevision;
  align: AlignChoice;
  alignment: Alignment & { text: string };
  generation: number;
  /** roomStateDigest (update) or jobRoomsDigest (new) when the preview was made. */
  base: string;
  scan: NormalizedScan;
  target: DesignTarget;
  /** Codex IDs (letters, digits, . _ : - but no leading underscore… and no '_' at all in practice) back to desktop ids. */
  names: Record<string, string>;
  proposal: RoomProposal;
  observations: FieldObservation[];
  comparison: FieldComparison | null;
  /** New room: the openings it will get, from the scan (estimated). */
  newOpenings: { opening: Opening; featureID: string }[];
  /** Empty when the scan can be applied; else why it stays reference-only. */
  reasons: string[];
}

const codexId = (prefix: string, i: number) => `${prefix}${i + 1}`;
const dims = (r: { width: number; depth: number; height: number }) => ({ width: r.width, depth: r.depth, height: r.height });

/** The design as Codex sees it: the room on screen, with ids it accepts (desktop ids carry '_'). */
function targetFor(p: Project, scan: NormalizedScan, designId: string, revisionID: string, room: Project['room'], openings: Opening[], cabinets: Project['cabinets']) {
  const names: Record<string, string> = {};
  const cabs = cabinets.map((c, i) => { const id = codexId('cabinet-', i); names[id] = c.name || c.id; return { ...structuredClone(c), id }; });
  const ops = openings.map((o, i) => { const id = codexId('opening-', i); names[id] = o.name || o.id; return { ...structuredClone(o), id }; });
  const s = scan.source;
  const target: DesignTarget = {
    project: s.project, location: s.location, issuedRevisionID: s.issuedRevisionID, issuedFingerprint: s.issuedFingerprint,
    design: { id: designId, revisionID, room: structuredClone(room), openings: ops, cabinets: cabs },
  };
  return { target, names };
}

const OPENING_KIND: Record<string, Opening['kind']> = { door: 'door', window: 'window', open: 'open' };

/** Make the preview's inputs. Throws (with Codex's or the guard's reason) when the scan can't be read at all. */
export function prepareApplication(ws: ExchangeWorkspace, p: Project, given: { kind: ApplyKind; location: Location; rev: ScanRevision; align: AlignChoice; roomName?: string }): ApplySetup {
  // The bare registry tuple (a bound place also carries names and when it was bound)
  const a = { ...given, location: { propertyID: given.location.propertyID, floorID: given.location.floorID, roomID: given.location.roomID } };
  const scan = loadScan(ws, a.rev);
  const al = alignmentFor(scan, a.align);
  const alignment = { id: al.id, scanRevisionID: al.scanRevisionID, matrix: al.matrix, text: al.text };
  const observations = fieldReadings(ws, a.location, a.rev.issuedRevisionID).filter((o) => sameLocation((o.scope as { location: Location }).location, a.location));
  const reasons: string[] = [];
  if (a.align.mode !== 'fit') reasons.push('The scan is shown as captured, not aligned to the room: choose Fitted (and turn it if needed) before applying.');
  let roomId: string | null = null, base: string, roomName: string;
  let room: Project['room'], openings: Opening[], cabinets: Project['cabinets'];
  const newOpenings: ApplySetup['newOpenings'] = [];
  const designId = `design-${digestJSON([p.projectId ?? '', digestJSON(a.location)])}`.slice(0, 71);
  if (a.kind === 'update-room') {
    roomId = activeRoomId(p);
    base = roomStateDigest(p, roomId)!;
    roomName = activeRoomName(p);
    room = p.room; openings = p.openings ?? []; cabinets = p.cabinets;
  } else {
    base = jobRoomsDigest(p);
    roomName = a.roomName?.trim() || ws.locations.find((r) => sameLocation(r.location, a.location))?.roomName || 'Scanned room';
    // First ask Codex for the rectangle and openings with no design in it, then make the new room from them
    const blank = targetFor(p, scan, designId, 'new-room-blank', { width: 1, depth: 1, height: 1 }, [], []);
    const first = proposeRoom(scan, blank.target, alignment);
    if (first.kind !== 'rectangular-preview') {
      reasons.push(...(first.issues.length ? first.issues.map((i) => ISSUE_TEXT[i.code] ?? i.code) : ['The scan isn’t a plain rectangle.']));
      room = { width: 1, depth: 1, height: 1 };
      openings = [];
    } else {
      const est = Object.fromEntries(first.dimensions.map((d) => [d.subject, d.estimate.valueInches])) as Record<Subject, number>;
      room = { width: est.width, depth: est.depth, height: est.height };
      const count: Record<string, number> = {};
      openings = first.openings.map((o) => {
        const kind = OPENING_KIND[o.kind] ?? 'open';
        count[kind] = (count[kind] ?? 0) + 1;
        const opening: Opening = { id: uid('open'), name: `${kind === 'open' ? 'Wall opening' : kind === 'door' ? 'Door' : 'Window'} ${count[kind]} (scanned)`, kind, wall: o.wall as Opening['wall'], offset: o.offset, width: o.width, height: o.height, sill: o.sill, trim: { flat: kind === 'open' ? 0 : 3.5 } };
        newOpenings.push({ opening, featureID: o.featureID });
        return opening;
      });
    }
    cabinets = [];
  }
  const revisionID = a.kind === 'update-room' ? base : `new-room-${digestJSON({ base, room, openings: openings.map(({ id: _i, ...o }) => o) })}`;
  const { target, names } = targetFor(p, scan, designId, revisionID, room, openings, cabinets);
  const proposal = proposeRoom(scan, target, alignment);
  if (proposal.kind !== 'rectangular-preview' && !reasons.length) reasons.push(...(proposal.issues.length ? proposal.issues.map((i) => ISSUE_TEXT[i.code] ?? i.code) : ['The scan isn’t a plain rectangle.']));
  let comparison: FieldComparison | null = null;
  try { comparison = compareFieldMeasurements(proposal, observations); } catch (e) { reasons.push((e as Error).message); }
  return { kind: a.kind, location: a.location, roomId, roomName, rev: a.rev, align: a.align, alignment, generation: ws.generation, base, scan, target, names, proposal, observations, comparison, newOpenings, reasons: [...new Set(reasons)] };
}

/** Default decisions: keep the design's value everywhere (for a new room, the scan's estimate). Nothing is chosen for the person. */
export function defaultChoices(): MeasurementChoice[] {
  return SUBJECTS.map((subject) => ({ subject, action: 'keep-design' as const }));
}

const inputOf = (s: ApplySetup, choices: MeasurementChoice[]) => ({
  reviewedProposal: s.proposal, scan: s.scan, target: s.target, alignment: { id: s.alignment.id, scanRevisionID: s.alignment.scanRevisionID, matrix: s.alignment.matrix },
  observations: s.observations, choices: { comparisonSHA256: s.comparison?.comparisonSHA256 ?? '', entries: choices } as Choices,
});

export interface PreviewRow { subject: Subject; before: number | null; estimate: number; after: number; action: MeasurementChoice['action']; reading?: string }
export interface Affected { code: string; text: string; blocking: boolean }
export interface ApplyPreview {
  action: RoomAction | null;
  /** Codex's refusal of the decisions as they stand (a missing reason, a reading that isn't verified, …). */
  error: string | null;
  rows: PreviewRow[];
  walls: { wall: 'back' | 'front' | 'left' | 'right'; before: number | null; after: number }[];
  openings: { name: string; status: string }[];
  affected: Affected[];
  /** Whether Apply can go ahead (Codex: a change and no conflicts; plus the scan being representable). */
  ready: boolean;
}

const CONFLICT_TEXT: Record<string, (c: Conflict, n: (id?: string) => string) => string> = {
  'cabinet-would-move': (c, n) => `${n(c.cabinetID)} would move with its wall. Cabinets are never moved for you: keep the design’s size for that wall, or move the cabinet first.`,
  'cabinet-outside-room': (c, n) => `${n(c.cabinetID)} would stand outside the room.`,
  'cabinet-collision': (c, n) => `${(c.cabinetIDs ?? []).map(n).join(' and ')} would overlap.`,
  'cabinet-opening-collision': (c, n) => `${n(c.cabinetID)} would cover ${n(c.openingID)}.`,
  'opening-outside-room': (c, n) => `${n(c.openingID)} would run past the end of its wall or above the ceiling.`,
  'existing-sloped-room': () => 'The room has a sloped ceiling: its walls can’t be resized from a scan yet (reference only).',
};

const issueTexts = (p: Pick<Project, 'room' | 'cabinets' | 'settings' | 'openings'> & Project) => new Set([...findIssues(p.room, p.cabinets, p.settings), ...openingIssues(p), ...doorSwingIssues(p)].map((i) => i.message));

/** The before-and-after for the decisions as they stand, with Codex's action when it accepts them. */
export function previewApplication(s: ApplySetup, p: Project, choices: MeasurementChoice[]): ApplyPreview {
  const n = (id?: string) => (id ? s.names[id] ?? id : 'something');
  let action: RoomAction | null = null, error: string | null = null;
  if (!s.reasons.length) {
    try { action = planRoomApplication(inputOf(s, choices)); } catch (e) { error = (e as Error).message; }
  }
  const before = s.kind === 'update-room' ? dims(p.room) : null;
  const after = action ? dims(action.next) : dims(s.target.design.room);
  const rows: PreviewRow[] = SUBJECTS.map((subject) => {
    const d = s.proposal.dimensions.find((x) => x.subject === subject);
    const c = choices.find((x) => x.subject === subject);
    const r = action?.dimensions.find((x) => x.subject === subject);
    const reading = r?.observation ? `${r.observation.value} ${r.observation.unit}, ${r.observation.instrument}, verified by ${r.observation.observer}` : undefined;
    return { subject, before: before ? before[subject] : null, estimate: d?.estimate.valueInches ?? NaN, after: after[subject], action: c?.action ?? 'keep-design', reading };
  });
  const walls = ([['back', 'width'], ['front', 'width'], ['left', 'depth'], ['right', 'depth']] as const).map(([wall, k]) => ({ wall, before: before ? before[k] : null, after: after[k] }));
  const blocking = (action?.conflicts ?? []).map((c) => ({ code: c.code, text: (CONFLICT_TEXT[c.code] ?? (() => c.code))(c, n), blocking: true }));
  // The desktop's own checks (clearances, door swings, openings) that the change would newly raise: shown, for the person to weigh
  let warnings: Affected[] = [];
  if (action && s.kind === 'update-room') {
    const was = issueTexts(p);
    const next = { ...p, room: { ...p.room, ...dims(action.next) } } as Project;
    warnings = [...issueTexts(next)].filter((m) => !was.has(m)).map((text) => ({ code: 'design-check', text, blocking: false }));
  }
  const openings = s.kind === 'update-room'
    ? [
      ...(p.openings ?? []).map((o, i) => ({ name: o.name, status: (action?.conflicts ?? []).some((c) => c.openingID === codexId('opening-', i)) ? 'would fall outside the room' : 'kept where it is (same wall, same offset)' })),
      ...s.proposal.openings.map((o) => ({ name: `Scanned ${o.kind} on the ${o.wall} wall`, status: 'shown for reference; not added to an existing room' })),
    ]
    : s.newOpenings.map(({ opening }) => ({ name: opening.name, status: `created on the ${opening.wall} wall at ${opening.offset.toFixed(2)}″, ${opening.width.toFixed(2)}″ wide (estimated)` }));
  const representable = !s.reasons.length;
  const changes = s.kind === 'new-room' || !!action?.changed;
  const ready = representable && !!action && !error && changes && !action.conflicts.length;
  return { action, error, rows, walls, openings, affected: [...blocking, ...warnings], ready };
}

/** Apply the reviewed action to the job as it is now: one new project (one undo step), or why not. */
/** A scanned room's properties a scan can't capture: trim, finishes, floor, ceiling treatment and lighting. */
const ASSUMED_ROOM_KEYS: (typeof ROOM_KEYS)[number][] = ['roomTrim', 'wallFinishes', 'floor', 'ceiling', 'lights'];

export function commitApplication(ws: ExchangeWorkspace, p: Project, s: ApplySetup, reviewed: RoomAction, choices: MeasurementChoice[], opts: { savesBlocked?: boolean; at?: string } = {}): { project: Project; record: ScanApplication } | { errors: string[] } {
  const errors = guardApplication({ project: p, ws, location: s.location, roomId: s.roomId, base: s.base, generation: s.generation, actionSHA256: reviewed.actionSHA256, savesBlocked: opts.savesBlocked });
  if (s.reasons.length) errors.push(...s.reasons);
  if (errors.length) return { errors };
  const at = opts.at ?? new Date().toISOString();
  // Codex recomputes the whole action from these inputs and refuses any difference from the reviewed one
  let applied: { room: Project['room']; receipt?: Receipt };
  try {
    if (s.kind === 'new-room' && !reviewed.changed) {
      if (reviewed.conflicts.length) return { errors: ['Resolve the conflicts first.'] };
      const fresh = planRoomApplication(inputOf(s, choices));
      if (fresh.actionSHA256 !== reviewed.actionSHA256) return { errors: ['Room application changed since review'] };
      applied = { room: structuredClone(fresh.next) };
    } else {
      const r = applyRoomApplication(reviewed, inputOf(s, choices));
      // The receipt must undo it exactly (Codex's own undo, checked before anything is changed here)
      const back = undoRoomApplication(r.design, r.receipt);
      if (digestJSON(back.room) !== digestJSON(s.target.design.room)) return { errors: ['The application’s undo receipt doesn’t restore the room exactly; nothing was changed.'] };
      applied = { room: r.design.room as Project['room'], receipt: r.receipt };
    }
  } catch (e) { return { errors: [(e as Error).message] }; }
  const decisions: AppliedDimension[] = reviewed.dimensions.map((d) => ({ subject: d.subject, action: d.action, valueInches: d.valueInches, reason: d.reason, ...(d.observation ? { observationID: d.observation.id } : {}) }));
  let next: Project;
  let roomId: string;
  if (s.kind === 'update-room') {
    roomId = s.roomId!;
    next = { ...p, room: { ...p.room, ...dims(applied.room) } };
  } else {
    // The room on screen keeps a permanent id (never the placeholder) before another is added
    const base = p.roomId ? p : { ...p, roomId: activeRoomId(p) === PLACEHOLDER_ROOM ? uid('room') : activeRoomId(p) };
    const added = addRoom(base, s.roomName, { width: applied.room.width, depth: applied.room.depth, height: applied.room.height });
    roomId = activeRoomId(added);
    // Each opening says which of its properties are scan estimates and which were assumed (CS-660)
    const appId = `scan-apply-${reviewed.actionSHA256.slice(0, 16)}`;
    const withOpenings = { ...added, openings: s.newOpenings.map(({ opening, featureID }) => ({ ...opening, provenance: scannedOpening(opening.kind, appId, featureID) })) };
    const listed = ws.locations.find((r) => sameLocation(r.location, s.location))!;
    const bound = bindRoom(withOpenings, roomId, registryOf(ws), listed, at);
    if ('error' in bound) return { errors: [bound.error] };
    next = bound.project;
  }
  const record: ScanApplication = {
    version: 1, id: `scan-apply-${reviewed.actionSHA256.slice(0, 16)}`, kind: s.kind, roomId, at, location: { ...s.location },
    source: { returnFile: s.rev.returnFile, scanID: s.rev.scanID, scanRevisionID: s.rev.revisionID, jsonSHA256: s.scan.source.jsonSHA256, issuedRevisionID: s.scan.source.issuedRevisionID, issuedFingerprint: s.scan.source.issuedFingerprint, captureSpace: s.scan.source.captureSpace ?? undefined },
    alignment: { id: s.alignment.id, mode: s.align.mode, quarter: s.align.quarter, matrix: [...s.alignment.matrix] },
    proposalSHA256: s.proposal.proposalSHA256, comparisonSHA256: s.comparison?.comparisonSHA256 ?? '', actionSHA256: reviewed.actionSHA256,
    ...(applied.receipt ? { receiptSHA256: applied.receipt.receiptSHA256 } : {}),
    estimates: s.proposal.dimensions.map((d) => ({ subject: d.subject, valueMeters: d.estimate.valueMeters, valueInches: d.estimate.valueInches, standing: 'estimated' as const })),
    observations: structuredClone(s.comparison?.rows.flatMap((r) => r.field) ?? []),
    decisions,
    // Where each of the room's dimensions now stands: the design's own, an exact field-verified reading, or the scan's estimate
    standing: Object.fromEntries(decisions.map((d) => [d.subject, d.action === 'use-verified' ? 'field-verified' : s.kind === 'new-room' ? 'estimated' : 'design'])) as ScanApplication['standing'],
    ...(s.kind === 'new-room' ? {
      openings: s.newOpenings.map(({ opening, featureID }) => ({ openingId: opening.id, featureID, standing: 'estimated' as const, fields: scannedOpening(opening.kind, '', featureID).fields })),
      // The new room's other properties weren't in the scan: Cabinet Studio's defaults, assumed
      // (set or not: an unset one is the default look, which is just as much an assumption)
      assumed: ASSUMED_ROOM_KEYS.filter((k) => ROOM_KEYS.includes(k)),
    } : {}),
    before: { room: s.kind === 'update-room' ? dims(p.room) : null, state: s.base },
    after: { room: dims(applied.room), state: '' },
  };
  record.after.state = roomStateDigest(next, roomId) ?? '';
  next = { ...next, exchange: { ...next.exchange!, applications: [...(next.exchange?.applications ?? []), record] } };
  return { project: next, record };
}
