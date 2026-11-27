// Nothing goes to Eagle or Woodworker Express until the deposit is in and the
// measurements the order depends on have been checked on site.
import type { Project, WallId } from './types';
import { extentsOf, wallLength } from './layout';
import { designFingerprint } from './revisions';

/**
 * A difference looked at and left as drawn, with the two numbers it was looked at against. It stops
 * counting once either moves (re-measured, or the design changed) by more than the tolerance.
 * Jobs saved before this kept a plain `true`, which still counts.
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
  released?: { at: number; fingerprint: string; folder?: string };
}

export const emptyRelease: ReleaseState = { depositDate: '', depositAmount: 0, measured: {}, accepted: {} };
export const releaseOf = (p: Project): ReleaseState => ({ ...emptyRelease, ...p.release });

/** A measurement taken off the design that decides door, front and box sizes. */
export interface FieldCheck { id: string; label: string; design: number; hint: string; kind: CheckKind }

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
  if (a === true) return 'accepted';
  // Accepted against these numbers: still good only while neither has moved past the tolerance
  if (a && Math.abs(a.measured - m) <= tol + 1e-9 && Math.abs(a.design - c.design) <= tol + 1e-9) return 'accepted';
  return 'off';
}

/** Accepted once, then the measurement or the design moved: it has to be looked at again. */
export const acceptanceLapsed = (c: FieldCheck, r: ReleaseState) => { const a = r.accepted[c.id]; return !!a && a !== true && checkStatus(c, r) === 'off'; };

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

/** Released, then the design changed: what was released no longer matches what's drawn. */
export const releasedChanged = (p: Project) => { const rel = releaseOf(p).released; return !!rel && rel.fingerprint !== designFingerprint(p); };

export interface ReleaseResult { ready: boolean; deposit: boolean; depositInfo: DepositState; checks: (FieldCheck & { status: CheckStatus; measured?: number; lapsed: boolean })[]; waiting: string[] }

/** Ready to order: deposit covered, every measurement taken and matching (or accepted), and nothing in the design that blocks. */
export function releaseStatus(p: Project, blocks = 0): ReleaseResult {
  const r = releaseOf(p);
  const checks = fieldChecks(p).map((c) => ({ ...c, status: checkStatus(c, r), measured: r.measured[c.id], lapsed: acceptanceLapsed(c, r) }));
  const depositInfo = depositState(p);
  const deposit = depositInfo.ok;
  const open = checks.filter((c) => c.status === 'open').length;
  const off = checks.filter((c) => c.status === 'off').length;
  const waiting = [
    ...(deposit ? [] : [depositInfo.problem]),
    ...(open ? [`${open} measurement${open > 1 ? 's' : ''} to take`] : []),
    ...(off ? [`${off} measurement${off > 1 ? 's' : ''} that don’t match the design`] : []),
    ...(blocks ? [`${blocks} design problem${blocks > 1 ? 's' : ''} that block ordering`] : []),
    ...(releasedChanged(p) ? ['releasing again (the design changed after it was released)'] : []),
  ];
  return { ready: !waiting.length, deposit, depositInfo, checks, waiting };
}
