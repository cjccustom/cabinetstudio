// The owner's time: in a one-person shop the owner is the constraint, so every hour is counted by what
// it went to (selling and estimating, design, buying, CNC setup, attended machining, assembly,
// finishing, installing, the books, rework), apart from the CNC's own run time, which can go on while
// the owner does something else. From the clock: where the hours go, how many of them are production,
// what's left in the coming weeks once the non-production work is allowed for, how busy the CNC is,
// and before-and-after benchmarks across the day the CNC arrived.
import type { Entry, Phase, ShopJob } from '../shop/shop';

export type OwnerActivity = 'consult' | 'estimating' | 'design' | 'engineering' | 'purchasing' | 'materialHandling' | 'cncProgramming' | 'cncSetup' | 'cncLoading' | 'attended' | 'faceFrames' | 'assembly' | 'finishPrep' | 'finishing' | 'delivery' | 'install' | 'admin' | 'marketing' | 'software' | 'maintenance' | 'rework' | 'other';
export const activityLabel: Record<OwnerActivity, string> = {
  consult: 'Consultation', estimating: 'Estimating', design: 'Design', engineering: 'Engineering', purchasing: 'Material purchasing', materialHandling: 'Material handling', cncProgramming: 'CNC programming',
  cncSetup: 'Machine setup', cncLoading: 'CNC loading and unloading', attended: 'Machining (attended)', faceFrames: 'Face frames', assembly: 'Assembly', finishPrep: 'Sanding and prep', finishing: 'Finishing',
  delivery: 'Delivery', install: 'Installation', admin: 'Business administration', marketing: 'Marketing', software: 'Software development', maintenance: 'Shop and equipment maintenance', rework: 'Rework', other: 'Other',
};
/** What each kind of hour is: production (it builds what's sold), selling, or overhead. Rework is production nobody pays for. */
export const activityKind: Record<OwnerActivity, 'production' | 'selling' | 'support' | 'overhead' | 'rework'> = {
  consult: 'selling', estimating: 'selling', design: 'production', engineering: 'production', purchasing: 'support', materialHandling: 'support', cncProgramming: 'production', cncSetup: 'production', cncLoading: 'production',
  attended: 'production', faceFrames: 'production', assembly: 'production', finishPrep: 'production', finishing: 'production', delivery: 'support', install: 'production',
  admin: 'overhead', marketing: 'overhead', software: 'overhead', maintenance: 'overhead', rework: 'rework', other: 'overhead',
};
const BY_PHASE: Record<string, OwnerActivity> = {
  'Design & layout': 'design', 'Material run': 'purchasing', Milling: 'attended', Casework: 'assembly', 'Doors & drawers': 'assembly', Finishing: 'finishing', Install: 'install', Trim: 'install', Other: 'other',
  'Consult & estimate': 'consult', 'CNC setup': 'cncSetup', 'CNC run (attended)': 'attended', 'Finish prep': 'finishPrep', Admin: 'admin', Rework: 'rework',
  Consultation: 'consult', Estimating: 'estimating', Engineering: 'engineering', 'Material handling': 'materialHandling', 'CNC programming': 'cncProgramming', 'CNC loading': 'cncLoading',
  'Face frames': 'faceFrames', Delivery: 'delivery', Marketing: 'marketing', 'Software development': 'software', 'Shop maintenance': 'maintenance', 'Equipment maintenance': 'maintenance',
};
export const activityOf = (ph: Phase | string): OwnerActivity => BY_PHASE[ph] ?? 'other';

/** The CNC's run time, logged apart from the owner's: unattended runs free the owner for other work. */
export interface MachineRun { id: string; jobId?: string; jobKey?: string; orderId?: string; start: number; end: number; attended: boolean; sheets?: number; program?: string; note?: string }

export interface OwnerSettings {
  /** Hours the owner works in a week, everything included. */
  hoursPerWeek: number;
  /** Hours a week that go to selling, estimating, buying and the books, whatever the workload (until the clock shows otherwise). */
  nonProductionPerWeek: number;
  /** Hours a week the CNC could run (attended or not). */
  machineHoursPerWeek: number;
  /** YYYY-MM-DD the CNC started work, for before-and-after benchmarks. */
  cncSince?: string;
  /** Machine time a sheet takes on average, minutes, for projecting CNC load from the designs. */
  minutesPerSheet: number;
  /** Share of a CNC run the owner has to stand at (loading, watching, clearing), 0 to 1. */
  attendedShare: number;
  /** Cash on hand, typed in from the bank or QuickBooks, and when. */
  cash?: { amount: number; asOf: string };
  /** The revenue a month the business needs (from the baseline or the expansion plan), for the pipeline warnings. */
  targetRevenuePerMonth?: number;
  /** When each operating period began (YYYY-MM-DD): Cabinet Studio, the new shop and CNC, established CNC production. */
  periods?: Periods;
}
export interface Periods { studio?: string; shop?: string; cncEstablished?: string }
export const defaultOwner: OwnerSettings = { hoursPerWeek: 50, nonProductionPerWeek: 14, machineHoursPerWeek: 40, minutesPerSheet: 18, attendedShare: 0.3 };
export const ownerOf = (o?: Partial<OwnerSettings> | null): OwnerSettings => ({ ...defaultOwner, ...o });

