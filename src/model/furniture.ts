// Free-standing furniture, starting with dining tables: size and seating, top and base, leaves,
// species, and the board feet, hours and materials that price it. The hours are starting
// standards for a one-off table in a cabinet shop, meant to be adjusted as Cody builds them.
import { engineer } from './joinery';
import { finishWords } from './stains';
import { editHours } from './pieceEdits';
import type { Project } from './types';
import { uid } from './defaults';
import { amPerBF, roughQuarters } from './faceframe';
import { grainChecks, hasComponentChoices, hasSpeciesChoices, mixedMaterialWords } from './componentMaterial';
import { tableParts, tableStock } from './tableParts';
import { edgeLabel } from './edgeProfiles';

export type TableBase = 'legs' | 'trestle' | 'pedestal' | 'double-pedestal';
/** Square; tapered on the two inside faces; tapered on all four; turned; sabre (sweeping out below the apron); custom (a part builder profile). */
export type TableLeg = 'square' | 'tapered' | 'turned' | 'tapered4' | 'sabre' | 'custom';
/** A leg in the proposal's words (the earlier kinds as they always read). */
export const legWord = (l: TableLeg) => ({ square: 'square', tapered: 'tapered', turned: 'turned', tapered4: 'four-sided tapered', sabre: 'sabre', custom: 'shaped' } as Record<TableLeg, string>)[l] ?? l;
export const tableLegLabel: Record<TableLeg, string> = { square: 'Square', tapered: 'Tapered (two inside faces)', tapered4: 'Tapered (all four faces)', turned: 'Turned', sabre: 'Sabre (sweeping out)', custom: 'Custom profile (part builder)' };
export type TableFinish = 'clear' | 'stain' | 'paint' | 'oil' | 'painter';

export interface DiningTable {
  /** Hand changes after the builder laid it out (see pieceEdits.ts). */
  edits?: import('./pieceEdits').PieceEdits['edits'];
  added?: import('./pieceEdits').PieceEdits['added'];
  id: string;
  /** A table (the default) or a bench: a bench is built the same way, as a seat on legs and aprons, with its own checks and options. */
  kind?: 'table' | 'bench';
  /** Bench: a lower shelf on rails between the legs (shoes, baskets), slatted or a solid panel, and the height of its top off the floor. */
  shelf?: 'none' | 'slats' | 'solid';
  shelfHeight?: number;
  /**
   * Four-leg bases: low stretchers between the legs to stiffen them. H: one across each end and one
   * down the middle between them; box: one on every side. A bench's shelf rails already do this.
   */
  stretchers?: 'none' | 'h' | 'box';
  /** Top of the stretchers off the floor. Unset = 6". */
  stretcherHeight?: number;
  /** Bench: an upholstered cushion on the seat, by the upholsterer, and its thickness. */
  cushion?: boolean;
  cushionThick?: number;
  name: string;
  length: number;
  width: number;
  height: number;
  /** Finished top thickness. */
  top: number;
  species: string;
  /** Materials by component (6.6b): a species or grain direction for a part of the table (by role: top, leg, apron…); unset = the table's species, along the grain. */
  components?: import('./componentMaterial').ComponentMaterials;
  /** Price per board foot for the rough lumber; 0 = use the job's species price. */
  pricePerBF: number;
  base: TableBase;
  leg: TableLeg;
  /** Leg size (square, at the top) for a four-leg base. */
  legSize: number;
  /** A custom leg: the part builder part whose outline is the leg's profile (a copy, so the leg stays as designed), scaled to the leg's size and height. */
  legPart?: import('./customParts').CustomPart;
  /** Arched aprons and stretchers: how far the bottom edge rises at the middle (0 = straight). */
  apronArch?: number;
  /** Apron tenon length into the legs (default 1"). A shop choice: it never changes the price. */
  tenonLength?: number;
  /** Glued-and-screwed blocks across the inside corners of the aprons, bolted to the legs (hanger bolts) to stiffen them. A shop choice: never in the price. */
  cornerBlocks?: boolean;
  stretcherArch?: number;
  /** How the base is joined, and how the top is held on so it can move (see joinery.ts). Unset: mortise and tenon, wood buttons. */
  joinery?: import('./joinery').BaseJoinery;
  topAttach?: import('./joinery').TopAttach;
  /** Price this piece's labor from its joinery (joinery.ts) rather than the shop's standards. Unset = the standards. */
  estimateFrom?: 'standards' | 'joinery';
  apron: number;
  breadboard: boolean;
  /** Extension leaves and their width; leaves need table slides. */
  leaves: number;
  leafWidth: number;
  edge: 'eased' | 'profile' | 'live';
  /** The routed profile when edge is 'profile'. Unset = 1/4" roundover. */
  edgeProfile?: import('./edgeProfiles').EdgeProfile;
  finish: TableFinish;
  /** Stained: which stain (stains.ts), or 'custom' with its color matched to a sample. Painted: the color. */
  stain?: string;
  stainHex?: string;
  paintHex?: string;
  /** A painter's or finisher's price, when finish is "painter". */
  finishPrice: number;
  /** Turning (outsourced or not) per leg, when legs are turned. */
  turningEach: number;
  notes: string;
  /** What it's for, as the proposal says it: "dining table", "puzzle table". */
  use?: string;
  /** A raised lip around the top (a puzzle or game table), so pieces stay on. */
  lip?: boolean;
  /** How far the lip stands above the playing surface, and its thickness. */
  lipHeight?: number;
  lipWidth?: number;
  /** edge: rails applied around the top's edge, rising above it; onTop: rails glued on the top at its edge. */
  lipStyle?: 'edge' | 'onTop';
  /** Where it stands, its center from the left and back walls (unset = the middle of the room), and turned 90°. */
  /** Shown in this room's 3D, floor plan and elevations; false = a separate piece, quoted and drawn on its own sheet only. Unset = in the room. */
  inRoom?: boolean;
  /** Offered as an option on the proposal (its name): priced on its own, in only if the client ticks it. */
  option?: string;
  roomX?: number;
  roomZ?: number;
  turned?: boolean;
  /** The top's shape: a rectangle (a square when length = width), round, oval, or racetrack (rounded ends). */
  shape?: TopShape;
  /** A custom fabricated metal base in place of the wood one. */
  metal?: import('./metalBase').MetalBase;
  /** What it is, from the furniture builder's list (dining table, coffee table...). */
  type?: string;
  /** The library design this piece came from. */
  designId?: string;
}

