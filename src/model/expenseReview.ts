// Expense review (7A): posted QuickBooks purchases left uncategorized, put in front of the owner with a
// suggested account for each, to recategorize by hand in QuickBooks. Read-only end to end: nothing here
// writes to QuickBooks, nothing is categorized or posted automatically, and a suggestion is only that.
//
// The data path is the one the shop already has: the read-only financial connector's
// expense_transactions (QuickBooks Purchase records: expenses, checks and card charges), saved as JSON
// and opened here, as the monthly baseline is. These are POSTED transactions. Bank-feed lines still
// waiting "For review" in QuickBooks aren't posted, aren't in the QuickBooks API the connector reads,
// and so aren't here.
//
// Import safety (7A closeout):
// - A file is checked whole before anything is kept. A count or total that disagrees with what the
//   connector reported, a repeated id, an amount that isn't a finite number, a date that isn't a real
//   day, a period that runs backwards, or a purchase dated outside the period: the file is refused and
//   the review is left exactly as it was. A file at the connector's 3,000 cap is kept but marked, and
//   the mark is saved with the import so it shows again after a restart.
// - A file that would change purchases already here may be older than what's here (the connector gives
//   no time it was made), so those purchases keep their current version unless the owner says to use
//   the file's. A purchase that does change loses its decision, which has to be made again.
// - A review is one company's workspace. The connector's file doesn't name the company, so the owner
//   names the workspace and confirms each file is from it; a file that does name a company must match.
//   Another company's purchases never go in the same review.
// - Suggestions come only from earlier, single-account, categorized purchases from the same payee. A
//   split purchase (more than one account) gets no suggestion and no single-account choice: its lines
//   are reviewed by hand in QuickBooks.
//
// This is a review of one kind of transaction in one period, not the complete books, and says nothing
// about a job's actual profit.

export interface ExpenseItem {
  /** "Purchase:<QuickBooks id>", unique within the review's one company. */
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
  /** What the connector said it returned, and what was read: they agreed, or the file wasn't kept. */
  reportedCount: number;
  reportedTotal: number;
  readCount: number;
  readTotal: number;
  importedAt: number;
  added: number;
  /** Purchases the file changed (the owner chose the file's version). */
  updated: number;
  /** Purchases the file would have changed, kept as they were. */
  held: number;
  /** Decisions cleared because their purchase changed. */
  invalidated: number;
  /** At the connector's 3,000 cap: the period may hold more than was read. */
  capped: boolean;
}

export interface ReviewDecision {
  /** open: not looked at; chosen: the owner picked the account to use in QuickBooks; skip: leave it. */
  status: 'open' | 'chosen' | 'skip';
  account?: string;
  note?: string;
  at?: number;
}

export interface ExpenseWorkspace {
  /** The company, as the owner names it: one review holds one company's purchases. */
  company: string;
  /** Set when a file named its company; every later file must name the same one. */
  companyId?: string;
  createdAt: number;
}

export interface ExpenseReview {
  workspace: ExpenseWorkspace;
  imports: ExpenseImport[];
  items: Record<string, ExpenseItem>;
  decisions: Record<string, ReviewDecision>;
}

export const newReview = (company: string, at = Date.now()): ExpenseReview => {
  if (!company.trim()) throw new Error('Name the company this review is for.');
  return { workspace: { company: company.trim(), createdAt: at }, imports: [], items: {}, decisions: {} };
};

const r2 = (v: number) => Math.round(v * 100) / 100;
/** A real calendar day, YYYY-MM-DD. */
export const isDay = (s: unknown): s is string => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

export interface ExpenseRead { start: string; end: string; count: number; total: number; company?: string; items: ExpenseItem[] }

