// The views on a drawing sheet, all drawn from the same parts the 3D view and cut list use:
// wall elevations, the floor plan, and per-cabinet face frame elevations and side sections.
import { tvSize, tvsOf } from '../model/tv';
import { tablesOf } from '../model/tableParts';
import type { Cabinet, Part, Project, WallId } from '../model/types';
import { buildParts, crownLayout, eff, layoutRows, MIN_TOP_RAIL_REVEAL, topRailSection, topThick } from '../model/parts';
import { baseOf } from '../model/cabinetBase';
import { footprint, nextWall, resolveEnds, wallAxes, wallLength, wallNames, wallTransform } from '../model/layout';
import { cabinetMoldings, mountShape, profileByNum, profileLabel, type Profile } from '../model/moldings';
import { profileBreaks, runFaceOn, type EndCut } from './moldElev';
import { casingReach, openingTrim, roomMoldings, wallAccentBoxes } from '../model/room';
import { View, dimText, fitScale, type Frame } from './draw';
import { canSpots } from '../model/lighting';
import { hasSlopes, wallCeiling } from '../model/ceiling';
import { applianceName, placedAppliances, type PlacedAppliance } from '../model/appliances';
import { mantelLayout, mantelOf } from '../model/mantel';
import { pullSpots } from '../model/pulls';
import { blockingThickness, doorHinges, slideLines, slideMount } from '../model/mounting';
import { beadCorner, cofferLayout, cofferOf, coffers, fasciaHeight, perimOf, underFascia } from '../model/coffer';

export const partsOf = (p: Project, c: Cabinet) => buildParts(c, p.settings, resolveEnds(p.room, p.cabinets, c));
export const cabinetsOn = (p: Project, wall: WallId) => p.cabinets.filter((c) => c.wall === wall).sort((a, b) => a.offset - b.offset);
const isFloor = (c: Cabinet) => c.elevation < 6 && c.kind !== 'shelf';

interface Item { x: number; y: number; w: number; h: number; z: number; cls: string; pts?: [number, number][]; circle?: boolean; /** Fine lines across it: a moulding's profile breaks. */ lines?: [number, number, number, number][] }

/**
 * Knobs and pulls where they'd go, or the finger grips routed in their place: knobs as circles,
 * pulls as bars, finger pulls as a thin band along the pull edge.
 */
export function hardwareItems(p: Project, c: Cabinet, parts: Part[]): Item[] {
  return pullSpots(p, c, parts).map((h): Item => {
    const z = 100 + h.z;
    if (h.kind === 'knob') return { x: c.offset + h.x, y: c.elevation + h.y, w: 0.65, h: 0, z, cls: 'hw', circle: true };
    const t = h.kind === 'finger' ? 0.4 : 0.5;
    const cls = h.kind === 'finger' ? 'hw finger' : 'hw';
    // Centered on its line (a finger grip's line is just inside the front's edge)
    if (h.vertical) return { x: c.offset + h.x - t / 2, y: c.elevation + h.y, w: t, h: h.len, z, cls };
    return { x: c.offset + h.x, y: c.elevation + h.y - t / 2, w: h.len, h: t, z, cls };
  });
}

/** A moulding run seen face-on: its outline (the profile showing at a mitered outside corner) and its break lines. */
function moldItem(prof: Profile, x0: number, x1: number, yb: number, z: number, cut?: [EndCut, EndCut], hang = false): Item {
  const r = runFaceOn(prof, x0, x1, yb, cut ?? ['square', 'square'], hang);
  const h = mountShape(prof).height;
  return { x: x0, y: hang ? yb - h : yb, w: x1 - x0, h, z, cls: 'o', pts: r.pts, lines: r.lines };
}

/**
 * Moulded seam and wall fillets, and a sub-crown moulded to match, seen face-on: a line just inside each
 * moulded edge, where the profile's quirk reads (a wall fillet is moulded on its inside edge only).
 */
function filletLines(c: Cabinet, part: Part, b: Part['boxes'][number]): [number, number, number, number][] | undefined {
  const prof = c.seamCover?.profile;
  if (!prof) return undefined;
  const x0 = c.offset + b.min[0], x1 = x0 + b.size[0], y0 = c.elevation + b.min[1], y1 = y0 + b.size[1];
  const q = Math.min(0.25, b.size[0] / 4);
  if (part.name === 'Seam batten') return [[x0 + q, y0, x0 + q, y1], [x1 - q, y0, x1 - q, y1]];
  if (part.name === 'Wall fillet') return b.min[0] < 0 ? [[x1 - q, y0, x1 - q, y1]] : [[x0 + q, y0, x0 + q, y1]];
  if (part.name === 'Sub-crown') return [[x0, y0 + 0.25, x1, y0 + 0.25]];
  return undefined;
}

/** Everything seen looking straight at a wall, in wall coordinates, nearest last. */
function elevationItems(p: Project, wall: WallId): Item[] {
  const items: Item[] = [];
  const H = p.room.height;
  for (const w of p.panels ?? []) if (w.wall === wall) items.push({ x: w.offset, y: w.bottom, w: w.width, h: w.height, z: 0.1, cls: 'ghost' });
  for (const pc of roomMoldings(p, wall)) {
    const prof = profileByNum(pc.num);
    if (prof) items.push(moldItem(prof, pc.x, pc.x + pc.length, pc.y, 0.5, pc.cut));
  }
  for (const o of p.openings ?? []) {
    if (o.wall !== wall) continue;
    const t = openingTrim(o);
    for (const b of t.boxes) items.push({ x: b.min[0], y: b.min[1], w: b.size[0], h: b.size[1], z: 0.8 + b.min[2], cls: 'o' });
    for (const pc of t.pieces) {
      const prof = profileByNum(pc.num);
      if (!prof) continue;
      const m = mountShape(prof), h = m.height;
      // Casing turns its outer (thick) edge out, away from the opening, and miters at the head: its
      // break lines stop at the miter, which is drawn too
      const casing = pc.kind === 'casing';
      const vv = (v: number) => (casing ? h - v : v);
      const br = profileBreaks(prof);
      if (pc.vertical) {
        const sx = pc.vertical === 'left' ? -1 : 1;
        const lines = br.map((b): [number, number, number, number] => { const x = pc.x + sx * vv(b); return [x, pc.y, x, pc.y + pc.length - (casing ? h - vv(b) : 0)]; });
        if (casing) lines.push([pc.x + sx * h, pc.y + pc.length, pc.x, pc.y + pc.length - h]);
        items.push({ x: pc.vertical === 'left' ? pc.x - h : pc.x, y: pc.y, w: h, h: pc.length, z: 0.9, cls: 'o', lines });
      } else {
        const lines = br.map((b): [number, number, number, number] => { const y = pc.y + vv(b), inset = casing ? h - vv(b) : 0; return [pc.x + inset, y, pc.x + pc.length - inset, y]; });
        items.push({ x: pc.x, y: pc.y, w: pc.length, h, z: 0.9, cls: 'o', lines });
      }
    }
    items.push({ x: o.offset, y: o.sill, w: o.width, h: o.height, z: 0.2, cls: o.kind === 'window' ? 'glass' : 'o' });
    if (o.kind === 'window') items.push({ x: o.offset + 1.5, y: o.sill + o.height / 2 - 0.75, w: o.width - 3, h: 1.5, z: 0.3, cls: 'o' });
  }
  for (const c of cabinetsOn(p, wall)) {
    const cparts = partsOf(p, c);
    items.push(...hardwareItems(p, c, cparts));
    for (const part of cparts) {
      for (const b of part.boxes) items.push({ x: c.offset + b.min[0], y: c.elevation + b.min[1], w: b.size[0], h: b.size[1], z: 10 + b.min[2] + b.size[2], cls: part.role === 'counter' || part.role === 'woodTop' ? 'cut' : 'o', lines: filletLines(c, part, b) });
      for (const s of part.shapes ?? []) {
        if (s.along === 'x') items.push({ x: 0, y: 0, w: 1, h: 1, z: 10 + s.min[2] + s.thickness, cls: 'o', pts: s.outline.map(([u, v]) => [c.offset + s.min[0] + u, c.elevation + s.min[1] + v]) });
        // Seen end-on (a corbel under a shelf): its width by its height
        else items.push({ x: c.offset + s.min[0], y: c.elevation + s.min[1], w: s.thickness, h: Math.max(...s.outline.map((q) => q[1])), z: 10 + s.min[2] + Math.max(...s.outline.map((q) => q[0])), cls: 'o' });
      }
    }
    for (const ap of placedAppliances(c, p.settings)) items.push(...applianceItems(ap, c.offset, c.elevation, 10 + ap.min[2] + ap.size[2]));
    for (const pc of cabinetMoldings(c, eff(c, p.settings), resolveEnds(p.room, p.cabinets, c), { noCrown: underFascia(p, c) })) {
      if (pc.along !== 'x') continue;
      const prof = profileByNum(pc.num);
      if (!prof) continue;
      items.push(moldItem(prof, c.offset + pc.x, c.offset + pc.x + pc.length, c.elevation + pc.y, 10 + pc.z + 2, pc.cut, pc.hang));
    }
  }
  // The coffered ceiling's perimeter fascia across the top of the wall, and the picture moulding under it
  const cc = cofferOf(p);
  if (cc.on && cc.perimeter) {
    const L = wallLength(p.room, wall);
    const fb = H - fasciaHeight(cc);
    const zf = 10 + perimOf(cc, wall);
    items.push({ x: 0, y: fb, w: L, h: H - fb, z: zf, cls: 'o' });
    const pic = profileByNum(cc.picture);
    if (pic) {
      const m = mountShape(pic);
      items.push(moldItem(pic, 0, L, fb - m.height, zf + m.depth));
    }
  }
  // Furthest first, so nearer parts cover what's behind them
  return items.filter((i) => i.y < H + 24).sort((a, b) => a.z - b.z);
}

/** An appliance in elevation: its outline, shaded, with the face detail that says what it is. */
function applianceItems(ap: PlacedAppliance, x0: number, y0: number, z: number): Item[] {
  const [x, y] = [x0 + ap.min[0], y0 + ap.min[1]], [w, h] = [ap.size[0], ap.size[1]];
  const out: Item[] = [{ x, y, w, h, z, cls: 'appl' }];
  const k = ap.a.kind;
  if (k === 'microwave' || k === 'builtInMicrowave') out.push({ x: x + 0.6, y: y + 0.6, w: w * 0.68, h: h - 1.2, z: z + 0.01, cls: 'glass' });
  else if (k === 'oven') out.push({ x: x + 1.5, y: y + 2, w: w - 3, h: h - 7, z: z + 0.01, cls: 'glass' });
  else if (k === 'fireplace' || k === 'gasInsert' || k === 'masonry') out.push({ x: x + 0.75, y: y + 0.75, w: w - 1.5, h: h - 1.5, z: z + 0.01, cls: 'firebox' });
  else if (k === 'beverage' || k === 'tv') out.push({ x: x + 1, y: y + 1, w: w - 2, h: h - 2, z: z + 0.01, cls: 'glass' });
  else if (k === 'microwaveDrawer') out.push({ x: x + w / 2 - 4, y: y + h / 2 - 0.4, w: 8, h: 0.8, z: z + 0.01, cls: 'o' });
  return out;
}

function drawItems(v: View, items: Item[]) {
  for (const i of items) {
    if (i.pts) v.poly(i.pts, i.cls);
    else if (i.circle) v.circle(i.x, i.y, i.w, i.cls);
    else v.rect(i.x, i.y, i.w, i.h, i.cls);
    for (const [a, b, c, d] of i.lines ?? []) v.line(a, b, c, d, 'thin');
  }
}

/**
 * What's built on the other walls, seen from this one: everything on the side walls (bookcases, a
 * mantel and its chimney, crown and base) and the coffered ceiling, projected onto this wall's
 * elevation. 'section': cut and shaded solid, so it shows how far the work comes out into the room
 * without its insides. 'side': drawn as you'd see it from here, near pieces covering far ones, so an
 * exposed end shows its panels and mouldings.
 */
