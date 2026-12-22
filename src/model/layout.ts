import type { EndInfo } from './parts';
import { mountShape, profileByNum } from './moldings';
import type { Cabinet, Room, ShopSettings, WallId } from './types';
import { crownFit, kickOf, panelExtents, topThick } from './parts';
import { baseOf, floorStanding, fridgeBelow } from './cabinetBase';
import { fmt } from '../units';
import { cabinetCeiling, slopeFit, SLOPE_CLEAR } from './ceiling';

export const wallNames: Record<WallId, string> = { back: 'Back wall', left: 'Left wall', right: 'Right wall', front: 'Front wall' };
export const wallOrder: WallId[] = ['back', 'left', 'right', 'front'];

export function wallLength(room: Room, wall: WallId): number {
  return wall === 'back' || wall === 'front' ? room.width : room.depth;
}

/**
 * Room coordinates: x = 0..width along the back wall, z = 0 (back wall) .. depth (front), y up.
 * Offsets along a wall are measured from its left end as you stand in the room facing it.
 */
export function wallTransform(room: Room, wall: WallId, offset: number, inset = 0): { pos: [number, number, number]; rotY: number } {
  inset = +inset || 0;
  switch (wall) {
    case 'back': return { pos: [offset, 0, inset], rotY: 0 };
    case 'left': return { pos: [inset, 0, room.depth - offset], rotY: Math.PI / 2 };
    case 'right': return { pos: [room.width - inset, 0, offset], rotY: -Math.PI / 2 };
    case 'front': return { pos: [room.width - offset, 0, room.depth - inset], rotY: Math.PI };
  }
}

/** Room-plan directions (x, z) for a wall: running along it, left to right facing it, and out from it into the room. */
export const wallAxes: Record<WallId, { along: [number, number]; out: [number, number] }> = {
  back: { along: [1, 0], out: [0, 1] },
  front: { along: [-1, 0], out: [0, -1] },
  left: { along: [0, -1], out: [1, 0] },
  right: { along: [0, 1], out: [-1, 0] },
};

/**
 * Move a cabinet by (dx, dz) in the room's plan, whatever wall it hangs off: the part along its wall
 * changes its offset, the part across it how far it stands off the wall.
 */
export function shiftInRoom(c: Cabinet, dx: number, dz: number): Pick<Cabinet, 'offset' | 'wallInset'> {
  const a = wallAxes[c.wall];
  const inset = (c.wallInset ?? 0) + dx * a.out[0] + dz * a.out[1];
  return { offset: c.offset + dx * a.along[0] + dz * a.along[1], wallInset: inset > 1e-6 ? inset : undefined };
}

/**
 * Hang a cabinet off a wall so it faces into the room from it, with the center of its plan at (cx, cz):
 * the offset along the wall and the distance off it that put it there.
 */
export function placeOn(room: Room, c: Cabinet, wall: WallId, cx: number, cz: number): Pick<Cabinet, 'wall' | 'offset' | 'wallInset'> {
  const W = c.width, D = c.depth;
  const r = (v: number) => Math.round(v * 16) / 16;
  const pick = (offset: number, inset: number) => ({ wall, offset: r(offset), wallInset: inset > 1e-6 ? r(inset) : undefined });
  switch (wall) {
    case 'back': return pick(cx - W / 2, cz - D / 2);
    case 'front': return pick(room.width - cx - W / 2, room.depth - cz - D / 2);
    case 'left': return pick(room.depth - cz - W / 2, cx - D / 2);
    case 'right': return pick(cz - W / 2, room.width - cx - D / 2);
  }
}

/** Which way a cabinet hung off each wall faces, in words. */
export const facesFrom: Record<WallId, string> = { back: 'Toward the front of the room', front: 'Toward the back wall', left: 'To the right', right: 'To the left' };

/** Position along a wall for a point on the floor. */
export function alongWall(room: Room, wall: WallId, x: number, z: number): number {
  switch (wall) {
    case 'back': return x;
    case 'left': return room.depth - z;
    case 'right': return z;
    case 'front': return room.width - x;
  }
}

export interface Footprint { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number }

/** Room-space bounding box of the case, face frame and any end panels (doors and counters excluded). */
// W8: every cabinet's end treatment looks at the footprints of all the others, so pricing a job worked out
// n² footprints (2.5 s of a 300-cabinet estimate). A footprint depends only on the room and the cabinet, and
// both are immutable values in the store, so it is kept per (room, cabinet) object and reused; a changed
// cabinet or room is a new object and gets a fresh one.
const footprints = new WeakMap<Room, WeakMap<Cabinet, Footprint>>();
function plainFootprint(room: Room, c: Cabinet): Footprint {
  let byCab = footprints.get(room);
  if (!byCab) footprints.set(room, (byCab = new WeakMap()));
  let f = byCab.get(c);
  if (!f) byCab.set(c, (f = Object.freeze(footprint(room, c))));
  return f;
}

