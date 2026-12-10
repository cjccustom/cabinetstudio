// Case pieces: nightstands, dressers, chests, sideboards and media consoles. A plywood case with a
// solid wood top, standing on legs or a set-back plinth, its face divided into rows of drawers,
// doors or open shelves (a row can be split two or three across). Fronts are full overlay with
// 1/8" gaps, or inset in a face frame. The hours are starting standards for one-off case furniture
// in a cabinet shop, to be adjusted as Cody builds them.
//
// Piece-local coordinates: x across the width (0 at the middle), y up from the floor, z front to
// back (0 at the middle, the front at +z).
import { calcOf, furnitureComponentsPriced } from './quote';
import { finishWords } from './stains';
import type { Project } from './types';
import { uid } from './defaults';
import { amPerBF } from './faceframe';
import { eaglePrice } from './eagle';
import { bySize, qtyOf, type TableBox, type TablePart } from './tableParts';
import type { TableFinish } from './furniture';
import { movementCoef, tableFinishLabel } from './furniture';
import { fmt } from '../units';
import { applyEdits, editHours } from './pieceEdits';
import { annotateParts, caseComponent, caseDefaultSpecies, caseStock, grainChecks, hasComponentChoices, hasSpeciesChoices, mixedMaterialWords } from './componentMaterial';
import { caseConstruction } from './pieceConstruction';

export type CaseKind = 'nightstand' | 'dresser' | 'chest' | 'sideboard' | 'media';
export interface CaseRow {
  id: string;
  type: 'drawer' | 'doors' | 'open';
  /** Height on the face, front edge to front edge; null = share what's left with the other null rows. */
  h: number | null;
  /** Side by side across the width: 1, 2 or 3. */
  split: 1 | 2 | 3;
  /** Doors and open rows: adjustable shelves inside. */
  shelves?: number;
}

export interface CasePiece {
  /** Hand changes after the builder laid it out (see pieceEdits.ts). */
  edits?: import('./pieceEdits').PieceEdits['edits'];
  added?: import('./pieceEdits').PieceEdits['added'];
  id: string;
  name: string;
  kind: CaseKind;
  /** How many alike (a pair of nightstands): the second and later ones go faster, layout and setups done once. */
  qty?: number;
  /** Overall, top included. */
  width: number;
  depth: number;
  height: number;
  /** legs: the case stands on four legs. plinth: a base set back under the case. */
  base: 'legs' | 'plinth';
  /** Floor to the bottom of the case. */
  baseH: number;
  leg: 'tapered' | 'square' | 'turned';
  legSize: number;
  /** Solid top: thickness and how far it overhangs the case at the front and sides. */
  topT: number;
  overhang: number;
  /** The face, top to bottom. */
  rows: CaseRow[];
  /** overlay: fronts cover the case edges. inset: fronts set into a face frame, flush. */
  fronts: 'overlay' | 'inset';
  frontStyle: 'slab' | 'shaker';
  hardware: 'knobs' | 'pulls' | 'none';
  species: string;
  /** Materials by component (6.6b): a species or grain direction for a component (top, sides, drawer fronts, doors…); unset = by the grade, along the grain. */
  components?: import('./componentMaterial').ComponentMaterials;
  /** paint: birch plywood and poplar. stain: veneer plywood and the species. solid: the species for everything you see; plywood only for the back, bottom and web frames. */
  grade: 'paint' | 'stain' | 'solid';
  /**
   * A solid piece's construction (6.6b final closeout, owner-approved; chosen per piece): hybrid = visible solid wood with plywood
   * bottom, sub-top, back and dividers (solid web frames where their joinery needs lumber); traditional = solid case, bottom, sub-top,
   * shiplapped back and dividers. Unset on an older solid piece: built as it always was (traditional) and flagged until chosen.
   */
  solidMethod?: 'hybrid' | 'traditional';
  /** How the case is joined, and the drawer boxes (pieceEngineering.ts). Unset: dados and rabbets (dovetails when solid); dovetailed drawers. */
  caseJoinery?: import('./pieceEngineering').CaseJoinery;
  drawerJoinery?: import('./pieceEngineering').DrawerJoinery;
  /** The drawer slides (CS-612): Blum Tandem (563H or 563F by the side thickness) or side mount. Unset: the shop's standard (furnitureSlide, Tandem). */
  slide?: 'tandem' | 'sidemount';
  /** Drawer box side thickness: 1/2", 5/8" or 3/4". Unset: the shop's standard (furnitureDrawerSide, 1/2"). */
  drawerSide?: 0.5 | 0.625 | 0.75;
  finish: TableFinish;
  /** Stained: which stain (stains.ts), or 'custom' with its color matched to a sample. Painted: the color. */
  stain?: string;
  stainHex?: string;
  paintHex?: string;
  finishPrice: number;
  /** Lumber price per board foot typed in; 0 = A&M's list price for the species. */
  pricePerBF: number;
  notes: string;
  /** Where it stands: its back against a wall (unset = the back wall), its center along it. */
  /** Shown in this room's 3D, floor plan and elevations; false = a separate piece, quoted and drawn on its own sheet only. Unset = in the room. */
  inRoom?: boolean;
  /** Offered as an option on the proposal (its name): priced on its own, in only if the client ticks it. */
  option?: string;
  wall?: 'back' | 'left' | 'right' | 'front';
  offset?: number;
}

const row = (type: CaseRow['type'], h: number | null, split: CaseRow['split'] = 1, shelves?: number): CaseRow => ({ id: uid('crow'), type, h, split, ...(shelves != null ? { shelves } : {}) });

