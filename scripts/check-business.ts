// Phase 4, group 6: the owner's business: the financial baseline from a QuickBooks export, shop
// expansion scenarios, the owner's time and the CNC, the sales pipeline, manufacturing-only orders,
// and the read-only financial connector (run against an in-memory store and a stand-in for
// QuickBooks: no real books are read). Synthetic figures only.   npm run check:business
import worker from '../portal/src/worker';
import { finAllowed, FIN_TOOLS } from '../portal/src/fin';
import { flattenReport, plByMonth } from '../portal/src/qbreports';
import { accountsOf, baselineReport, guessClass, monthKey, monthsFrom, parsePlCsv, readBaselineJson } from '../src/model/finance';
import { amortize, loanPayment, newScenario, runScenario, type Scenario } from '../src/model/expansion';
import { activityOf, benchmarks, cncProjection, defaultOwner, ownerHoursLeft, productionHoursPerWeek, timeBreakdown, type MachineRun } from '../src/model/ownerTime';
import { pipelineReport, type LeadRow } from '../src/model/pipeline';
import { advance, newItem, newOrder, orderLead, priceOrder, repeatOrder } from '../src/model/production';
import { checkPlan, defaultCapacity, suggestPlan } from '../src/model/capacity';
import { summarize } from '../src/model/dashboard';
import { sampleProject } from '../src/model/defaults';
import { normalize } from '../src/store';
import { restorePlan, shopBackup, useShop, type Entry, type ShopJob } from '../src/shop/shop';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else passed++; };
const near = (what: string, got: number, want: number, tol = 0.01) => eq(what, Math.abs(got - want) <= tol ? want : got, want);

