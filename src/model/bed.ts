// Beds: a platform bed on a set-back plywood base (drawers in its sides if wanted), a low solid frame on
// block feet at the corners (the modern platform look), or a frame bed on
// legs with rails and slats; a headboard (flat panel, slab, or upholstered by others) on the bed or
// hung on the wall; a footboard for a frame bed. Sized from the mattress. The hours are starting
// standards for a one-off bed in a cabinet shop, to be adjusted as Cody builds them.
//
// Bed-local coordinates: x across the width (0 at the middle), y up from the floor, z along the
// length from the headboard face (0) toward the foot.
import { furnitureComponentsPriced } from './quote';
import { finishWords } from './stains';
import type { Project } from './types';
import { uid } from './defaults';
import { amPerBF } from './faceframe';
import { eaglePrice } from './eagle';
import { bySize, qtyOf, type TableBox, type TablePart } from './tableParts';
import type { TableFinish } from './furniture';
import { tableFinishLabel } from './furniture';
import { fmt } from '../units';
import { applyEdits, editHours } from './pieceEdits';

export type MattressSize = 'twin' | 'twinxl' | 'full' | 'queen' | 'king' | 'calking' | 'custom';
export const mattressSizes: Record<Exclude<MattressSize, 'custom'>, { label: string; w: number; l: number }> = {
  twin: { label: 'Twin (38 × 75)', w: 38, l: 75 },
  twinxl: { label: 'Twin XL (38 × 80)', w: 38, l: 80 },
  full: { label: 'Full (54 × 75)', w: 54, l: 75 },
  queen: { label: 'Queen (60 × 80)', w: 60, l: 80 },
  king: { label: 'King (76 × 80)', w: 76, l: 80 },
  calking: { label: 'California king (72 × 84)', w: 72, l: 84 },
};

export interface Bed {
  /** Hand changes after the builder laid it out (see pieceEdits.ts). */
  edits?: import('./pieceEdits').PieceEdits['edits'];
  added?: import('./pieceEdits').PieceEdits['added'];
  id: string;
  name: string;
  mattress: MattressSize;
  /** Custom mattress size (width × length) when mattress is 'custom'. */
  mattressW?: number;
  mattressL?: number;
  /** How thick the mattress is: where its top lands, and how much headboard shows above it. */
  mattressH: number;
  /** platform: a deck on a set-back plywood base. feet: a solid rail frame on block feet at the corners, a plywood deck inside. frame: legs, rails and slats. */
  style: 'platform' | 'feet' | 'frame';
  /** Feet style: the frame rails' height and thickness. */
  railH?: number;
  railT?: number;
  /** Feet style: the square block feet's size, and how far in from the frame's outside faces they sit. */
  footW?: number;
  footIn?: number;
  /** Headboard thickness (a slab of glued-up boards is often 1-1/2"–1-3/4"). */
  headT?: number;
  /** Headboard past the frame each side (0 = flush with the frame). */
  headOver?: number;
  /** Feet style: the headboard runs down to the floor behind the frame (unset = yes), or stops at the frame's bottom. */
  headToFloor?: boolean;
  /** Top of the deck (platform) or the slats (frame) off the floor. */
  deckH: number;
  /** Platform: drawers in the base under each side (0 = none). */
  drawers: number;
  drawerSides: 'both' | 'left' | 'right';
  headboard: 'none' | 'panel' | 'slab' | 'upholstered';
  /** Top of the headboard off the floor. */
  headH: number;
  /** On the bed, or hung on the wall on a French cleat (no posts). */
  headMount: 'bed' | 'wall';
  /** Frame beds: a footboard and its height. */
  footboard: boolean;
  footH: number;
  species: string;
  /** Paint grade: plywood and poplar, painted. Stain grade: veneer plywood and the species. Solid: the species throughout, plywood only in the deck under the mattress. */
  grade: 'paint' | 'stain' | 'solid';
  /** How the side rails meet the posts (pieceEngineering.ts). Unset: mortised bed-rail hooks. */
  railJoint?: import('./pieceEngineering').BedRailJoint;
  finish: TableFinish;
  /** Stained: which stain (stains.ts), or 'custom' with its color matched to a sample. Painted: the color. */
  stain?: string;
  stainHex?: string;
  paintHex?: string;
  finishPrice: number;
  /** Lumber price per board foot typed in; 0 = A&M's list price for the species. */
  pricePerBF: number;
  /** The upholsterer's price for an upholstered headboard. */
  upholsteryPrice: number;
  notes: string;
  /** Where it stands: the headboard against a wall (unset = the back wall, centered). */
  /** Shown in this room's 3D, floor plan and elevations; false = a separate piece, quoted and drawn on its own sheet only. Unset = in the room. */
  inRoom?: boolean;
  /** Offered as an option on the proposal (its name): priced on its own, in only if the client ticks it. */
  option?: string;
  wall?: 'back' | 'left' | 'right' | 'front';
  offset?: number;
}

