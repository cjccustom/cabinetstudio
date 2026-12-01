// Manufacturing cost reconciliation (work package 6.3: CS-605, CS-613). One itemized account of what a job
// costs the shop, built from the quote engine's own lines so it ties out to it to the cent:
//   every material line, hour and subcontract lands in exactly one category (nothing counted twice), each
//   with its price status: known (a supplier's list or quote, or a price entered), estimate (fitted rates),
//   allowance, supplied by the customer, left out on purpose, no cost (with the reason), partly priced, or
//   unknown. An unknown or partly priced item makes the cost, and every profit figure from it, incomplete:
//   said, with the known subtotal, never shown as complete.
// The selling price is the quote's, unchanged. Overhead is allocated per labor hour at the shop's rate
// (Job & clock: Costs); it isn't part of the direct cost. Furniture's engineering takeoff (pieceEngineering.ts)
// is set beside the standards it's priced from, for comparison only: it never changes the price.
import type { Project } from './types';
import { costStatusOf as statusOf, extraHours, extraMaterials, painterCost, paintModeOf, priceQuote, quoteOf, type CostStatus } from './quote';
export type { CostStatus } from './quote';
import { defaultCosts, overheadRate, overheadSet, type CostSettings } from './ledger';
import { bedsOf, bedEstimate } from './bed';
import { caseEstimate, casesOf } from './casePiece';
import { engineerBed, engineerCase } from './pieceEngineering';
import { furnitureOf } from './furniture';

export type CostCategory = 'sheet' | 'solid' | 'hardware' | 'consumables' | 'tax' | 'shopLabor' | 'installLabor' | 'delivery' | 'finishing' | 'electrical' | 'otherSubs' | 'otherDirect';

export const categoryInfo: Record<CostCategory, { label: string; includes: string }> = {
  sheet: { label: 'Sheet goods', includes: 'Plywood, MDF and other sheet stock at the quantities the layouts need (their waste is in the sheet count).' },
  solid: { label: 'Solid wood', includes: 'Lumber and solid stock: face frames, tops, pilasters, furniture parts, at board feet that include the waste factor.' },
  hardware: { label: 'Hardware and purchased components', includes: 'Hinges, slides, pulls and knobs, fasteners sold as hardware, and parts bought made: Eagle doors, fronts and drawer boxes, ladder kits, lighting.' },
  consumables: { label: 'Consumables and finish materials', includes: 'Shop supplies (screws, glue, banding, abrasives) and the shop’s own finish materials. Material waste allowances are in the quantities above, not a separate charge.' },
  tax: { label: 'Purchase tax', includes: 'Sales tax on every material line above (and on additional work’s materials), at the shop’s rate.' },
  shopLabor: { label: 'Direct shop labor', includes: 'Shop hours (building, finishing in the shop, additional work’s hours) at the shop’s labor cost: wages and burden, not the billing rate.' },
  installLabor: { label: 'Installation labor', includes: 'Install hours at the labor cost.' },
  delivery: { label: 'Delivery', includes: 'Delivery and setting in place (furniture), at the labor cost.' },
  finishing: { label: 'Subcontractor: finishing', includes: 'The finisher’s cost to the shop: her quote, the estimate of it, or the allowance less the shop’s markup; a furniture piece finished by others.' },
  electrical: { label: 'Subcontractor: electrical', includes: 'The electrician’s cost to the shop (before the shop’s markup on it).' },
  otherSubs: { label: 'Other subcontractors', includes: 'Upholstery and other work bought from others.' },
  otherDirect: { label: 'Other direct project expenses', includes: 'Additional work’s flat amounts and materials, staging and equipment for high work.' },
};
const ORDER: CostCategory[] = ['sheet', 'solid', 'hardware', 'consumables', 'tax', 'shopLabor', 'installLabor', 'delivery', 'finishing', 'electrical', 'otherSubs', 'otherDirect'];

/**
 * A material line's category, by its label (the rules the independent check states too, in this order):
 * subcontracted finishing, upholstery, staging and rentals, consumables, hardware and purchased components,
 * sheet goods, solid wood.
 */