const H = 36e5;
export interface TimeBreakdown {
  total: number;
  byActivity: Record<OwnerActivity, number>;
  production: number;
  selling: number;
  /** Buying, handling material, delivering: for a project, not building it. */
  support: number;
  overhead: number;
  rework: number;
  /** Share of the owner's hours that were production. */
  productionShare: number;
  weeks: number;
  perWeek: number;
  machine: { hours: number; unattended: number; attended: number; /** Unattended run hours while the owner was on the clock doing something else. */ concurrent: number; utilization: number };
}

/** Where the owner's hours went between two times (ms), with the CNC's run time. */
export function timeBreakdown(entries: Entry[], runs: MachineRun[], from: number, to: number, owner: OwnerSettings): TimeBreakdown {
  const by = Object.fromEntries(Object.keys(activityLabel).map((k) => [k, 0])) as Record<OwnerActivity, number>;
  const clip = (s: number, e: number) => Math.max(0, Math.min(e, to) - Math.max(s, from));
  const own = entries.filter((e) => e.end > from && e.start < to);
  for (const e of own) by[activityOf(e.phase)] += clip(e.start, e.end) / H;
  const total = Object.values(by).reduce((t, v) => t + v, 0);
  const kind = (k: 'production' | 'selling' | 'support' | 'overhead' | 'rework') => (Object.keys(by) as OwnerActivity[]).filter((a) => activityKind[a] === k).reduce((t, a) => t + by[a], 0);
  const rs = runs.filter((r) => r.end > from && r.start < to);
  const runH = rs.reduce((t, r) => t + clip(r.start, r.end) / H, 0);
  const un = rs.filter((r) => !r.attended);
  const unH = un.reduce((t, r) => t + clip(r.start, r.end) / H, 0);
  let concurrent = 0;
  for (const r of un) for (const e of own) concurrent += Math.max(0, Math.min(r.end, e.end, to) - Math.max(r.start, e.start, from)) / H;
  const weeks = Math.max(1 / 7, (to - from) / (7 * 24 * H));
  return {
    total, byActivity: by, production: kind('production'), selling: kind('selling'), support: kind('support'), overhead: kind('overhead'), rework: kind('rework'), productionShare: total ? kind('production') / total : 0,
    weeks, perWeek: total / weeks,
    machine: { hours: runH, unattended: unH, attended: runH - unH, concurrent: Math.min(concurrent, unH), utilization: owner.machineHoursPerWeek ? runH / (owner.machineHoursPerWeek * weeks) : 0 },
  };
}

/**
 * Production hours the owner has in a week: the hours worked less the non-production work. The clock
 * decides once it has a few weeks: the share of hours that went to production then.
 */
export function productionHoursPerWeek(owner: OwnerSettings, recent?: TimeBreakdown): { hours: number; from: 'settings' | 'clock' } {
  if (recent && recent.weeks >= 4 && recent.total >= 40) return { hours: Math.round(owner.hoursPerWeek * recent.productionShare * 10) / 10, from: 'clock' };
  return { hours: Math.max(0, owner.hoursPerWeek - owner.nonProductionPerWeek), from: 'settings' };
}

/** The owner's hours left over the next weeks: production hours available less the planned production load. */
export function ownerHoursLeft(owner: OwnerSettings, weeksAhead: number, plannedHours: number, recent?: TimeBreakdown) {
  const per = productionHoursPerWeek(owner, recent);
  const available = per.hours * weeksAhead;
  return { available, planned: plannedHours, left: available - plannedHours, perWeek: per.hours, from: per.from };
}

/** The CNC's projected load: sheets to cut in the coming weeks at the minutes a sheet takes, against its hours. */
export function cncProjection(sheets: number, weeksAhead: number, owner: OwnerSettings) {
  const hours = (sheets * owner.minutesPerSheet) / 60;
  const capacity = owner.machineHoursPerWeek * weeksAhead;
  return { hours, capacity, utilization: capacity ? hours / capacity : 0, attendedHours: hours * owner.attendedShare };
}

export interface Benchmark { jobs: number; revenue: number; hours: number; productionHours: number; reworkHours: number; revenuePerHour: number; hoursPerThousand: number; machineHours: number }
/**
 * Before and after the CNC: finished jobs (by when their last hour was logged) on each side of the day
 * it arrived, with revenue an owner hour, owner hours per $1,000 sold, rework and machine time.
 */