export type SideMode = 'section' | 'side';
function sideItems(p: Project, wall: WallId, mode: SideMode): Item[] {
  const room = p.room;
  const opp: Record<WallId, WallId> = { back: 'front', front: 'back', left: 'right', right: 'left' };
  const o = wallTransform(room, wall, 0).pos, ax = wallAxes[wall];
  // A point in the room (x, z) as (along this wall, out from it)
  const proj = (x: number, z: number) => [(x - o[0]) * ax.along[0] + (z - o[2]) * ax.along[1], (x - o[0]) * ax.out[0] + (z - o[2]) * ax.out[1]];
  const items: Item[] = [];
  const box = (c: Cabinet, min: [number, number, number], size: [number, number, number], cls: string) => {
    const t = wallTransform(room, c.wall, c.offset, c.wallInset).pos, cx = wallAxes[c.wall];
    const pts = [[min[0], min[2]], [min[0] + size[0], min[2]], [min[0], min[2] + size[2]], [min[0] + size[0], min[2] + size[2]]]
      .map(([lx, lz]) => proj(t[0] + lx * cx.along[0] + lz * cx.out[0], t[2] + lx * cx.along[1] + lz * cx.out[1]));
    const xs = pts.map((q) => q[0]), ns = pts.map((q) => q[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs);
    if (x1 - x0 < 1e-3 || size[1] < 1e-3) return;
    items.push({ x: x0, y: c.elevation + min[1], w: x1 - x0, h: size[1], z: Math.max(...ns), cls });
  };
  for (const c of p.cabinets) {
    if (c.wall === wall || c.wall === opp[wall]) continue;
    const ends = resolveEnds(room, p.cabinets, c);
    for (const part of buildParts(c, p.settings, ends)) {
      if (part.role === 'drawerBox' || part.role === 'rod') continue;
      for (const b of part.boxes) box(c, b.min, b.size, mode === 'side' ? (part.role === 'counter' || part.role === 'woodTop' ? 'cut' : 'o') : 'sec');
      for (const s of part.shapes ?? []) {
        const us = s.outline.map((q) => q[0]), vs = s.outline.map((q) => q[1]);
        const w = Math.max(...us) - Math.min(...us), h = Math.max(...vs) - Math.min(...vs);
        box(c, [s.min[0] + (s.along === 'x' ? Math.min(...us) : 0), s.min[1] + Math.min(...vs), s.min[2] + (s.along === 'z' ? Math.min(...us) : 0)], s.along === 'x' ? [w, h, s.thickness] : [s.thickness, h, w], mode === 'side' ? 'o' : 'sec');
      }
    }
    // Crown and base, as the blocks they fill
    for (const pc of cabinetMoldings(c, eff(c, p.settings), ends, { noCrown: underFascia(p, c) })) {
      const prof = profileByNum(pc.num); if (!prof) continue;
      const m = mountShape(prof), y = pc.hang ? pc.y - m.height : pc.y;
      // A run that comes toward you is cut through: draw the profile itself, not the block it fills
      const t = wallTransform(room, c.wall, c.offset, c.wallInset).pos, cx = wallAxes[c.wall];
      const room2 = (lx: number, lz: number) => proj(t[0] + lx * cx.along[0] + lz * cx.out[0], t[2] + lx * cx.along[1] + lz * cx.out[1]);
      const run = pc.along === 'x' ? cx.along : cx.out;
      if (Math.abs(run[0] * ax.along[0] + run[1] * ax.along[1]) < 0.5) {
        const dir: [number, number] = pc.facing === 'front' ? [0, 1] : pc.facing === 'back' ? [0, -1] : pc.facing === 'left' ? [-1, 0] : [1, 0];
        const pts = m.pts.map(([u, v]): [number, number] => {
          const q = room2(pc.x + dir[0] * u, pc.z + dir[1] * u);
          return [q[0], c.elevation + (pc.hang ? pc.y - v : pc.y + v)];
        });
        const ns = m.pts.map(([u]) => room2(pc.x + dir[0] * u, pc.z + dir[1] * u)[1]);
        items.push({ x: 0, y: 0, w: 0, h: 0, z: Math.max(...ns), cls: mode === 'side' ? 'o' : 'sec', pts });
        continue;
      }
      const size: [number, number, number] = pc.along === 'x' ? [pc.length, m.height, m.depth] : [m.depth, m.height, pc.length];
      const min: [number, number, number] = pc.along === 'x' ? [pc.x, y, pc.facing === 'back' ? pc.z - m.depth : pc.z] : [pc.facing === 'left' ? pc.x - m.depth : pc.x, y, pc.z];
      box(c, min, size, mode === 'side' ? 'o' : 'sec');
    }
  }
  // The coffered ceiling: beams running toward you cut across; the perimeter fascia on the side walls
  const cc = cofferOf(p);
  if (cc.on) {
    const L = cofferLayout(p, cc), H = room.height;
    const cls = mode === 'section' ? 'sec' : 'o';
    const crown = profileByNum(cc.crown), cm = crown ? mountShape(crown) : null;
    const pic = profileByNum(cc.picture), pm = pic ? mountShape(pic) : null;
    // A crown against the coffer ceiling on a face at x, running into the coffer on side +1 or -1
    const crownAt = (x: number, side: 1 | -1) => { if (cm) items.push({ x: 0, y: 0, w: 0, h: 0, z: 1e4 + 1, cls, pts: cm.pts.map(([u, q]) => [x + side * u, H - cm.height + q]) }); };
    const alongX = ax.along[0] !== 0;
    const across = alongX ? L.beamsX : L.beamsZ;
    // Beams running across, beyond the cut: their bottoms, seen
    const fa = alongX ? [proj(L.field.x0, 0)[0], proj(L.field.x1, 0)[0]] : [proj(0, L.field.z0)[0], proj(0, L.field.z1)[0]];
    if ((alongX ? L.beamsZ : L.beamsX).length) items.push({ x: Math.min(...fa), y: H - cc.drop, w: Math.abs(fa[1] - fa[0]), h: cc.drop, z: 1e3, cls: 'o' });
    for (const b of across) {
      const [a0] = alongX ? proj(b.a, 0) : proj(0, b.a);
      const [a1] = alongX ? proj(b.b, 0) : proj(0, b.b);
      const x0 = Math.min(a0, a1), x1 = Math.max(a0, a1);
      items.push({ x: x0, y: H - cc.drop, w: x1 - x0, h: cc.drop, z: 1e4, cls });
      crownAt(x0, -1); crownAt(x1, 1);
    }
    if (cc.perimeter) {
      const Lw = wallLength(room, wall), fh = fasciaHeight(cc);
      const sides = (['left', 'right', 'back', 'front'] as WallId[]).filter((w2) => w2 !== wall && w2 !== opp[wall]);
      for (const w2 of sides) {
        const d = perimOf(cc, w2);
        // The side wall that's at this wall's left end (along = 0) or its right end
        const atLeft = proj(...(w2 === 'left' ? [0, room.depth / 2] : w2 === 'right' ? [room.width, room.depth / 2] : w2 === 'back' ? [room.width / 2, 0] : [room.width / 2, room.depth]) as [number, number])[0] < Lw / 2;
        items.push({ x: atLeft ? 0 : Lw - d, y: H - fh, w: d, h: fh, z: 1e4, cls });
        // The picture moulding under the fascia, and the crown on its face
        if (pm) items.push({ x: 0, y: 0, w: 0, h: 0, z: 1e4, cls, pts: pm.pts.map(([u, q]) => [atLeft ? d + u : Lw - d - u, H - fh - pm.height + q]) });
        crownAt(atLeft ? d : Lw - d, atLeft ? 1 : -1);
      }
    }
  }
  return items.sort((a, b) => a.z - b.z);
}

/** A wall elevation: the room's wall, openings, trim and cabinets, dimensioned for the customer or the shop. */
export function wallElevation(p: Project, wall: WallId, frame: Frame, mode: 'customer' | 'shop' | 'install', cuts: { at: number; ref: string }[] = [], sides?: SideMode): { svg: string; scale: number } {
  const L = wallLength(p.room, wall);
  const H = p.room.height;
  const margin = mode === 'install' ? 1.9 : mode === 'shop' ? 1.5 : 1.25;
  const perFoot = fitScale(L, H, frame.w - 2 * margin, frame.h - 2 * margin);
  const v = new View(frame, { x0: 0, y0: 0, x1: L, y1: H }, perFoot);
  // The wall: ceiling and floor lines, ends in section
  v.rect(-4.5, 0, 4.5, H, 'wall');
  v.rect(L, 0, 4.5, H, 'wall');
  v.line(-4.5, 0, L + 4.5, 0, 'heavy');
  // The ceiling: flat, or following the slopes along this wall
  if (hasSlopes(p.room)) {
    const pts = wallCeiling(p.room, wall);
    for (let i = 0; i + 1 < pts.length; i++) v.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], 'heavy');
    // The flat ceiling beyond, where the slope comes down in front of this wall
    v.line(0, H, L, H, 'ghost');
  } else v.line(0, H, L, H, 'f');
  // The wall's accent (wainscot, shiplap, slats...) behind everything in front of it
  for (const b of wallAccentBoxes(p, wall)) v.rect(b.min[0], b.min[1], b.size[0], b.size[1], 'thin');
  drawItems(v, elevationItems(p, wall));
  // How far the work on the side walls comes out, for the dimension chain along the floor
  const sideDepth: number[] = [];
  if (sides) {
    const si = sideItems(p, wall, sides);
    const work = si.filter((i) => i.z < 1e3);
    const lft = work.filter((i) => i.x < 1), rgt = work.filter((i) => i.x + i.w > L - 1);
    if (lft.length) sideDepth.push(Math.max(...lft.map((i) => i.x + i.w)));
    if (rgt.length) sideDepth.push(Math.min(...rgt.map((i) => i.x)));
    if (sides === 'section') {
      // Ceiling and floor cut too, then the work: drawn outlined, then filled again without the
      // outline, so only its outside edge shows and the insides stay out of it
      v.rect(-4.5, H, L + 9, 6, 'wall');
      // Seen beyond the cut first (thin), then the cut work: outlined, then filled again without the outline
      for (const i of si) if (i.cls === 'o') v.rect(i.x, i.y, i.w, i.h, 'thin');
      const cut = si.filter((i) => i.cls === 'sec');
      for (const i of cut) i.pts ? v.poly(i.pts, 'sec-o') : v.rect(i.x, i.y, i.w, i.h, 'sec-o');
      for (const i of cut) i.pts ? v.poly(i.pts, 'sec') : v.rect(i.x, i.y, i.w, i.h, 'sec');
    } else drawItems(v, si);
  }
  v.line(-4.5, 0, L + 4.5, 0, 'heavy');

  const cabs = cabinetsOn(p, wall);
  const floor = cabs.filter(isFloor);
  const uppers = cabs.filter((c) => !isFloor(c));
  // Widths along the bottom (base and tall) and the top (uppers), then the whole wall
  v.chainH([0, L, ...floor.flatMap((c) => [c.offset, c.offset + c.width]), ...sideDepth], 0, -0.48);
  if (uppers.length) v.chainH([0, L, ...uppers.flatMap((c) => [c.offset, c.offset + c.width])], H, 0.35);
  v.dimH(0, L, 0, -0.83, undefined, true);
  // Installing: every cabinet edge as a distance from the left corner (ordinate figures), the way the
  // crew lays out the wall, under the run's own dimensions
  if (mode === 'install') {
    const edges = [...new Set(cabs.flatMap((c) => [c.offset, c.offset + c.width]).map((x) => Math.round(x * 16) / 16))].filter((x) => x > 0.01 && x < L - 0.01).sort((a, b) => a - b);
    const y = -v.p(1.15);
    v.line(0, y, L, y, 'd');
    v.text(0, y - v.p(0.13), 'from the left corner', 0.07, 'start', 't');
    for (const x of edges) { v.line(x, y - v.p(0.04), x, y + v.p(0.04), 'd'); v.text(x - v.p(0.03), y - v.p(0.06), dimText(x), 0.07, 'end', 'dt', -90); }
  }
  // Heights up the right side: counter, bottom and top of the uppers, ceiling
  const tops = [...floor.filter((c) => c.kind === 'base').map((c) => c.elevation + c.height + (c.countertop ? topThick(c) : 0)), ...floor.filter((c) => c.kind === 'tall').map((c) => c.elevation + c.height)];
  const cc = cofferOf(p);
  const fasciaY = cc.on && cc.perimeter ? [H - fasciaHeight(cc), ...(profileByNum(cc.picture) ? [H - fasciaHeight(cc) - mountShape(profileByNum(cc.picture)!).height] : [])] : [];
  // Where a closed section (doors, drawers) has open shelving over it: the top of the lower section, the
  // surface a client reads as the counter of a bookcase wall
  const ledges = [...new Set(floor.flatMap((c) => {
    const lay = layoutRows(c, p.settings).rows;
    return c.rows.flatMap((r, i) => i > 0 && c.rows[i - 1].type === 'open' && (r.type === 'doors' || r.type === 'drawer') && lay[i - 1] ? [Math.round((c.elevation + lay[i - 1].y0) * 16) / 16] : []);
  }))].sort((a, b) => a - b);
  const ys = [0, H, ...tops, ...ledges, ...uppers.flatMap((c) => [c.elevation, c.elevation + c.height]), ...fasciaY];
  v.chainV(ys, L + 4.5, 0.35);
  v.dimV(0, H, L + 4.5, 0.75, undefined, true);
  // Inside each cabinet: open sections' clear sizes, drawer front sizes, rod heights
  if (mode === 'customer') for (const c of cabs) insideDims(v, p, c);
  // Cabinet tags, and opening sizes
  // Tags: uppers in their middle, floor cabinets just under the floor line, clear of hardware
  for (const c of cabs) v.tag(c.offset + c.width / 2, isFloor(c) ? -v.p(0.2) : c.elevation + c.height / 2, c.name);
  for (const o of p.openings ?? []) {
    if (o.wall !== wall) continue;
    v.text(o.offset + o.width / 2, o.sill + o.height + casingReach(o).head + v.p(0.08), `${o.name}: ${dimText(o.width)} × ${dimText(o.height)}`, 0.08);
  }
  // TVs on this wall: the set's outline, its size, and how high it hangs
  for (const t of tvsOf(p)) {
    if (t.wall !== wall) continue;
    const { w, h } = tvSize(t);
    v.rect(t.center - w / 2, t.bottom, w, h, 'appl');
    v.rect(t.center - w / 2 + 0.45, t.bottom + 0.55, w - 0.9, h - 1.1, 'glass');
    v.text(t.center, t.bottom + h / 2, `${t.size}" TV (${dimText(w)} × ${dimText(h)})`, 0.09);
    v.dimV(0, t.bottom, t.center + w / 2, 0.25, `${dimText(t.bottom)} to bottom of TV`);
  }
  // Outside the left wall, from the floor: the top of the lower section under open shelving (both sets), and
  // the set height of the uppers (shop)
  ledges.forEach((h, i) => v.dimV(0, h, -4.5, -0.35 - i * 0.3, `${dimText(h)} AFF to top of lower cabinets`));
  if (mode !== 'customer') {
    // Set height for the uppers, from the floor, once per height, outside the left wall
    const heights = [...new Set(uppers.map((c) => Math.round(c.elevation * 16) / 16))].sort((a, b) => a - b);
    heights.forEach((h, i) => v.dimV(0, h, -4.5, -0.35 - (ledges.length + i) * 0.3, `${dimText(h)} AFF to bottom of uppers`));
  }
  // Where wall sections are cut: a line through the wall with a bubble at each end naming the detail
  for (const c of cuts) {
    const top = H + v.p(0.75), bot = -v.p(0.25);
    v.line(c.at, bot, c.at, top, 'cutline');
    for (const y of [top, bot]) {
      v.circle(c.at, y + (y === top ? v.p(0.11) : -v.p(0.11)), v.p(0.11), 'tag');
      v.text(c.at, y + (y === top ? v.p(0.11) : -v.p(0.11)) - v.p(0.03), c.ref, 0.07, 'middle', 'tagt');
      const cy = y + (y === top ? v.p(0.11) : -v.p(0.11));
      v.hit(c.at - v.p(0.12), cy - v.p(0.12), v.p(0.24), v.p(0.24), { field: 'goto', sheet: c.ref.split('/')[1] ?? '', name: `detail ${c.ref}` });
    }
  }
  v.text(L / 2, -v.p(1.12), wallNames[wall].toUpperCase(), 0.14, 'middle', 'lbl');
  return { svg: v.svg(), scale: perFoot };
}