export function footprint(room: Room, c: Cabinet, ext = { left: 0, right: 0 }): Footprint {
  const { pos, rotY } = wallTransform(room, c.wall, c.offset, c.wallInset);
  const cos = Math.round(Math.cos(rotY));
  const sin = Math.round(Math.sin(rotY));
  const l = -ext.left;
  const r = c.width + ext.right;
  const d = c.corner ? Math.max(c.depth, c.corner.width2) : c.depth;
  // A two-sided island's far case sits behind this one, toward the wall
  const z0 = c.island && c.islandSides === 2 ? -c.depth : 0;
  const pts: [number, number][] = [[l, z0], [r, z0], [l, d], [r, d]].map(([lx, lz]) => [
    pos[0] + lx * cos + lz * sin,
    pos[2] - lx * sin + lz * cos,
  ]);
  const xs = pts.map((p) => p[0]);
  const zs = pts.map((p) => p[1]);
  return {
    x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs),
    y0: c.elevation, y1: c.elevation + c.height,
  };
}

const EPS = 0.01;
const overlaps = (a: Footprint, b: Footprint) =>
  a.x0 < b.x1 - EPS && b.x0 < a.x1 - EPS && a.z0 < b.z1 - EPS && b.z0 < a.z1 - EPS && a.y0 < b.y1 - EPS && b.y0 < a.y1 - EPS;

/** echo marks the second half of a pair (B2 overlaps B1) so the summary lists each problem once. */
/**
 * echo marks the second half of a pair. level 'block' marks a layout that can't be built: two cases
 * occupying the same space. It blocks ordering and the release to production; the design has to change.
 */
export interface Issue { cabinetId: string; message: string; echo?: boolean; level?: 'block' }

/** Layout problems worth flagging before anything gets built. */
/** The countertop or wood top just under a raised cabinet on the same wall, and how high its surface is. */
export function topBelow(cabinets: Cabinet[], c: Cabinet, s: ShopSettings): { cab: Cabinet; top: number } | null {
  if (c.elevation < 6 || (c.kind !== 'wall' && c.kind !== 'tall')) return null;
  const under = cabinets
    .filter((o) => o.id !== c.id && o.wall === c.wall && o.kind === 'base' && o.countertop && o.offset < c.offset + c.width - 0.5 && c.offset < o.offset + o.width - 0.5)
    .map((o) => ({ cab: o, top: o.elevation + o.height + topThick(o, s.counterThickness) }))
    .filter((x) => x.top <= c.elevation + 3 && x.top >= c.elevation - 3)
    .sort((a, b) => b.top - a.top);
  return under[0] ?? null;
}

export function findIssues(room: Room, cabinets: Cabinet[], s: ShopSettings): Issue[] {
  const issues: Issue[] = [];
  const exts = cabinets.map((c) => extentsOf(room, cabinets, c, s));
  const fps = cabinets.map((c, i) => footprint(room, c, exts[i]));
  cabinets.forEach((c, i) => {
    const len = wallLength(room, c.wall);
    if (c.offset - exts[i].left < -EPS || c.offset + c.width + exts[i].right > len + EPS) issues.push({ cabinetId: c.id, message: `${c.name} runs past the end of the wall` });
    if (c.corner) {
      const f = fps[i];
      if (f.x0 < -EPS || f.z0 < -EPS || f.x1 > room.width + EPS || f.z1 > room.depth + EPS) issues.push({ cabinetId: c.id, message: `${c.name} runs past the corner wall` });
    }
    // Under a sloped ceiling: the lowest ceiling over its top, front and back
    const k = cabinetCeiling(room, c);
    const sloped = k.low < room.height - EPS;
    const frontCeil = Math.min(k.frontLeft, k.frontRight), backCeil = Math.min(k.backLeft, k.backRight);
    const backTop = c.elevation + (c.slopeTop ? Math.min(c.height, c.slopeTop.back) : c.height);
    if (c.elevation + c.height > room.height + EPS) issues.push({ cabinetId: c.id, message: `${c.name} is taller than the ceiling (top ${fmt(c.elevation + c.height)}, ceiling ${fmt(room.height)})` });
    else if (sloped && (c.elevation + c.height > frontCeil + EPS || backTop > backCeil + EPS || (!c.slopeTop && c.elevation + c.height > k.low + EPS))) {
      const fit = slopeFit(room, c)!;
      issues.push({ cabinetId: c.id, message: `${c.name} runs into the sloped ceiling: the ceiling over it is ${fmt(k.low)} at its lowest (${fmt(backCeil)} at the back, ${fmt(frontCeil)} at the front), its top is at ${fmt(c.elevation + c.height)}. ${fit.across ? `Make it ${fmt(Math.floor((k.low - c.elevation - SLOPE_CLEAR) * 8) / 8)} tall, or split it where the ceiling steps.` : `Make it ${fmt(Math.floor((k.low - c.elevation - SLOPE_CLEAR) * 8) / 8)} tall, or cut its top to the slope (${fmt(fit.back)} at the back, ${fmt(fit.front)} at the front).`}` });
    } else if (sloped && c.crown && c.kind !== 'base') {
      // Crown under a sloped ceiling is fine while it stays below where the slope starts; it only can't follow the slope up into it
      const cf = crownFit(c, s, k.low);
      if (cf && cf.over > EPS) issues.push({ cabinetId: c.id, message: `${c.name}'s crown runs into the sloped ceiling: its top is at ${fmt(cf.top)} and the ceiling over the cabinet comes down to ${fmt(k.low)}. Crown can't follow the slope: lower the cabinet ${fmt(cf.over)}, pick a smaller crown, or take it off.` });
    } else {
      const cf = crownFit(c, s, k.low);
      if (cf && cf.over > EPS) issues.push({ cabinetId: c.id, message: `${c.name}'s crown is ${fmt(cf.over)} too tall: case top at ${fmt(cf.caseTop)}, crown drop ${fmt(cf.drop)} puts its top at ${fmt(cf.top)}, ceiling ${fmt(k.low)}. Shorten the cabinet ${fmt(cf.over)} or pick a crown with a drop under ${fmt(Math.max(0, cf.drop - cf.over))}.` });
    }
    // An upper or bookcase meant to sit on the top below it, but hovering just above it (or into it)
    const below = topBelow(cabinets, c, s);
    if (below) {
      const gap = c.elevation - below.top;
      if (gap > 1 / 32 && gap <= 3) issues.push({ cabinetId: c.id, message: `${c.name} is ${fmt(gap)} above the top of ${below.cab.name} (top surface at ${fmt(below.top)}). To sit it on the top, set it ${fmt(below.top)} off the floor.` });
      else if (gap < -1 / 32 && c.elevation > below.cab.elevation + below.cab.height - 0.01) issues.push({ cabinetId: c.id, message: `${c.name} runs ${fmt(-gap)} into the top of ${below.cab.name} (top surface at ${fmt(below.top)}).` });
    }
    for (let j = i + 1; j < cabinets.length; j++) {
      if (!overlaps(fps[i], fps[j])) continue;
      // The cases themselves in the same space: impossible to build, so it blocks. Only their end trim
      // (a scribe, filler or end panel) reaching into a neighbor: maybe intended, so it's said for review.
      if (overlaps(footprint(room, c), footprint(room, cabinets[j]))) issues.push({ cabinetId: c.id, message: `${c.name} collides with ${cabinets[j].name}: the two cases occupy the same space. Move or resize one; this can't be built as drawn.`, level: 'block' }, { cabinetId: cabinets[j].id, message: `${cabinets[j].name} collides with ${c.name}`, echo: true, level: 'block' });
      else issues.push({ cabinetId: c.id, message: `${c.name}'s end trim (scribe, filler or end panel) runs into ${cabinets[j].name}: check it's intended` }, { cabinetId: cabinets[j].id, message: `${cabinets[j].name} meets ${c.name}'s end trim`, echo: true });
    }
  });
  return issues;
}

