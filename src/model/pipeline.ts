// The sales pipeline: each inquiry from first contact to sold or lost, and what the numbers say about
// keeping a one-person shop (and its new overhead) busy: how many inquiries become quotes and quotes
// become sales, the average job, how long a sale takes, which lead sources bring the revenue and the
// profit, how many inquiries a month it takes to fill the shop, and the sold work ahead. Warnings when
// the sales coming in won't cover the overhead or keep the owner's hours full.

export type Qualification = 'new' | 'qualified' | 'not a fit';
export type Consultation = 'none' | 'scheduled' | 'done';
export type LeadOutcome = 'open' | 'sold' | 'lost';
export const LOST_REASONS = ['Price', 'Timing', 'Went with another shop', 'Project cancelled', 'No response', 'Not a fit for us', 'Other'] as const;
export const PROJECT_TYPES = ['Kitchen', 'Built-ins', 'Bath vanity', 'Closet', 'Library or office', 'Mudroom', 'Millwork and trim', 'Furniture', 'Commercial', 'Manufacturing only', 'Other'] as const;

/** The lead's own record, kept with the client's information. */
export interface Lead {
  inquiryOn?: string;
  projectType?: string;
  estValue?: number;
  qualification?: Qualification;
  consultation?: Consultation;
  consultationOn?: string;
  quoteOn?: string;
  quoteValue?: number;
  followUp?: string;
  outcome?: LeadOutcome;
  outcomeOn?: string;
  lostReason?: string;
}

/** One lead as the pipeline counts it (from a job's summary, or a manufacturing order). */
export interface LeadRow {
  key: string;
  name: string;
  source: string;
  projectType?: string;
  inquiryOn?: string;
  qualification?: Qualification;
  consultation?: Consultation;
  quoteOn?: string;
  quoteValue?: number;
  estValue?: number;
  followUp?: string;
  outcome: LeadOutcome;
  outcomeOn?: string;
  lostReason?: string;
  /** Contract revenue when sold, and profit once known (the job's costs complete). */
  revenue?: number;
  profit?: number;
  /** Sold and not finished. */
  inBacklog?: boolean;
  /** Owner hours left in it, when in the backlog. */
  hoursLeft?: number;
  /** How it was sold: presented (in person, a package, the portal), how many design alternatives and upgrades were shown, a 3D walk-through; the proposal viewed. */
  presented?: number;
  alternativesShown?: number;
  optionsOffered?: number;
  threeD?: boolean;
  viewed?: boolean;
}

export interface EffectRow { group: string; quoted: number; sold: number; closeRate: number; avgValue: number }
/**
 * Whether presenting helps: close rate and average contract among decided quotes, presented against
 * not, and with several design alternatives against one. Says when the numbers are too few to mean much.
 */
export function presentationEffect(rows: LeadRow[]): { rows: EffectRow[]; note: string } {
  const decided = rows.filter((r) => (r.quoteOn || r.quoteValue || r.outcome === 'sold') && r.outcome !== 'open');
  const make = (group: string, f: (r: LeadRow) => boolean): EffectRow => {
    const g = decided.filter(f), sold = g.filter((r) => r.outcome === 'sold');
    const vals = sold.map((r) => r.revenue ?? r.quoteValue ?? 0).filter((v) => v > 0);
    return { group, quoted: g.length, sold: sold.length, closeRate: g.length ? sold.length / g.length : 0, avgValue: vals.length ? vals.reduce((t, v) => t + v, 0) / vals.length : 0 };
  };
  const out = [
    make('Presented (in person, package or portal)', (r) => (r.presented ?? 0) > 0),
    make('Not presented', (r) => !(r.presented ?? 0)),
    make('Two or more design alternatives', (r) => (r.alternativesShown ?? 0) > 1),
    make('One design', (r) => (r.alternativesShown ?? 0) <= 1),
    make('Optional upgrades offered', (r) => (r.optionsOffered ?? 0) > 0),
  ];
  const few = out.slice(0, 2).some((g) => g.quoted < 5);
  return { rows: out, note: few ? 'Fewer than five decided quotes on a side: too few to say whether presenting changes the result yet.' : 'Compared over every decided quote on record; other things differ between jobs too, so read it as a pointer, not proof.' };
}