/**
 * The sizes a client asks about, drawn inside the cabinet: each open section's clear width and height
 * (cubbies, shelving, hanging space), each drawer front's size, and each closet rod's height off the
 * floor with the hanging room under it (and the spacing between two rods).
 */
function insideDims(v: View, p: Project, c: Cabinet) {
  const parts = partsOf(p, c);
  const X = (x: number) => c.offset + x, Y = (y: number) => c.elevation + y;
  const { rows } = layoutRows(c, p.settings);
  // The face frame's verticals (end stiles, mid stiles), to find each cubby's clear width
  const stiles = parts.filter((x) => x.role === 'stile').flatMap((x) => x.boxes);
  const fronts = parts.filter((x) => x.role === 'door' || x.role === 'drawerFront');
  const covered = (x0: number, x1: number, y0: number, y1: number) => fronts.some((f) => f.boxes.some((b) => b.min[0] < x1 - 0.5 && b.min[0] + b.size[0] > x0 + 0.5 && b.min[1] < y1 - 0.5 && b.min[1] + b.size[1] > y0 + 0.5));
  const fs = 0.065;
  c.rows.forEach((r, i) => {
    const L = rows[i];
    if (!L || L.height < 2) return;
    const ym = (L.y0 + L.y1) / 2;
    const here = stiles.filter((b) => b.min[1] <= ym && b.min[1] + b.size[1] >= ym).map((b) => [b.min[0], b.min[0] + b.size[0]] as const).sort((a, b) => a[0] - b[0]);
    const spans: [number, number][] = [];
    for (let k = 0; k + 1 < here.length; k++) if (here[k + 1][0] - here[k][1] > 2) spans.push([here[k][1], here[k + 1][0]]);
    for (const [x0, x1] of spans) {
      if (covered(x0, x1, L.y0, L.y1)) continue;
      const w = x1 - x0, h = L.y1 - L.y0;
      // Width along the top of the opening, height up its left side, small and inside
      if (w >= 6) v.dimH(X(x0), X(x1), Y(L.y0), 0.12, `${dimText(w)}`);
      if (h >= 6) v.dimV(Y(L.y0), Y(L.y1), X(x0), 0.12, `${dimText(h)}`);
    }
  });
  // Drawer fronts: their size, under the pull
  // A five-piece front is several boxes (stiles, rails, panel): merge touching ones into each front's outline
  const rects: [number, number, number, number][] = [];
  for (const b of parts.filter((x) => x.role === 'drawerFront').flatMap((x) => x.boxes)) {
    let r: [number, number, number, number] = [b.min[0], b.min[1], b.min[0] + b.size[0], b.min[1] + b.size[1]];
    for (let k = rects.length - 1; k >= 0; k--) {
      const o = rects[k];
      if (o[0] <= r[2] + 0.01 && r[0] <= o[2] + 0.01 && o[1] <= r[3] + 0.01 && r[1] <= o[3] + 0.01) { r = [Math.min(o[0], r[0]), Math.min(o[1], r[1]), Math.max(o[2], r[2]), Math.max(o[3], r[3])]; rects.splice(k, 1); }
    }
    rects.push(r);
  }
  for (const [x0, y0, x1, y1] of rects) {
    if (y1 - y0 < 3) continue;
    v.text(X((x0 + x1) / 2), Y(y0) + v.p(0.15), `${dimText(x1 - x0)} × ${dimText(y1 - y0)}`, fs);
  }
  // Closet rods: a label over each rod, and a chain up the right of its opening: from the bottom of the
  // opening (or the floor) to each rod, so the hanging room and the spacing between two rods both read
  const r8 = (v0: number) => Math.round(v0 * 8) / 8;
  const rodBoxes = parts.filter((x) => x.role === 'rod').flatMap((x) => x.boxes);
  for (const L of rows) {
    const inRow = rodBoxes.filter((b) => b.min[1] >= L.y0 - 0.5 && b.min[1] <= L.y1 + 0.5);
    if (!inRow.length) continue;
    const x1 = Math.max(...inRow.map((b) => b.min[0] + b.size[0]));
    const ys = inRow.map((b) => r8(Y(b.min[1] + b.size[1] / 2)));
    v.chainV([r8(Y(L.y0)), ...ys], X(x1), -0.14);
    for (const b of inRow) {
      const yc = r8(Y(b.min[1] + b.size[1] / 2));
      v.text(X(b.min[0] + b.size[0] / 2), yc + v.p(0.05), `Rod ${dimText(yc)} AFF`, fs);
    }
  }
}

/** The floor plan: walls, cabinets (uppers dashed), doors and windows, and runs dimensioned along each wall. */
export function floorPlan(p: Project, frame: Frame, marks: Partial<Record<WallId, string>> = {}): { svg: string; scale: number } {
  const { width: W, depth: D } = p.room;
  const T = 4.5;
  const margin = 1.6;
  const perFoot = fitScale(W + 2 * T, D + 2 * T, frame.w - 2 * margin, frame.h - 2 * margin);
  const v = new View(frame, { x0: -T, y0: -T, x1: W + T, y1: D + T }, perFoot, false);
  v.rect(-T, -T, W + 2 * T, T, 'wall'); v.rect(-T, D, W + 2 * T, T, 'wall');
  v.rect(-T, 0, T, D, 'wall'); v.rect(W, 0, T, D, 'wall');
  // Openings: a gap in the wall, a window's glass lines or a door's swing
  const along = (wall: WallId, t: number): [number, number] => { const { pos } = wallTransform(p.room, wall, t); return [pos[0], pos[2]]; };
  for (const o of p.openings ?? []) {
    const a = along(o.wall, o.offset), b = along(o.wall, o.offset + o.width);
    const horiz = o.wall === 'back' || o.wall === 'front';
    const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), z0 = Math.min(a[1], b[1]), z1 = Math.max(a[1], b[1]);
    if (horiz) v.rect(x0, o.wall === 'back' ? -T : D, x1 - x0, T, 'o');
    else v.rect(o.wall === 'left' ? -T : W, z0, T, z1 - z0, 'o');
    if (o.kind === 'window') {
      if (horiz) { const zc = o.wall === 'back' ? -T / 2 : D + T / 2; v.line(x0, zc - 0.6, x1, zc - 0.6, 'thin'); v.line(x0, zc + 0.6, x1, zc + 0.6, 'thin'); }
      else { const xc = o.wall === 'left' ? -T / 2 : W + T / 2; v.line(xc - 0.6, z0, xc - 0.6, z1, 'thin'); v.line(xc + 0.6, z0, xc + 0.6, z1, 'thin'); }
    } else if (o.kind === 'door') {
      // Each leaf swings from its hinge jamb (hinge side as seen from inside, facing the door): into the
      // room from the wall's inside face, or out from its outside face. A pair meets in the middle.
      const inward: [number, number] = o.wall === 'back' ? [0, 1] : o.wall === 'front' ? [0, -1] : o.wall === 'left' ? [1, 0] : [-1, 0];
      const out = o.door?.swing === 'out';
      const dir: [number, number] = out ? [-inward[0], -inward[1]] : inward;
      const face = (pt: [number, number]): [number, number] => (out ? [pt[0] - inward[0] * T, pt[1] - inward[1] * T] : pt);
      const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const hingeAtStart = (o.door?.hinge ?? 'left') === 'left';
      const leaves: [[number, number], [number, number]][] = o.door?.leaves === 2 ? [[a, mid], [b, mid]] : [hingeAtStart ? [a, b] : [b, a]];
      for (const [h0, f0] of leaves) {
        const hinge = face(h0), free = face(f0);
        const r = Math.hypot(free[0] - hinge[0], free[1] - hinge[1]);
        const open: [number, number] = [hinge[0] + dir[0] * r, hinge[1] + dir[1] * r];
        v.line(hinge[0], hinge[1], open[0], open[1], 'o');
        // Sweep direction from the turn between the two radii, on paper (y down)
        const ax = v.X(open[0]) - v.X(hinge[0]), ay = v.Y(open[1]) - v.Y(hinge[1]);
        const bx = v.X(free[0]) - v.X(hinge[0]), by = v.Y(free[1]) - v.Y(hinge[1]);
        const sw = ax * by - ay * bx > 0 ? 1 : 0;
        v.path(`M${v.X(open[0])},${v.Y(open[1])} A${(r * v.k).toFixed(4)},${(r * v.k).toFixed(4)} 0 0 ${sw} ${v.X(free[0])},${v.Y(free[1])}`, 'thin');
      }
    }
  }
  // Cabinets: bases solid, uppers dashed over them
  const ordered = [...p.cabinets].sort((a, b) => Number(!isFloor(a)) - Number(!isFloor(b)));
  const prints = ordered.map((c) => ({ c, f: footprint(p.room, c) }));
  for (const { c, f } of prints) v.rect(f.x0, f.z0, f.x1 - f.x0, f.z1 - f.z0, isFloor(c) ? 'o' : 'hid');
  // Free-standing tables: the top's outline (and the lip inside it), named
  for (const { t, place } of tablesOf(p)) {
    const [lx, lz] = place.turned ? [t.width, t.length] : [t.length, t.width];
    v.rect(place.x - lx / 2, place.z - lz / 2, lx, lz, 'o');
    if (t.lip) { const w = t.lipWidth ?? 0.75; v.rect(place.x - lx / 2 + w, place.z - lz / 2 + w, lx - 2 * w, lz - 2 * w, 'thin'); }
    v.text(place.x, place.z + v.p(0.03), t.name, 0.075, 'middle', 'tagt');
  }
  // Labels: an upper's in its outline; a base under one gets its label in the strip in front of it
  const overlap = (a: typeof prints[0]['f'], b: typeof prints[0]['f']) => a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.z0 < b.z1 - 0.5 && b.z0 < a.z1 - 0.5;
  for (const { c, f } of prints) {
    let x = (f.x0 + f.x1) / 2, z = (f.z0 + f.z1) / 2;
    const above = isFloor(c) ? prints.find((o) => !isFloor(o.c) && overlap(o.f, f)) : undefined;
    if (above) {
      const a = above.f;
      if (c.wall === 'back') z = (a.z1 + f.z1) / 2; else if (c.wall === 'front') z = (f.z0 + a.z0) / 2;
      else if (c.wall === 'left') x = (a.x1 + f.x1) / 2; else x = (f.x0 + a.x0) / 2;
    }
    v.text(x, z + v.p(0.03), c.name, 0.075, 'middle', 'tagt');
  }
  // Runs along each wall, outside the room, then the wall's length
  const runs: Record<WallId, (cs: Cabinet[]) => void> = {
    // (y runs down the page here, so a positive offset is up, away from the room)
    back: (cs) => { if (cs.length) v.chainH([0, W, ...cs.flatMap((c) => [c.offset, c.offset + c.width])], -T, 0.3); v.dimH(0, W, -T, cs.length ? 0.65 : 0.3, undefined, true); },
    front: (cs) => { if (cs.length) v.chainH([0, W, ...cs.flatMap((c) => [W - c.offset - c.width, W - c.offset])], D + T, -0.3); v.dimH(0, W, D + T, cs.length ? -0.65 : -0.3, undefined, true); },
    left: (cs) => { if (cs.length) v.chainV([0, D, ...cs.flatMap((c) => [D - c.offset - c.width, D - c.offset])], -T, -0.3); v.dimV(0, D, -T, cs.length ? -0.65 : -0.3, undefined, true); },
    right: (cs) => { if (cs.length) v.chainV([0, D, ...cs.flatMap((c) => [c.offset, c.offset + c.width])], W + T, 0.3); v.dimV(0, D, W + T, cs.length ? 0.65 : 0.3, undefined, true); },
  };
  for (const w of ['back', 'left', 'right', 'front'] as WallId[]) runs[w](cabinetsOn(p, w));
  // Elevation markers: a pointer in front of each drawn wall, aimed at it, with the sheet it's on
  for (const [w, label] of Object.entries(marks) as [WallId, string][]) {
    const out = Math.max(0, ...cabinetsOn(p, w).map((c) => (c.wallInset ?? 0) + c.depth)) + v.p(0.45);
    const r = v.p(0.13);
    const [cx, cz] = w === 'back' ? [W / 2, out] : w === 'front' ? [W / 2, D - out] : w === 'left' ? [out, D / 2] : [W - out, D / 2];
    const [dx, dz] = w === 'back' ? [0, -1] : w === 'front' ? [0, 1] : w === 'left' ? [-1, 0] : [1, 0];
    const tip: [number, number] = [cx + dx * r * 1.9, cz + dz * r * 1.9];
    const side = (s1: number): [number, number] => [cx + dz * r * 0.95 * s1 + dx * r * 0.35, cz - dx * r * 0.95 * s1 + dz * r * 0.35];
    v.poly([tip, side(1), side(-1)], 'cut');
    v.circle(cx, cz, r, 'tag');
    v.text(cx, cz + v.p(0.028), label, 0.075, 'middle', 'tagt');
  }
  return { svg: v.svg(), scale: perFoot };
}