/* ---------- 6.2 The financial baseline from a QuickBooks export ---------- */
const CSV = `Profit and Loss
Synthetic Carpentry LLC
January - March 2026

Distribution account,Jan 2026,Feb 2026,Mar 2026,Total
Income,,,,
   Sales,"20,000.00","10,000.00","$30,000.00","60,000.00"
Total for Income,"$20,000.00","$10,000.00","$30,000.00","$60,000.00"
Cost of Goods Sold,,,,
   Job Materials,8000,4000,12000,24000
Total for Cost of Goods Sold,8000,4000,12000,24000
Gross Profit,12000,6000,18000,36000
Expenses,,,,
   Payroll Expenses,,,,
      Officer Wages,4000,4000,4000,12000
      Officer Payroll Taxes,300,300,300,900
   Total for Payroll Expenses,4300,4300,4300,12900
   Rent,1500,1500,1500,4500
   Insurance,400,400,400,1200
   Depreciation Expense,200,200,200,600
   Interest Expense,100,100,100,300
   Refunds,"(50.00)",0,0,"(50.00)"
Total for Expenses,6450,6500,6500,19450
Net Operating Income,5550,-500,11500,16550
Other Income,,,,
   Interest Earned,10,10,10,30
Total for Other Income,10,10,10,30
Net Income,5560,-490,11510,16580
`;
{
  const pl = parsePlCsv(CSV);
  eq('6.2 months read from the export', pl.months.join(' '), '2026-01 2026-02 2026-03');
  eq('6.2 account lines (totals, Gross Profit and Net lines left out)', pl.lines.map((l) => l.account).join('|'), 'Sales|Job Materials|Officer Wages|Officer Payroll Taxes|Rent|Insurance|Depreciation Expense|Interest Expense|Refunds|Interest Earned');
  eq('6.2 a sub-account keeps its group', pl.lines.find((l) => l.account === 'Officer Wages')?.group, 'Payroll Expenses');
  eq('6.2 the group closes at its total', pl.lines.find((l) => l.account === 'Rent')?.group, '');
  eq('6.2 dollar signs, commas and brackets read', `${pl.lines[0].values[2]}|${pl.lines.find((l) => l.account === 'Refunds')?.values[0]}`, '30000|-50');
  eq('6.2 owner’s wages, payroll tax, depreciation, interest recognized', ['Officer Wages', 'Officer Payroll Taxes', 'Depreciation Expense', 'Interest Expense', 'Rent', 'Interest Earned'].map((a) => guessClass(pl.lines.find((l) => l.account === a)!)).join(' '), 'ownerWages ownerPayrollTax depreciation interest opex otherIncome');
  eq('6.2 month labels', ['Jan 2026', 'September 2025', '2025-07', '03/2024'].map(monthKey).join(' '), '2026-01 2025-09 2025-07 2024-03');
  const months = monthsFrom(pl, {}, { '2026-01': 1000, '2026-02': 1000, '2026-03': -1000 });
  const r = baselineReport(months, [30000, 50000]);
  const jan = r.months[0];
  eq('6.2 January: revenue, cost of goods, gross profit', `${jan.revenue}|${jan.cogs}|${jan.grossProfit}`, '20000|8000|12000');
  eq('6.2 January: operating expenses apart from owner’s pay, depreciation and interest', jan.opex, 1850);
  eq('6.2 January: profit before the owner, net business profit after W-2 wages and payroll tax', `${jan.profitBeforeOwner}|${jan.netProfit}`, '9860|5560');
  eq('6.2 the net profit agrees with the export’s Net Income line', jan.netProfit, 5560);
  eq('6.2 distributions are cash to the owner, not an expense: net profit unchanged; owner total is wages plus distributions', `${jan.ownerTotal}|${jan.netProfit}`, '5000|5560');
  eq('6.2 cash estimated: net profit plus depreciation less distributions, and said to be estimated', `${jan.cash}|${jan.cashEstimated}`, '4760|true');
  eq('6.2 annual totals', `${r.years[0].year}|${r.years[0].revenue}|${r.years[0].netProfit}|${r.years[0].monthsCounted}`, '2026|60000|16580|3');
  near('6.2 gross margin', r.grossMargin, 0.6, 1e-9);
  near('6.2 fixed costs a month (opex, depreciation, interest, less other income)', r.fixedMonthly, (5650 + 600 + 300 - 30) / 3);
  near('6.2 break-even without paying the owner', r.breakEven, (5650 + 600 + 300 - 30) / 3 / 0.6);
  near('6.2 break-even with the owner’s W-2 pay', r.breakEvenWithOwner, ((5650 + 600 + 300 - 30) / 3 + 4300) / 0.6);
  near('6.2 cash break-even leaves out depreciation', r.cashBreakEven, ((5650 + 300 - 30) / 3 + 4300) / 0.6);
  eq('6.2 seasonality: March above the average month, February below', `${r.seasonality[2].index}|${r.seasonality[1].index}|${r.seasonality[5].years}`, '1.5|0.5|0');
  eq('6.2 average project from sold jobs', r.avgProject?.value, 40000);
  eq('6.2 a short history is said to be rough', r.notes.some((n) => /Only 3 months/.test(n)), true);
  const classed = monthsFrom(pl, { [accountsOf(pl).find((a) => a.account === 'Officer Wages')!.key]: 'exclude' });
  eq('6.2 an account classified by hand overrides the guess', baselineReport(classed).months[0].ownerWages, 0);
  eq('6.2 missing owner pay is pointed out', baselineReport(classed.map((m) => ({ ...m, ownerWages: 0 }))).notes.some((n) => /No owner’s pay/.test(n)), true);
  const j = readBaselineJson(JSON.stringify({ months: ['Jan 2026'], lines: [{ section: 'income', group: '', account: 'Sales', values: [5] }], distributions: { byMonth: { '2026-01': 7 } } }));
  eq('6.2 the connector’s monthly baseline reads too', `${j.pl.months[0]}|${j.distributions['2026-01']}`, '2026-01|7');
  let bad = '';
  try { parsePlCsv('Account,Total\nSales,5\n'); } catch (e) { bad = (e as Error).message; }
  eq('6.2 an export without month columns is refused, saying why', /columns by month/.test(bad), true);
}