export const newBed = (): Bed => ({
  id: uid('bed'), name: 'Bed', mattress: 'queen', mattressH: 12, style: 'platform', deckH: 14, drawers: 0, drawerSides: 'both',
  headboard: 'panel', headH: 50, headMount: 'bed', footboard: false, footH: 22, species: 'Poplar', grade: 'paint', finish: 'paint', finishPrice: 0,
  pricePerBF: 0, upholsteryPrice: 0, notes: '',
});

export const bedsOf = (p: Project): Bed[] => (p.beds ?? []).map((b) => ({ ...newBed(), ...b }));

/** The mattress the bed is sized to. */
export function mattressOf(b: Bed): { w: number; l: number } {
  if (b.mattress === 'custom') return { w: b.mattressW ?? 60, l: b.mattressL ?? 80 };
  return mattressSizes[b.mattress];
}

/** Clearance around the mattress, each side; the frame's members. */
const CLEAR = 0.5, BORDER = 1.5, SETBACK = 3, LEG = 3, RAIL_T = 1.5, RAIL_H = 7, HB_T = 1.25, PLY = 0.75;
/** The bed's construction sizes, for the components (pieceConstruction.ts). */
export const BED_DIMS = { CLEAR, BORDER, SETBACK, LEG, RAIL_T, RAIL_H, HB_T, PLY } as const;
export const headThick = (b: Bed) => b.headT ?? HB_T;

/** The feet style's sizes, with the starting ones filled in. */
export function feetOf(b: Bed) {
  return { railH: b.railH ?? 5, railT: b.railT ?? 1.75, footW: b.footW ?? 4.5, footIn: b.footIn ?? 2.5, headToFloor: b.headToFloor ?? true };
}
const headT = (b: Bed) => b.headT ?? HB_T;

/** Outside size: width across, length from the headboard face to the foot, and where the mattress sits. */
export function bedSize(b: Bed): { W: number; L: number; innerW: number; innerL: number; top: number } {
  const m = mattressOf(b);
  const innerW = m.w + 2 * CLEAR, innerL = m.l + 2 * CLEAR;
  if (b.style === 'feet') { const t = feetOf(b).railT; return { W: innerW + 2 * t, L: innerL + 2 * t, innerW, innerL, top: b.deckH + b.mattressH }; }
  const side = b.style === 'platform' ? BORDER : LEG;
  return { W: innerW + 2 * side, L: innerL + (b.style === 'platform' ? BORDER : LEG) + (b.headboard !== 'none' && b.headMount === 'bed' ? 0 : b.style === 'platform' ? BORDER : LEG), innerW, innerL, top: b.deckH + b.mattressH };
}

const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): TableBox => ({ min: [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)], size: [Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)] });