/**
 * First open spot on a wall for a new cabinet. Counts cabinets on this wall plus any on the
 * neighbouring walls that reach into the strip of floor the new cabinet would sit on (corners).
 */
export function nextFreeOffset(room: Room, cabinets: Cabinet[], wall: WallId, width: number, y0: number, y1: number, depth = 24): number {
  const len = wallLength(room, wall);
  const band = (f: Footprint): [number, number] | null => {
    // Distance from this wall, and position along it, for the footprint's corners
    const pts = [[f.x0, f.z0], [f.x1, f.z0], [f.x0, f.z1], [f.x1, f.z1]];
    const off = pts.map(([x, z]) => (wall === 'back' ? z : wall === 'front' ? room.depth - z : wall === 'left' ? x : room.width - x));
    if (Math.min(...off) >= depth - EPS) return null;
    const along = pts.map(([x, z]) => alongWall(room, wall, x, z));
    return [Math.min(...along), Math.max(...along)];
  };
  const taken = cabinets
    .filter((c) => c.elevation < y1 && y0 < c.elevation + c.height)
    .map((c) => (c.wall === wall ? ([c.offset, c.offset + c.width] as [number, number]) : band(footprint(room, c))))
    .filter((x): x is [number, number] => !!x)
    .sort((a, b) => a[0] - b[0]);
  let x = 0;
  for (const [a, b] of taken) {
    if (a - x >= width - EPS) return x;
    x = Math.max(x, b);
  }
  return x + width <= len + EPS ? x : Math.max(0, len - width);
}

/** End panel extents for a cabinet as it sits in the layout. */
export function extentsOf(room: Room, cabinets: Cabinet[], c: Cabinet, s: ShopSettings) {
  return panelExtents(c, s, resolveEnds(room, cabinets, c));
}

/** Snap a dragged cabinet's left edge to wall ends and neighbouring cabinet edges, end panels included. */
export function snapOffset(room: Room, cabinets: Cabinet[], moving: Cabinet, raw: number, s: ShopSettings, tol = 1.5): number {
  const len = wallLength(room, moving.wall);
  const edges = [0, len];
  for (const c of cabinets) {
    if (c.id === moving.id || c.wall !== moving.wall) continue;
    const e = extentsOf(room, cabinets, c, s);
    edges.push(c.offset - e.left, c.offset + c.width + e.right);
  }
  const own = extentsOf(room, cabinets, { ...moving, offset: raw }, s);
  let best = Math.round(raw * 16) / 16;
  let bestD = tol;
  for (const e of edges) {
    for (const cand of [e + own.left, e - moving.width - own.right]) {
      const d = Math.abs(raw - cand);
      if (d < bestD) { bestD = d; best = cand; }
    }
  }
  return best;
}