/* ---------- 6.3 Shop expansion scenarios ---------- */
{
  const s: Scenario = { ...newScenario('s1', { revenue: 30000, grossMarginPct: 40, fixedMonthly: 5000, ownerPay: 6000 }),
    capex: [{ id: 'cnc', label: 'CNC', amount: 100000, lifeYears: 7, financed: true }, { id: 'dust', label: 'Dust', amount: 12000, lifeYears: 7, financed: false }],
    monthly: { occupancy: 3000, utilities: 500, insurance: 0, marketing: 0, maintenance: 0, software: 0, other: 0 },
    toolingPerCncHour: 5, consumablesPerCncHour: 3, loan: { principal: 100000, ratePct: 0, termMonths: 60 }, workingCapital: 10000,
    capacity: { ownerHoursPerMonth: 200, productionShareBefore: 0.6, productionShareAfter: 0.6, revenuePerProductionHourBefore: 0, revenuePerProductionHourAfter: 0, cncHoursPerMonth: 40 },
    cases: { conservative: { projectsPerMonth: 0.5, grossMarginPct: 35, avgProjectValue: 40000 }, expected: { projectsPerMonth: 1, grossMarginPct: 40, avgProjectValue: 40000 }, optimistic: { projectsPerMonth: 2, grossMarginPct: 40, avgProjectValue: 40000 } } };
  const r = runScenario(s);
  near('6.3 loan payment (0%)', r.loanPayment, 1666.67);
  near('6.3 depreciation a month (straight line)', r.depreciationMonthly, 1333.33);
  eq('6.3 one-time cash: equipment bought outright plus working capital (the financed CNC isn’t cash on day one)', r.oneTimeCash, 22000);
  near('6.3 added in the books: fixed costs plus depreciation (no loan principal)', r.addedExpenseFixed, 4833.33);
  near('6.3 added in cash: fixed costs plus the loan payment (no depreciation)', r.addedCashFixed, 5166.67);
  near('6.3 incremental break-even revenue, the CNC’s tooling and consumables off the margin', r.incrementalBreakEven, 4833.33 / 0.392, 0.05);
  eq('6.3 three cases', r.cases.map((c) => c.name).join(' '), 'conservative expected optimistic');
  eq('6.3 the expected case doesn’t pay back; it’s said', `${r.cases[1].paybackMonths}|${r.warnings.some((w) => /Expected: doesn’t pay back/.test(w))}`, 'null|true');
  eq('6.3 the optimistic case pays back in month 2', r.cases[2].paybackMonths, 2);
  near('6.3 projects a month the whole business needs to break even, the owner paid', r.projectsNeeded, (5000 + 6000 + 4833.33) / 0.392 / 40000, 0.01);
  const withInt = runScenario({ ...s, loan: { principal: 100000, ratePct: 6, termMonths: 60 } });
  const sched = amortize({ principal: 100000, ratePct: 6, termMonths: 60 });
  near('6.3 6% loan: payment', loanPayment({ principal: 100000, ratePct: 6, termMonths: 60 }), 1933.28);
  near('6.3 interest is an expense, principal isn’t: year-one interest in the books', withInt.addedExpenseFixed - r.addedExpenseFixed, sched.slice(0, 12).reduce((t, x) => t + x.interest, 0) / 12);
  near('6.3 the whole payment is cash', withInt.addedCashFixed - 3500, 1933.28);
  near('6.3 the loan is paid off by its last month', sched[sched.length - 1].balance, 0);
  const capped = runScenario({ ...s, capacity: { ...s.capacity, revenuePerProductionHourAfter: 150 } });
  eq('6.3 sales beyond what the owner’s hours can build: capped and said', `${capped.cases[1].revenue}|${capped.cases[1].capacityLimited}|${capped.warnings.some((w) => /more than the owner’s production hours/.test(w))}`, '18000|true|true');
}

/* ---------- 6.4 The owner's time and the CNC ---------- */
{
  const t0 = new Date('2026-11-02T08:00').getTime(), H = 36e5;
  const e = (id: string, phase: Entry['phase'], s: number, h: number, jobId = 'j1'): Entry => ({ id, jobId, phase, start: t0 + s * H, end: t0 + (s + h) * H });
  const entries = [e('a', 'Consult & estimate', 0, 2), e('b', 'Casework', 2, 6), e('c', 'Admin', 8, 2), e('d', 'Rework', 10, 1), e('f', 'CNC run (attended)', 11, 1)];
  const runs: MachineRun[] = [{ id: 'r1', start: t0 + 3 * H, end: t0 + 5 * H, attended: false }, { id: 'r2', start: t0 + 11 * H, end: t0 + 12 * H, attended: true }];
  const b = timeBreakdown(entries, runs, t0, t0 + 7 * 24 * H, defaultOwner);
  eq('6.4 the clock’s tasks as the owner’s activities', ['Design & layout', 'Material run', 'Milling', 'Casework', 'Install', 'Admin', 'CNC setup'].map(activityOf).join(' '), 'design purchasing attended assembly install admin cncSetup');
  eq('6.4 hours: total, production, selling, overhead, rework', `${b.total}|${b.production}|${b.selling}|${b.overhead}|${b.rework}`, '12|7|2|2|1');
  eq('6.4 the CNC: run hours, unattended, and those while the owner was on other work', `${b.machine.hours}|${b.machine.unattended}|${b.machine.concurrent}`, '3|2|2');
  near('6.4 CNC utilization against its weekly hours', b.machine.utilization, 3 / 40);
  eq('6.4 production hours a week from the settings until the clock has a month', JSON.stringify(productionHoursPerWeek(defaultOwner, b)), JSON.stringify({ hours: 36, from: 'settings' }));
  const month = { ...b, weeks: 4, total: 200, productionShare: 0.55 };
  eq('6.4 …then from the clock: the share that really went to production', JSON.stringify(productionHoursPerWeek(defaultOwner, month)), JSON.stringify({ hours: 27.5, from: 'clock' }));
  eq('6.4 hours left over four weeks against the planned load', ownerHoursLeft(defaultOwner, 4, 100).left, 44);
  const p = cncProjection(120, 4, defaultOwner);
  eq('6.4 the CNC’s projected load from sheets', `${p.hours}|${p.capacity}|${p.utilization}`, '36|160|0.225');
  const jobs: ShopJob[] = [{ id: 'old', name: 'Old', client: '', quote: 10000, materials: 0, estHours: 0, status: 'done', createdAt: 0 }, { id: 'new', name: 'New', client: '', quote: 10000, materials: 0, estHours: 0, status: 'done', createdAt: 0 }];
  const be = benchmarks(jobs, [e('o', 'Casework', -24 * 30, 100, 'old'), e('n', 'Casework', 0, 60, 'new')], [{ id: 'm', jobId: 'new', start: t0, end: t0 + 10 * H, attended: false }], '2026-10-15');
  eq('6.4 before and after the CNC: revenue an owner hour and hours per $1,000', `${be.before.revenuePerHour}|${be.after.revenuePerHour.toFixed(1)}|${be.before.hoursPerThousand}|${be.after.hoursPerThousand}|${be.after.machineHours}`, '100|166.7|10|6|10');
  const cap = { ...defaultCapacity, ownerProductionHoursPerWeek: 30 };
  const plan = suggestPlan({ jobKey: 'k', name: 'Solo', left: { shop: 40, finish: 0, install: 0 }, signed: true, released: true, installs: [], purchases: [] }, defaultCapacity, '2027-01-04');
  const chk = checkPlan([{ jobKey: 'k', name: 'Solo', left: { shop: 40, finish: 0, install: 0 }, signed: true, released: true, installs: [], purchases: [] }], { k: plan }, cap, '2026-12-01');
  eq('6.4 one person: a week’s shop and install work held to the owner’s production hours', chk.warnings.some((w) => /the owner has 30 production hours/.test(w.text)), true);
  eq('6.4 …and not when the owner’s hours aren’t set (as before)', checkPlan([{ jobKey: 'k', name: 'Solo', left: { shop: 40, finish: 0, install: 0 }, signed: true, released: true, installs: [], purchases: [] }], { k: plan }, defaultCapacity, '2026-12-01').warnings.length, 0);
}

