// Planning the new shop and the CNC: what they add each month, in the books and in cash, and what the
// business then has to sell to stay ahead, in a conservative, an expected and an optimistic case.
//
// Accounting expense and cash are kept apart: depreciation is an expense but not cash; a loan's
// principal is cash but not an expense (only its interest is); equipment bought outright is cash on
// day one and an expense only as it depreciates. Working capital is cash tied up, not an expense.

export interface CapexItem { id: string; label: string; amount: number; /** Years it's depreciated over (straight line). */ lifeYears: number; /** Paid for by the loan rather than cash. */ financed: boolean }
export interface Loan { principal: number; ratePct: number; termMonths: number }
export interface ScenarioCase { /** Projects sold a month. */ projectsPerMonth: number; grossMarginPct: number; avgProjectValue: number; /** Manufacturing-only work a month ($), on top of projects. */ productionRevenue?: number }
export interface Scenario {
  id: string;
  name: string;
  /** YYYY-MM the new shop starts costing money. */
  start: string;
  capex: CapexItem[];
  /** Added each month. */
  monthly: { occupancy: number; utilities: number; insurance: number; marketing: number; maintenance: number; software: number; other: number };
  /** Tooling and consumables, by CNC hour. */
  toolingPerCncHour: number;
  consumablesPerCncHour: number;
  loan: Loan | null;
  workingCapital: number;
  capacity: {
    /** Hours the owner works a month, all of it, and the share of it that goes to billable production now and with the CNC. */
    ownerHoursPerMonth: number;
    productionShareBefore: number;
    productionShareAfter: number;
    /** Revenue an hour of the owner's production time brings in, now and with the CNC. */
    revenuePerProductionHourBefore: number;
    revenuePerProductionHourAfter: number;
    /** CNC hours a month expected in the expected case (scaled by sales in the others). */
    cncHoursPerMonth: number;
  };
  /** Today's business without the expansion, a month (from the baseline): revenue and fixed costs, for the incremental view. */
  base: { revenue: number; grossMarginPct: number; fixedMonthly: number; ownerPay: number };
  cases: { conservative: ScenarioCase; expected: ScenarioCase; optimistic: ScenarioCase };
  notes?: string;
}

export const newScenario = (id: string, base?: Partial<Scenario['base']>): Scenario => ({
  id, name: 'New shop with CNC', start: new Date().toISOString().slice(0, 7),
  capex: [
    { id: 'cnc', label: '5×10 CNC router', amount: 0, lifeYears: 7, financed: true },
    { id: 'dust', label: 'Dust collection and air', amount: 0, lifeYears: 7, financed: false },
    { id: 'buildout', label: 'Shop build-out and electrical', amount: 0, lifeYears: 10, financed: false },
  ],
  monthly: { occupancy: 0, utilities: 0, insurance: 0, marketing: 0, maintenance: 0, software: 0, other: 0 },
  toolingPerCncHour: 0, consumablesPerCncHour: 0, loan: null, workingCapital: 0,
  capacity: { ownerHoursPerMonth: 200, productionShareBefore: 0.6, productionShareAfter: 0.6, revenuePerProductionHourBefore: 0, revenuePerProductionHourAfter: 0, cncHoursPerMonth: 40 },
  base: { revenue: 0, grossMarginPct: 40, fixedMonthly: 0, ownerPay: 0, ...base },
  cases: { conservative: { projectsPerMonth: 1, grossMarginPct: 35, avgProjectValue: 0 }, expected: { projectsPerMonth: 1.5, grossMarginPct: 40, avgProjectValue: 0 }, optimistic: { projectsPerMonth: 2, grossMarginPct: 45, avgProjectValue: 0 } },
});

const r2 = (v: number) => Math.round(v * 100) / 100;
/** Monthly payment on a loan. */
export function loanPayment(l: Loan): number {
  if (!l.principal || !l.termMonths) return 0;
  const i = l.ratePct / 100 / 12;
  return i ? (l.principal * i) / (1 - (1 + i) ** -l.termMonths) : l.principal / l.termMonths;
}
/** Month by month: interest and principal. */
export function amortize(l: Loan): { interest: number; principal: number; balance: number }[] {
  const pay = loanPayment(l), i = l.ratePct / 100 / 12;
  let bal = l.principal;
  const out = [];
  for (let m = 0; m < l.termMonths && bal > 0.005; m++) { const int = bal * i; const pr = Math.min(bal, pay - int); bal -= pr; out.push({ interest: int, principal: pr, balance: bal }); }
  return out;
}

