// Solid stock (hardwood) for the whole job, cabinets and furniture together: one list of the parts to
// make, each with its finished and rough size and how it's made (ripped, glued up edge to edge,
// laminated in layers), then a board-by-board cutting plan from the stock the yard sells, and from
// that one plan what to buy. Sheet goods, bought doors, drawer boxes and hardware are not here.
//
// The five quantities are kept apart (and labeled so) because they answer different questions:
//   A. finished components: what the drawings call for;
//   B. rough requirements: each part with the allowances it needs to be machined, every one shown;
//   C. optimized stock: the fewest boards that physically yield B, board by board;
//   D. recommended purchase: C plus a configurable defect allowance, rounded once per stock size;
//   E. estimating allowance: a conservative figure for pricing only, never a purchase quantity.
// Board counts, lineal feet, board feet and cost in C and D all come from the same list of boards.
import type { Project } from './types';
import { amSizes, boardSize } from './amLumber';
import { buildParts } from './parts';
import { resolveEnds } from './layout';
import { inScope, roomFlatStock } from './room';
import { cofferParts } from './coffer';
import { furnitureOf } from './furniture';
import { engineer } from './joinery';
import { casesOf } from './casePiece';
import { bedsOf } from './bed';
import { engineerCase, engineerBed } from './pieceEngineering';

export type SolidSource = 'cabinet' | 'ceiling' | 'room' | 'furniture';
export type MakeHow = 'rip' | 'glue-up' | 'laminate' | 'laminate+glue-up';

/** One solid-wood part to make (A and B): a stable id, what it is and where it goes, finished and rough. */
export interface SolidRequirement {
  id: string;
  source: SolidSource;
  /** Which list it came from: the face frame stock list, a solid top or cap, or a furniture piece's engineering. */
  origin: 'faceframe' | 'top' | 'furniture';
  assembly: string;
  name: string;
  qty: number;
  species: string;
  grade: 'select' | 'paint';
  finished: { l: number; w: number; t: number };
  /** Rough size of the made part before final machining (a glued panel's, a laminated blank's). */
  rough: { l: number; w: number; t: number };
  grain: 'length';
  /** Each allowance in inches, named, so B shows what was added and why. */
  allowances: { label: string; inches: number }[];
  /** Show face: color and grain matched (tops, face frames); hidden: nailers, backers. */
  appearance: 'show' | 'hidden';
  grainMatch: boolean;
  how: MakeHow;
  /** Edge glue-up: strips across, each this wide before jointing. */
  glueUp?: { strips: number; stripWidth: number; /** How many of the strips are 1/16" wider, so the strips less their jointing make the panel exactly. */ wider?: number };
  /** Face lamination: layers of this stock thickness. */
  lamination?: { layers: number; layerT: number };
  /** Short parts may come from offcuts and shop inventory. */
  offcutsOk: boolean;
  /** Joinery already in the finished length (tenons), from the engineering. */
  joinery?: string;
  /** The stock thickness it's made from, and the board sizes it could come from. */
  stockT: number;
  note?: string;
  /** A length allowance of its own (buttons cut in a batch), in place of the default. */
  lengthAllowance?: number;
  /** Used at the stock's own thickness: glued up flat and sanded, with no flattening allowance. */
  asBought?: boolean;
}

/** A board the yard sells, or one already in the shop. */
export interface StockBoard {
  species: string;
  /** Actual thickness and width as sold (S4S), or nominal thickness and typical width (rough). */
  t: number;
  w: number;
  kind: 's4s' | 'rough';
  /** The yard's name for it: "3/4 x 5-1/2". */
  size: string;
  perLF?: number;
  perBF?: number;
}
/** A board in the shop. `bought`: a yard board already bought for this job, cut like one (end trim, edge cleanup) but not bought again. */
export interface InventoryBoard { species: string; t: number; w: number; l: number; qty: number; label?: string; bought?: boolean }

export interface SolidStockSettings {
  /** Board lengths to evaluate (inches), shortest first; longer ones are used only when a part needs them. */
  lengths: number[];
  /** Longer lengths a yard can supply for a long part. */
  longLengths: number[];
  kerf: number;
  /** Jointing a sawn edge straight, per ripped strip. */
  joint: number;
  /** Off each end of a board, for checks and snipe. */
  endTrim: number;
  /** Straight-lining the first edge: 0 for surfaced stock, which comes with a straight edge. */
  edgeCleanup: number;
  /** Crosscut allowance on each part (squaring both ends). */
  lengthAllowance: number;
  /** Furniture parts: the engineering's length allowance (tenons are already in the finished length). */
  furnitureLengthAllowance: number;
  /** Flattening a glued panel or a laminated blank after glue-up (thickness lost). */
  flatten: number;
  /** A glued panel's extra width and length, trimmed after glue-up. */
  panelWidth: number;
  panelLength: number;
  /** Jointing both edges of each glue-up strip. */
  glueJoint: number;
  /** Widest board glued into a panel, for flatness and stability. */
  maxGlueBoard: number;
  /** Shortest and narrowest leftover kept as a usable offcut. */
  minOffcut: { l: number; w: number };
  /** Spare stock bought for defects, color and grain selection (D), on lineal feet. */
  defect: number;
  /** A conservative allowance for estimating only (E). */
  estimating: number;
  inventory: InventoryBoard[];
  /** Board sizes the yard sells, by species, overriding the A&M list. */
  catalog?: StockBoard[];
  /** Typical widths of random-width rough stock (when a species isn't on the A&M list). */
  roughWidths: number[];
}