const base = (): Omit<CasePiece, 'kind' | 'name' | 'width' | 'depth' | 'height' | 'rows'> => ({
  id: uid('case'), base: 'legs', baseH: 6, leg: 'tapered', legSize: 1.5, topT: 0.875, overhang: 0.75,
  fronts: 'overlay', frontStyle: 'slab', hardware: 'knobs', species: 'Poplar', grade: 'paint', finish: 'paint', finishPrice: 0, pricePerBF: 0, notes: '',
});

/** Each kind starts at sizes and a face that suit it. */
/** A new case piece: a solid one is built hybrid unless the owner chooses traditional (6.6b final closeout; older pieces untouched). */
export function newCase(kind: CaseKind): CasePiece {
  const made = newCaseOf(kind);
  return made.grade === 'solid' && !made.solidMethod ? { ...made, solidMethod: 'hybrid' } : made;
}
function newCaseOf(kind: CaseKind): CasePiece {
  switch (kind) {
    case 'dresser': return { ...base(), kind, name: 'Dresser', width: 60, depth: 20, height: 34, base: 'plinth', baseH: 3.5, rows: [row('drawer', 7, 2), row('drawer', null), row('drawer', null), row('drawer', null)] };
    case 'chest': return { ...base(), kind, name: 'Chest of drawers', width: 36, depth: 20, height: 50, base: 'plinth', baseH: 3.5, rows: [row('drawer', 6.5, 2), row('drawer', 7.5), row('drawer', 8.5), row('drawer', 9.5), row('drawer', null)] };
    case 'sideboard': return { ...base(), kind, name: 'Sideboard', width: 66, depth: 18, height: 36, baseH: 8, legSize: 2, rows: [row('drawer', 5, 3), row('doors', null, 3, 1)] };
    case 'media': return { ...base(), kind, name: 'Media console', width: 72, depth: 18, height: 24, base: 'plinth', baseH: 3, rows: [row('open', 6, 3), row('doors', null, 3, 1)] };
    default: return { ...base(), kind: 'nightstand', name: 'Nightstand', width: 22, depth: 16, height: 26, baseH: 8, rows: [row('drawer', 5.5), row('drawer', null)] };
  }
}

export const casesOf = (p: Project): CasePiece[] => (p.cases ?? []).map((c) => ({ ...newCase((c.kind as CaseKind) ?? 'nightstand'), ...c } as CasePiece));

/** Plywood, back, gaps and the face frame's stiles and rails. */
const PLY = 0.75, BACK = 0.25, GAP = 0.125, FF = 1.5, FRONT_T = 0.75, SETBACK = 1;
/** A drawer front wider than this takes two knobs or pulls; up to it, one. */
export const DOUBLE_PULL = 24;
/** The case's construction sizes, for the components (pieceConstruction.ts). */
export const CASE_DIMS = { PLY, BACK, GAP, FF, FRONT_T, SETBACK } as const;

const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): TableBox => ({ min: [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)], size: [Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)] });

/** The case: outside width and depth (the top overhangs it), bottom and top of the case. */
export function caseSize(c: CasePiece): { cw: number; cd: number; y0: number; y1: number; faceZ: number } {
  const cw = c.width - 2 * c.overhang, cd = c.depth - c.overhang;
  return { cw, cd, y0: c.baseH, y1: c.height - c.topT, faceZ: c.depth / 2 - c.overhang };
}

/** Each row's height on the face (fixed rows as set, the rest sharing what's left), top to bottom. */
export function rowHeights(c: CasePiece): number[] {
  const { y0, y1 } = caseSize(c);
  const face = y1 - y0;
  const fixed = c.rows.reduce((t, r) => t + (r.h ?? 0), 0);
  const free = c.rows.filter((r) => r.h == null).length;
  const each = free ? Math.max(0, (face - fixed) / free) : 0;
  return c.rows.map((r) => r.h ?? each);
}

/** One opening on the face: its row, its place across, and its rectangle on the case face. */
export interface CaseOpening { row: number; col: number; type: CaseRow['type']; x0: number; x1: number; y0: number; y1: number }
export function caseOpenings(c: CasePiece): CaseOpening[] {
  const { cw, y1 } = caseSize(c);
  const hs = rowHeights(c);
  const out: CaseOpening[] = [];
  let top = y1;
  c.rows.forEach((r, i) => {
    const bottom = top - hs[i];
    for (let k = 0; k < r.split; k++) out.push({ row: i, col: k, type: r.type, x0: -cw / 2 + (k * cw) / r.split, x1: -cw / 2 + ((k + 1) * cw) / r.split, y0: bottom, y1: top });
    top = bottom;
  });
  return out;
}

/**
 * A drawer front or door leaf: its opening, its rectangle on the face (b, w × h), and the free edge its
 * knob goes on (−1 left, +1 right; a door hinges on the other edge). Overlay fronts cover the opening with
 * half a gap all round; inset ones sit inside the face frame with a 3/32" reveal; a door opening whose
 * front is over 24" wide is a pair. One source for the 3D, the hardware and the construction (pieceConstruction.ts).
 */