export type TopShape = 'rect' | 'round' | 'oval' | 'racetrack';
export const topShapeLabel: Record<TopShape, string> = { rect: 'Rectangle or square', round: 'Round', oval: 'Oval', racetrack: 'Racetrack (rounded ends)' };
/** The top's outline in plan (x along the length, z across), for a shaped top. */
export function topOutline(t: DiningTable, n = 64): [number, number][] | null {
  const s = t.shape ?? 'rect';
  if (s === 'rect') return null;
  const a = t.length / 2, b = (s === 'round' ? t.length : t.width) / 2;
  if (s === 'round' || s === 'oval') return Array.from({ length: n }, (_, i) => { const u = (i / n) * Math.PI * 2; return [a * Math.cos(u), b * Math.sin(u)] as [number, number]; });
  // Racetrack: straight sides with half-round ends of the width's radius
  const r = t.width / 2, cx = Math.max(0, a - r), pts: [number, number][] = [];
  for (let i = 0; i <= n / 2; i++) { const u = -Math.PI / 2 + (i / (n / 2)) * Math.PI; pts.push([cx + r * Math.cos(u), r * Math.sin(u)]); }
  for (let i = 0; i <= n / 2; i++) { const u = Math.PI / 2 + (i / (n / 2)) * Math.PI; pts.push([-cx + r * Math.cos(u), r * Math.sin(u)]); }
  return pts;
}
/** Where a wood base fits under a shaped top: inside the circle or ellipse, or the racetrack's straight part. */
export function baseFootprint(t: DiningTable): { L: number; W: number } {
  const s = t.shape ?? 'rect';
  const W = s === 'round' ? t.length : t.width;
  if (s === 'round' || s === 'oval') return { L: t.length * 0.72, W: W * 0.72 };
  if (s === 'racetrack') return { L: Math.max(t.width * 0.6, t.length - t.width * 0.4), W: t.width };
  return { L: t.length, W };
}