/** The connector's expense_transactions output, read as it is. Throws only when it isn't that shape at all; checkImport finds what's wrong in it. */
export function readExpenseJson(text: string): ExpenseRead {
  let j: Record<string, unknown>;
  try { j = JSON.parse(text); } catch { throw new Error('That isn’t JSON. Save the connector’s expense_transactions result as a .json file.'); }
  if (!j || typeof j !== 'object' || !Array.isArray(j.items) || !('start' in j) || !('end' in j) || !('count' in j) || !('total' in j)) {
    throw new Error('That isn’t the financial connector’s expense_transactions result (start, end, count, total and items).');
  }
  const company = typeof j.realmId === 'string' ? j.realmId : typeof j.companyId === 'string' ? j.companyId : undefined;
  const items = (j.items as Record<string, unknown>[]).map((r) => {
    const o = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
    return {
      sourceId: typeof o.id === 'string' || (typeof o.id === 'number' && Number.isFinite(o.id)) ? `Purchase:${o.id}` : '',
      date: typeof o.date === 'string' ? o.date : '', payee: typeof o.payee === 'string' ? o.payee : null,
      amount: typeof o.amount === 'number' ? o.amount : NaN,
      accounts: Array.isArray(o.accounts) ? (o.accounts as unknown[]).filter((a): a is string => typeof a === 'string') : [],
      paidFrom: typeof o.paidFrom === 'string' ? o.paidFrom : null, type: typeof o.type === 'string' ? o.type : null, memo: typeof o.memo === 'string' ? o.memo : null,
    };
  });
  return { start: String(j.start), end: String(j.end), count: Number(j.count), total: Number(j.total), ...(company ? { company } : {}), items };
}

export const CONNECTOR_CAP = 3000;

/** Count and total as read, against what the connector reported. */
export function reconcile(read: ExpenseRead) {
  const amounts = read.items.map((x) => x.amount);
  const readTotal = amounts.every(Number.isFinite) ? r2(amounts.reduce((t, v) => t + v, 0)) : NaN;
  const ids = new Set(read.items.map((x) => x.sourceId));
  return {
    readCount: read.items.length, readTotal,
    countOk: Number.isFinite(read.count) && read.items.length === read.count,
    totalOk: Number.isFinite(read.total) && Number.isFinite(readTotal) && Math.abs(readTotal - r2(read.total)) < 0.005,
    repeatedIds: read.items.length - ids.size,
    capped: read.items.length >= CONNECTOR_CAP || read.count >= CONNECTOR_CAP,
  };
}

/**
 * Everything wrong with a file, before any of it is kept: problems refuse the file whole; warnings
 * (the cap) are kept with the import. `confirmedCompany`: the owner said the file is from this review's company.
 */
export function checkImport(rv: ExpenseReview, read: ExpenseRead, confirmedCompany: boolean): { problems: string[]; warnings: string[] } {
  const problems: string[] = [];
  const warnings: string[] = [];
  const rc = reconcile(read);
  if (!isDay(read.start) || !isDay(read.end)) problems.push('The period’s dates aren’t real days.');
  else if (read.start > read.end) problems.push(`The period runs backwards (${read.start} to ${read.end}).`);
  const bad = (what: string, list: number[]) => { if (list.length) problems.push(`${list.length} purchase${list.length > 1 ? 's have' : ' has'} ${what} (item${list.length > 1 ? 's' : ''} ${list.slice(0, 5).map((i) => i + 1).join(', ')}${list.length > 5 ? '…' : ''}).`); };
  const idx = (f: (x: ExpenseItem) => boolean) => read.items.map((x, i) => (f(x) ? i : -1)).filter((i) => i >= 0);
  bad('no QuickBooks id', idx((x) => !x.sourceId));
  bad('an amount that isn’t a number', idx((x) => !Number.isFinite(x.amount)));
  bad('a date that isn’t a real day', idx((x) => !isDay(x.date)));
  if (isDay(read.start) && isDay(read.end)) bad(`a date outside ${read.start} to ${read.end}`, idx((x) => isDay(x.date) && (x.date < read.start || x.date > read.end)));
  if (rc.repeatedIds) problems.push(`${rc.repeatedIds} QuickBooks id${rc.repeatedIds > 1 ? 's appear' : ' appears'} more than once.`);
  if (!rc.countOk) problems.push(`The connector reported ${Number.isFinite(read.count) ? read.count : 'no count'} purchases; the file holds ${rc.readCount}.`);
  if (!rc.totalOk) problems.push(`The connector reported a total of ${Number.isFinite(read.total) ? read.total.toFixed(2) : 'nothing usable'}; the purchases add up to ${Number.isFinite(rc.readTotal) ? rc.readTotal.toFixed(2) : 'nothing usable'}.`);
  if (read.company && rv.workspace.companyId && read.company !== rv.workspace.companyId) problems.push('This file is from a different QuickBooks company than this review.');
  else if (!(read.company && read.company === rv.workspace.companyId) && !confirmedCompany) problems.push(`Confirm the file is from ${rv.workspace.company} before opening it.`);
  if (rc.capped) warnings.push(`This period reached the connector’s limit of ${CONNECTOR_CAP.toLocaleString('en-US')} purchases, so there may be more than were read. Use shorter periods.`);
  return { problems, warnings };
}

