// House floor plans (CS-678, phase 1): walls at any angle with thickness and a status, openings in
// them, fixtures and room labels. Inches throughout; x to the right, y up the page (the plan's top).
// A wall is its centerline from a to b. Where walls meet, each runs on past its end by half its own
// thickness unless that end is marked open, so corners and tees close without computing joins.

export type Pt = [number, number];
export type WallStatus = 'existing' | 'new' | 'remove';
export type DimSource = 'plan' | 'field' | 'proposed' | 'assumed';

export interface HouseWall {
  id: string;
  a: Pt;
  b: Pt;
  /** Finished thickness, face to face. */
  t: number;
  status: WallStatus;
  /** Ends that stop short (a free end, or the edge of the drawing) instead of running into another wall. */
  openA?: boolean;
  openB?: boolean;
  /** Exterior walls get the heavier line and hatch. */
  exterior?: boolean;
  source?: DimSource;
  note?: string;
}

export type OpeningKind = 'door' | 'double' | 'pocket' | 'bypass' | 'cased' | 'window' | 'glassDoor';

export interface HouseOpening {
  id: string;
  wall: string;
  kind: OpeningKind;
  /** From the wall's a end to the near side of the opening, along the centerline. */
  at: number;
  width: number;
  status: WallStatus;
  /** Which end the hinge is on (from a or from b), and which side the door swings to (left or right of a→b). */
  hinge?: 'a' | 'b';
  swing?: 'left' | 'right';
  /** Door height, for the schedule. */
  height?: number;
  source?: DimSource;
  note?: string;
}

export type FixtureKind = 'toilet' | 'sink' | 'cornerSink' | 'vanity' | 'tub' | 'shower' | 'washer' | 'dryer' | 'shelf' | 'rod' | 'glass';

export interface HouseFixture {
  id: string;
  kind: FixtureKind;
  /** The fixture's back-left corner before rotation, its width (along the back) and depth. */
  at: Pt;
  w: number;
  d: number;
  /** Degrees counter-clockwise; 0 has its back along +x at the bottom, facing up the page. */
  rot?: number;
  status: WallStatus;
  label?: string;
}

export interface HouseRoom { id: string; name: string; at: Pt; status?: WallStatus; note?: string }

export interface HouseDim {
  a: Pt;
  b: Pt;
  /** Paper offset side: positive to the left of a→b. In inches of plan. */
  off: number;
  source?: DimSource;
  text?: string;
  /** Shown only in the plan that shows this status (new: proposed only; remove: existing only). */
  status?: WallStatus;
}

export interface HouseLevel {
  name: string;
  walls: HouseWall[];
  openings: HouseOpening[];
  fixtures: HouseFixture[];
  rooms: HouseRoom[];
  dims: HouseDim[];
  /** Plain notes drawn as text (ceiling lines and the like). */
  notes?: { at: Pt; text: string; size?: number }[];
}

export interface House { name: string; levels: HouseLevel[] }

const sub = (p: Pt, q: Pt): Pt => [p[0] - q[0], p[1] - q[1]];
const add = (p: Pt, q: Pt): Pt => [p[0] + q[0], p[1] + q[1]];
const mul = (p: Pt, k: number): Pt => [p[0] * k, p[1] * k];
export const len = (p: Pt) => Math.hypot(p[0], p[1]);
export const wallLength = (w: HouseWall) => len(sub(w.b, w.a));
/** Unit vector a→b and its left normal. */
export function axes(w: HouseWall): { u: Pt; n: Pt } {
  const d = sub(w.b, w.a), L = len(d) || 1;
  const u: Pt = [d[0] / L, d[1] / L];
  return { u, n: [-u[1], u[0]] };
}
/** The point at distance s along the wall's centerline from a. */
export const along = (w: HouseWall, s: number): Pt => add(w.a, mul(axes(w).u, s));

/**
 * The solid pieces of a wall once its openings are cut out, each as an outline of four points. Ends
 * that meet other walls run on by half the wall's thickness; opening edges and open ends stop square.
 */
export function wallPieces(w: HouseWall, openings: HouseOpening[]): Pt[][] {
  const L = wallLength(w), { u, n } = axes(w), h = w.t / 2;
  const cuts = openings.filter((o) => o.wall === w.id).map((o) => [Math.max(0, o.at), Math.min(L, o.at + o.width)] as [number, number]).sort((p, q) => p[0] - q[0]);
  const spans: [number, number, boolean, boolean][] = [];
  let s = w.openA ? 0 : -h, fromEnd = true;
  for (const [c0, c1] of cuts) {
    if (c0 > s + 1e-6) spans.push([s, c0, fromEnd, false]);
    s = c1; fromEnd = false;
  }
  const e = w.openB ? L : L + h;
  if (e > s + 1e-6) spans.push([s, e, fromEnd, true]);
  return spans.map(([s0, s1]) => {
    const p0 = add(w.a, mul(u, s0)), p1 = add(w.a, mul(u, s1));
    return [add(p0, mul(n, h)), add(p1, mul(n, h)), add(p1, mul(n, -h)), add(p0, mul(n, -h))];
  });
}

/** An opening's two jamb points on the centerline, and the wall's axes. */
export function openingEnds(w: HouseWall, o: HouseOpening): { p0: Pt; p1: Pt; u: Pt; n: Pt } {
  const { u, n } = axes(w);
  return { p0: along(w, o.at), p1: along(w, o.at + o.width), u, n };
}

/** Plan checks: openings that run past their wall, or overlap another opening in the same wall. */
export function houseChecks(level: HouseLevel): string[] {
  const out: string[] = [];
  const walls = new Map(level.walls.map((w) => [w.id, w]));
  for (const o of level.openings) {
    const w = walls.get(o.wall);
    if (!w) { out.push(`${o.id}: no wall ${o.wall}`); continue; }
    if (o.at < -1e-6 || o.at + o.width > wallLength(w) + 1e-6) out.push(`${o.id}: runs past the end of wall ${w.id}`);
  }
  for (const w of level.walls) {
    const os = level.openings.filter((o) => o.wall === w.id).sort((p, q) => p.at - q.at);
    // An opening being removed and a new one in its place never exist together
    const together = (p: HouseOpening, q: HouseOpening) => !((p.status === 'remove' && q.status === 'new') || (p.status === 'new' && q.status === 'remove'));
    for (let i = 0; i < os.length; i++) for (let j = i + 1; j < os.length; j++) if (together(os[i], os[j]) && os[j].at < os[i].at + os[i].width - 1e-6) out.push(`${os[j].id}: overlaps ${os[i].id} in wall ${w.id}`);
  }
  return out;
}

/** Feet and inches to the 1/8", as a plan writes them: 12'-4 1/2". */
export function ftIn(inches: number): string {
  const neg = inches < 0; let v = Math.round(Math.abs(inches) * 8) / 8;
  const ft = Math.floor(v / 12 + 1e-9); v -= ft * 12;
  const whole = Math.floor(v + 1e-9), frac = Math.round((v - whole) * 8);
  const f = frac ? ` ${frac % 2 ? `${frac}/8` : frac % 4 ? `${frac / 2}/4` : '1/2'}` : '';
  return `${neg ? '-' : ''}${ft}'-${whole}${f}"`;
}
