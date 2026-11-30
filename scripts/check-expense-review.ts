// 7A: the read-only expense review. Fictional QuickBooks Purchase records go through the real financial
// connector (fin.ts, its expense_transactions tool) with QuickBooks stubbed, so the JSON the review opens
// is the connector's own shape; then the review: uncategorized posted purchases, suggestions, possible
// duplicates, reconciliation against the connector's count and total, re-imports by QuickBooks id, the
// worklist. No network, no real data.   npm run check:expense-review
import { readFileSync, writeFileSync } from 'node:fs';
import { finAllowed, finTool } from '../portal/src/fin';
import { emptyReview, isUncategorized, mergeImport, readExpenseJson, reconcile, reviewCsv, reviewQueue } from '../src/model/expenseReview';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else passed++; };

/* ---------- Fictional QuickBooks purchases (no real payees, accounts or amounts) ---------- */
type Raw = Record<string, unknown>;
const acct = (name: string, amount: number) => ({ Amount: amount, DetailType: 'AccountBasedExpenseLineDetail', AccountBasedExpenseLineDetail: { AccountRef: { name } } });
const buy = (Id: string, TxnDate: string, payee: string, TotalAmt: number, lines: Raw[], memo?: string): Raw => ({ Id, TxnDate, TotalAmt, EntityRef: { name: payee }, AccountRef: { name: 'Example Card 0000' }, PaymentType: 'CreditCard', Line: lines, ...(memo ? { PrivateNote: memo } : {}) });
const purchases = (): Raw[] => [
  buy('101', '2026-09-03', 'Example Lumber Supply', 412.5, [acct('Job Materials', 412.5)]),
  buy('102', '2026-09-17', 'Example Lumber Supply', 288.1, [acct('Job Materials', 288.1)]),
  buy('103', '2026-10-02', 'Example Lumber Supply', 515, [acct('Uncategorized Expense', 515)], 'plywood'),
  buy('104', '2026-09-10', 'Sample Hardware Co', 64.2, [acct('Shop Supplies', 64.2)]),
  buy('105', '2026-10-05', 'Sample Hardware Co', 38.75, [acct('Ask My Accountant', 38.75)]),
  buy('106', '2026-10-07', 'Demo Fuel Stop', 71.4, [acct('Uncategorized Expense', 71.4)]),
  buy('107', '2026-10-09', 'Demo Fuel Stop', 71.4, [acct('Uncategorized Expense', 71.4)]),
  buy('108', '2026-09-20', 'Test Mixed Supply', 100, [acct('Shop Supplies', 100)]),
  buy('109', '2026-09-22', 'Test Mixed Supply', 120, [acct('Job Materials', 120)]),
  buy('110', '2026-10-12', 'Test Mixed Supply', 90, [acct('Uncategorized Expense', 90)]),
  buy('111', '2026-10-14', 'Example Lumber Supply', 60, [{ Amount: 60, DetailType: 'ItemBasedExpenseLineDetail', ItemBasedExpenseLineDetail: { ItemRef: { name: 'Hinges' } } }]),
  buy('112', '2026-10-20', 'Placeholder Vendor', 25, []),
];

/* ---------- The connector, with QuickBooks stubbed: every call recorded, nothing leaves the machine ---------- */
const calls: { method: string; url: string }[] = [];
let book = purchases();
const env = { QB_ENV: 'sandbox', PORTAL: { get: async (k: string) => (k === 'qb' ? { realmId: '0000', access: 'stub', accessExp: Date.now() + 3600e3, refresh: 'stub', refreshExp: Date.now() + 86400e3, companyName: 'Example Co' } : null), put: async () => {}, delete: async () => {} } };
globalThis.fetch = (async (url: string, init?: { method?: string }) => {
  calls.push({ method: init?.method ?? 'GET', url: String(url) });
  const q = new URL(String(url)).searchParams.get('query') ?? '';
  const [, s, e] = /TxnDate >= '([\d-]+)' and TxnDate <= '([\d-]+)'/.exec(q) ?? [];
  const start = Number(/startposition (\d+)/.exec(q)?.[1] ?? 1);
  const rows = book.filter((r) => (!s || (String(r.TxnDate) >= s && String(r.TxnDate) <= e))).slice(start - 1, start - 1 + 1000);
  return new Response(JSON.stringify({ QueryResponse: { Purchase: rows } }), { status: 200, headers: { 'content-type': 'application/json' } });
}) as typeof fetch;
const connector = async (start: string, end: string) => JSON.stringify(await finTool('expense_transactions', { start_date: start, end_date: end }, env as never));

const text = await connector('2026-09-01', '2026-10-31');
eq('the connector only read: GETs of a single Purchase SELECT, nothing else', calls.every((c) => c.method === 'GET' && /\/query\?/.test(c.url) && /select\+\*\+from\+Purchase|select%20\*%20from%20Purchase/i.test(c.url)), true);
eq('…and its read-only guard refuses writes', `${finAllowed('POST', 'purchase')}|${finAllowed('GET', 'query', { query: 'select * from Purchase; delete' })}|${finAllowed('GET', 'query', { query: 'select * from Invoice' })}`, 'false|false|false');
writeFileSync(process.argv[2] ?? '/dev/null', JSON.stringify(JSON.parse(text), null, 1));