export interface CaseFront { kind: 'drawer' | 'door'; o: CaseOpening; b: TableBox; w: number; h: number; knob: -1 | 1; /** Doors: one of a pair. */ pair: boolean }
export function caseFronts(c: CasePiece): CaseFront[] {
  const { cw, y0, y1, faceZ } = caseSize(c);
  const hw = cw / 2, inset = c.fronts === 'inset', caseFront = faceZ - FRONT_T;
  const out: CaseFront[] = [];
  for (const o of caseOpenings(c)) {
    if (o.type === 'open') continue;
    const inX = (x: number, side: -1 | 1) => (inset ? x + side * ((Math.abs(x) > hw - 0.01 ? FF : PLY / 2) + 0.09375) : x + side * GAP / 2);
    const inY = (y: number, side: -1 | 1) => (inset ? y + side * ((y >= y1 - 0.01 || y <= y0 + 0.01 ? FF : PLY / 2) + 0.09375) : y + side * GAP / 2);
    const fx0 = inX(o.x0, 1), fx1 = inX(o.x1, -1), fy0 = inY(o.y0, 1), fy1 = inY(o.y1, -1);
    const pair = o.type === 'doors' && fx1 - fx0 > 24;
    const pieces = pair ? [[fx0, (fx0 + fx1) / 2 - GAP / 2], [(fx0 + fx1) / 2 + GAP / 2, fx1]] : [[fx0, fx1]];
    pieces.forEach(([a, b2], k) => {
      const bx = box(a, fy0, inset ? caseFront : faceZ, b2, fy1, inset ? faceZ : faceZ + FRONT_T);
      // Knob on the free edge: a pair meets in the middle; a single door hinges on the side nearer the piece's end
      const knob: -1 | 1 = pair ? (k === 0 ? 1 : -1) : (a + b2) / 2 < 0 ? 1 : -1;
      out.push({ kind: o.type === 'drawer' ? 'drawer' : 'door', o, b: bx, w: b2 - a, h: fy1 - fy0, knob, pair });
    });
  }
  return out;
}