/** A mantel straight on and from the side: legs, frieze, shelf, corbels and the opening, dimensioned for the shop. */
export function mantelViews(p: Project, c: Cabinet, front: Frame, side: Frame): { svg: string; scale: number } {
  const parts = partsOf(p, c);
  const m = mantelOf(c);
  const L = mantelLayout(c, m);
  const oh = m.shelfOverhang;
  const topY = c.height + (m.pediment !== 'none' ? m.pedimentH : 0);
  const perFoot = Math.min(fitScale(c.width + 2 * oh, topY, front.w - 2.2, front.h - 1.9), fitScale(m.shelfDepth + 2, topY, side.w - 1.6, side.h - 1.9));
  const v = new View(front, { x0: -oh, y0: 0, x1: c.width + oh, y1: topY }, perFoot);
  const items: { x: number; y: number; w: number; h: number; z: number; cls: string; pts?: [number, number][] }[] = [];
  for (const ap of placedAppliances(c, p.settings)) items.push(...applianceItems(ap, 0, 0, 0.5));
  for (const part of parts) {
    for (const b of part.boxes) items.push({ x: b.min[0], y: b.min[1], w: b.size[0], h: b.size[1], z: 10 + b.min[2] + b.size[2], cls: 'o' });
    for (const s of part.shapes ?? []) {
      if (s.along === 'x') items.push({ x: 0, y: 0, w: 1, h: 1, z: 10 + s.min[2] + s.thickness, cls: 'o', pts: s.outline.map(([u, q]) => [s.min[0] + u, s.min[1] + q]) });
      else items.push({ x: s.min[0], y: s.min[1], w: s.thickness, h: Math.max(...s.outline.map((q) => q[1])), z: 10 + s.min[2] + 2, cls: 'o' });
    }
  }
  for (const pc of cabinetMoldings(c, eff(c, p.settings), resolveEnds(p.room, p.cabinets, c))) {
    const prof = profileByNum(pc.num);
    if (!prof || pc.along !== 'x') continue;
    items.push({ x: pc.x, y: pc.y, w: pc.length, h: mountShape(prof).height, z: 10 + pc.z + 2, cls: 'o' });
  }
  items.sort((a, b) => a.z - b.z);
  drawItems(v, items);
  v.line(-oh - 2, 0, c.width + oh + 2, 0, 'heavy');
  // Overall, legs and opening across the bottom; shelf across the top; heights up the side
  const ox0 = c.width / 2 - m.openingW / 2, ox1 = c.width / 2 + m.openingW / 2;
  v.chainH([0, c.width, ...(L.legW ? [L.legW, c.width - L.legW] : []), ox0, ox1], 0, -0.35);
  v.dimH(-oh, c.width + oh, topY, 0.3, `${dimText(c.width + 2 * oh)} shelf`);
  v.chainV([0, m.openingY, L.openTop, L.friezeBottom, L.shelfBottom, c.height, topY].filter((y, i, a) => a.indexOf(y) === i).sort((a, b) => a - b), c.width + oh, 0.3);
  v.text(c.width / 2, -v.p(0.8), 'MANTEL, FRONT', 0.12, 'middle', 'lbl');
  // Side: the wall, leg and frieze depth, shelf and corbels in profile
  const sv = new View(side, { x0: -1, y0: 0, x1: m.shelfDepth + 1, y1: topY }, perFoot);
  sv.rect(-1, 0, 1, topY, 'wall');
  sv.rect(0, 0, L.legFace, L.capTop, 'cut');
  sv.rect(0, L.shelfBottom, m.shelfDepth, m.shelfThickness, 'cut');
  if (m.plinth > 0) sv.rect(L.legFace, 0, m.blockProud, m.plinth, 'o');
  if (m.capital > 0) sv.rect(L.legFace, L.capTop - m.capital, m.blockProud, m.capital, 'o');
  for (const part of parts) for (const s of part.shapes ?? []) if (s.along === 'z') sv.poly(s.outline.map(([u, q]) => [s.min[2] + u, s.min[1] + q]), 'o');
  const bed = profileByNum(c.crown);
  if (bed) { const bm = mountShape(bed); sv.poly(bm.pts.map(([u, q]) => [L.legFace + u, L.shelfBottom - bm.height + q]), 'o'); }
  sv.line(-1, 0, m.shelfDepth + 1, 0, 'heavy');
  sv.chainH([0, c.depth, L.legFace, m.shelfDepth].filter((x, i, a) => a.indexOf(x) === i).sort((a, b) => a - b), topY, 0.3);
  sv.text(m.shelfDepth / 2, -v.p(0.8), 'SIDE', 0.12, 'middle', 'lbl');
  return { svg: v.svg() + sv.svg(), scale: perFoot };
}

/** One cabinet's face frame, straight on, with stile, rail and opening sizes. */
export function faceFrameView(p: Project, c: Cabinet, frame: Frame): { svg: string; scale: number } {
  const parts = partsOf(p, c);
  const ff = parts.filter((x) => x.material === 'faceframe' && (x.role === 'stile' || x.role === 'rail'));
  const boxes = ff.flatMap((x) => x.boxes);
  const shapes = ff.flatMap((x) => x.shapes ?? []).filter((s) => s.along === 'x');
  const x0 = Math.min(...boxes.map((b) => b.min[0]), ...shapes.map((s) => s.min[0])), x1 = Math.max(...boxes.map((b) => b.min[0] + b.size[0]), ...shapes.map((s) => s.min[0] + Math.max(...s.outline.map((q) => q[0]))));
  const y0 = Math.min(...boxes.map((b) => b.min[1]), ...shapes.map((s) => s.min[1])), y1 = Math.max(...boxes.map((b) => b.min[1] + b.size[1]));
  const perFoot = fitScale(x1 - x0, y1 - y0, frame.w - 2.2, frame.h - 1.9);
  const v = new View(frame, { x0, y0, x1, y1 }, perFoot);
  // Doors and fronts as ghosts behind, so the openings read; appliances labeled in their openings
  for (const part of parts.filter((x) => x.role === 'door' || x.role === 'drawerFront')) for (const b of part.boxes) v.rect(b.min[0], b.min[1], b.size[0], b.size[1], 'hid');
  for (const ap of placedAppliances(c, p.settings)) {
    v.rect(ap.min[0], ap.min[1], ap.size[0], ap.size[1], 'hid');
    v.text(ap.min[0] + ap.size[0] / 2, ap.min[1] + ap.size[1] / 2, applianceName(ap.a).toUpperCase(), 0.09, 'middle', 'dt');
  }
  for (const part of ff) {
    for (const b of part.boxes) v.rect(b.min[0], b.min[1], b.size[0], b.size[1], 'o');
    for (const s of part.shapes ?? []) if (s.along === 'x') v.poly(s.outline.map(([u, q]) => [s.min[0] + u, s.min[1] + q]), 'o');
  }
  // Stiles across the top, rails up the side, then overall size
  const stileXs = ff.filter((x) => x.role === 'stile').flatMap((x) => x.boxes.flatMap((b) => [b.min[0], b.min[0] + b.size[0]]));
  v.chainH([x0, x1, ...stileXs], y1, 0.3);
  const railYs = ff.filter((x) => x.role === 'rail').flatMap((x) => x.boxes.flatMap((b) => [b.min[1], b.min[1] + b.size[1]]));
  v.chainV([y0, y1, ...railYs], x1, 0.3);
  v.dimH(x0, x1, y0, -0.35);
  v.dimV(y0, y1, x0, -0.35);
  // Hinge plates: a mark across the stile at each cup center, heights up the hinge side from the frame bottom
  const hinges = doorHinges(p, c, parts);
  const stiles = ff.filter((x) => x.role === 'stile').flatMap((x) => x.boxes);
  for (const side of ['left', 'right'] as const) {
    const on = hinges.filter((h) => h.edge === side);
    if (!on.length) continue;
    for (const h of on) {
      // The stile the door hangs on: the one whose edge is nearest the door's hinge edge
      const st = stiles.filter((b) => h.ys.every((y) => y >= b.min[1] - 0.01 && y <= b.min[1] + b.size[1] + 0.01))
        .sort((a, b) => Math.min(Math.abs(a.min[0] - h.x), Math.abs(a.min[0] + a.size[0] - h.x)) - Math.min(Math.abs(b.min[0] - h.x), Math.abs(b.min[0] + b.size[0] - h.x)))[0];
      const sx0 = st ? st.min[0] : h.x - 0.75, sx1 = st ? st.min[0] + st.size[0] : h.x + 0.75;
      for (const y of h.ys) {
        v.line(sx0, y, sx1, y, 'cut');
        v.circle(side === 'left' ? sx1 - Math.min(0.75, (sx1 - sx0) / 2) : sx0 + Math.min(0.75, (sx1 - sx0) / 2), y, Math.max(0.12, v.p(0.018)), 'f');
      }
    }
    const ys = [...new Set(on.flatMap((h) => h.ys).map((y) => +y.toFixed(4)))].sort((a, b) => a - b);
    v.chainV([y0, ...ys], side === 'left' ? x0 : x1, side === 'left' ? -0.75 : 0.75);
  }
  return { svg: v.svg(), scale: perFoot };
}

/** A door or drawer front on the front elevation, in cabinet inches (x from the left, y from the floor). */
export type FrontBox = { name: string; role: 'door' | 'drawerFront'; x0: number; y0: number; w: number; h: number };

/**
 * The cabinet's front straight on, fronts drawn solid: each front with its size, the front edges
 * chained across the top and up the right, the overall size, and hinge centers dimensioned up the
 * hinge edge. Geometry comes from the cabinet's parts (the same parts the cut list uses). The notes
 * say how the fronts sit and name what isn't drawn rather than guessing it.
 */
