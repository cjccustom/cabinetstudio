// Expense review (7A): posted QuickBooks purchases left uncategorized, put in front of the owner with a
// suggested account for each, to recategorize by hand in QuickBooks. Read-only end to end: nothing here
// writes to QuickBooks, nothing is categorized or posted automatically, and a suggestion is only that.
//
// The data path is the one the shop already has: the read-only financial connector's
// expense_transactions (QuickBooks Purchase records: expenses, checks and card charges), saved as JSON
// and opened here, as the monthly baseline is. These are POSTED transactions. Bank-feed lines still
// waiting "For review" in QuickBooks aren't posted, aren't in the QuickBooks API the connector reads,
// and so aren't here: this review can't see or clear them.
//
// Each purchase is kept by its QuickBooks id, so opening an overlapping or repeated export adds only
// what's new and keeps the owner's decisions; possible duplicates (the same payee and amount a few days
// apart, under different ids) are flagged for a look, never merged. Every import is reconciled
// against the count and total the connector reported. This is a review of one kind of transaction in
// one period, not the complete books, and says nothing about a job's actual profit.

export interface ExpenseItem {
  /** "Purchase:<QuickBooks id>": the key that prevents an item being counted twice. */
  sourceId: string;
  date: string;
  payee: string | null;
  amount: number;
  /** The accounts on its lines, as QuickBooks names them ("Items" for item lines). */
  accounts: string[];
  paidFrom: string | null;
  type: string | null;
  memo: string | null;
}

export interface ExpenseImport {
  source: 'connector';
  tool: 'expense_transactions';
  start: string;
  end: string;
  /** What the connector said it returned, and what was read: they must agree. */
  reportedCount: number;
  reportedTotal: number;
  readCount: number;
  readTotal: number;
  importedAt: number;
  added: number;
  updated: number;
}

export interface ReviewDecision {
  /** open: not looked at; chosen: the owner picked the account to use in QuickBooks; skip: leave it. */
  status: 'open' | 'chosen' | 'skip';
  account?: string;
  note?: string;
  at?: number;
}

export interface ExpenseReview {
  imports: ExpenseImport[];
  items: Record<string, ExpenseItem>;
  decisions: Record<string, ReviewDecision>;
}

export const emptyReview = (): ExpenseReview => ({ imports: [], items: {}, decisions: {} });

const r2 = (v: number) => Math.round(v * 100) / 100;
const isDay = (s: unknown) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** The connector's expense_transactions output, checked and read. Throws on anything else. */
export function readExpenseJson(text: string): { start: string; end: string; count: number; total: number; items: ExpenseItem[] } {
  let j: Record<string, unknown>;
  try { j = JSON.parse(text); } catch { throw new Error('That isn’t JSON. Save the connector’s expense_transactions result as a .json file.'); }
  if (!j || !Array.isArray(j.items) || !isDay(j.start) || !isDay(j.end) || typeof j.count !== 'number' || typeof j.total !== 'number') {
    throw new Error('That isn’t the financial connector’s expense_transactions result (start, end, count, total and items).');
  }
  const items = (j.items as Record<string, unknown>[]).map((r, i) => {
    if (r == null || (typeof r.id !== 'string' && typeof r.id !== 'number') || !isDay(r.date) || typeof r.amount !== 'number') throw new Error(`Item ${i + 1} has no QuickBooks id, date or amount.`);
    return {
      sourceId: `Purchase:${r.id}`, date: r.date as string, payee: typeof r.payee === 'string' ? r.payee : null, amount: r.amount as number,
      accounts: Array.isArray(r.accounts) ? (r.accounts as unknown[]).filter((a): a is string => typeof a === 'string') : [],
      paidFrom: typeof r.paidFrom === 'string' ? r.paidFrom : null, type: typeof r.type === 'string' ? r.type : null, memo: typeof r.memo === 'string' ? r.memo : null,
    };
  });
  return { start: j.start as string, end: j.end as string, count: j.count as number, total: j.total as number, items };
}

/** Whether a read matches its source: the same count and the same total, to the cent. Up to 3,000 per period. */
export function reconcile(read: { count: number; total: number; items: ExpenseItem[] }) {
  const readTotal = r2(read.items.reduce((t, x) => t + x.amount, 0));
  const ids = new Set(read.items.map((x) => x.sourceId));
  return {
    readCount: read.items.length, readTotal,
    countOk: read.items.length === read.count, totalOk: Math.abs(readTotal - r2(read.total)) < 0.005,
    repeatedIds: read.items.length - ids.size,
    capped: read.count >= 3000,
  };
}

