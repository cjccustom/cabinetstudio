// Planning the shop's weeks: each job's remaining hours (its estimate less the hours on the clock), in
// three phases (building in the shop, finishing by the finisher, installing on site), planned by hand
// week by week against the hours the shop and the install crew have. From the plan: the load each
// week, when each supplier's order has to go in (its lead time before the work starts), and what makes
// a plan unrealistic: more hours than there are, work planned before the job is signed, released or its
// materials are in, installs before the shop work is done, a subcontractor away. Appointments already
// on the calendar (installs promised to a client) are never moved: a plan is checked against them.
import type { Purchase } from './procurement';
import type { Phase } from '../shop/shop';

export interface Capacity {
  shopHoursPerWeek: number;
  installHoursPerWeek: number;
  /** Days from ordering to delivery, by supplier (as purchase records name them). */
  leadDays: Record<string, number>;
  /** Subcontractors' weeks away (finisher, electrician): ranges of YYYY-MM-DD. */
  subsAway?: { name: string; from: string; to: string }[];
  /**
   * One person doing both: the owner's production hours a week (hours worked less selling, estimating,
   * buying and the books). When set, shop and install hours together are held to it.
   */
  ownerProductionHoursPerWeek?: number;
}
export const defaultCapacity: Capacity = {
  shopHoursPerWeek: 40, installHoursPerWeek: 24,
  leadDays: { 'Eagle Woodworking': 21, 'Woodworker Express': 5, 'Anderson & McQuaid': 3, 'Brosco': 10, 'Next Day': 2, 'Custom-milled': 14, 'Sheet goods': 3, 'Face frame lumber': 3 },
};
export const capacityOf = (c?: Partial<Capacity> | null): Capacity => ({ ...defaultCapacity, ...c, leadDays: { ...defaultCapacity.leadDays, ...c?.leadDays } });

export type PlanPhase = 'shop' | 'finish' | 'install';
export const planPhaseLabel: Record<PlanPhase, string> = { shop: 'Shop', finish: 'Finishing', install: 'Install' };
/** A phase planned by hand: the Monday it starts and how many weeks it runs. */
export interface PhasePlan { phase: PlanPhase; start: string; weeks: number }
export interface JobPlan { jobKey: string; jobName: string; phases: PhasePlan[]; updatedAt: number }

/** The clock's phases, as planning phases (finishing is the finisher's; design and other work is shop time). */
export const planPhaseOf = (ph: Phase): PlanPhase => (ph === 'Install' || ph === 'Trim' ? 'install' : ph === 'Finishing' ? 'finish' : 'shop');

/** What a job brings to the plan: hours left in each phase, and what has to be true before work starts. */
export interface PlanJob {
  jobKey: string;
  name: string;
  left: Record<PlanPhase, number>;
  signed: boolean;
  released: boolean;
  /** Installs already promised (calendar appointments), YYYY-MM-DD: never moved by the plan. */
  installs: string[];
  purchases: Purchase[];
}

const day = (s: string) => new Date(`${s}T12:00`);
const iso = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (s: string, n: number) => { const d = day(s); d.setDate(d.getDate() + n); return iso(d); };
/** The Monday of a date's week. */
export const weekOf = (s: string) => { const d = day(s); const dow = (d.getDay() + 6) % 7; d.setDate(d.getDate() - dow); return iso(d); };
const weeksIn = (p: PhasePlan) => Array.from({ length: Math.max(1, Math.round(p.weeks)) }, (_, i) => addDays(weekOf(p.start), i * 7));

export interface WeekLoad { week: string; shop: number; install: number; shopCap: number; installCap: number; jobs: { jobKey: string; name: string; phase: PlanPhase; hours: number }[] }
export interface PlanResult { weeks: WeekLoad[]; orderBy: { jobKey: string; supplier: string; by: string; late: boolean }[]; warnings: { jobKey?: string; text: string }[] }