/* ---------- 6.5 The sales pipeline ---------- */
{
  const L = (key: string, o: Partial<LeadRow>): LeadRow => ({ key, name: key, source: 'Website', outcome: 'open', inquiryOn: '2026-06-01', ...o });
  const rows: LeadRow[] = [
    L('a', { quoteOn: '2026-06-10', quoteValue: 30000, outcome: 'sold', outcomeOn: '2026-07-01', revenue: 30000, profit: 9000 }),
    L('b', { source: 'Referral', quoteOn: '2026-06-10', quoteValue: 50000, outcome: 'sold', outcomeOn: '2026-07-31', revenue: 50000, inBacklog: true, hoursLeft: 120 }),
    L('c', { source: 'Referral', quoteOn: '2026-06-10', outcome: 'sold', outcomeOn: '2026-08-30', revenue: 40000, inBacklog: true, hoursLeft: 60 }),
    L('d', { quoteOn: '2026-06-10', quoteValue: 20000, outcome: 'lost', lostReason: 'Price' }),
    L('e', { quoteOn: '2026-06-10', quoteValue: 25000, outcome: 'lost', lostReason: 'Price' }),
    L('f', { quoteOn: '2026-06-10', quoteValue: 10000, followUp: '2026-11-01' }),
    L('g', { source: '' }), L('h', { source: 'Houzz' }), L('i', {}), L('j', { inquiryOn: '2024-01-01' }), L('k', {}),
  ];
  const r = pipelineReport(rows, '2026-11-27', { months: 12, target: 20000, productionHoursPerWeek: 30 });
  eq('6.5 inquiries in the window (an old one left out), quoted, sold, lost, open', `${r.inquiries}|${r.quoted}|${r.sold}|${r.lost}|${r.open}`, '10|6|3|2|5');
  eq('6.5 inquiry-to-quote and quote-to-sale (decided quotes only)', `${r.inquiryToQuote}|${r.quoteToSale}`, '0.6|0.6');
  eq('6.5 average project value and sales cycle (days)', `${r.avgValue}|${r.avgCycleDays}`, '40000|60');
  eq('6.5 revenue and profit by lead source', r.bySource.map((s) => `${s.source}:${s.revenue}:${s.sold}/${s.quoted}`).join(' '), 'Referral:90000:2/2 Website:30000:1/4 Not recorded:0:0/0 Houzz:0:0/0');
  eq('6.5 lost reasons counted', `${r.lostReasons[0].reason}:${r.lostReasons[0].count}`, 'Price:2');
  near('6.5 inquiries a month needed to sell the target', r.needed!.inquiries, 20000 / 40000 / 0.6 / 0.6);
  eq('6.5 sold backlog in the owner’s production weeks', `${r.backlog.value}|${r.backlog.hours}|${r.backlog.weeks}`, '90000|180|6');
  eq('6.5 open quotes weighted by the close rate', `${r.openQuotes.value}|${r.openQuotes.weighted}`, '10000|6000');
  eq('6.5 warnings: sales short of the target, too few inquiries, a follow-up overdue', `${r.warnings.some((w) => /short of the \$20,000/.test(w))}|${r.warnings.some((w) => /inquiries a month/.test(w))}|${r.warnings.some((w) => /follow-up overdue/.test(w))}`, 'true|true|true');
  eq('6.5 enough sales: no shortfall warning', pipelineReport(rows, '2026-11-27', { target: 5000 }).warnings.some((w) => /short of/.test(w)), false);
  // From a job: the client's lead record and what the job shows
  const p = normalize(sampleProject());
  p.client = { ...(p.client ?? {}), source: 'Referral', metOn: '2026-10-01', lead: { projectType: 'Kitchen', followUp: '2026-12-05', qualification: 'qualified' } } as never;
  const s = summarize(p, 'quote', 1);
  eq('6.5 a job’s summary carries its lead: source, inquiry date (the first meeting), type, follow-up, open', `${s.lead?.source}|${s.lead?.inquiryOn}|${s.lead?.projectType}|${s.lead?.followUp}|${s.lead?.outcome}`, 'Referral|2026-10-01|Kitchen|2026-12-05|open');
  eq('6.5 a job in Not Sold counts as lost', summarize(p, 'notsold', 1).lead?.outcome, 'lost');
}