export function frontElevation(p: Project, c: Cabinet, frame: Frame): { svg: string; scale: number; notes: string[]; fronts: FrontBox[]; extent: { x0: number; y0: number; x1: number; y1: number } } {
  const parts = partsOf(p, c);
  const s = eff(c, p.settings);
  const fronts: FrontBox[] = parts.filter((x) => (x.role === 'door' || x.role === 'drawerFront') && x.boxes.length)
    .map((x) => {
      // A five-piece front is several boxes (stiles, rails, panel): the front is their outline
      const b = x.boxes, fx0 = Math.min(...b.map((q) => q.min[0])), fy0 = Math.min(...b.map((q) => q.min[1]));
      return { name: x.name, role: x.role as FrontBox['role'], x0: fx0, y0: fy0, w: Math.max(...b.map((q) => q.min[0] + q.size[0])) - fx0, h: Math.max(...b.map((q) => q.min[1] + q.size[1])) - fy0 };
    });
  const caseParts = parts.filter((x) => ['side', 'top', 'bottom', 'toekick', 'stile', 'rail', 'endPanel'].includes(x.role ?? ''));
  // The overall size is the cabinet's own (toe kick returns on an exposed end don't widen it), and takes in any front past it
  const x0 = Math.min(0, ...fronts.map((f) => f.x0)), x1 = Math.max(c.width, ...fronts.map((f) => f.x0 + f.w));
  const y0 = Math.min(0, ...fronts.map((f) => f.y0)), y1 = Math.max(c.height, ...fronts.map((f) => f.y0 + f.h));
  const perFoot = fitScale(x1 - x0, y1 - y0, frame.w - 2.2, frame.h - 1.9);
  const v = new View(frame, { x0, y0, x1, y1 }, perFoot);
  const hasFrame = caseParts.some((x) => x.material === 'faceframe' && (x.role === 'stile' || x.role === 'rail'));
  // The case behind: face frame members visible, a frameless box's edges hidden behind its fronts
  // A run-length part carried on this cabinet (the toe-kick skin) is drawn only across this cabinet
  for (const part of caseParts) for (const b0 of part.boxes) { const x0 = Math.max(b0.min[0], 0), x1 = Math.min(b0.min[0] + b0.size[0], c.width); if (x1 <= x0) continue; const b = { ...b0, min: [x0, b0.min[1], b0.min[2]] as [number, number, number], size: [x1 - x0, b0.size[1], b0.size[2]] as [number, number, number] }; v.rect(b.min[0], b.min[1], b.size[0], b.size[1], part.role === 'stile' || part.role === 'rail' || part.role === 'toekick' || part.role === 'endPanel' ? 'o' : 'hid'); }
  for (const ap of placedAppliances(c, p.settings)) {
    v.rect(ap.min[0], ap.min[1], ap.size[0], ap.size[1], 'hid');
    v.text(ap.min[0] + ap.size[0] / 2, ap.min[1] + ap.size[1] / 2, applianceName(ap.a).toUpperCase(), 0.09, 'middle', 'dt');
  }
  // Fronts solid, each with its size (width × height)
  for (const f of fronts) {
    v.rect(f.x0, f.y0, f.w, f.h, 'o');
    v.text(f.x0 + f.w / 2, f.y0 + f.h / 2 - v.p(0.03), `${dimText(f.w)} × ${dimText(f.h)}`, f.h * v.k < 0.2 ? 0.06 : 0.08, 'middle', 'dt');
  }
  v.chainH([x0, x1, ...fronts.flatMap((f) => [f.x0, f.x0 + f.w])], y1, 0.3);
  v.chainV([y0, y1, ...fronts.flatMap((f) => [f.y0, f.y0 + f.h])], x1, 0.3);
  v.dimH(x0, x1, y0, -0.35);
  v.dimV(y0, y1, x0, -0.35);
  // Hinge centers: a tick in from the hinge edge at each, chained up that side from the bottom
  const hinges = doorHinges(p, c, parts);
  for (const side of ['left', 'right'] as const) {
    const on = hinges.filter((h) => h.edge === side);
    for (const h of on) for (const y of h.ys) v.line(h.x, y, h.x + (side === 'left' ? 1 : -1) * Math.min(2, v.p(0.12)), y, 'cut');
    const ys = [...new Set(on.flatMap((h) => h.ys).map((y) => +y.toFixed(4)))].sort((a, b) => a - b);
    if (ys.length) v.chainV([y0, ...ys], side === 'left' ? x0 : x1, side === 'left' ? -0.75 : 0.75);
  }
  // How the fronts sit, measured from the drawing itself, and what this view leaves to others
  const notes: string[] = [];
  const left = fronts.length ? Math.min(...fronts.map((f) => f.x0)) - x0 : 0, right = fronts.length ? x1 - Math.max(...fronts.map((f) => f.x0 + f.w)) : 0, top = fronts.length ? y1 - Math.max(...fronts.map((f) => f.y0 + f.h)) : 0;
  if (!fronts.length) notes.push('No doors or drawer fronts: the case front is shown.');
  else if (s.doorMount === 'inset') notes.push(`Inset fronts, flush with the face frame: at least ${dimText(s.insetReveal)} reveal around each front; a pair is cut to a whole 1/16" and its three gaps share the rest.`);
  else notes.push(`${hasFrame ? 'Overlay fronts on a face frame' : 'Frameless, full overlay'}: ${dimText(s.doorGap)} between fronts that meet.`);
  if (fronts.length) notes.push(`Fronts start ${dimText(left)} in from the cabinet’s left edge, ${dimText(right)} from its right and ${dimText(top)} down from its top (measured from the parts).`);
  if (hinges.length) notes.push('Hinge centers are dimensioned up the hinge edge from the bottom of the cabinet (the shop’s hinge spacing, as on the hardware list). The cup’s setback from the door edge isn’t drawn: bore from the hinge maker’s template.');
  if (parts.some((x) => x.role === 'door' && x.name === 'Lift-up door')) notes.push('Lift-up door: the lift mechanism’s position isn’t determined here; follow the maker’s template.');
  if (fronts.length) notes.push('Pulls and knobs: not located on this view; see the hardware list.');
  if (placedAppliances(c, p.settings).length) notes.push('Appliance openings are dashed; size them from the appliance’s installation sheet.');
  return { svg: v.svg(), scale: perFoot, notes, fronts, extent: { x0, y0, x1, y1 } };
}

/** A section through the cabinet, cut at its middle and seen from the left: depth, toe kick, box, face frame, door. */
/** Ovolo on the sub-crown's bottom front edge: no deeper than the fillets' 1/4" limit, nor half its thickness. */
export const OVOLO_R = 0.25;
/**
 * The sub-crown in section, from the model's crown build: its back on the face frame, its face flush
 * with the doors, the ovolo (when the fillets are moulded) on its bottom front edge. Null without one.
 */
export function subCrownSection(c: Cabinet, s: Project['settings']): { pts: [number, number][]; z0: number; y0: number; t: number; h: number; r: number; profile?: string } | null {
  const L = crownLayout(c, s);
  if (!(L.subT > 0)) return null;
  const z0 = L.back, y0 = L.subBottom, t = L.subT, h = L.build.subCrown;
  const profile = c.seamCover?.profile;
  const r = profile ? Math.min(OVOLO_R, t / 2) : 0;
  const pts: [number, number][] = [[z0, y0]];
  if (r > 0) {
    const cz = z0 + t - r, cy = y0 + r;
    for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI / 2; pts.push([cz + r * Math.sin(a), cy - r * Math.cos(a)]); }
  } else pts.push([z0 + t, y0]);
  pts.push([z0 + t, y0 + h], [z0, y0 + h]);
  return { pts, z0, y0, t, h, r, profile };
}

export function sideSection(p: Project, c: Cabinet, frame: Frame): { svg: string; scale: number } {
  const parts = partsOf(p, c);
  // Cut through the middle of the first opening, clear of a center stile
  const stiles = parts.filter((x) => x.role === 'stile').flatMap((x) => x.boxes).sort((a, b) => a.min[0] - b.min[0]);
  // A third of the way into the first opening: through a door, not the gap between a pair
  const cx = stiles.length >= 2 ? stiles[0].min[0] + stiles[0].size[0] + (stiles[1].min[0] - stiles[0].min[0] - stiles[0].size[0]) * 0.3 : c.width * 0.3;
  const all = parts.flatMap((part) => part.boxes.map((b) => ({ part, b })));
  // Mouldings on the front, in profile (baseboard and cap, crown, light rail), to draw after the cut
  const moldPcs = cabinetMoldings(c, eff(c, p.settings), resolveEnds(p.room, p.cabinets, c)).flatMap((pc) => {
    const prof = pc.along === 'x' && pc.facing === 'front' ? profileByNum(pc.num) : undefined;
    if (!prof) return [];
    return [{ pc, prof, pts: mountShape(prof).pts.map(([u, q]) => [pc.z + u, pc.y + (pc.hang ? -q : q)] as [number, number]) }];
  });
  const molds = moldPcs.map((m) => m.pts);
  const mz = molds.flat().map(([z]) => z), my = molds.flat().map(([, y]) => y);
  const subAll = subCrownSection(c, eff(c, p.settings));
  const zMax = Math.max(c.depth, ...all.map(({ b }) => b.min[2] + b.size[2]), ...mz, subAll ? subAll.z0 + subAll.t : 0);
  const yMax = Math.max(c.height, ...all.map(({ b }) => b.min[1] + b.size[1]), ...my, subAll ? subAll.y0 + subAll.h : 0);
  const perFoot = fitScale(zMax, yMax, frame.w - 2.2, frame.h - 1.9);
  const v = new View(frame, { x0: 0, y0: 0, x1: zMax, y1: yMax }, perFoot);
  // The near side of the case, as a ghost
  for (const { part, b } of all) if (part.role === 'side' && b.min[0] < c.width / 2) v.rect(b.min[2], b.min[1], b.size[2], b.size[1], 'ghost');
  for (const part of parts) for (const s of part.shapes ?? []) if (s.along === 'z' && s.min[0] < c.width / 2 && !(s.min[0] <= cx && cx <= s.min[0] + s.thickness)) v.poly(s.outline.map(([u, q]) => [s.min[2] + u, s.min[1] + q]), 'ghost');
  // Shaped pieces the cut passes through (a top tilted to a sloped ceiling)
  for (const part of parts) for (const s of part.shapes ?? []) if (s.along === 'z' && s.min[0] <= cx && cx <= s.min[0] + s.thickness) v.poly(s.outline.map(([u, q]) => [s.min[2] + u, s.min[1] + q]), 'cut');
  // What the cut passes through
  const cut = all.filter(({ b }) => b.min[0] <= cx && cx <= b.min[0] + b.size[0]).sort((a, b) => a.b.min[0] - b.b.min[0]);
  // The sub-crown is carried by the first cabinet of a run, so draw it from the crown build on every case
  const sub = subCrownSection(c, eff(c, p.settings));
  for (const { part, b } of cut) if (!(sub && /^Sub-crown/.test(part.name))) v.rect(b.min[2], b.min[1], b.size[2], b.size[1], part.role === 'door' || part.role === 'drawerFront' || part.role === 'counter' ? 'o' : 'cut');
  if (sub) {
    v.poly(sub.pts, 'cut');
    v.text(-v.p(0.08), sub.y0 + sub.h / 2 + v.p(0.05), `Sub-crown ${dimText(sub.t)} × ${dimText(sub.h)}`, 0.065, 'end', 'dt');
    v.text(-v.p(0.08), sub.y0 + sub.h / 2 - v.p(0.05), sub.profile ? `${sub.profile} bottom edge; see build-up` : 'see crown build-up', 0.065, 'end', 'dt');
  }
  for (const part of parts) for (const s of part.shapes ?? []) if (s.along === 'x' && s.min[0] <= cx) {
    const pts = s.outline;
    const top = Math.max(...pts.map((q) => q[1]));
    v.rect(s.min[2], s.min[1], s.thickness, top, 'cut');
  }
  for (const pts of molds) v.poly(pts, 'cut');
  // Name the base moulding and the platform, small, out in front of the cabinet
  for (const { pc, prof, pts } of moldPcs) {
    if (pc.kind !== 'baseMold') continue;
    const top = Math.max(...pts.map(([, y]) => y)), front = Math.max(...pts.map(([z]) => z));
    const nm = profileLabel(prof);
    v.text(front + v.p(0.3), (pc.y + top) / 2, /base/i.test(nm) ? nm : `${nm} ${pc.y < 0.01 ? 'baseboard' : 'base cap'}`, 0.07, 'start', 'dt');
    if (pc.y < 0.01) v.dimV(0, top, front, 0.75);
  }
  const plat = parts.find((x) => x.name === 'Platform runner');
  if (plat) v.text(c.depth / 2, plat.width / 2, `${dimText(plat.width)} leveled platform`, 0.07, 'middle', 'dt');
  // A separate base under the run: its height, its depth, and the gap to shim at the wall
  const rb = baseOf(c);
  if (rb.style === 'baseboard' && rb.runBase && (rb.platform ?? 0) > 0) {
    const ph = rb.platform!, set = rb.setBack ?? 0.5;
    if (!parts.some((x) => /^Base (front|back) rail/.test(x.name))) {
      // Carried on the first cabinet of the run: drawn here too so every section shows it
      v.rect(set, 0, 0.75, ph, 'o'); v.rect(c.depth - 0.75, 0, 0.75, ph, 'o');
    }
    v.text(-v.p(0.08), ph / 2, `${dimText(ph)} base, ${dimText(set)} off wall`, 0.065, 'end', 'dt');
  }
  v.line(-2, 0, zMax + 2, 0, 'heavy');
  // Depths along the bottom and top, heights on the front
  const s = eff(c, p.settings);
  const ffFront = c.depth;
  const boxD = c.depth - s.ffThickness;
  v.dimH(0, ffFront, 0, -0.35, `${dimText(ffFront)} to face frame`);
  // On its own line below, so it never prints over the depth to the face frame
  if (zMax - ffFront > 0.1) v.dimH(ffFront, zMax, 0, -0.65);
  v.dimH(0, boxD, yMax, 0.35, `${dimText(boxD)} box`);
  const kick = parts.find((x) => x.name === 'Toe kick skin');
  const ys = [0, c.height, yMax];
  if (kick) ys.push(kick.boxes[0].min[1] + kick.boxes[0].size[1]);
  const bottom = parts.find((x) => x.name === 'Bottom')?.boxes[0];
  const top = parts.find((x) => x.name === 'Top')?.boxes[0];
  if (bottom) ys.push(bottom.min[1] + bottom.size[1]);
  if (top) ys.push(top.min[1]);
  v.chainV(ys, zMax, 0.35);
  const rail = topRailSection(cut.map(({ part, b }) => ({ name: part.name, role: part.role, boxes: [b] })));
  if (rail) {
    const distance = Math.abs(rail.reveal);
    const size = Math.abs(distance * 32 - Math.round(distance * 32)) < 1e-6 ? dimText(distance) : `${Number(distance.toFixed(4))}"`;
    const label = rail.reveal > 0 ? `${size} inside reveal` : `${size} above underside`;
    if (Math.abs(rail.reveal) >= 0.01) v.dimV(rail.railBottom, rail.inside, zMax, 0.82, label);
    else v.text(v.p(0.85) + zMax, rail.inside, 'No inside reveal', 0.072, 'middle', 'dt', -90);
    if (rail.reveal < MIN_TOP_RAIL_REVEAL - 1e-6) v.text(zMax / 2, rail.railBottom - v.p(0.23), 'TOP RAIL: BELOW 1/2" MINIMUM — DO NOT CUT', 0.09, 'middle', 'dt');
  }
  if (kick) v.dimH(kick.boxes[0].min[2] + kick.boxes[0].size[2], ffFront, kick.boxes[0].size[1], 0.25, `${dimText(ffFront - kick.boxes[0].min[2] - kick.boxes[0].size[2])} kick`);
  return { svg: v.svg(), scale: perFoot };
}

/** Shelf pin layout used on the side panel drawings: 5 mm holes on 32 mm centers, rows set in from front and back. */
export const PINS = { pitch: 32 / 25.4, inset: 1.5, clear: 2 };

