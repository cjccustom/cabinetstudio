// Nothing goes to Eagle or Woodworker Express until the deposit is in and the
// measurements the order depends on have been checked on site.
import type { Project, WallId } from './types';
import { extentsOf, wallLength } from './layout';
import { designFingerprint } from './revisions';
import { jobRooms } from './rooms';

/**
 * A difference looked at and left as drawn, with the two numbers it was looked at against. It stops
 * counting once either moves (re-measured, or the design changed) by more than the tolerance.
 * Jobs saved before this kept a plain `true`: that has to be confirmed again against the numbers.
 */
export interface Acceptance { measured: number; design: number; at: number }

export type CheckKind = 'wall' | 'ceiling' | 'door' | 'opening';
export const checkKindName: Record<CheckKind, string> = { wall: 'Wall lengths', ceiling: 'Ceiling height', door: 'Doors and windows', opening: 'Appliance openings' };

export interface ReleaseState {
  depositDate: string;
  depositAmount: number;
  /** Field measurements by check id. */
  measured: Record<string, number>;
  /** Checks that differ from the design but were looked at and left as drawn. */
  accepted: Record<string, boolean | Acceptance>;
  /** How far off each kind of measurement can be before it's flagged, where it isn't the 1/8" standard. */
  tolerances?: Partial<Record<CheckKind, number>>;
  /** An appliance opening that comes in smaller than drawn: flagged past this (unset: the opening tolerance). */
  openingUnder?: number;
  /** Released to production: when, and the design's fingerprint then. A later change to the design shows. */
  released?: { at: number; fingerprint: string; folder?: string; altId?: string; altName?: string; /** The client's approval it was released on. */ approval?: string };
  /** The client's approval of the design taken off the portal (on paper, in person), tied to the revision approved. */
  clientApproval?: ManualApproval;
  /** Every approval recorded here, oldest first: a newer one never erases an older one. */
  clientApprovalHistory?: ManualApproval[];
}

/**
 * An approval taken off the portal. It names the revision (the design's fingerprint) and the document
 * approved: the drawing set version on the client's page when it was recorded (none if no set had been
 * published), and what they signed or looked at, in the owner's words.
 */
export interface ManualApproval { at: number; by: string; how: 'on paper' | 'in person'; fingerprint: string; altName?: string; drawingVersion?: number; document?: string }

export const emptyRelease: ReleaseState = { depositDate: '', depositAmount: 0, measured: {}, accepted: {} };
export const releaseOf = (p: Project): ReleaseState => ({ ...emptyRelease, ...p.release });

/** A measurement taken off the design that decides door, front and box sizes. */
export interface FieldCheck { id: string; label: string; design: number; hint: string; kind: CheckKind; /** On a job with several rooms: the room, and the id the check has within it. */ room?: string; plainId?: string }

const wallName: Record<WallId, string> = { back: 'Back wall', left: 'Left wall', right: 'Right wall', front: 'Front wall' };
/** Smallest gap between base cabinets treated as an appliance opening. */
const OPENING = 12;
/** Differences this small don't change an order: the standard for every kind of check unless set. */
export const TOLERANCE = 0.125;