/* ---------- 6.7 Manufacturing-only orders ---------- */
{
  const o = newOrder({ customer: 'Synthetic Builders', kind: 'doors', source: 'Contractor referral', items: [{ ...newItem('Shaker HDF door'), qty: 10, materialCost: 20, cncMinutes: 6, laborMinutes: 12 }] });
  const pr = priceOrder(o);
  eq('6.7 price: material with markup, machine time, the owner’s time, and setup', `${pr.lines[0].unit}|${pr.worked}|${pr.price}`, '51|570|570');
  eq('6.7 machine hours, owner hours (setup, the attended share of the run, hands-on)', `${pr.cncHours}|${pr.ownerHours}`, '1.5|2.8');
  eq('6.7 what it leaves after material and the owner’s time at cost', pr.contribution, 272);
  eq('6.7 an agreed price stands', priceOrder({ ...o, price: 600 }).price, 600);
  let x = o; const seen: string[] = [];
  for (let i = 0; i < 8; i++) { x = advance(x, '2026-12-01'); seen.push(x.status); }
  eq('6.7 the workflow, with no rooms, portal or install', seen.join(' '), 'ordered cutting ready delivered invoiced paid paid paid');
  eq('6.7 ordered and delivered dates recorded', `${x.orderedOn}|${x.deliveredOn}`, '2026-12-01|2026-12-01');
  const rep = repeatOrder(x);
  eq('6.7 a repeat: same items and rates, a new quote, linked', `${rep.status}|${rep.items.length}|${rep.items[0].id !== x.items[0].id}|${rep.repeatOf === x.id}`, 'quote|1|true|true');
  const lead = orderLead({ ...o, status: 'cutting', orderedOn: '2026-11-20' });
  eq('6.7 an order counts in the pipeline (sold, in the backlog, as manufacturing)', `${lead.outcome}|${lead.inBacklog}|${lead.projectType}|${lead.revenue}`, 'sold|true|Manufacturing only|570');
}

/* ---------- Backup covers the new records ---------- */
{
  const o = newOrder({ customer: 'x' });
  useShop.setState({ runs: { r: { id: 'r', start: 1, end: 2, attended: false } }, orders: { [o.id]: o }, scenarios: { s1: newScenario('s1') }, owner: { hoursPerWeek: 45 }, baseline: { source: 'csv', importedAt: 5, months: [], classes: {} } });
  const b = shopBackup(useShop.getState(), 1);
  eq('backup v3 on: CNC runs, orders, scenarios, owner settings and the baseline', b.version >= 3 && ['runs', 'orders', 'scenarios'].every((k) => Object.keys(b.data[k as never] ?? {}).length === 1) && (b.owner as { hoursPerWeek: number }).hoursPerWeek === 45 && (b.baseline as { importedAt: number }).importedAt === 5, true);
  useShop.setState({ runs: {}, orders: {}, scenarios: {} });
  eq('backup v3: restore brings them back', restorePlan(b).filter((x) => ['runs', 'orders', 'scenarios'].includes(x.kind)).length, 3);
}