const same = (a: ExpenseItem, b: ExpenseItem) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Add a checked file to the review. Refused whole (the review returned unchanged) if checkImport finds a
 * problem. New ids are added; a purchase the file would change keeps its current version unless
 * `useFileVersion`, and when it does change its decision is cleared.
 */
export function mergeImport(rv: ExpenseReview, read: ExpenseRead, opts: { at?: number; confirmedCompany: boolean; useFileVersion?: boolean }): { review: ExpenseReview; imp: ExpenseImport | null; problems: string[]; warnings: string[]; changed: string[] } {
  const { problems, warnings } = checkImport(rv, read, opts.confirmedCompany);
  const changed = read.items.filter((it) => rv.items[it.sourceId] && !same(rv.items[it.sourceId], it)).map((it) => it.sourceId);
  if (problems.length) return { review: rv, imp: null, problems, warnings, changed };
  const items = { ...rv.items };
  const decisions = { ...rv.decisions };
  let added = 0, updated = 0, held = 0, invalidated = 0;
  for (const it of read.items) {
    const was = items[it.sourceId];
    if (!was) { items[it.sourceId] = it; added++; continue; }
    if (same(was, it)) continue;
    if (!opts.useFileVersion) { held++; continue; }
    items[it.sourceId] = it; updated++;
    if (decisions[it.sourceId]) { delete decisions[it.sourceId]; invalidated++; }
  }
  const rc = reconcile(read);
  const imp: ExpenseImport = { source: 'connector', tool: 'expense_transactions', start: read.start, end: read.end, reportedCount: read.count, reportedTotal: read.total, readCount: rc.readCount, readTotal: rc.readTotal, importedAt: opts.at ?? Date.now(), added, updated, held, invalidated, capped: rc.capped };
  const workspace = read.company && !rv.workspace.companyId ? { ...rv.workspace, companyId: read.company } : rv.workspace;
  return { review: { ...rv, workspace, items, decisions, imports: [...rv.imports, imp] }, imp, problems, warnings, changed };
}

/** Warnings that stay with the review: imports at the cap, and purchases kept as they were over a file's version. */
export function standingWarnings(rv: ExpenseReview): string[] {
  const out: string[] = [];
  for (const i of rv.imports) if (i.capped) out.push(`${i.start} to ${i.end} reached the connector’s ${CONNECTOR_CAP.toLocaleString('en-US')} limit: there may be purchases in that period that weren’t read.`);
  for (const i of rv.imports) if (i.held) out.push(`${i.start} to ${i.end}: ${i.held} purchase${i.held > 1 ? 's' : ''} in that file differed from what’s here and ${i.held > 1 ? 'were' : 'was'} kept as before.`);
  return out;
}

const UNCAT = /uncategori[sz]ed|ask my accountant|suspense/i;
/** Posted but not categorized: an uncategorized, ask-my-accountant or suspense account, or no account at all. */
export const isUncategorized = (x: ExpenseItem) => !x.accounts.length || x.accounts.some((a) => UNCAT.test(a));
/** More than one account on its lines: split across accounts, reviewed line by line in QuickBooks. */
export const isSplit = (x: ExpenseItem) => new Set(x.accounts).size > 1;