/**
 * The left side as it goes on the bench, inside face up, front edge to the right: the dados and
 * rabbets it takes, the shelf pin rows, the toe notch, all dimensioned from the bottom and the back.
 * The right side is its mirror. Null for pieces with no case sides (pilasters, shelves, mantels).
 */
export function sidePanelLayout(p: Project, c: Cabinet, frame: Frame): { svg: string; scale: number; notes: string[] } | null {
  if (c.kind === 'pilaster' || c.kind === 'shelf' || c.kind === 'mantel' || c.corner) return null;
  const parts = partsOf(p, c);
  const sides = parts.filter((x) => x.role === 'side').map((x) => ({ part: x, x0: Math.min(...x.boxes.map((b) => b.min[0])) })).sort((a, b) => a.x0 - b.x0);
  if (!sides.length || !sides[0].part.boxes.length) return null;
  const side = sides[0].part;
  const inner = Math.min(...side.boxes.map((b) => b.min[0] + b.size[0]));
  const H = Math.max(...side.boxes.map((b) => b.min[1] + b.size[1]));
  const Y0 = Math.min(...side.boxes.map((b) => b.min[1]));
  const D = Math.max(...side.boxes.map((b) => b.min[2] + b.size[2]));
  const perFoot = fitScale(D, H - Y0, frame.w - 1.6, frame.h - 1.2);
  const v = new View(frame, { x0: 0, y0: Y0, x1: D, y1: H }, perFoot);
  const notes: string[] = [];
  const st = eff(c, p.settings);
  const dd = st.dadoDepth;
  // The panel
  const shaped = (side.shapes ?? []).find((sh) => sh.along === 'z');
  if (shaped) v.poly(shaped.outline.map(([u, q]) => [u, shaped.min[1] + q]), 'o');
  else for (const b of side.boxes) v.rect(b.min[2], b.min[1], b.size[2], b.size[1], 'o');
  // What lands on its inside face
  const touching = parts.filter((x) => x !== side && x.role !== 'side' && x.boxes.some((b) => Math.abs(b.min[0] - inner) < 0.05 && b.size[0] > 1));
  const joints: { y0: number; y1: number; z0: number; z1: number; kind: 'dado' | 'rabbet'; name: string }[] = [];
  const pinShelves: number[] = [];
  for (const x of touching) {
    const b = x.boxes.find((bb) => Math.abs(bb.min[0] - inner) < 0.05)!;
    const note = x.note ?? '';
    // The case top by where it sits on this side: flush with the side's top it's in a rabbet, below it a dado
    if (x.role === 'top') { const flush = Math.abs(b.min[1] + b.size[1] - H) < 1e-3; joints.push({ y0: b.min[1], y1: b.min[1] + b.size[1], z0: b.min[2], z1: b.min[2] + b.size[2], kind: flush ? 'rabbet' : 'dado', name: x.name }); continue; }
    if (/dado/i.test(note) || x.role === 'bottom') joints.push({ y0: b.min[1], y1: b.min[1] + b.size[1], z0: b.min[2], z1: b.min[2] + b.size[2], kind: 'dado', name: x.name });
    else if (/rabbet/i.test(note) && x.role !== 'back') joints.push({ y0: b.min[1], y1: b.min[1] + b.size[1], z0: b.min[2], z1: b.min[2] + b.size[2], kind: 'rabbet', name: x.name });
    else if (x.role === 'shelf') pinShelves.push(b.min[1]);
  }
  for (const j of joints) {
    v.rect(j.z0, j.y0, j.z1 - j.z0, j.y1 - j.y0, 'cut');
    const stopped = j.kind === 'dado' && D - j.z1 > 0.3;
    if (stopped) v.text(j.z1 + v.p(0.04), (j.y0 + j.y1) / 2 - v.p(0.03), `stop ${dimText(D - j.z1)}`, 0.065, 'start', 'dt');
  }
  // The back rabbet runs the height of the back
  const back = parts.find((x) => x.role === 'back');
  if (back?.boxes[0]) {
    const bb = back.boxes[0];
    const rw = bb.min[2] + bb.size[2];
    v.rect(0, bb.min[1], rw, Math.min(H, bb.min[1] + bb.size[1]) - bb.min[1], 'hid');
    notes.push(`Back rabbet on the inside face at the back edge: ${dimText(rw)} in from the back edge, ${dimText(dd)} deep into the side${bb.min[1] > Y0 + 0.05 ? `, from ${dimText(bb.min[1] - Y0)} up to the top` : ', full height'}`);
  }
  // Shelf pin rows between the fixed parts above and below each adjustable shelf
  const fixedYs = joints.map((j) => [j.y0, j.y1] as const).sort((a, b) => a[0] - b[0]);
  const zones = new Map<string, [number, number, number]>();
  for (const y of pinShelves) {
    const below = fixedYs.filter((f) => f[1] <= y + 0.01).pop();
    const above = fixedYs.find((f) => f[0] >= y + 0.5);
    const lo = (below ? below[1] : Y0) + PINS.clear, hi = (above ? above[0] : H) - PINS.clear;
    if (hi > lo) zones.set(`${lo.toFixed(3)}|${hi.toFixed(3)}`, [lo, hi, below ? below[1] : Y0]);
  }
  const rw0 = back?.boxes[0] ? back.boxes[0].min[2] + back.boxes[0].size[2] : 0;
  const rows = [rw0 + PINS.inset, D - PINS.inset];
  let holes = 0;
  for (const [lo, hi, base] of zones.values()) {
    const n = Math.floor((hi - lo) / PINS.pitch) + 1;
    const start = lo + ((hi - lo) - (n - 1) * PINS.pitch) / 2;
    for (let i = 0; i < n; i++) for (const z of rows) v.circle(z, start + i * PINS.pitch, Math.max(0.1, v.p(0.012)), 'f');
    holes += n * rows.length;
    v.dimV(start, start + (n - 1) * PINS.pitch, rows[1], 0.22, `${n} holes`);
    v.dimV(base, start, rows[1], 0.22);
  }
  if (holes) notes.push(`Shelf pins: 5 mm holes on 32 mm centers, rows ${dimText(PINS.inset)} from the back rabbet and the front edge (${holes} a side)`);
  // Drawer slides: blocked out to the opening (inset) or screwed to the side (frameless): the runner's
  // bottom edge on each line, heights from the bottom of the side. Overlay jobs hang the runners on the
  // face frame and rear brackets instead, so the side takes nothing.
  const mount = slideMount(p, c);
  const slideYs = slideLines(p, c).filter((y) => y > Y0 && y < H);
  if (mount !== 'rear' && slideYs.length) {
    const block = blockingThickness(p, c, parts);
    for (const y of slideYs) {
      v.line(rw0, y, D, y, 'cut');
      v.text(rw0 + (D - rw0) / 2, y + v.p(0.03), mount === 'blocked' ? 'SLIDE ON BLOCKING' : 'SLIDE', 0.06, 'middle', 'dt');
    }
    v.chainV([Y0, ...slideYs], D, 0.75);
    notes.push(mount === 'blocked'
      ? `Drawer slides: block the side out flush with the face frame opening (blocking ${dimText(block)} thick, run from the back of the face frame to the back), then screw the runners to the blocking with their bottom edge on the lines: ${slideYs.map((y) => dimText(y - Y0)).join(', ')} up from the bottom of the side (level with the top of the rail under each drawer)`
      : `Drawer slides: runners screwed to the side, bottom edge on the lines: ${slideYs.map((y) => dimText(y - Y0)).join(', ')} up from the bottom of the side`);
  }
  // Toe notch
  const foot = side.boxes.length > 1 ? side.boxes.find((b) => b.min[1] <= Y0 + 0.01 && b.min[2] + b.size[2] < D - 0.05) : null;
  if (foot) {
    const top = foot.min[1] + foot.size[1];
    v.dimH(foot.min[2] + foot.size[2], D, Y0, -0.3, `${dimText(D - foot.min[2] - foot.size[2])} notch`);
    v.dimV(Y0, top, D, 0.42, `${dimText(top - Y0)} kick`);
  }
  // Heights on the back edge: to the bottom of each dado and rabbet; overall height and depth
  v.chainV([Y0, ...joints.map((j) => j.y0), H], 0, -0.3);
  v.dimV(Y0, H, 0, -0.62, `${dimText(H - Y0)} side`);
  v.dimH(0, D, H, 0.3, `${dimText(D)}`);
  if (rw0) v.dimH(0, rw0, H, 0.12);
  const dados = joints.filter((j) => j.kind === 'dado');
  if (dados.length) notes.push(`Dados ${dimText(dd)} deep for ${[...new Set(dados.map((j) => j.name.toLowerCase()))].join(', ')}; heights to the bottom of each`);
  const rabbets = joints.filter((j) => j.kind === 'rabbet');
  if (rabbets.length) notes.push(`Rabbets ${dimText(dd)} deep across the top for the ${[...new Set(rabbets.map((j) => j.name.toLowerCase()))].join(' and ')}`);
  // The other side: a true mirror only when it's the same piece. Under a tall top rail an exposed side runs
  // to the top (a dado for the case top) and a hidden one stops at the case top (a rabbet), so say how it differs
  const other = sides[1]?.part;
  if (other && (other.name !== side.name || Math.abs(other.length - side.length) > 1 / 32)) {
    const oTop = Math.max(...other.boxes.map((b) => b.min[1] + b.size[1]));
    const topPart = parts.find((x) => x.role === 'top');
    const tTop = topPart?.boxes.length ? Math.max(...topPart.boxes.map((b) => b.min[1] + b.size[1])) : null;
    const joint = tTop == null ? '' : Math.abs(oTop - tTop) < 1e-3 ? `, with a ${dimText(dd)} rabbet across its top for the top` : `, with a ${dimText(dd)} dado for the top`;
    notes.push(`Right side is not the mirror: ${other.name.toLowerCase()}, ${dimText(other.length)} long${joint}; its other joints mirror this one at the same heights`);
  } else notes.push('Right side is the mirror image');
  return { svg: v.svg(), scale: perFoot, notes };
}

/** Parts for one cabinet, identical ones counted together. */
export function partRows(parts: Part[]) {
  const rows = new Map<string, { part: Part; qty: number }>();
  for (const part of parts) {
    const key = [part.name, part.length, part.width, part.thickness, part.material, part.note ?? ''].join('|');
    const r = rows.get(key);
    if (r) r.qty++; else rows.set(key, { part, qty: 1 });
  }
  return [...rows.values()];
}