/* ---------- 6.1 The read-only financial connector ---------- */
const m = new Map<string, string>();
const KV = {
  async get(k: string, t?: string) { const v = m.get(k); if (v == null) return null; return t === 'json' ? JSON.parse(v) : v; },
  async getWithMetadata(k: string) { return { value: m.get(k) ?? null, metadata: null }; },
  async put(k: string, v: string) { m.set(k, v); },
  async delete(k: string) { m.delete(k); },
  async list({ prefix }: { prefix: string }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; },
};
const far = Date.now() + 365 * 864e5;
m.set('qb', JSON.stringify({ realmId: '42', companyName: 'Synthetic Carpentry LLC', access: 'a', accessExp: far, refresh: 'r', refreshExp: far }));
const env = { PORTAL: KV, SHOP_KEY: 'business-key', QB_CLIENT_ID: 'id', QB_CLIENT_SECRET: 's', QB_ENV: 'sandbox' } as never;
const calls: { method: string; path: string; query: string }[] = [];
const PL = { Header: { ReportName: 'ProfitAndLoss', StartPeriod: '2026-01-01', EndPeriod: '2026-02-28', ReportBasis: 'Accrual', Currency: 'USD' }, Columns: { Column: [{ ColTitle: '' }, { ColTitle: 'Jan 2026' }, { ColTitle: 'Feb 2026' }, { ColTitle: 'Total' }] },
  Rows: { Row: [
    { Header: { ColData: [{ value: 'Income' }] }, Rows: { Row: [{ ColData: [{ value: 'Sales', id: '1' }, { value: '100.00' }, { value: '200.00' }, { value: '300.00' }] }] }, Summary: { ColData: [{ value: 'Total Income' }, { value: '100.00' }, { value: '200.00' }, { value: '300.00' }] } },
    { Header: { ColData: [{ value: 'Expenses' }] }, Rows: { Row: [{ Header: { ColData: [{ value: 'Payroll' }] }, Rows: { Row: [{ ColData: [{ value: 'Officer Wages', id: '9' }, { value: '50' }, { value: '50' }, { value: '100' }] }] }, Summary: { ColData: [{ value: 'Total Payroll' }, { value: '50' }, { value: '50' }, { value: '100' }] } }] }, Summary: { ColData: [{ value: 'Total Expenses' }, { value: '50' }, { value: '50' }, { value: '100' }] } },
    { Summary: { ColData: [{ value: 'Net Income' }, { value: '50' }, { value: '150' }, { value: '200' }] } },
  ] } };
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  if (!url.hostname.includes('quickbooks')) throw new Error(`Unexpected request: ${url.href}`);
  const path = url.pathname.replace(/^\/v3\/company\/42\//, '');
  calls.push({ method: init?.method ?? 'GET', path, query: url.searchParams.get('query') ?? '' });
  const ok = (j: unknown) => new Response(JSON.stringify(j), { headers: { 'content-type': 'application/json' } });
  if (path === 'reports/ProfitAndLoss') return ok(PL);
  if (path === 'query' && /from Account/.test(url.searchParams.get('query') ?? '')) return ok({ QueryResponse: { Account: [{ Id: '30', Name: 'Owner Distributions', AccountType: 'Equity' }] } });
  if (path === 'reports/GeneralLedger') return ok({ Header: {}, Columns: { Column: [{ ColTitle: 'Date' }, { ColTitle: 'Amount' }] }, Rows: { Row: [{ Header: { ColData: [{ value: 'Owner Distributions' }] }, Rows: { Row: [{ ColData: [{ value: '2026-01-15' }, { value: '-1000' }] }, { ColData: [{ value: '2026-02-15' }, { value: '-500' }] }] }, Summary: { ColData: [{ value: 'Total' }, { value: '-1500' }] } }] } });
  if (path === 'query' && /from Purchase/.test(url.searchParams.get('query') ?? '')) return ok({ QueryResponse: { Purchase: [{ Id: '5', TxnDate: '2026-02-02', TotalAmt: 123.45, EntityRef: { name: 'Synthetic Lumber' }, Line: [{ AccountBasedExpenseLineDetail: { AccountRef: { name: 'Job Materials' } } }], PaymentType: 'CreditCard' }] } });
  return ok({});
}) as typeof fetch;

