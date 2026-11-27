// The business's financial baseline, from QuickBooks (the accounting system of record): month by month
// revenue, cost of goods sold, gross profit, operating expenses, the owner's pay, net business profit and
// cash, with annual totals, seasonality, the average project and the monthly break-even revenue.
//
// The figures come from a QuickBooks "Profit and Loss by Month" export (CSV), from the financial
// connector's monthly_baseline (JSON), or typed in. Each account is classified once (revenue, cost of
// goods, operating expense, owner's W-2 wages, owner's payroll taxes, depreciation, interest, other, or
// left out); guesses come from the account's section and name and can be changed. Owner's W-2 wages
// are an expense in the books; distributions and draws are not (they're equity), and are kept apart
// as cash to the owner. Nothing here writes to QuickBooks.

export type PlSection = 'income' | 'cogs' | 'expense' | 'otherIncome' | 'otherExpense';
export type AccountClass = 'revenue' | 'cogs' | 'opex' | 'ownerWages' | 'ownerPayrollTax' | 'depreciation' | 'interest' | 'otherIncome' | 'otherExpense' | 'exclude';
export const accountClassLabel: Record<AccountClass, string> = {
  revenue: 'Revenue', cogs: 'Cost of goods (job costs)', opex: 'Operating expense', ownerWages: 'Owner’s W-2 wages', ownerPayrollTax: 'Owner’s payroll taxes',
  depreciation: 'Depreciation', interest: 'Interest', otherIncome: 'Other income', otherExpense: 'Other expense', exclude: 'Leave out',
};

export interface PlLine { section: PlSection; group: string; account: string; values: number[] }
export interface PlByMonth { months: string[]; lines: PlLine[] }

const SECTION: [RegExp, PlSection][] = [[/^other income/i, 'otherIncome'], [/^other expense/i, 'otherExpense'], [/^(income|revenue|sales)\b/i, 'income'], [/cost of (goods|sales)/i, 'cogs'], [/^expenses?\b/i, 'expense']];
export const plSectionOf = (top: string): PlSection | null => SECTION.find(([re]) => re.test(top.trim()))?.[1] ?? null;

/** A first guess at an account's class, from its section and name. */
export function guessClass(l: { section: PlSection; group?: string; account: string }): AccountClass {
  const n = `${l.group ?? ''} ${l.account}`;
  if (l.section === 'income') return 'revenue';
  if (l.section === 'cogs') return 'cogs';
  if (l.section === 'otherIncome') return 'otherIncome';
  if (/depreciation|amorti[sz]ation/i.test(n)) return 'depreciation';
  if (/interest/i.test(n)) return 'interest';
  if (/officer|owner|shareholder/i.test(n) && /payroll tax|fica|futa|suta|employer tax/i.test(n)) return 'ownerPayrollTax';
  if (/officer|owner|shareholder/i.test(n) && /wage|salar|payroll|compensation/i.test(n)) return 'ownerWages';
  if (/distribution|draw/i.test(n)) return 'exclude';
  return l.section === 'otherExpense' ? 'otherExpense' : 'opex';
}
export const accountKey = (l: { section: PlSection; group?: string; account: string }) => `${l.section}|${l.group ?? ''}|${l.account}`;

