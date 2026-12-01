// A job's money, kept apart by kind so nothing is left out or counted twice:
//   estimate   what the quote engine says the job costs (materials with tax, the finisher and the
//              electrician, extras, hours at the shop's direct labor cost, overhead on those hours),
//              and a copy frozen when the job was signed, for comparing at the end;
//   committed  what's been ordered and not yet paid for (purchase records);
//   actual     what's been paid (expenses entered, or a purchase's actual cost) and the hours on the clock;
//   revenue    the signed contract, approved change orders, and what's been received.
// Labor is costed at the shop's direct labor rate plus overhead per hour, kept apart from what the
// customer is billed. QuickBooks stays the books of record: nothing here posts to it.
import type { Project } from './types';
import { extraHours, extraMaterials, painterCost, priceQuote, quoteOf, unpricedItems } from './quote';
import { purchaseCost, type Purchase } from './procurement';
import { uid } from './defaults';
import { categoryInfo, reconcile, type CostCategory } from './costReconciliation';

export interface CostSettings {
  /** What an hour of shop labor costs the shop (wages and burden), not what's billed. */
  directLaborRate: number;
  /**
   * Overhead (rent, insurance, tools, vehicles...) spread over each labor hour. null: not set up yet
   * (CS-626), and then no profit "after overhead" is shown at all, rather than one equal to gross profit.
   * 0 entered on purpose is a rate of nothing and counts as set.
   */
  overheadPerHour: number | null;
  /**
   * Set when the rate was entered or confirmed on purpose. A 0 saved before "not set" existed (when 0 was
   * the default) is ambiguous: it counts as set only once confirmed.
   */
  overheadConfirmed?: boolean;
}
export const defaultCosts = (p?: Project): CostSettings => ({ directLaborRate: p ? quoteOf(p).laborCost : 45, overheadPerHour: null });
/** Whether an overhead rate has been set up (CS-626). */
export const overheadSet = (c: CostSettings) => typeof c.overheadPerHour === 'number' && Number.isFinite(c.overheadPerHour) && (c.overheadPerHour > 0 || (c.overheadPerHour === 0 && c.overheadConfirmed === true));
/** A 0 rate saved earlier and never confirmed: ask whether it means no overhead or not set yet. */
export const overheadNeedsConfirming = (c: CostSettings) => c.overheadPerHour === 0 && c.overheadConfirmed !== true;
/** The overhead rate to multiply by: nothing when not set (the result is then reported as not available). */
export const overheadRate = (c: CostSettings) => (overheadSet(c) ? c.overheadPerHour! : 0);

/** An expense: material bought outside a purchase record, a subcontractor's bill, anything else; negative for a refund or credit. */
export interface Expense {
  id: string;
  jobKey: string;
  kind: 'material' | 'subcontract' | 'other';
  amount: number;
  /** Paid on (YYYY-MM-DD); unset with `due` set: owed, not paid yet. */
  date?: string;
  due?: string;
  vendor?: string;
  note?: string;
  /** The purchase it pays for: then that purchase's cost isn't counted again. */
  purchaseId?: string;
  /** Where it belongs in the cost reconciliation's categories (CS-625); unset: shown as not assigned. */
  category?: CostCategory;
  createdAt: number;
}
export const newExpense = (jobKey: string, patch: Partial<Expense> = {}): Expense => ({ id: uid('exp'), jobKey, kind: 'material', amount: 0, createdAt: Date.now(), ...patch });

/** Labor categories: hours, costed at the shop's direct labor rate when compared. */
export const LABOR_CATEGORIES = ['shopLabor', 'installLabor', 'delivery'] as const;
type LaborCategory = (typeof LABOR_CATEGORIES)[number];
/** The estimate's cost by reconciliation category (CS-625): amounts for everything but labor, and hours for labor. */
export interface EstimateCategories { amounts: Partial<Record<CostCategory, number>>; hours: Record<LaborCategory, number> }