export const newTable = (): DiningTable => ({
  id: uid('tbl'), name: 'Dining table', length: 84, width: 40, height: 30, top: 1.125, species: 'White oak', pricePerBF: 0,
  base: 'legs', leg: 'tapered', legSize: 3, apron: 4, breadboard: false, leaves: 0, leafWidth: 18, edge: 'eased',
  finish: 'clear', finishPrice: 0, turningEach: 0, notes: '',
  use: 'dining table', lip: false, lipHeight: 0.75, lipWidth: 0.75, lipStyle: 'edge',
});

/** A bench: a seat on four legs and aprons, about 18" high; a lower shelf and a cushion are options. */
export const newBench = (): DiningTable => ({
  ...newTable(), id: uid('bench'), kind: 'bench', name: 'Bench', use: 'bench', length: 48, width: 16, height: 18, top: 1.125,
  leg: 'square', legSize: 2, apron: 3, shelf: 'none', shelfHeight: 5, cushion: false, cushionThick: 2,
});
export const isBench = (t: DiningTable) => t.kind === 'bench' || (t as { type?: string }).type === 'bench' || (t as { type?: string }).type === 'stool';
/** The stretchers a table or bench actually gets: four-leg bases only, and not under a bench shelf (its rails brace the legs). */
export const stretchersOf = (t: DiningTable): 'none' | 'h' | 'box' => (t.base !== 'legs' || (isBench(t) && t.shelf && t.shelf !== 'none') ? 'none' : t.stretchers ?? 'none');
const stretcherWords = (t: DiningTable) => ({ none: '', h: ' and an H stretcher', box: ' and stretchers all around' })[stretchersOf(t)];
/** Where you sit: the seat, plus the cushion. */
export const seatHeight = (t: DiningTable) => t.height + (t.cushion ? t.cushionThick ?? 2 : 0);

export const tableBaseLabel: Record<TableBase, string> = { legs: 'Four legs and aprons', trestle: 'Trestle', pedestal: 'Single pedestal', 'double-pedestal': 'Double pedestal' };
export const tableFinishLabel: Record<TableFinish, string> = { clear: 'Clear coat (shop)', stain: 'Stain and clear coat (shop)', paint: 'Paint (shop)', oil: 'Hardwax oil (shop)', painter: 'By the painter / finisher' };

/** Labor standards for tables, in hours. */
export const tableStandards = {
  layout: 2, // drawings, cut list, stock selection
  topBase: 2, topPerSqFt: 0.15, // milling, glue-up, flattening
  breadboard: 5,
  lipBase: 2, lipPerFt: 0.08, // mill, miter, fit and fasten the rails; ease the inside edge
  edgeProfile: 1.5, liveEdge: 3,
  leafEach: 3, slides: 3,
  legSquare: 1, legTapered: 1.5, legTurned: 1, // turned: plus the turning cost
  /** Sabre and custom-profile legs: template, bandsaw, flush trim, fair the curves. */
  legShaped: 2.25,
  apronEach: 1.25, // with mortise-and-tenon joinery
  attach: 1.5, // buttons or figure-8s, corner blocks
  trestle: 19, pedestal: 14, doublePedestal: 24,
  assembly: 2,
  sandPerSqFt: 0.1, sandBase: 3,
  finishPerSqFt: { clear: 0.12, stain: 0.18, paint: 0.16, oil: 0.08, painter: 0 } as Record<TableFinish, number>,
  finishBase: { clear: 3, stain: 4, paint: 4, oil: 2, painter: 0 } as Record<TableFinish, number>,
  delivery: 2,
  // Bench lower shelf: four rails tenoned into the legs, then slats or a solid panel on cleats
  shelfRails: 3, shelfSlats: 2, shelfSolid: 1.5,
  // Low stretchers between the legs, mortise and tenon, each
  stretcherEach: 1,
};

/** Tangential shrinkage per 1% change in moisture content (flatsawn), from the USDA Wood Handbook. */
const movement: Record<string, number> = {
  'white oak': 0.00365, 'red oak': 0.00369, 'hard maple': 0.00353, 'soft maple': 0.00289, cherry: 0.00248,
  walnut: 0.00274, ash: 0.00274, hickory: 0.00411, poplar: 0.00289, 'white pine': 0.00212, mahogany: 0.00172, sapele: 0.00278, birch: 0.00338,
};
export const movementCoef = (species: string) => movement[species.toLowerCase().replace(/^(rift|quartersawn|qs|flatsawn|plain sawn)\s+/, '')] ?? 0.0033;