/** Add a read to the review: new ids are added, known ids refreshed (QuickBooks may have changed them), decisions kept. */
export function mergeImport(rv: ExpenseReview, read: ReturnType<typeof readExpenseJson>, at = Date.now()): { review: ExpenseReview; imp: ExpenseImport } {
  const items = { ...rv.items };
  let added = 0, updated = 0;
  for (const it of read.items) {
    const was = items[it.sourceId];
    if (!was) added++;
    else if (JSON.stringify(was) !== JSON.stringify(it)) updated++;
    items[it.sourceId] = it;
  }
  const rc = reconcile(read);
  const imp: ExpenseImport = { source: 'connector', tool: 'expense_transactions', start: read.start, end: read.end, reportedCount: read.count, reportedTotal: read.total, readCount: rc.readCount, readTotal: rc.readTotal, importedAt: at, added, updated };
  return { review: { ...rv, items, imports: [...rv.imports, imp] }, imp };
}

const UNCAT = /uncategori[sz]ed|ask my accountant|suspense/i;
/** Posted but not categorized: an uncategorized, ask-my-accountant or suspense account, or no account at all. */
export const isUncategorized = (x: ExpenseItem) => !x.accounts.length || x.accounts.some((a) => UNCAT.test(a));

const payeeKey = (s: string | null) => (s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;

/** Other items that may be the same purchase: same payee and amount, within 3 days, under another id. */
export function possibleDuplicates(x: ExpenseItem, all: ExpenseItem[]): string[] {
  const k = payeeKey(x.payee);
  return all.filter((y) => y.sourceId !== x.sourceId && payeeKey(y.payee) === k && Math.abs(y.amount - x.amount) < 0.005 && days(x.date, y.date) <= 3).map((y) => y.sourceId);
}

export interface Suggestion { account: string; basis: string; from: string[] }
/**
 * A suggested account: the one the same payee's categorized purchases use most (single-account ones
 * only), with the ids it came from. No history, or a tie, gives no suggestion rather than a guess.
 */
export function suggestAccount(x: ExpenseItem, all: ExpenseItem[]): Suggestion | null {
  const k = payeeKey(x.payee);
  if (!k) return null;
  const seen = new Map<string, string[]>();
  for (const y of all) if (y.sourceId !== x.sourceId && payeeKey(y.payee) === k && !isUncategorized(y) && y.accounts.length === 1 && y.accounts[0] !== 'Items') seen.set(y.accounts[0], [...(seen.get(y.accounts[0]) ?? []), y.sourceId]);
  const ranked = [...seen.entries()].sort((a, b) => b[1].length - a[1].length);
  if (!ranked.length || (ranked[1] && ranked[1][1].length === ranked[0][1].length)) return null;
  const [account, from] = ranked[0];
  return { account, from, basis: `${from.length} earlier ${x.payee} purchase${from.length > 1 ? 's' : ''} posted to ${account}` };
}

export interface QueueRow { item: ExpenseItem; suggestion: Suggestion | null; decision: ReviewDecision; duplicates: string[] }
/** The uncategorized posted purchases to review, oldest first. */
export function reviewQueue(rv: ExpenseReview): QueueRow[] {
  const all = Object.values(rv.items);
  return all.filter(isUncategorized).sort((a, b) => a.date.localeCompare(b.date) || a.sourceId.localeCompare(b.sourceId))
    .map((item) => ({ item, suggestion: suggestAccount(item, all), decision: rv.decisions[item.sourceId] ?? { status: 'open' }, duplicates: possibleDuplicates(item, all) }));
}

/** The owner's choices as a CSV, to recategorize by hand in QuickBooks. */
export function reviewCsv(rows: QueueRow[]): string {
  const q = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const head = ['QuickBooks id', 'Date', 'Payee', 'Amount', 'Current account', 'Suggested', 'Decision', 'Account to use', 'Note', 'Possible duplicate of'];
  return [head, ...rows.map((r) => [r.item.sourceId, r.item.date, r.item.payee, r.item.amount.toFixed(2), r.item.accounts.join('; '), r.suggestion?.account, r.decision.status, r.decision.account, r.decision.note, r.duplicates.join('; ')])].map((l) => l.map(q).join(',')).join('\n');
}