/** The piece's parts, placed: the 3D draws them, the estimate counts them. */
export function caseParts(c: CasePiece): TablePart[] {
  const { cw, cd, y0, y1, faceZ } = caseSize(c);
  const out: TablePart[] = [];
  const back = faceZ - cd, hw = cw / 2, inset = c.fronts === 'inset';
  // The case's front edges sit behind the overlay fronts, or behind the face frame
  const caseFront = faceZ - FRONT_T;
  const sheet = c.grade === 'paint' ? 'paint-grade birch' : c.grade === 'solid' ? 'birch' : `${c.species.toLowerCase()}`;
  const solidNote = `solid ${c.species.toLowerCase()}, glued up from boards`;
  // Traditional solid wood (chosen): a solid bottom and sub-top and a 1/2" shiplapped back; hybrid and unset: as always (plywood)
  const trad = c.grade === 'solid' && c.solidMethod === 'traditional';
  const backT = trad ? 0.5 : BACK;
  // Top: solid, glued up, overhanging the case
  out.push({ role: 'top', name: 'Top', qty: 1, length: c.width, width: c.depth, thick: c.topT, note: 'glued up from boards about 5" wide; fastened with figure-8s or buttons so it can move', boxes: [box(-c.width / 2, y1, -c.depth / 2, c.width / 2, c.height, c.depth / 2)] });
  // Case: sides, bottom, sub-top, back
  out.push({ role: 'apron', name: 'Case side', qty: 2, length: cd - FRONT_T, width: y1 - y0, thick: PLY, note: c.grade === 'solid' ? solidNote : `3/4" ${sheet} plywood, front edge banded solid`, boxes: [box(-hw, y0, back, -hw + PLY, y1, caseFront), box(hw - PLY, y0, back, hw, y1, caseFront)] });
  out.push({ role: 'apron', name: 'Case bottom and sub-top', qty: 2, length: cw - 2 * PLY, width: cd - FRONT_T - backT, thick: PLY, note: trad ? `${solidNote}, dovetailed to the sides` : `3/4" ${sheet} plywood, dadoed into the sides`, boxes: [box(-hw + PLY, y0, back + backT, hw - PLY, y0 + PLY, caseFront), box(-hw + PLY, y1 - PLY, back + backT, hw - PLY, y1, caseFront)] });
  out.push({ role: 'apron', name: 'Back', qty: 1, length: cw - 2 * PLY, width: y1 - y0, thick: backT, note: trad ? `shiplapped solid ${c.species.toLowerCase()} boards in a rabbet` : '1/4" plywood in a rabbet', boxes: [box(-hw + PLY, y0, back, hw - PLY, y1, back + backT)] });
  if (inset) {
    // Face frame: stiles full height, rails at the top, bottom and between rows
    out.push({ role: 'stretcher', name: 'Face frame stile', qty: 2, length: y1 - y0, width: FF, thick: FRONT_T, note: 'solid, glued to the case front', boxes: [box(-hw, y0, caseFront, -hw + FF, y1, faceZ), box(hw - FF, y0, caseFront, hw, y1, faceZ)] });
  }
  // Dividers between rows and within split rows (web frames in plywood), and the openings' fronts
  const ops = caseOpenings(c);
  const rowsY = [...new Set(ops.map((o) => o.y0))].filter((y) => y > y0 + 0.01);
  if (rowsY.length) out.push({ role: inset ? 'stretcher' : 'shelf', name: inset ? 'Face frame rail and web frame' : 'Divider between rows', qty: rowsY.length, length: cw - 2 * PLY, width: cd - FRONT_T - BACK, thick: PLY, note: inset ? 'web frame with a solid rail at the front, flush with the frame' : 'plywood web frame, dadoed into the sides; drawers run on slides', boxes: rowsY.map((y) => box(-hw + PLY, y - PLY / 2, back + BACK, hw - PLY, y + PLY / 2, inset ? faceZ : caseFront)) });
  if (inset) out.push({ role: 'stretcher', name: 'Face frame top and bottom rail', qty: 2, length: cw - 2 * FF, width: FF, thick: FRONT_T, boxes: [box(-hw + FF, y1 - FF, caseFront, hw - FF, y1, faceZ), box(-hw + FF, y0, caseFront, hw - FF, y0 + FF, faceZ)] });
  const vdiv = ops.filter((o) => o.col > 0);
  // Each divider at its own row's height (a short drawer row's dividers aren't the door row's)
  if (vdiv.length) out.push(...bySize({ role: inset ? 'stretcher' : 'shelf', name: inset ? 'Face frame mid stile and divider' : 'Divider between openings', note: 'plywood, between the web frames' }, vdiv.map((o) => ({ length: o.y1 - o.y0 - PLY, width: cd - FRONT_T - BACK, thick: PLY, box: box(o.x0 - PLY / 2, o.y0 + PLY / 2, back + BACK, o.x0 + PLY / 2, o.y1 - PLY / 2, inset ? faceZ : caseFront) }))));
  // Fronts (caseFronts): each drawer front and door leaf at its size and place
  const all = caseFronts(c);
  const fronts = all.filter((f) => f.kind === 'drawer');
  const doorsIn = all.filter((f) => f.kind === 'door');
  const styleNote = c.frontStyle === 'shaker' ? 'five-piece, flat recessed panel' : `solid ${c.grade === 'paint' ? 'poplar or MDF' : c.species.toLowerCase()}, slab`;
  // Each front at its own size: drawer fronts across the grain's length (width × height), doors with it up (height × width)
  if (fronts.length) out.push(...bySize({ role: 'breadboard', name: 'Drawer front', note: `${styleNote}; ${c.fronts}` }, fronts.map((f) => ({ length: f.w, width: f.h, thick: FRONT_T, box: f.b }))));
  if (doorsIn.length) out.push(...bySize({ role: 'breadboard', name: 'Door', note: `${styleNote}; ${c.fronts}, concealed hinges` }, doorsIn.map((f) => ({ length: f.h, width: f.w, thick: FRONT_T, box: f.b }))));
  // Shelves in open and door rows
  const shelfBoxes: TableBox[] = [];
  c.rows.forEach((r, i) => {
    if (r.type === 'drawer' || !r.shelves) return;
    for (const o of ops.filter((x) => x.row === i)) for (let k = 1; k <= r.shelves; k++) {
      const y = o.y0 + ((o.y1 - o.y0) * k) / (r.shelves + 1);
      shelfBoxes.push(box(o.x0 + (o.col ? PLY / 2 : PLY), y - PLY / 2, back + BACK, o.x1 - (o.col < r.split - 1 ? PLY / 2 : PLY), y + PLY / 2, caseFront - 0.25));
    }
  });
  // Each shelf at its own bay's width (an end bay's is narrower than a middle one's)
  if (shelfBoxes.length) out.push(...bySize({ role: 'shelf', name: 'Adjustable shelf', note: c.grade === 'solid' ? `${solidNote}, on shelf pins` : 'plywood, solid edge, on shelf pins' }, shelfBoxes.map((b) => ({ length: b.size[0], width: cd - FRONT_T - BACK - 0.25, thick: PLY, box: b }))));
  // Hardware: the one placement every count uses (the 3D, the engineering schedule, the allowance): a
  // knob or pull on each door leaf, one on a drawer front, two on a drawer front over DOUBLE_PULL wide
  if (c.hardware !== 'none') {
    const hb: TableBox[] = [];
    const z = (inset ? faceZ : faceZ + FRONT_T);
    for (const f of fronts) {
      const cy = f.b.min[1] + f.h / 2, cx = f.b.min[0] + f.w / 2;
      const xs = f.w > DOUBLE_PULL ? [cx - f.w / 4, cx + f.w / 4] : [cx];
      for (const x of xs) hb.push(c.hardware === 'knobs' ? box(x - 0.6, cy - 0.6, z, x + 0.6, cy + 0.6, z + 1.1) : box(x - 2.5, cy - 0.25, z + 0.6, x + 2.5, cy + 0.25, z + 1.1));
    }
    for (const d of doorsIn) {
      // On the free edge, a few inches down from the top
      const x = d.knob > 0 ? d.b.min[0] + d.w - 1.5 : d.b.min[0] + 1.5, cy = d.b.min[1] + d.h - Math.min(4, d.h / 3);
      hb.push(c.hardware === 'knobs' ? box(x - 0.6, cy - 0.6, z, x + 0.6, cy + 0.6, z + 1.1) : box(x - 0.25, cy - 2.5, z + 0.6, x + 0.25, cy + 2.5, z + 1.1));
    }
    if (hb.length) out.push({ role: 'post', name: c.hardware === 'knobs' ? 'Knob' : 'Pull', qty: hb.length, length: c.hardware === 'knobs' ? 1.25 : 5, width: 1, thick: 1, note: 'by the homeowner, or an allowance', boxes: hb });
  }
  // Base: four legs at the case corners, or a set-back plinth
  if (c.base === 'legs' && c.baseH > 0) {
    const s = c.legSize, tz = c.leg === 'tapered' ? Math.max(0.75, s * 0.55) : undefined;
    const lz0 = back, lz1 = faceZ - (inset ? 0 : FRONT_T);
    out.push({ role: 'leg', name: `Leg${c.leg === 'tapered' ? ', tapered' : c.leg === 'turned' ? ', turned' : ''}`, qty: 4, length: c.baseH, width: s, thick: s, note: 'bolted up through a corner block in the case bottom',
      ...(tz ? { taperTo: tz } : {}), ...(c.leg === 'turned' ? { turned: true } : {}),
      boxes: [box(-hw, 0, lz0, -hw + s, c.baseH, lz0 + s), box(hw - s, 0, lz0, hw, c.baseH, lz0 + s), box(-hw, 0, lz1 - s, -hw + s, c.baseH, lz1), box(hw - s, 0, lz1 - s, hw, c.baseH, lz1)] });
  } else if (c.base === 'plinth' && c.baseH > 0) {
    const px = hw - SETBACK, pz1 = faceZ - SETBACK - (inset ? 0 : FRONT_T);
    out.push({ role: 'apron', name: 'Plinth', qty: 1, length: 2 * px * 2 + 2 * (pz1 - back), width: c.baseH, thick: PLY, note: `set back ${fmt(SETBACK)} at the front and sides, mitered at the front corners, leveled`, boxes: [box(-px, 0, pz1 - PLY, px, c.baseH, pz1), box(-px, 0, back, -px + PLY, c.baseH, pz1), box(px - PLY, 0, back, px, c.baseH, pz1)] });
  }
  const parts = applyEdits(out, c);
  // Materials by component (6.6b): only on a piece with choices, so every other piece's parts are exactly as before
  return hasComponentChoices(c.components) ? annotateParts(parts, { component: caseComponent, stock: (x) => caseStock(x, c.grade, PLY, c.solidMethod), species: (_x, st) => caseDefaultSpecies(st, c.grade, c.species), choices: c.components }) : parts;
}