/** The estimate as the quote engine has it, split by kind. Its parts add up to the quote's own cost. */
export interface Estimate {
  at: number;
  source: 'signed' | 'contract' | 'issued' | 'current';
  /** For an issued estimate: the proposal version it went out with. */
  version?: number;
  altName?: string;
  /** What the customer pays (the quote's total). */
  price: number;
  /** Materials with purchase tax. */
  materials: number;
  /** The finisher's and electrician's cost to the shop. */
  subs: number;
  /** Extras' flat amounts and their materials with tax. */
  extras: number;
  hours: number;
  shopHours: number;
  installHours: number;
  /** Hours at the quote's labor cost (the quote engine's own cost). */
  quoteLabor: number;
  /** What has no price yet (CS-613): with any, the estimated cost is a known subtotal and the profit is at most what's shown. Unset on an estimate frozen before 6.3. */
  unpriced?: string[];
  /** By reconciliation category (CS-625). Unset on an estimate frozen before it: then the categories read as not recorded at sale. */
  categories?: EstimateCategories;
}
function categoriesOf(p: Project): EstimateCategories {
  const R = reconcile(p, { directLaborRate: quoteOf(p).laborCost, overheadPerHour: 0 });
  const amounts: Partial<Record<CostCategory, number>> = {};
  const hours: Record<LaborCategory, number> = { shopLabor: 0, installLabor: 0, delivery: 0 };
  const rate = quoteOf(p).laborCost;
  for (const c of R.categories) {
    if ((LABOR_CATEGORIES as readonly string[]).includes(c.id)) hours[c.id as LaborCategory] = rate ? c.amount / rate : 0;
    else if (c.amount) amounts[c.id] = c.amount;
  }
  return { amounts, hours };
}
export function estimateOf(p: Project, source: Estimate['source'] = 'current', at = Date.now()): Estimate {
  const r = priceQuote(p);
  const q = quoteOf(p);
  const tax = p.settings.purchaseTax;
  const extraH = q.extras.reduce((t, e) => t + extraHours(e), 0);
  const hours = r.shopHours + r.installHours + extraH;
  return {
    at, source, ...(p.alts?.length ? { altName: p.altName ?? 'Design A' } : {}),
    price: r.total,
    materials: r.materialCost,
    subs: painterCost(p, q, r.painter) + (q.electrician ?? 0),
    extras: q.extras.reduce((t, e) => t + e.amount + extraMaterials(e) * (1 + tax), 0),
    hours, shopHours: r.shopHours, installHours: r.installHours + extraH,
    quoteLabor: hours * q.laborCost,
    unpriced: unpricedItems(p, r),
    categories: categoriesOf(p),
  };
}
/** Keep the estimate as it stood when the job was sold, once: later changes to the design don't touch it. */
export const freezeEstimate = (p: Project, source: 'signed' | 'contract', at = Date.now()): Project => (p.estimate ? p : { ...p, estimate: estimateOf(p, source, at) });

/** The estimate as it went out with a proposal version, for the cost comparison until the job is signed. */
export const issuedEstimate = (p: Project, version: number, at = Date.now()): Estimate => ({ ...estimateOf(p, 'issued', at), version });
/** The latest issued proposal version's estimate, if it was recorded. */
export function latestIssued(p: Project): Estimate | undefined {
  const pub = p.portal?.published ?? {};
  const v = Object.keys(pub).map(Number).filter((n) => Number.isFinite(n) && pub[String(n)]?.estimate).sort((x, y) => y - x)[0];
  return v == null ? undefined : pub[String(v)]!.estimate;
}

export interface Revenue { contract: number; changes: number; received: number; source: 'portal' | 'contract' | 'none' }

/** Why the actual costs aren't final yet (CS-623). Blocking gaps keep the actual profit from being shown as final, even with costs marked complete. */
export type GapKind = 'clockOpen' | 'timerRunning' | 'pendingLabor' | 'openOrders' | 'unpaidBills' | 'notMarked' | 'noMaterials' | 'noSubs' | 'noHours';
/** Warnings (not blocking) must be acknowledged one by one before the actual profit is final. */
export interface CostGap { kind: GapKind; text: string; blocking: boolean; acknowledged?: boolean }