export const defaultSolidStock: SolidStockSettings = {
  lengths: [96, 120, 144],
  longLengths: [168, 192],
  kerf: 0.125,
  joint: 0.0625,
  endTrim: 1,
  edgeCleanup: 0,
  lengthAllowance: 0.5,
  furnitureLengthAllowance: 1,
  flatten: 0.125,
  panelWidth: 0.5,
  panelLength: 1,
  glueJoint: 0.0625,
  maxGlueBoard: 5.5,
  minOffcut: { l: 12, w: 1.25 },
  defect: 0.1,
  estimating: 0.1,
  inventory: [],
  roughWidths: [4, 5, 6, 7, 8],
};

/** Species to leave out of the hardwood plan: construction lumber is bought separately. */
const FRAMING = /^2x|framing|construction/i;
const r16 = (v: number) => Math.round(v * 16) / 16;
const eq = (a: number, b: number) => Math.abs(a - b) < 1e-6;

export interface SolidSources {
  requirements: SolidRequirement[];
  /** Construction lumber called out on parts (2x nailers, blocking): listed apart, not hardwood. */
  framing: { assembly: string; name: string; l: number; w: number; t: number; qty: number }[];
  /** Parts or pieces the takeoff can't make solid-stock requirements for, in words. */
  notCovered: string[];
}

/** The job's main solid species (the face frame stock's), without the thickness. */
export const mainSpecies = (p: Project) => (p.faceFrame?.species ?? p.settings.woodSpecies ?? 'Hard maple').replace(/,.*$/, '').trim();

/** A shop-made button for a table or bench top (as the joinery specifies). */
export const BUTTON = { l: 2, w: 1.25, t: 0.75 };

/** Every solid-wood part on the job, cabinets, ceiling, room trim and furniture, each listed once. */
export function solidSources(p: Project, s: SolidStockSettings = defaultSolidStock): SolidSources {
  const main = mainSpecies(p);
  const raw: Omit<SolidRequirement, 'rough' | 'allowances' | 'how' | 'stockT' | 'glueUp' | 'lamination'>[] = [];
  const framing: SolidSources['framing'] = [];
  const notCovered: string[] = [];
  const paint = (sp: string) => /poplar/i.test(sp);
  const add = (source: SolidSource, assembly: string, name: string, l: number, w: number, t: number, species: string, extra: Partial<SolidRequirement> = {}) => {
    if (FRAMING.test(species)) { framing.push({ assembly, name, l, w, t, qty: 1 }); return; }
    // A seam batten (fillet) is on the face; other battens are behind it
    const hidden = /nailer|backer|blocking|cleat|ledger/i.test(name) || (/batten/i.test(name) && !/seam/i.test(name));
    raw.push({ id: '', source, origin: 'faceframe', assembly, name, qty: 1, species, grade: paint(species) ? 'paint' : 'select', finished: { l, w, t }, grain: 'length', appearance: hidden ? 'hidden' : 'show', grainMatch: false, offcutsOk: true, ...extra });
  };
  for (const c of p.cabinets) {
    for (const part of buildParts(c, p.settings, resolveEnds(p.room, p.cabinets, c))) {
      if (!part.cut) continue;
      if (part.material === 'faceframe') add('cabinet', c.name, part.name, part.length, part.width, part.thickness, part.species ?? main);
      else if (part.material === 'solidWood') add('cabinet', c.name, part.name, part.length, part.width, part.thickness, part.species ?? main, { grainMatch: true, origin: 'top', ...(c.topAsBought ? { asBought: true } : {}) });
    }
  }
  for (const part of cofferParts(p)) if (part.cut && (part.material === 'faceframe' || part.material === 'solidWood')) add('ceiling', 'Ceiling', part.name, part.length, part.width, part.thickness, part.species ?? main);
  if (inScope(p, 'roomTrim')) for (const f of roomFlatStock(p)) add('room', 'Room', f.label, f.length, f.width, 0.75, main);
  for (const w of p.panels ?? []) if (w.cap && !w.capProfile) add('cabinet', w.name, 'Beadboard cap', w.width, w.capDepth, w.capHeight, main, { origin: 'top' });
  let spareButton: string | undefined;
  for (const t of furnitureOf(p)) {
    if (t.inRoom === false) continue;
    for (const c of engineer(t).components) {
      if (c.role === 'metal' || c.role === 'cushion' || !(c.bfEach > 0)) continue;
      for (let i = 0; i < c.qty; i++) add('furniture', t.name, c.name, c.finished.l, c.finished.w, c.finished.t, c.species ?? t.species, {
        origin: 'furniture', grainMatch: c.role === 'top' || c.role === 'leaf' || c.role === 'breadboard', joinery: c.joints.length ? c.joints.join(', ') : undefined, offcutsOk: c.role !== 'top' && c.role !== 'leaf',
      });
    }
    // Shop-made wood buttons for the top: 3/4" x 1-1/4" x 2", grain along the 2" so the tongue is long grain;
    // cut in a batch, so 1/2" on the length rather than the furniture 1"
    const buttons = engineer(t).fasteners.find((f) => /wood buttons/i.test(f.name))?.qty ?? 0;
    for (let i = 0; i < buttons; i++) add('furniture', t.name, 'Wood button', BUTTON.l, BUTTON.w, BUTTON.t, t.species, { origin: 'furniture', appearance: 'hidden', lengthAllowance: 0.5, joinery: 'tongue in the apron groove' });
    if (buttons) spareButton ??= t.species;
  }
  // One spare button blank for the job (a split tongue), listed as a spare, not as a piece's part
  if (spareButton) add('furniture', 'Spares', 'Wood button (spare)', BUTTON.l, BUTTON.w, BUTTON.t, spareButton, { origin: 'furniture', appearance: 'hidden', lengthAllowance: 0.5, joinery: 'spare' });
  const pieces: [string, ReturnType<typeof engineerCase>][] = [...casesOf(p).map((c) => [c.name, engineerCase(c, p)] as [string, ReturnType<typeof engineerCase>]), ...bedsOf(p).map((b) => [b.name, engineerBed(b, p)] as [string, ReturnType<typeof engineerCase>])];
  for (const [name, e] of pieces) {
    for (const c of e.components) {
      if (c.stock !== 'solid') continue;
      for (let i = 0; i < c.qty; i++) add('furniture', name, c.name, c.finished.l, c.finished.w, c.finished.t, c.species ?? mainSpecies(p), { origin: 'furniture', joinery: c.joints.length ? c.joints.join(', ') : undefined });
    }
    if (e.construction.notDetailed.length) notCovered.push(`${name}: ${e.construction.notDetailed.join('; ')}`);
  }
  // Stable ids: assembly / name / n, numbered in the order the pieces are listed
  const seen = new Map<string, number>();
  const requirements: SolidRequirement[] = [];
  for (const r of raw) {
    const key = `${r.assembly}/${r.name}`;
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    requirements.push(plan({ ...r, id: `${key}#${n}` } as SolidRequirement, p, s));
  }
  return { requirements, framing, notCovered };
}

