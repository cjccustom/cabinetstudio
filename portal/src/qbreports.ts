// QuickBooks reports, made small: a report's nested sections (Income, Cost of Goods Sold, Expenses…)
// flattened to one line per account with its section path and a number per column, and the
// columns' titles. Pure functions, so they're tested on synthetic reports without QuickBooks.

type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface FlatLine {
  /** The sections it sits in, outermost first ("Income", "Expenses", "Payroll"…). */
  section: string[];
  label: string;
  /** An account's or customer's id in QuickBooks, when the report gives one. */
  id?: string;
  values: (number | string | null)[];
  /** A section's total line, not an account. */
  total?: boolean;
}
export interface FlatReport { name: string; period?: { start?: string; end?: string }; basis?: string; currency?: string; columns: string[]; lines: FlatLine[] }

const num = (v: unknown): number | string | null => {
  if (v == null || v === '') return null;
  const n = Number(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : String(v);
};

/** Flatten a QuickBooks report (any of ProfitAndLoss, BalanceSheet, CashFlow, Aged…, CustomerSales…). */
export function flattenReport(r: Raw): FlatReport {
  const h = r?.Header ?? {};
  const columns = ((r?.Columns?.Column ?? []) as Raw[]).map((c) => String(c.ColTitle || c.ColType || ''));
  const lines: FlatLine[] = [];
  const walk = (rows: Raw[] | undefined, section: string[]) => {
    for (const row of rows ?? []) {
      if (row.Header || row.Rows || row.Summary) {
        const title = String(row.Header?.ColData?.[0]?.value ?? row.group ?? '').trim();
        const inner = title ? [...section, title] : section;
        walk(row.Rows?.Row, inner);
        if (row.Summary?.ColData) {
          const cd = row.Summary.ColData as Raw[];
          lines.push({ section: inner, label: String(cd[0]?.value ?? `Total ${title}`), values: cd.slice(1).map((c) => num(c.value)), total: true });
        }
      } else if (row.ColData) {
        const cd = row.ColData as Raw[];
        lines.push({ section, label: String(cd[0]?.value ?? ''), ...(cd[0]?.id ? { id: String(cd[0].id) } : {}), values: cd.slice(1).map((c) => num(c.value)) });
      }
    }
  };
  walk(r?.Rows?.Row, []);
  return { name: String(h.ReportName ?? ''), period: { start: h.StartPeriod, end: h.EndPeriod }, ...(h.ReportBasis ? { basis: String(h.ReportBasis) } : {}), ...(h.Currency ? { currency: String(h.Currency) } : {}), columns: columns.slice(1), lines };
}

/** The sections of a profit and loss, as the app classifies them. */
export type PlSection = 'income' | 'cogs' | 'expense' | 'otherIncome' | 'otherExpense';
const SECTION: [RegExp, PlSection][] = [[/^other income/i, 'otherIncome'], [/^other expense/i, 'otherExpense'], [/^income|^revenue|^sales/i, 'income'], [/cost of (goods|sales)/i, 'cogs'], [/^expense/i, 'expense']];
export const plSectionOf = (top: string): PlSection | null => SECTION.find(([re]) => re.test(top.trim()))?.[1] ?? null;

/** A profit and loss by month as account lines: each account's section and a number per month (the Total column left off). */
export function plByMonth(f: FlatReport): { months: string[]; lines: { section: PlSection; group: string; account: string; values: number[] }[] } {
  const keep = f.columns.map((c, i) => ({ c, i })).filter((x) => !/^total$/i.test(x.c.trim()));
  const lines = f.lines.filter((l) => !l.total && l.section.length).map((l) => {
    const section = plSectionOf(l.section[0]);
    return section ? { section, group: l.section.slice(1).join(' / '), account: l.label, values: keep.map((x) => (typeof l.values[x.i] === 'number' ? (l.values[x.i] as number) : 0)) } : null;
  }).filter((x): x is NonNullable<typeof x> => !!x);
  return { months: keep.map((x) => x.c), lines };
}