/** Which estimate the comparison uses (CS-624): the one frozen when the job was sold, or, with none, the current design's. */
export interface Baseline { kind: 'frozen' | 'issued' | 'current'; source: Estimate['source']; at: number; label: string; version?: number }

export interface LedgerCategory { id: CostCategory; label: string; estimated: number | null; committed: number; actual: number }

export interface Ledger {
  /** The current design's estimate. */
  estimate: Estimate;
  /** The estimate frozen at sale, if any. */
  frozen?: Estimate;
  /** The one the comparison uses, said plainly. */
  baseline: Baseline;
  /** Current minus frozen, when both exist: how far the design has moved since it was sold. Not applied to anything. */
  drift: { price: number; materials: number; subs: number; extras: number; hours: number } | null;
  costs: CostSettings;
  /** Whether an overhead rate is set (CS-626): without one, overhead amounts are 0 and every profit after overhead is null. */
  overheadSet: boolean;
  est: { materials: number; subs: number; extras: number; labor: number; overhead: number; total: number };
  committed: { materials: number; subs: number; other: number };
  actual: { materials: number; subs: number; other: number; hours: number; labor: number; overhead: number; total: number };
  revenue: Revenue & { adjusted: number };
  /** Revenue less direct costs (materials, subcontractors, extras, labor), before any overhead. */
  gross: { estimated: number; projected: number; actual: number | null };
  /** After overhead: null throughout while no overhead rate is set; actual null until the costs are final. */
  profit: { estimated: number | null; projected: number | null; actual: number | null };
  margin: { estimated: number | null; projected: number | null; actual: number | null };
  perHour: { revenue: number | null; profit: number | null };
  variance: { materials: number; subs: number; hours: number; total: number };
  /** By reconciliation category (CS-625): estimated from the baseline (null when it wasn't recorded), committed and actual from records that carry a category. */
  categories: LedgerCategory[];
  /** Spending with no category yet (and clock labor, which isn't split by category). */
  unassigned: { committed: number; actual: number };
  /** Every cost recorded, nothing blocking, the job finished: the actual profit is final. */
  complete: boolean;
  /** The gaps in the actual costs, structured. */
  gaps: CostGap[];
  /** What's missing before the actual costs can be trusted, as sentences (blocking gaps, and warnings that remain after completion). */
  missing: string[];
  /** The estimated cost has every price (CS-613); when false, the estimated and projected profit are at most what's shown. */
  estimateComplete: boolean;
  /** The estimate's items without a price. */
  unpriced: string[];
}

const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * A job's ledger from its design, purchases, expenses, hours and revenue. `pendingHours`: hours on the
 * clock not yet confirmed (provisional, estimated or under review); `timerRunning`: a clock still running
 * on the job. Either keeps the labor, and so the actual profit, from being final (CS-623).
 */