export interface CaseResult {
  name: 'conservative' | 'expected' | 'optimistic';
  /** Revenue a month as sold, and what the owner's hours can actually produce (the lower counts). */
  revenueSold: number;
  revenueCapacity: number;
  revenue: number;
  capacityLimited: boolean;
  grossProfit: number;
  cncHours: number;
  /** Added a month in the books (fixed, depreciation, year-one interest, tooling and consumables). */
  addedExpense: number;
  /** Added cash out a month (fixed, the loan payment, tooling and consumables: no depreciation). */
  addedCash: number;
  operatingProfit: number;
  /** Cash a month after everything, the owner's pay included, in year one. */
  cashFlow: number;
  /** Month by month cumulative cash against not expanding, from the one-time cash out. */
  cumulative: number[];
  /** Months until the expansion has paid back its one-time cash, or null if not within ten years. */
  paybackMonths: number | null;
}
export interface ScenarioResult {
  oneTimeCash: number;
  downPayment: number;
  depreciationMonthly: number;
  loanPayment: number;
  interestYear1Monthly: number;
  principalYear1Monthly: number;
  addedFixedMonthly: number;
  /** Fixed costs a month in the books and in cash (the variable CNC costs are per case). */
  addedExpenseFixed: number;
  addedCashFixed: number;
  /** Revenue a month to cover what the expansion adds (in the books, and in cash), at the expected margin. */
  incrementalBreakEven: number;
  incrementalCashBreakEven: number;
  /** Revenue a month for the whole business to break even with the owner paid, and the projects that takes. */
  totalBreakEven: number;
  projectsNeeded: number;
  incrementalProjects: number;
  cases: CaseResult[];
  warnings: string[];
}