/** Room coordinates of a point given in a cabinet's own coordinates. */
function toRoom(room: Room, c: Cabinet, lx: number, lz: number): [number, number] {
  const { pos, rotY } = wallTransform(room, c.wall, c.offset, c.wallInset);
  const cos = Math.round(Math.cos(rotY));
  const sin = Math.round(Math.sin(rotY));
  return [pos[0] + lx * cos + lz * sin, pos[2] - lx * sin + lz * cos];
}

/**
 * Which case sides show. Looks just past each end: if that point is past a wall or inside
 * another cabinet (on any wall, so corners count), the side is hidden; otherwise it's a
 * finished end, unless the cabinet says otherwise.
 */
/** The wall that meets each wall at its left and right ends, facing it from inside the room. */
export const nextWall: Record<WallId, { left: WallId; right: WallId }> = {
  back: { left: 'left', right: 'right' }, right: { left: 'back', right: 'front' },
  front: { left: 'right', right: 'left' }, left: { left: 'front', right: 'back' },
};

/** A case set off a room wall by a little (scribed fillet or filler): how far, when it's under 3" and nothing stands between. */
export function wallGapOf(room: Room, cabinets: Cabinet[], c: Cabinet, side: 'left' | 'right'): number | undefined {
  if (c.corner) return undefined;
  const L = wallLength(room, c.wall);
  const d = side === 'left' ? c.offset : L - (c.offset + c.width);
  if (d < -1 / 16 || d > 3) return undefined;
  const between = cabinets.some((o) => o.id !== c.id && o.wall === c.wall && o.elevation < c.elevation + c.height && c.elevation < o.elevation + o.height
    && (side === 'left' ? o.offset + o.width <= c.offset + 1 / 16 : o.offset >= c.offset + c.width - 1 / 16));
  return between ? undefined : Math.max(0, d);
}