/* ---------- Reading and reconciling ---------- */
const read = readExpenseJson(text);
const rc = reconcile(read);
eq('read: 12 purchases, $1,856.35, the period kept', `${read.items.length}|${rc.readTotal}|${read.start}|${read.end}`, '12|1856.35|2026-09-01|2026-10-31');
eq('reconciled: the count and total agree with what the connector reported', `${rc.countOk}|${rc.totalOk}|${rc.repeatedIds}|${rc.capped}`, 'true|true|0|false');
const j = JSON.parse(text);
const off = reconcile(readExpenseJson(JSON.stringify({ ...j, total: j.total + 10 })));
const short = reconcile(readExpenseJson(JSON.stringify({ ...j, items: j.items.slice(1) })));
const twice = reconcile(readExpenseJson(JSON.stringify({ ...j, count: j.count + 1, items: [...j.items, j.items[0]] })));
eq('a total that doesn’t match, a missing item, or an id twice: each is caught', `${off.totalOk}|${short.countOk}|${twice.repeatedIds}`, 'false|false|1');
let threw = '';
try { readExpenseJson(JSON.stringify({ start: '2026-01-01', end: '2026-12-31', months: [], lines: [] })); } catch (e) { threw = (e as Error).message; }
eq('another connector result (the monthly baseline) is refused, not misread', /isn’t the financial connector’s expense_transactions/.test(threw), true);

/* ---------- The queue: posted and uncategorized only ---------- */
const { review: rv1, imp } = mergeImport(emptyReview(), read, 1);
const q = reviewQueue(rv1);
eq('uncategorized: Uncategorized Expense, Ask My Accountant, and no account at all; item lines are categorized', q.map((x) => x.item.sourceId.split(':')[1]).join(), '103,105,106,107,110,112');
eq('an item-based purchase isn’t treated as uncategorized', isUncategorized(rv1.items['Purchase:111']), false);
const sug = Object.fromEntries(q.map((x) => [x.item.sourceId.split(':')[1], x.suggestion?.account ?? '-']));
eq('suggested from the same payee’s posted history: lumber → Job Materials, hardware → Shop Supplies; no history or a tie → none', `${sug['103']}|${sug['105']}|${sug['106']}|${sug['110']}|${sug['112']}`, 'Job Materials|Shop Supplies|-|-|-');
eq('…with its source ids', q[0].suggestion?.from.join(), 'Purchase:101,Purchase:102');
eq('possible duplicates flagged both ways (same payee and amount, two days apart), never merged', `${q.find((x) => x.item.sourceId === 'Purchase:106')!.duplicates.join()}|${q.find((x) => x.item.sourceId === 'Purchase:107')!.duplicates.join()}|${Object.keys(rv1.items).length}`, 'Purchase:107|Purchase:106|12');
eq('nothing decided until the owner decides', q.every((x) => x.decision.status === 'open'), true);

/* ---------- Decisions, and importing again ---------- */
const rv2 = { ...rv1, decisions: { 'Purchase:103': { status: 'chosen' as const, account: 'Job Materials', at: 2 }, 'Purchase:107': { status: 'skip' as const, at: 2 } } };
eq('a decision is only a note: the purchase still reads as it does in QuickBooks', `${rv2.items['Purchase:103'].accounts.join()}|${isUncategorized(rv2.items['Purchase:103'])}`, 'Uncategorized Expense|true');
const again = mergeImport(rv2, readExpenseJson(await connector('2026-09-01', '2026-10-31')), 3);
eq('the same export again: nothing added or changed, decisions kept', `${again.imp.added}|${again.imp.updated}|${Object.keys(again.review.items).length}|${again.review.decisions['Purchase:103'].account}`, '0|0|12|Job Materials');
// Later: the owner recategorized 103 in QuickBooks, and a new purchase came in; an overlapping period
book = purchases().map((r) => (r.Id === '103' ? { ...r, Line: [acct('Job Materials', 515)] } : r));
book.push(buy('113', '2026-11-02', 'Sample Hardware Co', 19.99, [acct('Uncategorized Expense', 19.99)]));
const later = mergeImport(again.review, readExpenseJson(await connector('2026-10-01', '2026-11-30')), 4);
const q2 = reviewQueue(later.review);
eq('an overlapping period: one new, one changed in QuickBooks; nothing counted twice', `${later.imp.added}|${later.imp.updated}|${Object.keys(later.review.items).length}`, '1|1|13');
eq('recategorized in QuickBooks: it leaves the queue; the new one joins it with a suggestion', `${q2.some((x) => x.item.sourceId === 'Purchase:103')}|${q2.find((x) => x.item.sourceId === 'Purchase:113')?.suggestion?.account}`, 'false|Shop Supplies');
eq('each import is recorded with its period, source and reconciliation', `${imp.tool}|${imp.start}|${imp.reportedCount}|${imp.readCount}|${later.review.imports.length}`, 'expense_transactions|2026-09-01|12|12|3');

/* ---------- The worklist ---------- */
const csv = reviewCsv(reviewQueue(rv2));
eq('the worklist: one row per purchase to review, with its QuickBooks id, decision and possible duplicate', `${csv.split('\n').length}|${csv.split('\n')[0].startsWith('QuickBooks id,Date,Payee,Amount')}|${/Purchase:103,2026-10-02,Example Lumber Supply,515.00,Uncategorized Expense,Job Materials,chosen,Job Materials/.test(csv)}|${/Purchase:107,.*,skip,,,Purchase:106/.test(csv)}`, '7|true|true|true');

/* ---------- Read-only by construction ---------- */
const src = readFileSync('src/model/expenseReview.ts', 'utf8');
eq('the review model imports nothing and makes no calls', `${/^import /m.test(src)}|${/fetch\(|XMLHttpRequest|qb\(/.test(src)}`, 'false|false');
eq('every QuickBooks call in this whole run was a GET', calls.length > 0 && calls.every((c) => c.method === 'GET'), true);

console.log(failed ? `${failed} of ${failed + passed} expense review checks FAILED` : `All ${passed} expense review checks passed`);
if (failed) process.exit(1);
