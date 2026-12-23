// Quoting: material cost from the design, labor hours from standard times, and the shop's two
// pricing methods side by side. Every number traces back to the design or a setting.
import { setScheduleSplit } from './schedule';
import { withOptions } from './proposal';
import { fmt as fmtShort } from "../units";
import { bedEstimate, bedScope, bedsOf } from './bed';
import { caseEstimate, caseScope, casesOf } from './casePiece';
import { lightingCost, lightingJobOf, lightingParts } from './cabinetLighting';
import { corbelByCode } from './corbels';
import { furnitureOf, tableEstimate, tableScope } from './furniture';
import type { Cabinet, Project, WallId } from './types';
import { buildParts, eff, isOpenRow, openSpans } from './parts';
import { resolveEnds, wallNames } from './layout';
import { cutStock, defaultCutlist, optimizerParts } from './cutlist';
import { optimize } from './optimizer';
import { amPerBF, faceFrameNeeds, ffStockOf, faceFramePieces, otherSpecies, stockFor, woodNeeds, woodPieces } from './faceframe';
import { ceilingKinds, moldLabel, moldingOrder, profileByNum, profileLabel, roomKinds, type MoldKind } from './moldings';
import { chimneysOn, cofferFeet, cofferLayout, cofferMoldings, cofferOf, cofferParts, perimOf } from './coffer';
import { panelOrder } from './panels';
import { uid } from './defaults';
import { eaglePrice, centersOf, eagleWood, eagleWoodFactor, hingeTypes } from './eagle';
import { hardwareOrder } from './hardware';
import { pullStyleOf } from './pulls';
import { edgeLabel, isRouted } from './edgeProfiles';
import { bracketCount, bracketLength, bracketProduct, finishedEnds, floatingOf } from './floatingShelf';
import { doorOrder } from './doorOrder';
import { baseLabel } from './cabinetBase';
import { defaultSupplies, supplyLines, type SupplyGroup, type SupplyItem } from './supplies';
import { applianceKinds } from './appliances';
import { mantelOf } from './mantel';
import { LADDER_INSTALL_HOURS, ladderOf } from './ladder';
import { jobRooms } from './rooms';

/** Shop hours per item. Start from these and calibrate against tracked jobs. */
export interface LaborStandards {
  jobSetup: number;
  /** Frameless case: banding the front edges, in place of building a face frame. */
  frameless?: number;
  /** Cutting a closet rod and setting it in its sockets. */
  closetRod?: number;
  /** Stain grade multipliers on cabinet and moulding hours: shop work, and install & trim. */
  stainShop?: number;
  stainInstall?: number;
  perBox: number;
  tallBox: number;
  faceFrame: number;
  perOpening: number;
  perDoor: number;
  perDrawer: number;
  insetFactor: number;
  perShelf: number;
  shelfFront: number;
  /** Old shop-built beams; the stock now comes prepped from the millwork supplier. Kept for saved jobs. */
  cofferBeamPerFt?: number;
  /** Coffered ceiling (Pope library worksheet): layout and prep per ceiling, beams and perimeter fascia per ft, crown per coffer. */
  cofferLayout: number;
  cofferInstallPerFt: number;
  cofferCrownPerCoffer: number;
  cofferPrepPerCoffer: number;
  /** Stile-and-rail soffit underside: build each panel (frame, panel, sand) in the shop. */
  soffitPanel?: number;
  basePiece: number;
  archCut: number;
  endPanel: number;
  extendedStile: number;
  woodTop: number;
  woodTopPerSqFt: number;
  /** A vertical cubby divider: dadoes, panel and its mid stile. */
  divider?: number;
  /** Cabinet lighting: each strip routed and fitted, each puck, each driver wired on site. */
  lightStrip?: number;
  /** Lighting layout and test fit (each job), and programming a Mesh control. */
  lightLayout?: number;
  lightProgram?: number;
  /** Häfele shelf lighting: each section's side channels, and each shelf's drop edge. */
  lightRail?: number;
  lightDropEdge?: number;
  lightPuck?: number;
  lightDriver?: number;
  /** Paint-grade plywood tops with applied edging: per top, and per sq ft. */
  paintTop?: number;
  paintTopPerSqFt?: number;
  moldingPerFt: number;
  beadboardPerSqFt: number;
  installPerBox: number;
  /** Build one pilaster: box, panels, plinth, bands and capital. */
  pilaster: number;
  installPilaster: number;
  floatingShelf: number;
  /** Each finished end on a floating shelf: the end cap, its miters and the extra sanding. */
  shelfFinishedEnd: number;
  installFloatingShelf: number;
  /** Closet shelves on cleats: cut, nose and finish one; hang its cleats and set it. */
  cleatShelf?: number;
  installCleatShelf?: number;
  /**
   * Mantels (Pope worksheet: firebox layout and framing 10 h, a complex mantel 32 h, fit and
   * install 10 h): the surround itself, pilaster legs with plinths and capitals, each corbel, a
   * pediment, firebox layout and framing for an insert, and install.
   */
  mantelBuild: number;
  mantelPilasters: number;
  mantelCorbel: number;
  /** Fitting and mounting a bought corbel under a floating shelf. */
  shelfCorbel?: number;
  mantelPediment: number;
  /** Full height above the shelf: upper pilasters and the overmantel frame and panel; installing it. */
  mantelUpper: number;
  /** A frame-and-panel frieze (breastboard) instead of a plain board. */
  mantelFriezePanel?: number;
  installMantelUpper: number;
  /** A faux chimney: framing and skin, full height. */
  chimneyFraming: number;
  /** The room's baseboard wrapped around a mantel and chimney. */
  mantelBaseWrap: number;
  fireboxFraming: number;
  installMantel: number;
  /** Hang an interior door: a prehung unit, plus extra to fit a slab into an existing jamb. */
  installDoor: number;
  hangSlab: number;
  installTall: number;
  installDay: number;
  moldingInstallPerFt: number;
  pullInstall: number;
  /** Rout an integrated finger pull into a door or drawer front, per front. Unset = 0.3 h. */
  fingerPull?: number;
  /** A batten over the joint between two cases, each. */
  seamBatten?: number;
  /** Rout an edge profile on a solid wood top, per top. */
  topEdge?: number;
  /** Build and level a separate toe kick base, per cabinet it carries. */
  kickBase?: number;
}

export const defaultStandards: LaborStandards = {
  jobSetup: 3,
  perBox: 2,
  tallBox: 1,
  faceFrame: 1,
  perOpening: 0.15,
  perDoor: 0.3,
  perDrawer: 0.6,
  insetFactor: 1.6,
  stainShop: 1.25,
  stainInstall: 1.25,
  perShelf: 0.2,
  shelfFront: 0.15,
  mantelBuild: 20,
  mantelPilasters: 6,
  mantelCorbel: 1.5,
  mantelPediment: 4,
  mantelUpper: 10,
  installMantelUpper: 4,
  chimneyFraming: 6,
  mantelBaseWrap: 1.5,
  fireboxFraming: 8,
  installMantel: 10,
  cofferLayout: 6,
  cofferInstallPerFt: 0.27,
  cofferCrownPerCoffer: 3.5,
  cofferPrepPerCoffer: 0.67,
  soffitPanel: 1.5,
  basePiece: 0.25,
  archCut: 0.5,
  endPanel: 0.5,
  extendedStile: 0.25,
  woodTop: 1.5,
  woodTopPerSqFt: 0.15,
  moldingPerFt: 0.05,
  beadboardPerSqFt: 0.06,
  installPerBox: 1,
  pilaster: 2,
  installPilaster: 0.5,
  floatingShelf: 1.25,
  shelfFinishedEnd: 0.5,
  installFloatingShelf: 0.75,
  installDoor: 1.5,
  hangSlab: 1,
  installTall: 0.5,
  installDay: 1,
  moldingInstallPerFt: 0.15,
  pullInstall: 0.15,
  fingerPull: 0.3,
  seamBatten: 0.5,
  topEdge: 0.5,
  kickBase: 0.4,
};

export type Workload = 'full' | 'normal' | 'light';

export interface QuoteExtra {
  id: string; label: string; hours: number; amount: number; /** Offered as part of this named option. */ option?: string;
  /**
   * Interior work priced by quantity (crown, casing, wainscoting, doors): which kind it is, how much,
   * and the hours and material cost for each unit. Its hours and materials are priced like the
   * cabinets' (your multiplier, or bill rate plus markup); `amount` is added on top as a flat sum.
   */
  kind?: string;
  qty?: number;
  unit?: InteriorUnit;
  hoursPer?: number;
  matPer?: number;
  /** What the customer reads for it on the proposal; unset = the kind's wording. */
  scope?: string;
}

export type InteriorUnit = 'LF' | 'SF' | 'ea' | 'side' | 'window' | 'door' | 'hr' | 'lot';
export interface InteriorPreset { key: string; label: string; unit: InteriorUnit; hoursPer: number; matPer: number; scope: string; /** How the quantity can be filled in from the room. */ from?: 'perimeter' | 'doorSides' | 'windows' | 'doors' }

/**
 * Interior work outside the cabinetry, ready to add to a quote. The hours and material costs are
 * starting points for finish carpentry (install only, painting by others); set your own on the Quote
 * tab and they're kept as your rates for every job.
 */
export const interiorPresets: InteriorPreset[] = [
  { key: 'crown', label: 'Crown moulding', unit: 'LF', hoursPer: 0.12, matPer: 4, from: 'perimeter', scope: 'Crown moulding installed around the room: inside corners coped, outside corners mitered, nail holes filled and ready for paint' },
  { key: 'base', label: 'Baseboard', unit: 'LF', hoursPer: 0.08, matPer: 3, from: 'perimeter', scope: 'Baseboard installed: inside corners coped, outside corners mitered, ready for paint' },
  { key: 'chair', label: 'Chair rail', unit: 'LF', hoursPer: 0.06, matPer: 2.5, from: 'perimeter', scope: 'Chair rail installed, ready for paint' },
  { key: 'wainscotPanel', label: 'Wainscoting, frame and panel', unit: 'LF', hoursPer: 0.75, matPer: 16, from: 'perimeter', scope: 'Frame-and-panel wainscoting with a cap and base, laid out to the room, ready for paint' },
  { key: 'wainscotBead', label: 'Wainscoting, beadboard', unit: 'LF', hoursPer: 0.35, matPer: 9, from: 'perimeter', scope: 'Beadboard wainscoting with a cap and base, ready for paint' },
  { key: 'boardBatten', label: 'Board and batten', unit: 'LF', hoursPer: 0.4, matPer: 7, from: 'perimeter', scope: 'Board and batten wall treatment, ready for paint' },
  { key: 'doorCasing', label: 'Door casing, install', unit: 'side', hoursPer: 1, matPer: 30, from: 'doorSides', scope: 'Door casing installed (each side of the opening counted), mitered and ready for paint' },
  { key: 'doorCasingReplace', label: 'Door casing, remove and replace', unit: 'side', hoursPer: 1.5, matPer: 30, from: 'doorSides', scope: 'Existing door casing removed and new casing installed (each side of the opening counted), ready for paint' },
  { key: 'windowTrim', label: 'Window trim, install', unit: 'window', hoursPer: 2.5, matPer: 55, from: 'windows', scope: 'Window trim installed: stool, apron and casing, ready for paint' },
  { key: 'windowTrimReplace', label: 'Window trim, remove and replace', unit: 'window', hoursPer: 3, matPer: 55, from: 'windows', scope: 'Existing window trim removed and new stool, apron and casing installed, ready for paint' },
  { key: 'doorPrehung', label: 'Interior door, prehung, install', unit: 'door', hoursPer: 2.5, matPer: 0, from: 'doors', scope: 'Prehung interior door installed: set plumb and level, shimmed and fastened, hardware installed' },
  { key: 'doorSlab', label: 'Interior door, new slab in the existing jamb', unit: 'door', hoursPer: 3, matPer: 0, from: 'doors', scope: 'New door slab fit to the existing jamb: trimmed to size, hinges mortised, bored for the lockset and hung' },
  { key: 'doorHardware', label: 'Door hardware, install', unit: 'door', hoursPer: 0.5, matPer: 0, from: 'doors', scope: 'Door hardware installed' },
  { key: 'other', label: 'Other interior work', unit: 'hr', hoursPer: 1, matPer: 0, scope: '' },
];
export const interiorUnits: Record<InteriorUnit, string> = { LF: 'LF', SF: 'sq ft', ea: 'each', side: 'sides', window: 'windows', door: 'doors', hr: 'hours', lot: 'lot' };
/** Interior work is a quote extra with a quantity. */
export const isInterior = (e: QuoteExtra) => e.qty != null;
/** An extra's hours: by the unit for interior work. */
export const extraHours = (e: QuoteExtra) => (isInterior(e) ? (e.qty ?? 0) * (e.hoursPer ?? 0) : e.hours);
/** Material cost (before tax and markup) of interior work; plain extras have none apart from their flat amount. */
export const extraMaterials = (e: QuoteExtra) => (isInterior(e) ? (e.qty ?? 0) * (e.matPer ?? 0) : 0);
const qtyText = (v: number) => (Math.round(v * 100) / 100).toLocaleString('en-US');
/** How it reads on the agreement: its name and how much. */
export const extraLabel = (e: QuoteExtra) => (isInterior(e) && e.unit !== 'lot' && e.unit !== 'hr' && e.qty ? `${e.label} (${qtyText(e.qty)} ${e.qty === 1 && e.unit !== 'LF' ? interiorUnits[e.unit ?? 'ea'].replace(/s$/, '') : interiorUnits[e.unit ?? 'ea']})` : e.label);
/** What the customer reads for it in the scope. */
export const extraScope = (e: QuoteExtra) => {
  const words = e.scope?.trim() || interiorPresets.find((x) => x.key === e.kind)?.scope || e.label;
  return isInterior(e) && e.unit !== 'lot' && e.unit !== 'hr' && e.qty ? `${words} (${qtyText(e.qty)} ${interiorUnits[e.unit ?? 'ea']})` : words;
};
/** A new line of interior work, at your rates when you've set them. */
export function newInterior(key: string, q: QuoteSettings): QuoteExtra {
  const pr = interiorPresets.find((x) => x.key === key) ?? interiorPresets[interiorPresets.length - 1];
  const mine = q.interiorRates?.[pr.key];
  return { id: uid('extra'), label: pr.label, hours: 0, amount: 0, kind: pr.key, qty: 0, unit: pr.unit, hoursPer: mine?.hoursPer ?? pr.hoursPer, matPer: mine?.matPer ?? pr.matPer };
}