export function categoryOfLabel(label: string): CostCategory | null {
  const l = label.replace(/^[^:]*: /, '');
  if (/finishing \(by others\)|painter/i.test(l)) return 'finishing';
  if (/upholster|cushion/i.test(l)) return 'otherSubs';
  if (/staging|protection|rental|scaffold/i.test(l)) return 'otherDirect';
  if (/supplies|glue|abrasive|finish materials|sandpaper|caulk/i.test(l)) return 'consumables';
  if (/eagle|drawer box|hinge|slide|knob|pull|fastener|hardware|bracket|ladder|led|light|driver|countertop|rod\b|lock/i.test(l)) return 'hardware';
  if (/plywood|sheet|mdf|melamine/i.test(l)) return 'sheet';
  if (/lumber|stock|solid wood|board|moulding|molding|hardwood/i.test(l)) return 'solid';
  return null;
}

export interface CostItem { category: CostCategory; label: string; amount: number; status: CostStatus; note?: string; basis: string }
export interface FurnitureComparison {
  piece: string; kind: 'bed' | 'case';
  standards: { materials: number; hours: number; labor: number; total: number };
  engineering: { materials: number; hours: number; labor: number; total: number; complete: boolean; unknown: string[] };
  difference: number;
  scope: string;
}
export interface Reconciliation {
  items: CostItem[];
  categories: { id: CostCategory; label: string; includes: string; amount: number; items: number; incomplete: number }[];
  /** Total estimated direct project cost: every category; excludes overhead and profit. */
  directCost: number;
  overhead: { rate: number | null; hours: number; amount: number; set: boolean; basis: string };
  price: number;
  grossProfit: number; grossMargin: number;
  /** null while no overhead rate is set (CS-626): not the gross profit under another name. */
  profitAfterOverhead: number | null; marginAfterOverhead: number | null;
  /** Labor billed at the bill rate, for comparison: what method B prices labor at, not a cost. */
  billing: { hours: number; billRate: number; billed: number; laborCost: number; atCost: number };
  /** No unknown or partly priced item: the costs and profit are complete. */
  complete: boolean;
  incomplete: { label: string; note: string }[];
  /** What the incomplete items make of the figures: each total is the known subtotal, and the profits are at most these. */
  caveat: string;
  /** Ties to the quote engine's own cost, and to the job-cost ledger's estimate at the same rates. */
  ties: { quoteCost: number; matchesQuote: boolean; ledgerEstimate: number; matchesLedger: boolean };
  furniture: FurnitureComparison[];
  definitions: Record<string, string>;
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/** The job's cost reconciliation, at the shop's cost settings (direct labor rate and overhead per hour). */
export function reconcile(p: Project, costs: CostSettings = defaultCosts(p)): Reconciliation {
  const r = priceQuote(p);
  const q = quoteOf(p);
  const tax = p.settings.purchaseTax;
  const items: CostItem[] = [];
  // Materials: each line once, in its category, at its cost before tax
  for (const m of r.materials) {
    const cat = categoryOfLabel(m.label);
    const s = statusOf(m);
    items.push({ category: cat ?? 'otherDirect', label: m.label, amount: m.cost, ...s, ...(cat ? {} : { note: [s.note, 'category not recognised: counted as another direct expense'].filter(Boolean).join('; ') }), basis: m.detail });
  }
  // Purchase tax on the materials, and on additional work's materials
  const extrasMat = q.extras.reduce((t, e) => t + extraMaterials(e), 0);
  const matTotal = r.materials.reduce((t, m) => t + m.cost, 0);
  items.push({ category: 'tax', label: 'Purchase tax on materials', amount: matTotal * tax, status: 'known', basis: `${(tax * 100).toFixed(2)}% of $${r2(matTotal)}` });
  if (extrasMat) items.push({ category: 'tax', label: 'Purchase tax on additional work’s materials', amount: extrasMat * tax, status: 'known', basis: `${(tax * 100).toFixed(2)}% of $${r2(extrasMat)}` });
  // Labor at the quote's labor cost (the quote engine's own cost), split shop / install / delivery
  const rate = q.laborCost;
  const shopH = r.hours.filter((h) => !h.install).reduce((t, h) => t + h.hours, 0);
  const delH = r.hours.filter((h) => h.install && /deliver/i.test(h.label)).reduce((t, h) => t + h.hours, 0);
  const instH = r.hours.filter((h) => h.install && !/deliver/i.test(h.label)).reduce((t, h) => t + h.hours, 0);
  const exH = q.extras.reduce((t, e) => t + extraHours(e), 0);
  const labor = (category: CostCategory, label: string, h: number) => { if (h) items.push({ category, label, amount: h * rate, status: 'known', basis: `${r2(h)} h at $${rate}/h (labor cost)` }); };
  labor('shopLabor', 'Shop hours', shopH);
  labor('shopLabor', 'Additional work’s hours', exH);
  labor('installLabor', 'Install hours', instH);
  labor('delivery', 'Delivery and set in place', delH);
  // Subcontractors: the finisher and the electrician at their cost to the shop
  const paint = q.paintWhen === 'none' ? 0 : painterCost(p, q, r.painter);
  if (q.paintWhen !== 'none' && (r.painter > 0 || paint > 0)) {
    const mode = paintModeOf(p, q);
    items.push({ category: 'finishing', label: 'Finisher', amount: paint, status: paint > 0 ? (mode === 'quote' ? 'known' : mode === 'allowance' ? 'allowance' : 'estimate') : 'unknown', ...(paint > 0 ? {} : { note: 'No finisher’s price yet' }), basis: mode === 'quote' ? 'her quote' : mode === 'estimate' ? 'the estimate of her price' : 'the allowance less the shop’s markup' });
  }
  if ((q.electrician ?? 0) > 0) items.push({ category: 'electrical', label: 'Electrician', amount: q.electrician!, status: 'known', basis: 'his price to the shop' });
  else if (r.electrician > 0) items.push({ category: 'electrical', label: 'Electrician', amount: 0, status: 'unknown', note: 'An electrical line is priced but no electrician’s cost is entered', basis: '' });
  // Additional work's flat amounts and materials
  for (const e of q.extras) if (e.amount || extraMaterials(e)) items.push({ category: 'otherDirect', label: e.label || 'Additional work', amount: e.amount + extraMaterials(e), status: 'known', basis: 'flat amount and materials, as entered' });

  const directCost = items.reduce((t, x) => t + x.amount, 0);
  const allHours = shopH + instH + delH + exH;
  const ohSet = overheadSet(costs), oh = overheadRate(costs);
  const overhead = { rate: costs.overheadPerHour, hours: allHours, amount: allHours * oh, set: ohSet, basis: ohSet ? `${r2(allHours)} h at $${oh}/h` : 'No overhead rate set (Job & clock: Costs): none allocated' };
  const price = r.total;
  const grossProfit = price - directCost, profitAfterOverhead = ohSet ? grossProfit - overhead.amount : null;
  const incomplete = items.filter((x) => x.status === 'unknown' || x.status === 'partial').map((x) => ({ label: x.label, note: x.note ?? '' }));
  const complete = !incomplete.length;
  const categories = ORDER.map((id) => {
    const mine = items.filter((x) => x.category === id);
    return { id, ...categoryInfo[id], amount: mine.reduce((t, x) => t + x.amount, 0), items: mine.length, incomplete: mine.filter((x) => x.status === 'unknown' || x.status === 'partial').length };
  });
  // Ties: the quote engine's own cost, and the ledger's estimate at the same rates (direct labor = the quote's labor cost)
  const ledgerEstimate = r.materialCost + (paint + (q.electrician ?? 0)) + q.extras.reduce((t, e) => t + e.amount + extraMaterials(e) * (1 + tax), 0) + allHours * costs.directLaborRate + allHours * oh;
  const ties = { quoteCost: r.cost, matchesQuote: Math.abs(r.cost - directCost) < 0.005, ledgerEstimate, matchesLedger: Math.abs(ledgerEstimate - (directCost + overhead.amount) - allHours * (costs.directLaborRate - rate)) < 0.005 };
  return {
    items, categories, directCost, overhead, price,
    grossProfit, grossMargin: price ? grossProfit / price : 0, profitAfterOverhead, marginAfterOverhead: profitAfterOverhead == null ? null : price ? profitAfterOverhead / price : 0,
    billing: { hours: allHours, billRate: q.billRate, billed: allHours * q.billRate, laborCost: rate, atCost: allHours * rate },
    complete, incomplete,
    caveat: complete ? '' : `Incomplete: ${incomplete.length} item${incomplete.length > 1 ? 's have' : ' has'} no price (or only part of one). Every cost total is the known subtotal, and the gross profit and profit after overhead are at most the figures shown.`,
    ties, furniture: furnitureComparison(p), definitions: DEFINITIONS,
  };
}

/** Each bed and case piece: the standards it's priced from beside its engineering takeoff (internal cost only). */
function furnitureComparison(p: Project): FurnitureComparison[] {
  const q = quoteOf(p), tax = p.settings.purchaseTax, rate = q.laborCost;
  const one = (piece: string, kind: 'bed' | 'case', std: { hours: { hours: number }[]; materials: { cost: number }[] }, e: ReturnType<typeof engineerCase>): FurnitureComparison => {
    const sm = std.materials.reduce((t, m) => t + m.cost, 0) * (1 + tax), sh = std.hours.reduce((t, h) => t + h.hours, 0);
    const em = e.cost.lines.filter((l) => !/^Labor/.test(l.label)).reduce((t, l) => t + l.cost, 0) * (1 + tax);
    const unknown = e.cost.lines.filter((l) => l.missing).map((l) => `${l.label}: ${l.missing}`);
    const standards = { materials: sm, hours: sh, labor: sh * rate, total: sm + sh * rate };
    const engineering = { materials: em, hours: e.hours, labor: e.hours * rate, total: em + e.hours * rate, complete: !unknown.length, unknown };
    return { piece, kind, standards, engineering, difference: engineering.total - standards.total, scope: 'The standards price the whole piece (layout, building, sanding, finishing, delivery) from the shop’s rates; the engineering takeoff prices its own components, bought parts and priced hardware, and only the joinery, milling and fitting hours. Not like for like: a comparison, never a price.' };
  };
  return [
    ...bedsOf(p).map((b) => one(b.name, 'bed', bedEstimate(b, p), engineerBed(b, p))),
    ...casesOf(p).map((c) => one(c.name, 'case', caseEstimate(c, p), engineerCase(c, p))),
  ];
}

export const DEFINITIONS: Record<string, string> = {
  directCost: 'Total estimated direct project cost: every category above (materials and their tax, labor at cost, subcontractors at their cost to the shop, other direct expenses). It is the quote engine’s own cost (estimate.json manufacturingCost). Excludes overhead and profit.',
  overhead: 'Allocated overhead: every labor hour at the shop’s overhead rate. Not in the direct cost; not in the selling price’s calculation (the multiplier or markup covers it).',
  price: 'Customer selling price: the quote’s total, after workload, adjustment and rounding. Unchanged by this reconciliation.',
  grossProfit: 'Estimated gross profit: the selling price less the direct cost. Gross margin: that over the price.',
  profitAfterOverhead: 'Estimated profit after allocated overhead: gross profit less allocated overhead.',
  billing: 'Labor billed (hours × the bill rate) is how method B prices labor, for comparison; the costs use the labor cost.',
  furniture: 'Furniture engineering takeoffs are internal: they are set beside the standards for comparison and never change the price.',
  tables: 'Tables and benches are priced from their standards; their engineering has no internal cost takeoff, so they have no comparison row.',
};

/** Whether a job has furniture with no engineering comparison (tables). */
export const tablesWithoutComparison = (p: Project) => furnitureOf(p).length;