export function jobLedger(a: { p: Project; purchases: Purchase[]; expenses: Expense[]; hours: number; revenue: Revenue; costs?: CostSettings; done?: boolean; costingDone?: boolean; pendingHours?: number; timerRunning?: boolean; acknowledged?: GapKind[] }): Ledger {
  const costs = a.costs ?? defaultCosts(a.p);
  const ohSet = overheadSet(costs);
  const oh = overheadRate(costs);
  const estimate = estimateOf(a.p);
  const issued = latestIssued(a.p);
  const base = a.p.estimate ?? issued ?? estimate;
  const baseline: Baseline = a.p.estimate
    ? { kind: 'frozen', source: a.p.estimate.source, at: a.p.estimate.at, label: `As sold: frozen when the ${a.p.estimate.source === 'signed' ? 'proposal was signed' : 'contract was entered'}, ${dayOf(a.p.estimate.at)}` }
    : issued
      ? { kind: 'issued', source: 'issued', at: issued.at, version: issued.version, label: `As issued: proposal version ${issued.version}, ${dayOf(issued.at)} (not signed yet)` }
      : { kind: 'current', source: 'current', at: estimate.at, label: 'The current design: no proposal was issued with its cost recorded and nothing was frozen at sale, so this moves with the design' };
  const drift = base !== estimate ? { price: estimate.price - base.price, materials: estimate.materials - base.materials, subs: estimate.subs - base.subs, extras: estimate.extras - base.extras, hours: estimate.hours - base.hours } : null;
  const rate = costs.directLaborRate + oh;
  const est = { materials: base.materials, subs: base.subs, extras: base.extras, labor: base.hours * costs.directLaborRate, overhead: base.hours * oh, total: 0 };
  est.total = est.materials + est.subs + est.extras + est.labor + est.overhead;
  // Actual: expenses as entered; a purchase's own actual cost only when no expense pays it (never both)
  const live = a.purchases.filter((x) => x.status !== 'cancelled');
  const paidFor = new Set(a.expenses.filter((e) => e.purchaseId && e.date).map((e) => e.purchaseId));
  const paid = a.expenses.filter((e) => e.date);
  const owed = a.expenses.filter((e) => !e.date && e.due);
  const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((t, x) => t + f(x), 0);
  const priced = live.filter((x) => x.actualCost != null && !paidFor.has(x.id));
  const open = live.filter((x) => x.status !== 'draft' && x.actualCost == null && !paidFor.has(x.id));
  const actualMat = sum(paid.filter((e) => e.kind === 'material'), (e) => e.amount) + sum(priced, (x) => x.actualCost!);
  const actual = { materials: actualMat, subs: sum(paid.filter((e) => e.kind === 'subcontract'), (e) => e.amount), other: sum(paid.filter((e) => e.kind === 'other'), (e) => e.amount), hours: a.hours, labor: a.hours * costs.directLaborRate, overhead: a.hours * oh, total: 0 };
  actual.total = actual.materials + actual.subs + actual.other + actual.labor + actual.overhead;
  // Committed: ordered and not yet paid for or given an actual cost, and every bill owed (material and other bills too)
  const committed = {
    materials: sum(open, (x) => purchaseCost(x).amount) + sum(owed.filter((e) => e.kind === 'material' && !(e.purchaseId && open.some((x) => x.id === e.purchaseId))), (e) => e.amount),
    subs: sum(owed.filter((e) => e.kind === 'subcontract'), (e) => e.amount),
    other: sum(owed.filter((e) => e.kind === 'other'), (e) => e.amount),
  };
  const adjusted = a.revenue.contract + a.revenue.changes;
  // Projected: what's spent and committed, plus what the estimate still expects (never less than the estimate's own share left)
  const left = {
    materials: Math.max(0, est.materials + est.extras - actual.materials - committed.materials),
    subs: Math.max(0, est.subs - actual.subs - committed.subs),
    hours: Math.max(0, base.hours - actual.hours),
  };
  const projectedCost = actual.total + committed.materials + committed.subs + committed.other + left.materials + left.subs + left.hours * rate;
  // What keeps the actual costs from being final (CS-623)
  const gaps: CostGap[] = [];
  const ack = new Set(a.acknowledged ?? []);
  const gap = (kind: GapKind, text: string, blocking: boolean) => gaps.push({ kind, text, blocking, ...(blocking ? {} : { acknowledged: ack.has(kind) }) });
  if (!a.done) gap('clockOpen', 'The job isn’t finished on the shop clock', true);
  if (a.timerRunning) gap('timerRunning', 'A clock is still running on this job', true);
  if ((a.pendingHours ?? 0) > 0) gap('pendingLabor', `${Math.round(a.pendingHours! * 10) / 10} h on the clock aren’t confirmed yet (provisional, estimated or under review)`, true);
  if (open.length) gap('openOrders', `${open.length} order${open.length > 1 ? 's' : ''} without ${open.length > 1 ? 'their' : 'its'} final cost`, true);
  if (owed.length) gap('unpaidBills', `${owed.length} bill${owed.length > 1 ? 's' : ''} owed and not yet paid`, true);
  if (!a.costingDone) gap('notMarked', 'Costs not marked complete', true);
  if (est.materials > 0 && actual.materials <= 0) gap('noMaterials', 'No material costs recorded', false);
  if (est.subs > 0 && actual.subs <= 0) gap('noSubs', 'No finisher or electrician bill recorded', false);
  if (base.hours > 0 && actual.hours <= 0) gap('noHours', 'No hours on the clock', false);
  // Final only with nothing blocking and every warning acknowledged by the owner
  const complete = !gaps.some((g) => g.blocking || !g.acknowledged);
  // An estimate with unpriced items can't give a complete profit (CS-613): the estimate it uses (frozen, or else the current one)
  const unpriced = base.unpriced ?? estimate.unpriced ?? [];
  const missing = [
    ...(unpriced.length ? [`The estimate has ${unpriced.length} item${unpriced.length > 1 ? 's' : ''} without a price (${unpriced.join('; ')}): its cost is a known subtotal, and the estimated and projected profit are at most what's shown`] : []),
    // Once final, the warnings that were acknowledged stay listed (a job can have no material bills of its own), the blocking ones are gone
    ...gaps.filter((g) => !complete || !g.blocking).map((g) => (g.blocking ? g.text : `${g.text} (${g.acknowledged ? 'acknowledged' : 'to acknowledge'})`)),
  ];
  const pct = (v: number | null) => (v == null || !adjusted ? (v == null ? null : 0) : v / adjusted);
  const direct = { est: est.total - est.overhead, projected: projectedCost - (actual.overhead + left.hours * oh), actual: actual.total - actual.overhead };
  const gross = { estimated: adjusted - direct.est, projected: adjusted - direct.projected, actual: complete ? adjusted - direct.actual : null };
  const profit = ohSet
    ? { estimated: adjusted - est.total, projected: adjusted - projectedCost, actual: complete ? adjusted - actual.total : null }
    : { estimated: null, projected: null, actual: null };
  // By category: the baseline's estimate (labor at the direct rate), and records carrying a category
  const bc = base.categories;
  const categories: LedgerCategory[] = (Object.keys(categoryInfo) as CostCategory[]).map((id) => ({
    id, label: categoryInfo[id].label,
    estimated: !bc ? null : (LABOR_CATEGORIES as readonly string[]).includes(id) ? bc.hours[id as LaborCategory] * costs.directLaborRate : bc.amounts[id] ?? 0,
    committed: sum(open.filter((x) => x.category === id), (x) => purchaseCost(x).amount) + sum(owed.filter((e) => e.category === id), (e) => e.amount),
    actual: sum(paid.filter((e) => e.category === id), (e) => e.amount) + sum(priced.filter((x) => x.category === id), (x) => x.actualCost!),
  }));
  const assigned = { committed: sum(categories, (c) => c.committed), actual: sum(categories, (c) => c.actual) };
  return {
    estimate, frozen: a.p.estimate, baseline, drift, costs, overheadSet: ohSet, est, committed, actual,
    revenue: { ...a.revenue, adjusted },
    gross, profit,
    margin: { estimated: pct(profit.estimated), projected: pct(profit.projected), actual: pct(profit.actual) },
    perHour: { revenue: actual.hours ? adjusted / actual.hours : null, profit: actual.hours && profit.actual != null ? profit.actual / actual.hours : null },
    variance: { materials: actual.materials - est.materials - est.extras, subs: actual.subs - est.subs, hours: actual.hours - base.hours, total: actual.total - est.total },
    categories,
    unassigned: { committed: committed.materials + committed.subs + committed.other - assigned.committed, actual: actual.materials + actual.subs + actual.other + actual.labor - assigned.actual },
    complete, gaps, missing,
    estimateComplete: !unpriced.length, unpriced,
  };
}