export function resolveEnds(room: Room, cabinets: Cabinet[], c: Cabinet): EndInfo {
  const probe = 0.0625;
  if (c.kind === 'pilaster') {
    // A side tight to a wall (the probe lands outside the room): the room's base dies into the wall there
    const past = ([x, z]: [number, number]) => x < 0 || z < 0 || x > room.width || z > room.depth;
    // The casework touching each side (its face frame front is its depth): a band moulding's returns die into it
    const besideP = (side: 'left' | 'right') => cabinets.find((o) => o.id !== c.id && o.wall === c.wall && (o.wallInset ?? 0) === (c.wallInset ?? 0)
      && (side === 'left' ? Math.abs(o.offset + o.width - c.offset) <= 0.25 : Math.abs(o.offset - (c.offset + c.width)) <= 0.25)
      && o.elevation < c.elevation + c.height && c.elevation < o.elevation + o.height) ?? null;
    return {
      left: true, right: true, faceAt: (side, y) => neighbourFace(cabinets, c, side, y), baseBeside: (side) => baseBeside(cabinets, c, side), beside: besideP,
      wall: { left: past(toRoom(room, c, -probe, c.depth / 2)), right: past(toRoom(room, c, c.width + probe, c.depth / 2)) },
    };
  }
  const tol = 0.125;
  // A proud pilaster with a wrapped base beside this cabinet: the cap meets its return at an inside corner
  const wrapBeside = (side: 'left' | 'right') => {
    const edge = side === 'left' ? c.offset : c.offset + c.width;
    const pl = cabinets.find((o) => o.kind === 'pilaster' && o.wall === c.wall && (side === 'left' ? Math.abs(o.offset + o.width - edge) <= 0.25 : Math.abs(o.offset - edge) <= 0.25));
    const w = pl?.pilaster?.wrap;
    if (!pl || !w || w.h <= 0) return null;
    return (pl.wallInset ?? 0) + pl.depth > (c.wallInset ?? 0) + c.depth + 0.01 ? w.t : null;
  };
  const others = cabinets
    .filter((o) => o.id !== c.id && o.elevation < c.elevation + c.height && c.elevation < o.elevation + o.height)
    .map((o) => plainFootprint(room, o));
  const covered = ([x, z]: [number, number]) =>
    x < 0 || z < 0 || x > room.width || z > room.depth ||
    others.some((f) => x >= f.x0 - tol && x <= f.x1 + tol && z >= f.z0 - tol && z <= f.z1 + tol);
  const D = c.depth;
  let leftPt: [number, number] = [-probe, D / 2];
  let rightPt: [number, number] = [c.width + probe, D / 2];
  if (c.corner) {
    // An L-corner's ends are the end of the leg on this wall and the end of the leg on the other wall
    const legEnd: [number, number] = [c.corner.side === 'left' ? D / 2 : c.width - D / 2, c.corner.width2 + probe];
    if (c.corner.side === 'left') leftPt = legEnd;
    else rightPt = legEnd;
  }
  // Also check near the front: a deep cabinet beside a shallower one shows the front of its side
  const front = (pt: [number, number]): [number, number] => [pt[0], c.corner ? pt[1] : Math.max(D / 2, D - 1)];
  const autoLeft = !covered(toRoom(room, c, ...leftPt)) || (!c.corner && !covered(toRoom(room, c, ...front(leftPt))));
  const autoRight = !covered(toRoom(room, c, ...rightPt)) || (!c.corner && !covered(toRoom(room, c, ...front(rightPt))));
  const pick = (mode: Cabinet['leftEnd'], auto: boolean) => (mode === 'exposed' ? true : mode === 'hidden' ? false : auto);
  // The cabinet on the next wall that meets this one in the room's corner (uppers to uppers, talls to talls)
  const corner = (side: 'left' | 'right') => {
    const next = nextWall[c.wall][side];
    const L = wallLength(room, c.wall), Ln = wallLength(room, next);
    const inC = (c.wallInset ?? 0) + c.depth + 8;
    const atCorner = side === 'right' ? c.offset + c.width >= L - 30 : c.offset <= 30;
    if (!atCorner) return null;
    const other = cabinets.find((o) => o.id !== c.id && o.wall === next && o.kind !== 'pilaster' && o.kind !== 'mantel' && o.kind !== 'shelf' && o.elevation < c.elevation + c.height && c.elevation < o.elevation + o.height
      && (side === 'right' ? o.offset <= inC : o.offset + o.width >= Ln - inC));
    return other ? { other, wallX: side === 'right' ? L - c.offset : -c.offset } : null;
  };
  const beside = (side: 'left' | 'right') => cabinets.find((o) => o.id !== c.id && o.wall === c.wall && (o.wallInset ?? 0) === (c.wallInset ?? 0)
    && (side === 'left' ? Math.abs(o.offset + o.width - c.offset) <= 0.125 || adjoins(o, c) : Math.abs(o.offset - (c.offset + c.width)) <= 0.125 || adjoins(c, o))
    && o.elevation < c.elevation + c.height && c.elevation < o.elevation + o.height) ?? null;
  const gaps = { left: wallGapOf(room, cabinets, c, 'left'), right: wallGapOf(room, cabinets, c, 'right') };
  // An end closed by a neighbour across an install gap, or by a wall fillet, isn't exposed
  const acrossGap = (side: 'left' | 'right') => cabinets.some((o) => o.id !== c.id && o.wall === c.wall && (o.wallInset ?? 0) === (c.wallInset ?? 0)
    && (side === 'left' ? !!o.installGap && adjoins(o, c) && o.offset + o.width < c.offset - 1 / 16 : !!c.installGap && adjoins(c, o) && o.offset > c.offset + c.width + 1 / 16)
    && o.elevation < c.elevation + c.height && c.elevation < o.elevation + o.height && Math.abs(o.depth - c.depth) < 1 / 16);
  const closed = (side: 'left' | 'right') => acrossGap(side) || (!!(side === 'left' ? c.seamCover?.wallLeft : c.seamCover?.wallRight) && gaps[side] != null);
  const ends: EndInfo = { left: pick(c.leftEnd, autoLeft && !closed('left')), right: pick(c.rightEnd, autoRight && !closed('right')), wrapBeside, corner, beside, ...(gaps.left != null || gaps.right != null ? { wallGap: gaps } : {}) };
  const run = topRun(cabinets, c);
  if (run) {
    const last = run[run.length - 1];
    ends.topRun = { lead: run[0].id === c.id, span: last.offset + last.width - run[0].offset, last, lastRight: last.id === c.id ? ends.right : resolveEnds(room, cabinets, last).right, gaps: topGaps(run) };
  }
  const kr = kickRun(cabinets, c);
  if (kr) {
    const last = kr[kr.length - 1];
    ends.kickRun = { lead: kr[0].id === c.id, span: last.offset + last.width - kr[0].offset, names: kr.map((o) => o.name), seams: kr.slice(1).map((o) => o.offset - kr[0].offset) };
  }
  const br = baseRun(cabinets, c);
  if (br) {
    const last = br[br.length - 1];
    ends.baseRun = { lead: br[0].id === c.id, span: last.offset + last.width - br[0].offset, names: br.map((o) => o.name) };
  }
  const sr = subRun(cabinets, c);
  if (sr) {
    const last = sr[sr.length - 1];
    const lastEnds = last.id === c.id ? ends : resolveEnds(room, cabinets, last);
    const wg = { left: sr[0].seamCover?.wallLeft ? wallGapOf(room, cabinets, sr[0], 'left') : undefined, right: last.seamCover?.wallRight ? wallGapOf(room, cabinets, last, 'right') : undefined };
    ends.subRun = { lead: sr[0].id === c.id, span: last.offset + last.width - sr[0].offset, last, lastRight: lastEnds.right, ...(wg.left != null || wg.right != null ? { wallGap: wg } : {}) };
  }
  return ends;
}

