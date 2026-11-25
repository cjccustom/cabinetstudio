// Fireplace mantels and surrounds, built up from parts the way CJC builds them: a leg each side
// (a pilaster standing proud, or a flat leg), plinth and capital blocks, a frieze across the top of
// the opening, a shelf with a bed moulding under it, brackets under the shelf, and an optional
// pediment on top. The firebox is an electric or gas insert, or an existing wood-burning firebox.
// Cabinet-local coordinates like every cabinet: x across from the left leg, y up, z out from the wall.
// width is the outside of the legs, height the top of the shelf, depth the wall to the frieze face.
import { corbelByCode } from './corbels';
import { edgeCutNotes, partCutShape, partSize } from './customParts';
import type { Cabinet, CutShape, Part, PilasterSpec, ShopSettings, VisualBox } from './types';
import type { Appliance } from './appliances';
import { vb } from './parts';
import { fmt } from '../units';
import { mountShape, profileByNum } from './moldings';
import { defaultPilaster, pilasterParts } from './pilaster';

export type Fuel = 'electric' | 'gas' | 'wood';

export interface MantelSpec {
  fuel: Fuel;
  /** The opening the surround frames: an insert's framing opening, or the masonry firebox opening. */
  openingW: number;
  openingH: number;
  /** Bottom of the opening off the floor (a raised electric insert, or the hearth). */
  openingY: number;
  /** Surround's inside edge to the opening; wood-burning needs 6" of noncombustible facing. */
  margin: number;
  /** The insert, for electric and gas (sizes from its manual). */
  insert?: Appliance;
  legs: 'pilaster' | 'flat' | 'none';
  /** Pilaster legs stand proud of the frieze by this much. */
  legProud: number;
  plinth: number;
  capital: number;
  /** How far plinth and capital blocks stand proud of the leg face. */
  blockProud: number;
  shelfThickness: number;
  /** Wall to the front of the shelf. */
  shelfDepth: number;
  /** Shelf past the outside of the legs, each end. */
  shelfOverhang: number;
  corbels: 0 | 2 | 4;
  corbelW: number;
  corbelH: number;
  /** A Next Day corbel by item code (its size and price), or unset for shop-made at corbelW × corbelH. */
  corbelCode?: string;
  /** A corbel drawn in the part builder (a copy, so the job stands alone); wins over corbelCode. */
  corbelPart?: import('./customParts').CustomPart;
  pediment: 'none' | 'triangle' | 'arch';
  pedimentH: number;
  stock: number;
  species: string;
  /**
   * masonry: a site-built masonry fireplace (or an insert set into one), under IRC R1001.
   * factory: a listed factory-built or zero-clearance fireplace (IRC R1004, UL 127), installed per its listing.
   */
  install: 'masonry' | 'factory';
  /** Hearth extension in front of the opening and past each side, and its thickness (masonry wood-burning). */
  hearthFront: number;
  hearthSide: number;
  hearthThickness: number;
  /**
   * The insert or fireplace manual's mantel chart: combustible trim kept this far from the opening's
   * sides, and each row allows trim up to maxDepth deep once it's at least `above` over the opening top.
   */
  manual: { sideGap: number; rows: { above: number; maxDepth: number }[] };
  /** boxed: a face board with returns to the wall; pilaster: the frame-and-panel pilaster the bookcases use. */
  legBuild: 'boxed' | 'pilaster';
  /** The pilaster build for pilaster legs and the upper pilasters. */
  pilaster: Partial<PilasterSpec>;
  /** A faux chimney the surround is built on: framed and skinned out to the frieze line, as wide as the mantel. */
  chimney: boolean;
  /**
   * Full-height treatment above the shelf: pilasters over the legs framing a panel, up to `top`
   * (off the floor; the ceiling trim). The panel is the same frame-and-panel build.
   */
  /**
   * Above the shelf: pilasters over the legs, and between them a frame and panel, or just the wall
   * (painted the wall color). setback: how far the upper section (its pilasters and the chimney face)
   * steps back from the legs below. capMold: a moulding wrapped around the top of the upper pilasters.
   */
  upper: { on: boolean; top: number; plinth: number; frameStile: number; frameRail: number; between?: 'panel' | 'wall'; setback?: number; capMold?: string };
  /** board: a plain frieze; panel: a frame-and-panel breastboard matching the pilaster legs, its panel lined up with theirs. */
  frieze?: 'board' | 'panel';
  /** A neck moulding wrapped around the pilaster legs where their panels break, level with the bottom of the frieze panel. */
  neckMold?: string;
  /** false: the base cap wraps the legs and stops at them, leaving the baseboard alone across under the opening. */
  baseCapAcross?: boolean;
  /** The base cap as a moulding profile (the room's own, often custom): swept around the wrap on top of the baseboard instead of a square cap. */
  baseCapMold?: string;
  /** The room's baseboard wrapped around the chimney, plinths and front: flat board, cap, thickness. 0 = none. */
  baseH: number;
  baseCapH: number;
  baseT: number;
}

export const fuelLabel: Record<Fuel, string> = { electric: 'Electric insert', gas: 'Gas insert', wood: 'Existing wood-burning firebox' };