/** The ledger as structured data for export (CS-625): category ids, the baseline, completeness and overhead status, never labels alone. */
export function ledgerExport(L: Ledger, job: { key: string; name?: string }, at = Date.now()) {
  const r2 = (v: number | null) => (v == null ? null : Math.round(v * 100) / 100);
  return {
    schema: 'cabinet-studio.job-costs/1', exportedAt: new Date(at).toISOString(), job,
    baseline: L.baseline, drift: L.drift,
    overhead: { set: L.overheadSet, ratePerHour: L.overheadSet ? L.costs.overheadPerHour : null, needsConfirming: overheadNeedsConfirming(L.costs) },
    directLaborRate: L.costs.directLaborRate,
    categories: L.categories.map((c) => ({ id: c.id, label: c.label, estimated: r2(c.estimated), committed: r2(c.committed), actual: r2(c.actual) })),
    unassigned: { committed: r2(L.unassigned.committed), actual: r2(L.unassigned.actual) },
    totals: { estimated: r2(L.est.total), committedMaterials: r2(L.committed.materials), committedSubs: r2(L.committed.subs), committedOther: r2(L.committed.other), actual: r2(L.actual.total), hours: r2(L.actual.hours) },
    revenue: { contract: r2(L.revenue.contract), changes: r2(L.revenue.changes), received: r2(L.revenue.received), adjusted: r2(L.revenue.adjusted) },
    gross: { estimated: r2(L.gross.estimated), projected: r2(L.gross.projected), actual: r2(L.gross.actual) },
    profitAfterOverhead: { estimated: r2(L.profit.estimated), projected: r2(L.profit.projected), actual: r2(L.profit.actual) },
    complete: L.complete, estimateComplete: L.estimateComplete,
    gaps: L.gaps.map((g) => ({ kind: g.kind, blocking: g.blocking, ...(g.blocking ? {} : { acknowledged: !!g.acknowledged }), text: g.text })),
  };
}