const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** "Jan 2025", "January 2025", "2025-01", "01/2025" → "2025-01"; anything else stays as it was. */
export function monthKey(label: string): string {
  const s = label.trim();
  let m = s.match(/^(\d{4})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}`;
  m = s.match(/^([A-Za-z]{3})[a-z]*\.?\s+(\d{4})$/);
  if (m && MON.includes(m[1].toLowerCase())) return `${m[2]}-${String(MON.indexOf(m[1].toLowerCase()) + 1).padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[2]}-${m[1].padStart(2, '0')}`;
  return s;
}

/** One CSV line into fields (quotes, doubled quotes, commas inside quotes). */
export function csvRow(line: string): string[] {
  const out: string[] = [];
  let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur);
  return out;
}
const money = (s: string): number | null => {
  const t = s.trim();
  if (!t) return null;
  const neg = /^\(.*\)$/.test(t) || t.startsWith('-');
  const n = Number(t.replace(/[()$,\s-]/g, ''));
  return Number.isFinite(n) ? (neg ? -n : n) : null;
};

/**
 * A QuickBooks "Profit and Loss" export with a column per month (Reports → Profit and Loss → Display
 * columns by Months → Export to CSV). Section headings set the section; totals, Gross Profit and the
 * Net lines are left out; the Total column is left off.
 */
export function parsePlCsv(text: string): PlByMonth {
  const rows = text.replace(/\r/g, '').split('\n').map(csvRow);
  const head = rows.findIndex((r) => r.slice(1).some((c) => /^\d{4}-\d{2}$/.test(monthKey(c))));
  if (head < 0) throw new Error('No month columns found: export the Profit and Loss with columns by month.');
  const cols = rows[head].map((c, i) => ({ i, m: monthKey(c) })).filter((x) => x.i > 0 && /^\d{4}-\d{2}$/.test(x.m));
  const lines: PlLine[] = [];
  let section: PlSection | null = null;
  const groups: string[] = [];
  for (const r of rows.slice(head + 1)) {
    const label = (r[0] ?? '').trim();
    if (!label) continue;
    const vals = cols.map((c) => money(r[c.i] ?? ''));
    const empty = vals.every((v) => v == null);
    const sec = plSectionOf(label);
    if (empty && sec) { section = sec; groups.length = 0; continue; }
    if (/^total\b/i.test(label)) { const g = label.replace(/^total\s+(for\s+)?/i, ''); const at = groups.lastIndexOf(g); if (at >= 0) groups.length = at; else if (plSectionOf(g)) groups.length = 0; continue; }
    if (/^(gross profit|net (operating |other )?income|net (profit|loss)|net revenue)/i.test(label)) { if (/^net (operating )?income|^net (profit|loss)/i.test(label)) section = null; continue; }
    if (!section) continue;
    if (empty) { groups.push(label); continue; }
    lines.push({ section, group: groups.join(' / '), account: label, values: vals.map((v) => v ?? 0) });
  }
  return { months: cols.map((c) => c.m), lines };
}

/** The financial connector's monthly_baseline result (or anything shaped like it). */
export function readBaselineJson(text: string): { pl: PlByMonth; distributions: Record<string, number> } {
  const j = JSON.parse(text) as { months?: string[]; lines?: PlLine[]; distributions?: { byMonth?: Record<string, number> } };
  if (!Array.isArray(j.months) || !Array.isArray(j.lines)) throw new Error('That isn’t a monthly baseline (months and lines).');
  return { pl: { months: j.months.map(monthKey), lines: j.lines }, distributions: j.distributions?.byMonth ?? {} };
}

/** A month's figures, classified. */
export interface MonthFigures {
  month: string;
  revenue: number;
  cogs: number;
  /** Operating expenses apart from the owner's pay, depreciation and interest. */
  opex: number;
  /** Owner's W-2 wages and the payroll taxes on them (expenses in the books). */
  ownerWages: number;
  ownerPayrollTax: number;
  depreciation: number;
  interest: number;
  otherIncome: number;
  otherExpense: number;
  /** Owner's distributions and draws: equity, not expense; cash to the owner. */
  distributions: number;
  /** The change in the bank accounts, when known (the cash flow statement or balance sheet). */
  cashChange?: number;
}

export interface Baseline { source: 'csv' | 'connector' | 'manual'; importedAt: number; basis?: 'Accrual' | 'Cash'; months: MonthFigures[]; classes: Record<string, AccountClass>; accounts?: { key: string; section: PlSection; group: string; account: string; total: number }[]; /** The account lines as imported, so they can be classified again. */ pl?: PlByMonth }

/** Classify the account lines into each month's figures. */
export function monthsFrom(pl: PlByMonth, classes: Record<string, AccountClass> = {}, distributions: Record<string, number> = {}): MonthFigures[] {
  return pl.months.map((month, i) => {
    const m: MonthFigures = { month, revenue: 0, cogs: 0, opex: 0, ownerWages: 0, ownerPayrollTax: 0, depreciation: 0, interest: 0, otherIncome: 0, otherExpense: 0, distributions: Math.abs(distributions[month] ?? 0) };
    for (const l of pl.lines) {
      const c = classes[accountKey(l)] ?? guessClass(l);
      const v = l.values[i] ?? 0;
      if (c === 'exclude') continue;
      m[c === 'revenue' ? 'revenue' : c] += v;
    }
    return m;
  });
}

const r2 = (v: number) => Math.round(v * 100) / 100;
export interface MonthResult extends MonthFigures {
  grossProfit: number;
  grossMargin: number;
  /** What the business earned before paying the owner anything. */
  profitBeforeOwner: number;
  /** Net business profit, after the owner's W-2 wages and payroll taxes (what QuickBooks calls net income). */
  netProfit: number;
  /** Everything the owner took: W-2 wages (before tax) plus distributions. */
  ownerTotal: number;
  /** Cash: the bank change when known, else net profit plus depreciation less distributions (estimated). */
  cash: number;
  cashEstimated: boolean;
}
const monthResult = (m: MonthFigures): MonthResult => {
  const grossProfit = m.revenue - m.cogs;
  const profitBeforeOwner = grossProfit - m.opex - m.depreciation - m.interest + m.otherIncome - m.otherExpense;
  const netProfit = profitBeforeOwner - m.ownerWages - m.ownerPayrollTax;
  const cash = m.cashChange ?? netProfit + m.depreciation - m.distributions;
  return { ...m, grossProfit: r2(grossProfit), grossMargin: m.revenue ? grossProfit / m.revenue : 0, profitBeforeOwner: r2(profitBeforeOwner), netProfit: r2(netProfit), ownerTotal: r2(m.ownerWages + m.distributions), cash: r2(cash), cashEstimated: m.cashChange == null };
};
const sum = (list: MonthFigures[]): MonthFigures => list.reduce((t, m) => ({ ...t, revenue: t.revenue + m.revenue, cogs: t.cogs + m.cogs, opex: t.opex + m.opex, ownerWages: t.ownerWages + m.ownerWages, ownerPayrollTax: t.ownerPayrollTax + m.ownerPayrollTax, depreciation: t.depreciation + m.depreciation, interest: t.interest + m.interest, otherIncome: t.otherIncome + m.otherIncome, otherExpense: t.otherExpense + m.otherExpense, distributions: t.distributions + m.distributions, ...(m.cashChange != null || t.cashChange != null ? { cashChange: (t.cashChange ?? 0) + (m.cashChange ?? 0) } : {}) }), { month: '', revenue: 0, cogs: 0, opex: 0, ownerWages: 0, ownerPayrollTax: 0, depreciation: 0, interest: 0, otherIncome: 0, otherExpense: 0, distributions: 0 } as MonthFigures);

export interface BaselineReport {
  months: MonthResult[];
  years: (MonthResult & { year: string; monthsCounted: number })[];
  /** Averages over the last 12 months (or as many as there are). */
  avg: MonthResult;
  /** Each calendar month's revenue against the average month (1 = average), from every year there is. */
  seasonality: { month: number; label: string; index: number; years: number }[];
  grossMargin: number;
  /** Fixed costs a month (operating expenses, depreciation, interest, other expense less other income), without and with the owner's W-2 pay. */
  fixedMonthly: number;
  fixedWithOwner: number;
  /** Revenue a month to cover the fixed costs at the gross margin: without paying the owner, with the owner's W-2 pay, and with everything the owner took (pay and distributions). */
  breakEven: number;
  breakEvenWithOwner: number;
  breakEvenWithOwnerTotal: number;
  /** Cash break-even: depreciation is not cash. */
  cashBreakEven: number;
  avgProject?: { value: number; count: number };
  /** What's missing or doubtful, plainly. */
  notes: string[];
}

/** The baseline from the months' figures; projects (sold jobs' values) for the average project. */
export function baselineReport(list: MonthFigures[], projects: number[] = []): BaselineReport {
  const months = [...list].sort((a, b) => a.month.localeCompare(b.month)).map(monthResult);
  const byYear = new Map<string, MonthFigures[]>();
  for (const m of list) { const y = m.month.slice(0, 4); byYear.set(y, [...(byYear.get(y) ?? []), m]); }
  const years = [...byYear.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([year, ms]) => ({ ...monthResult(sum(ms)), year, monthsCounted: ms.length }));
  const last = months.slice(-12);
  const n = Math.max(1, last.length);
  const tot = sum(last);
  const avgFig = Object.fromEntries(Object.entries(tot).map(([k, v]) => [k, typeof v === 'number' ? v / n : v])) as unknown as MonthFigures;
  const avg = monthResult({ ...avgFig, month: 'average' });
  const gm = tot.revenue ? (tot.revenue - tot.cogs) / tot.revenue : 0;
  const fixedMonthly = (tot.opex + tot.depreciation + tot.interest + tot.otherExpense - tot.otherIncome) / n;
  const owner = (tot.ownerWages + tot.ownerPayrollTax) / n;
  const be = (fixed: number) => (gm > 0 ? r2(fixed / gm) : Infinity);
  // Seasonality: each calendar month's average revenue over the average month
  const allAvg = months.length ? months.reduce((t, m) => t + m.revenue, 0) / months.length : 0;
  const seasonality = MON.map((label, i) => {
    const ms = months.filter((m) => Number(m.month.slice(5, 7)) === i + 1);
    const a = ms.length ? ms.reduce((t, m) => t + m.revenue, 0) / ms.length : 0;
    return { month: i + 1, label: label[0].toUpperCase() + label.slice(1), index: allAvg ? r2(a / allAvg) : 0, years: ms.length };
  });
  const notes: string[] = [];
  if (months.length < 12) notes.push(`Only ${months.length} months: averages and break-even are rough until there’s a full year.`);
  if (months.length < 24) notes.push('Seasonality needs two years or more to mean much.');
  if (!tot.ownerWages && !tot.distributions) notes.push('No owner’s pay found: mark the owner’s wage account (or add distributions), or profit will look higher than it is.');
  if (!tot.cogs) notes.push('No cost of goods: if job materials are booked as operating expenses, the gross margin and break-even are off. Mark those accounts as cost of goods.');
  if (months.some((m) => m.cashEstimated)) notes.push('Cash is estimated (net profit plus depreciation less distributions) where the bank change isn’t known; loan payments and equipment bought aren’t in it.');
  const vals = projects.filter((v) => v > 0);
  return {
    months, years, avg, seasonality, grossMargin: gm, fixedMonthly: r2(fixedMonthly), fixedWithOwner: r2(fixedMonthly + owner),
    breakEven: be(fixedMonthly), breakEvenWithOwner: be(fixedMonthly + owner), breakEvenWithOwnerTotal: be(fixedMonthly + owner + tot.distributions / n),
    cashBreakEven: be(fixedMonthly - tot.depreciation / n + owner),
    ...(vals.length ? { avgProject: { value: r2(vals.reduce((t, v) => t + v, 0) / vals.length), count: vals.length } } : {}),
    notes,
  };
}

/** The accounts seen, with their totals, for classifying once. */
export const accountsOf = (pl: PlByMonth) => pl.lines.map((l) => ({ key: accountKey(l), section: l.section, group: l.group, account: l.account, total: r2(l.values.reduce((t, v) => t + v, 0)) }));