export const defaultMantel: MantelSpec = {
  fuel: 'electric', openingW: 36.625, openingH: 26.25, openingY: 12, margin: 0,
  insert: { kind: 'fireplace', model: 'Dimplex RBF36', w: 36.625, h: 26.25, d: 12.125, side: 0, top: 0, back: 0, mount: 'flush' },
  legs: 'pilaster', legProud: 0.75, plinth: 6, capital: 4, blockProud: 0.5,
  shelfThickness: 2, shelfDepth: 10, shelfOverhang: 2, corbels: 2, corbelW: 3.5, corbelH: 7,
  pediment: 'none', pedimentH: 8, stock: 0.75, species: 'Poplar',
  install: 'factory', hearthFront: 20, hearthSide: 12, hearthThickness: 2, manual: { sideGap: 0, rows: [] },
  legBuild: 'boxed', pilaster: {}, chimney: false, upper: { on: false, top: 0, plinth: 0, frameStile: 3, frameRail: 3.5 }, baseH: 0, baseCapH: 0, baseT: 0.75,
};
export const mantelOf = (c: Cabinet): MantelSpec => ({
  ...defaultMantel, ...c.mantel,
  manual: { ...defaultMantel.manual, ...c.mantel?.manual },
  upper: { ...defaultMantel.upper, ...c.mantel?.upper },
});
/** Where the upper section stops: its own top, or a sensible height when none is set yet. */
export const upperTop = (c: Cabinet, m = mantelOf(c)) => (m.upper.top > c.height + 6 ? m.upper.top : c.height + 40);
/** The face of the chimney, where the frieze and upper panel sit. */
const chimneyFace = (c: Cabinet, m: MantelSpec) => c.depth - m.stock;

/** IRC R1001.10: 16" in front and 8" past each side, or 20" and 12" for an opening of 6 sq ft or more. */
export function hearthRequired(m: MantelSpec): { front: number; side: number; thickness: number; big: boolean } {
  const big = (m.openingW * m.openingH) / 144 >= 6;
  return { front: big ? 20 : 16, side: big ? 12 : 8, thickness: 2, big };
}
/** Which rules govern: the masonry fireplace sections, the appliance's listing, or both. */
export const usesMasonryRules = (m: MantelSpec) => m.install === 'masonry' && m.fuel === 'wood';
export const usesListing = (m: MantelSpec) => m.fuel !== 'wood' || m.install === 'factory';

/** Each leg's width, from the overall width, the opening and the margin. */
export const legWidth = (c: Cabinet, m = mantelOf(c)) => (m.legs === 'none' ? 0 : Math.max(0, (c.width - m.openingW - 2 * m.margin) / 2));
/** The overall width that gives legs of a given width. */
export const widthFor = (m: MantelSpec, legW: number) => m.openingW + 2 * m.margin + (m.legs === 'none' ? 0 : 2 * legW);

/** The frieze: from the facing over the opening up to the shelf. */
export const friezeHeight = (c: Cabinet, m = mantelOf(c)) => c.height - m.shelfThickness - (m.openingY + m.openingH + m.margin);
/** The shelf top that gives a frieze this tall. */
export const shelfFor = (m: MantelSpec, frieze: number) => m.openingY + m.openingH + m.margin + Math.max(0, frieze) + m.shelfThickness;

/** The heights everything hangs off. */
/** The base cap's height: its profile's when it's a moulding. */
export const baseCapHeight = (m: MantelSpec): number => { const p = profileByNum(m.baseCapMold); return p ? mountShape(p).height : m.baseCapH; };

/**
 * Where the base wrap's faces are: the plinth face it lies on (a pilaster leg with no plinth block
 * takes the base straight on its face) and the outside of the chimney sides.
 */
export function baseWrapOf(c: Cabinet, m = mantelOf(c)) {
  const L = mantelLayout(c, m);
  const pil = m.legs === 'pilaster' && m.legBuild === 'pilaster';
  const plinthFace = pil ? L.legFace + ((m.pilaster.plinth ?? defaultPilaster.plinth) > 0 ? m.pilaster.proud ?? 0.75 : 0) : L.legFace + m.blockProud;
  return { plinthFace, sideX: m.chimney ? -0.75 : 0, L };
}

export function mantelLayout(c: Cabinet, m = mantelOf(c)) {
  const bed = profileByNum(c.crown);
  const bedH = bed ? mountShape(bed).height : 0;
  const shelfBottom = c.height - m.shelfThickness;
  const openTop = m.openingY + m.openingH;
  const friezeBottom = openTop + m.margin;
  const legW = legWidth(c, m);
  const proud = m.legs === 'pilaster' ? m.legProud : 0;
  return { bedH, shelfBottom, openTop, friezeBottom, legW, proud, legFace: c.depth + proud, capTop: shelfBottom - bedH };
}

/** How far the upper section steps back from the legs. */
export const upperSetback = (m: MantelSpec) => (m.upper.on ? Math.max(0, m.upper.setback ?? 0) : 0);

/**
 * Where the pilaster legs break for a neck moulding (the band's center): with a panel frieze, so the
 * leg's upper panel starts level with the frieze panel; otherwise just above the bottom of the frieze.
 */