export function runScenario(s: Scenario, horizon = 120): ScenarioResult {
  const fixed = Object.values(s.monthly).reduce((t, v) => t + (v || 0), 0);
  const dep = s.capex.reduce((t, c) => t + (c.amount && c.lifeYears ? c.amount / (c.lifeYears * 12) : 0), 0);
  const financed = s.capex.filter((c) => c.financed).reduce((t, c) => t + c.amount, 0);
  const cashBought = s.capex.filter((c) => !c.financed).reduce((t, c) => t + c.amount, 0);
  const loan = s.loan && s.loan.principal > 0 ? s.loan : null;
  const downPayment = Math.max(0, financed - (loan?.principal ?? 0));
  const oneTimeCash = cashBought + downPayment + (s.workingCapital || 0);
  const sched = loan ? amortize(loan) : [];
  const y1 = sched.slice(0, 12);
  const int1 = y1.length ? y1.reduce((t, x) => t + x.interest, 0) / 12 : 0;
  const pr1 = y1.length ? y1.reduce((t, x) => t + x.principal, 0) / 12 : 0;
  const pay = loan ? loanPayment(loan) : 0;
  const addedExpenseFixed = fixed + dep + int1;
  const addedCashFixed = fixed + (y1.length ? pay * (y1.length / 12) : 0);
  const gmE = s.cases.expected.grossMarginPct / 100;
  const perCnc = (s.toolingPerCncHour || 0) + (s.consumablesPerCncHour || 0);
  const expRevenue = s.cases.expected.projectsPerMonth * s.cases.expected.avgProjectValue + (s.cases.expected.productionRevenue ?? 0);
  const cncPerDollar = expRevenue ? s.capacity.cncHoursPerMonth / expRevenue : 0;
  // Each CNC hour's tooling and consumables come off the margin: the effective margin on revenue
  const gmNet = (gm: number) => gm - cncPerDollar * perCnc;
  const be = (cost: number, gm: number) => (gm > 0 ? r2(cost / gm) : Infinity);
  const ownerPay = s.base.ownerPay || 0;
  const totalBE = be(s.base.fixedMonthly + ownerPay + addedExpenseFixed, gmNet(gmE));
  const avgP = s.cases.expected.avgProjectValue;
  const cap = s.capacity;
  const caseOf = (name: CaseResult['name']): CaseResult => {
    const c = s.cases[name];
    const gm = c.grossMarginPct / 100;
    const revenueSold = c.projectsPerMonth * c.avgProjectValue + (c.productionRevenue ?? 0);
    const revenueCapacity = cap.revenuePerProductionHourAfter > 0 ? cap.ownerHoursPerMonth * cap.productionShareAfter * cap.revenuePerProductionHourAfter : Infinity;
    const revenue = Math.min(revenueSold, revenueCapacity);
    const cncHours = revenue * cncPerDollar;
    const variable = cncHours * perCnc;
    const grossProfit = revenue * gm - variable;
    const addedExpense = addedExpenseFixed + variable;
    const addedCash = addedCashFixed + variable;
    const operatingProfit = grossProfit - s.base.fixedMonthly - addedExpense;
    const cashFlow = grossProfit - s.base.fixedMonthly - ownerPay - addedCash;
    // Against staying as is: the base business's cash a month
    const baseCash = s.base.revenue * (s.base.grossMarginPct / 100) - s.base.fixedMonthly - ownerPay;
    const cumulative: number[] = [];
    let acc = -oneTimeCash, payback: number | null = null;
    for (let m = 0; m < horizon; m++) {
      const loanCash = sched[m] ? pay : 0;
      const cash = grossProfit - s.base.fixedMonthly - ownerPay - fixed - variable - loanCash;
      acc += cash - baseCash;
      cumulative.push(r2(acc));
      if (payback == null && acc >= 0) payback = m + 1;
    }
    return { name, revenueSold: r2(revenueSold), revenueCapacity: Number.isFinite(revenueCapacity) ? r2(revenueCapacity) : revenueCapacity, revenue: r2(revenue), capacityLimited: revenueSold > revenueCapacity, grossProfit: r2(grossProfit), cncHours: r2(cncHours), addedExpense: r2(addedExpense), addedCash: r2(addedCash), operatingProfit: r2(operatingProfit), cashFlow: r2(cashFlow), cumulative, paybackMonths: payback };
  };
  const cases = (['conservative', 'expected', 'optimistic'] as const).map(caseOf);
  const warnings: string[] = [];
  for (const c of cases) {
    if (c.capacityLimited) warnings.push(`${c.name[0].toUpperCase() + c.name.slice(1)}: sales of ${Math.round(c.revenueSold).toLocaleString('en-US')} a month are more than the owner’s production hours can build (${Math.round(c.revenueCapacity).toLocaleString('en-US')}).`);
    if (c.cashFlow < 0) warnings.push(`${c.name[0].toUpperCase() + c.name.slice(1)}: cash runs short by ${Math.round(-c.cashFlow).toLocaleString('en-US')} a month in year one, the owner’s pay and the loan included.`);
    if (c.paybackMonths == null) warnings.push(`${c.name[0].toUpperCase() + c.name.slice(1)}: doesn’t pay back within ten years.`);
  }
  if (cap.productionShareAfter > 0.8) warnings.push('More than 80% of the owner’s hours as production leaves little for selling, estimating, design and the books.');
  if (!oneTimeCash && !financed) warnings.push('No equipment costs entered yet.');
  return {
    oneTimeCash: r2(oneTimeCash), downPayment: r2(downPayment), depreciationMonthly: r2(dep), loanPayment: r2(pay), interestYear1Monthly: r2(int1), principalYear1Monthly: r2(pr1),
    addedFixedMonthly: r2(fixed), addedExpenseFixed: r2(addedExpenseFixed), addedCashFixed: r2(addedCashFixed),
    incrementalBreakEven: be(addedExpenseFixed, gmNet(gmE)), incrementalCashBreakEven: be(addedCashFixed, gmNet(gmE)),
    totalBreakEven: totalBE, projectsNeeded: avgP ? r2(totalBE / avgP) : Infinity, incrementalProjects: avgP ? r2(be(addedExpenseFixed, gmNet(gmE)) / avgP) : Infinity,
    cases, warnings,
  };
}