/** Same flat sub-crown at the same height and face: it can run through as one piece. */
const sameSub = (a: Cabinet, b: Cabinet) => {
  const sa = a.crownBuild?.subCrown ?? 0, sb = b.crownBuild?.subCrown ?? 0;
  const top = (c: Cabinet) => c.elevation + c.height + (c.crownBuild?.rise ?? 0);
  const ok = (c: Cabinet) => c.kind !== 'pilaster' && c.kind !== 'mantel' && c.kind !== 'shelf' && !c.island;
  return ok(a) && ok(b) && sa > 0 && Math.abs(sa - sb) < 1 / 16 && a.wall === b.wall && Math.abs(top(a) - top(b)) < 1 / 16
    && Math.abs((a.wallInset ?? 0) - (b.wallInset ?? 0)) < 1 / 16 && Math.abs(a.depth - b.depth) < 1 / 16;
};

/** The cabinets whose sub-crown is one piece with this one's (touching, left to right); null when it stands alone. */
/** Next to each other in a run: touching, or set apart by the left one's install gap. */
export const adjoins = (prev: Cabinet, o: Cabinet) => {
  const gap = o.offset - (prev.offset + prev.width);
  return Math.abs(gap) < 1 / 16 || (!!prev.installGap && Math.abs(gap - prev.installGap) < 1 / 16);
};

export function subRun(cabinets: Cabinet[], c: Cabinet): Cabinet[] | null {
  if (!(c.crownBuild?.subCrown ?? 0)) return null;
  const row = cabinets.filter((o) => sameSub(o, c)).sort((a, b) => a.offset - b.offset);
  const runs: Cabinet[][] = [];
  for (const o of row) {
    const cur = runs[runs.length - 1], prev = cur?.[cur.length - 1];
    if (prev && adjoins(prev, o)) cur.push(o); else runs.push([o]);
  }
  const mine = runs.find((r) => r.some((o) => o.id === c.id));
  return mine && mine.length > 1 ? mine : null;
}

/** The open spaces a run's top crosses (desk or knee space), left to right: where each starts and how wide. */
export function topGaps(run: Cabinet[]): { at: number; width: number }[] {
  const out: { at: number; width: number }[] = [];
  for (let i = 1; i < run.length; i++) {
    const end = run[i - 1].offset + run[i - 1].width;
    if (run[i].offset - end > 1 / 16 && !adjoins(run[i - 1], run[i])) out.push({ at: end, width: run[i].offset - end });
  }
  return out;
}

/** Can these two share a countertop: base cabinets with tops of the same kind and height, on the same wall, side by side? */
const sameTop = (a: Cabinet, b: Cabinet) =>
  a.kind === 'base' && b.kind === 'base' && !!a.countertop && !!b.countertop && !a.island && !b.island && !a.corner && !b.corner
  && a.wall === b.wall && (a.topKind ?? 'stone') === (b.topKind ?? 'stone') && Math.abs(a.elevation + a.height - (b.elevation + b.height)) < 1 / 16
  && Math.abs((a.wallInset ?? 0) - (b.wallInset ?? 0)) < 1 / 16 && Math.abs(a.depth - b.depth) < 1 / 16;

/** On a separate base under the run (baseboard style). */
const onRunBase = (c: Cabinet) => floorStanding(c) && baseOf(c).style === 'baseboard' && !!baseOf(c).runBase && (baseOf(c).platform ?? 0) > 0;

/**
 * The cabinets on one separate base with this one: neighbours along the wall on a run base, touching or with
 * only pilaster faces between them, the same depth, left to right. Null when it stands alone.
 */
export function baseRun(cabinets: Cabinet[], c: Cabinet): Cabinet[] | null {
  if (!onRunBase(c) || c.island) return null;
  const row = cabinets.filter((o) => o.wall === c.wall && !o.island && onRunBase(o) && Math.abs(o.depth - c.depth) < 1 / 16 && (o.wallInset ?? 0) === (c.wallInset ?? 0)).sort((a, b) => a.offset - b.offset);
  const pil = cabinets.filter((o) => o.wall === c.wall && o.kind === 'pilaster');
  const bridged = (x0: number, x1: number) => {
    // Every bit of the gap filled by pilasters
    let at = x0;
    for (const p of pil.filter((q) => q.offset + q.width > x0 && q.offset < x1).sort((a, b) => a.offset - b.offset)) { if (p.offset > at + 1 / 16) return false; at = Math.max(at, p.offset + p.width); }
    return at >= x1 - 1 / 16;
  };
  const runs: Cabinet[][] = [];
  for (const o of row) {
    const cur = runs[runs.length - 1];
    const prev = cur?.[cur.length - 1];
    if (prev && (adjoins(prev, o) || bridged(prev.offset + prev.width, o.offset))) cur.push(o); else runs.push([o]);
  }
  const mine = runs.find((r) => r.some((o) => o.id === c.id));
  return mine && mine.length > 1 ? mine : null;
}

/** On a separate toe kick base (and its kick showing). */
const onSeparateKick = (c: Cabinet, s?: ShopSettings) => floorStanding(c) && baseOf(c).style === 'kick' && !!baseOf(c).separate && !fridgeBelow(c) && (s ? kickOf(c, s) > 0 : true);