/** One requirement from a part's finished size (used by the tests and by callers with their own parts). */
export function requirementFor(x: { id: string; name: string; assembly?: string; species: string; l: number; w: number; t: number; source?: SolidSource; origin?: SolidRequirement['origin']; grainMatch?: boolean; offcutsOk?: boolean }, s: SolidStockSettings = defaultSolidStock, p?: Project): SolidRequirement {
  return plan({ id: x.id, source: x.source ?? 'cabinet', origin: x.origin ?? 'faceframe', assembly: x.assembly ?? 'Test', name: x.name, qty: 1, species: x.species, grade: 'select', finished: { l: x.l, w: x.w, t: x.t }, rough: { l: 0, w: 0, t: 0 }, grain: 'length', allowances: [], appearance: 'show', grainMatch: !!x.grainMatch, how: 'rip', offcutsOk: x.offcutsOk ?? true, stockT: x.t }, p, s);
}

/** The board sizes a species comes in: the settings' catalog, A&M's list, or random-width rough stock. */
export function catalogFor(species: string, p: Project | undefined, s: SolidStockSettings): StockBoard[] {
  const own = s.catalog?.filter((b) => b.species.toLowerCase() === species.toLowerCase());
  if (own?.length) return own;
  const am = amSizes(species);
  if (am) {
    return Object.entries(am).map(([size, perLF]) => ({ species, size, perLF, kind: 's4s' as const, ...boardSize(size)! }))
      // Square turning blanks (1-1/4 x 1-1/4) aren't boards to rip from
      .filter((b) => b.t && b.w && b.w > b.t + 0.01);
  }
  const perBF = p?.speciesPrices?.[species];
  return [4, 5, 6, 8].flatMap((q) => s.roughWidths.map((w) => ({ species, t: q / 4, w, kind: 'rough' as const, size: `${q}/4 x ${w}" rough`, perBF })));
}

/** Usable thickness of a board: surfaced as sold, or rough less 3/16" to surface it. */
const usableT = (b: StockBoard) => (b.kind === 'rough' ? b.t - 0.1875 : b.t);