const days = (a: string, b: string) => Math.round((new Date(`${b}T12:00`).getTime() - new Date(`${a}T12:00`).getTime()) / 864e5);
const pct = (a: number, b: number) => (b ? a / b : 0);
const addMonths = (d: string, n: number) => { const x = new Date(`${d}T12:00`); x.setMonth(x.getMonth() + n); return x.toISOString().slice(0, 10); };

export interface SourceRow { source: string; inquiries: number; quoted: number; sold: number; revenue: number; profit: number; profitKnown: number; closeRate: number; avgValue: number }
export interface PipelineReport {
  windowFrom: string;
  inquiries: number;
  quoted: number;
  sold: number;
  lost: number;
  open: number;
  inquiryToQuote: number;
  quoteToSale: number;
  inquiryToSale: number;
  avgValue: number;
  avgCycleDays: number | null;
  bySource: SourceRow[];
  lostReasons: { reason: string; count: number }[];
  /** Quotes out, by value and weighted by the close rate. */
  openQuotes: { count: number; value: number; weighted: number };
  backlog: { value: number; hours: number; weeks: number | null };
  /** Revenue sold a month over the window. */
  soldPerMonth: number;
  /** Inquiries a month over the window, and what it takes to sell the revenue needed. */
  inquiriesPerMonth: number;
  needed?: { revenue: number; sales: number; quotes: number; inquiries: number };
  followUps: { key: string; name: string; on: string; overdue: boolean }[];
  warnings: string[];
}

/**
 * The pipeline over the last `months` months (by inquiry date, else quote date). `target` is the
 * revenue a month the business needs (break-even, or the plan); `productionHoursPerWeek` the owner's
 * production hours, for the backlog in weeks.
 */