const req = (path: string, init?: RequestInit) => worker.fetch(new Request(`https://portal.test${path}`, init), env);
const form = (o: Record<string, string>) => ({ method: 'POST', body: new URLSearchParams(o) });
// The /fin page signs the owner in first (RC2 owner session): the key once, then the session cookie and the
// page's form token on every later post. The key is never posted with an action.
let ownerSession: { cookie: string; csrf: string } | undefined;
const ownerPost = async (path: string, o: Record<string, string>) => {
  if (!ownerSession) {
    const r = await req(path, form({ key: 'business-key', action: 'list' }));
    const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0];
    const csrf = /name="csrf" value="([^"]+)"/.exec(await r.text())?.[1] ?? '';
    ownerSession = { cookie, csrf };
  }
  return req(path, { method: 'POST', headers: { cookie: ownerSession.cookie }, body: new URLSearchParams({ ...o, csrf: ownerSession.csrf }) });
};
const rpcCall = async (token: string, method: string, params?: unknown) => (await (await req(`/fin/${token}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json()) as { result?: { tools?: { name: string; annotations?: { readOnlyHint?: boolean } }[]; isError?: boolean; content?: { text: string }[]; structuredContent?: Record<string, unknown> }; error?: unknown };

(async () => {
  // The flattening, on its own
  const flat = flattenReport(PL);
  eq('6.1 a report flattened: accounts with their sections, totals marked', flat.lines.map((l) => `${l.section.join('/')}:${l.label}${l.total ? '*' : ''}`).join(' '), 'Income:Sales Income:Total Income* Expenses/Payroll:Officer Wages Expenses/Payroll:Total Payroll* Expenses:Total Expenses* :Net Income*');
  eq('6.1 by month: the Total column left off, sections named', JSON.stringify(plByMonth(flat)), JSON.stringify({ months: ['Jan 2026', 'Feb 2026'], lines: [{ section: 'income', group: '', account: 'Sales', values: [100, 200] }, { section: 'expense', group: 'Payroll', account: 'Officer Wages', values: [50, 50] }] }));
  // Read-only, by construction
  eq('6.1 only GETs of listed reports and SELECTs of listed entities are allowed', [
    finAllowed('GET', 'reports/ProfitAndLoss'), finAllowed('POST', 'reports/ProfitAndLoss'), finAllowed('GET', 'invoice'), finAllowed('POST', 'invoice'), finAllowed('POST', 'payment'),
    finAllowed('GET', 'query', { query: 'select * from Purchase where TxnDate > \'2026-01-01\'' }), finAllowed('GET', 'query', { query: 'select * from Invoice' }), finAllowed('GET', 'query', { query: 'select * from Bill; delete' }), finAllowed('GET', 'reports/Unknown'),
  ].join(' '), 'true false false false false true false false false');
  eq('6.1 every tool is marked read-only; no invoice or payment tool', FIN_TOOLS.every((t) => t.annotations.readOnlyHint && !t.annotations.destructiveHint) && !FIN_TOOLS.some((t) => /invoice|payment|create|record|delete|update|publish/.test(t.name)), true);
  // Access: made with the SHOP_KEY, shown once, kept only as a hash
  eq('6.1 the /fin page asks for the SHOP_KEY', /SHOP_KEY/.test(await (await req('/fin')).text()), true);
  eq('6.1 the wrong key makes nothing', /doesn’t match/.test(await (await req('/fin', form({ key: 'wrong', label: 'Claude', action: 'create' }))).text()) && ![...m.keys()].some((k) => k.startsWith('finacc:')), true);
  const made = await (await ownerPost('/fin', { label: 'Claude', action: 'create' })).text();
  const token = made.match(/\/fin\/([A-Za-z0-9_-]{24,64})/)?.[1] ?? '';
  eq('6.1 an address made with the key', token.length >= 24, true);
  eq('6.1 the token itself isn’t stored, only its hash', [...m.entries()].some(([k, v]) => k.includes(token) || v.includes(token)), false);
  const made2 = await (await ownerPost('/fin', { label: 'ChatGPT', action: 'create' })).text();
  const token2 = made2.match(/\/fin\/([A-Za-z0-9_-]{24,64})/)?.[1] ?? '';
  eq('6.1 an unknown address is a 404, as is the shop key’s own', `${(await req('/fin/notarealtokennotarealtoken00')).status}|${(await req('/fin/business-key')).status}`, '404|404');
  eq('6.1 GET on the connector: 405 (posts only, no event stream)', (await req(`/fin/${token}`)).status, 405);
  const init = await rpcCall(token, 'initialize', { protocolVersion: '2025-06-18' });
  eq('6.1 initialize', JSON.stringify(init.result).includes('cjc-financial-reports'), true);
  const list = await rpcCall(token, 'tools/list');
  eq('6.1 tools listed, all read-only', `${list.result?.tools?.length}|${list.result?.tools?.every((t) => t.annotations?.readOnlyHint)}`, `${FIN_TOOLS.length}|true`);
  const before = calls.length;
  const inv = await rpcCall(token, 'tools/call', { name: 'create_invoice', arguments: { job_id: 'x', kind: 'deposit' } });
  const pay = await rpcCall(token, 'tools/call', { name: 'record_payment', arguments: {} });
  eq('6.1 the shop connector’s invoice and payment tools can’t be called here, and nothing reaches QuickBooks', `${inv.result?.isError}|${pay.result?.isError}|${calls.length - before}`, 'true|true|0');
  const pl = await rpcCall(token, 'tools/call', { name: 'profit_and_loss', arguments: { start_date: '2026-01-01', end_date: '2026-02-28' } });
  eq('6.1 profit and loss through the connector: flattened, a GET with the dates and by month', `${(pl.result?.structuredContent as { lines: unknown[] })?.lines?.length}|${calls.at(-1)?.method}|${calls.at(-1)?.path}`, '6|GET|reports/ProfitAndLoss');
  const base = await rpcCall(token2, 'tools/call', { name: 'monthly_baseline', arguments: { start_date: '2026-01-01', end_date: '2026-02-28' } });
  const bs = base.result?.structuredContent as { lines: unknown[]; distributions: { accounts: string[]; byMonth: Record<string, number> } };
  eq('6.1 monthly baseline: account lines plus the owner’s distributions by month', `${bs?.lines.length}|${bs?.distributions.accounts.join()}|${bs?.distributions.byMonth['2026-01']}|${bs?.distributions.byMonth['2026-02']}`, '2|Owner Distributions|-1000|-500');
  const ex = await rpcCall(token, 'tools/call', { name: 'expense_transactions', arguments: { start_date: '2026-02-01', end_date: '2026-02-28' } });
  eq('6.1 expense transactions: compact, the query bounded by date', `${JSON.stringify((ex.result?.structuredContent as { items: unknown[] }).items[0])}|${/TxnDate >= '2026-02-01' and TxnDate <= '2026-02-28'/.test(calls.at(-1)?.query ?? '')}`, `${JSON.stringify({ id: '5', date: '2026-02-02', payee: 'Synthetic Lumber', amount: 123.45, accounts: ['Job Materials'], paidFrom: null, type: 'CreditCard', memo: null })}|true`);
  const badDate = await rpcCall(token, 'tools/call', { name: 'expense_transactions', arguments: { start_date: "2026-01-01' or 1=1 --", end_date: '2026-02-28' } });
  eq('6.1 a date that isn’t a date never reaches the query (refused or replaced by the default)', calls.some((c) => /or 1=1/.test(c.query)) || !badDate.result, false);
  eq('6.1 every QuickBooks call the connector made was a GET', calls.every((c) => c.method === 'GET'), true);
  // Revoking, and the hourly limit
  const shown = await (await ownerPost('/fin', { action: 'list' })).text();
  eq('6.1 the list shows each address and its use, never a token or figures', /Claude/.test(shown) && /ChatGPT/.test(shown) && !shown.includes(token) && !/123\.45/.test(shown), true);
  const id = shown.match(/value="revoke:([a-f0-9]{12})"/)?.[1] ?? '';
  const hashOfClaude = [...m.keys()].find((k) => k.startsWith('finacc:') && JSON.parse(m.get(k)!).label === 'Claude')!.slice(7, 19);
  await ownerPost('/fin', { action: `revoke:${hashOfClaude}` });
  eq('6.1 revoking one address: it stops, the other still works', `${id.length}|${(await req(`/fin/${token}`, { method: 'POST', body: '{}' })).status}|${(await rpcCall(token2, 'ping')).result ? 'ok' : 'no'}`, '12|404|ok');
  const h2 = [...m.keys()].find((k) => k.startsWith('finacc:'))!.slice(7);
  m.set(`finrate:${h2.slice(0, 16)}:${new Date().toISOString().slice(0, 13)}`, '240');
  const limited = await rpcCall(token2, 'tools/call', { name: 'fin_overview' });
  eq('6.1 past 240 calls an hour: refused', /Too many/.test(limited.result?.content?.[0].text ?? ''), true);
  const log = JSON.parse(m.get('finlog') ?? '[]') as { tool: string; label: string }[];
  eq('6.1 calls logged by address and tool, without figures', log.length > 0 && log.every((l) => l.label && l.tool) && !(m.get('finlog') ?? '').includes('123.45'), true);
  await ownerPost('/fin', { action: 'revoke_all' });
  eq('6.1 revoke all: every address stops', (await req(`/fin/${token2}`, { method: 'POST', body: '{}' })).status, 404);
  globalThis.fetch = realFetch;
  console.log(failed ? `${failed} of ${failed + passed} business checks FAILED` : `All ${passed} business checks passed`);
  if (failed) process.exit(1);
})();