/** How a part is made from the species' stock: its thickness, a glue-up or lamination, and every allowance. */
function plan(r: SolidRequirement, p: Project | undefined, s: SolidStockSettings): SolidRequirement {
  const cat = catalogFor(r.species, p, s);
  const thicks = [...new Set(cat.map(usableT))].sort((a, b) => a - b);
  const widest = Math.max(0, ...cat.map((b) => b.w - (b.kind === 'rough' ? 0.25 : s.edgeCleanup)));
  const allowances: SolidRequirement['allowances'] = [];
  const furniture = r.source === 'furniture';
  const la = r.lengthAllowance ?? (furniture ? s.furnitureLengthAllowance : s.lengthAllowance);
  // A part wider than the widest board (less a jointed edge) is glued up edge to edge
  const glue = r.finished.w + s.joint > widest + 1e-6;
  // Thickness: the thinnest stock at least the part's (a glued or laminated blank also loses its flattening)
  const thick = (flat: boolean) => thicks.find((t) => t >= r.finished.t + (flat && !r.asBought ? s.flatten : 0) - 1e-6);
  let stockT = thick(glue);
  let lamination: SolidRequirement['lamination'];
  if (stockT == null) {
    // Thicker than any stock: face-glued in layers, the fewest layers that make it, then the least waste
    const want = r.finished.t + s.flatten;
    const opts = thicks.map((t) => ({ t, layers: Math.ceil(want / t - 1e-9) })).sort((a, b) => a.layers - b.layers || a.layers * a.t - b.layers * b.t);
    const best = opts[0];
    if (best) { stockT = best.t; lamination = { layers: best.layers, layerT: best.t }; }
  }
  let glueUp: SolidRequirement['glueUp'];
  let roughW = r.finished.w + s.joint, roughL = r.finished.l + la;
  const roughT = lamination ? lamination.layers * lamination.layerT : stockT ?? r.finished.t;
  allowances.push({ label: furniture ? 'Length: square and trim both ends (joinery is in the finished length)' : 'Length: square and trim both ends', inches: la });
  if (glue) {
    const gw = Math.min(s.maxGlueBoard, widest);
    const panel = r.finished.w + s.panelWidth;
    const strips = Math.max(2, Math.ceil(panel / (gw - 2 * s.glueJoint) - 1e-9));
    // Strips to the 1/16" below, then enough of them 1/16" wider that the jointed strips still make the panel
    const need = panel + strips * 2 * s.glueJoint;
    const base = Math.floor(need / strips * 16 + 1e-9) / 16;
    const wider = Math.max(0, Math.ceil((need - strips * base) * 16 - 1e-6));
    glueUp = { strips, stripWidth: base, ...(wider ? { wider } : {}) };
    roughW = panel;
    roughL = r.finished.l + s.panelLength;
    allowances.length = 0;
    allowances.push({ label: 'Panel length: trimmed after glue-up', inches: s.panelLength }, { label: 'Panel width: ripped to width after glue-up', inches: s.panelWidth }, { label: `Glue joints: ${strips} strips, both edges jointed`, inches: r16(strips * 2 * s.glueJoint) });
  } else {
    allowances.push({ label: 'Width: joint the sawn edge', inches: s.joint });
  }
  if (r.asBought && !lamination) allowances.push({ label: 'Thickness: used as bought; glue up flat with cauls and sand only, no surfacing', inches: 0 });
  else if (glue || lamination) allowances.push({ label: 'Thickness: flatten after glue-up', inches: s.flatten });
  if (lamination) allowances.push({ label: `Laminated: ${lamination.layers} layers of ${fmtIn(lamination.layerT)}`, inches: r16(roughT - r.finished.t) });
  const how: MakeHow = lamination && glueUp ? 'laminate+glue-up' : lamination ? 'laminate' : glueUp ? 'glue-up' : 'rip';
  return { ...r, rough: { l: r16(roughL), w: r16(roughW), t: roughT }, allowances, how, glueUp, lamination, stockT: stockT ?? r.finished.t, grainMatch: r.grainMatch || !!glueUp, offcutsOk: r.offcutsOk && roughL < 48 };
}

export const fmtIn = (v: number): string => {
  const whole = Math.floor(v + 1e-9), f = Math.round((v - whole) * 16);
  if (f === 16) return `${whole + 1}"`;
  if (!f) return `${whole}"`;
  let n = f, d = 16;
  while (n % 2 === 0) { n /= 2; d /= 2; }
  return whole ? `${whole} ${n}/${d}"` : `${n}/${d}"`;
};

/** A blank cut from a board: one part, one glue-up strip, or one lamination layer. */
export interface Blank { req: string; label: string; l: number; w: number; t: number; species: string; offcutsOk: boolean }

/** The blanks each requirement is cut as: strips for a glue-up, layers for a lamination. */
export function blanksOf(r: SolidRequirement): Blank[] {
  const layers = r.lamination?.layers ?? 1;
  const strips = r.glueUp?.strips ?? 1;
  const w = r.glueUp ? r.glueUp.stripWidth : r.rough.w;
  const out: Blank[] = [];
  for (let a = 0; a < layers; a++) for (let b = 0; b < strips; b++) {
    const tag = [layers > 1 ? `layer ${a + 1}/${layers}` : '', strips > 1 ? `strip ${b + 1}/${strips}` : ''].filter(Boolean).join(', ');
    out.push({ req: r.id, label: tag ? `${r.name} (${tag})` : r.name, l: r.rough.l, w: r.glueUp && b < (r.glueUp.wider ?? 0) ? w + 1 / 16 : w, t: r.stockT, species: r.species, offcutsOk: r.offcutsOk });
  }
  return out;
}