export interface QuoteSettings {
  laborCost: number;
  method: 'multiplier' | 'rate';
  multiplier: number;
  billRate: number;
  materialMarkup: number;
  workload: Workload;
  workloadAdj: Record<Workload, number>;
  /** On a job with more than one room: one agreement line per room for the cabinetry (the painter, extras and furniture keep their own lines). */
  linesByRoom?: boolean;
  /** Purchased parts not yet in the app's price lists. */
  /** Up or down from the fitted Eagle prices, for a price increase or a pricier species. 0.05 = 5%. */
  eagleAdjust: number;
  /** Floating shelf brackets: price of a pack (8 to a pack). */
  shelfBracketPack: number;
  /** Closet rod, per 8' length, and a pair of rod sockets. */
  closetRod8ft: number;
  /** Blum Aventos HK top lift system, per lift-up door. */
  liftKit?: number;
  rodSockets: number;
  /** Custom seat cushions from the upholsterer, per sq ft of seat (foam, fabric and labor). */
  cushionPerSqFt: number;
  /** Discount for paying by check or bank transfer (the listed price is the card price); unset = 3%, 0 = off. */
  checkDiscount?: number;
  /** With one price (no check discount), the ways to pay the proposal lists; unset = check and bank transfer, [] = say nothing. */
  payWays?: PayWay[];
  beadboardSheet: number;
  /** Coffered ceiling stock bought prepped from the millwork supplier, and blocking/fasteners, per ft of beam and perimeter. */
  cofferStockPerFt: number;
  cofferSundriesPerFt: number;
  /** Screws, glue, banding, abrasives and install sundries. */
  supplies: SupplyItem[];
  installPulls: boolean;
  painter: number;
  painterMarkup: number;
  /**
   * The electrician's price for their part of the job (line-voltage wiring, outlets, switches for the
   * lighting), and your markup on it: a line of its own on the agreement, passed through like the
   * painter's (no workload adjustment). Unset or 0 = the customer's own electrician.
   */
  electrician?: number;
  electricianMarkup?: number;
  /** What the electrician does, as the proposal says it; unset = Cabinet Studio's wording. */
  electricianScope?: string;
  /**
   * How the prefinishing line is priced: the painter's own quote (with your markup), an estimate
   * from the job's size, or a flat allowance. Unset = the painter's quote.
   */
  paintMode?: 'quote' | 'estimate' | 'allowance';
  /** The finisher's price rates for the estimate, where they differ from the shop's (paintCostRates). */
  paintCost?: Partial<PaintCostRates>;
  /**
   * A job whose proposal went out before the estimate worked from the finisher's price keeps the old
   * rates (charged straight to the customer) so its price doesn't move; true switches it to the new one.
   */
  paintRates2?: boolean;
  /** Case pieces' finish area without the old double count of the fronts, on a job that had already gone out. */
  caseFinish2?: boolean;
  /**
   * The version of each calculation that changed after jobs had been priced, kept with the job for its
   * whole life (CS-611): 1 = as priced before the change, 2 = the current calculation. Written once, when
   * the job is first opened (normalize, see calcOf), and changed only by the owner's control for it on the
   * Quote tab. Publishing, signing, production and change orders never change it.
   * - paint: the painter's estimate rates (PAINT_ESTIMATE_AT; paintRates2 was the opt-in)
   * - caseFinish: a case piece's finish area (CASE_FINISH_AT; caseFinish2 was the opt-in)
   * - furniture: exact furniture components (CS-601)
   * - ffWaste: face frame lumber waste, 15% (1) or 10% (2), owner 2026-12-23
   */
  calc?: Partial<Record<CalcKey, 1 | 2>>;
  /** Work high up (on the shop's own staging): extra install time, the staging and the floor protection under it. */
  height?: Partial<HeightSettings>;
  /** Estimate rates, as charged to the customer: each door, drawer front or end panel, and each sq ft of cabinet face. */
  paintPerFront?: number;
  paintPerSqFt?: number;
  /** Painting the inside of open sections (prefinished ply scuffed, primed and painted), per sq ft of opening. */
  paintPerInteriorSqFt?: number;
  paintAllowance?: number;
  /** Charged for each finish beyond the first (an accent color, a stained island on a painted job): masking, a second setup and cleanup. Unset = $250. */
  paintPerExtraColor?: number;
  /** Paint color samples (peel-and-stick, real paint) included free, and the price of each one after. Unset = 2 free, $15 each. */
  samplesFree?: number;
  samplePrice?: number;
  /** When the cabinets are painted: sprayed before install (prefinished), on site after install, or not in this contract. Unset = prefinished. */
  paintWhen?: 'prefinish' | 'site' | 'none';
  /** On stain grade: stained and clear coated (unset), or clear coat only to keep the wood's natural color. */
  stainCoat?: 'stain' | 'clear';
  /** The Finishing section on the proposal, one point per line; unset = Cabinet Studio's wording for the job. */
  finishingText?: string;
  /** The painting line's wording on the agreement; unset = by when it's done. */
  paintLabel?: string;
  /**
   * Your own wording and price for any line on the agreement, by line key: a group ('cabinets',
   * 'ceiling'…), an extra ('extra:<id>') or 'painting'. A price set here is what the line shows,
   * in place of its hours and materials (or the painting quote, estimate or allowance).
   */
  lineLabels?: Record<string, string>;
  linePrices?: Record<string, number>;
  /**
   * What the design priced each of those lines at when you set its price. Changes to the design after
   * that move your price by the same amount (add a drawer, your price goes up by what the drawer adds),
   * so the price you sent stays the starting point. A line with none keeps your price as it is.
   */
  lineBase?: Record<string, number>;
  /** Scope of work: your wording for a cabinet's line (by cabinet id, '' hides it), and lines of your own. */
  scopeText?: Record<string, string>;
  scopeExtra?: string[];
  /** The ballpark rate card ($/LF by kind, low/typical/high), when it's been changed from the meeting calculator's. */
  rateCard?: Partial<import('./ballpark').RateCard>;
  /** The payment schedule: payments before the final one (the final takes what's left). Unset = 30% deposit, balance on completion. */
  payments?: import('./schedule').PaymentStep[];
  /**
   * The schedule follows what's built (when no payments are set by hand): built-ins 30% deposit, then
   * 50% at installation and 20% after site painting (site finished, over $10,000), or the balance at
   * completion (site finished, smaller) or at installation (prefinished); furniture 50% deposit, the
   * balance on delivery. New jobs start with it; a job saved without it keeps the plain schedule.
   */
  autoSchedule?: boolean;
  finalPaymentLabel?: string;
  extras: QuoteExtra[];
  /** Your own hours and material cost per unit for each kind of interior work (by preset key). */
  interiorRates?: Record<string, { hoursPer: number; matPer: number }>;
  /** Hours you set yourself for a labor line, by lineKey: used in place of the estimate. */
  hourOverrides?: Record<string, number>;
  /** Cost you set yourself for a material line, by lineKey. */
  costOverrides?: Record<string, number>;
  /** Material lines left out of the price on purpose, by lineKey, with the reason. */
  excludedLines?: Record<string, string>;
  /** Material lines the customer supplies (CS-613), by lineKey, with a note: $0, and not counted as missing. */
  customerSupplied?: Record<string, string>;
  /** Material lines that genuinely cost nothing (offcuts on hand, a supplier's free part), by lineKey, with the reason (CS-613). */
  noCostLines?: Record<string, string>;
  /** Your final call, added to the calculated price. */
  adjustment: number;
  roundTo: number;
  standards: LaborStandards;
}

export const defaultQuote: QuoteSettings = {
  laborCost: 65,
  method: 'multiplier',
  multiplier: 1.85,
  billRate: 110,
  materialMarkup: 0.25,
  workload: 'normal',
  workloadAdj: { full: 0.08, normal: 0, light: -0.06 },
  eagleAdjust: 0,
  shelfBracketPack: 16.16,
  // Everbilt 8' 1-5/16" chrome heavy-duty pole and its sockets (pair) at Home Depot, Nov 2026; change under Quote → Prices
  closetRod8ft: 27.98,
  rodSockets: 8.98,
  cushionPerSqFt: 0,
  beadboardSheet: 0,
  cofferStockPerFt: 16,
  cofferSundriesPerFt: 4.4,
  supplies: defaultSupplies,
  installPulls: true,
  painter: 0,
  painterMarkup: 0,
  extras: [],
  adjustment: 0,
  roundTo: 10,
  standards: defaultStandards,
};

export const quoteOf = (p: Project): QuoteSettings => {
  const q = { ...defaultQuote, ...p.quote };
  return { ...q, standards: { ...defaultStandards, ...p.quote?.standards }, workloadAdj: { ...defaultQuote.workloadAdj, ...p.quote?.workloadAdj } };
};

export type Group = 'cabinets' | 'tops' | 'paneling' | 'room' | 'ceiling' | 'furniture';

/** The painting line's wording on the agreement: yours, or by when it's done. */
/** Each piece of furniture's share of the furniture price, by what it takes to build (hours at your labor cost plus materials). */
export function furnitureShares(p: Project): { key: string; id: string; share: number }[] {
  const pieces = furnitureOf(p);
  const rate = quoteOf(p).laborCost || 65;
  const w = pieces.map((t) => { const e = tableEstimate(t, p); return e.hours.reduce((a, h) => a + h.hours, 0) * rate + e.materials.reduce((a, m) => a + m.cost, 0); });
  const W = w.reduce((a, b) => a + b, 0);
  return pieces.map((t, i) => ({ key: `furniture:${t.id}`, id: t.id, share: W > 0 ? w[i] / W : 1 / pieces.length }));
}

export type PayWay = 'check' | 'bank';

export type AgreementLine = { key: string; label: string; price: number };

/** A signed or sold job keeps the line arithmetic it was signed with. */
const signedLines = (p: Project) => !!p.contract || !!p.portal?.status?.signed || (!!p.dropbox?.stage && p.dropbox.stage !== 'quote');
/** Line prices you set, worked the newer way (only that line and the total change). */
const setLines = (p: Project) => !signedLines(p) && Object.values(p.quote?.linePrices ?? {}).some((v) => v != null);
const withoutLinePrices = (p: Project): Project => ({ ...p, quote: { ...quoteOf(p), linePrices: undefined } });
/** The price you set for a line; an older price for all the furniture is shared over its pieces by their calculated prices. */
function lineSet(q: QuoteSettings, key: string, lines: AgreementLine[]): number | undefined {
  const v = q.linePrices?.[key];
  if (v != null) {
    // Your price, moved by whatever the design change since adds or takes away
    const was = q.lineBase?.[key], now = lines.find((l) => l.key === key)?.price;
    return was != null && now != null ? v + (now - was) : v;
  }
  const all = q.linePrices?.furniture;
  if (all == null || !key.startsWith('furniture:')) return undefined;
  const pieces = lines.filter((l) => l.key.startsWith('furniture:'));
  const sum = pieces.reduce((t, l) => t + l.price, 0) || 1;
  return (all * (lines.find((l) => l.key === key)?.price ?? 0)) / sum;
}

/** The agreement's lines, adding up to the total. A line price you set changes that line and the total, and leaves the others as they were. */
export function agreementLines(p: Project): AgreementLine[] {
  const q = quoteOf(p);
  if (!setLines(p)) return spreadLines(p, priceQuote(p)).lines;
  const bp = withoutLinePrices(p);
  const base = spreadLines(bp, priceQuote(bp)).lines;
  return base.map((l) => { const v = lineSet(q, l.key, base); return v != null ? { ...l, price: Math.round(v) } : l; });
}

/** What the design alone prices each agreement line at now (no prices of yours), by line key. */
export function calculatedLines(p: Project): Record<string, number> {
  const bp = withoutLinePrices(p);
  return Object.fromEntries(spreadLines(bp, priceQuote(bp)).lines.map((l) => [l.key, l.price]));
}

/** Workload, adjustment and rounding spread over the lines so they add up to the total (lines with a price you set keep it, on signed jobs). */
function spreadLines(p: Project, r: QuoteResult): { lines: AgreementLine[]; total: number } {
  const q = quoteOf(p);
  const adj = 1 + q.workloadAdj[q.workload];
  const named = (key: string, label: string) => q.lineLabels?.[key]?.trim() || label;
  const work = r.groups.filter((g) => g.group !== 'furniture');
  const byRoom = q.linesByRoom ? roomLines(p, work.reduce((t, g) => t + g.price, 0) * adj, named) : null;
  const lines = [
    ...(byRoom ?? work.map((g) => ({ key: g.group, label: named(g.group, groupLabel[g.group]), price: g.price * adj }))),
    ...r.groups.filter((g) => g.group === 'furniture').flatMap((g) => furnitureLines(p, g.price * adj, named)),
    ...r.extras.map((e) => ({ key: `extra:${e.id}`, label: named(`extra:${e.id}`, e.label), price: e.price * adj })),
    ...(r.painter ? [{ key: 'painting', label: paintLineLabel(q), price: r.painter }] : []),
    ...(r.electrician ? [{ key: 'electrical', label: electricianLabel(q), price: r.electrician }] : []),
  ];
  const fixed = (l: { key: string }) => q.linePrices?.[l.key] != null;
  const free = lines.filter((l) => !fixed(l));
  const pool = free.length ? free : lines;
  const fixedTotal = free.length ? lines.filter(fixed).reduce((t, l) => t + l.price, 0) : 0;
  const sum = pool.reduce((t, l) => t + l.price, 0) || 1;
  const target = r.total - fixedTotal;
  const rounded = lines.map((l) => (free.length && fixed(l) ? { ...l, price: Math.round(l.price) } : { ...l, price: Math.round(((l.price / sum) * target) / 10) * 10 }));
  const first = rounded.find((l) => !free.length || !fixed(l));
  if (first) first.price += r.total - rounded.reduce((t, l) => t + l.price, 0);
  return { lines: rounded, total: r.total };
}