/**
 * The floor cabinets on one separate toe kick base with this one: touching neighbours along the wall
 * on a separate base, the same depth and set out from the wall the same, left to right. Null when it stands alone.
 */
export function kickRun(cabinets: Cabinet[], c: Cabinet, s?: ShopSettings): Cabinet[] | null {
  if (!onSeparateKick(c, s) || c.island) return null;
  const row = cabinets.filter((o) => o.wall === c.wall && !o.island && onSeparateKick(o, s) && Math.abs(o.depth - c.depth) < 1 / 16 && (o.wallInset ?? 0) === (c.wallInset ?? 0)).sort((a, b) => a.offset - b.offset);
  const runs: Cabinet[][] = [];
  for (const o of row) {
    const cur = runs[runs.length - 1];
    const prev = cur?.[cur.length - 1];
    if (prev && adjoins(prev, o)) cur.push(o); else runs.push([o]);
  }
  const mine = runs.find((r) => r.some((o) => o.id === c.id));
  return mine && mine.length > 1 ? mine : null;
}

/**
 * The cabinets whose countertop is one piece with this one's: touching neighbours along the wall
 * with the same kind of top at the same height, left to right, up to a cabinet marked as a seam.
 * Null when it stands alone.
 */
export function topRun(cabinets: Cabinet[], c: Cabinet): Cabinet[] | null {
  if (c.kind !== 'base' || !c.countertop || c.island || c.corner) return null;
  const row = cabinets.filter((o) => sameTop(o, c)).sort((a, b) => a.offset - b.offset);
  const runs: Cabinet[][] = [];
  for (const o of row) {
    const cur = runs[runs.length - 1];
    const prev = cur?.[cur.length - 1];
    // Touching, or bridged over an open space (a desk or knee space) by the cabinet on the left
    const touching = prev && adjoins(prev, o);
    const bridged = prev?.topBridge && o.offset > prev.offset + prev.width;
    if (prev && !o.topSeam && (touching || bridged)) cur.push(o); else runs.push([o]);
  }
  const mine = runs.find((r) => r.some((o) => o.id === c.id));
  return mine && mine.length > 1 ? mine : null;
}

/** Front of whatever butts against a cabinet's side at a height: face frame plus an overlay door, or 0. */
/** The base moulding on the floor-standing casework touching a pilaster's side: its profile and the face it sits on. */
export function baseBeside(cabinets: Cabinet[], c: Cabinet, side: 'left' | 'right', tol = 0.25): { num?: string; z: number; board: number } | null {
  const edge = side === 'left' ? c.offset : c.offset + c.width;
  const o = cabinets.find((k) => k.id !== c.id && k.wall === c.wall && k.kind !== 'pilaster' && k.elevation < 1 && !k.island
    && (side === 'left' ? Math.abs(k.offset + k.width - edge) <= tol : Math.abs(k.offset - edge) <= tol));
  if (!o) return null;
  // On a baseboard or skirt the cap sits on top of the board, its back on the case face; on a toe kick, on the door faces
  const boarded = !!o.base?.style && o.base.style !== 'kick';
  // z: where the cap's back sits; board: the face of its baseboard (where a pilaster's wrap returns to)
  return { num: o.baseMold, z: (o.wallInset ?? 0) + o.depth + (boarded ? 0 : 0.75), board: (o.wallInset ?? 0) + o.depth + 0.75 };
}

/** How far a cabinet's crown stands above its top on the crown nailer (0 with none). */
function crownRise(o: Cabinet): number {
  const m = profileByNum(o.crown);
  return m ? mountShape(m).height : 0;
}

export function neighbourFace(cabinets: Cabinet[], c: Cabinet, side: 'left' | 'right', y: number, tol = 0.25): number {
  const edge = side === 'left' ? c.offset : c.offset + c.width;
  let face = 0;
  for (const o of cabinets) {
    // Crown on a nailer above a cabinet's top still stands beside it: a pilaster's crown returns into it
    const above = o.crown && o.kind !== 'pilaster' ? crownRise(o) : 0;
    if (o.id === c.id || o.wall !== c.wall || y < o.elevation - 1e-6 || y > o.elevation + o.height + above + 1e-6) continue;
    const touch = side === 'left' ? Math.abs(o.offset + o.width - edge) <= tol : Math.abs(o.offset - edge) <= tol;
    if (!touch) continue;
    const front = o.kind === 'pilaster' || y > o.elevation + o.height ? o.depth : o.depth + 0.75;
    face = Math.max(face, front);
  }
  return Math.min(face, c.depth);
}

/**
 * Open space between a cabinet's face frame edge and whatever is next to it on that side
 * (a neighbour, its end panel, or the wall end). null when nothing is within reach.
 */