/** Where a blank sits on its board: x along the length from the left end, y across from the near edge. */
export interface Placement { blank: Blank; x: number; y: number }
export interface Strip { y: number; w: number; used: number; items: Placement[]; /** Cut from an offcut of this board, kept from an earlier cut. */ fromOffcut?: boolean }
export interface CutBoard {
  n: number;
  species: string;
  size: string;
  kind: 's4s' | 'rough' | 'inventory';
  t: number;
  w: number;
  l: number;
  perLF?: number;
  perBF?: number;
  strips: Strip[];
  offcuts: { x: number; y: number; l: number; w: number }[];
  /** Area of the blanks on it, and of the board. */
  usedArea: number;
}

export interface Unmakeable { req: string; label: string; why: string }

export interface StockGroup {
  species: string;
  t: number;
  boards: CutBoard[];
  unmakeable: Unmakeable[];
}

/** Lay blanks onto one board: strips ripped across it, each crosscut into blanks end to end. */
function fill(board: { w: number; l: number; trim: number; edge: number }, blanks: Blank[], s: SolidStockSettings): { strips: Strip[]; placed: Set<Blank> } {
  const usableL = board.l - 2 * board.trim, usableW = board.w - board.edge;
  const strips: Strip[] = [];
  let usedW = 0;
  const placed = new Set<Blank>();
  for (const b of blanks) {
    if (b.l > usableL + 1e-6 || b.w > usableW + 1e-6) continue;
    const fits = (st: Strip) => b.w <= st.w + 1e-6 && st.used + (st.items.length ? s.kerf : 0) + b.l <= usableL + 1e-6;
    // Prefer a strip of its own width (no sliver); a wider one only when the sliver is narrower than the blank
    const own = strips.filter(fits).sort((a, c) => a.w - c.w || (usableL - a.used) - (usableL - c.used));
    let st: Strip | undefined = own.find((x) => eq(x.w, b.w));
    const newOk = usedW + (strips.length ? s.kerf : 0) + b.w <= usableW + 1e-6;
    if (!st) st = own.find((x) => x.w - b.w < b.w) ?? (newOk ? undefined : own[0]);
    if (!st && newOk) {
      st = { y: board.edge + usedW + (strips.length ? s.kerf : 0), w: b.w, used: 0, items: [] };
      usedW += (strips.length ? s.kerf : 0) + b.w;
      strips.push(st);
    }
    if (!st) continue;
    const x = board.trim + st.used + (st.items.length ? s.kerf : 0);
    st.items.push({ blank: b, x, y: st.y });
    st.used = x - board.trim + b.l;
    placed.add(b);
  }
  return { strips, placed };
}

/** Leftovers big enough to keep: strip ends, the width left over, slivers beside narrower blanks. */
function offcutsOf(board: { w: number; l: number; trim: number; edge: number }, strips: Strip[], s: SolidStockSettings): CutBoard['offcuts'] {
  const out: CutBoard['offcuts'] = [];
  const keep = (l: number, w: number) => l >= s.minOffcut.l - 1e-6 && w >= s.minOffcut.w - 1e-6;
  const usableL = board.l - 2 * board.trim;
  for (const st of strips) {
    const left = usableL - st.used - s.kerf;
    if (keep(left, st.w)) out.push({ x: board.trim + st.used + s.kerf, y: st.y, l: r16(left), w: st.w });
    for (const it of st.items) if (keep(it.blank.l, st.w - it.blank.w - s.kerf)) out.push({ x: it.x, y: st.y + it.blank.w + s.kerf, l: it.blank.l, w: r16(st.w - it.blank.w - s.kerf) });
  }
  const top = strips.length ? Math.max(...strips.map((x) => x.y + x.w)) : board.edge;
  const restW = board.w - top - (strips.length ? s.kerf : 0);
  if (keep(usableL, restW)) out.push({ x: board.trim, y: top + (strips.length ? s.kerf : 0), l: usableL, w: r16(restW) });
  return out;
}

const boardCost = (b: { perLF?: number; perBF?: number; t: number; w: number; l: number; kind: string }) =>
  b.kind === 'inventory' ? 0 : b.perLF ? (b.perLF * b.l) / 12 : b.perBF ? (nominalBF(b) * b.perBF) : 0;

/** Board feet as lumber is tallied: surfaced boards by their nominal size (3/4 x 5-1/2 is a 1x6, 4/4 x 6). */
export function nominalBF(b: { t: number; w: number; l: number; kind: string }): number {
  if (b.kind === 'rough' || b.kind === 'inventory') return (b.t * b.w * b.l) / 144;
  const q = b.t <= 0.8 ? 1 : b.t <= 1.05 ? 1.25 : b.t <= 1.3 ? 1.5 : b.t <= 1.8 ? 2 : Math.ceil(b.t * 4 + 1) / 4;
  const nw = b.w < 1.6 ? 2 : Math.round(b.w + 0.6);
  return (q * nw * b.l) / 144;
}