/* ---------- Across finished jobs ---------- */

export interface JobCategory { construction: 'faceframe' | 'frameless'; finish: 'paint' | 'stain'; kind: string; method: 'saw' | 'cnc' }
/** A job's category for comparing like with like: case construction, finish, what it is, how it's cut. */
export function categoryOf(p: Project): JobCategory {
  const kinds = p.cabinets.map((c) => c.kind);
  const most = (['base', 'wall', 'tall', 'pilaster', 'shelf', 'mantel'] as const).map((k) => [k, kinds.filter((x) => x === k).length] as const).sort((a, b) => b[1] - a[1])[0];
  const kind = p.cabinets.some((c) => c.kind === 'mantel') ? 'Fireplace built-in' : most?.[0] === 'tall' ? 'Built-ins and closets' : p.cabinets.some((c) => c.countertop) ? 'Kitchen and bath' : 'Built-ins';
  return { construction: p.settings.construction ?? 'faceframe', finish: p.settings.finish ?? 'paint', kind, method: p.cutlist?.method === 'cnc' ? 'cnc' : 'saw' };
}

export interface HistoryRow { group: string; jobs: number; estHours: number; actualHours: number; estMaterials: number; actualMaterials: number; hoursRatio: number; materialsRatio: number }

/** Estimated against actual, by category, over finished jobs whose costs are complete. */
export function historyReport(jobs: { name: string; category: JobCategory; ledger: Ledger }[], by: keyof JobCategory): HistoryRow[] {
  const done = jobs.filter((j) => j.ledger.complete);
  const groups = new Map<string, typeof done>();
  for (const j of done) groups.set(String(j.category[by]), [...(groups.get(String(j.category[by])) ?? []), j]);
  return [...groups.entries()].map(([group, js]) => {
    const eh = js.reduce((t, j) => t + (j.ledger.frozen ?? j.ledger.estimate).hours, 0), ah = js.reduce((t, j) => t + j.ledger.actual.hours, 0);
    const em = js.reduce((t, j) => t + j.ledger.est.materials + j.ledger.est.extras, 0), am = js.reduce((t, j) => t + j.ledger.actual.materials, 0);
    return { group, jobs: js.length, estHours: eh, actualHours: ah, estMaterials: em, actualMaterials: am, hoursRatio: eh ? ah / eh : 0, materialsRatio: em ? am / em : 0 };
  });
}