/** The bed's parts, placed: the 3D draws them, the estimate counts them. Roles reuse the table's so the 3D colors them alike. */
export function bedParts(b: Bed): TablePart[] {
  const { W, L, innerW, innerL } = bedSize(b);
  const out: TablePart[] = [];
  const hw = W / 2;
  const headZ = b.headboard !== 'none' && b.headMount === 'bed' ? 0 : b.style === 'platform' ? BORDER : LEG;
  const z0 = b.headboard !== 'none' && b.headMount === 'bed' ? 0 : 0;
  const footZ = L;
  if (b.style === 'platform') {
    // Deck: 3/4" plywood with a solid border band all around, the mattress sitting on it
    const deckY = b.deckH - PLY;
    out.push({ role: 'top', name: 'Deck', qty: 1, length: L, width: W, thick: PLY, note: `3/4" ${b.grade === 'stain' ? b.species.toLowerCase() : 'birch'} plywood, edged with ${fmt(BORDER)} solid ${b.grade === 'paint' ? 'stock' : b.species.toLowerCase()}`, boxes: [box(-hw, deckY, z0, hw, b.deckH, footZ)] });
    // Mattress stop: 3/4" × 1-1/2" solid on the deck's outer edge, across the foot (full width) and along each side (butting the foot piece)
    const ST = 0.75, SH = 1.5;
    out.push(...bySize({ role: 'lip', name: 'Mattress stop', note: 'solid, around the foot and sides, keeps the mattress from sliding' }, [
      { length: 2 * hw, width: SH, thick: ST, box: box(-hw, b.deckH, footZ - ST, hw, b.deckH + SH, footZ) },
      { length: footZ - ST - z0, width: SH, thick: ST, box: box(-hw, b.deckH, z0, -hw + ST, b.deckH + SH, footZ - ST) },
      { length: footZ - ST - z0, width: SH, thick: ST, box: box(hw - ST, b.deckH, z0, hw, b.deckH + SH, footZ - ST) },
    ]));
    // Base: a plywood box set back from the deck edge, with a center spine and cross supports
    const bx = hw - SETBACK, bz0 = z0 + (headZ ? 0 : 1), bz1 = footZ - SETBACK, bh = deckY;
    out.push({ role: 'apron', name: 'Base side', qty: 2, length: bz1 - bz0, width: bh, thick: PLY, note: `${b.grade === 'solid' ? `solid ${b.species.toLowerCase()}, glued up` : '3/4" plywood'}${b.drawers ? `, cut out for ${b.drawers} drawer${b.drawers > 1 ? 's' : ''}` : ''}`, boxes: [box(-bx, 0, bz0, -bx + PLY, bh, bz1), box(bx - PLY, 0, bz0, bx, bh, bz1)] });
    out.push({ role: 'apron', name: 'Base end', qty: 2, length: 2 * bx, width: bh, thick: PLY, note: b.grade === 'solid' ? `solid ${b.species.toLowerCase()}, glued up` : '3/4" plywood', boxes: [box(-bx, 0, bz0, bx, bh, bz0 + PLY), box(-bx, 0, bz1 - PLY, bx, bh, bz1)] });
    out.push({ role: 'stretcher', name: 'Center spine and cross supports', qty: 1, length: bz1 - bz0, width: bh, thick: PLY, note: 'spine down the middle, a cross support every 24"', boxes: [box(-PLY / 2, 0, bz0, PLY / 2, bh, bz1)] });
    // Drawers: fronts in the base sides
    if (b.drawers > 0) {
      const sides = b.drawerSides === 'both' ? [-1, 1] : b.drawerSides === 'left' ? [-1] : [1];
      const run = bz1 - bz0 - 2 * PLY - 2, fw = run / b.drawers - 0.125, fh = Math.max(3, bh - 2);
      // The drawer fronts, alike ones listed together (one component per size)
      const pieces: { length: number; width: number; thick: number; box: TableBox }[] = [];
      for (const sd of sides) for (let i = 0; i < b.drawers; i++) {
        const z = bz0 + PLY + 1 + i * (fw + 0.125);
        pieces.push({ length: fw, width: fh, thick: 0.75, box: box(sd * bx, 1, z, sd * (bx + 0.75), 1 + fh, z + fw) });
      }
      out.push(...bySize({ role: 'shelf', name: 'Drawer front', note: `drawer${b.drawers > 1 ? 's' : ''} under the ${sides.length > 1 ? 'left and right sides' : sides[0] < 0 ? 'left side' : 'right side'}` }, pieces));
    }
  } else if (b.style === 'feet') {
    // A solid rail frame, the deck flush with its top, on square block feet set in from the corners
    const f = feetOf(b), t = f.railT, ry0 = b.deckH - f.railH;
    out.push({ role: 'apron', name: 'Side rail', qty: 2, length: L, width: f.railH, thick: t, note: `solid ${b.grade === 'paint' ? 'poplar' : b.species.toLowerCase()}, full length; the end rails fit between them (dowels or bed bolts)`, boxes: [box(-hw, ry0, 0, -hw + t, b.deckH, L), box(hw - t, ry0, 0, hw, b.deckH, L)] });
    out.push({ role: 'apron', name: 'End rail', qty: 2, length: W - 2 * t, width: f.railH, thick: t, note: 'between the side rails', boxes: [box(-hw + t, ry0, 0, hw - t, b.deckH, t), box(-hw + t, ry0, L - t, hw - t, b.deckH, L)] });
    out.push({ role: 'stretcher', name: 'Deck cleat', qty: 4, length: innerL, width: 1.5, thick: 1.5, note: 'glued and screwed inside the rails, 3/4" down, carrying the deck', boxes: [box(-hw + t, b.deckH - PLY - 1.5, t, -hw + t + 1.5, b.deckH - PLY, L - t), box(hw - t - 1.5, b.deckH - PLY - 1.5, t, hw - t, b.deckH - PLY, L - t)] });
    out.push({ role: 'top', name: 'Deck', qty: innerW > 50 ? 2 : 1, length: innerL, width: innerW > 50 ? innerW / 2 : innerW, thick: PLY, note: `3/4" ${b.grade === 'stain' ? b.species.toLowerCase() : 'birch'} plywood${b.grade === 'solid' ? ' (hidden under the mattress)' : ''}, flush with the top of the frame${innerW > 50 ? '; two pieces meeting over the center support' : ''}; a few 1" holes to let the mattress breathe`, boxes: [box(-hw + t, b.deckH - PLY, t, hw - t, b.deckH, L - t)] });
    if (innerW > 50) {
      out.push({ role: 'stretcher', name: 'Center support', qty: 1, length: innerL, width: 3.5, thick: 1.5, note: 'down the middle under the deck seam, into the end rails', boxes: [box(-0.75, b.deckH - PLY - 3.5, t, 0.75, b.deckH - PLY, L - t)] });
      const fz = [L / 3, (2 * L) / 3];
      out.push({ role: 'leg', name: 'Center support foot', qty: 2, length: b.deckH - PLY - 3.5, width: 3, thick: 3, note: 'under the center support, out of sight', boxes: fz.map((z) => box(-1.5, 0, z - 1.5, 1.5, b.deckH - PLY - 3.5, z + 1.5)) });
    }
    const fx = hw - f.footIn - f.footW, fzs = [f.footIn, L - f.footIn - f.footW];
    out.push({ role: 'leg', name: 'Foot', qty: 4, length: Math.max(0.5, ry0), width: f.footW, thick: f.footW, note: `solid block ${fmt(f.footW)} square, ${fmt(f.footIn)} in from the frame's outside faces, glued and screwed up into the rails`, boxes: [-1, 1].flatMap((sx) => fzs.map((z) => box(sx < 0 ? -hw + f.footIn : fx, 0, z, sx < 0 ? -hw + f.footIn + f.footW : fx + f.footW, Math.max(0.5, ry0), z + f.footW))) });
  } else {
    // Frame: four legs, side and end rails, cleats and slats; a center rail on legs for wide beds
    const legH = Math.max(b.deckH + 4, b.footboard ? b.footH : 0);
    for (const [x, z] of [[-hw, z0], [hw - LEG, z0], [-hw, footZ - LEG], [hw - LEG, footZ - LEG]] as const) {
      const headPost = z === z0 && b.headboard !== 'none' && b.headMount === 'bed';
      out.push({ role: 'leg', name: headPost ? 'Headboard post' : b.footboard && z !== z0 ? 'Footboard post' : 'Leg', qty: 1, length: headPost ? b.headH : legH, width: LEG, thick: LEG, boxes: [box(x, 0, z, x + LEG, headPost ? b.headH : legH, z + LEG)] });
    }
    const ry0 = b.deckH - 3.5, ry1 = ry0 + RAIL_H;
    out.push({ role: 'apron', name: 'Side rail', qty: 2, length: footZ - z0 - 2 * LEG, width: RAIL_H, thick: RAIL_T, note: 'bed rail fasteners into the posts; a cleat inside carries the slats', boxes: [box(-hw, ry0, z0 + LEG, -hw + RAIL_T, ry1, footZ - LEG), box(hw - RAIL_T, ry0, z0 + LEG, hw, ry1, footZ - LEG)] });
    out.push({ role: 'apron', name: 'End rail', qty: b.headboard !== 'none' && b.headMount === 'bed' ? 1 : 2, length: W - 2 * LEG, width: RAIL_H, thick: RAIL_T, boxes: [box(-hw + LEG, ry0, footZ - RAIL_T, hw - LEG, ry1, footZ), ...(b.headboard !== 'none' && b.headMount === 'bed' ? [] : [box(-hw + LEG, ry0, z0, hw - LEG, ry1, z0 + RAIL_T)])] });
    const n = Math.ceil(innerL / 6);
    out.push({ role: 'slat', name: 'Slat', qty: n, length: innerW + 1, width: 3.5, thick: 0.75, note: 'about 2-1/2" apart, screwed to the cleats', boxes: Array.from({ length: n }, (_, i) => { const z = z0 + LEG + i * (innerL / n); return box(-innerW / 2 - 0.5, b.deckH - 0.75, z, innerW / 2 + 0.5, b.deckH, z + 3.5); }) });
    if (innerW > 50) out.push({ role: 'stretcher', name: 'Center rail on legs', qty: 1, length: innerL, width: 3.5, thick: 1.5, note: 'down the middle under the slats, with two legs to the floor', boxes: [box(-0.75, 0, z0 + LEG, 0.75, b.deckH - 0.75, footZ - LEG)] });
    if (b.footboard) out.push({ role: 'breadboard', name: 'Footboard panel', qty: 1, length: W - 2 * LEG, width: b.footH - ry1, thick: HB_T, note: 'frame and flat panel between the posts', boxes: [box(-hw + LEG, ry1, footZ - HB_T, hw - LEG, b.footH - 1, footZ)] });
  }
  // Headboard: across the full width at the head, from the deck (or the wall cleat) up to its height
  if (b.headboard !== 'none') {
    const ht = headT(b), over = b.style === 'frame' && b.headMount === 'bed' ? 0 : b.headOver ?? 0;
    const y0 = b.headMount === 'wall' ? b.deckH + 2 : b.style === 'platform' ? 0 : b.style === 'feet' ? (feetOf(b).headToFloor ? 0 : b.deckH - feetOf(b).railH) : b.deckH - 3.5;
    const x0 = (b.style === 'frame' && b.headMount === 'bed' ? -hw + LEG : -hw) - over, x1 = -x0;
    out.push({ role: b.headboard === 'upholstered' ? 'cushion' : 'breadboard', name: b.headboard === 'upholstered' ? 'Upholstered headboard' : b.headboard === 'panel' ? 'Headboard, frame and flat panels' : 'Headboard, solid slab',
      qty: 1, length: x1 - x0, width: b.headH - y0, thick: ht,
      note: b.headMount === 'wall' ? 'hung on the wall on a French cleat, its bottom just above the mattress' : b.style === 'platform' ? 'fastened to the base and deck' : b.style === 'feet' ? `behind the frame${feetOf(b).headToFloor ? ', down to the floor' : ''}, bolted to the head rail${b.headboard === 'slab' ? '; boards glued up edge to edge, a batten across the back to keep it flat' : ''}` : 'between the headboard posts',
      boxes: [box(x0, y0, -ht, x1, b.headH, 0)] });
  }
  // The mattress, for scale in the 3D (not built, not priced)
  const mz0 = b.style === 'platform' ? 0 : b.style === 'feet' ? feetOf(b).railT - CLEAR : LEG, mw = mattressOf(b).w, ml = mattressOf(b).l;
  out.push({ role: 'cushion', name: 'Mattress (for scale)', qty: 0, length: ml, width: mw, thick: b.mattressH, boxes: [box(-mw / 2, b.deckH, mz0 + CLEAR, mw / 2, b.deckH + b.mattressH, mz0 + CLEAR + ml)] });
  return applyEdits(out, b);
}