/** The cutting plan for one species and thickness: shop inventory first, then the boards that yield best. */
export function optimizeGroup(species: string, t: number, blanks: Blank[], cat: StockBoard[], s: SolidStockSettings): StockGroup {
  const boards: CutBoard[] = [];
  const unmakeable: Unmakeable[] = [];
  const sizes = cat.filter((b) => eq(usableT(b), t));
  const allLengths = [...s.lengths, ...s.longLengths];
  const maxL = Math.max(...allLengths);
  const maxW = Math.max(0, ...sizes.map((b) => b.w - (b.kind === 'rough' ? 0.25 : s.edgeCleanup)));
  let left = [...blanks].sort((a, b) => b.l - a.l || b.w - a.w);
  // A bought board is planned in its own thickness only, so no board is counted in two thickness groups
  const inv = s.inventory.filter((b) => b.species.toLowerCase() === species.toLowerCase() && (b.bought ? eq(b.t, t) : b.t >= t - 1e-6)).flatMap((b) => Array.from({ length: b.qty }, () => ({ ...b })));
  // Parts no board can yield: said so, never silently given a board
  left = left.filter((b) => {
    const why = !sizes.length ? `no ${fmtIn(t)} ${species.toLowerCase()} stock is listed` : b.l > maxL - 2 * s.endTrim + 1e-6 ? `${fmtIn(b.l)} long: longer than the longest board (${maxL / 12}')` : b.w > maxW + 1e-6 && !inv.some((x) => x.w >= b.w && x.l >= b.l) ? `${fmtIn(b.w)} wide: wider than the widest board` : '';
    if (why) unmakeable.push({ req: b.req, label: b.label, why });
    return !why;
  });
  while (left.length) {
    type Cand = { kind: CutBoard['kind']; size: string; w: number; l: number; perLF?: number; perBF?: number; trim: number; edge: number; inv?: number; off?: { board: CutBoard; o: CutBoard['offcuts'][number] } };
    const cands: Cand[] = [];
    // Offcuts already in the plan come first: free, and the board is bought anyway
    for (const bd of boards) for (const o of bd.offcuts) cands.push({ kind: bd.kind, size: bd.size, w: o.w, l: o.l, trim: 0, edge: 0, off: { board: bd, o } });
    inv.forEach((b, i) => cands.push({ kind: 'inventory', size: b.label ?? `${fmtIn(b.t)} x ${fmtIn(b.w)} (shop)`, w: b.w, l: b.l, trim: b.bought ? s.endTrim : 0, edge: b.bought ? s.edgeCleanup : 0, inv: i }));
    const needLong = left.some((b) => b.l > Math.max(...s.lengths) - 2 * s.endTrim + 1e-6);
    for (const sz of sizes) for (const l of needLong ? allLengths : s.lengths) cands.push({ kind: sz.kind, size: sz.size, w: sz.w, l, perLF: sz.perLF, perBF: sz.perBF, trim: s.endTrim, edge: sz.kind === 'rough' ? 0.25 : s.edgeCleanup });
    let best: { c: Cand; strips: Strip[]; placed: Set<Blank>; score: number } | null = null;
    for (const c of cands) {
      const r = fill(c, left, s);
      if (!r.placed.size) continue;
      const area = [...r.placed].reduce((x, b) => x + b.l * b.w, 0);
      // Inventory first; then the lowest cost per square inch placed (or the best yield, unpriced), shorter boards on a tie
      const cost = c.kind === 'inventory' || c.off ? 0 : boardCost({ ...c, t }) || (c.w * c.l) / 100;
      const score = c.off ? -2e6 - area : c.kind === 'inventory' ? -1e6 - area : cost / area + c.l * 1e-7;
      if (!best || score < best.score - 1e-12) best = { c, ...r, score };
    }
    if (!best) { for (const b of left) unmakeable.push({ req: b.req, label: b.label, why: 'no board fits it' }); break; }
    const c = best.c;
    const usedArea = [...best.placed].reduce((x, b) => x + b.l * b.w, 0);
    if (c.off) {
      // Cut from an offcut: its strips go onto the board it came from, and what's left of it stays an offcut
      const { board: bd, o } = c.off;
      const local = offcutsOf(c, best.strips, s);
      for (const st of best.strips) bd.strips.push({ ...st, y: st.y + o.y, fromOffcut: true, items: st.items.map((it) => ({ ...it, x: it.x + o.x, y: it.y + o.y })) });
      bd.offcuts = [...bd.offcuts.filter((x) => x !== o), ...local.map((x) => ({ ...x, x: x.x + o.x, y: x.y + o.y }))];
      bd.usedArea += usedArea;
      left = left.filter((b) => !best!.placed.has(b));
      continue;
    }
    if (c.inv != null) inv.splice(c.inv, 1);
    boards.push({ n: 0, species, size: c.size, kind: c.kind, t, w: c.w, l: c.l, perLF: c.perLF, perBF: c.perBF, strips: best.strips, offcuts: offcutsOf(c, best.strips, s), usedArea });
    left = left.filter((b) => !best!.placed.has(b));
  }
  return { species, t, boards, unmakeable };
}

export interface BuyLine { species: string; size: string; kind: StockBoard['kind'] | 'inventory'; t: number; w: number; l: number; count: number; lf: number; bf: number; cost: number; perLF?: number; perBF?: number }
export interface Totals { boards: number; lf: number; bf: number; cost: number }