/** The ceiling looking up, drawn as a plan (back wall at the top): beams, perimeter fascia, coffer sizes. */
export function ceilingPlan(p: Project, frame: Frame, show: { lights?: boolean; centers?: boolean; /** For the electrician: each light's center dimensioned from the walls, and the walls named. */ lightDims?: boolean } = {}): { svg: string; scale: number } {
  const { width: W, depth: D } = p.room;
  const T = 4.5;
  const c = cofferOf(p);
  const L = cofferLayout(p, c);
  const perFoot = fitScale(W + 2 * T, D + 2 * T, frame.w - 1.8, frame.h - 1.9);
  const v = new View(frame, { x0: -T, y0: -T, x1: W + T, y1: D + T }, perFoot, false);
  v.rect(-T, -T, W + 2 * T, T, 'wall'); v.rect(-T, D, W + 2 * T, T, 'wall');
  v.rect(-T, 0, T, D, 'wall'); v.rect(W, 0, T, D, 'wall');
  if (c.perimeter) {
    const Pb = perimOf(c, 'back'), Pf = perimOf(c, 'front'), Pl = perimOf(c, 'left'), Pr = perimOf(c, 'right');
    v.rect(0, 0, W, Pb, 'ghost'); v.rect(0, D - Pf, W, Pf, 'ghost'); v.rect(0, Pb, Pl, D - Pb - Pf, 'ghost'); v.rect(W - Pr, Pb, Pr, D - Pb - Pf, 'ghost');
  }
  const f = L.field;
  for (const b of L.beamsZ) v.rect(f.x0, b.a, f.x1 - f.x0, b.b - b.a, 'ghost');
  for (const b of L.beamsX) v.rect(b.a, f.z0, b.b - b.a, f.z1 - f.z0, 'ghost');
  // The soffit's recessed bottom, inside each beam's fascias
  const t = c.fascia;
  for (const b of L.beamsZ) v.line(f.x0, b.a + t, f.x1, b.a + t, 'thin'), v.line(f.x0, b.b - t, f.x1, b.b - t, 'thin');
  for (const b of L.beamsX) v.line(b.a + t, f.z0, b.a + t, f.z1, 'thin'), v.line(b.b - t, f.z0, b.b - t, f.z1, 'thin');
  for (const k of coffers(p, c)) {
    v.rect(k.x0, k.z0, k.x1 - k.x0, k.z1 - k.z0, c.beadboard ? 'f' : 'f');
    if (c.beadboard) for (let x = k.x0 + 3.5; x < k.x1 - 1; x += 3.5) v.line(x, k.z0 + 2, x, k.z1 - 2, 'thin');
    // The size under the light when the lights show, so the two don't overlap
    v.text((k.x0 + k.x1) / 2, (k.z0 + k.z1) / 2 + v.p(show.lights ? 0.2 : 0.035), `${dimText(k.x1 - k.x0)} × ${dimText(k.z1 - k.z0)}`, 0.085, 'middle', 'dt');
  }
  // Recessed lights, a circle with a cross at each can
  if (show.lights) for (const s of canSpots(p)) {
    v.circle(s.x, s.z, 2.5, 'f');
    v.line(s.x - 3.5, s.z, s.x + 3.5, s.z, 'thin'); v.line(s.x, s.z - 3.5, s.x, s.z + 3.5, 'thin');
  }
  // For the electrician: the walls named, and every light center dimensioned from the walls (along the bottom
  // from the left wall, down the right from the back wall), each step and running from the wall
  if (show.lightDims) {
    for (const w of ['back', 'front'] as const) v.text(W / 2, (w === 'back' ? -T / 2 : D + T / 2) + v.p(0.025), `${wallNames[w].toUpperCase()}`, 0.07, 'middle', 'dt');
    v.text(-T / 2, D / 2 + v.p(0.025), 'L', 0.07, 'middle', 'dt'); v.text(W + T / 2, D / 2 + v.p(0.025), 'R', 0.07, 'middle', 'dt');
    const spots = canSpots(p);
    const round = (n: number) => Math.round(n * 16) / 16;
    const xs = [...new Set(spots.map((q) => round(q.x)))].sort((a, b) => a - b), zs = [...new Set(spots.map((q) => round(q.z)))].sort((a, b) => a - b);
    for (const x of xs) v.line(x, D + T / 4, x, D + T, 'cutline');
    for (const z of zs) v.line(W + T / 4, z, W + T, z, 'cutline');
    // The chain gives the first one from the wall; running dimensions for the rest
    if (xs.length) { v.chainH([0, W, ...xs], D + T, -0.3); xs.slice(1).forEach((x, i) => v.dimH(0, x, D + T, -0.62 - i * 0.3, `${dimText(x)} to center`)); }
    if (zs.length) { v.chainV([0, D, ...zs], W + T, 0.3); zs.slice(1).forEach((z, i) => v.dimV(0, z, W + T, 0.62 + i * 0.3, `${dimText(z)} to center`)); }
    // Each light numbered as in the sheet's table: back to front, left to right
    [...spots].sort((a, b) => a.z - b.z || a.x - b.x).forEach((q, i) => v.text(q.x + 4.5, q.z - 2.5, `${i + 1}`, 0.09, 'start', 'lbl'));
  }
  // Beam centerlines, dimensioned from the walls along the bottom and the right
  if (show.centers && !show.lightDims) {
    const cx = L.beamsX.map((b) => (b.a + b.b) / 2), cz = L.beamsZ.map((b) => (b.a + b.b) / 2);
    for (const x of cx) { v.line(x, -T / 2, x, D + T / 2, 'cutline'); v.text(x, D + T + v.p(0.12), 'CL', 0.07, 'middle', 'dt'); }
    for (const z of cz) { v.line(-T / 2, z, W + T / 2, z, 'cutline'); v.text(W + T + v.p(0.12), z + v.p(0.03), 'CL', 0.07, 'middle', 'dt'); }
    if (cx.length) v.chainH([0, W, ...cx], D + T, -0.3);
    if (cz.length) v.chainV([0, D, ...cz], W + T, 0.3);
  }
  // Coffers and beams across the top and down the left, then the room
  v.chainH([0, W, f.x0, f.x1, ...L.beamsX.flatMap((b) => [b.a, b.b])], -T, 0.3);
  v.dimH(0, W, -T, 0.65, undefined, true);
  v.chainV([0, D, f.z0, f.z1, ...L.beamsZ.flatMap((b) => [b.a, b.b])], -T, -0.3);
  v.dimV(0, D, -T, -0.65, undefined, true);
  const nx = show.lightDims ? Math.max(0, new Set(canSpots(p).map((q) => Math.round(q.x * 16))).size - 1) : 0;
  v.text(W / 2, D + T + v.p(show.lightDims ? 0.75 + nx * 0.3 : show.centers ? 0.75 : 0.45), show.lightDims ? 'LIGHTING PLAN (REFLECTED CEILING)' : 'REFLECTED CEILING PLAN', 0.14, 'middle', 'lbl');
  return { svg: v.svg(), scale: perFoot };
}

/** A section through one beam, large: nailer, fascias, the soffit (tongue in a dado, or hung below with a corner bead), crown and bead. */
export function beamSection(p: Project, frame: Frame): { svg: string; scale: number } {
  const c = cofferOf(p);
  const B = c.beamWidth, t = c.fascia, drop = c.drop;
  const crown = profileByNum(c.crown);
  const cm = crown ? mountShape(crown) : null;
  const ext = (cm?.depth ?? 0) + 1.5;
  // Room on paper for the callouts (about 2.3"), whatever the scale, so they stay on the sheet on letter too
  const LABELS = 2.3;
  const perFoot = fitScale(B + 2 * ext, drop + 2, frame.w - 1.6 - LABELS, frame.h - 1.4);
  const v = new View(frame, { x0: -ext, y0: -1, x1: B + ext + (LABELS * 12) / perFoot, y1: drop + 1 }, perFoot);
  // y = 0 at the bottom of the beam, up to the ceiling at the drop
  v.line(-ext, drop, B + ext, drop, 'heavy');
  v.rect(t, drop - c.nailer, B - 2 * t, c.nailer, 'ghost');
  const bead = profileByNum(c.bead);
  if (c.joint === 'bead') {
    const g = beadCorner(c);
    v.rect(0, g, t, drop - g, 'cut');
    v.rect(B - t, g, t, drop - g, 'cut');
    v.rect(t, 0, B - 2 * t, c.soffit, 'cut');
    // Blocking between the soffit and the nailer
    const bh = drop - c.nailer - c.soffit;
    if (bh > 0.25) { v.rect(t, c.soffit, B - 2 * t, bh, 'ghost'); v.text(B / 2, c.soffit + bh / 2 - v.p(0.03), '2x blocking', 0.085, 'middle', 'dt'); }
    // The bead fills the square corner under each fascia, its back against the fascia and the soffit edge
    if (bead) {
      const bm = bead.shape && bead.sw && bead.sh ? bead.shape : [[0, 0], [bead.t, 0], [bead.t, bead.w], [0, bead.w]] as [number, number][];
      v.poly(bm.map(([x, y]) => [t - x, g - y]), 'o');
      v.poly(bm.map(([x, y]) => [B - t + x, g - y]), 'o');
    }
    if (cm) {
      v.poly(cm.pts.map(([u, q]) => [-u, drop - cm.height + q]), 'o');
      v.poly(cm.pts.map(([u, q]) => [B + u, drop - cm.height + q]), 'o');
    }
    v.chainV([0, g, drop - (cm?.height ?? 0)].filter((y, i, a) => i === 0 || y > a[i - 1] + 0.05), -ext, -0.3);
  } else {
    const dy0 = c.reveal, dy1 = c.reveal + c.tongue;
    // Fascias, each with its dado on the inside face
    v.poly([[0, 0], [t, 0], [t, dy0], [t - c.tongueDepth, dy0], [t - c.tongueDepth, dy1], [t, dy1], [t, drop], [0, drop]], 'cut');
    v.poly([[B - t, 0], [B, 0], [B, drop], [B - t, drop], [B - t, dy1], [B - t + c.tongueDepth, dy1], [B - t + c.tongueDepth, dy0], [B - t, dy0]], 'cut');
    // Soffit: full thickness between the fascias, tongues on its bottom face into the dados
    v.poly([[t - c.tongueDepth, dy0], [B - t + c.tongueDepth, dy0], [B - t + c.tongueDepth, dy1], [B - t, dy1], [B - t, c.reveal + c.soffit], [t, c.reveal + c.soffit], [t, dy1], [t - c.tongueDepth, dy1]], 'cut');
    // Crown on each outside face, against the ceiling
    if (cm) {
      v.poly(cm.pts.map(([u, q]) => [-u, drop - cm.height + q]), 'o');
      v.poly(cm.pts.map(([u, q]) => [B + u, drop - cm.height + q]), 'o');
    }
    if (bead) {
      const bm = mountShape(bead);
      v.poly(bm.pts.map(([u, q]) => [-u, q]), 'o');
      v.poly(bm.pts.map(([u, q]) => [B + u, q]), 'o');
    }
    v.chainV([0, c.reveal, c.reveal + c.soffit], -ext, -0.3);
  }
  v.dimH(0, B, 0, -0.35, `${dimText(B)} beam`);
  v.dimH(t, B - t, drop - c.nailer, 0.25, `${dimText(B - 2 * t)} nailer`);
  // What each piece is, out to the right
  const lx = B + ext + v.p(0.7);
  const callouts: [number, number, string][] = [
    [B - t / 2, drop * 0.55, `Fascia, ${dimText(t)} ${(c.species ?? 'poplar').toLowerCase()}`],
    [B / 2, c.joint === 'bead' ? c.soffit / 2 : c.reveal + c.soffit / 2, c.joint === 'bead' ? 'Soffit on blocking' : `Soffit, ${dimText(c.tongue)} tongue in a dado`],
    [B / 2, drop - c.nailer / 2, '2x nailer to the ceiling framing'],
    ...(cm ? [[B + cm.depth * 0.5, drop - cm.height * 0.5, `Crown, ${profileLabel(crown!)}`] as [number, number, string]] : []),
  ];
  callouts.sort((a, b) => b[1] - a[1]).forEach(([x, y, text], i) => {
    const ty = drop + v.p(0.1) - i * v.p(0.22);
    v.line(x, y, lx, ty, 'thin');
    v.circle(x, y, v.p(0.012), 'hw');
    v.text(lx + v.p(0.04), ty - v.p(0.03), text, 0.085, 'start', 'dt');
  });
  v.dimV(0, drop, B + ext, 0.3, `${dimText(drop)} drop`);
  v.text(B / 2, -v.p(0.75), 'BEAM SECTION', 0.12, 'middle', 'lbl');
  return { svg: v.svg(), scale: perFoot };
}

/** The end wall a mantel's side view looks toward: the nearer one; on a tie, the one with more doors and windows. */
export function mantelSideWall(p: Project, c: Cabinet, toward?: 'left' | 'right'): WallId {
  if (toward) return nextWall[c.wall][toward];
  const L = wallLength(p.room, c.wall), mid = c.offset + c.width / 2;
  if (Math.abs(mid - L / 2) > 1) return nextWall[c.wall][mid < L / 2 ? 'left' : 'right'];
  const n = (w: WallId) => (p.openings ?? []).filter((o) => o.wall === w).length;
  return n(nextWall[c.wall].left) >= n(nextWall[c.wall].right) ? nextWall[c.wall].left : nextWall[c.wall].right;
}

/**
 * A mantel from the side, looking toward an end wall: the end wall's elevation (its windows, trim and
 * ceiling) for the stretch nearest the mantel, with the mantel and chimney drawn from the side in front
 * of it, full height. Each depth is dimensioned from the wall: chimney, legs, base, shelf, mouldings,
 * overmantel; the heights up the open side.
 */