export function fieldChecks(p: Project): FieldCheck[] {
  const out: FieldCheck[] = [];
  const walls = (['back', 'left', 'right', 'front'] as WallId[]).filter((w) => p.cabinets.some((c) => c.wall === w) || (p.panels ?? []).some((x) => x.wall === w));
  for (const w of walls) {
    out.push({ id: `wall:${w}`, label: `${wallName[w]} length`, design: wallLength(p.room, w), hint: 'Corner to corner at counter height', kind: 'wall' });
  }
  if (p.cabinets.some((c) => c.elevation + c.height > 60)) {
    out.push({ id: 'ceiling', label: 'Ceiling height', design: p.room.height, hint: 'Lowest point over the wall and tall cabinets', kind: 'ceiling' });
  }
  // Doors and windows on a wall with cabinets: where they sit decides what fits beside them
  for (const o of p.openings ?? []) {
    if (!p.cabinets.some((c) => c.wall === o.wall)) continue;
    out.push({ id: `door:${o.id}:at`, label: `${wallName[o.wall]} corner to ${o.name}`, design: o.offset, hint: 'Left corner to the edge of the opening (jamb), not the casing', kind: 'door' });
    out.push({ id: `door:${o.id}:w`, label: `${o.name} width`, design: o.width, hint: 'Jamb to jamb', kind: 'door' });
    if (o.kind === 'window') out.push({ id: `door:${o.id}:sill`, label: `${o.name} sill height`, design: o.sill, hint: 'Floor to the top of the sill', kind: 'door' });
  }
  // Appliance openings between base cabinets, wall ends included
  for (const w of walls) {
    const runs = p.cabinets
      .filter((c) => c.wall === w && c.elevation < 24)
      .map((c) => {
        const e = extentsOf(p.room, p.cabinets, c, p.settings);
        return { id: c.id, name: c.name, l: c.offset - e.left, r: c.offset + c.width + e.right };
      })
      .sort((a, b) => a.l - b.l);
    if (!runs.length) continue;
    const ends = [{ id: 'start', name: 'wall', l: 0, r: 0 }, ...runs, { id: 'end', name: 'wall', l: wallLength(p.room, w), r: 0 }];
    for (let i = 0; i < ends.length - 1; i++) {
      const a = ends[i], b = ends[i + 1];
      const gap = b.l - (i === 0 ? 0 : a.r);
      const atWall = a.name === 'wall' || b.name === 'wall';
      // Long bare wall at the end of a run is just open wall, not an appliance space
      if (gap < OPENING || (atWall && gap > 48)) continue;
      const between = a.name === 'wall' ? `wall and ${b.name}` : b.name === 'wall' ? `${a.name} and wall` : `${a.name} and ${b.name}`;
      out.push({ id: `open:${w}:${a.id}:${b.id}`, label: `Opening between ${between}`, design: Math.round(gap * 16) / 16, hint: `${wallName[w]}: range, dishwasher or fridge space`, kind: 'opening' });
    }
  }
  return out;
}

/**
 * The field checks for the whole job: every room's. A one-room job's ids are as they always were; with
 * several rooms each id starts with its room's id (two rooms both have a back wall) and each label with
 * the room's name.
 */
export function jobFieldChecks(p: Project): FieldCheck[] {
  const rooms = jobRooms(p);
  if (rooms.length < 2) return fieldChecks(p);
  return rooms.flatMap((r) => fieldChecks(r.project).map((c) => ({ ...c, id: `${r.id}|${c.id}`, label: `${r.name}: ${c.label}`, room: r.id, plainId: c.id })));
}

/**
 * Measurements and OKs taken before checks were split by room (saved under the plain id) carry over only
 * where that plain id belongs to just one room; a back wall measured when two rooms both have one has
 * to be measured again for each.
 */
function withLegacy(r: ReleaseState, checks: FieldCheck[]): ReleaseState {
  const counts = new Map<string, number>();
  for (const c of checks) if (c.plainId) counts.set(c.plainId, (counts.get(c.plainId) ?? 0) + 1);
  // A plain id was saved while the job had one room: the job's first room ('room-1', the id a one-room job has).
  // It never carries to a room added later, such as one created from a site scan (CS-660): another room's tape
  // reading must not stand in for a scanned room's estimate just because the wall has the same name.
  const original = checks.some((c) => c.room === 'room-1') ? 'room-1' : checks.find((c) => c.room)?.room;
  const measured = { ...r.measured }, accepted = { ...r.accepted };
  for (const c of checks) {
    if (!c.plainId || counts.get(c.plainId) !== 1 || c.room !== original) continue;
    if (measured[c.id] == null && r.measured[c.plainId] != null) measured[c.id] = r.measured[c.plainId];
    if (accepted[c.id] == null && r.accepted[c.plainId] != null) accepted[c.id] = r.accepted[c.plainId];
  }
  return { ...r, measured, accepted };
}

export type CheckStatus = 'open' | 'ok' | 'off' | 'accepted';