export function neckAt(c: Cabinet, m = mantelOf(c)): number | null {
  if (m.legs !== 'pilaster' || m.legBuild !== 'pilaster' || (m.frieze !== 'panel' && !m.neckMold)) return null;
  const ps = { ...defaultPilaster, ...m.pilaster };
  const L = mantelLayout(c, m);
  return m.frieze === 'panel' ? L.friezeBottom + ps.rail - ps.band / 2 : L.friezeBottom + ps.band / 2;
}

/** A bracket under the shelf, seen from the side: flat top and back, a curve between. */
export function corbelShape(x: number, y: number, z: number, w: number, h: number, d: number): CutShape {
  const outline: [number, number][] = [[0, 0], [0, h], [d, h], [d, h * 0.82]];
  for (let i = 1; i <= 10; i++) {
    const a = (i / 10) * (Math.PI / 2);
    outline.push([0.5 + (d - 0.5) * Math.cos(a), h * 0.82 * (1 - Math.sin(a))]);
  }
  return { along: 'z', min: [x, y, z], thickness: w, outline };
}

export function mantelParts(c: Cabinet, s: ShopSettings): Part[] {
  const m = mantelOf(c);
  const L = mantelLayout(c, m);
  const W = c.width, D = c.depth, t = m.stock;
  const sp = m.species;
  const out: Part[] = [];
  const piece = (name: string, length: number, width: number, thickness: number, boxes: Part['boxes'], note?: string, shapes?: CutShape[]): Part =>
    ({ name, role: 'trim', material: 'faceframe', species: sp, length, width, thickness, cut: true, note, boxes, shapes });
  const pil = m.legs === 'pilaster' && m.legBuild === 'pilaster';
  const zc = chimneyFace(c, m);
  /** A pilaster built like the bookcase ones, applied to the chimney face (or standing off the wall). */
  const sb = upperSetback(m);
  const pilasterAt = (name: string, x0: number, y0: number, w: number, h: number, plinth: number, o: { setback?: number; breaks?: number[]; topRail?: number; capital?: number } = {}): Part[] => {
    const back = m.chimney ? zc - (o.setback ?? 0) : 0;
    const virt: Cabinet = { ...c, kind: 'pilaster', width: w, height: h, depth: L.legFace - (o.setback ?? 0) - back, crown: undefined,
      pilaster: { ...defaultPilaster, proud: 0.75, species: sp, ...m.pilaster, plinth, breaks: o.breaks ?? [], ...(o.topRail != null ? { topRail: o.topRail } : {}), ...(o.capital != null ? { capital: o.capital } : {}), ...(plinth > 0 ? {} : { foot: y0 === 0 ? m.baseH + baseCapHeight(m) : 0 }) } };
    // The two legs are mirror images built alike: no side in the notes, so the parts list once for both
    return pilasterParts(virt, s).map((p) => ({ ...p, name: p.name.replace(/^Pilaster/, name).replace(/^Plinth block/, `${name} plinth`).replace(/^Capital block/, `${name} capital`), boxes: p.boxes.map((b) => shift(b, x0, y0, back)) }));
  };
  const ps0 = { ...defaultPilaster, ...m.pilaster };
  if (pil && L.legW > 0.5) {
    // With no capital block the legs run up behind the bed moulding, their top rail taller by its height
    const noCap = ps0.capital <= 0 && L.bedH > 0;
    const neck = neckAt(c, m);
    for (const x0 of [0, W - L.legW]) out.push(...pilasterAt('Leg pilaster', x0, 0, L.legW, noCap ? L.shelfBottom : L.capTop, ps0.plinth,
      { breaks: neck != null ? [neck] : [], ...(noCap ? { topRail: ps0.rail + L.bedH } : {}) }));
  } else if (m.legs !== 'none' && L.legW > 0.5) {
    for (const side of ['Left', 'Right'] as const) {
      const x0 = side === 'Left' ? 0 : W - L.legW;
      const h = L.capTop;
      out.push(piece('Leg face', h, L.legW, t, [vb(x0, 0, L.legFace - t, L.legW, h, t)], side));
      // Boxed leg: a return each side back to the wall
      for (const [xr, which] of [[x0, 'outside'], [x0 + L.legW - t, 'inside']] as const) {
        out.push(piece('Leg return', h, L.legFace - t, t, [vb(xr, 0, 0, t, h, L.legFace - t)], `${side}, ${which === 'outside' ? 'outside, to the wall' : 'inside, beside the opening'}`));
      }
      // Plinth and capital blocks wrap the leg: a front and both returns, from stock as thick as they stand proud
      const block = (name: string, y0: number, bh: number, note: string) => {
        const p = m.blockProud;
        if (p <= 0) return;
        const outX = side === 'Left' ? x0 - p : x0 + L.legW, inX = side === 'Left' ? x0 + L.legW : x0 - p;
        out.push(piece(`${name} front`, L.legW + 2 * p, bh, p, [vb(x0 - p, y0, L.legFace, L.legW + 2 * p, bh, p)], note));
        out.push(piece(`${name} return`, L.legFace + p, bh, p, [vb(outX, y0, 0, p, bh, L.legFace + p)], `${side} outside, to the wall, mitered at the front`));
        out.push(piece(`${name} return`, L.proud + p, bh, p, [vb(inX, y0, c.depth, p, bh, L.proud + p)], `${side} inside, back to the facing, mitered at the front`));
      };
      if (m.plinth > 0) block('Plinth', 0, m.plinth, 'base moulding wraps it');
      if (m.capital > 0) block('Capital', L.capTop - m.capital, m.capital, 'under the bed moulding');
    }
  }
  // Frieze between the legs, from the top of the opening (plus the margin) up under the shelf
  const fx0 = L.legW, fw = W - 2 * L.legW;
  const fh = L.shelfBottom - L.friezeBottom;
  if (fh > 0.5 && fw > 0.5 && m.frieze === 'panel') {
    // A breastboard framed like the pilaster legs: its panel lines up with the legs' upper panels
    const st = ps0.stile, bot = ps0.rail, topR = ps0.rail + L.bedH, rb = ps0.rabbet;
    for (const x of [fx0, fx0 + fw - st]) out.push(piece('Frieze stile', fh, st, t, [vb(x, L.friezeBottom, D - t, st, fh, t)], 'one each end; rabbeted on the back for the panel like the legs'));
    out.push(piece('Frieze rail', fw - 2 * st, bot, t, [vb(fx0 + st, L.friezeBottom, D - t, fw - 2 * st, bot, t)], 'bottom'));
    out.push(piece('Frieze rail', fw - 2 * st, topR, t, [vb(fx0 + st, L.shelfBottom - topR, D - t, fw - 2 * st, topR, t)], L.bedH ? `top; the bed moulding covers the upper ${fmt(L.bedH)}` : 'top'));
    const pw = fw - 2 * st, ph = fh - bot - topR;
    if (pw > 1 && ph > 1) out.push({ name: 'Frieze panel', role: 'back', material: 'back', look: 'paint', sheet: `${fmt(ps0.panelThickness)} MDF`, length: ph + 2 * rb - 0.0625, width: pw + 2 * rb - 0.0625, thickness: ps0.panelThickness, cut: true,
      note: `set into a ${fmt(rb)} rabbet from the back`, boxes: [vb(fx0 + st, L.friezeBottom + bot, D - t - ps0.panelThickness + 0.0625, pw, ph, ps0.panelThickness, 0.94)] });
  } else if (fh > 0.5 && fw > 0.5) out.push(piece('Frieze', fw, fh, t, [vb(fx0, L.friezeBottom, D - t, fw, fh, t)], L.bedH ? 'bed moulding applied along its top' : undefined));
  // Below a raised opening, a panel between the legs down to the floor
  const lowH = m.openingY - m.margin;
  if (lowH > 1 && fw > 0.5) out.push(piece('Lower panel', fw, lowH, t, [vb(fx0, 0, D - t, fw, lowH, t)], m.fuel === 'wood' ? 'hearth below the opening; check it is noncombustible' : 'below the insert'));
  // Masonry wood-burning: the noncombustible hearth extension in front, by others
  if (usesMasonryRules(m) && m.hearthThickness > 0) {
    const hw = m.openingW + 2 * m.hearthSide;
    out.push({ name: 'Hearth extension', role: 'counter', material: 'counter', length: hw, width: m.hearthFront, thickness: m.hearthThickness, cut: false,
      note: 'stone or tile, noncombustible, by others', boxes: [vb(W / 2 - hw / 2, 0, D, hw, m.hearthThickness, m.hearthFront)] });
  }
  // The shelf, past the legs each end; thick shelves are built up
  const sw = W + 2 * m.shelfOverhang;
  out.push(piece('Mantel shelf', sw, m.shelfDepth, m.shelfThickness, [vb(-m.shelfOverhang, L.shelfBottom, 0, sw, m.shelfThickness, m.shelfDepth)],
    m.shelfThickness > 1.25 ? `built up to ${fmt(m.shelfThickness)}: ${fmt(t)} top with an edge band front and ends, or glued up` : undefined));
  // Brackets under the shelf, centered on the legs (two each on wide legs)
  if (m.corbels > 0 && L.legW > 0) {
    const part = m.corbelPart;
    const bought = part ? undefined : corbelByCode(m.corbelCode);
    const ps = part ? partSize(part) : null;
    const cw = part ? part.thickness : bought?.w ?? m.corbelW, ch = ps ? ps.h : bought?.h ?? m.corbelH;
    const d = ps ? ps.w : bought ? Math.min(bought.d, Math.max(1.5, m.shelfDepth - L.legFace)) : Math.max(1.5, m.shelfDepth - L.legFace - 0.5);
    const xs = m.corbels === 2 ? [L.legW / 2, W - L.legW / 2] : [L.legW * 0.28, L.legW * 0.72, W - L.legW * 0.72, W - L.legW * 0.28];
    for (const cx of xs) {
      const shape = part ? partCutShape(part, cx - cw / 2, L.shelfBottom - ch, L.legFace) : corbelShape(cx - cw / 2, L.shelfBottom - ch, L.legFace, cw, ch, d);
      const p = piece('Corbel', ch, d, cw, [], part ? `${part.name}: shop-made from the template${edgeCutNotes(part).length ? ` (${edgeCutNotes(part).join('; ')})` : ''}; glued and screwed under the shelf` : bought ? `Next Day ${bought.code} (${bought.name}); glued and screwed under the shelf` : 'shop-made; glued and screwed under the shelf', [shape]);
      out.push(bought ? { ...p, cut: false } : part?.species ? { ...p, species: part.species } : p);
    }
  }
  // Pediment standing on the shelf, set back to the frieze line
  if (m.pediment !== 'none' && m.pedimentH > 0) {
    const pw = Math.min(sw - 4, W);
    const x0 = (W - pw) / 2;
    const outline: [number, number][] = m.pediment === 'triangle'
      ? [[0, 0], [pw, 0], [pw / 2, m.pedimentH]]
      : [[0, 0], [pw, 0], ...Array.from({ length: 13 }, (_, i) => { const a = Math.PI * (i / 12); return [pw / 2 + (pw / 2) * Math.cos(a), m.pedimentH * Math.sin(a)] as [number, number]; })];
    out.push(piece(m.pediment === 'triangle' ? 'Pediment' : 'Arched pediment', pw, m.pedimentH, t, [], 'on the shelf, set back to the frieze; mouldings run its rake',
      [{ along: 'x', min: [x0, c.height, D - t], thickness: t, outline }]));
  }
  // The faux chimney: framed, skinned on its sides, the full height of the treatment
  const top = m.upper.on ? upperTop(c, m) : c.height;
  if (m.chimney) {
    const skin = 0.75;
    // Above the shelf the chimney can step back: shallower framing there, the shelf sits on the step
    const stepped = sb > 0 && top > c.height;
    out.push({ name: 'Chimney framing', role: 'nailer', material: 'box', length: top, width: zc - skin, thickness: 3.5, cut: false,
      note: `2x4 studs at 16", plates top and bottom, a header over the insert opening; ${fmt(W)} wide × ${fmt(zc)} out from the wall${stepped ? `, stepping back to ${fmt(zc - sb)} above the shelf` : ''}. Frame the insert opening to the manual.`, boxes: [] });
    for (const x of [-skin, W]) {
      const lowH = stepped ? c.height : top;
      out.push({ name: 'Chimney side', role: 'side', material: 'back', look: 'paint', sheet: '3/4" MDF', length: lowH, width: zc, thickness: skin, cut: true,
        note: 'one each side, below the shelf; painted with the walls', boxes: [vb(x, 0, 0, skin, lowH, zc)] });
      if (stepped) out.push({ name: 'Chimney side', role: 'side', material: 'back', look: 'paint', sheet: '3/4" MDF', length: top - c.height, width: zc - sb, thickness: skin, cut: true,
        note: 'one each side, above the shelf (stepped back); painted with the walls', boxes: [vb(x, c.height, 0, skin, top - c.height, zc - sb)] });
    }
    // With only pilasters above the shelf, the chimney face between them is wall: painted the wall color
    const wallAbove = m.upper.on && m.upper.between === 'wall' && top > c.height;
    const faceTop = wallAbove || stepped ? c.height : top;
    out.push({ name: 'Chimney face', role: 'back', material: 'back', look: 'paint', sheet: '3/4" MDF', length: faceTop, width: W, thickness: skin, cut: true,
      note: `Behind the frieze and legs${wallAbove || stepped ? '' : ' and upper panel'}; cut out for the insert opening. Shows as a painted facing beside the insert.`, boxes: [vb(0, 0, zc - skin, W, faceTop, skin)] });
    if (wallAbove || stepped) out.push({ name: 'Chimney face, above the mantel', role: 'back', material: 'back', look: wallAbove ? 'wall' : 'paint', sheet: '3/4" MDF (or drywall by others)', length: top - c.height, width: W, thickness: skin, cut: true,
      note: wallAbove ? `Between the upper pilasters: finished and painted the wall color${stepped ? `; ${fmt(sb)} back from the face below` : ''}` : `Behind the overmantel panel, ${fmt(sb)} back from the face below`, boxes: [vb(0, c.height, zc - skin - sb, W, top - c.height, skin)] });
  }
  // Full height above the shelf: pilasters over the legs and a frame-and-panel between them
  if (m.upper.on && L.legW > 0.5) {
    const y0 = c.height, h = top - y0;
    if (h > 6) {
      // A cap moulding wrapped around their tops covers part of the top rail: it's taller by its height
      const cap = profileByNum(m.upper.capMold);
      const capH = cap ? mountShape(cap).height : 0;
      for (const x0 of [0, W - L.legW]) out.push(...pilasterAt('Upper pilaster', x0, y0, L.legW, h, m.upper.plinth, { setback: sb, ...(cap ? { topRail: ps0.rail + capH, capital: 0 } : {}) }));
      const fx = L.legW, fw = W - 2 * L.legW, st = m.upper.frameStile, rl = m.upper.frameRail, ft = t, fz = zc - sb;
      // Between the pilasters: a frame and panel, unless it's left as wall
      const framed = m.upper.between !== 'wall';
      if (framed) for (const [n, x] of [['Left', fx], ['Right', fx + fw - st]] as const) out.push(piece('Overmantel stile', h, st, ft, [vb(x, y0, fz, st, h, ft)], n));
      if (framed) for (const [n, y] of [['bottom', y0], ['top', top - rl]] as const) out.push(piece('Overmantel rail', fw - 2 * st, rl, ft, [vb(fx + st, y, fz, fw - 2 * st, rl, ft)], n));
      const pw = fw - 2 * st, ph = h - 2 * rl, rb = defaultPilaster.rabbet;
      if (framed && pw > 1 && ph > 1) out.push({ name: 'Overmantel panel', role: 'back', material: 'back', look: 'paint', sheet: '1/4" MDF', length: ph + 2 * rb - 0.0625, width: pw + 2 * rb - 0.0625, thickness: 0.25, cut: true,
        note: `set into a ${fmt(rb)} rabbet from the back`, boxes: [vb(fx + st, y0 + rl, fz - 0.1875, pw, ph, 0.25, 0.94)] });
    }
  }
  // The room's two-piece baseboard wrapped around the chimney sides, the plinths and across the front
  if (m.baseH > 0) {
    const bt = m.baseT, bh = m.baseH;
    // A profiled cap is a moulding (mantelMoldings sweeps it round the same path), not a square board
    const ch = profileByNum(m.baseCapMold) ? 0 : m.baseCapH;
    const { plinthFace, sideX } = baseWrapOf(c, m);
    type Run = { name: string; len: number; box: (y: number, h: number) => VisualBox };
    const all: Run[] = [
      { name: 'left side, to the wall', len: plinthFace + bt, box: (y, h) => vb(sideX - bt, y, 0, bt, h, plinthFace + bt) },
      { name: 'right side, to the wall', len: plinthFace + bt, box: (y, h) => vb(W - sideX, y, 0, bt, h, plinthFace + bt) },
      { name: 'left plinth front', len: L.legW - sideX + bt, box: (y, h) => vb(sideX - bt, y, plinthFace, L.legW - sideX + bt, h, bt) },
      { name: 'right plinth front', len: L.legW - sideX + bt, box: (y, h) => vb(W - L.legW, y, plinthFace, L.legW - sideX + bt, h, bt) },
      { name: 'left plinth return', len: plinthFace + bt - D, box: (y, h) => vb(L.legW, y, D, bt, h, plinthFace - D) },
      { name: 'right plinth return', len: plinthFace + bt - D, box: (y, h) => vb(W - L.legW - bt, y, D, bt, h, plinthFace - D) },
      { name: 'front, between the legs', len: W - 2 * L.legW - 2 * bt, box: (y, h) => vb(L.legW + bt, y, D, W - 2 * L.legW - 2 * bt, h, bt) },
    ];
    for (const r of all.filter((x) => x.len > 0.25)) {
      out.push(piece('Baseboard', r.len, bh, bt, [r.box(0, bh)], `${r.name}; matches the room's, mitered at the corners`));
      // The cap can stop at the legs, leaving the baseboard alone under the opening
      if (ch > 0 && !(m.baseCapAcross === false && r.name.startsWith('front'))) out.push(piece('Base cap', r.len, ch, bt, [r.box(bh, ch)], `${r.name}; custom, milled to match the existing${m.baseCapAcross === false && r.name.includes('return') ? '; stops against the facing' : ''}`));
    }
  }
  return out;
}