/** Things to check on the design, in plain words. */
export function bedChecks(b: Bed): string[] {
  const out: string[] = [];
  const { top } = bedSize(b);
  if (top < 20 || top > 27) out.push(`The mattress top is ${fmt(top)} off the floor; 20"–25" is comfortable to sit on and get in and out (lower for a low platform look).`);
  if (b.headboard !== 'none') {
    const shows = b.headH - top;
    if (shows < 10) out.push(`Only ${fmt(shows)} of headboard shows above the mattress; 14"–24" is typical, more to sit up against.`);
  }
  if (b.style === 'platform' && b.drawers > 0) {
    const fh = b.deckH - PLY - 2;
    if (fh < 6) out.push(`The base is only ${fmt(b.deckH - PLY)} tall: drawers ${fmt(fh)} high hold little; raise the deck to 16"+ for useful drawers.`);
    out.push('Leave about 22" clear beside the bed for the drawers to open, plus room to stand.');
  }
  if (b.style === 'feet') {
    const f = feetOf(b), lift = b.deckH - f.railH;
    if (lift < 1.5) out.push(`The feet are only ${fmt(lift)} tall: raise the deck or lower the rails so the frame floats on them.`);
    if (f.footIn > 6) out.push(`The feet are ${fmt(f.footIn)} in from the corners; past about 6" the corners can tip when someone sits on the edge.`);
    if (mattressOf(b).w > 50) out.push('A bed this wide gets a center support with two hidden feet under the deck seam.');
  }
  if (b.style === 'frame' && mattressOf(b).w > 50) out.push('A bed this wide gets a center rail on two legs under the slats so the slats don’t sag.');
  if (b.headboard === 'upholstered') out.push('Upholstered headboard by the upholsterer: fabric to be selected; the shop builds the plywood back and the mounting.');
  if (b.headMount === 'wall') out.push('A wall-hung headboard goes on a French cleat screwed into the studs; locate them before setting its width.');
  return out;
}