const perimeter = (t: DiningTable) => 2 * (t.length + t.width);
/** The lip rails' finished section: height (top to bottom of the rail) by thickness. */
export const lipStock = (t: DiningTable) => ({ h: (t.lipStyle ?? 'edge') === 'edge' ? t.top + (t.lipHeight ?? 0.75) : (t.lipHeight ?? 0.75), w: t.lipWidth ?? 0.75 });
const sqft = (t: DiningTable) => (t.length * t.width) / 144;
const leafSqft = (t: DiningTable) => (t.leaves * t.leafWidth * t.width) / 144;

/** How many people it seats: 24" a place along the sides, and an end seat where the table is at least 36" wide. Corner legs cost a little side room. */
export function seats(t: DiningTable, withLeaves = false): number {
  const len = t.length + (withLeaves ? t.leaves * t.leafWidth : 0);
  const sideUsable = len - (t.base === 'legs' ? 2 * t.legSize : 0);
  const perSide = Math.max(1, Math.floor(sideUsable / 24));
  return perSide * 2 + (t.width >= 36 ? 2 : 0);
}

/** Seasonal width change of a solid top: a 4% swing in moisture content, about a New England year indoors. */
/** How far the top moves through the year: across its grain (its width; its length if its grain runs across, 6.6b), by its own species. */
export const topMovement = (t: DiningTable) => (t.components?.top?.grain === 'width' ? t.length : t.width) * movementCoef(t.components?.top?.species?.trim() || t.species) * 4;

/** Things to check on the design, in plain words. */
export function tableChecks(t: DiningTable): string[] {
  // Grain choices by component (6.6b): short grain, and which way a cross-grain top moves
  if (hasComponentChoices(t.components)) return [...tableChecks({ ...t, components: undefined }).filter((x) => !/moves about/.test(x) || t.components?.top?.grain !== 'width'), ...grainChecks(tableParts(t), movementCoef)];
  if (isBench(t)) return benchChecks(t);
  const out: string[] = [];
  const knee = t.height - t.top - (t.base === 'legs' ? t.apron : 0);
  if (!t.metal && t.base === 'legs' && knee < 24.5 && /dining|desk|kitchen|work/i.test(t.use ?? 'dining table')) out.push(`Only ${knee.toFixed(2)}" from floor to apron: aim for 24 1/2" or more so knees clear (a narrower apron or thinner top helps).`);
  const dining = /dining/i.test(t.use ?? 'dining table');
  if (dining && (t.height < 28.5 || t.height > 30.5)) out.push(`Dining height is usually 29"–30"; this is ${t.height}".`);
  if (dining && t.width < 36) out.push('Under 36" wide gets tight with place settings on both sides and leaves no room for end seats.');
  if (t.width > 48) out.push(dining ? 'Over 48" wide makes it hard to reach across and to pass dishes.' : `Over 48" wide is a long reach to the middle from one side (about ${Math.round(t.width / 2)}").`);
  if (t.lip) {
    out.push(`The lip across the ends runs across the top's grain: ${t.lipStyle === 'onTop' ? 'glue only the middle few inches and screw through slotted holes toward the corners' : 'fasten the end rails through slotted holes (or glue only at the middle)'} so the ${topMovement(t).toFixed(2)}" of seasonal movement doesn't crack the top or open the miters.`);
    if (t.leaves) out.push('A lip with extension leaves needs lip pieces on each leaf and breaks at every joint; most puzzle tables skip the leaves.');
    if (t.breadboard) out.push('With a lip applied around the edge, the breadboard ends sit inside the lip; consider leaving them off.');
  }
  if (t.base === 'trestle' && t.length < 60) out.push('A trestle base wants a table about 60" or longer so the feet stay out of the way.');
  if ((t.base === 'pedestal') && t.length > 60) out.push('A single pedestal is best up to about 60" long; use a double pedestal or trestle for longer tables.');
  if (t.leaves && t.breadboard) out.push('Breadboard ends and extension leaves don’t mix well: the leaves need their own breadboards to match, and the slides fight the breadboard movement.');
  out.push(`A ${t.width}" wide ${t.species.toLowerCase()} top moves about ${topMovement(t).toFixed(2)}" across its width between winter and summer: attach it with buttons or figure-8s${t.breadboard ? ', and peg the breadboard ends through elongated holes' : ''}.`);
  out.push('Allow 36" (42"–48" is comfortable) from the table edge to walls and furniture for chairs to pull out.');
  return out;
}