/** The cabinetry split into a line per room, each room's share by what its own work prices at; null for a one-room job. */
function roomLines(p: Project, price: number, named: (key: string, label: string) => string): AgreementLine[] | null {
  const rooms = jobRooms(p);
  if (rooms.length < 2) return null;
  const w = rooms.map((rm) => {
    const one = withoutLinePrices(rm.project);
    return priceQuote({ ...one, quote: { ...quoteOf(one), linesByRoom: false } }).groups.filter((g) => g.group !== 'furniture').reduce((t, g) => t + g.price, 0);
  });
  const W = w.reduce((a, b) => a + b, 0) || rooms.length;
  return rooms.map((rm, i) => ({ key: `room:${rm.id}`, label: named(`room:${rm.id}`, rm.name), price: (price * (W === rooms.length && !w[i] ? 1 : w[i])) / W }));
}

/** Each piece of furniture on its own line, its share of the furniture price by what it takes to build. A name typed for the old single furniture line stays on the first piece. */
function furnitureLines(p: Project, price: number, named: (key: string, label: string) => string): AgreementLine[] {
  const pieces = furnitureOf(p);
  if (pieces.length <= 1) return [{ key: 'furniture', label: named('furniture', pieces[0]?.name || groupLabel.furniture), price }];
  const set = quoteOf(p).linePrices ?? {};
  const shares = furnitureShares(p);
  const fixed = set.furniture == null ? shares.filter((x) => set[x.key] != null) : [];
  const rest = price - fixed.reduce((t, x) => t + set[x.key], 0);
  const freeW = shares.filter((x) => !fixed.includes(x)).reduce((t, x) => t + x.share, 0) || 1;
  return pieces.map((t, i) => {
    const x = shares[i];
    return { key: x.key, label: named(x.key, i === 0 ? named('furniture', t.name) : t.name), price: fixed.includes(x) ? set[x.key] : (rest * x.share) / freeW };
  });
}

/** The electrician's line on the agreement. */
export const electricianLabel = (q: QuoteSettings) => q.lineLabels?.electrical?.trim() || 'Electrical (licensed electrician)';
/** What the electrician does, as the proposal says it. */
export const electricianScopeOf = (q: QuoteSettings) => q.electricianScope?.trim() || 'Line-voltage wiring, outlets and switches for the lighting, by our licensed electrician, with the permit and inspection';
export const paintLineLabel = (q: QuoteSettings) => q.lineLabels?.painting?.trim() || q.paintLabel?.trim() || (q.paintWhen === 'site' ? 'Site finishing (painting)' : 'Cabinet prefinishing');

export interface ScopeItem { key: string; text: string; /** What Cabinet Studio wrote, when you've changed it. */ auto?: string; custom?: boolean }

/** The scope of work, line by line: each cabinet, tables, the ceiling, and lines of your own, with your wording where you've changed it. Hidden lines are left out. */
export function scopeItems(p: Project, withHidden = false): ScopeItem[] {
  const q = quoteOf(p);
  const rooms = jobRooms(p);
  const multi = rooms.length > 1;
  const auto = [
    ...rooms.flatMap((r, i) => [
      ...r.project.cabinets.map((c) => ({ key: c.id, text: multi ? `${r.name}, ${scopeLine(c, r.project)}` : scopeLine(c, r.project) })),
      ...(cofferScope(r.project) ? [{ key: i ? `ceiling:${r.id}` : 'ceiling', text: multi ? `${r.name}: ${cofferScope(r.project)!}` : cofferScope(r.project)! }] : []),
    ]),
    ...furnitureOf(p).map((t) => ({ key: `table:${t.id}`, text: tableScope(t) })),
    ...bedsOf(p).map((b) => ({ key: `bed:${b.id}`, text: bedScope(b) })),
    ...casesOf(p).map((c) => ({ key: `case:${c.id}`, text: caseScope(c) })),
  ];
  const out: ScopeItem[] = auto.map((a) => {
    const mine = q.scopeText?.[a.key];
    return mine == null ? a : { key: a.key, text: mine, auto: a.text };
  });
  (q.scopeExtra ?? []).forEach((t, i) => out.push({ key: `custom:${i}`, text: t, custom: true }));
  return withHidden ? out : out.filter((x) => x.text.trim());
}