/** Labor standards for beds, in hours. */
export const bedStandards = {
  layout: 2,
  platformBase: 6, deckPerSqFt: 0.06, drawerEach: 1.5,
  legs: 3, rails: 4, slats: 2, centerRail: 1, footboard: 5,
  feetRails: 5, feet: 1.5, deckCleats: 1.5, centerSupport: 1,
  headPanel: 6, headSlab: 3, headUpholstered: 2, wallCleat: 0.5, headPerSqFt: 0.06,
  sandPerSqFt: 0.04, finishBase: { clear: 3, stain: 4, paint: 4, oil: 2, painter: 0 } as Record<TableFinish, number>, finishPerSqFt: 0.05,
  delivery: 3,
};

/** Hours and materials for one bed. */
export function bedEstimate(b: Bed, p: Project): { hours: { label: string; hours: number }[]; materials: { label: string; cost: number; detail: string; missing?: string }[] } {
  const s = bedStandards;
  const { W, L } = bedSize(b);
  // A job priced before exact components keeps its mattress stops as they were estimated: three at the inside width
  const { innerW } = bedSize(b);
  const exact = bedParts(b);
  const stops = exact.filter((x) => x.name === 'Mattress stop');
  const parts = furnitureComponentsPriced(p) && stops.length ? [...exact.filter((x) => x.name !== 'Mattress stop'), { ...stops[0], qty: 3, length: innerW, width: 1.5, thick: 0.75, boxes: stops.flatMap((x) => x.boxes) }] : exact;
  const deckSqFt = (W * L) / 144;
  const hb = parts.find((x) => x.name.startsWith('Headboard') || x.name.startsWith('Upholstered'));
  const hbSqFt = hb ? (hb.length * hb.width) / 144 : 0;
  const fronts = parts.filter((x) => x.name === 'Drawer front');
  const drawerCount = qtyOf(parts, 'Drawer front');
  const hours: { label: string; hours: number }[] = [{ label: 'Layout, drawings and stock selection', hours: s.layout }];
  if (b.style === 'platform') {
    hours.push({ label: `Platform base and deck (${deckSqFt.toFixed(1)} sq ft)`, hours: s.platformBase + s.deckPerSqFt * deckSqFt });
    if (drawerCount) hours.push({ label: `${drawerCount} drawers: fronts, slides and fitting`, hours: drawerCount * s.drawerEach });
  } else if (b.style === 'feet') {
    hours.push({ label: 'Frame rails, joined at the corners', hours: s.feetRails }, { label: 'Corner feet', hours: s.feet },
      { label: `Cleats and plywood deck (${deckSqFt.toFixed(1)} sq ft)`, hours: s.deckCleats + s.deckPerSqFt * deckSqFt });
    if (parts.some((x) => x.name === 'Center support')) hours.push({ label: 'Center support and its feet', hours: s.centerSupport });
  } else {
    hours.push({ label: 'Legs and posts', hours: s.legs }, { label: 'Rails with bed rail fasteners, cleats', hours: s.rails }, { label: 'Slats', hours: s.slats });
    if (parts.some((x) => x.name === 'Center rail on legs')) hours.push({ label: 'Center rail on legs', hours: s.centerRail });
    if (b.footboard) hours.push({ label: 'Footboard', hours: s.footboard });
  }
  if (b.headboard !== 'none') {
    const base = b.headboard === 'panel' ? s.headPanel : b.headboard === 'slab' ? s.headSlab : s.headUpholstered;
    hours.push({ label: b.headboard === 'upholstered' ? 'Headboard back and mounting (upholstered by others)' : `Headboard, ${b.headboard === 'panel' ? 'frame and flat panels' : 'solid slab'}`, hours: base + (b.headboard === 'upholstered' ? 0 : s.headPerSqFt * hbSqFt) });
    if (b.headMount === 'wall') hours.push({ label: 'French cleat, hung on the wall', hours: s.wallCleat });
  }
  if (b.grade === 'solid') {
    const glued = parts.filter((x) => x.qty > 0 && x.thick === PLY && x.role !== 'top' && x.role !== 'lip' && x.role !== 'slat').reduce((t, x) => t + (x.qty * x.length * x.width) / 144, 0)
      + (b.headboard === 'panel' ? hbSqFt * 0.6 : 0);
    if (glued > 0) hours.push({ label: `Glue-ups and flattening, solid wood (${glued.toFixed(1)} sq ft)`, hours: 1 + 0.08 * glued });
  }
  const finishArea = deckSqFt * 1.5 + hbSqFt * 2;
  hours.push({ label: 'Sanding', hours: s.sandPerSqFt * finishArea + 1 });
  if (b.finish !== 'painter') hours.push({ label: tableFinishLabel[b.finish], hours: s.finishBase[b.finish] + s.finishPerSqFt * finishArea });
  hours.push(...editHours(b));
  hours.push({ label: 'Delivery, assembly and set in place', hours: s.delivery });

  // Materials: sheet goods by area, solid stock by board foot, drawer boxes and slides, hardware
  // A paneled headboard is about 40% solid frame and 60% plywood panels; an upholstered one is a plywood back
  const built = parts.filter((x) => x.qty > 0);
  const allSolid = b.grade === 'solid';
  const hbSolid = (x: TablePart) => (x.name.startsWith('Upholstered') ? 0 : allSolid ? 1 : x.name.includes('flat panel') || x.name.includes('Footboard') ? 0.4 : 1);
  // Solid wood: every 3/4" part but the deck is lumber too (the base, drawer fronts)
  const plyPart = (x: TablePart) => x.thick === PLY && x.role !== 'lip' && x.role !== 'slat' && x.name !== 'Drawer front' && (!allSolid || x.role === 'top');
  const sheetArea = (built.filter(plyPart).reduce((t, x) => t + x.qty * x.length * x.width, 0)
    + built.filter((x) => x.role === 'breadboard' || x.role === 'cushion').reduce((t, x) => t + (1 - hbSolid(x)) * x.length * x.width, 0)) * 1.2;
  const sheets = Math.max(1, Math.ceil(sheetArea / (48 * 96)));
  const sheetMat = b.grade === 'stain' ? `3/4" ${b.species.toLowerCase()} plywood` : '3/4" paint-grade birch plywood';
  const sheetPrice = p.sheetPrices?.[sheetMat] ?? p.cutlist?.stock.find((x) => x.material === sheetMat)?.price ?? 0;
  const solidBF = built.filter((x) => x.thick !== PLY || x.role === 'lip' || x.role === 'slat' || (allSolid && !plyPart(x) && x.role !== 'breadboard' && x.role !== 'cushion')).reduce((t, x) => t + ((x.role === 'breadboard' || x.role === 'cushion' ? hbSolid(x) : 1) * x.qty * x.length * x.width * Math.max(1, x.thick + 0.25)) / 144, 0) * 1.3;
  const sp = b.grade === 'paint' ? 'Poplar' : b.species;
  const perBF = b.pricePerBF || amPerBF(sp)?.perBF || 0;
  const materials: { label: string; cost: number; detail: string; missing?: string }[] = [
    { label: `Plywood (${sheetMat.replace(/^3\/4" /, '')})`, cost: sheets * sheetPrice, detail: `${sheets} sheet${sheets > 1 ? 's' : ''}`, ...(sheetPrice ? {} : { missing: `Enter a price for ${sheetMat} (price book or Shop › Cut lists)` }) },
    { label: `${sp} lumber`, cost: solidBF * perBF, detail: `about ${Math.ceil(solidBF)} BF${perBF ? ` at $${perBF.toFixed(2)}/BF${b.pricePerBF ? '' : ' (A&M list)'}` : ''}`, ...(perBF ? {} : { missing: `Enter a $/BF for ${sp.toLowerCase()}` }) },
    { label: 'Glue, fasteners, abrasives', cost: 40, detail: b.style === 'frame' ? 'plus bed rail fasteners' : 'screws, glue, sandpaper' },
  ];
  if (b.style === 'frame') materials.push({ label: 'Bed rail fasteners', cost: 30, detail: '4 sets' });
  if (drawerCount) {
    // Each drawer box at its own front's size
    const sizes = fronts.map((f) => ({ n: f.qty, each: eaglePrice('drawerBox', f.length - 1, Math.max(3, f.width - 1.5), 21) }));
    const boxes = sizes.reduce((t, x) => t + x.n * x.each, 0);
    materials.push({ label: 'Drawer boxes (Eagle dovetail) and full-extension slides', cost: sizes.length === 1 ? drawerCount * (sizes[0].each + 38) : boxes + drawerCount * 38, detail: sizes.length === 1 ? `${drawerCount} × about $${Math.round(sizes[0].each)} box + $38 slides` : `${sizes.map((x) => `${x.n} × about $${Math.round(x.each)}`).join(' and ')} boxes, + $38 slides each` });
  }
  if (b.headboard === 'upholstered') materials.push({ label: 'Headboard upholstery (upholsterer)', cost: b.upholsteryPrice, detail: b.upholsteryPrice ? 'upholsterer’s price' : 'enter the upholsterer’s price', ...(b.upholsteryPrice ? {} : { missing: 'Get the upholsterer’s price for the headboard' }) });
  if (b.finish === 'painter') materials.push({ label: 'Finishing (by others)', cost: b.finishPrice, detail: 'Finisher’s price' });
  else materials.push({ label: 'Finish materials', cost: finishArea * 0.9 + 25, detail: tableFinishLabel[b.finish] });
  return { hours, materials };
}