/** A bench's checks: seat height and depth, a long seat's sag, the shoe shelf's clearance. */
export function benchChecks(t: DiningTable): string[] {
  const out: string[] = [];
  const sh = seatHeight(t);
  if (sh < 16.5 || sh > 19.5) out.push(`Seat height is ${sh}"${t.cushion ? ' with the cushion' : ''}; 17"–19" is comfortable for sitting to put on shoes.`);
  if (t.width < 13) out.push(`At ${t.width}" deep the seat is narrow; 14"–18" is typical (15"–16" in a closet).`);
  if (t.width > 20) out.push(`At ${t.width}" deep it sits more like a daybed; 14"–18" is typical.`);
  const span = t.length - 2 * (1.5 + t.legSize);
  if (span > 54 && t.top < 1.25) out.push(`The seat spans ${Math.round(span)}" between legs: a ${t.top}" seat will flex under two people; go to 1-1/4" or add a center stretcher or leg.`);
  if (t.shelf && t.shelf !== 'none') {
    const clear = t.height - t.top - t.apron - (t.shelfHeight ?? 5);
    if (clear < 7) out.push(`Only ${clear.toFixed(1)}" between the shoe shelf and the apron: boots and taller shoes want 8" or more.`);
  }
  if (t.cushion) out.push('Cushion by the upholsterer: fabric to be selected; a 1/4" reveal around the seat keeps it from looking oversized.');
  out.push(`A ${t.width}" ${t.species.toLowerCase()} seat moves about ${topMovement(t).toFixed(2)}" across its depth through the year: fasten it with buttons or figure-8s.`);
  return out;
}

export interface TableLine { label: string; hours: number }
export interface TableMaterial { label: string; cost: number; detail: string; missing?: string }