/** The plan checked: load by week, order-by dates, and every reason it won't work as drawn. */
export function checkPlan(jobs: PlanJob[], plans: Record<string, JobPlan>, cap: Capacity, today: string): PlanResult {
  const weeks = new Map<string, WeekLoad>();
  const at = (w: string) => { if (!weeks.has(w)) weeks.set(w, { week: w, shop: 0, install: 0, shopCap: cap.shopHoursPerWeek, installCap: cap.installHoursPerWeek, jobs: [] }); return weeks.get(w)!; };
  const warnings: PlanResult['warnings'] = [];
  const orderBy: PlanResult['orderBy'] = [];
  for (const j of jobs) {
    const plan = plans[j.jobKey];
    const get = (ph: PlanPhase) => plan?.phases.find((x) => x.phase === ph);
    for (const ph of ['shop', 'finish', 'install'] as PlanPhase[]) {
      const pp = get(ph);
      if (!pp) { if (j.left[ph] > 0.5 && ph !== 'finish') warnings.push({ jobKey: j.jobKey, text: `${j.name}: ${Math.round(j.left[ph])} ${planPhaseLabel[ph].toLowerCase()} hours not planned yet` }); continue; }
      const ws = weeksIn(pp);
      // Finishing hours on the clock are the shop's own (a finisher's time isn't on the clock): shop capacity
      for (const w of ws) { const L = at(w); const h = j.left[ph] / ws.length; if (ph === 'install') L.install += h; else L.shop += h; if (h > 0) L.jobs.push({ jobKey: j.jobKey, name: j.name, phase: ph, hours: h }); }
    }
    const shop = get('shop'), finish = get('finish'), install = get('install');
    const end = (p?: PhasePlan) => (p ? addDays(weekOf(p.start), Math.max(1, Math.round(p.weeks)) * 7 - 3) : undefined);
    // Before the work: signed, released, materials in
    if (shop && !j.signed) warnings.push({ jobKey: j.jobKey, text: `${j.name}: shop work planned from ${shop.start} but the job isn’t signed` });
    if (shop && !j.released) warnings.push({ jobKey: j.jobKey, text: `${j.name}: shop work planned from ${shop.start} before the design is released for production` });
    if (shop) for (const x of j.purchases.filter((x) => x.status !== 'cancelled' && x.status !== 'received')) {
      const lead = cap.leadDays[x.supplier] ?? 7;
      const by = addDays(weekOf(shop.start), -lead);
      if (x.status === 'draft') orderBy.push({ jobKey: j.jobKey, supplier: x.supplier, by, late: by < today });
      const arrives = x.expectedOn ?? (x.orderedOn ? addDays(x.orderedOn, lead) : addDays(today > by ? today : by, lead));
      if (arrives > weekOf(shop.start)) warnings.push({ jobKey: j.jobKey, text: `${j.name}: ${x.supplier} ${x.status === 'draft' ? 'can’t' : 'won’t'} be in before shop work starts ${shop.start} (expected ${arrives})` });
    }
    // In order: shop, then finishing, then install
    if (shop && finish && finish.start < (end(shop) ?? '')) warnings.push({ jobKey: j.jobKey, text: `${j.name}: finishing starts before the shop work ends` });
    if (install && (end(finish) ?? end(shop) ?? '') > install.start) warnings.push({ jobKey: j.jobKey, text: `${j.name}: install planned before ${finish ? 'finishing' : 'the shop work'} is done` });
    // Promised installs: the plan has to meet them, never the other way round
    for (const d of j.installs) if ((end(finish) ?? end(shop) ?? '') > d) warnings.push({ jobKey: j.jobKey, text: `${j.name}: the install promised for ${d} comes before the work planned ahead of it is done` });
    for (const s of cap.subsAway ?? []) if (finish && weeksIn(finish).some((w) => w <= s.to && addDays(w, 6) >= s.from)) warnings.push({ jobKey: j.jobKey, text: `${j.name}: finishing planned while ${s.name} is away (${s.from} to ${s.to})` });
  }
  const list = [...weeks.values()].sort((a, b) => a.week.localeCompare(b.week));
  for (const w of list) {
    if (w.shop > w.shopCap + 0.5) warnings.push({ text: `Week of ${w.week}: ${Math.round(w.shop)} shop hours planned, ${w.shopCap} available` });
    if (w.install > w.installCap + 0.5) warnings.push({ text: `Week of ${w.week}: ${Math.round(w.install)} install hours planned, ${w.installCap} available` });
    if (cap.ownerProductionHoursPerWeek != null && w.shop + w.install > cap.ownerProductionHoursPerWeek + 0.5) warnings.push({ text: `Week of ${w.week}: ${Math.round(w.shop + w.install)} hours of shop and install work planned, the owner has ${cap.ownerProductionHoursPerWeek} production hours` });
  }
  for (const o of orderBy) if (o.late) warnings.push({ jobKey: o.jobKey, text: `${o.supplier}: should have been ordered by ${o.by}` });
  return { weeks: list, orderBy: orderBy.sort((a, b) => a.by.localeCompare(b.by)), warnings };
}

/** A first plan for a job (to adjust by hand): the shop phase as many weeks as its hours take at full capacity, then a week's finishing, then the install. */
export function suggestPlan(j: PlanJob, cap: Capacity, from: string): JobPlan {
  const start = weekOf(from);
  const shopW = Math.max(1, Math.ceil(j.left.shop / Math.max(1, cap.shopHoursPerWeek)));
  const finishW = j.left.finish > 0 ? 1 : 0;
  const installW = Math.max(1, Math.ceil(j.left.install / Math.max(1, cap.installHoursPerWeek)));
  const phases: PhasePlan[] = [{ phase: 'shop', start, weeks: shopW }];
  if (finishW) phases.push({ phase: 'finish', start: addDays(start, shopW * 7), weeks: finishW });
  phases.push({ phase: 'install', start: addDays(start, (shopW + finishW) * 7), weeks: installW });
  return { jobKey: j.jobKey, jobName: j.name, phases, updatedAt: Date.now() };
}