export function pipelineReport(rows: LeadRow[], today: string, opts: { months?: number; target?: number; productionHoursPerWeek?: number; minBacklogWeeks?: number } = {}): PipelineReport {
  const months = opts.months ?? 12;
  const from = addMonths(today, -months);
  const dateOf = (r: LeadRow) => r.inquiryOn ?? r.quoteOn ?? r.outcomeOn;
  const inWin = rows.filter((r) => { const d = dateOf(r); return d && d >= from && d <= today; });
  const quotedRows = inWin.filter((r) => r.quoteOn || r.quoteValue || r.outcome === 'sold');
  const soldRows = inWin.filter((r) => r.outcome === 'sold');
  const lostRows = inWin.filter((r) => r.outcome === 'lost');
  const decided = quotedRows.filter((r) => r.outcome !== 'open');
  const q2s = pct(soldRows.length, decided.length);
  const i2q = pct(quotedRows.length, inWin.length);
  const vals = soldRows.map((r) => r.revenue ?? r.quoteValue ?? 0).filter((v) => v > 0);
  const avgValue = vals.length ? vals.reduce((t, v) => t + v, 0) / vals.length : 0;
  const cycles = soldRows.filter((r) => r.inquiryOn && r.outcomeOn).map((r) => days(r.inquiryOn!, r.outcomeOn!)).filter((d) => d >= 0);
  const src = new Map<string, SourceRow>();
  for (const r of inWin) {
    const k = r.source.trim() || 'Not recorded';
    const s = src.get(k) ?? { source: k, inquiries: 0, quoted: 0, sold: 0, revenue: 0, profit: 0, profitKnown: 0, closeRate: 0, avgValue: 0 };
    s.inquiries++;
    if (r.quoteOn || r.quoteValue || r.outcome === 'sold') s.quoted++;
    if (r.outcome === 'sold') { s.sold++; s.revenue += r.revenue ?? r.quoteValue ?? 0; if (r.profit != null) { s.profit += r.profit; s.profitKnown++; } }
    src.set(k, s);
  }
  const bySource = [...src.values()].map((s) => ({ ...s, closeRate: pct(s.sold, s.quoted), avgValue: s.sold ? s.revenue / s.sold : 0 })).sort((a, b) => b.revenue - a.revenue || b.inquiries - a.inquiries);
  const lr = new Map<string, number>();
  for (const r of lostRows) lr.set(r.lostReason || 'Not recorded', (lr.get(r.lostReason || 'Not recorded') ?? 0) + 1);
  const open = rows.filter((r) => r.outcome === 'open' && (r.quoteOn || r.quoteValue));
  const openValue = open.reduce((t, r) => t + (r.quoteValue ?? r.estValue ?? 0), 0);
  const back = rows.filter((r) => r.inBacklog);
  const backValue = back.reduce((t, r) => t + (r.revenue ?? r.quoteValue ?? 0), 0);
  const backHours = back.reduce((t, r) => t + (r.hoursLeft ?? 0), 0);
  const weeks = opts.productionHoursPerWeek ? backHours / opts.productionHoursPerWeek : null;
  const soldPerMonth = soldRows.reduce((t, r) => t + (r.revenue ?? r.quoteValue ?? 0), 0) / months;
  const inquiriesPerMonth = inWin.length / months;
  const needed = opts.target && avgValue && q2s && i2q ? { revenue: opts.target, sales: opts.target / avgValue, quotes: opts.target / avgValue / q2s, inquiries: opts.target / avgValue / q2s / i2q } : undefined;
  const followUps = rows.filter((r) => r.outcome === 'open' && r.followUp).map((r) => ({ key: r.key, name: r.name, on: r.followUp!, overdue: r.followUp! < today })).sort((a, b) => a.on.localeCompare(b.on));
  const warnings: string[] = [];
  const $ = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;
  if (opts.target && soldPerMonth < opts.target) warnings.push(`Sales over the last ${months} months average ${$(soldPerMonth)} a month, short of the ${$(opts.target)} a month the business needs.`);
  if (needed && inquiriesPerMonth < needed.inquiries) warnings.push(`It takes about ${needed.inquiries.toFixed(1)} inquiries a month at the current conversion rates; there have been ${inquiriesPerMonth.toFixed(1)}.`);
  if (weeks != null && weeks < (opts.minBacklogWeeks ?? 6)) warnings.push(`Sold work fills about ${weeks.toFixed(1)} weeks of the owner’s production time.`);
  if (inWin.length >= 5 && inWin.filter((r) => !r.source.trim()).length / inWin.length > 0.3) warnings.push('Over a third of inquiries have no lead source: the revenue by source isn’t reliable.');
  if (followUps.some((f) => f.overdue)) warnings.push(`${followUps.filter((f) => f.overdue).length} follow-up${followUps.filter((f) => f.overdue).length === 1 ? '' : 's'} overdue.`);
  return {
    windowFrom: from, inquiries: inWin.length, quoted: quotedRows.length, sold: soldRows.length, lost: lostRows.length, open: inWin.filter((r) => r.outcome === 'open').length,
    inquiryToQuote: i2q, quoteToSale: q2s, inquiryToSale: pct(soldRows.length, inWin.length), avgValue, avgCycleDays: cycles.length ? cycles.reduce((t, d) => t + d, 0) / cycles.length : null,
    bySource, lostReasons: [...lr.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
    openQuotes: { count: open.length, value: openValue, weighted: openValue * q2s }, backlog: { value: backValue, hours: backHours, weeks },
    soldPerMonth, inquiriesPerMonth, ...(needed ? { needed } : {}), followUps, warnings,
  };
}