/** Hours and materials for one table. Lumber is priced from the table's own $/BF or the job's species price. */
export function tableEstimate(t: DiningTable, p: Project): { hours: TableLine[]; materials: TableMaterial[]; bf: number } {
  // How the rails join the legs (tenon length, loose tenons) is a shop choice: the lumber is priced as drawn when
  // the piece was sold, with 1" tenons on every rail
  t = { ...t, tenonLength: undefined };
  const lumber: DiningTable = { ...t, joinery: undefined, cornerBlocks: undefined };
  const s = tableStandards;
  const area = sqft(t);
  const hours: TableLine[] = [
    { label: 'Layout, drawings and stock selection', hours: s.layout },
    { label: `Top: mill, glue up and flatten (${area.toFixed(1)} sq ft)`, hours: s.topBase + s.topPerSqFt * area },
  ];
  if (t.breadboard) hours.push({ label: 'Breadboard ends', hours: s.breadboard });
  if (t.lip) hours.push({ label: `Raised lip around the top, mitered corners (${Math.round(perimeter(t) / 12)} lf)`, hours: s.lipBase + s.lipPerFt * perimeter(t) / 12 });
  if (t.edge === 'profile') hours.push({ label: `Edge profile: ${edgeLabel(t.edgeProfile ?? 'round14').toLowerCase()}`, hours: s.edgeProfile });
  if (t.edge === 'live') hours.push({ label: 'Live edge cleanup', hours: s.liveEdge });
  if (t.leaves) hours.push({ label: `${t.leaves} ${t.leaves > 1 ? 'leaves' : 'leaf'} and table slides`, hours: s.leafEach * t.leaves + s.slides + s.topPerSqFt * leafSqft(t) });
  if (t.metal) {
    hours.push({ label: 'Metal base: drawings for the fabricator, check the samples', hours: 1 }, { label: 'Metal base: fit and attach (threaded inserts in the top)', hours: 1.5 });
  } else if (t.base === 'legs') {
    const each = t.leg === 'square' ? s.legSquare : t.leg === 'tapered' ? s.legTapered : t.leg === 'tapered4' ? s.legTapered * 1.25 : t.leg === 'sabre' || t.leg === 'custom' ? s.legShaped : s.legTurned;
    hours.push({ label: `Four ${legWord(t.leg)} legs`, hours: 4 * each }, { label: 'Four aprons, mortise and tenon', hours: 4 * s.apronEach });
    if (t.apronArch) hours.push({ label: 'Arched aprons: template and shaping', hours: 1 + 0.25 * 4 });
  } else {
    hours.push({ label: tableBaseLabel[t.base] + ' base', hours: t.base === 'trestle' ? s.trestle : t.base === 'pedestal' ? s.pedestal : s.doublePedestal });
  }
  const st = t.metal ? 'none' : stretchersOf(t);
  if (st !== 'none' && t.stretcherArch) hours.push({ label: 'Arched stretchers: template and shaping', hours: 0.75 + 0.2 * (st === 'box' ? 4 : 3) });
  if (st !== 'none') hours.push({ label: st === 'h' ? 'H stretcher: two end stretchers and a center one, mortise and tenon' : 'Four stretchers around the legs, mortise and tenon', hours: 3 * s.stretcherEach + (st === 'box' ? s.stretcherEach : 0) });
  if (!t.metal && t.base === 'legs' && t.shelf && t.shelf !== 'none') hours.push({ label: `Lower shelf: rails and ${t.shelf === 'slats' ? 'slats' : 'a solid panel'}`, hours: s.shelfRails + (t.shelf === 'slats' ? s.shelfSlats : s.shelfSolid) });
  hours.push(
    { label: 'Top attachment', hours: s.attach },
    { label: 'Dry fit and assembly', hours: s.assembly },
    { label: 'Sanding', hours: s.sandPerSqFt * (area + leafSqft(t)) * 2 + s.sandBase },
  );
  if (t.finish !== 'painter') hours.push({ label: tableFinishLabel[t.finish], hours: s.finishPerSqFt[t.finish] * (area + leafSqft(t)) * 2 + s.finishBase[t.finish] });
  hours.push(...editHours(t));
  hours.push({ label: 'Delivery and setup', hours: s.delivery });
  // Priced from the piece's joinery, when the owner chose that: the base, joinery and top attachment lines become one
  if (t.estimateFrom === 'joinery' && !t.metal) {
    const joinery = engineer(t);
    const replaced = /legs$|aprons|stretcher|^Breadboard|^Top attachment|base$|^Arched/i;
    const kept = hours.filter((h) => !replaced.test(h.label));
    hours.length = 0;
    hours.push(...kept, { label: 'Base, joinery and top attachment (from the joinery)', hours: joinery.hours });
  }

  // Board feet, rough, with waste for selection and defects
  const bf = (l: number, w: number, finished: number) => (l * w * (roughQuarters(finished) / 4)) / 144;
  const topBF = (bf(t.length + 2, t.width + 1, t.top) + (t.leaves ? t.leaves * bf(t.leafWidth + 1, t.width + 1, t.top) : 0) + (t.breadboard ? 2 * bf(t.width + 2, 4, t.top) : 0)) * 1.35;
  const legLen = t.height - t.top;
  const baseBF = t.metal ? 0 : t.base === 'legs'
    ? (4 * ((legLen + 2) * (t.legSize + 0.5) * (t.legSize + 0.5)) / 144 + bf(2 * (t.length + t.width), t.apron + 0.5, 0.875)) * 1.3
    : (t.base === 'trestle' ? 16 + (t.length / 12) * 1.5 : t.base === 'pedestal' ? 22 : 36) * 1.2;
  const lipBF = t.lip ? bf(perimeter(t) + 8, lipStock(t).h + 0.5, lipStock(t).w) * 1.25 : 0;
  const total = topBF + baseBF + lipBF;
  // Materials by component (6.6b closeout): from the canonical manufacturing components (the engineering's, every part the
  // table is built from: top, legs, aprons, stretchers, shelf, slats, feet, columns…), rough board feet with the engineering
  // waste allowance, by each component's species. (The calculation without choices keeps its documented lumps; see CS-632.)
  // (A grain choice alone changes no quantities: the calculation stays as it was)
  // Version 2 of the table's lumber (CS-633, owner-approved per job) uses the same components; a metal base's wooden top is priced from its parts too
  const byComponent = hasSpeciesChoices(t.components) || p.quote?.calc?.tableMaterials === 2 ? (() => {
    const eng = engineer(lumber);
    const waste = eng.bf.rough ? eng.bf.withWaste / eng.bf.rough : 1.15;
    const priceOf = (sp: string) => (sp === t.species && t.pricePerBF) || amPerBF(sp)?.perBF || p.speciesPrices?.[sp] || 0;
    const solids = eng.components.filter((c) => c.bfEach > 0 && c.role !== 'metal' && c.role !== 'cushion');
    return [...new Set(solids.map((c) => c.species ?? t.species))].map((sp): TableMaterial => {
      const mine = solids.filter((c) => (c.species ?? t.species) === sp);
      const b = mine.reduce((x, c) => x + c.bfEach * c.qty, 0) * waste, price = priceOf(sp);
      return { label: `${sp} lumber`, cost: b * price, detail: `${Math.ceil(b)} BF rough with waste (${[...new Set(mine.map((c) => c.name))].join(', ')})${price ? ` at $${price.toFixed(2)}/BF` : ' — enter a $/BF price'}`, ...(price ? {} : { missing: `Enter a $/BF for ${sp.toLowerCase()}` }) };
    });
  })() : null;
  // A&M's surfaced boards by the lineal foot, part by part, unless a $/BF price is typed for the table
  const stock = tableStock(lumber);
  const own = t.pricePerBF || 0;
  const amLine: TableMaterial | null = !own && !stock.missing
    ? { label: `${t.species} lumber (A&M)`, cost: stock.lines.reduce((x, l) => x + l.cost, 0), detail: stock.lines.map((l) => `${l.part}: ${Math.ceil(l.lf)} lf of ${l.board} at $${l.perLF.toFixed(2)}`).join('; ') }
    : null;
  const price = own || p.speciesPrices?.[t.species] || 0;
  const materials: TableMaterial[] = [
    ...(byComponent ?? [amLine ?? { label: `${t.species} lumber`, cost: total * price, detail: `${Math.ceil(total)} BF rough (top ${Math.ceil(topBF)}, base ${Math.ceil(baseBF)}${lipBF ? `, lip ${Math.ceil(lipBF)}` : ''})${price ? ` at $${price}/BF` : ' — enter a $/BF price'}` }]),
    { label: 'Glue, fasteners, abrasives', cost: 35 + area * 1.5, detail: 'Buttons or figure-8s, glue, sandpaper' },
  ];
  if (t.metal) materials.push({ label: `Metal base (fabricator, ${Math.round(t.metal.markup * 100)}% markup)`, cost: t.metal.price * (1 + t.metal.markup), detail: t.metal.price ? `their price $${t.metal.price.toLocaleString('en-US')}` : 'send the fabricator drawing and enter their price' });
  if (t.leaves) materials.push({ label: 'Table slides and leaf hardware', cost: 180, detail: 'Wooden or aluminum slides, alignment pins, leaf locks' });
  if (t.base === 'legs' && t.leg === 'turned' && t.turningEach) materials.push({ label: 'Leg turning', cost: 4 * t.turningEach, detail: `4 legs at $${t.turningEach}` });
  if (isBench(t) && t.cushion) {
    const per = p.quote?.cushionPerSqFt ?? 0;
    materials.push({ label: 'Upholstered seat cushion (upholsterer)', cost: area * per, detail: `${area.toFixed(1)} sq ft${per ? ` at $${per}/sq ft` : ': enter the upholsterer’s price under Quote → Prices'}` });
  }
  if (t.finish === 'painter') materials.push(t.finishPrice ? { label: 'Finishing (by others)', cost: t.finishPrice, detail: 'Finisher’s price' } : { label: 'Finishing (by others)', cost: Math.round((area + leafSqft(t)) * FINISHER_PER_TOP_SQFT), detail: `Estimated at the finisher’s ~$${FINISHER_PER_TOP_SQFT}/sq ft of top; enter her price when you have it` });
  else materials.push({ label: 'Finish materials', cost: (area + leafSqft(t)) * 2 * (t.finish === 'oil' ? 1.2 : 0.9) + 25, detail: tableFinishLabel[t.finish] });
  return { hours, materials, bf: total };
}