const shift = (b: VisualBox, dx: number, dy: number, dz: number): VisualBox => ({ ...b, min: [b.min[0] + dx, b.min[1] + dy, b.min[2] + dz] });

/**
 * Clearance checks for the surround, by the rules that govern it.
 * - Masonry fireplaces (wood, or a gas insert set into one), IRC R1001.11 as adopted in
 *   Massachusetts (780 CMR 51.00, 10th ed.): combustible trim at least 6" from the opening, and
 *   within 12" of it no more than 1/8" of projection per inch of distance; hearth extension per R1001.10.
 * - Listed appliances (gas and electric inserts, factory-built fireplaces, IRC R1004): the manual's
 *   mantel chart, as entered. With a gas insert in a masonry fireplace both apply, and the stricter wins.
 * Projection is measured from the facing, taken as flush with the frieze face.
 */
export function mantelClearances(c: Cabinet): string[] {
  const m = mantelOf(c);
  const L = mantelLayout(c, m);
  const out: string[] = [];
  const masonry = usesMasonryRules(m), listing = usesListing(m);
  /** From the opening's nearest edge or corner to a part beside it (side gap) and starting at y. */
  const from = (side: number, y: number) => (y >= L.openTop ? Math.hypot(side, y - L.openTop) : side);
  const bed = profileByNum(c.crown);
  const items: { what: string; side: number; y: number; dist: number; projects: number }[] = [];
  const add = (what: string, side: number, y: number, projects: number) => items.push({ what, side, y, dist: from(side, y), projects });
  if (m.legs !== 'none') {
    add('pilaster leg', m.margin, 0, L.proud);
    if (m.plinth > 0) add('plinth', m.margin, 0, L.proud + m.blockProud);
    if (m.capital > 0) add('capital', m.margin, L.capTop - m.capital, L.proud + m.blockProud);
  }
  add('frieze', 0, L.friezeBottom, 0);
  if (bed) add('bed moulding', 0, L.shelfBottom - L.bedH, L.proud + mountShape(bed).depth);
  add('shelf', 0, L.shelfBottom, m.shelfDepth - c.depth);
  if (m.corbels) add('corbels', 0, L.shelfBottom - m.corbelH, m.shelfDepth - c.depth - 0.5);
  if (masonry) {
    const who = m.fuel === 'gas' ? 'Gas insert in a masonry fireplace' : 'Wood-burning';
    if (m.margin < 6) out.push(`${who}: the surround is ${fmt(m.margin)} from the opening; combustible trim needs 6" or more (IRC R1001.11).`);
    for (const it of items) {
      if (it.dist >= 12 || it.projects <= 0) continue;
      const allowed = Math.max(0, it.dist) / 8;
      if (it.projects > allowed + 0.01) out.push(`${who}: the ${it.what} is ${fmt(it.dist)} from the opening and projects ${fmt(it.projects)}; within 12" it can project ${fmt(allowed)} at most (1/8" per inch, IRC R1001.11).`);
    }
    const need = hearthRequired(m);
    if (m.hearthFront < need.front - 0.01) out.push(`Hearth extension is ${fmt(m.hearthFront)} in front; ${need.big ? 'an opening of 6 sq ft or more' : 'it'} needs ${fmt(need.front)} (IRC R1001.10).`);
    if (m.hearthSide < need.side - 0.01) out.push(`Hearth extension runs ${fmt(m.hearthSide)} past each side; it needs ${fmt(need.side)} (IRC R1001.10).`);
    if (m.hearthThickness < need.thickness - 0.01) out.push(`Hearth extension is ${fmt(m.hearthThickness)} thick; it needs 2" of noncombustible material (IRC R1001.9.2).`);
  }
  if (listing) {
    const who = m.fuel === 'wood' ? 'Factory-built fireplace' : m.fuel === 'gas' ? 'Gas insert' : 'Electric insert';
    const rows = [...m.manual.rows].sort((a, b) => a.above - b.above);
    if (m.margin < m.manual.sideGap - 0.01) out.push(`${who}: the surround is ${fmt(m.margin)} from the opening; the manual calls for ${fmt(m.manual.sideGap)}.`);
    if (rows.length) {
      for (const it of items) {
        if (it.y < L.openTop || it.projects <= 0) continue;
        const above = it.y - L.openTop;
        const allowed = rows.filter((r) => r.above <= above + 0.01).reduce((mx, r) => Math.max(mx, r.maxDepth), 0);
        if (it.projects > allowed + 0.01) out.push(`${who}: the ${it.what} is ${fmt(above)} above the opening and projects ${fmt(it.projects)}; the manual's chart allows ${fmt(allowed)} there.`);
      }
    }
  }
  return out;
}