export interface SolidStockPlan {
  settings: SolidStockSettings;
  requirements: SolidRequirement[];
  framing: SolidSources['framing'];
  notCovered: string[];
  groups: StockGroup[];
  /** C: the boards the plan cuts, by size and length (inventory boards listed, at no cost). */
  optimized: BuyLine[];
  /** D: C plus the defect allowance as whole spare boards (rounded to the nearest board, once per species and thickness). */
  purchase: BuyLine[];
  spares: BuyLine[];
  /** E: for estimating only. */
  estimate: { cost: number; lf: number; bf: number; note: string };
  totals: { finished: { parts: number; bf: number }; rough: { bf: number }; optimized: Totals; purchase: Totals; yield: number };
  unmakeable: Unmakeable[];
  warnings: string[];
}

const sumLines = (ls: BuyLine[]): Totals => ({ boards: ls.reduce((t, l) => t + l.count, 0), lf: ls.reduce((t, l) => t + l.lf, 0), bf: ls.reduce((t, l) => t + l.bf, 0), cost: ls.reduce((t, l) => t + l.cost, 0) });

function lineOf(b: Omit<CutBoard, 'n' | 'strips' | 'offcuts' | 'usedArea'>, count: number): BuyLine {
  return { species: b.species, size: b.size, kind: b.kind, t: b.t, w: b.w, l: b.l, count, lf: (count * b.l) / 12, bf: count * nominalBF(b), cost: count * boardCost(b), perLF: b.perLF, perBF: b.perBF };
}

/** The job's whole solid-stock plan: requirements, the cutting plan, and what to buy. */
export function solidStockPlan(p: Project, settings: Partial<SolidStockSettings> = {}): SolidStockPlan {
  const s: SolidStockSettings = { ...defaultSolidStock, ...settings, minOffcut: { ...defaultSolidStock.minOffcut, ...settings.minOffcut } };
  const src = solidSources(p, s);
  return planFrom(src, s, (sp) => catalogFor(sp, p, s));
}

/** The plan from a list of requirements (also used by the tests with fictional parts). */
export function planFrom(src: SolidSources, s: SolidStockSettings, catalog: (species: string) => StockBoard[]): SolidStockPlan {
  const blanks = src.requirements.flatMap(blanksOf);
  const keys = [...new Set(blanks.map((b) => `${b.species}|${b.t}`))];
  const groups = keys.map((k) => {
    const [species, t] = k.split('|');
    return optimizeGroup(species, Number(t), blanks.filter((b) => b.species === species && eq(b.t, Number(t))), catalog(species), s);
  }).sort((a, b) => a.species.localeCompare(b.species) || a.t - b.t);
  let n = 0;
  for (const g of groups) for (const b of g.boards) b.n = ++n;
  // C: count identical boards together
  const optimized: BuyLine[] = [];
  for (const g of groups) for (const b of g.boards) {
    const hit = optimized.find((x) => x.species === b.species && x.size === b.size && x.l === b.l && x.kind === b.kind);
    if (hit) Object.assign(hit, lineOf(b, hit.count + 1)); else optimized.push(lineOf(b, 1));
  }
  // D: spares for defects, by species and thickness on the lineal feet bought, rounded once to whole boards
  // of the size and length used most in that group (never rounded up length by length)
  const spares: BuyLine[] = [];
  if (s.defect > 0) for (const g of groups) {
    const bought = g.boards.filter((b) => b.kind !== 'inventory');
    if (!bought.length) continue;
    const lf = bought.reduce((t, b) => t + b.l / 12, 0);
    const tally = new Map<string, { b: CutBoard; lf: number }>();
    for (const b of bought) { const k = `${b.size}|${b.l}`; const x = tally.get(k) ?? { b, lf: 0 }; x.lf += b.l / 12; tally.set(k, x); }
    // Spares are the size used most, at the shortest standard length: a defect is cut around, not a whole long board
    const most = [...tally.values()].sort((a, b) => b.lf - a.lf || a.b.l - b.b.l)[0].b;
    const l = Math.min(...s.lengths);
    const count = Math.round((lf * s.defect) / (l / 12));
    if (count) spares.push(lineOf({ ...most, l }, count));
  }
  const purchase: BuyLine[] = optimized.filter((l) => l.kind !== 'inventory').map((l) => ({ ...l }));
  for (const sp of spares) {
    const hit = purchase.find((x) => x.species === sp.species && x.size === sp.size && x.l === sp.l);
    if (hit) Object.assign(hit, lineOf(hit, hit.count + sp.count)); else purchase.push({ ...sp });
  }
  const opt = sumLines(optimized.filter((l) => l.kind !== 'inventory'));
  const finishedBF = src.requirements.reduce((t, r) => t + (r.finished.l * r.finished.w * r.finished.t) / 144, 0);
  const roughBF = src.requirements.reduce((t, r) => t + (r.rough.l * r.rough.w * r.rough.t) / 144, 0);
  const boardArea = groups.reduce((t, g) => t + g.boards.reduce((x, b) => x + b.w * b.l, 0), 0);
  const usedArea = groups.reduce((t, g) => t + g.boards.reduce((x, b) => x + b.usedArea, 0), 0);
  const unmakeable = groups.flatMap((g) => g.unmakeable);
  const warnings = [
    ...unmakeable.map((u) => `Can't be made from the listed stock: ${u.label} (${u.req}): ${u.why}.`),
    ...groups.filter((g) => g.boards.some((b) => b.kind !== 'inventory' && !b.perLF && !b.perBF)).map((g) => `No price for ${fmtIn(g.t)} ${g.species.toLowerCase()}: enter one, the cost leaves it out.`),
    ...src.notCovered.map((x) => `Not detailed, so not in this takeoff: ${x}.`),
  ];
  return {
    settings: s, requirements: src.requirements, framing: src.framing, notCovered: src.notCovered, groups, optimized, purchase, spares,
    estimate: { cost: opt.cost * (1 + s.estimating), lf: opt.lf * (1 + s.estimating), bf: opt.bf * (1 + s.estimating), note: `The optimized stock plus ${Math.round(s.estimating * 100)}%, for pricing only: not a quantity to buy.` },
    totals: { finished: { parts: src.requirements.length, bf: finishedBF }, rough: { bf: roughBF }, optimized: opt, purchase: sumLines(purchase), yield: boardArea ? usedArea / boardArea : 0 },
    unmakeable, warnings,
  };
}