export function gapBeside(room: Room, cabinets: Cabinet[], c: Cabinet, side: 'left' | 'right', s: ShopSettings, reach = 12): number | null {
  const len = wallLength(room, c.wall);
  const edge = side === 'left' ? c.offset : c.offset + c.width;
  let best: number | null = side === 'left' ? edge : len - edge;
  for (const o of cabinets) {
    if (o.id === c.id || o.wall !== c.wall || !(o.elevation < c.elevation + c.height && c.elevation < o.elevation + o.height)) continue;
    const e = extentsOf(room, cabinets, o, s);
    const g = side === 'left' ? edge - (o.offset + o.width + e.right) : o.offset - e.left - edge;
    if (g > -0.01 && g < best!) best = g;
  }
  return best != null && best > 0.01 && best <= reach ? Math.round(best * 16) / 16 : null;
}

/** Cabinets that share wall space with c at some height (the ones it could run into). */
const sameBand = (cabinets: Cabinet[], c: Cabinet) => cabinets.filter((o) => o.id !== c.id && o.wall === c.wall && o.elevation < c.elevation + c.height && c.elevation < o.elevation + o.height);
const r16 = (x: number) => Math.round(x * 16) / 16;

/**
 * The open stretch of wall a cabinet sits in: from the cabinet (or wall end) on its left to the one
 * on its right, end panels counted.
 */
export function openSpan(room: Room, cabinets: Cabinet[], c: Cabinet, s: ShopSettings): { left: number; right: number } {
  const mid = c.offset + c.width / 2;
  let left = 0, right = wallLength(room, c.wall);
  for (const o of sameBand(cabinets, c)) {
    const e = extentsOf(room, cabinets, o, s);
    if (o.offset + o.width / 2 < mid) left = Math.max(left, o.offset + o.width + e.right);
    else right = Math.min(right, o.offset - e.left);
  }
  return { left, right };
}

/**
 * Widen or narrow a cabinet so it fills its open stretch on one side (or both). A filled side ends
 * against the wall or a neighbour, so it's a hidden end with no end panel to allow for.
 */
export function fillSpan(room: Room, cabinets: Cabinet[], c: Cabinet, s: ShopSettings, side: 'left' | 'right' | 'both'): Pick<Cabinet, 'offset' | 'width'> {
  const span = openSpan(room, cabinets, c, s);
  const l = side === 'right' ? c.offset : span.left;
  const r = side === 'left' ? c.offset + c.width : span.right;
  return { offset: r16(l), width: r16(r - l) };
}

/**
 * The run c belongs to: the cabinets of the same kind, height and elevation beside it on the wall,
 * end to end, left to right.
 */
export function runOf(cabinets: Cabinet[], c: Cabinet): Cabinet[] {
  const like = cabinets.filter((o) => o.wall === c.wall && o.kind === c.kind && Math.abs(o.elevation - c.elevation) < 0.5 && Math.abs(o.height - c.height) < 0.5).sort((a, b) => a.offset - b.offset);
  const i = like.findIndex((o) => o.id === c.id);
  let a = i, b = i;
  // Neighbours within a pilaster's width count as the same run (a pilaster may sit between them)
  const touches = (x: Cabinet, y: Cabinet) => y.offset - (x.offset + x.width) < 8;
  while (a > 0 && touches(like[a - 1], like[a])) a--;
  while (b < like.length - 1 && touches(like[b], like[b + 1])) b++;
  return like.slice(a, b + 1);
}

/**
 * Make every cabinet in c's run the same width so the run fills its open stretch of wall, keeping
 * whatever sits between them (pilasters) where it belongs. Returns the new offset and width by id.
 */
export function evenRun(room: Room, cabinets: Cabinet[], c: Cabinet, s: ShopSettings): Map<string, Pick<Cabinet, 'offset' | 'width'>> {
  const run = runOf(cabinets, c);
  const ids = new Set(run.map((x) => x.id));
  const all = cabinets, cur = run;
  const first = cur[0], last = cur[cur.length - 1];
  // The run fills wall to wall (or to whatever bounds it): its two ends are hidden, no end panels
  const left = openSpan(room, all.filter((o) => !ids.has(o.id) || o.id === first.id), first, s).left;
  const right = openSpan(room, all.filter((o) => !ids.has(o.id) || o.id === last.id), last, s).right;
  // Whatever isn't one of the run's cabinets but sits between them keeps its width (pilasters, fillers)
  const between = all.filter((o) => !ids.has(o.id) && o.wall === c.wall && o.offset >= first.offset - 0.01 && o.offset + o.width <= last.offset + last.width + 0.01 && sameBand([o], { ...c, id: '' }).length);
  const fixed = between.reduce((t, o) => t + o.width, 0);
  // In sixteenths: any left over go one each on the first cabinets, so none differs by more than 1/16
  const units = Math.round((right - left - fixed) * 16);
  const base = Math.floor(units / cur.length), extra = units - base * cur.length;
  const widthOf = new Map(cur.map((o, i) => [o.id, (base + (i < extra ? 1 : 0)) / 16]));
  const order = [...cur, ...between].sort((a, b) => a.offset - b.offset);
  const next = new Map<string, Pick<Cabinet, 'offset' | 'width'>>();
  let x = left;
  for (const o of order) {
    if (ids.has(o.id)) { const width = widthOf.get(o.id)!; next.set(o.id, { offset: r16(x), width }); x += width; }
    else { next.set(o.id, { offset: r16(x), width: o.width }); x += o.width; }
  }
  return next;
}