/** The tolerance for a check: its kind's, else the 1/8" standard. An opening smaller than drawn can have its own. */
export function toleranceFor(c: Pick<FieldCheck, 'kind'>, r: ReleaseState, under = false): number {
  const t = r.tolerances?.[c.kind] ?? TOLERANCE;
  return under && c.kind === 'opening' ? r.openingUnder ?? t : t;
}

export function checkStatus(c: FieldCheck, r: ReleaseState): CheckStatus {
  const m = r.measured[c.id];
  if (m == null) return 'open';
  const tol = toleranceFor(c, r, m < c.design);
  if (Math.abs(m - c.design) <= tol + 1e-9) return 'ok';
  const a = r.accepted[c.id];
  // An OK saved before OKs kept the numbers they were given against can't tell whether anything moved
  // since: it has to be confirmed again (one tick), and from then on it's tied to the numbers.
  if (a === true) return 'off';
  // Accepted against these numbers: still good only while neither has moved past the tolerance
  if (a && Math.abs(a.measured - m) <= tol + 1e-9 && Math.abs(a.design - c.design) <= tol + 1e-9) return 'accepted';
  return 'off';
}

/** Accepted once, then the measurement or the design moved: it has to be looked at again. */
export const acceptanceLapsed = (c: FieldCheck, r: ReleaseState) => { const a = r.accepted[c.id]; return !!a && checkStatus(c, r) === 'off'; };

/** The deposit the job calls for: what they signed for on the portal, else the contract's first payment. */
export function expectedDeposit(p: Project): number | null {
  const signed = p.portal?.status?.signed;
  if (signed && signed.deposit != null && signed.deposit > 0) return signed.deposit;
  const first = p.contract?.schedule?.[0];
  return first && first.amount > 0 ? first.amount : null;
}

/** The deposit as received: paid on the portal, recorded on the contract, or entered here. */
export function depositReceived(p: Project): { amount: number; on: string; from: 'portal' | 'contract' | 'entered' } | null {
  const inv = (p.portal?.status?.invoices ?? []).find((i) => i.kind === 'deposit' && i.paid);
  if (inv) return { amount: inv.amount, on: '', from: 'portal' };
  const first = p.contract?.schedule?.[0];
  if (first?.received) return { amount: first.amount, on: first.received.on, from: 'contract' };
  const r = releaseOf(p);
  return r.depositDate ? { amount: r.depositAmount, on: r.depositDate, from: 'entered' } : null;
}

export interface DepositState { ok: boolean; expected: number | null; received: ReturnType<typeof depositReceived>; problem: string }

/** Whether the deposit is in: a date alone isn't enough, the amount has to cover what the job calls for. */
export function depositState(p: Project): DepositState {
  const expected = expectedDeposit(p);
  const received = depositReceived(p);
  const money = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;
  let problem = '';
  if (!received) problem = 'deposit';
  else if (!(received.amount > 0)) problem = 'the deposit amount';
  else if (expected != null && received.amount < expected - 0.5) problem = `the rest of the deposit (${money(received.amount)} of ${money(expected)} in)`;
  return { ok: !problem, expected, received, problem };
}

/**
 * The client's approval of the design being released. Once drawings have gone to the client's page, the
 * design can't be released until they've approved the drawing set that's on the page now, made from this
 * exact revision (on the page, or on paper or in person as recorded here). An approval of an earlier
 * revision doesn't count, and nor does one of an earlier drawing set: publishing a new set needs a new
 * approval, even when the design is unchanged, because the client hasn't seen what's now on their page.
 * An approval recorded here before any set was published stands until one is.
 */