/** Listed appliances are checked against their manual's chart, once it's entered. */
export const needsManualChart = (m: MantelSpec) => usesListing(m) && !m.manual.rows.length && m.manual.sideGap === 0;

/** What governs this fireplace, for the notes: code sections and Massachusetts specifics. */
export function mantelCodeBasis(m: MantelSpec): string[] {
  const out: string[] = [];
  if (usesMasonryRules(m)) {
    const h = hearthRequired(m);
    out.push(`Masonry fireplace, 780 CMR 51.00 (2021 IRC with MA amendments) R1001: combustible trim 6" or more from the opening, and within 12" no more than 1/8" projection per inch; hearth extension ${fmt(h.front)} in front and ${fmt(h.side)} past each side, 2" thick noncombustible; framing 2" off the masonry front and sides, 4" off the back`);
  }
  if (m.fuel === 'gas' && m.install === 'masonry') out.push('Gas insert in an existing masonry fireplace: the insert\'s listing sets the trim and mantel clearances around it; the masonry fireplace\'s own hearth and R1001.11 limits stay with the fireplace, so confirm with the inspector which governs the surround');
  if (m.fuel === 'wood' && m.install === 'factory') out.push('Factory-built fireplace (IRC R1004, UL 127): mantel, trim and hearth extension per its listing and manual');
  if (m.fuel === 'gas') out.push('Gas insert or fireplace: installed per its listing and manual; in Massachusetts gas work falls under 248 CMR (NFPA 54 as amended) and is done by a licensed plumber or gas fitter, with CO detection and signage where it vents through a side wall low to grade (248 CMR 5.08)');
  if (m.fuel === 'electric') out.push('Electric insert: installed per its listing and manual, on its own circuit if the manual calls for one');
  return out;
}