export function mantelSideView(p: Project, c: Cabinet, frame: Frame, toward?: 'left' | 'right', frac = 1 / 3): { svg: string; scale: number; side: WallId } {
  const room = p.room, H = room.height;
  const S = mantelSideWall(p, c, toward);
  const Ls = wallLength(room, S);
  // Where the mantel's wall falls along the end wall, and which way its depth runs there
  const o = wallTransform(room, S, 0).pos, ax = wallAxes[S];
  const t = wallTransform(room, c.wall, c.offset, c.wallInset).pos, cx = wallAxes[c.wall];
  const along = (lz: number) => { const rx = t[0] + (c.width / 2) * cx.along[0] + lz * cx.out[0], rz = t[2] + (c.width / 2) * cx.along[1] + lz * cx.out[1]; return (rx - o[0]) * ax.along[0] + (rz - o[2]) * ax.along[1]; };
  const z0 = -(c.wallInset ?? 0);
  const a0 = along(z0), dir = Math.sign(along(z0 + 10) - a0) || 1;
  const A = (z: number) => a0 + dir * (z - z0);
  // The features and how far each stands off the wall
  const parts = partsOf(p, c);
  const feats: { name: string; z: number; y0: number; y1: number }[] = [];
  for (const part of parts) for (const b of part.boxes) feats.push({ name: part.name, z: (c.wallInset ?? 0) + b.min[2] + b.size[2], y0: c.elevation + b.min[1], y1: c.elevation + b.min[1] + b.size[1] });
  for (const pc of cabinetMoldings(c, eff(c, p.settings), resolveEnds(p.room, p.cabinets, c))) {
    if (pc.along !== 'x' || pc.facing !== 'front') continue;
    const prof = profileByNum(pc.num); if (!prof) continue;
    const m = mountShape(prof);
    const y = pc.hang ? pc.y - m.height : pc.y;
    feats.push({ name: pc.label ?? (pc.kind === 'baseMold' ? 'Base cap' : pc.kind === 'crown' ? 'Crown' : 'Moulding'), z: (c.wallInset ?? 0) + pc.z + m.depth, y0: c.elevation + y, y1: c.elevation + y + m.height });
  }
  const deepest = Math.max(...feats.map((f) => f.z), 12);
  const span = Math.max(Ls * frac, deepest + 30);
  const x0 = dir > 0 ? a0 - 4.5 : a0 - span, x1 = dir > 0 ? a0 + span : a0 + 4.5;
  // The drawing on the left of the sheet, the table of depths on the right
  const df: Frame = { ...frame, w: frame.w * 0.64 };
  const perFoot = fitScale(x1 - x0 + 2, H + 2, df.w - 1.6, df.h - 0.9);
  const v = new View(df, { x0, y0: 0, x1, y1: H }, perFoot);
  // The end wall's elevation and everything seen from the side, clipped to the stretch shown
  const start = v.out.length;
  for (const b of wallAccentBoxes(p, S)) v.rect(b.min[0], b.min[1], b.size[0], b.size[1], 'thin');
  drawItems(v, elevationItems(p, S));
  drawItems(v, sideItems(p, S, 'side'));
  const clipId = `msclip-${c.id}`.replace(/[^\w-]/g, '');
  const cx0 = Math.min(A(z0), dir > 0 ? x1 : x0), cx1 = Math.max(A(z0), dir > 0 ? x1 : x0);
  const clip = `<clipPath id="${clipId}"><rect x="${v.X(cx0)}" y="${v.Y(H + 12)}" width="${Math.abs(v.X(cx1) - v.X(cx0))}" height="${Math.abs(v.Y(-1) - v.Y(H + 12))}"/></clipPath>`;
  v.out.splice(start, 0, `<defs>${clip}</defs><g clip-path="url(#${clipId})">`);
  v.out.push('</g>');
  // The mantel's wall, cut, at the near end; floor and ceiling
  v.rect(dir > 0 ? a0 - 4.5 : a0, 0, 4.5, H, 'wall');
  v.line(x0, 0, x1, 0, 'heavy');
  v.line(Math.min(cx0, cx1), H, Math.max(cx0, cx1), H, 'f');
  // A break line where the room carries on
  const far = dir > 0 ? x1 : x0;
  v.line(far, -1, far, H + 1, 'thin');
  // Depths: the main faces, each once (the deepest piece of each name), lower ones under the floor and upper ones over the ceiling
  const short = (n: string) => n.replace(/ (under the shelf|around the legs|atop the (overmantel|upper pilasters)|, above the mantel)$/i, '').replace(/^Leg pilaster stile$/i, 'Legs').replace(/^Upper pilaster stile$/i, 'Upper pilasters').toLowerCase();
  const keep = /stile|shelf|chimney side|baseboard|base cap|moulding|crown|leg face|plinth|capital|corbel|pediment/i;
  const best = new Map<string, { name: string; z: number; y0: number; y1: number }>();
  for (const f of feats) {
    if (!keep.test(f.name)) continue;
    // The chimney sides step back above the shelf: each height of them counts on its own
    const key = /chimney side/i.test(f.name) ? `${f.name}|${f.y0 < c.elevation + c.height - 0.5 ? 'low' : 'high'}` : f.name;
    const b = best.get(key);
    if (!b || f.z > b.z + 1e-6) best.set(key, f);
  }
  const top = c.elevation + c.height;
  const rows = [...best.values()].sort((a, b) => a.z - b.z);
  const wallX = A(z0);
  // Dimensioned on the drawing: the main faces only (the rest are in the table beside it), each depth once
  const main = /^(chimney side|leg pilaster stile|leg face|baseboard|base cap|mantel shelf|upper pilaster stile|cap moulding.*|crown)$/i;
  const pick = (list: typeof rows) => {
    const out: typeof rows = [];
    for (const f of list.filter((x) => main.test(x.name))) {
      const same = out.findIndex((x) => Math.abs(x.z - f.z) < 1 / 16 + 1e-6);
      if (same < 0) out.push(f);
      else if (f.y1 - f.y0 > out[same].y1 - out[same].y0) out[same] = f;
    }
    return out.sort((a, b) => a.z - b.z);
  };
  // Each one across the side view at the height of what it measures, kept a little apart from the next
  const placed = [...pick(rows.filter((f) => f.y0 < top - 0.5)), ...pick(rows.filter((f) => f.y0 >= top - 0.5))]
    // A thin part (the shelf, a moulding) gets its dimension just under it, clear of its own lines
    // (above the shelf, where the overmantel leaves room; under a moulding up top)
    .map((f) => ({ f, y: f.y1 - f.y0 < 3 ? (f.y0 < top - 0.5 ? f.y1 + v.p(0.22) : f.y0 - v.p(0.2)) : f.y0 + Math.min(f.y1 - f.y0, 30) * 0.5 }))
    .sort((a, b) => a.y - b.y);
  const gap = v.p(0.3);
  for (let i = 1; i < placed.length; i++) if (placed[i].y - placed[i - 1].y < gap) placed[i].y = Math.min(placed[i].f.y1 - 0.25, placed[i - 1].y + gap);
  for (const { f, y } of placed) v.dimH(Math.min(wallX, A(f.z)), Math.max(wallX, A(f.z)), y, 0, `${dimText(f.z)} ${short(f.name)}`);
  // Every depth, top to bottom, in a table: what it is, how far off the wall, and where it is up the wall
  const tx = frame.x + frame.w * 0.67, tw = frame.w * 0.33;
  const lines = [...rows].sort((a, b) => b.y1 - a.y1 || b.z - a.z);
  const fs = 0.085, lh = 0.19;
  const head = `<text x="${tx}" y="${frame.y + 0.35}" font-size="0.12" font-weight="700">DEPTHS FROM THE WALL</text>`
    + `<text x="${tx}" y="${frame.y + 0.56}" font-size="${fs}" class="muted">Measured from the face of the ${wallNames[c.wall].toLowerCase()}${c.wallInset ? ` (the mantel stands ${dimText(c.wallInset)} off it)` : ''}.</text>`
    + `<text x="${tx}" y="${frame.y + 0.85}" font-size="${fs}" font-weight="700">Part</text><text x="${tx + tw * 0.56}" y="${frame.y + 0.85}" font-size="${fs}" font-weight="700" text-anchor="end">Depth</text><text x="${tx + tw * 0.98}" y="${frame.y + 0.85}" font-size="${fs}" font-weight="700" text-anchor="end">Up from the floor</text>`
    + `<line class="thin" x1="${tx}" y1="${frame.y + 0.9}" x2="${tx + tw * 0.98}" y2="${frame.y + 0.9}"/>`;
  const body = lines.map((f, i) => {
    const y = frame.y + 1.08 + i * lh;
    const nm = short(f.name);
    return `<text x="${tx}" y="${y}" font-size="${fs}">${nm.charAt(0).toUpperCase() + nm.slice(1)}</text><text x="${tx + tw * 0.56}" y="${y}" font-size="${fs}" text-anchor="end">${dimText(f.z)}</text><text x="${tx + tw * 0.98}" y="${y}" font-size="${fs}" text-anchor="end">${dimText(f.y0)} to ${dimText(f.y1)}</text>`;
  }).join('');
  v.out.push(head + body);
  // Heights up the open side: base, shelf, overmantel, ceiling trim, ceiling
  const m = mantelOf(c);
  const capH = m.baseH > 0 ? (profileByNum(m.baseCapMold) ? mountShape(profileByNum(m.baseCapMold)!).height : m.baseCapH) : 0;
  const ups = feats.filter((f) => /upper pilaster|chimney face, above/i.test(f.name));
  const cc = cofferOf(p);
  const ys = [0, H, ...(m.baseH > 0 ? [m.baseH + capH] : []), c.elevation + mantelLayout(c, m).shelfBottom, top, ...(ups.length ? [Math.max(...ups.map((f) => f.y1))] : []), ...(cc.on && cc.perimeter ? [H - fasciaHeight(cc)] : [])];
  v.chainV(ys, far, dir > 0 ? 0.35 : -0.35);
  v.dimV(0, H, far, dir > 0 ? 0.8 : -0.8, undefined, true);
  return { svg: v.svg(), scale: perFoot, side: S };
}

/**
 * The crown build-up in section, full size where it fits: the top of the case, the face frame's top
 * rail, the nailer, the sub-crown with its moulded bottom edge, and the crown on its face. One per
 * distinct build on the job; every size comes from the model's parts and crown layout.
 */
export function crownBuildItems(p: Project): { title: string; sub: string; w: number; h: number; draw: (v: View) => void }[] {
  const out: { title: string; sub: string; w: number; h: number; draw: (v: View) => void }[] = [];
  const keyOf = (c: Cabinet) => {
    const sc = subCrownSection(c, eff(c, p.settings));
    return sc && profileByNum(c.crown) ? `${c.crown}|${sc.t}|${sc.h}|${sc.profile ?? ''}|${c.depth}` : '';
  };
  const done = new Set<string>();
  for (const c of p.cabinets) {
    const key = keyOf(c);
    if (!key || done.has(key)) continue;
    done.add(key);
    const s = eff(c, p.settings);
    const sub = subCrownSection(c, s)!;
    const prof = profileByNum(c.crown)!;
    const names = p.cabinets.filter((o) => keyOf(o) === key).map((o) => o.name);
    const parts = partsOf(p, c);
    const L = crownLayout(c, s);
    const pc = cabinetMoldings(c, s, resolveEnds(p.room, p.cabinets, c)).find((m) => m.kind === 'crown' && m.along === 'x' && m.facing === 'front');
    const crownPts = pc ? mountShape(prof).pts.map(([u, q]) => [pc.z + u, pc.y + (pc.hang ? -q : q)] as [number, number]) : [];
    // The same cut as the section: through the first opening
    const stiles = parts.filter((x) => x.role === 'stile').flatMap((x) => x.boxes).sort((a, b) => a.min[0] - b.min[0]);
    const cx = stiles.length >= 2 ? stiles[0].min[0] + stiles[0].size[0] + (stiles[1].min[0] - stiles[0].min[0] - stiles[0].size[0]) * 0.3 : c.width * 0.3;
    const zA = c.depth - 1.1, zB = Math.max(sub.z0 + sub.t, ...crownPts.map(([z]) => z)) + 0.15;
    const yA = c.height - 1.5, yB = Math.max(L.top, ...crownPts.map(([, y]) => y)) + 0.2;
    // Case pieces are named on the left, the sub-crown and crown on the right, past the dimensions
    const M = 1.15, R = 1.5;
    const X = (z: number) => z - zA + M, Y = (y: number) => y - yA;
    const cut = parts.flatMap((part) => part.boxes.map((b) => ({ part, b })))
      .filter(({ part, b }) => !/^Sub-crown/.test(part.name) && b.min[0] <= cx && cx <= b.min[0] + b.size[0])
      .map(({ part, b }) => {
        const z0 = Math.max(b.min[2], zA), z1 = Math.min(b.min[2] + b.size[2], zB), y0 = Math.max(b.min[1], yA), y1 = Math.min(b.min[1] + b.size[1], yB);
        return { part, z0, z1, y0, y1 };
      })
      .filter((r) => r.z1 - r.z0 > 0.01 && r.y1 - r.y0 > 0.01);
    out.push({
      title: `Crown build-up: ${names.join(', ')} (section)`,
      sub: `${profileLabel(prof)} on a ${dimText(sub.t)} × ${dimText(sub.h)} sub-crown${sub.profile ? `, ${sub.profile} bottom edge` : ''}`,
      w: zB - zA + M + R, h: yB - yA,
      draw: (v) => {
        for (const r of cut) v.rect(X(r.z0), Y(r.y0), r.z1 - r.z0, r.y1 - r.y0, r.part.role === 'door' ? 'o' : 'cut');
        v.poly(sub.pts.map(([z, y]) => [X(z), Y(y)]), 'cut');
        if (crownPts.length) v.poly(crownPts.map(([z, y]) => [X(z), Y(y)]), 'cut');
        // Names with near-horizontal leaders: case pieces on the left, the sub-crown and crown on the right
        const W = zB - zA + M + R;
        const place = (ls: { text: string; z: number; y: number }[], right: boolean) => {
          let last = Infinity;
          for (const l of ls.sort((a, b) => b.y - a.y)) {
            const ty = Math.min(Y(l.y), last - v.p(0.17));
            last = ty;
            const tx = right ? W - R + 0.6 : 0.05;
            v.text(tx, ty - v.p(0.03), l.text, 0.085, 'start', 't');
            v.line(right ? tx - v.p(0.05) : M - 0.1, ty, X(l.z), Y(l.y), 'thin');
          }
        };
        place([...new Map(cut.map((r) => [r.part.name, r])).values()].map((r) => ({ text: r.part.name, z: (r.z0 + r.z1) / 2, y: (r.y0 + r.y1) / 2 })), false);
        const front: { text: string; z: number; y: number }[] = [{ text: `Sub-crown ${dimText(sub.t)} × ${dimText(sub.h)}`, z: sub.z0 + sub.t * 0.6, y: sub.y0 + sub.h * 0.2 }];
        if (crownPts.length) front.push({ text: `Crown, ${profileLabel(prof)}`, z: Math.max(...crownPts.map(([z]) => z)) - 0.15, y: Math.max(...crownPts.map(([, y]) => y)) - 0.25 });
        place(front, true);
        // Sizes: the sub-crown's height and thickness, the ovolo, and how far the crown projects
        v.dimV(Y(sub.y0), Y(sub.y0 + sub.h), X(zB), 0.3);
        v.dimH(X(sub.z0), X(sub.z0 + sub.t), Y(sub.y0), -0.25);
        if (sub.r > 0) v.text(X(sub.z0 + sub.t) + 0.12, Y(sub.y0) + 0.05, `${dimText(sub.r)} ${sub.profile}`, 0.075, 'start', 'dt');
        if (crownPts.length) {
          const cTop = Math.max(...crownPts.map(([, y]) => y)), cFront = Math.max(...crownPts.map(([z]) => z));
          v.dimH(X(sub.z0 + sub.t), X(cFront), Y(cTop), 0.22);
        }
      },
    });
  }
  return out;
}