/** The piece's drawer slides and box sides, as chosen or by default (CS-612). */
export type FurnitureStd = { furnitureSlide?: 'tandem' | 'sidemount'; furnitureDrawerSide?: 0.5 | 0.625 | 0.75 };
export const caseSlide = (c: CasePiece, std?: FurnitureStd): 'tandem' | 'sidemount' => c.slide ?? std?.furnitureSlide ?? 'tandem';
export const caseDrawerSide = (c: CasePiece, std?: FurnitureStd): 0.5 | 0.625 | 0.75 => c.drawerSide ?? std?.furnitureDrawerSide ?? 0.5;

/** Drawer slides come in 3" steps; the longest that fits the case depth. (The standards' estimate; the construction sizes boxes by the chosen slide.) */
export function slideLength(c: CasePiece): number {
  const { cd } = caseSize(c);
  return Math.max(12, Math.floor((cd - FRONT_T - BACK - 1) / 3) * 3);
}

/** Things to check on the design, in plain words. */
export function caseChecks(c: CasePiece): string[] {
  const out: string[] = [];
  const ops = caseOpenings(c);
  const low = ops.filter((o) => o.type === 'drawer' && o.y1 - o.y0 - 2 < 2.5);
  if (low.length) out.push(`A drawer row is only ${fmt(Math.min(...low.map((o) => o.y1 - o.y0)))} on the face; under about 4-1/2" the box inside holds little.`);
  if (rowHeights(c).some((h) => h < 0.01)) out.push('The rows set by height use up the whole face: lower one so the others have room.');
  if (c.kind === 'nightstand' && (c.height < 22 || c.height > 30)) out.push(`At ${fmt(c.height)} high, check it against the bed: a nightstand top usually sits within 2" of the mattress top (about 24"–28").`);
  if (c.kind === 'media' && c.height > 30) out.push('A media console above about 30" puts the TV high for seated viewing.');
  if (ops.some((o) => o.type === 'drawer' && o.x1 - o.x0 > 36)) out.push('A drawer over 36" wide racks when pulled from one side: split the row, or use two knobs and a heavier slide.');
  if (c.depth < 14 && ops.some((o) => o.type === 'drawer')) out.push(`A ${fmt(c.depth)} deep case takes a ${slideLength(c)}" slide; drawers that short hold little.`);
  if (c.base === 'legs' && c.baseH > 0 && c.width > 48 && c.legSize < 2) out.push('A case this wide on four slim legs: go to 2" legs, or add a fifth and sixth leg under the middle.');
  if (c.kind === 'chest' || c.height > 40) out.push('Tall and narrow: anchor it to the wall with a furniture strap so it can’t tip with drawers open.');
  if (c.grade === 'solid' && !c.solidMethod) out.push('Choose how this solid piece is built: visible solid wood with plywood secondary parts (hybrid), or traditional solid wood. It’s needed before release; until then the construction schedule shows traditional.');
  // Grain choices by component (6.6b): short grain, and which way a cross-grain top or shelf moves
  if (hasComponentChoices(c.components)) out.push(...grainChecks(caseParts(c), movementCoef));
  return out;
}

/** Labor standards for case pieces, in hours. */
export const caseStandards = {
  layout: 1.5,
  caseBase: 3, casePerSqFt: 0.08, divider: 0.4, faceFrame: 2, faceFramePerOpening: 0.3,
  top: 1.5, topPerSqFt: 0.12,
  drawerFit: 1.25, insetFit: 0.5, frontSlab: 0.4, frontShaker: 1.25, doorFit: 0.75, doorSlab: 0.6, doorShaker: 2,
  shelf: 0.3, legs: 1.5, legTaper: 0.75, legTurned: 1.5, plinth: 1.5,
  sandPerSqFt: 0.05, finishBase: { clear: 1.5, stain: 2.5, paint: 2.5, oil: 1, painter: 0 } as Record<TableFinish, number>, finishPerSqFt: 0.06,
  /** Each one after the first, as a share of the first one's hours (layout once, setups shared). */
  repeat: 0.6,
  delivery: 1, deliveryPerCuFt: 0.06,
};

/**
 * A job whose price has gone out (a proposal published or signed on the portal, a signed contract, or
 * moved on from To quote) keeps the case-piece finish area it was priced with. caseFinish2 opts it in.
 */
const casePriced = (p: Project): boolean => calcOf(p, 'caseFinish') === 1;

/** The parts as they were listed before exact components: one per name, each size the largest of any piece of that name, the count of them all. */
export function mergedByName(parts: TablePart[]): TablePart[] {
  const out: TablePart[] = [];
  const at = new Map<string, number>();
  for (const x of parts) {
    const i = at.get(x.name);
    if (i == null || x.added) { at.set(x.name, out.length); out.push(x); continue; }
    const m = out[i];
    out[i] = { ...m, qty: m.qty + x.qty, length: Math.max(m.length, x.length), width: Math.max(m.width, x.width), thick: Math.max(m.thick, x.thick), boxes: [...m.boxes, ...x.boxes] };
  }
  return out;
}