/** Notes for the drawings: what the opening is for and what it needs. */
export function mantelNotes(c: Cabinet): { text: string; for: 'both' | 'shop' | 'customer' }[] {
  const m = mantelOf(c);
  const out: { text: string; for: 'both' | 'shop' | 'customer' }[] = [];
  const open = `${fmt(m.openingW)} × ${fmt(m.openingH)} opening, ${fmt(m.openingY)} off the floor`;
  if (m.fuel === 'wood') out.push({ text: `Existing wood-burning firebox, ${open}; ${fmt(m.margin)} of noncombustible facing to the surround`, for: 'both' });
  else out.push({ text: `${fuelLabel[m.fuel]}${m.insert?.model ? ` (${m.insert.model})` : ''} by owner, ${open}. Mantel clearances and framing per its installation manual`, for: 'both' });
  if (m.fuel !== 'wood' && m.insert && m.insert.d + m.insert.back > c.depth + 0.01) {
    out.push({ text: `The insert needs ${fmt(m.insert.d + m.insert.back)} deep and the surround is ${fmt(c.depth)}: frame a chase or bump-out ${fmt(m.insert.d + m.insert.back - c.depth)} deeper behind it`, for: 'both' });
  }
  if (m.fuel !== 'wood') out.push({ text: `Frame the surround box behind the face (2x or 3/4" ply) to carry the legs, frieze and shelf; outlet${m.fuel === 'gas' ? ' and gas line' : ''} inside per the manual`, for: 'shop' });
  if (usesMasonryRules(m)) out.push({ text: `Hearth extension: ${fmt(m.hearthFront)} in front, ${fmt(m.hearthSide)} past each side, ${fmt(m.hearthThickness)} thick, noncombustible (by others)`, for: 'both' });
  for (const t of mantelCodeBasis(m)) out.push({ text: t, for: 'shop' });
  if (needsManualChart(m)) out.push({ text: 'Mantel clearances not yet checked against the manual\'s chart; confirm before building', for: 'shop' });
  for (const w of mantelClearances(c)) out.push({ text: w, for: 'both' });
  return out;
}