export function drawingApproval(p: Project): { needed: boolean; ok: boolean; by?: string; problem: string } {
  const st = p.portal?.status;
  const fp = designFingerprint(p);
  const manual = releaseOf(p).clientApproval;
  const current = st?.drawings?.version;
  const onPage = (st?.drawing_approvals ?? []).filter((a) => a.fingerprint === fp && (current === undefined || a.version === current)).sort((a, b) => b.at - a.at)[0];
  if (onPage) return { needed: true, ok: true, by: `drawing set version ${onPage.version}, approved by ${onPage.name} on the client’s page`, problem: '' };
  const doc = (m: ManualApproval) => `${m.drawingVersion !== undefined ? `drawing set version ${m.drawingVersion}` : 'no drawing set on the client’s page'}${m.document ? `, ${m.document}` : ''}`;
  if (manual?.fingerprint === fp && manual.drawingVersion === current) return { needed: true, ok: true, by: `approved ${manual.how} by ${manual.by} (${doc(manual)})`, problem: '' };
  if (!st?.drawings) return { needed: false, ok: true, problem: '' };
  const earlier = [...(st.drawing_approvals ?? [])].sort((a, b) => b.at - a.at)[0];
  if (earlier?.fingerprint === fp || manual?.fingerprint === fp) return { needed: true, ok: false, problem: `the client’s approval of drawing set version ${current} (they approved ${earlier?.fingerprint === fp ? `version ${earlier.version}` : `${manual!.how}, ${doc(manual!)}`}; a newer set has been published since)` };
  return { needed: true, ok: false, problem: earlier ? `the client’s approval of this revision (they approved drawing set version ${earlier.version}, made from an earlier one)` : `the client’s approval of the drawings (version ${current} is on their page)` };
}

/**
 * Record an approval taken off the portal: tied to this revision and to the drawing set on the client's
 * page now (if any), and added to the history, so a later one never erases it.
 */
export function recordClientApproval(p: Project, a: { at: number; by: string; how: ManualApproval['how']; document?: string }): Project {
  const v = p.portal?.status?.drawings?.version;
  const m: ManualApproval = { at: a.at, by: a.by.trim(), how: a.how, fingerprint: designFingerprint(p), ...(p.alts?.length ? { altName: p.altName } : {}), ...(v !== undefined ? { drawingVersion: v } : {}), ...(a.document?.trim() ? { document: a.document.trim() } : {}) };
  const r = releaseOf(p);
  return { ...p, release: { ...r, clientApproval: m, clientApprovalHistory: [...(r.clientApprovalHistory ?? (r.clientApproval ? [r.clientApproval] : [])), m] } };
}

/** Released, then the design changed: what was released no longer matches what's drawn. */
export const releasedChanged = (p: Project) => { const rel = releaseOf(p).released; return !!rel && rel.fingerprint !== designFingerprint(p); };

export interface ReleaseResult { ready: boolean; deposit: boolean; depositInfo: DepositState; checks: (FieldCheck & { status: CheckStatus; measured?: number; lapsed: boolean; /** An OK from before OKs kept their numbers: tick it again to confirm. */ legacy: boolean })[]; waiting: string[] }

/** Ready to order: deposit covered, every measurement taken and matching (or accepted), and nothing in the design that blocks. */
export function releaseStatus(p: Project, blocks = 0): ReleaseResult {
  const all = jobFieldChecks(p);
  const r = withLegacy(releaseOf(p), all);
  const checks = all.map((c) => ({ ...c, status: checkStatus(c, r), measured: r.measured[c.id], lapsed: acceptanceLapsed(c, r), legacy: r.accepted[c.id] === true && checkStatus(c, r) === 'off' }));
  const depositInfo = depositState(p);
  const deposit = depositInfo.ok;
  const open = checks.filter((c) => c.status === 'open').length;
  const off = checks.filter((c) => c.status === 'off').length;
  const waiting = [
    ...(deposit ? [] : [depositInfo.problem]),
    ...(open ? [`${open} measurement${open > 1 ? 's' : ''} to take`] : []),
    ...(off ? [`${off} measurement${off > 1 ? 's' : ''} that don’t match the design`] : []),
    ...(blocks ? [`${blocks} design problem${blocks > 1 ? 's' : ''} that block ordering`] : []),
    ...(drawingApproval(p).ok ? [] : [drawingApproval(p).problem]),
    ...(releasedChanged(p) ? [p.alts?.length && r.released?.altId && r.released.altId !== (p.altId ?? 'alt-1') ? `the released alternative (${r.released.altName ?? 'another'}), which isn’t the one on screen` : 'releasing again (the design changed after it was released)'] : []),
  ];
  return { ready: !waiting.length, deposit, depositInfo, checks, waiting };
}