/** Hours and materials for one case piece. */
export function caseEstimate(c: CasePiece, p: Project): { hours: { label: string; hours: number }[]; materials: { label: string; cost: number; detail: string; missing?: string }[] } {
  const s = caseStandards;
  const { cw, cd, y0, y1 } = caseSize(c);
  // A job priced before exact components keeps the grouping it was priced with
  const parts = furnitureComponentsPriced(p) ? mergedByName(caseParts(c)) : caseParts(c);
  const caseSqFt = (2 * (cd * (y1 - y0)) + 2 * (cw * cd) + cw * (y1 - y0)) / 144;
  const topSqFt = (c.width * c.depth) / 144;
  const ops = caseOpenings(c);
  const drawers = qtyOf(parts, 'Drawer front');
  const doors = qtyOf(parts, 'Door');
  const shelves = qtyOf(parts, 'Adjustable shelf');
  const dividers = parts.filter((x) => x.name.includes('ivider') || x.name.includes('web frame') || x.name.includes('mid stile')).reduce((t, x) => t + x.qty, 0);
  const shaker = c.frontStyle === 'shaker';
  const hours: { label: string; hours: number }[] = [{ label: 'Layout, drawings and stock selection', hours: s.layout }];
  hours.push({ label: `Case: sides, bottom, sub-top, back (${caseSqFt.toFixed(1)} sq ft)`, hours: s.caseBase + s.casePerSqFt * caseSqFt });
  if (dividers) hours.push({ label: `${dividers} divider${dividers > 1 ? 's' : ''} and web frame${dividers > 1 ? 's' : ''}`, hours: dividers * s.divider });
  if (c.fronts === 'inset') hours.push({ label: 'Face frame', hours: s.faceFrame + s.faceFramePerOpening * ops.length });
  hours.push({ label: `Solid top, glued up and flattened (${topSqFt.toFixed(1)} sq ft)`, hours: s.top + s.topPerSqFt * topSqFt });
  if (drawers) hours.push({ label: `${drawers} drawer${drawers > 1 ? 's' : ''}: ${shaker ? 'five-piece' : 'slab'} fronts, slides and fitting${c.fronts === 'inset' ? ' (inset)' : ''}`, hours: drawers * (s.drawerFit + (shaker ? s.frontShaker : s.frontSlab) + (c.fronts === 'inset' ? s.insetFit : 0)) });
  if (doors) hours.push({ label: `${doors} door${doors > 1 ? 's' : ''}: ${shaker ? 'five-piece' : 'slab'}, hinged and fitted${c.fronts === 'inset' ? ' (inset)' : ''}`, hours: doors * (s.doorFit + (shaker ? s.doorShaker : s.doorSlab) + (c.fronts === 'inset' ? s.insetFit : 0)) });
  if (shelves) hours.push({ label: `${shelves} adjustable shel${shelves > 1 ? 'ves' : 'f'}`, hours: shelves * s.shelf });
  if (c.base === 'legs' && c.baseH > 0) hours.push({ label: `Legs${c.leg === 'tapered' ? ', tapered' : c.leg === 'turned' ? ', turned' : ''}`, hours: s.legs + (c.leg === 'tapered' ? s.legTaper : c.leg === 'turned' ? s.legTurned : 0) });
  else if (c.base === 'plinth' && c.baseH > 0) hours.push({ label: 'Plinth base, leveled', hours: s.plinth });
  // Finished surface: the case's outside, the top both faces, and each door and drawer front at its own
  // size. The case's front face is where the fronts are, so it's counted once, as the fronts. (A quote
  // that's already gone out keeps the area it was priced with, which counted the face twice and sized
  // doors as drawer fronts.)
  const front = parts.find((x) => x.name === 'Drawer front');
  const finishArea = casePriced(p)
    ? caseSqFt * 1.2 + topSqFt * 2 + ((drawers + doors) * ((front?.length ?? 0) * (front?.width ?? 0))) / 144
    : (caseSqFt - (cw * (y1 - y0)) / 144) * 1.2 + topSqFt * 2
      + parts.filter((x) => x.name === 'Drawer front' || x.name === 'Door').reduce((t, x) => t + x.qty * x.length * x.width, 0) / 144;
  hours.push({ label: 'Sanding', hours: s.sandPerSqFt * finishArea + 1 });
  if (c.finish !== 'painter') hours.push({ label: tableFinishLabel[c.finish], hours: s.finishBase[c.finish] + s.finishPerSqFt * finishArea });
  hours.push(...editHours(c));
  const n = Math.max(1, Math.round(c.qty ?? 1));
  if (n > 1) {
    // The others alike: everything but the layout again, faster
    const one = hours.slice(1).reduce((t, h) => t + h.hours, 0);
    hours.push({ label: `${n - 1} more alike (${Math.round(s.repeat * 100)}% each: setups and layout already done)`, hours: one * s.repeat * (n - 1) });
  }
  hours.push({ label: `Delivery and set in place${n > 1 ? ` (${n})` : ''}`, hours: n * (s.delivery + s.deliveryPerCuFt * ((c.width * c.depth * c.height) / 1728)) });

  // Materials: plywood by area, solid stock by board foot, drawer boxes and slides, hinges, hardware
  // Solid wood: the sides, shelves, plinth and fronts are lumber; the plywood left is the bottom, sub-top and web frames
  const lumber = (x: TablePart) => c.grade === 'solid' && ['Case side', 'Adjustable shelf', 'Plinth', 'Drawer front', 'Door'].includes(x.name);
  const plyArea = parts.filter((x) => x.thick === PLY && x.qty > 0 && !lumber(x)).reduce((t, x) => t + x.qty * x.length * x.width, 0) * 1.25;
  const sheets = Math.max(1, Math.ceil(plyArea / (48 * 96)));
  const sheetMat = c.grade === 'stain' ? `3/4" ${c.species.toLowerCase()} plywood` : '3/4" paint-grade birch plywood';
  const sheetPrice = p.sheetPrices?.[sheetMat] ?? p.cutlist?.stock.find((x) => x.material === sheetMat)?.price ?? 0;
  const solid = parts.filter((x) => x.qty > 0 && (x.role === 'top' || x.role === 'leg' || x.role === 'breadboard' || (x.role === 'stretcher' && x.thick !== PLY) || lumber(x)));
  const solidBF = solid.reduce((t, x) => t + (x.qty * x.length * x.width * Math.max(1, x.thick + 0.25)) / 144, 0) * 1.35 + (cd * 2 + cw) * 0.1 / 12; // plus edge banding stock
  const sp = c.grade === 'paint' ? 'Poplar' : c.species;
  const perBF = c.pricePerBF || amPerBF(sp)?.perBF || 0;
  // From the construction (6.6b closeout, CS-631): every manufactured component once, by its own stock and material, as the
  // construction schedule builds it: plywood by sheet material and thickness (backs and panels included), lumber by species
  // (secondary poplar too), edge banding where a sheet edge is banded. Used with component choices, or when the job's
  // caseMaterials calculation is 2 (the proposed correction, owner-approved); else the estimate is as it always was.
  // (A grain choice alone changes no quantities: the calculation stays as it was)
  const byComponent = hasSpeciesChoices(c.components) || p.quote?.calc?.caseMaterials === 2 ? caseMaterialsBuilt(c, p, sp) : null;
  const materials: { label: string; cost: number; detail: string; missing?: string }[] = [
    ...(byComponent ?? []),
    ...(byComponent ? [] : [{ label: `Plywood (${sheetMat.replace(/^3\/4" /, '')})`, cost: sheets * sheetPrice + 45, detail: `${sheets} sheet${sheets > 1 ? 's' : ''}, plus a 1/4" back`, ...(sheetPrice ? {} : { missing: `Enter a price for ${sheetMat} (price book or Shop › Cut lists)` }) },
    { label: `${sp} lumber`, cost: solidBF * perBF, detail: `about ${Math.ceil(solidBF)} BF${perBF ? ` at $${perBF.toFixed(2)}/BF${c.pricePerBF ? '' : ' (A&M list)'}` : ''}`, ...(perBF ? {} : { missing: `Enter a $/BF for ${sp.toLowerCase()}` }) }]),
    { label: 'Glue, fasteners, abrasives', cost: 25 + 5 * (drawers + doors), detail: 'screws, glue, sandpaper, shelf pins, figure-8s' },
  ];
  if (drawers) {
    // Each drawer box priced at its own front's size
    const slide = slideLength(c);
    const sizes = parts.filter((x) => x.name === 'Drawer front').map((f) => ({ n: f.qty, each: eaglePrice('drawerBox', Math.max(6, f.length - 1.5), Math.max(3, f.width - 1.5), slide) }));
    const boxes = sizes.reduce((t, x) => t + x.n * x.each, 0);
    materials.push({ label: 'Drawer boxes (Eagle dovetail) and full-extension soft-close slides', cost: sizes.length === 1 ? drawers * (sizes[0].each + 38) : boxes + drawers * 38, detail: sizes.length === 1 ? `${drawers} × about $${Math.round(sizes[0].each)} box + $38 slides (${slide}")` : `${sizes.map((x) => `${x.n} × about $${Math.round(x.each)}`).join(' and ')} boxes, + $38 slides each (${slide}")` });
  }
  if (doors) materials.push({ label: 'Concealed hinges', cost: doors * 2 * 7, detail: `${doors * 2} soft-close hinges` });
  if (c.hardware !== 'none') {
    const n = parts.filter((x) => x.role === 'post' && (x.name === 'Knob' || x.name === 'Pull')).reduce((t, x) => t + x.qty, 0);
    if (n) materials.push({ label: `${c.hardware === 'knobs' ? 'Knobs' : 'Pulls'} (allowance)`, cost: n * 8, detail: `${n} × $8; less if the homeowner supplies them` });
  }
  if (c.finish === 'painter') materials.push({ label: 'Finishing (by others)', cost: c.finishPrice, detail: 'Finisher’s price' });
  else materials.push({ label: 'Finish materials', cost: finishArea * 0.9 + 15, detail: tableFinishLabel[c.finish] });
  // Several alike: the materials for each (sheet goods share sheets; this rounds up per piece)
  if (n > 1) for (const m of materials) if (!(c.finish === 'painter' && m.label.startsWith('Finishing'))) { m.cost *= n; m.detail = `${m.detail} (× ${n})`; }
  return { hours, materials };
}