/**
 * The faux chimney's 2x4 framing as pieces to draw (cabinet coordinates: x across, y up, z out from the
 * wall), for the 3D view's Framing switch. The way the shop builds it: a lower box to the underside of
 * the shelf, 12" out (the face less its 3/4" skin), with the insert opening framed (studs each side,
 * a flat header, a flat sill under a 3/4" deck at the opening's bottom, cripples, and a ledger and two
 * joists to the wall for the platform); an upper box standing on the shelf, set back like the face, with
 * studs at 16" on center; a back stud on the wall each side joined to the front by three blocks. The
 * framing runs up to `top` (the ceiling, or the underside of the ceiling's nailers); `ceilingLayer`, when
 * given, adds the two flat 2x4s on the ceiling over the chimney (wall ledger and fascia backer).
 */
export function chimneyFraming(c: Cabinet, top: number, ceilingLayer?: { y: number; fasciaBack: number }): Part[] {
  const m = mantelOf(c);
  if (!m.chimney) return [];
  const W = c.width, T = 1.5, D = 3.5;
  const lowFace = chimneyFace(c, m) - 0.75, upFace = lowFace - upperSetback(m);
  const lowTop = c.height - m.shelfThickness, upBot = c.height;
  const out: Part[] = [];
  const add = (name: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, material: Part['material'] = 'box') => {
    if (sx > 0.01 && sy > 0.01 && sz > 0.01) out.push({ name, role: 'nailer', material, length: Math.max(sx, sy, sz), width: D, thickness: T, cut: false, boxes: [vb(x, y, z, sx, sy, sz)] });
  };
  // Lower front frame
  const zf = lowFace - D;
  const ox0 = (W - m.openingW) / 2, ox1 = ox0 + m.openingW;
  const deck = m.openingY, sillTop = deck - 0.75, hdr = m.openingY + m.openingH;
  add('Bottom plate', 0, 0, zf, W, T, D);
  add('Top plate', 0, lowTop - T, zf, W, T, D);
  for (const x of [0, W - T]) add('Corner stud', x, T, zf, T, lowTop - 2 * T, D);
  for (const x of [ox0 - T, ox1]) add('Opening stud', x, T, zf, T, lowTop - 2 * T, D);
  add('Header (flat)', ox0, hdr, zf, ox1 - ox0, T, D);
  add('Sill (flat)', ox0, sillTop - T, zf, ox1 - ox0, T, D);
  for (const k of [1, 2]) {
    const x = ox0 + (k * (ox1 - ox0)) / 3 - T / 2;
    add('Cripple', x, hdr + T, zf, T, lowTop - T - hdr - T, D);
    add('Cripple', x, T, zf, T, sillTop - 2 * T, D);
  }
  // Insert platform: ledger on the wall, two joists to the sill, a 3/4" deck
  add('Platform ledger', ox0, sillTop - D, 0, ox1 - ox0, D, T);
  for (const x of [ox0 + 2, ox1 - 2 - T]) add('Platform joist', x, sillTop - D, T, T, D, zf - T);
  add('Platform deck, 3/4"', ox0, sillTop, 0, ox1 - ox0, 0.75, lowFace, 'back');
  // Upper front frame, on the shelf, studs at 16" on center
  const zu = upFace - D;
  add('Bottom plate', 0, upBot, zu, W, T, D);
  add('Top plate', 0, top - T, zu, W, T, D);
  const xs = [0, W - T];
  for (let at = 16; at < W - T - 2; at += 16) xs.push(at - T / 2);
  for (const x of xs) add('Stud', x, upBot + T, zu, T, top - upBot - 2 * T, D);
  // Sides: a back stud on the wall each side, three blocks to the front frame, lower and upper
  for (const x of [0, W - D]) {
    add('Back stud', x, 0, 0, D, lowTop, T);
    add('Back stud', x, upBot, 0, D, top - upBot, T);
    for (const y of [0, (lowTop - T) / 2, lowTop - T]) add('Side block', x, y, T, D, T, zf - T);
    for (const y of [upBot, (upBot + top - T) / 2, top - T]) add('Side block', x, y, T, D, T, zu - T);
  }
  // On the ceiling over the chimney: the wall ledger and the fascia backer the chimney's top plate screws into
  if (ceilingLayer) {
    add('Ceiling ledger (2x4 flat)', -0.75, ceilingLayer.y, 0, W + 1.5, T, D);
    add('Fascia backer (2x4 flat)', -0.75, ceilingLayer.y, ceilingLayer.fasciaBack - D, W + 1.5, T, D);
  }
  return out;
}