const andList = (xs: string[]) => (xs.length < 3 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/**
 * The scope lines as the full proposal lists them. With "list identical cabinets once" on, cabinets
 * whose lines read the same apart from their names become one line: "B1, B2 and B3 (3 alike): …".
 */
export function proposalScope(p: Project): string[] {
  const items = scopeItems(p);
  if (!p.proposalCombine) return items.map((x) => x.text);
  const cabIds = new Set(jobRooms(p).flatMap((r) => r.project.cabinets.map((c) => c.id)));
  const groups = new Map<string, { names: string[]; at: number }>();
  const out: (string | { body: string })[] = [];
  for (const it of items) {
    const m = cabIds.has(it.key) ? /^([^:]{1,24}):\s*(.*)$/s.exec(it.text) : null;
    if (!m) { out.push(it.text); continue; }
    const g = groups.get(m[2]);
    if (g) g.names.push(m[1].trim());
    else { groups.set(m[2], { names: [m[1].trim()], at: out.length }); out.push({ body: m[2] }); }
  }
  return out.map((x) => {
    if (typeof x === 'string') return x;
    const g = groups.get(x.body)!;
    return g.names.length > 1 ? `${andList(g.names)} (${g.names.length} alike): ${x.body}` : `${g.names[0]}: ${x.body}`;
  });
}

/** What painting comes to before any price you set yourself: the painter's quote with markup, the estimate or the allowance. */
export function paintCalculated(p: Project, q: QuoteSettings): number {
  if (q.paintWhen === 'none') return 0;
  const mode = paintModeOf(p, q);
  const base = mode === 'estimate' ? paintEstimate(p, q).amount : mode === 'allowance' ? q.paintAllowance ?? 0 : q.painter * (1 + q.painterMarkup);
  return base + extraFinishes(p).length * (q.paintPerExtraColor ?? 250);
}

/**
 * Finishes on the job beyond the first: each accent paint color, and stain grade cabinets on a
 * painted job (or painted ones on a stain-grade job). Each is a separate setup for the finisher.
 */
export function extraFinishes(p: Project): string[] {
  const seen = new Map<string, string>();
  for (const c of jobRooms(p).flatMap((r) => r.project.cabinets)) {
    if (c.kind === 'shelf' || c.kind === 'mantel' || c.kind === 'pilaster') continue;
    const s = eff(c, p.settings);
    const key = s.finish === 'stain' ? `stain:${s.woodSpecies}` : c.paint ? `paint:${c.paint.named?.code ?? c.paint.hex}` : 'job';
    if (!seen.has(key)) seen.set(key, s.finish === 'stain' ? `stain grade ${s.woodSpecies.toLowerCase()}` : c.paint?.named ? `${c.paint.named.name} ${c.paint.named.code}` : c.paint ? 'an accent color' : 'the job color');
  }
  // The job's own finish is the first; anything else is extra
  const job = p.settings.finish === 'stain' ? `stain:${p.settings.woodSpecies}` : 'job';
  return [...seen].filter(([k]) => k !== job).map(([, v]) => v);
}
export const groupLabel: Record<Group, string> = { cabinets: 'Cabinets', tops: 'Solid wood tops & seats', paneling: 'Wall paneling', room: 'Room trim', ceiling: 'Coffered ceiling', furniture: 'Furniture' };
const moldGroup = (kinds: MoldKind[]): Group => (kinds.includes('cap') ? 'paneling' : kinds.every((k) => ceilingKinds.includes(k)) ? 'ceiling' : kinds.every((k) => roomKinds.includes(k)) ? 'room' : 'cabinets');

export interface HourLine { group: Group; label: string; qty: number; each: number; hours: number; install?: boolean; /** The estimate, when you've set the hours yourself. */ estimated?: number }
/**
 * Where a line's price stands: verified (a supplier's list or quote, or a price you entered), estimate
 * (worked out from fitted rates or allowances), excluded (left out on purpose, with the reason in
 * `excluded`) or missing (no price; counted as $0 until one is entered).
 */
export type PriceStatus = 'verified' | 'estimate' | 'excluded' | 'missing' | 'customer' | 'no cost';
export interface MaterialLine { group: Group; label: string; cost: number; detail: string; missing?: string; /** The estimate, when you've set the cost yourself. */ estimated?: number; status?: PriceStatus; /** Why it's left out of the price. */ excluded?: string; /** The customer supplies it (the note). */ customer?: string; /** It genuinely costs nothing (the reason). */ noCost?: string }

/** A line's price status: missing wins, then left out, supplied by the customer or no cost, then what the line says, then a price you set, else an estimate. */
export const priceStatus = (m: MaterialLine): PriceStatus => (m.missing ? 'missing' : m.excluded ? 'excluded' : m.customer ? 'customer' : m.noCost ? 'no cost' : m.estimated != null ? 'verified' : m.status ?? 'estimate');

/** A cost's status in the reconciliation and the ledger (CS-613): what it is, and whether the cost is complete. */
export type CostStatus = 'known' | 'estimate' | 'allowance' | 'customer' | 'excluded' | 'noCost' | 'partial' | 'unknown';
/** A material line's cost status. A $0 line with no reason is unknown, never free; a missing price with some cost is partly priced. */
export function costStatusOf(m: MaterialLine): { status: CostStatus; note?: string } {
  const st = priceStatus(m);
  if (st === 'missing') return m.cost > 0 ? { status: 'partial', note: m.missing } : { status: 'unknown', note: m.missing };
  if (st === 'excluded') return { status: 'excluded', note: m.excluded };
  if (st === 'customer') return { status: 'customer', note: m.customer };
  if (st === 'no cost') return { status: 'noCost', note: m.noCost };
  if (!(m.cost > 0)) return { status: 'unknown', note: '$0 with no price, and no reason given (not customer-supplied, left out or free)' };
  if (/allowance/i.test(`${m.label} ${m.detail}`)) return { status: 'allowance', note: m.detail };
  return { status: st === 'verified' ? 'known' : 'estimate' };
}
/** What makes a job's estimated cost incomplete: material lines without a price (or only part of one), a finisher with no price. */
export function unpricedItems(p: Project, r: QuoteResult = priceQuote(p)): string[] {
  const q = quoteOf(p);
  const out = r.materials.filter((m) => ['unknown', 'partial'].includes(costStatusOf(m).status)).map((m) => m.label);
  if (q.paintWhen !== 'none' && r.painter > 0 && !(painterCost(p, q, r.painter) > 0)) out.push('Finisher (no price)');
  if (r.electrician > 0 && !((q.electrician ?? 0) > 0)) out.push('Electrician (no cost entered)');
  return out;
}

/** Sheet goods for one material: priced only when every sheet is, so one unpriced stock size isn't hidden by the rest. */
function sheetLine(m: { material: string; sheets: { stock: { price: number } }[] }, detail: string): MaterialLine {
  const cost = m.sheets.reduce((t, sh) => t + sh.stock.price, 0);
  const unpriced = m.sheets.filter((sh) => !(sh.stock.price > 0)).length;
  const missing = !unpriced ? undefined : cost ? `${unpriced} of the ${m.sheets.length} sheets have no price: enter it in Shop › Cut lists` : 'Enter a price per sheet in Shop › Cut lists';
  return { group: 'cabinets', label: `${m.material} sheets`, cost, detail, missing, status: 'verified' };
}

/**
 * Three of your past built-in quotes put prefinishing at about $150 a door or drawer front plus
 * $40 a sq ft of cabinet face, primed and sprayed both sides by the painter: the high end of what
 * Massachusetts cabinet painters charge ($90 to $175 a door).
 */
export const paintRates = { perFront: 150, perSqFt: 40, perInteriorSqFt: 30 };

/**
 * What the finisher charges, fitted to her quotes on four jobs (Nov 2026): Fine dining room $1,400
 * (12 fronts, 24 sq ft of face), Crossen $4,000, Weisberg $3,985 with the table and bench, Pope
 * $5,600 with the room's walls and trim. A setup charge, each front both sides, the cabinet face (the
 * first 40 sq ft at the full rate, the rest cheaper: big runs spray faster) and painted open interiors.
 * The customer's price adds the job's painter markup.
 */
export const paintCostRates = { setup: 200, perFront: 40, perSqFt: 30, firstSqFt: 40, perSqFtAfter: 18, perInteriorSqFt: 38, perTableSqFt: 35 };
export type PaintCostRates = typeof paintCostRates;
export const paintCostOf = (q: QuoteSettings): PaintCostRates => ({ ...paintCostRates, ...q.paintCost });

/**
 * A job already priced before the estimate worked from the finisher's price keeps the rates it went
 * out with: a proposal published or signed on the portal, a signed contract, or a job moved on from To
 * quote (sold, in progress, done).
 */
export const legacyPaint = (p: Project): boolean => calcOf(p, 'paint') === 1;

/** When the painting estimate from the finisher's price came in (Nov 18, 2026). */
export const PAINT_ESTIMATE_AT = Date.UTC(2026, 10, 18, 1, 51);

/**
 * A job whose price went out before a pricing change, so it keeps the price it went out with: signed on
 * the portal, under a signed contract, moved on from To quote (sold, in progress, done), or published
 * before the change. A proposal first published after it is priced the new way, and stays so through
 * every update (only what was out before the change is held).
 */
export function pricedBefore(p: Project, at: number): boolean {
  const st = p.portal?.status;
  return !!st?.signed || !!p.contract || (!!p.dropbox?.stage && p.dropbox.stage !== 'quote')
    || (!!st && (st.publishedAt ?? 0) > 0 && (st.publishedAt ?? 0) < at);
}

/** The job's price has gone to the client in some form: a proposal published, signed, under a contract, or moved on from To quote. */
export function priceWentOut(p: Project): boolean {
  const st = p.portal?.status;
  return !!st?.signed || !!p.contract || (!!p.dropbox?.stage && p.dropbox.stage !== 'quote') || (st?.publishedAt ?? 0) > 0;
}

/**
 * The furniture calculation the job is priced with (CS-611). Kept on the job (quote.furnitureCalc) once set.
 * Until then: a job whose price had already gone out was priced before exact components existed (nothing
 * else could have priced it), so it keeps that calculation (1); any other job is priced with exact
 * components (2). normalize() writes this onto the job when it's opened, so it doesn't change afterwards:
 * not when the proposal is published, signed, moved into production, or changed by a change order.
 */
export type CalcKey = 'paint' | 'caseFinish' | 'furniture' | 'caseMaterials' | 'tableMaterials' | 'ffWaste';
export const CASE_FINISH_AT = Date.UTC(2026, 10, 22, 1, 15);
/**
 * How a job with no version written yet is read, the first time it's opened. paint and caseFinish keep
 * the rule they had (so a job reads as it did); furniture: a job whose price had already gone out was
 * priced before exact components existed. Once written, the version is what counts.
 */
const firstRead: Record<CalcKey, (p: Project) => 1 | 2> = {
  paint: (p) => (p.quote?.paintRates2 ? 2 : pricedBefore(p, PAINT_ESTIMATE_AT) ? 1 : 2),
  caseFinish: (p) => (p.quote?.caseFinish2 ? 2 : pricedBefore(p, CASE_FINISH_AT) ? 1 : 2),
  furniture: (p) => (priceWentOut(p) ? 1 : 2),
  // CS-631 (6.6b closeout): the corrected case-piece materials (each manufactured component once) are version 2,
  // proposed for new estimates; until the owner approves changing the default, every job reads as 1 (as today)
  caseMaterials: () => 1,
  // CS-633: a table's lumber from all its engineering components (stretchers, shelves, slats, feet) is version 2, proposed; every job reads 1
  tableMaterials: () => 1,
  // Owner, 2026-12-23: face frame lumber waste 10% (was 15%); a job whose price had already gone out keeps 15%
  ffWaste: (p) => (priceWentOut(p) ? 1 : 2),
};
export const calcOf = (p: Project, k: CalcKey): 1 | 2 => p.quote?.calc?.[k] ?? firstRead[k](p);
/** The job with every calculation version written onto it (those already written are kept). */
export function stampCalc(p: Project): Project {
  const keys: CalcKey[] = ['paint', 'caseFinish', 'furniture', 'ffWaste'];
  if (keys.every((k) => p.quote?.calc?.[k])) return p;
  return { ...p, quote: { ...p.quote, calc: Object.fromEntries(keys.map((k) => [k, calcOf(p, k)])) as Record<CalcKey, 1 | 2> } };
}
/** The owner moves the job to the current calculation(s): kept from then on. */
export const toCurrentCalc = (p: Project, ...keys: CalcKey[]): Project => ({ ...p, quote: { ...p.quote, calc: { ...p.quote?.calc, ...Object.fromEntries(keys.map((k) => [k, 2])) } } });
export const furnitureCalcFor = (p: Project): 1 | 2 => calcOf(p, 'furniture');
/** Priced with components grouped at the largest one's size, as before CS-601: only an estimate of such a job's selling price uses it. */
export const furnitureComponentsPriced = (p: Project): boolean => calcOf(p, 'furniture') === 1;

/** How painting is priced: as set, or the estimate on a job with no painter's number yet (a sent job keeps the painter's quote). */
export const paintModeOf = (p: Project, q: QuoteSettings): 'quote' | 'estimate' | 'allowance' => q.paintMode ?? (legacyPaint(p) || q.painter > 0 ? 'quote' : 'estimate');

/** What the finisher costs you, for the job's cost: her quote, the estimate of it, or the line less your markup. */
export function painterCost(p: Project, q: QuoteSettings, line: number): number {
  if (q.paintWhen === 'none') return 0;
  const mode = paintModeOf(p, q);
  if (mode === 'quote') return q.painter;
  if (mode === 'estimate' && !legacyPaint(p)) return paintEstimate(p, q).cost;
  return line / (1 + q.painterMarkup);
}

function paintMeasure(p: Project, only?: (c: Cabinet) => boolean): { fronts: number; sqft: number; interior: number } {
  const rooms = jobRooms(p);
  if (rooms.length > 1) {
    const each = rooms.map((r) => paintMeasure(r.project, only));
    const sum = (k: 'fronts' | 'sqft' | 'interior') => each.reduce((t, e) => t + e[k], 0);
    return { fronts: sum('fronts'), sqft: sum('sqft'), interior: sum('interior') };
  }
  let fronts = 0, sqft = 0, interior = 0;
  for (const c of p.cabinets) {
    if (c.kind === 'shelf' || (only && !only(c))) continue;
    const parts = buildParts(c, p.settings, resolveEnds(p.room, p.cabinets, c));
    fronts += parts.filter((x) => x.role === 'door' || x.role === 'drawerFront' || x.role === 'endPanel').length;
    sqft += (c.width * c.height) / 144 * (c.island && c.islandSides === 2 ? 2 : 1);
    // Painted open sections: priced by the opening's face area (sides, back and shelves inside it)
    if (c.build?.interior && c.build.interior !== 'prefinished') interior += openSpans(c, eff(c, p.settings)).reduce((t, o) => t + (c.width * (o.y1 - o.y0)) / 144, 0);
  }
  return { fronts, sqft, interior };
}

/** The painting estimate from the job's size: fronts (doors, drawer fronts, end panels) and cabinet face. */
export function paintEstimate(p: Project, q: QuoteSettings): { fronts: number; sqft: number; interior: number; amount: number; cost: number; legacy: boolean } {
  const { fronts, sqft, interior } = paintMeasure(p);
  // Sent before the new estimate: the old rates, charged straight to the customer
  if (legacyPaint(p)) {
    const perFront = q.paintPerFront ?? paintRates.perFront, perSqFt = q.paintPerSqFt ?? paintRates.perSqFt, perInterior = q.paintPerInteriorSqFt ?? paintRates.perInteriorSqFt;
    const amount = fronts * perFront + sqft * perSqFt + interior * perInterior;
    return { fronts, sqft, interior, amount, cost: amount, legacy: true };
  }
  const r = paintCostOf(q);
  let cost = fronts + sqft + interior > 0
    ? r.setup + fronts * r.perFront + Math.min(sqft, r.firstSqFt) * r.perSqFt + Math.max(0, sqft - r.firstSqFt) * r.perSqFtAfter + interior * r.perInteriorSqFt
    : 0;
  // Painting the high work from the staging takes longer too, by the same share as the install
  const hs = heightOf(q);
  if (cost && highWork(p, q).applies) {
    const hi = paintMeasure(p, (c) => c.elevation + c.height > hs.above + 1e-6);
    cost += hs.extra * (hi.fronts * r.perFront + hi.sqft * r.perSqFtAfter + hi.interior * r.perInteriorSqFt);
  }
  return { fronts, sqft, interior, cost, amount: cost * (1 + q.painterMarkup), legacy: false };
}

/**
 * Work at height: anything topping out over 10' goes up from staging. Its install takes longer
 * (climbing up and down, moving the staging), the staging is brought, set up, moved along the run and
 * taken down, and the floor under it is protected: a padded, self-adhering waterproof roll with
 * Masonite on top, laid and cleaned up after. The staging is the shop's own and stays through painting,
 * so the painter works from it too.
 */
export interface HeightSettings {
  /** Cabinets whose top is above this count as high work (inches off the floor). */
  above: number;
  /** How much longer their install takes: 0.4 = 40% longer. */
  extra: number;
  /** Bringing the staging, setting it up and taking it down, once a job (hours). */
  setupHours: number;
  /** Each move along the run (hours), one per length of staging. */
  moveHours: number;
  /** How much wall one setup of the staging covers (inches). */
  stagingRun: number;
  /** Floor protection runs this far out past the cabinets' fronts (inches). */
  protectOut: number;
  /** Laying the protection and cleaning it up after, per sq ft (hours). */
  protectHoursPerSqFt: number;
  /** The padded self-adhering roll, per sq ft, and Masonite, per 4×8 sheet: your prices. */
  protectPerSqFt: number;
  masonite: number;
  /** Toward the staging the shop owns, charged on each job that uses it. */
  stagingCharge: number;
  /** Turn it off for this job; or on, for a job already sent (which otherwise keeps its price). */
  off?: boolean;
  on?: boolean;
}
export const defaultHeight: HeightSettings = { above: 120, extra: 0.4, setupHours: 4, moveHours: 0.5, stagingRun: 72, protectOut: 48, protectHoursPerSqFt: 0.02, protectPerSqFt: 0, masonite: 0, stagingCharge: 0 };
/** The shop's own prices and hours for work at height, the same on every job (set from the shop's shared settings). */
let shopHeight: Partial<HeightSettings> = {};
export function setShopHeight(h: Partial<HeightSettings> | null | undefined) { shopHeight = h ?? {}; }
export const heightOf = (q: QuoteSettings): HeightSettings => ({ ...defaultHeight, ...shopHeight, ...q.height });

/** The high work on a job: which cabinets, how long a run of wall the staging covers, and the floor area to protect. */
export function highWork(p: Project, q: QuoteSettings): { cabs: Cabinet[]; run: number; moves: number; sqft: number; sheets: number; installHours: number; applies: boolean } {
  const h = heightOf(q);
  const applies = !h.off && (!legacyPaint(p) || !!h.on);
  const cabs: Cabinet[] = [];
  let run = 0, moves = 0, area = 0, installHours = 0;
  for (const r of jobRooms(p)) {
    const rp = r.project;
    const high = rp.cabinets.filter((c) => c.elevation + c.height > h.above + 1e-6);
    cabs.push(...high);
    const st = q.standards;
    for (const c of high) {
      const stain = eff(c, rp.settings).finish === 'stain';
      installHours += (st.installPerBox + (c.kind === 'tall' ? st.installTall : 0)) * (stain ? st.stainInstall ?? 1.25 : 1);
    }
    // Each wall's stretch of high work, overlapping cabinets joined
    for (const w of [...new Set(high.map((c) => c.wall))]) {
      const spans = high.filter((c) => c.wall === w).map((c) => [c.offset, c.offset + c.width, (c.wallInset ?? 0) + c.depth] as const).sort((a, b) => a[0] - b[0]);
      let cur: [number, number, number] | null = null;
      const done = (s2: [number, number, number]) => { const len = s2[1] - s2[0]; run += len; moves += Math.max(0, Math.ceil(len / h.stagingRun) - 1); area += (len * (s2[2] + h.protectOut)) / 144; };
      for (const [a, b, d] of spans) {
        if (cur && a <= cur[1] + 1) cur = [cur[0], Math.max(cur[1], b), Math.max(cur[2], d)];
        else { if (cur) done(cur); cur = [a, b, d]; }
      }
      if (cur) done(cur);
    }
  }
  const sqftR = Math.round(area * 10) / 10;
  return { cabs, run, moves, sqft: sqftR, sheets: Math.ceil(sqftR / 32), installHours, applies: applies && cabs.length > 0 };
}

/** The hours and materials the high work adds to a quote. */
export function heightLines(p: Project, q: QuoteSettings): { hours: HourLine[]; materials: MaterialLine[] } {
  const h = heightOf(q);
  const w = highWork(p, q);
  if (!w.applies) return { hours: [], materials: [] };
  const ft = `${Math.round((h.above / 12) * 10) / 10}'`;
  const line = (label: string, qty: number, each: number): HourLine => ({ group: 'cabinets', label, qty, each, hours: qty * each, install: true });
  const hours = [
    line(`Work over ${ft}: install from staging (+${Math.round(h.extra * 100)}%)`, 1, w.installHours * h.extra),
    line('Staging: bring, set up, take down', 1, h.setupHours),
    ...(w.moves ? [line('Staging: move along the run', w.moves, h.moveHours)] : []),
    line('Floor protection under the staging: lay & clean up (sq ft)', w.sqft, h.protectHoursPerSqFt),
  ].filter((l) => l.hours > 0);
  const materials: MaterialLine[] = [
    { group: 'cabinets', label: 'Floor protection: padded roll', cost: w.sqft * h.protectPerSqFt, detail: `${w.sqft} sq ft`, ...(h.protectPerSqFt ? {} : { missing: 'Enter the floor protection roll’s price per sq ft (Quote → Work at height)' }) },
    { group: 'cabinets', label: 'Masonite over the floor protection', cost: w.sheets * h.masonite, detail: `${w.sheets} sheets, 4×8`, ...(h.masonite ? {} : { missing: 'Enter the Masonite sheet price (Quote → Work at height)' }) },
    ...(h.stagingCharge ? [{ group: 'cabinets' as Group, label: 'Staging (the shop’s own)', cost: h.stagingCharge, detail: 'per job' }] : []),
  ];
  return { hours, materials };
}

/** What a quote line is known by when you adjust it: its group and label. */
export const lineKey = (l: { group: Group; label: string }) => `${l.group}|${l.label}`;

const sqft = (w: number, h: number) => (w * h) / 144;

/** Labor hours from the design, using standard times. */
export function estimateHours(p: Project, q: QuoteSettings): HourLine[] {
  const rooms = jobRooms(p);
  if (rooms.length < 2) return hoursOneRoom(p, q);
  return mergeHours(rooms.map((r) => hoursOneRoom(r.project, q)), q);
}

const DAY_LABEL = 'Install days: load-in, protection, cleanup';
/** Lines that happen once for the job however many rooms it has. */
const onceForJob = (label: string) => label === 'Drawings, ordering & setup' || /\(once\)$/.test(label) || label === 'Lighting: layout & test fit' || label === 'Lighting: program the Mesh wall control';

/** Rooms' hours as one job: like lines add up, once-a-job lines count once, install days from the whole install. */
function mergeHours(per: HourLine[][], q: QuoteSettings): HourLine[] {
  const out = new Map<string, HourLine>();
  for (const lines of per) for (const l of lines) {
    if (l.label === DAY_LABEL) continue;
    const k = `${l.group}|${l.label}|${l.each}|${!!l.install}`;
    const cur = out.get(k);
    if (!cur) out.set(k, { ...l });
    else if (!onceForJob(l.label)) { cur.qty += l.qty; cur.hours = cur.qty * cur.each; }
  }
  const install = [...out.values()].filter((l) => l.install).reduce((t, l) => t + l.hours, 0);
  const days = Math.max(install > 0 ? 1 : 0, Math.ceil(install / 7));
  if (days) out.set('day', { group: 'cabinets', label: DAY_LABEL, qty: days, each: q.standards.installDay, hours: days * q.standards.installDay, install: true });
  return [...out.values()];
}

/** Labor hours for one room's design. */
function hoursOneRoom(p: Project, q: QuoteSettings): HourLine[] {
  const st = q.standards;
  const counts: Record<string, { label: string; group: Group; qty: number; each: number; install?: boolean }> = {};
  const add = (label: string, qty: number, each: number, group: Group = 'cabinets', install = false) => {
    if (!qty) return;
    const k = `${group}|${label}|${each}|${install}`;
    counts[k] = counts[k] ?? { label, group, qty: 0, each, install };
    counts[k].qty += qty;
  };
  if (p.cabinets.length || (p.panels ?? []).length) add('Drawings, ordering & setup', 1, st.jobSetup);
  let installHours = 0;
  /** Custom parts on the job: each design's master template is made once. */
  const templates = new Map<string, { name: string; templateHours: number }>();
  for (const c of p.cabinets) {
    if (c.kind === 'shelf' && floatingOf(c).support === 'cleat') {
      add('Closet shelves on cleats: cut, nose & sand', 1, st.cleatShelf ?? 0.4);
      add('Install closet shelves: cleats & shelf', 1, st.installCleatShelf ?? 0.35, 'cabinets', true);
      installHours += st.installCleatShelf ?? 0.35;
      if (floatingOf(c).rod) { add('Closet rods (cut & set in sockets)', 1, st.closetRod ?? 0.25, 'cabinets', true); installHours += st.closetRod ?? 0.25; }
      continue;
    }
    if (c.kind === 'shelf') {
      add('Floating shelves: miter fold & glue-up', 1, st.floatingShelf);
      add('Floating shelves: finished ends', finishedEnds(resolveEnds(p.room, p.cabinets, c)), st.shelfFinishedEnd);
      // Corbels under a shelf: making them (shop-made), fitting and mounting them
      const nc = floatingOf(c).corbels ?? 0;
      const fp = floatingOf(c).corbelPart;
      if (nc && fp) { add(`Custom parts: ${fp.name}, make from the template, fit & mount (each)`, nc, fp.hoursEach); templates.set(fp.id, fp); }
      else if (nc) add(floatingOf(c).corbelCode ? 'Shelf corbels: fit & mount (each)' : 'Shelf corbels: make, fit & mount (each)', nc, floatingOf(c).corbelCode ? st.shelfCorbel ?? 0.5 : st.mantelCorbel ?? 1.5);
      add('Install floating shelves', 1, st.installFloatingShelf, 'cabinets', true);
      installHours += st.installFloatingShelf;
      continue;
    }
    if (c.kind === 'mantel') {
      const m = mantelOf(c);
      add('Mantels: legs, frieze & shelf', 1, st.mantelBuild ?? 20);
      if (m.legs === 'pilaster') add('Mantels: pilaster legs, plinths & capitals', 1, st.mantelPilasters ?? 6);
      if (m.corbels && m.corbelPart) { add(`Custom parts: ${m.corbelPart.name}, make from the template, fit & mount (each)`, m.corbels, m.corbelPart.hoursEach); templates.set(m.corbelPart.id, m.corbelPart); }
      else if (m.corbels) add('Mantels: corbels', m.corbels, st.mantelCorbel ?? 1.5);
      if (m.pediment !== 'none') add('Mantels: pediment', 1, st.mantelPediment ?? 4);
      if (m.frieze === 'panel') add('Mantels: frame-and-panel frieze', 1, st.mantelFriezePanel ?? 2);
      if (m.upper.on) {
        // Pilasters alone with wall between them: about 60% of the work of pilasters plus a frame and panel
        if (m.upper.between === 'wall') add('Mantels: upper pilasters (wall between)', 1, (st.mantelUpper ?? 10) * 0.6);
        else add('Mantels: upper pilasters & overmantel panel', 1, st.mantelUpper ?? 10);
        add('Install overmantel', 1, st.installMantelUpper ?? 4, 'cabinets', true);
        installHours += st.installMantelUpper ?? 4;
      }
      if (m.chimney) { add('Faux chimney: framing & skin', 1, st.chimneyFraming ?? 6, 'cabinets', true); installHours += st.chimneyFraming ?? 6; }
      if (m.baseH > 0) { add('Baseboard wrapped around the chimney & mantel', 1, st.mantelBaseWrap ?? 1.5, 'cabinets', true); installHours += st.mantelBaseWrap ?? 1.5; }
      if (m.fuel !== 'wood') { add('Firebox layout & surround framing', 1, st.fireboxFraming ?? 8, 'cabinets', true); installHours += st.fireboxFraming ?? 8; }
      add('Install mantels: fit, scribe & trim', 1, st.installMantel ?? 10, 'cabinets', true);
      installHours += st.installMantel ?? 10;
      continue;
    }
    if (c.kind === 'pilaster') {
      add('Pilasters: box, panels, plinth & capital', 1, st.pilaster);
      add('Install pilasters', 1, st.installPilaster, 'cabinets', true);
      installHours += st.installPilaster;
      continue;
    }
    const s = eff(c, p.settings);
    // Stain grade: grain-matched stock, tighter joints, hidden fasteners, more sanding, no caulk on site
    const stain = s.finish === 'stain';
    const addC = (label: string, qty: number, each: number, group: Group = 'cabinets', install = false) =>
      add(stain ? `${label}, stain grade` : label, qty, each * (stain ? (install ? st.stainInstall ?? 1.25 : st.stainShop ?? 1.25) : 1), group, install);
    const parts = buildParts(c, p.settings, resolveEnds(p.room, p.cabinets, c));
    const tall = c.height > 60;
    const inset = s.doorMount === 'inset' ? st.insetFactor : 1;
    const n = (role: string) => parts.filter((x) => x.role === role).length;
    // A two-sided island is two cases back to back
    const sides = c.island && c.islandSides === 2 ? 2 : 1;
    addC('Case', sides, st.perBox);
    if (tall) addC('Tall case (extra)', sides, st.tallBox);
    if (s.construction !== 'frameless') addC('Face frame', sides, st.faceFrame);
    else addC('Edge banding the case (frameless)', sides, st.frameless ?? 0.75);
    addC('Face frame openings', c.rows.length + (sides === 2 ? (c.backRows ?? c.rows).length : 0) + (c.corner ? 1 : 0), st.perOpening);
    addC(inset > 1 ? 'Doors, inset (fit & hang)' : 'Doors (fit & hang)', n('door'), st.perDoor * inset);
    addC(inset > 1 ? 'Drawers, inset (slides & fronts)' : 'Drawers (slides & fronts)', n('drawerBox') + parts.filter((x) => x.name === 'False front').length * 0.5, st.perDrawer * inset);
    addC('Shelves', n('shelf'), st.perShelf);
    const baseTrim = parts.filter((x) => /^(Baseboard|Skirt|End skirt)/.test(x.name));
    addC('Baseboard / skirt pieces (fit & miter)', baseTrim.length, st.basePiece ?? 0.25);
    addC('Arched cuts (layout & cut)', parts.filter((x) => (x.note ?? '').startsWith('Cut ') && /feet|arch/i.test(x.note ?? '')).length, st.archCut ?? 0.5);
    addC('Cubby dividers (dadoed, with mid stile)', parts.filter((x) => x.role === 'divider').length, st.divider ?? 0.6);
    addC('Applied shelf fronts', parts.filter((x) => x.name === 'Shelf front').length, st.shelfFront ?? 0.15);
    addC('Shoe fences', parts.filter((x) => x.name === 'Shoe fence').length, st.shelfFront ?? 0.15);
    addC('Closet rods (cut & set in sockets)', n('rod'), st.closetRod ?? 0.25, 'cabinets', true);
    installHours += n('rod') * (st.closetRod ?? 0.25) * (stain ? st.stainInstall ?? 1.25 : 1);
    addC('End panels', n('endPanel'), st.endPanel);
    addC('Extended stiles', parts.filter((x) => x.name === 'Stile, extended').length, st.extendedStile);
    for (const t of parts.filter((x) => x.role === 'woodTop')) {
      // Solid wood tops take the same work either way
      add('Glue-up & finish tops', 1, st.woodTop, 'tops');
      add('Top area (sq ft)', Math.round(sqft(t.length, t.width) * 10) / 10, st.woodTopPerSqFt, 'tops');
      add('Install tops', 1, 0.5, 'tops', true);
      if (isRouted(c.topProfile)) add(`Top edge: ${edgeLabel(c.topProfile).toLowerCase()}`, 1, st.topEdge ?? 0.5, 'tops');
    }
    for (const t of parts.filter((x) => x.role === 'paintTop')) {
      // Plywood cut to size, edging applied and mitered, sanded for paint: much less than a glue-up
      add('Paint-grade tops: cut, edge & sand', 1, st.paintTop ?? 0.75, 'tops');
      add('Paint-grade top area (sq ft)', Math.round(sqft(t.length, t.width) * 10) / 10, st.paintTopPerSqFt ?? 0.04, 'tops');
      add('Install tops', 1, 0.35, 'tops', true);
    }
    const box = (st.installPerBox + (tall ? st.installTall : 0)) * (stain ? st.stainInstall ?? 1.25 : 1);
    add(stain ? 'Install cabinets, stain grade' : 'Install cabinets', 1, box, 'cabinets', true);
    installHours += box;
    if (parts.some((x) => x.name === 'Toe kick base, front rail')) addC('Separate toe kick base (ladder, per cabinet)', 1, st.kickBase ?? 0.4);
    const battens = parts.filter((x) => x.name === 'Seam batten').length;
    if (battens) addC('Seam battens (mill, fit, glue)', battens, st.seamBatten ?? 0.5);
    const fronts = n('door') + parts.filter((x) => x.role === 'drawerFront' && x.name !== 'False front').length;
    if (pullStyleOf(s) === 'finger') addC('Finger pulls, routed', fronts, st.fingerPull ?? 0.3);
    else if (q.installPulls) add('Install pulls & knobs', fronts, st.pullInstall, 'cabinets', true);
  }
  const cc = cofferOf(p);
  const cm = cc.on ? cofferMoldings(p, cc) : null;
  for (const m of moldingOrder(p)) {
    // Coffer crown and picture moulding are priced per coffer below, not per foot
    const perCoffer = cm ? (cc.crown === m.num ? cm.crown : 0) + (cc.perimeter && cc.picture === m.num ? cm.picture : 0) : 0;
    const ft = Math.round((Math.max(0, m.inches - perCoffer) / 12) * 10) / 10;
    if (ft <= 0) continue;
    const group = moldGroup(m.kinds);
    // Stain-grade mouldings: matched for color, coped and fitted tight, no caulk to hide a gap
    const ms = p.settings.finish === 'stain' && group !== 'ceiling';
    const fs = ms ? st.stainShop ?? 1.25 : 1, fi = ms ? st.stainInstall ?? 1.25 : 1;
    add(`Mouldings: cut & prep (ft)${ms ? ', stain grade' : ''}`, ft, st.moldingPerFt * fs, group);
    add(`Mouldings: install (ft)${ms ? ', stain grade' : ''}`, ft, st.moldingInstallPerFt * fi, group, true);
    installHours += ft * st.moldingInstallPerFt * fi;
    // A moulding drawn in the part builder: knives ground and the machine set up once per job
    const drawnMold = profileByNum(m.num)?.custom?.part ? p.profiles?.[m.num] : undefined;
    if (drawnMold?.setupHours) add(`Mouldings: ${drawnMold.name ?? 'custom profile'}, grind knives & set up (once)`, 1, drawnMold.setupHours, group);
  }
  for (const d of doorOrder(p)) {
    const n = d.qty * d.leaves;
    add('Install interior doors', n, st.installDoor, 'room', true);
    if (!d.prehung) add('Fit & hang slab doors', n, st.hangSlab, 'room', true);
    installHours += n * (st.installDoor + (d.prehung ? 0 : st.hangSlab));
  }
  for (const w of p.panels ?? []) {
    const a = Math.round(sqft(w.width, w.height) * 10) / 10;
    add('Beadboard: cut & install (sq ft)', a, st.beadboardPerSqFt, 'paneling', true);
  }
  if (cc.on && cm) {
    const f = cofferFeet(p, cc);
    const ft = Math.round((f.beams + f.perimeter) * 10) / 10;
    const ins = (label: string, qty: number, each: number) => { add(label, qty, each, 'ceiling', true); installHours += qty * each; };
    // The beam stock comes prepped from the millwork supplier, so it's all site labor
    ins('Coffers: layout, crown removal & prep', 1, st.cofferLayout ?? 6);
    ins('Coffer beams & perimeter fascia: build & install (ft)', ft, st.cofferInstallPerFt ?? 0.27);
    if (cc.crown) ins('Crown in each coffer (incl. picture moulding)', cm.count, st.cofferCrownPerCoffer ?? 3.5);
    ins('Coffers: joinery & paint-ready prep', cm.count, st.cofferPrepPerCoffer ?? 0.67);
    const sp = cofferParts(p, cc).filter((x) => / soffit panel$/.test(x.name)).length;
    if (sp) add('Soffit underside: stile & rail panels (each)', sp, st.soffitPanel ?? 1.5, 'ceiling');
    if (cc.beadboard) {
      const a = Math.round(cofferMoldings(p, cc).fieldSqFt * 10) / 10;
      add('Beadboard in the coffers (sq ft)', a, st.beadboardPerSqFt * 1.5, 'ceiling', true);
      installHours += a * st.beadboardPerSqFt * 1.5;
    }
  }
  // Cabinet lighting: routing and fitting channel or pucks in the shop, wiring and drivers on site
  const lit = lightingParts(p);
  if (lit.fixtures.length) {
    const ours = lit.fixtures.filter((f) => !f.byOthers);
    const strips = ours.filter((f) => f.length > 0 && f.kind !== 'shelves').reduce((t, f) => t + f.count, 0);
    const pucks = ours.filter((f) => f.kind === 'puck').reduce((t, f) => t + f.count, 0);
    add('Lighting: layout & test fit', 1, st.lightLayout ?? 1);
    add('Lighting: rout recess, cut & assemble fixed lights (each)', strips, st.lightStrip ?? 0.5);
    add('Lighting: bore & fit puck lights (each)', pucks, st.lightPuck ?? 0.3);
    // Häfele shelf lighting: a bus bar groove down each side of every lit bay, and each shelf grooved for its bar with a solid drop edge
    const hf = ours.filter((f) => f.kind === 'shelves');
    add('Lighting: rout bus bar grooves (each)', hf.reduce((t, f) => t + 2 * (f.bays ?? 1), 0), st.lightRail ?? 0.35);
    add('Lighting: groove shelf for its bar, mill & apply drop edge (each shelf)', hf.reduce((t, f) => t + f.count, 0), st.lightDropEdge ?? 0.35);
    add('Lighting: route cables, mount drivers & controllers, test (each driver)', lit.drivers.length, st.lightDriver ?? 1, 'cabinets', true);
    installHours += lit.drivers.length * (st.lightDriver ?? 1);
    if (lightingJobOf(p).control === 'mesh' && lit.drivers.length) { add('Lighting: program the Mesh wall control', 1, st.lightProgram ?? 0.75, 'cabinets', true); installHours += st.lightProgram ?? 0.75; }
  }
  for (const t of templates.values()) add(`Custom parts: ${t.name}, master template (once)`, 1, t.templateHours);
  // Load-in, protection and cleanup for each install day
  const days = Math.max(installHours > 0 ? 1 : 0, Math.ceil(installHours / 7));
  add('Install days: load-in, protection, cleanup', days, st.installDay, 'cabinets', true);
  return Object.values(counts).map((v) => ({ group: v.group, label: v.label, qty: v.qty, each: v.each, hours: v.qty * v.each, install: v.install }));
}

/** Material cost from the design at what the shop pays, before tax. */
export function estimateMaterials(p: Project, q: QuoteSettings): MaterialLine[] {
  const rooms = jobRooms(p);
  if (rooms.length < 2) return materialsOneRoom(p, q);
  // Each room's materials, a line for each kind with the rooms' amounts in its detail...
  const out = new Map<string, MaterialLine & { parts: string[] }>();
  for (const r of rooms) for (const m of materialsOneRoom(r.project, q)) {
    if (/ sheets$/.test(m.label) && m.group === 'cabinets') continue;
    const k = `${m.group}|${m.label}`;
    const cur = out.get(k);
    if (!cur) out.set(k, { ...m, parts: [`${r.name}: ${m.detail}`] });
    else { cur.cost += m.cost; cur.parts.push(`${r.name}: ${m.detail}`); cur.missing = cur.missing ?? m.missing; }
  }
  // ...except sheet goods, nested across every room together
  const data = p.cutlist ?? defaultCutlist(p);
  // (the cut list already covers every room, with the cutlist tab's extras once)
  const allParts = optimizerParts(p, data);
  const sheets = optimize(allParts, cutStock(p, data, allParts), data.options);
  const sheetLines: MaterialLine[] = sheets.map((m) => sheetLine(m, `${m.sheets.length} sheets, all rooms`));
  return [...sheetLines, ...[...out.values()].map(({ parts, ...m }) => ({ ...m, detail: parts.join(' · ') }))];
}

/** Material cost for one room's design. */
function materialsOneRoom(p: Project, q: QuoteSettings): MaterialLine[] {
  const out: MaterialLine[] = [];
  const data = p.cutlist ?? defaultCutlist(p);
  const sheets = optimize(optimizerParts(p, data), cutStock(p, data), data.options);
  for (const m of sheets) out.push(sheetLine(m, `${m.sheets.length} sheets`));
  const ffStock = ffStockOf(p);
  const ff = faceFrameNeeds(faceFramePieces(p), ffStock);
  if (ff.groups.length) {
    out.push(ffStock.pricePerLF
      ? { group: 'cabinets', label: `Face frame stock (${ffStock.species.replace(/,.*$/, '')} ${ffStock.board ?? ''})`, cost: ff.cost, detail: `${ff.byLength.map((b) => `${b.count} × ${b.length / 12}'`).join(', ')} boards, ${Math.ceil(ff.buyLF)} lf at $${ffStock.pricePerLF.toFixed(2)}${ffStock.listed ? ' (A&M list price)' : ''}`, status: 'verified' }
      : { group: 'cabinets', label: `Face frame stock (${ffStock.species})`, cost: ff.cost, detail: `${Math.ceil(ff.buyBF)} BF`, missing: ffStock.pricePerBF ? undefined : 'Pick the species under Materials (Shop standards) or enter a price on the Solid wood tab', status: 'verified' });
  }
  for (const sp of otherSpecies(p)) {
    const st = stockFor(p, sp);
    const pieces = faceFramePieces(p, sp, { ceiling: false });
    if (!pieces.length) continue;
    const need = faceFrameNeeds(pieces, st);
    out.push({ group: 'cabinets', label: `${sp} stock (${p.cabinets.some((c) => c.overrides?.woodSpecies === sp) ? 'stain grade cabinets' : 'pilasters, mantels'})`, cost: need.cost, detail: st.pricePerLF ? `${Math.ceil(need.buyLF)} lf ${st.board}` : `${Math.ceil(need.buyBF)} BF`, missing: st.pricePerLF || st.pricePerBF ? undefined : `Enter $/BF for ${sp.toLowerCase()} on the Solid wood tab`, status: 'verified' });
  }
  // The coffered ceiling: stock bought prepped from the millwork supplier, by the foot of beam
  if (cofferOf(p).on) {
    const f = cofferFeet(p);
    const ft = Math.ceil(f.beams + f.perimeter);
    out.push({ group: 'ceiling', label: 'Prepped beam & fascia stock (millwork supplier)', cost: ft * q.cofferStockPerFt, detail: `${ft} ft of beam`, missing: q.cofferStockPerFt ? undefined : 'Enter the millwork price per foot of beam' });
    out.push({ group: 'ceiling', label: '2x nailers, blocking, adhesive & fasteners', cost: ft * q.cofferSundriesPerFt, detail: `${ft} ft of beam` });
  }
  // Solid wood tops, seats and caps, by species: your $/BF, else A&M's list worked back to $/BF
  const pieces = woodPieces(p);
  const jobSp = p.settings.woodSpecies;
  for (const sp of [...new Set(pieces.map((x) => x.species ?? jobSp))]) {
    const mine = pieces.filter((x) => (x.species ?? jobSp) === sp);
    const bf = woodNeeds(mine, ffStock).reduce((t, g) => t + g.buyBF, 0);
    if (!bf) continue;
    const own = p.speciesPrices?.[sp] ?? (sp === jobSp && ffStock.pricePerBF ? ffStock.pricePerBF : undefined);
    const am = own == null ? amPerBF(sp) : null;
    const per = own ?? am?.perBF ?? 0;
    out.push({ group: 'tops', label: `Solid wood for tops, seats & caps (${sp.toLowerCase()})`, cost: bf * per, detail: `${Math.ceil(bf)} BF${am ? ` at about $${am.perBF.toFixed(2)}/BF (A&M list, from ${am.board})` : ''}`, missing: per ? undefined : `Enter $/BF for ${sp.toLowerCase()} on the Solid wood tab` });
  }

  let fronts = 0, frontArea = 0, doors = 0, drawers = 0, boxCost = 0;
  /** Estimates by Eagle request: doors with end panels, and drawer fronts. */
  const est = { doors: 0, fronts: 0 };
  const hingeKinds = new Set<string>();
  const k = 1 + q.eagleAdjust;
  const wood = eagleWoodFactor[p.settings.doorMaterial] ?? 1;
  for (const c of p.cabinets) {
    for (const part of buildParts(c, p.settings, resolveEnds(p.room, p.cabinets, c))) {
      const o = part.order;
      if (!o) continue;
      if (o.item === 'drawerBox') {
        drawers++;
        boxCost += eaglePrice('drawerBox', o.w, o.h, o.d ?? 0) * k;
      } else {
        fronts++;
        frontArea += sqft(o.w, o.h);
        est[o.item === 'drawerFront' ? 'fronts' : 'doors'] += eaglePrice(o.item, o.w, o.h, 0, centersOf(o)) * k * wood;
        if (o.item === 'door') {
          doors++;
          hingeKinds.add(hingeTypes[eff(c, p.settings).hingeType].name);
        }
      }
    }
  }
  // Eagle's own quote, where it's come back, beats the estimate
  const eq = p.eagleQuotes ?? {};
  const quoted = (['doors', 'fronts'] as const).filter((kind) => est[kind] > 0 && eq[kind] != null);
  const frontCost = (eq.doors != null && est.doors > 0 ? eq.doors : est.doors) + (eq.fronts != null && est.fronts > 0 ? eq.fronts : est.fronts);
  const eWood = eagleWood[p.settings.doorMaterial] ?? p.settings.doorMaterial;
  const qNote = (n: number, of: number) => (n === of ? ', Eagle’s quote' : n ? ', partly Eagle’s quote' : `, estimate${p.settings.doorMaterial === 'Paint-grade maple' || p.settings.doorMaterial === 'MDF' ? '' : eagleWoodFactor[p.settings.doorMaterial] ? ` (${eWood}, from Eagle's last quote)` : ` (${eWood}: check with Eagle)`}`);
  if (fronts) out.push({ group: 'cabinets', label: 'Eagle doors, fronts & end panels', cost: frontCost, detail: `${fronts} pcs, ${frontArea.toFixed(1)} sq ft${qNote(quoted.length, (['doors', 'fronts'] as const).filter((kind) => est[kind] > 0).length)}`, status: quoted.length && quoted.length === (['doors', 'fronts'] as const).filter((kind) => est[kind] > 0).length ? 'verified' : 'estimate' });
  if (drawers) out.push({ group: 'cabinets', label: 'Eagle dovetail drawer boxes', cost: eq.boxes ?? boxCost, detail: `${drawers} boxes${eq.boxes != null ? ', Eagle’s quote' : ''}`, status: eq.boxes != null ? 'verified' : 'estimate' });
  // Brackets by length: a 12" shelf takes the 10" bracket
  const byLen = new Map<number, number>();
  for (const c of p.cabinets) if (c.kind === 'shelf' && bracketCount(c)) byLen.set(bracketLength(c), (byLen.get(bracketLength(c)) ?? 0) + bracketCount(c));
  const brackets = [...byLen.values()].reduce((t, n) => t + n, 0);
  // Bought in packs of 8 for each rod length
  const packs = [...byLen.values()].reduce((t, n) => t + Math.ceil(n / bracketProduct.perPack), 0);
  if (brackets) out.push({ group: 'cabinets', label: 'Floating shelf brackets', cost: packs * q.shelfBracketPack, detail: `${[...byLen].map(([l, n]) => `${n} × ${l}"`).join(', ')}; ${packs} pack${packs > 1 ? 's' : ''} of ${bracketProduct.perPack}`, missing: q.shelfBracketPack ? undefined : 'Enter your bracket pack price' });
  const rods = closetRods(p);
  if (rods.count) {
    const cost = rods.lengths * q.closetRod8ft + rods.count * q.rodSockets;
    out.push({ group: 'cabinets', label: `Closet rods (1 5/16" ${p.settings.closetRod === 'wood' ? 'wood' : 'chrome'}) & sockets`, cost,
      detail: `${rods.count} rods from ${rods.lengths} × 8' lengths, ${rods.count} pairs of sockets${p.settings.closetRod === 'wood' ? '' : ' (Home Depot / Lowe’s heavy-duty chrome)'}`,
      missing: q.closetRod8ft && q.rodSockets ? undefined : 'Enter the closet rod and socket prices under Quote → Prices to fill in' });
  }
  // Seat cushions: the upholsterer's by the sq ft; an online maker's as quoted on its site, per cushion
  const cushionCabs = p.cabinets.filter((c) => c.cushion);
  const cushions = cushionCabs.flatMap((c) => buildParts(c, p.settings, resolveEnds(p.room, p.cabinets, c)).filter((x) => x.role === 'cushion').map((x) => ({ x, c })));
  const local = cushions.filter(({ c }) => c.cushion!.source !== 'online');
  if (local.length) {
    const area = local.reduce((t, { x }) => t + sqft(x.length, x.width), 0);
    out.push({ group: 'cabinets', label: 'Custom seat cushions (upholsterer)', cost: area * q.cushionPerSqFt,
      detail: `${local.length} cushion${local.length > 1 ? 's' : ''}, ${area.toFixed(1)} sq ft`,
      missing: q.cushionPerSqFt ? undefined : 'Get the upholsterer’s price and enter it under Quote → Prices to fill in' });
  }
  const online = cushions.filter(({ c }) => c.cushion!.source === 'online');
  if (online.length) {
    const unpriced = online.filter(({ c }) => !c.cushion!.price).map(({ c }) => c.name);
    out.push({ group: 'cabinets', label: 'Custom seat cushions (made to size, ordered online)', cost: online.reduce((t, { c }) => t + (c.cushion!.price ?? 0), 0),
      detail: online.map(({ x, c }) => `${c.name} ${fmtShort(x.length)} × ${fmtShort(x.width)} × ${fmtShort(c.cushion!.thickness)}`).join(', '),
      missing: unpriced.length ? `Enter the cushion maker’s price on ${unpriced.join(', ')} (cabinet → Seat cushion)` : undefined });
  }
  const hw = hardwareOrder(p);
  const hwCost = (g: 'hinges' | 'slides') => hw.lines.filter((l) => l.group === g).reduce((t, l) => t + l.total, 0);
  // An incompatibility is said as one (fix the design), never as a price to acknowledge; a part that isn't in the price list is the missing price
  const hwMissing = (g: 'hinges' | 'slides') => hw.problems.filter((x) => x.group === g).map((x) => (x.kind === 'incompatible' ? `Incompatible hardware (change the design, not a price to enter): ${x.text}` : x.text)).join('; ') || undefined;
  if (hw.hinges) out.push({ group: 'cabinets', label: `Hinges (${[...hingeKinds].join(' & ')})`, cost: hwCost('hinges'), detail: `${hw.hinges} hinges on ${doors} doors`, missing: hwMissing('hinges'), status: 'verified' });
  if (hw.lifts) out.push({ group: 'cabinets', label: 'Blum Aventos HK top lift systems', cost: hw.lifts * (q.liftKit ?? 0), detail: `${hw.lifts} lift-up door${hw.lifts > 1 ? 's' : ''}`, missing: q.liftKit ? undefined : 'Enter the Aventos HK top price per door under Quote → Prices to fill in' });
  // Pulls and knobs are installed but not bought here: said so, so they're never just forgotten
  if (q.installPulls && (hw.hinges || hw.drawers)) out.push({ group: 'cabinets', label: 'Pulls & knobs', cost: 0, detail: 'not in the material cost', excluded: 'Picked by the homeowner, or covered by an allowance in the proposal' });
  if (hw.drawers) out.push({ group: 'cabinets', label: 'Blum Tandem slides & locking devices', cost: hwCost('slides'), detail: `${hw.drawers} drawers`, missing: hwMissing('slides'), status: 'verified' });
  for (const m of moldingOrder(p)) {
    out.push({ group: moldGroup(m.kinds), label: `${profileLabel(m.profile)} ${m.kinds.every((k) => roomKinds.includes(k)) ? m.kinds.map((k) => moldLabel[k].toLowerCase()).join(' & ') : 'moulding'}`, cost: m.cost, detail: `${m.feet} lin ft`, missing: m.price == null ? (m.supplier === 'brosco' ? 'Enter the Brosco price per foot in Shop › Orders' : m.supplier === 'custom' ? 'Enter the custom-milled price per foot in Shop › Orders' : m.supplier === 'nextday' ? 'No Next Day price in this material' : 'No A&M price') : undefined, status: 'verified' });
  }
  const reeb = doorOrder(p);
  if (reeb.length) {
    const unpriced = reeb.filter((d) => d.price == null);
    out.push({ group: 'room', label: 'Reeb interior doors', cost: reeb.reduce((t, d) => t + d.cost, 0), detail: `${reeb.reduce((t, d) => t + d.qty, 0)} doors`, missing: unpriced.length ? `Enter Reeb prices in Shop › Orders (${unpriced.map((d) => d.key).join(', ')})` : undefined });
  }
  const bb = (p.panels ?? []).map(panelOrder).reduce((t, l) => t + (l.item.startsWith('4×8') ? l.qty : 0), 0);
  if (bb) out.push({ group: 'paneling', label: 'Nantucket beadboard sheets', cost: bb * q.beadboardSheet, detail: `${bb} sheets`, missing: q.beadboardSheet ? undefined : 'Enter your beadboard sheet price' });
  const cc = cofferOf(p);
  if (cc.on && cc.beadboard) {
    const sheets = Math.ceil((cofferMoldings(p, cc).fieldSqFt * 1.15) / 32);
    if (sheets) out.push({ group: 'ceiling', label: 'Beadboard sheets for the coffers', cost: sheets * q.beadboardSheet, detail: `${sheets} sheets`, missing: q.beadboardSheet ? undefined : 'Enter your beadboard sheet price' });
  }
  // Corbels bought from Next Day, under mantel shelves and floating shelves
  const bought = new Map<string, number>();
  for (const c of p.cabinets) {
    const [n, code] = c.kind === 'mantel' ? [mantelOf(c).corbels, mantelOf(c).corbelPart ? undefined : mantelOf(c).corbelCode] : c.kind === 'shelf' ? [floatingOf(c).corbels ?? 0, floatingOf(c).corbelPart ? undefined : floatingOf(c).corbelCode] : [0, undefined];
    if (n && code) bought.set(code, (bought.get(code) ?? 0) + n);
  }
  for (const [code, n] of bought) {
    const k = corbelByCode(code);
    if (k) out.push({ group: 'cabinets', label: `Corbels, Next Day ${k.code}`, cost: n * k.price, detail: `${n} × $${k.price.toFixed(2)} (${k.name})` });
  }
  const lit = lightingParts(p);
  if (lit.parts.length) {
    const lc = lightingCost(p);
    const list = lit.parts.filter((x) => !x.tooling).map((x) => `${x.qty} ${x.unit === 'ft' ? 'ft ' : '× '}${x.label.toLowerCase()}`).join(', ');
    out.push({ group: 'cabinets', label: 'Interior cabinet lighting materials', cost: lc.cost,
      detail: lc.allowance != null ? `Working allowance $${lc.allowance.toFixed(2)} until supplier quotes are in (parts priced so far $${lc.parts.toFixed(2)}): ${list}` : list,
      missing: lc.missing.length ? `Enter lighting prices in Shop › Orders (${lc.missing.join(', ')})` : undefined });
    if (lc.tooling > 0) out.push({ group: 'cabinets', label: 'Lighting tooling', cost: lc.tooling, detail: lit.parts.filter((x) => x.tooling).map((x) => x.label).join(', ') });
  }
  const groups: [SupplyGroup, string][] = [['cabinets', 'Shop supplies: screws, glue, banding, abrasives'], ['tops', 'Shop supplies for tops'], ['paneling', 'Shop supplies for paneling']];
  const sup = supplyLines(p, q.supplies);
  for (const [g, label] of groups) {
    const mine = sup.filter((l) => l.group === g && l.qty > 0);
    if (mine.length) out.push({ group: g, label, cost: mine.reduce((t, l) => t + l.cost, 0), detail: `${mine.length} items` });
  }
  return out;
}

export interface GroupPrice { group: Group; hours: number; materials: number; methodA: number; methodB: number; price: number; /** The calculated price, when you've set your own. */ estimated?: number }

export interface QuoteResult {
  /** The electrician's line, as the customer pays it. */
  electrician: number;
  hours: HourLine[];
  materials: MaterialLine[];
  tax: number;
  groups: GroupPrice[];
  extras: { id: string; label: string; price: number }[];
  painter: number;
  /** Before workload, adjustment and rounding. */
  calculated: number;
  workloadAmount: number;
  total: number;
  shopHours: number;
  installHours: number;
  materialCost: number;
  /** What the job costs you: materials with tax plus hours at your labor cost. */
  cost: number;
}

export function priceQuote(p: Project): QuoteResult {
  const q = quoteOf(p);
  const tax = p.settings.purchaseTax;
  const hours = estimateHours(p, q);
  const materials = estimateMaterials(p, q);
  for (const b of bedsOf(p)) {
    const e = bedEstimate(b, p);
    hours.push(...e.hours.map((h) => ({ group: 'furniture' as Group, label: `${b.name}: ${h.label}`, qty: 1, each: h.hours, hours: h.hours, install: h.label.startsWith('Delivery') })));
    materials.push(...e.materials.map((m) => ({ group: 'furniture' as Group, label: `${b.name}: ${m.label}`, cost: m.cost, detail: m.detail, ...(m.missing ? { missing: m.missing } : {}) })));
  }
  for (const c of casesOf(p)) {
    const e = caseEstimate(c, p);
    hours.push(...e.hours.map((h) => ({ group: 'furniture' as Group, label: `${c.name}: ${h.label}`, qty: 1, each: h.hours, hours: h.hours, install: h.label.startsWith('Delivery') })));
    materials.push(...e.materials.map((m) => ({ group: 'furniture' as Group, label: `${c.name}: ${m.label}`, cost: m.cost, detail: m.detail, ...(m.missing ? { missing: m.missing } : {}) })));
  }
  // The rolling ladder: the kit at your cost, and installing it (a job signed before ladders were priced keeps its price)
  const L = ladderOf(p);
  if (L.on && !p.contract && !p.portal?.status?.signed) {
    hours.push({ group: 'cabinets', label: 'Rolling ladder: brackets, rail, end stops and ladder installed', qty: 1, each: L.installHours ?? LADDER_INSTALL_HOURS, hours: L.installHours ?? LADDER_INSTALL_HOURS, install: true });
    materials.push({ group: 'cabinets', label: `Rolling ladder kit (${L.model})`, cost: L.price ?? 0, detail: 'ladder, rail, brackets and end stops', ...(L.price ? {} : { missing: 'Enter the ladder kit’s price (Design → Rolling library ladder)' }) });
  }
  for (const t of furnitureOf(p)) {
    const e = tableEstimate(t, p);
    hours.push(...e.hours.map((h) => ({ group: 'furniture' as Group, label: `${t.name}: ${h.label}`, qty: 1, each: h.hours, hours: h.hours, install: h.label.startsWith('Delivery') })));
    materials.push(...e.materials.map((m) => ({ group: 'furniture' as Group, label: `${t.name}: ${m.label}`, cost: m.cost, detail: m.detail, ...(m.missing ? { missing: m.missing } : m.detail.includes('enter a $/BF') ? { missing: `${t.species} $/BF` } : {}) })));
  }
  // Work over 10': install time, staging and floor protection, for the job as a whole
  const hl = heightLines(p, q);
  hours.push(...hl.hours);
  materials.push(...hl.materials);
  // Your own numbers on any line replace the estimate (kept alongside to show and reset)
  for (const [i, h] of hours.entries()) {
    const o = q.hourOverrides?.[lineKey(h)];
    if (o != null) hours[i] = { ...h, hours: o, estimated: h.hours };
  }
  for (const [i, m] of materials.entries()) {
    const o = q.costOverrides?.[lineKey(m)];
    if (o != null) materials[i] = { ...m, cost: o, estimated: m.cost, missing: undefined };
    // Left out on purpose, with the reason: $0, and not counted as missing
    const ex = q.excludedLines?.[lineKey(m)];
    if (ex != null) materials[i] = { ...materials[i], cost: 0, excluded: ex || 'Left out of this quote', missing: undefined, estimated: undefined };
    // Supplied by the customer, or genuinely free, with the note: $0 and said as such (CS-613)
    const cs = q.customerSupplied?.[lineKey(m)];
    if (cs != null && ex == null) materials[i] = { ...materials[i], cost: 0, customer: cs || 'Supplied by the customer', missing: undefined, estimated: undefined };
    const nc = q.noCostLines?.[lineKey(m)];
    if (nc != null && ex == null && cs == null) materials[i] = { ...materials[i], cost: 0, noCost: nc || 'No cost', missing: undefined, estimated: undefined };
  }
  const price = (h: number, m: number) => {
    const mt = m * (1 + tax);
    const a = (mt + h * q.laborCost) * q.multiplier;
    const b = h * q.billRate + mt * (1 + q.materialMarkup);
    return { a, b, chosen: q.method === 'multiplier' ? a : b };
  };
  // Each piece of furniture can carry its own price (Weisberg: the table and the bench); the rest share by what they take to build
  const pieces = furnitureShares(p);
  const pieceSet = pieces.length > 1 && pieces.some((x) => q.linePrices?.[x.key] != null);
  const groups = (['cabinets', 'tops', 'paneling', 'room', 'ceiling', 'furniture'] as Group[])
    .map((g) => {
      const h = hours.filter((x) => x.group === g).reduce((t, x) => t + x.hours, 0);
      const m = materials.filter((x) => x.group === g).reduce((t, x) => t + x.cost, 0);
      const pr = price(h, m);
      // A price you set for the whole line stands in for its hours and materials (it's what shows on the agreement, so workload comes back out)
      const set = g === 'furniture' && pieceSet && q.linePrices?.furniture == null
        ? pieces.reduce((t, x) => t + (q.linePrices?.[x.key] ?? pr.chosen * (1 + q.workloadAdj[q.workload]) * x.share), 0)
        : q.linePrices?.[g];
      return { group: g, hours: h, materials: m, methodA: pr.a, methodB: pr.b, price: set != null ? set / (1 + q.workloadAdj[q.workload]) : pr.chosen, ...(set != null ? { estimated: pr.chosen } : {}) };
    })
    .filter((g) => g.hours || g.materials);
  const adjOf = 1 + q.workloadAdj[q.workload];
  const extras = q.extras.map((e) => {
    const set = q.linePrices?.[`extra:${e.id}`];
    return { id: e.id, label: extraLabel(e), price: set != null ? set / adjOf : price(extraHours(e), extraMaterials(e)).chosen + e.amount };
  });
  const painter = q.paintWhen === 'none' ? 0 : q.linePrices?.painting ?? paintCalculated(p, q);
  const electrician = q.linePrices?.electrical ?? (q.electrician ?? 0) * (1 + (q.electricianMarkup ?? 0));
  const work = groups.reduce((t, g) => t + g.price, 0) + extras.reduce((t, e) => t + e.price, 0);
  const workloadAmount = work * q.workloadAdj[q.workload];
  const calculated = work + painter + electrician;
  const raw = calculated + workloadAmount + q.adjustment;
  let total = q.roundTo > 0 ? Math.round(raw / q.roundTo) * q.roundTo : raw;
  // A line price you set changes that line and the total, nothing else: the total without your prices, plus the difference on each line you set
  if (setLines(p)) {
    const bp = withoutLinePrices(p);
    const base = spreadLines(bp, priceQuote(bp));
    total = base.total + base.lines.reduce((t, l) => t + (lineSet(q, l.key, base.lines) ?? l.price) - l.price, 0);
  }
  const materialCost = materials.reduce((t, m) => t + m.cost, 0) * (1 + tax);
  const allHours = hours.reduce((t, h) => t + h.hours, 0) + q.extras.reduce((t, e) => t + extraHours(e), 0);
  return {
    hours, materials, tax, groups, extras, painter, electrician, calculated, workloadAmount, total,
    shopHours: hours.filter((h) => !h.install).reduce((t, h) => t + h.hours, 0),
    installHours: hours.filter((h) => h.install).reduce((t, h) => t + h.hours, 0),
    materialCost,
    // The painter's cost to you: their quote, or the estimate or allowance less your usual markup
    cost: materialCost + allHours * q.laborCost + painterCost(p, q, painter) + (q.electrician ?? 0) + q.extras.reduce((t, e) => t + e.amount + extraMaterials(e) * (1 + tax), 0),
  };
}

export const newExtra = (): QuoteExtra => ({ id: uid('extra'), label: 'Additional work', hours: 4, amount: 0 });

/** The scope line for one cabinet, in the wording the shop uses on its quotes. */
export function scopeLine(c: Cabinet, p: Project): string {
  if (c.kind === 'shelf' && floatingOf(c).support === 'cleat') {
    return `${c.name}: Closet shelf, approx ${fmtIn(c.width)}W x ${fmtIn(c.depth)}D; ${(c.floating?.grade ?? 'paint') === 'paint' ? 'paint grade' : 'stain grade'} plywood with a solid front edge, on cleats screwed to the wall${floatingOf(c).rod ? ', with a chrome closet rod under it' : ''}`;
  }
  if (c.kind === 'shelf') {
    const n = finishedEnds(resolveEnds(p.room, p.cabinets, c));
    return `${c.name}: Floating shelf, approx ${fmtIn(c.width)}W x ${fmtIn(c.depth)}D x ${fmtIn(c.height)} thick; mitered ${(c.floating?.grade ?? 'paint') === 'paint' ? 'paint grade' : 'stain grade'} construction with concealed bracket; ${n === 2 ? 'both ends finished' : n === 1 ? 'one end finished, one against the wall' : 'fits wall to wall'}`;
  }
  if (c.kind === 'mantel') {
    const m = mantelOf(c);
    const bits = [
      `Fireplace mantel, approx ${fmtIn(c.width)}W x ${fmtIn(c.height)}H`,
      m.chimney ? 'built on a framed faux chimney' : '',
      m.legs === 'pilaster' ? (m.legBuild === 'pilaster'
        ? `flat panel pilaster legs${m.neckMold ? ' with a neck moulding' : (m.pilaster.capital ?? 3.5) > 0 ? ' with plinths and capitals' : ''}, matching the bookcase pilasters`
        : 'pilaster legs with plinths and capitals') : m.legs === 'flat' ? 'flat legs' : '',
      m.frieze === 'panel' ? 'flat panel breastboard to match' : 'frieze',
      `${fmtIn(m.shelfThickness)} thick mantel shelf${c.crown ? ' with bed moulding' : ''}`,
      m.corbels ? `(${m.corbels}) corbels` : '',
      m.pediment !== 'none' ? `${m.pediment === 'arch' ? 'arched ' : ''}pediment` : '',
      m.fuel === 'wood' ? 'surround for the existing wood-burning firebox' : `opening for owner's ${m.fuel === 'gas' ? 'gas' : 'electric'} insert${m.insert?.model ? ` (${m.insert.model})` : ''}`,
      m.upper.on ? (m.upper.between === 'wall' ? `matching flat panel pilasters continuing above the shelf to the ceiling trim (approx ${fmtIn(m.upper.top)} high)${(m.upper.setback ?? 0) > 0 ? ', stepped back from the lower mantel' : ''}${m.upper.capMold ? ', with a cap moulding at the top' : ''}, with the wall painted between them` : `full-height overmantel to the ceiling trim (approx ${fmtIn(m.upper.top)} high): pilasters over the legs framing a recessed panel`) : '',
      m.baseH > 0 ? 'existing two-piece baseboard profile wrapped around the chimney and plinths' : c.baseMold ? 'base moulding' : '',
      'paint grade',
    ].filter(Boolean);
    return `${c.name}: ${bits.join('; ')}`;
  }
  if (c.kind === 'pilaster') return `${c.name}: Pilaster, approx ${fmtIn(c.width)}W x ${fmtIn(c.height)}H; recessed panel face with plinth and capital${c.crown ? '; crown molding' : ''}${c.baseMold ? '; baseboard' : ''}; paint grade`;
  const s = eff(c, p.settings);
  const parts = buildParts(c, p.settings, resolveEnds(p.room, p.cabinets, c));
  const n = (role: string) => parts.filter((x) => x.role === role).length;
  const inset = s.doorMount === 'inset' ? 'inset ' : 'overlay ';
  const bits: string[] = [];
  const W = c.corner ? `${fmtIn(c.width)} x ${fmtIn(c.corner.width2)}` : fmtIn(c.width);
  bits.push(`Approx: ${W}W x ${fmtIn(c.height)}H x ${fmtIn(c.depth)}D`);
  if (n('door')) bits.push(`(${n('door')}) ${inset}door${n('door') > 1 ? 's' : ''}`);
  if (n('drawerBox')) bits.push(`(${n('drawerBox')}) drawer${n('drawerBox') > 1 ? 's' : ''} with dovetail drawer boxes and soft close slides`);
  if (c.island) bits.push(c.islandSides === 2 ? 'freestanding island with fronts on both sides' : 'freestanding island, back finished with a panel');
  const adj = parts.filter((x) => x.role === 'shelf' && x.name === 'Adjustable shelf').length;
  if (adj) bits.push(`(${adj}) adjustable shel${adj > 1 ? 'ves' : 'f'}`);
  const dividers = parts.filter((x) => x.role === 'divider').length;
  if (dividers) bits.push(`(${dividers}) vertical divider${dividers > 1 ? 's' : ''}`);
  const fixedShelves = parts.filter((x) => x.role === 'shelf' && x.name === 'Fixed shelf').length;
  if (fixedShelves) bits.push(`(${fixedShelves}) fixed shel${fixedShelves > 1 ? 'ves' : 'f'}`);
  const hang = c.rows.filter((r) => r.type === 'hang').reduce((t, r) => t + (r.rods ?? 1), 0);
  if (hang) bits.push(hang === 2 ? 'double hang, two closet rods' : hang === 1 ? `${c.rows.some((r) => r.type === 'open') ? 'hanging with shelf storage above, ' : 'hanging, '}closet rod` : `(${hang}) hanging sections with closet rods`);
  const shoes = c.rows.filter((r) => r.type === 'shoes').reduce((t, r) => t + r.shelves, 0);
  if (shoes) bits.push(`(${shoes}) ${c.rows.some((r) => r.type === 'shoes' && !r.flatShoes) ? 'slanted ' : ''}shoe shel${shoes > 1 ? 'ves' : 'f'} with fences`);
  for (const r of c.rows) if (r.type === 'appliance' && r.appliance) bits.push(`${r.appliance.mount === 'shelf' ? 'open space' : 'built-in opening'} for owner's ${applianceKinds[r.appliance.kind].short.toLowerCase()}`);
  const endPanels = parts.filter((x) => x.role === 'endPanel' && x.name !== 'Underside panel').length;
  if (endPanels) bits.push(`(${endPanels}) finished end panel${endPanels > 1 ? 's' : ''}`);
  if (parts.some((x) => x.name === 'Underside panel')) bits.push('paneled underside in the door style');
  if (c.countertop && c.topKind === 'wood') bits.push(`${fmtIn(c.topThickness ?? 1.25)} thick solid wood top`);
  if (c.countertop && c.topKind === 'paint') bits.push(`paint grade plywood top with solid ${(c.topEdge ?? 'poplar').toLowerCase()} edging`);
  if (c.countertop && c.cushion) bits.push(`custom ${fmtIn(c.cushion.thickness)} ${c.cushion.edge === 'boxed' ? 'boxed and welted' : 'knife edge'} seat cushion, ${c.cushion.fabric?.trim() ? c.cushion.fabric.trim() : "fabric to be selected by owner"}`);
  if (c.crown) bits.push('crown molding');
  if (c.lightRail) bits.push('light rail');
  if (c.lighting?.length) bits.push(`LED lighting: ${c.lighting.map((k) => ({ puck: 'recessed puck lights', stile: 'vertical strips lighting the shelves', shelfFront: 'strip in the top of each open section or cubby', under: 'under-cabinet strip', shelves: 'Häfele adjustable shelf lighting under every shelf', topAccent: `accent uplight on top${(p.cabLighting?.accent ?? 'white') === 'rgbw' ? ', color changing' : (p.cabLighting?.accent ?? 'white') === 'tunable' ? ', tunable white' : ''}, dimmable` } as Record<string, string>)[k]).join(', ')}`);
  const bl = baseLabel(c);
  if (bl) bits.push(bl);
  else if (c.baseMold) bits.push('baseboard');
  if (s.construction === 'frameless') bits.push('frameless construction with banded case edges');
  bits.push(`${(s.plywood ?? 'Prefinished birch').toLowerCase()} plywood interior with ${s.finish === 'stain' ? `stain grade ${s.woodSpecies.toLowerCase()}` : 'paint grade'} exterior${s.finish !== 'stain' && c.paint ? `, painted ${c.paint.named ? `${c.paint.named.brand} ${c.paint.named.name} ${c.paint.named.code}` : 'an accent color'}` : ''}`);
  if (c.build?.interior === 'paint' && c.rows.some((r) => isOpenRow(r.type, r.covered))) bits.push('open shelving painted inside to match');
  if ((c.build?.interior === 'stain' || c.build?.interior === 'clear') && c.rows.some((r) => isOpenRow(r.type, r.covered))) bits.push(`open shelving in ${(p.settings.exposedPlywood || p.settings.woodSpecies).toLowerCase()}, ${c.build.interior === 'stain' ? 'stained and clear coated' : 'clear coated'} inside to match`);
  return `${c.name}: ${bits.join('; ')}`;
}

function fmtIn(v: number) {
  const s = Math.round(v * 16);
  const whole = Math.floor(s / 16);
  let r = s % 16;
  if (!r) return `${whole}”`;
  let d = 16;
  while (r % 2 === 0) { r /= 2; d /= 2; }
  return whole ? `${whole}-${r}/${d}”` : `${r}/${d}”`;
}

/** The ceiling's line in the scope of work. */
export function cofferScope(p: Project): string | null {
  const c = cofferOf(p);
  if (!c.on) return null;
  const L = cofferLayout(p, c);
  const m = cofferMoldings(p, c);
  const crown = profileByNum(c.crown);
  const bits = [
    `${m.count} coffers (${L.xs.length} × ${L.zs.length})${c.layout === 'bigCenter' && L.xs.length >= 3 ? ', smaller around the perimeter' : ''}`,
    `${fmtIn(c.beamWidth)} wide beams dropping ${fmtIn(c.drop)}, ${c.species.toLowerCase()} fascias with ${c.joint === 'bead' ? 'the soffit set below and a bead on each corner' : 'a recessed soffit'}`,
    ...(c.perimeter ? ['perimeter fascia around the room'] : []),
    ...(c.perimeter ? (Object.keys(c.panels ?? {}) as WallId[]).map((w) => `the ${fmtIn(perimOf(c, w))} soffit along the ${wallNames[w].toLowerCase()} with stile-and-rail panels on its underside${chimneysOn(p, w, p.room.height - c.drop).length ? ' to either side of the chimney' : ''}`) : []),
    `crown in each coffer${crown ? ` (${profileLabel(crown)})` : ''}`,
    ...(c.joint !== 'bead' && c.bead && profileByNum(c.bead) ? ['bead moulding on the beam edges'] : []),
    ...(c.picture && profileByNum(c.picture) ? ['picture moulding below the perimeter'] : []),
    ...(c.beadboard ? ['beadboard in each coffer'] : []),
    'paint grade',
  ];
  return `Coffered ceiling: ${bits.join('; ')}`;
}

/** Every closet rod in the job, and the 8' lengths they're cut from (packed longest first). */
export function closetRods(p: Project): { cuts: number[]; count: number; lengths: number } {
  const cuts: number[] = [];
  for (const c of p.cabinets) for (const part of buildParts(c, p.settings, resolveEnds(p.room, p.cabinets, c))) if (part.role === 'rod') cuts.push(part.length);
  const bins: number[] = [];
  for (const l of [...cuts].sort((a, b) => b - a)) {
    const i = bins.findIndex((used) => used + 0.125 + l <= 96);
    if (i >= 0) bins[i] += 0.125 + l; else bins.push(l);
  }
  return { cuts, count: cuts.length, lengths: bins.length };
}

// The automatic payment schedule needs the job's split between built-ins and furniture (the base
// proposal's: options are added at signing) and whether the built-ins are painted on site
/** How this work (as it is, options and all) splits between built-ins and furniture, and whether it's painted on site. */
export function splitFor(p: Project): import('./schedule').ScheduleSplit {
  const r = priceQuote(p);
  const furn = r.groups.find((g) => g.group === 'furniture')?.price ?? 0;
  return { furnitureShare: r.calculated > 0 ? Math.min(1, furn / r.calculated) : 0, site: quoteOf(p).paintWhen === 'site' };
}
setScheduleSplit((p) => splitFor(withOptions(p)));

/**
 * A proposal never goes out with the finishing silently left off: when there's work to paint or finish
 * and the quote has nothing for it, this says so (null when it's priced, or when painting is set to
 * "Not in contract", which is saying it's knowingly left out). Checked with every option in.
 */
export function finishingGap(p: Project): string | null {
  const q = quoteOf(p);
  // Under a contract its own lines are the price (Pope's has its painting line)
  if (q.paintWhen === 'none' || p.contract) return null;
  const e = paintEstimate(p, q);
  if (e.fronts + e.sqft + e.interior <= 0) return null;
  if (priceQuote(p).painter > 0) return null;
  const how = paintModeOf(p, q) === 'quote' ? 'it’s set to the painter’s quote, and that’s blank' : 'it comes to $0';
  return `Painting isn’t priced: ${how}. Enter the painter’s price, use the estimate, or set painting to “Not in contract” if the client’s painter is doing it (Quote → Painting & finishing).`;
}