/** The face in words: "2 drawers over 2 doors". */
export function faceWords(c: CasePiece): string {
  const n = (t: CaseRow['type']) => c.rows.filter((r) => r.type === t).reduce((s, r) => s + r.split, 0);
  const d = n('drawer'), o = n('open');
  const doors = qtyOf(caseParts(c), 'Door');
  return [d ? `(${d}) drawer${d > 1 ? 's' : ''}` : '', doors ? `(${doors}) door${doors > 1 ? 's' : ''}` : '', o ? `${o > 1 ? `(${o}) ` : ''}open shel${o > 1 ? 'ves' : 'f'}` : ''].filter(Boolean).join(', ');
}

/** The scope line, in the wording of the quotes. */
export function caseScope(c: CasePiece): string {
  const kind = { nightstand: 'nightstand', dresser: 'dresser', chest: 'chest of drawers', sideboard: 'sideboard', media: 'media console' }[c.kind];
  const n = Math.max(1, Math.round(c.qty ?? 1));
  const kinds = { nightstand: 'nightstands', dresser: 'dressers', chest: 'chests of drawers', sideboard: 'sideboards', media: 'media consoles' }[c.kind];
  return [
    `${c.name}: ${n > 1 ? `(${n}) matching custom ${kinds}, each` : `custom ${kind},`} approx ${fmt(c.width)}W x ${fmt(c.depth)}D x ${fmt(c.height)}H`,
    c.grade === 'paint' ? 'paint grade' : c.grade === 'solid' ? (c.solidMethod === 'hybrid' ? `solid ${c.species.toLowerCase()} where it shows (top, sides, fronts); plywood case bottom and back` : c.solidMethod === 'traditional' ? `traditional solid ${c.species.toLowerCase()} construction, solid case bottom and shiplapped back` : `solid ${c.species.toLowerCase()} throughout`) : `${c.species.toLowerCase()}`,
    ...(mixedMaterialWords(c.components, c.grade === 'paint' ? 'Poplar' : c.species) ? [mixedMaterialWords(c.components, c.grade === 'paint' ? 'Poplar' : c.species)] : []),
    faceWords(c),
    `${c.frontStyle === 'shaker' ? 'five-piece' : 'slab'} ${c.fronts} fronts${c.rows.some((r) => r.type === 'drawer') ? ', dovetailed drawer boxes on full-extension soft-close slides' : ''}`,
    `solid ${c.grade === 'paint' ? '' : `${c.species.toLowerCase()} `}top`.replace('  ', ' '),
    c.base === 'legs' ? `on ${c.leg} legs` : 'on a set-back plinth base',
    c.hardware === 'none' ? 'no hardware' : `${c.hardware} (allowance)`,
    c.finish === 'painter' ? 'finish by others' : finishWords(c, tableFinishLabel[c.finish].replace(' (shop)', '').toLowerCase() + ' finish'),
    'delivered and set in place',
  ].filter(Boolean).join('; ');
}