export function benchmarks(jobs: ShopJob[], entries: Entry[], runs: MachineRun[], since?: string): { before: Benchmark; after: Benchmark; since?: string } {
  const cut = since ? new Date(`${since}T00:00`).getTime() : Infinity;
  const empty = (): Benchmark => ({ jobs: 0, revenue: 0, hours: 0, productionHours: 0, reworkHours: 0, revenuePerHour: 0, hoursPerThousand: 0, machineHours: 0 });
  const before = empty(), after = empty();
  for (const j of jobs.filter((x) => x.status === 'done')) {
    const es = entries.filter((e) => e.jobId === j.id);
    if (!es.length) continue;
    const last = Math.max(...es.map((e) => e.end));
    const b = last >= cut ? after : before;
    b.jobs++; b.revenue += j.quote || 0;
    for (const e of es) { const h = (e.end - e.start) / H; b.hours += h; const k = activityKind[activityOf(e.phase)]; if (k === 'production') b.productionHours += h; if (k === 'rework') b.reworkHours += h; }
    b.machineHours += runs.filter((r) => r.jobId === j.id).reduce((t, r) => t + (r.end - r.start) / H, 0);
  }
  for (const b of [before, after]) { b.revenuePerHour = b.hours ? b.revenue / b.hours : 0; b.hoursPerThousand = b.revenue ? b.hours / (b.revenue / 1000) : 0; }
  return { before, after, ...(since ? { since } : {}) };
}

/* ---------- Across operating periods ---------- */

export const PERIOD_LABELS = ['Before Cabinet Studio', 'With Cabinet Studio', 'New shop and CNC commissioning', 'Established CNC production'] as const;
const dayMs = (d?: string) => (d ? new Date(`${d}T00:00`).getTime() : NaN);
/** Which period a time falls in (0 to 3), from the dates set; a period with no date is skipped. */
export function periodOf(t: number, p: Periods): number {
  const marks = [dayMs(p.studio), dayMs(p.shop), dayMs(p.cncEstablished)];
  let k = 0;
  for (let i = 0; i < 3; i++) if (Number.isFinite(marks[i]) && t >= marks[i]) k = i + 1;
  return k;
}
export interface PeriodRow {
  period: number; label: string;
  ownerHours: number; production: number; nonbillable: number; rework: number; materialHandling: number; machineHours: number;
  /** Jobs finished in the period (by their last hour), with their price, materials, estimated and actual hours. */
  jobs: number; revenue: number; grossProfit: number; estHours: number; actualHours: number;
  revenuePerHour: number; profitPerHour: number; hoursPerThousand: number; estimateRatio: number;
}
/**
 * Productivity in each operating period: the owner's hours (all of them: selling, buying and the books
 * too), what share went to production, rework and material handling, the CNC's hours, and for jobs
 * finished in the period, revenue and gross profit (price less materials) per owner hour, hours per
 * $1,000 and actual against estimated hours. Lower labor needs never change prices by themselves.
 */
export function periodReport(jobs: ShopJob[], entries: Entry[], runs: MachineRun[], periods: Periods): PeriodRow[] {
  const rows: PeriodRow[] = PERIOD_LABELS.map((label, period) => ({ period, label, ownerHours: 0, production: 0, nonbillable: 0, rework: 0, materialHandling: 0, machineHours: 0, jobs: 0, revenue: 0, grossProfit: 0, estHours: 0, actualHours: 0, revenuePerHour: 0, profitPerHour: 0, hoursPerThousand: 0, estimateRatio: 0 }));
  for (const e of entries) {
    const r = rows[periodOf(e.start, periods)];
    const h = (e.end - e.start) / H;
    const a = activityOf(e.phase);
    const k = activityKind[a];
    r.ownerHours += h;
    if (k === 'production') r.production += h;
    else if (k === 'rework') r.rework += h;
    else r.nonbillable += h;
    if (a === 'materialHandling') r.materialHandling += h;
  }
  for (const x of runs) rows[periodOf(x.start, periods)].machineHours += (x.end - x.start) / H;
  for (const j of jobs.filter((x) => x.status === 'done')) {
    const es = entries.filter((e) => e.jobId === j.id);
    if (!es.length) continue;
    const r = rows[periodOf(Math.max(...es.map((e) => e.end)), periods)];
    r.jobs++; r.revenue += j.quote || 0; r.grossProfit += (j.quote || 0) - (j.materials || 0); r.estHours += j.estHours || 0;
    r.actualHours += es.reduce((s, e) => s + (e.end - e.start) / H, 0);
  }
  for (const r of rows) {
    r.revenuePerHour = r.ownerHours ? r.revenue / r.ownerHours : 0;
    r.profitPerHour = r.ownerHours ? r.grossProfit / r.ownerHours : 0;
    r.hoursPerThousand = r.revenue ? r.actualHours / (r.revenue / 1000) : 0;
    r.estimateRatio = r.estHours ? r.actualHours / r.estHours : 0;
  }
  return rows.filter((r) => r.ownerHours > 0 || r.jobs > 0);
}