/** The finisher's price per sq ft of a table or bench top (base and underside included), from her Weisberg quote. */
export const FINISHER_PER_TOP_SQFT = 35;

export const furnitureOf = (p: Project): DiningTable[] => (p.furniture ?? []).map((t) => ({ ...newTable(), ...t }));

const fmt = (v: number) => (Number.isInteger(v) ? `${v}"` : `${Math.floor(v)} ${fraction(v - Math.floor(v))}"`.replace(/^0 /, ''));
const fraction = (f: number) => { const n = Math.round(f * 16); const g = gcd(n, 16); return `${n / g}/${16 / g}`; };
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

const metalWords = (m: import('./metalBase').MetalBase) => `custom fabricated steel base (${m.form === 'u' ? 'U legs' : m.form === 'x' ? 'X ends' : `${m.form} style`}), ${m.finish === 'powder' ? `powder coated ${m.color.toLowerCase()}` : m.finish === 'painted' ? `painted ${m.color.toLowerCase()}` : m.finish === 'blackened' ? 'blackened steel' : 'raw steel, clear coated'}`;
const shapeWord = (t: DiningTable) => ({ rect: '', round: 'round ', oval: 'oval ', racetrack: 'racetrack ' })[t.shape ?? 'rect'];

/** The scope line, in the wording of the quotes. */
export function tableScope(t: DiningTable): string {
  if (isBench(t)) return [
    `${t.name}: solid ${/sapele/i.test(t.species) ? 'sapele mahogany' : t.species.toLowerCase()} ${t.use || 'bench'}, approx ${fmt(t.length)}L x ${fmt(t.width)}D x ${fmt(seatHeight(t))} seat height`,
    `${fmt(t.top)} thick seat${t.edge === 'profile' ? `, ${edgeLabel(t.edgeProfile ?? 'round14').toLowerCase()} edge` : ''}`,
    ...(mixedMaterialWords(t.components, t.species) ? [mixedMaterialWords(t.components, t.species)] : []),
    t.metal ? metalWords(t.metal) : `${legWord(t.leg)} legs with ${t.apronArch ? 'arched ' : ''}aprons${stretcherWords(t)}`,
    ...(!t.metal && t.shelf && t.shelf !== 'none' ? [`${t.shelf === 'slats' ? 'slatted' : 'solid'} lower shelf for shoes`] : []),
    ...(t.cushion ? [`upholstered ${fmt(t.cushionThick ?? 2)} seat cushion (fabric to be selected)`] : []),
    t.finish === 'painter' ? 'finish by others' : finishWords(t, tableFinishLabel[t.finish].replace(' (shop)', '').toLowerCase() + ' finish'),
    'delivered and set in place',
  ].join('; ');
  const bits = [
    `${t.name}: solid ${/sapele/i.test(t.species) ? "sapele mahogany" : t.species.toLowerCase()} ${shapeWord(t)}${t.use || 'dining table'}, approx ${t.shape === 'round' ? `${fmt(t.length)} diameter` : `${fmt(t.length)}L x ${fmt(t.width)}W`} x ${fmt(t.height)}H`,
    ...(mixedMaterialWords(t.components, t.species) ? [mixedMaterialWords(t.components, t.species)] : []),
    `${fmt(t.top)} thick top${t.breadboard ? ' with breadboard ends' : ''}${t.edge === 'profile' ? `, ${edgeLabel(t.edgeProfile ?? 'round14').toLowerCase()} edge` : t.edge === 'live' ? ', live edge' : ''}`,
    ...(t.lip ? [`raised ${fmt(t.lipHeight ?? 0.75)} lip around the perimeter${t.lipStyle === 'onTop' ? '' : ' (applied to the edge of the top)'}, mitered corners`] : []),
    t.metal ? metalWords(t.metal) : t.base === 'legs' ? `${legWord(t.leg)} legs with ${t.apronArch ? 'arched ' : ''}aprons${stretcherWords(t)}${t.shelf && t.shelf !== 'none' ? `, ${t.shelf === 'slats' ? 'slatted' : 'solid'} lower shelf` : ''}` : tableBaseLabel[t.base].toLowerCase() + ' base',
    ...(/dining/i.test(t.use ?? 'dining table') ? [t.leaves ? `(${t.leaves}) ${fmt(t.leafWidth)} extension ${t.leaves > 1 ? 'leaves' : 'leaf'}; seats ${seats(t)}–${seats(t, true)}` : `seats ${seats(t)}`] : t.leaves ? [`(${t.leaves}) ${fmt(t.leafWidth)} extension ${t.leaves > 1 ? 'leaves' : 'leaf'}`] : []),
    t.finish === 'painter' ? 'finish by others' : finishWords(t, tableFinishLabel[t.finish].replace(' (shop)', '').toLowerCase() + ' finish'),
    'delivered and set in place',
  ];
  return bits.join('; ');
}