/**
 * Suggested changes to the labor standards: where three or more finished jobs in a category ran over
 * or under their estimated hours by more than a tenth, a factor to bring the standards in line. Only a
 * suggestion: nothing changes until it's approved and applied by hand.
 */
export function laborSuggestions(rows: HistoryRow[], minJobs = 3): { group: string; factor: number; text: string }[] {
  return rows.filter((r) => r.jobs >= minJobs && r.estHours > 0 && Math.abs(r.hoursRatio - 1) > 0.1).map((r) => ({
    group: r.group, factor: Math.round(r.hoursRatio * 100) / 100,
    text: `${r.group}: ${r.jobs} finished jobs took ${Math.round(r.actualHours)} hours against ${Math.round(r.estHours)} estimated (${Math.round((r.hoursRatio - 1) * 100)}%). The labor standards for this kind of work could be ${r.hoursRatio > 1 ? 'raised' : 'lowered'} by about ${Math.round(Math.abs(r.hoursRatio - 1) * 100)}%.`,
  }));
}

/* ---------- Payables and cash flow ---------- */

export interface Payable { jobKey: string; jobName?: string; what: string; amount: number; due: string; basis: 'committed' | 'owed' }
/** What's owed or coming due: orders placed and not yet paid (due when expected, else 30 days after ordering), and bills entered as owed. */
export function payables(purchases: Purchase[], expenses: Expense[], today: string): Payable[] {
  const paidFor = new Set(expenses.filter((e) => e.purchaseId && e.date).map((e) => e.purchaseId));
  const plus30 = (d: string) => { const t = new Date(`${d}T12:00`); t.setDate(t.getDate() + 30); return t.toISOString().slice(0, 10); };
  return [
    ...purchases.filter((x) => x.status !== 'draft' && x.status !== 'cancelled' && !paidFor.has(x.id)).map((x) => ({ jobKey: x.jobKey, jobName: x.jobName, what: `${x.supplier}${x.confirmation ? ` #${x.confirmation}` : ''}`, amount: purchaseCost(x).amount, due: x.expectedOn ?? (x.orderedOn ? plus30(x.orderedOn) : today), basis: 'committed' as const })),
    ...expenses.filter((e) => !e.date && e.due).map((e) => ({ jobKey: e.jobKey, what: `${e.vendor ?? 'Bill'}${e.note ? `: ${e.note}` : ''}`, amount: e.amount, due: e.due!, basis: 'owed' as const })),
  ].sort((a, b) => a.due.localeCompare(b.due));
}

export interface CashMonth { month: string; inActual: number; inExpected: number; outActual: number; outCommitted: number; net: number }
/**
 * Month by month: money in (received, and expected from the receivables) and out (paid, and committed
 * or owed), with the running net of what's expected. "now" holds what's due or invoiced already.
 */
export function cashFlow(a: { received: { amount: number; on: string }[]; expectedIn: { amount: number; month: string }[]; paid: { amount: number; on: string }[]; payables: Payable[] }, today: string): CashMonth[] {
  const m = new Map<string, CashMonth>();
  const at = (k: string) => { if (!m.has(k)) m.set(k, { month: k, inActual: 0, inExpected: 0, outActual: 0, outCommitted: 0, net: 0 }); return m.get(k)!; };
  const month = (d: string) => (d < today.slice(0, 7) ? today.slice(0, 7) : d.slice(0, 7));
  for (const r of a.received) at(r.on.slice(0, 7)).inActual += r.amount;
  for (const e of a.expectedIn) at(e.month === 'now' || !e.month ? today.slice(0, 7) : e.month).inExpected += e.amount;
  for (const x of a.paid) at(x.on.slice(0, 7)).outActual += x.amount;
  for (const x of a.payables) at(month(x.due)).outCommitted += x.amount;
  const out = [...m.values()].sort((x, y) => x.month.localeCompare(y.month));
  for (const x of out) x.net = x.inActual + x.inExpected - x.outActual - x.outCommitted;
  return out;
}