const payeeKey = (s: string | null) => (s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;

/** Other items that may be the same purchase: same payee and amount, within 3 days, under another id. */
export function possibleDuplicates(x: ExpenseItem, all: ExpenseItem[]): string[] {
  const k = payeeKey(x.payee);
  return all.filter((y) => y.sourceId !== x.sourceId && payeeKey(y.payee) === k && Math.abs(y.amount - x.amount) < 0.005 && days(x.date, y.date) <= 3).map((y) => y.sourceId);
}

export interface Suggestion { account: string; basis: string; from: string[] }
/**
 * A suggested account: the one the same payee's EARLIER categorized single-account purchases use most,
 * with the ids it came from. A split purchase, no history, or a tie gives no suggestion rather than a guess.
 */
export function suggestAccount(x: ExpenseItem, all: ExpenseItem[]): Suggestion | null {
  const k = payeeKey(x.payee);
  if (!k || isSplit(x)) return null;
  const seen = new Map<string, string[]>();
  for (const y of all) {
    if (y.sourceId === x.sourceId || payeeKey(y.payee) !== k || !(y.date < x.date) || isUncategorized(y) || y.accounts.length !== 1 || y.accounts[0] === 'Items') continue;
    seen.set(y.accounts[0], [...(seen.get(y.accounts[0]) ?? []), y.sourceId]);
  }
  const ranked = [...seen.entries()].sort((a, b) => b[1].length - a[1].length);
  if (!ranked.length || (ranked[1] && ranked[1][1].length === ranked[0][1].length)) return null;
  const [account, from] = ranked[0];
  return { account, from, basis: `${from.length} earlier ${x.payee} purchase${from.length > 1 ? 's' : ''} posted to ${account}` };
}

export interface QueueRow { item: ExpenseItem; suggestion: Suggestion | null; decision: ReviewDecision; duplicates: string[]; split: boolean }
/** The uncategorized posted purchases to review, oldest first. */
export function reviewQueue(rv: ExpenseReview): QueueRow[] {
  const all = Object.values(rv.items);
  return all.filter(isUncategorized).sort((a, b) => a.date.localeCompare(b.date) || a.sourceId.localeCompare(b.sourceId))
    .map((item) => ({ item, suggestion: suggestAccount(item, all), decision: isSplit(item) ? { status: 'open' } : rv.decisions[item.sourceId] ?? { status: 'open' }, duplicates: possibleDuplicates(item, all), split: isSplit(item) }));
}

/** Record a decision; a split purchase can't take one account for all its lines. */
export function decide(rv: ExpenseReview, sourceId: string, d: ReviewDecision): ExpenseReview {
  const it = rv.items[sourceId];
  if (!it) throw new Error('That purchase isn’t in this review.');
  if (isSplit(it) && d.status === 'chosen') throw new Error('A split purchase is reviewed line by line in QuickBooks, not given one account.');
  return { ...rv, decisions: { ...rv.decisions, [sourceId]: d } };
}

/** One CSV cell: never read by a spreadsheet as a formula, quoted when it holds a comma, quote, CR or LF. */
export function csvCell(v: unknown): string {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** The owner's choices as a CSV, to recategorize by hand in QuickBooks. */
export function reviewCsv(rows: QueueRow[]): string {
  const head = ['QuickBooks id', 'Date', 'Payee', 'Amount', 'Current account', 'Suggested', 'Decision', 'Account to use', 'Note', 'Possible duplicate of'];
  return [head.map(csvCell).join(','), ...rows.map((r) => [csvCell(r.item.sourceId), csvCell(r.item.date), csvCell(r.item.payee), r.item.amount.toFixed(2), csvCell(r.item.accounts.join('; ')), csvCell(r.suggestion?.account), csvCell(r.split ? 'split: review lines in QuickBooks' : r.decision.status), csvCell(r.decision.account), csvCell(r.decision.note), csvCell(r.duplicates.join('; '))].join(','))].join('\r\n');
}
