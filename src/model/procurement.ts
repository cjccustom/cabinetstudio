// Purchases for a job: what the design needs from each supplier (from the order lists Cabinet Studio
// already makes: Eagle's doors, fronts and boxes, Blum hardware, mouldings, sheet goods, face frame and
// solid lumber), kept as a purchase record from requirement to delivery: the supplier, the job (its
// stable key) and the design it was worked out from, each item and quantity, estimated and actual cost,
// the order confirmation, when it's expected, what's come in, backorders and differences. Nothing is
// ever ordered from here: a record is the shop's own note of an order placed by hand.
import type { Project } from './types';
import { uid } from './defaults';
import { eagleRequests, requestTitle } from './eagleRequest';
import { hardwareOrder } from './hardware';
import { moldingOrder, profileLabel, supplierName } from './moldings';
import { cutStock, defaultCutlist, optimizerParts } from './cutlist';
import { optimize } from './optimizer';
import { boardsToBuy, feetOf, jobSolidStock, SOLID_LUMBER } from './solidStockUse';
import { designFingerprint } from './revisions';
import { priceQuote } from './quote';

export type PurchaseStatus = 'draft' | 'ordered' | 'confirmed' | 'partial' | 'received' | 'cancelled';
export const purchaseStatusLabel: Record<PurchaseStatus, string> = { draft: 'To order', ordered: 'Ordered', confirmed: 'Confirmed', partial: 'Partly in', received: 'All in', cancelled: 'Cancelled' };
export interface PurchaseItem {
  /** Stable within the record: what the design calls it (so a confirmation can be matched to it). */
  key: string;
  desc: string;
  qty: number;
  unit?: string;
  /** Estimated cost of the line (before tax). */
  estCost: number;
  /** As confirmed by the supplier: quantity and cost. */
  confirmedQty?: number;
  confirmedCost?: number;
  /** In so far. */
  receivedQty?: number;
}
export interface Purchase {
  id: string;
  /** Where it belongs in the cost reconciliation's categories (CS-625); unset: shown as not assigned. */
  category?: import('./costReconciliation').CostCategory;
  /** The job: its stable key (the client folder's Dropbox id, else the design's own id). */
  jobKey: string;
  jobName: string;
  supplier: string;
  /** The design it was worked out from, and the alternative. */
  fingerprint: string;
  altName?: string;
  items: PurchaseItem[];
  status: PurchaseStatus;
  /** The supplier's order or confirmation number. */
  confirmation?: string;
  orderedOn?: string;
  expectedOn?: string;
  receivedOn?: string;
  /** What the order actually cost (the invoice), when known; else the confirmed or estimated cost stands. */
  actualCost?: number;
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

/** The job's key: the same one everywhere (purchases, costs, summaries, schedule). */
export const jobKeyOf = (p: Project) => p.dropbox?.id ?? p.projectId ?? p.name;

/** What the design needs, supplier by supplier, as draft purchases (nothing ordered). */
export function requirements(p: Project, at = Date.now()): Purchase[] {
  const fp = designFingerprint(p);
  const job = { jobKey: jobKeyOf(p), jobName: p.name, fingerprint: fp, ...(p.alts?.length ? { altName: p.altName ?? 'Design A' } : {}) };
  const draft = (supplier: string, items: PurchaseItem[]): Purchase => ({ id: uid('po'), ...job, supplier, items, status: 'draft', createdAt: at, updatedAt: at });
  const out: Purchase[] = [];
  // Eagle: one record for all its requests, a line per size
  const eagle = eagleRequests(p);
  const mats = priceQuote(p).materials;
  const eagleCost = (re: RegExp) => mats.filter((m) => re.test(m.label)).reduce((t, m) => t + m.cost, 0);
  if (eagle.length) {
    const items: PurchaseItem[] = eagle.flatMap((r) => r.lines.map((l, i) => ({ key: `eagle:${r.kind}:${i}:${l.join('x')}`, desc: `${requestTitle[r.kind]}: ${l.slice(0, -2).join(' ')}`.trim(), qty: Number(l[r.kind === 'boxes' ? 1 : 2]) || 1, estCost: 0 })));
    const total = eagleCost(/^Eagle/);
    const n = items.reduce((t, x) => t + x.qty, 0) || 1;
    for (const x of items) x.estCost = Math.round((total * x.qty / n) * 100) / 100;
    out.push(draft('Eagle Woodworking', items));
  }
  const hw = hardwareOrder(p);
  if (hw.lines.length) out.push(draft('Woodworker Express', [...hw.lines.map((l) => ({ key: `wwe:${l.part.sku}`, desc: `${l.part.part} ${l.part.description}`, qty: l.qty, estCost: Math.round(l.total * 100) / 100 })),
    // Restrictors aren't in the price list: a line to order and price, never left off
    ...(hw.restrictors.length ? [{ key: 'wwe:restrictor', desc: 'Hinge opening restrictor to suit the hinges (part number and price to confirm)', qty: hw.restrictors.length, estCost: 0 }] : [])]));
  const molds = moldingOrder(p);
  const bySupplier = new Map<string, PurchaseItem[]>();
  for (const m of molds) bySupplier.set(supplierName[m.supplier], [...(bySupplier.get(supplierName[m.supplier]) ?? []), { key: `mold:${m.num}`, desc: `${profileLabel(m.profile)} (${m.species})`, qty: m.feet, unit: 'lf', estCost: Math.round(m.cost * 100) / 100 }]);
  for (const [s, items] of bySupplier) out.push(draft(s, items));
  const data = p.cutlist ?? defaultCutlist(p);
  const sheets = optimize(optimizerParts(p, data), cutStock(p, data), data.options).filter((m) => m.sheets.length);
  if (sheets.length) out.push(draft('Sheet goods', sheets.map((m) => ({ key: `sheet:${m.material}`, desc: `${m.material}`, qty: m.sheets.length, unit: 'sheets', estCost: Math.round(m.sheets.reduce((t, sh) => t + sh.stock.price, 0) * 100) / 100 }))));
  // Solid lumber board by board, over every width the supplier stocks (the cutting plan, spares included)
  const solid = boardsToBuy(jobSolidStock(p));
  if (solid.length) out.push(draft(SOLID_LUMBER, solid.map((l) => ({ key: `lumber:${l.species}:${l.size}:${l.l}`, desc: `${l.species} ${l.size}, ${feetOf(l.l)}${l.kind === 'rough' ? ' (rough)' : ''}`, qty: l.count, unit: 'boards', estCost: Math.round(l.cost * 100) / 100 }))));
  return out;
}

/** What a record is expected to cost now: what it actually cost, else the confirmed lines, else the estimate. */
export function purchaseCost(x: Purchase): { amount: number; basis: 'actual' | 'confirmed' | 'estimate' } {
  if (x.actualCost != null) return { amount: x.actualCost, basis: 'actual' };
  if (x.items.some((i) => i.confirmedCost != null)) return { amount: x.items.reduce((t, i) => t + (i.confirmedCost ?? i.estCost), 0), basis: 'confirmed' };
  return { amount: x.items.reduce((t, i) => t + i.estCost, 0), basis: 'estimate' };
}

/**
 * A supplier's confirmation (or quote) against what the design needs: lines missing, extra, or with a
 * different quantity, and the cost difference. Matched by key, else by description.
 */
export function reconcile(need: PurchaseItem[], got: { key?: string; desc: string; qty: number; cost?: number }[]): { problems: string[]; costDiff: number } {
  const problems: string[] = [];
  const used = new Set<number>();
  let costDiff = 0;
  for (const n of need) {
    const i = got.findIndex((g, k) => !used.has(k) && (g.key ? g.key === n.key : g.desc.trim().toLowerCase() === n.desc.trim().toLowerCase()));
    if (i < 0) { problems.push(`Not on the confirmation: ${n.qty} × ${n.desc}`); continue; }
    used.add(i);
    const g = got[i];
    if (g.qty !== n.qty) problems.push(`${n.desc}: ${g.qty} confirmed, ${n.qty} needed`);
    if (g.cost != null) costDiff += g.cost - n.estCost;
  }
  got.forEach((g, k) => { if (!used.has(k)) problems.push(`On the confirmation but not needed: ${g.qty} × ${g.desc}`); });
  return { problems, costDiff: Math.round(costDiff * 100) / 100 };
}

/** Receive items (by key and quantity): status follows (partly in, all in); what's short is a backorder. */
export function receive(x: Purchase, got: Record<string, number>, on: string, at = Date.now()): Purchase {
  const items = x.items.map((i) => (got[i.key] ? { ...i, receivedQty: Math.min(i.confirmedQty ?? i.qty, (i.receivedQty ?? 0) + got[i.key]) } : i));
  const all = items.every((i) => (i.receivedQty ?? 0) >= (i.confirmedQty ?? i.qty));
  const any = items.some((i) => (i.receivedQty ?? 0) > 0);
  return { ...x, items, status: all ? 'received' : any ? 'partial' : x.status, receivedOn: all ? on : x.receivedOn, updatedAt: at };
}

/** What's still to come on a record: backordered or not yet in. */
export const backorders = (x: Purchase) => x.status === 'cancelled' ? [] : x.items.filter((i) => (i.receivedQty ?? 0) < (i.confirmedQty ?? i.qty)).map((i) => ({ key: i.key, desc: i.desc, short: (i.confirmedQty ?? i.qty) - (i.receivedQty ?? 0) }));

/** Problems worth showing: drafts for a design that has changed since, orders overdue, short deliveries. */
export function purchaseIssues(list: Purchase[], fingerprints: Record<string, string>, today: string): { id: string; jobKey: string; text: string }[] {
  const out: { id: string; jobKey: string; text: string }[] = [];
  for (const x of list) {
    if (x.status === 'cancelled' || x.status === 'received') continue;
    const fp = fingerprints[x.jobKey];
    if (fp && fp !== x.fingerprint) out.push({ id: x.id, jobKey: x.jobKey, text: `${x.supplier} for ${x.jobName}: worked out from an earlier design; check it against the design now` });
    if (x.expectedOn && x.expectedOn < today && (x.status === 'ordered' || x.status === 'confirmed' || x.status === 'partial')) out.push({ id: x.id, jobKey: x.jobKey, text: `${x.supplier} for ${x.jobName}: expected ${x.expectedOn}, not all in` });
    if (x.status === 'draft') out.push({ id: x.id, jobKey: x.jobKey, text: `${x.supplier} for ${x.jobName}: not ordered yet` });
  }
  return out;
}