/** The scope line, in the wording of the quotes. */
export function bedScope(b: Bed): string {
  const m = mattressOf(b);
  const { W, L, top } = bedSize(b);
  const size = b.mattress === 'custom' ? `${fmt(m.w)} × ${fmt(m.l)} mattress` : `${mattressSizes[b.mattress].label.replace(/ \(.*/, '').toLowerCase()} mattress`;
  return [
    `${b.name}: custom ${b.style === 'platform' ? 'platform bed' : 'bed frame'} for a ${size}, approx ${fmt(W)}W x ${fmt(L)}L, mattress top about ${fmt(top)} off the floor`,
    b.grade === 'paint' ? 'paint grade' : b.grade === 'solid' ? `solid ${b.species.toLowerCase()} throughout` : `${b.species.toLowerCase()}`,
    b.style === 'platform' ? `solid deck on a set-back base${b.drawers ? ` with (${b.drawers * (b.drawerSides === 'both' ? 2 : 1)}) drawers` : ''}` : b.style === 'feet' ? `solid ${fmt(feetOf(b).railH)} frame on block feet at the corners, plywood deck` : `legs, rails and slats${b.footboard ? ' with a footboard' : ''}`,
    b.headboard === 'none' ? '' : `${b.headboard === 'panel' ? 'flat panel' : b.headboard === 'slab' ? 'solid' : 'upholstered (fabric to be selected)'} headboard about ${fmt(b.headH)} high${b.headMount === 'wall' ? ', wall mounted' : ''}`,
    b.finish === 'painter' ? 'finish by others' : finishWords(b, tableFinishLabel[b.finish].replace(' (shop)', '').toLowerCase() + ' finish'),
    'delivered and assembled in place',
  ].filter(Boolean).join('; ');
}