/** Check a plan physically: every blank on a board, inside it, not overlapping another, nothing placed twice. */
export function verifyPlan(plan: SolidStockPlan): string[] {
  const errs: string[] = [];
  const s = plan.settings;
  const want = new Map<string, number>();
  for (const r of plan.requirements) for (const b of blanksOf(r)) want.set(`${b.req}|${b.label}`, (want.get(`${b.req}|${b.label}`) ?? 0) + 1);
  for (const u of plan.unmakeable) want.set(`${u.req}|${u.label}`, (want.get(`${u.req}|${u.label}`) ?? 0) - 1);
  for (const g of plan.groups) for (const b of g.boards) {
    const items = b.strips.flatMap((st) => st.items.map((it) => ({ it, st })));
    for (const { it, st } of items) {
      const k = `${it.blank.req}|${it.blank.label}`;
      want.set(k, (want.get(k) ?? 0) - 1);
      if (it.blank.w > st.w + 1e-6) errs.push(`board ${b.n}: ${it.blank.label} wider than its strip`);
      if (it.x < -1e-6 || it.x + it.blank.l > b.l + 1e-6 || it.y < -1e-6 || it.y + it.blank.w > b.w + 1e-6) errs.push(`board ${b.n}: ${it.blank.label} off the board`);
      if (b.kind !== 'inventory' && (it.x < s.endTrim - 1e-6 || it.x + it.blank.l > b.l - s.endTrim + 1e-6)) errs.push(`board ${b.n}: ${it.blank.label} in the end trim`);
      if (!eq(it.blank.t, b.t)) errs.push(`board ${b.n}: ${it.blank.label} is ${it.blank.t}" thick on a ${b.t}" board`);
    }
    // Any two blanks: apart by at least a saw kerf one way or the other (overlapping is worse)
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i].it, c = items[j].it;
      const sx = Math.max(c.x - (a.x + a.blank.l), a.x - (c.x + c.blank.l)), sy = Math.max(c.y - (a.y + a.blank.w), a.y - (c.y + c.blank.w));
      if (sx < -1e-6 && sy < -1e-6) errs.push(`board ${b.n}: ${a.blank.label} overlaps ${c.blank.label}`);
      else if (Math.max(sx, sy) < s.kerf - 1e-6) errs.push(`board ${b.n}: ${a.blank.label} and ${c.blank.label} closer than a kerf`);
    }
  }
  // Each glue-up: its strips, less both edges jointed, make the rough panel width
  for (const r of plan.requirements) if (r.glueUp) {
    const layers = r.lamination?.layers ?? 1;
    const net = blanksOf(r).reduce((t, b) => t + b.w, 0) / layers - r.glueUp.strips * 2 * s.glueJoint;
    if (net < r.rough.w - 1e-6) errs.push(`${r.id}: glue-up strips net ${net.toFixed(4)}" after jointing, under the ${r.rough.w}" panel`);
  }
  for (const [k, v] of want) if (v !== 0) errs.push(`${k.split('|')[1]}: ${v > 0 ? `${v} not on any board` : `${-v} placed too many times`}`);
  const opt = plan.optimized.filter((l) => l.kind !== 'inventory');
  const boards = plan.groups.reduce((t, g) => t + g.boards.filter((b) => b.kind !== 'inventory').length, 0);
  if (opt.reduce((t, l) => t + l.count, 0) !== boards) errs.push('optimized board count differs from the boards in the plan');
  const lf = plan.groups.reduce((t, g) => t + g.boards.filter((b) => b.kind !== 'inventory').reduce((x, b) => x + b.l / 12, 0), 0);
  if (Math.abs(lf - plan.totals.optimized.lf) > 1e-6) errs.push('optimized lineal feet differ from the boards in the plan');
  return errs;
}