/**
 * A sheet's price, by its name or the name the price book and today's estimate use for the same sheet
 * ("3/4\" cherry veneer plywood" is "3/4\" cherry plywood"; birch plywood for a solid piece's secondary parts is the
 * paint-grade birch the shop buys).
 */
export function sheetPriceOf(p: Project, mat: string): number {
  const names = [mat, mat.replace(/ veneer plywood$/, ' plywood'), mat.replace(/(\d)" (?!paint-grade)(\w[\w ]*?) plywood$/, '$1" $2 veneer plywood'), mat.replace(/(\d+\/\d+)" birch plywood$/, '$1" paint-grade birch plywood')];
  for (const n of [...new Set(names)]) { const v = p.sheetPrices?.[n] ?? p.cutlist?.stock.find((x) => x.material === n)?.price; if (v) return v; }
  return 0;
}

/** A construction material's sheet stock ("3/4\" cherry veneer plywood") or species ("Walnut (solid)" → Walnut). */
const sheetKey = (m: string) => m.replace(/,.*$/, '').trim();
const speciesKey = (m: string) => m.replace(/ \(.*$/, '').replace(/,.*$/, '').trim();

/**
 * A case piece's plywood and lumber from its construction (CS-631 correction, and every piece with component
 * choices): each manufactured component counted once. Solid: rough board feet ((L+1)(W+½)(T+¼)/144, ×1.35) by species;
 * sheet: area ×1.25 by sheet material, whole sheets of 4×8; edge banding: a tenth of a board foot a foot of banded
 * edge, in the piece's show species. Purchased parts (drawer boxes, hardware) are priced by their own lines.
 */
export function caseMaterialsBuilt(c: CasePiece, p: Project, showSp: string): { label: string; cost: number; detail: string; missing?: string }[] {
  const k = caseConstruction(c);
  const lines: { label: string; cost: number; detail: string; missing?: string }[] = [];
  const sheets = k.components.filter((x) => x.stock === 'sheet' && x.qty > 0);
  for (const mat of [...new Set(sheets.map((x) => sheetKey(x.material)))]) {
    const mine = sheets.filter((x) => sheetKey(x.material) === mat);
    const area = mine.reduce((t, x) => t + x.qty * x.l * x.w, 0) * 1.25;
    const n = Math.max(1, Math.ceil(area / (48 * 96)));
    const price = sheetPriceOf(p, mat);
    lines.push({ label: `Plywood (${mat})`, cost: n * price, detail: `${n} sheet${n > 1 ? 's' : ''} (${[...new Set(mine.map((x) => x.name))].join(', ')})`, ...(price ? {} : { missing: `Enter a price for ${mat} (price book or Shop › Cut lists)` }) });
  }
  const solids = k.components.filter((x) => x.stock === 'solid' && x.qty > 0);
  const bfBy = new Map<string, { bf: number; names: Set<string> }>();
  const add = (sp2: string, bf: number, name: string) => { const g = bfBy.get(sp2) ?? { bf: 0, names: new Set<string>() }; g.bf += bf; g.names.add(name); bfBy.set(sp2, g); };
  for (const x of solids) add(speciesKey(x.material), (x.qty * (x.l + 1) * (x.w + 0.5) * Math.max(1, x.t + 0.25)) / 144 * 1.35, x.name);
  const banded = k.components.filter((x) => /edge banded/.test(x.material) && x.qty > 0).reduce((t, x) => t + x.qty * x.l, 0);
  if (banded) add(showSp, (banded * 0.1) / 12, 'edge banding');
  for (const [sp2, g] of bfBy) {
    const per = (sp2 === c.species && c.pricePerBF) || amPerBF(sp2)?.perBF || 0;
    lines.push({ label: `${sp2} lumber`, cost: g.bf * per, detail: `about ${Math.ceil(g.bf)} BF (${[...g.names].join(', ')})${per ? ` at $${per.toFixed(2)}/BF` : ''}`, ...(per ? {} : { missing: `Enter a $/BF for ${sp2.toLowerCase()}` }) });
  }
  return lines;
}
