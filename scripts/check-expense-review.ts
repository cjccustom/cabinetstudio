// 7A and its closeout: the read-only expense review. Fictional QuickBooks Purchase records go through the
// real financial connector (fin.ts, its expense_transactions tool) with QuickBooks stubbed, so the JSON the
// review opens is the connector's own shape. Then the import gate (refused whole on any disagreement or bad
// value, the review untouched), the cap kept across a restart, older files not overwriting, one company per
// review, suggestions from earlier purchases only, splits reviewed by line, decisions cleared on change,
// private local storage with lost-update protection, and a CSV a spreadsheet can't run.
// No network, no real data.   npm run check:expense-review
import { readFileSync, writeFileSync } from 'node:fs';
import { finAllowed, finTool } from '../portal/src/fin';
import { CONNECTOR_CAP, csvCell, decide, isUncategorized, mergeImport, newReview, readExpenseJson, reconcile, reviewCsv, reviewQueue, standingWarnings, type ExpenseRead, type ExpenseReview } from '../src/model/expenseReview';
import { EXPENSE_KEY, deleteExpenses, loadExpenses, saveExpenses, useExpenses } from '../src/shop/expenseStore';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else passed++; };
const J = JSON.stringify;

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
  // Categorized AFTER the uncategorized fuel purchases: must not be used to suggest for them
  buy('114', '2026-10-25', 'Demo Fuel Stop', 45, [acct('Vehicle: Fuel', 45)]),
  // Split: part categorized, part not
  buy('115', '2026-10-26', 'Sample Hardware Co', 80, [acct('Shop Supplies', 30), acct('Uncategorized Expense', 50)]),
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
  return new Response(J({ QueryResponse: { Purchase: rows } }), { status: 200, headers: { 'content-type': 'application/json' } });
}) as typeof fetch;
const connector = async (start: string, end: string) => J(await finTool('expense_transactions', { start_date: start, end_date: end }, env as never));

const text = await connector('2026-09-01', '2026-10-31');
eq('the connector only read: GETs of a single Purchase SELECT, nothing else', calls.every((c) => c.method === 'GET' && /\/query\?/.test(c.url) && /select\+\*\+from\+Purchase|select%20\*%20from%20Purchase/i.test(c.url)), true);
eq('…and its read-only guard refuses writes', `${finAllowed('POST', 'purchase')}|${finAllowed('GET', 'query', { query: 'select * from Purchase; delete' })}|${finAllowed('GET', 'query', { query: 'select * from Invoice' })}`, 'false|false|false');
writeFileSync(process.argv[2] ?? '/dev/null', J(JSON.parse(text), null, 1));

/* ---------- The import gate ---------- */
const read = readExpenseJson(text);
const rc = reconcile(read);
eq('read: 14 purchases, $1,981.35, the period kept', `${read.items.length}|${rc.readTotal}|${read.start}|${read.end}`, '14|1981.35|2026-09-01|2026-10-31');
const rv0 = newReview('Example Co', 1);
const ok = mergeImport(rv0, read, { at: 2, confirmedCompany: true });
eq('a file that agrees with its source is kept', `${ok.problems.length}|${ok.imp?.added}|${Object.keys(ok.review.items).length}`, '0|14|14');
const j = JSON.parse(text);
const tamper = (what: string, patch: (x: typeof j) => unknown) => {
  const t = JSON.parse(J(j)); const x = patch(t) ?? t;
  // JSON can't carry NaN or Infinity, but 1e999 reads as Infinity: written as text here
  const r = mergeImport(ok.review, readExpenseJson(typeof x === 'string' ? x : J(x)), { at: 3, confirmedCompany: true });
  eq(`refused whole, review untouched: ${what}`, `${r.imp === null}|${r.review === ok.review}|${r.problems.length > 0}`, 'true|true|true');
  return r.problems.join(' ');
};
tamper('a total that disagrees', (t) => { t.total += 10; });
tamper('a missing purchase', (t) => { t.items.pop(); });
tamper('a repeated id', (t) => { t.items[1].id = t.items[0].id; });
eq('…naming what is wrong', /Infinity|isn’t a number/.test(tamper('an amount that isn’t finite', (t) => J(t).replace('"amount":412.5', '"amount":1e999'))), true);
tamper('an amount given as text', (t) => { t.items[0].amount = '412.50'; });
tamper('a date that isn’t a real day', (t) => { t.items[0].date = '2026-02-30'; });
tamper('a period that runs backwards', (t) => { t.start = '2026-11-01'; });
tamper('a purchase outside the period', (t) => { t.items[0].date = '2026-08-31'; });
tamper('a period date that isn’t a day', (t) => { t.end = 'yesterday'; });
const unconfirmed = mergeImport(ok.review, read, { confirmedCompany: false });
eq('a file not confirmed as this company’s is refused', `${unconfirmed.imp}|${/Confirm the file is from Example Co/.test(unconfirmed.problems.join())}`, 'null|true');
let threw = '';
try { readExpenseJson(J({ start: '2026-01-01', end: '2026-12-31', months: [], lines: [] })); } catch (e) { threw = (e as Error).message; }
eq('another connector result (the monthly baseline) is refused, not misread', /isn’t the financial connector’s expense_transactions/.test(threw), true);

/* ---------- The cap: kept, marked, and still marked after a restart ---------- */
const big: ExpenseRead = { start: '2026-01-01', end: '2026-12-31', count: CONNECTOR_CAP, total: CONNECTOR_CAP, items: Array.from({ length: CONNECTOR_CAP }, (_, i) => ({ sourceId: `Purchase:${9000 + i}`, date: '2026-06-01', payee: 'Example Bulk', amount: 1, accounts: ['Shop Supplies'], paidFrom: null, type: null, memo: null })) };
const capped = mergeImport(newReview('Example Co'), big, { confirmedCompany: true });
const restarted = JSON.parse(J(capped.review)) as ExpenseReview;
eq('a file at the 3,000 cap is kept with a warning, and the warning is still there after a restart', `${capped.imp?.capped}|${capped.warnings.length}|${standingWarnings(restarted).some((w) => /limit/.test(w))}`, 'true|1|true');

/* ---------- The queue: posted and uncategorized; suggestions from earlier purchases; splits by line ---------- */
const q = reviewQueue(ok.review);
eq('uncategorized: Uncategorized Expense, Ask My Accountant, no account, and a split with an uncategorized line', q.map((x) => x.item.sourceId.split(':')[1]).join(), '103,105,106,107,110,112,115');
eq('an item-based purchase isn’t treated as uncategorized', isUncategorized(ok.review.items['Purchase:111']), false);
const sug = Object.fromEntries(q.map((x) => [x.item.sourceId.split(':')[1], x.suggestion?.account ?? '-']));
eq('suggested only from the payee’s earlier single-account purchases; a later one (fuel), a tie, or no history gives none', `${sug['103']}|${sug['105']}|${sug['106']}|${sug['107']}|${sug['110']}|${sug['112']}`, 'Job Materials|Shop Supplies|-|-|-|-');
eq('…with its source ids', q[0].suggestion?.from.join(), 'Purchase:101,Purchase:102');
const sp = q.find((x) => x.item.sourceId === 'Purchase:115')!;
let splitErr = '';
try { decide(ok.review, 'Purchase:115', { status: 'chosen', account: 'Shop Supplies' }); } catch (e) { splitErr = (e as Error).message; }
eq('a split gets no suggestion and can’t be given one account: its lines are reviewed in QuickBooks', `${sp.split}|${sp.suggestion}|${/line by line/.test(splitErr)}`, 'true|null|true');
eq('possible duplicates flagged both ways, never merged', `${q.find((x) => x.item.sourceId === 'Purchase:106')!.duplicates.join()}|${q.find((x) => x.item.sourceId === 'Purchase:107')!.duplicates.join()}`, 'Purchase:107|Purchase:106');

/* ---------- Importing again: nothing doubled; an older file doesn't overwrite; changes clear decisions ---------- */
const rv2 = decide(decide(ok.review, 'Purchase:103', { status: 'chosen', account: 'Job Materials', at: 2 }), 'Purchase:110', { status: 'skip', at: 2 });
eq('a decision is only a note: the purchase still reads as it does in QuickBooks', `${rv2.items['Purchase:103'].accounts.join()}|${isUncategorized(rv2.items['Purchase:103'])}`, 'Uncategorized Expense|true');
const again = mergeImport(rv2, readExpenseJson(await connector('2026-09-01', '2026-10-31')), { at: 3, confirmedCompany: true });
eq('the same export again: nothing added or changed, decisions kept', `${again.imp?.added}|${again.imp?.held}|${Object.keys(again.review.items).length}|${again.review.decisions['Purchase:103'].account}`, '0|0|14|Job Materials');
book = purchases().map((r) => (r.Id === '110' ? { ...r, TotalAmt: 95, Line: [acct('Uncategorized Expense', 95)] } : r));
book.push(buy('116', '2026-11-02', 'Sample Hardware Co', 19.99, [acct('Uncategorized Expense', 19.99)]));
const changedRead = readExpenseJson(await connector('2026-10-01', '2026-11-30'));
const heldR = mergeImport(again.review, changedRead, { at: 4, confirmedCompany: true });
eq('a file that changes a purchase here: kept as before (the file may be older), said so, the rest added', `${heldR.imp?.added}|${heldR.imp?.held}|${heldR.review.items['Purchase:110'].amount}|${heldR.review.decisions['Purchase:110']?.status}|${standingWarnings(heldR.review).some((w) => /kept as before/.test(w))}`, '1|1|90|skip|true');
const used = mergeImport(again.review, changedRead, { at: 4, confirmedCompany: true, useFileVersion: true });
eq('the owner chooses the file’s version: the purchase changes and its decision is cleared', `${used.imp?.updated}|${used.review.items['Purchase:110'].amount}|${used.review.decisions['Purchase:110']}|${used.imp?.invalidated}|${used.review.decisions['Purchase:103']?.account}`, '1|95|undefined|1|Job Materials');

/* ---------- One company per review ---------- */
const named = (realmId: string) => readExpenseJson(J({ ...j, realmId }));
const a1 = mergeImport(newReview('Example Co'), named('realm-A'), { confirmedCompany: true });
const a2 = mergeImport(a1.review, named('realm-B'), { confirmedCompany: true });
const a3 = mergeImport(a1.review, named('realm-A'), { confirmedCompany: false });
eq('a file naming its company fixes the review to it; another company’s file is refused even if ticked; the same one needs no tick', `${a1.review.workspace.companyId}|${a2.imp}|${/different QuickBooks company/.test(a2.problems.join())}|${a3.problems.length}`, 'realm-A|null|true|0');
let noName = '';
try { newReview('  '); } catch (e) { noName = (e as Error).message; }
eq('a review can’t start without naming its company', /Name the company/.test(noName), true);

/* ---------- Private local storage: own key, failures shown, no lost updates, delete ---------- */
const mem = new Map<string, string>();
const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } };
loadExpenses(store);
eq('save: kept under its own key on this computer', `${saveExpenses(ok.review, store)}|${mem.has(EXPENSE_KEY)}|${useExpenses.getState().rev}`, 'true|true|1');
// Another window saves first
mem.set(EXPENSE_KEY, J({ rev: 2, savedAt: 9, review: rv2 }));
const lost = saveExpenses(heldR.review, store);
eq('a save over another window’s newer save is refused and the newer one shown: nothing lost silently', `${lost}|${useExpenses.getState().rev}|${J(useExpenses.getState().review) === J(rv2)}|${/another window/.test(useExpenses.getState().error ?? '')}`, 'false|2|true|true');
const full = { ...store, setItem: () => { throw new Error('QuotaExceededError'); } };
const before = useExpenses.getState().review;
eq('storage that refuses: not saved, said so, the screen keeps what was saved', `${saveExpenses(heldR.review, full)}|${/Not saved/.test(useExpenses.getState().error ?? '')}|${useExpenses.getState().review === before}`, 'false|true|true');
mem.set(EXPENSE_KEY, '{not json');
loadExpenses(store);
eq('an unreadable saved review is reported, not replaced', `${useExpenses.getState().review}|${/couldn’t be read/.test(useExpenses.getState().error ?? '')}|${mem.get(EXPENSE_KEY)}`, 'null|true|{not json');
eq('delete removes it from this computer', `${deleteExpenses(store)}|${mem.has(EXPENSE_KEY)}`, 'true|false');
const shopSrc = readFileSync('src/shop/shop.ts', 'utf8'), storeSrc = readFileSync('src/shop/expenseStore.ts', 'utf8');
eq('never in the shop’s shared data, its local blob or its backups; the store has no database or network', `${/expenseReview|expenseStore/.test(shopSrc)}|${/db\.|fetch\(|onSnapshot|import\(.*shop'/.test(storeSrc)}`, 'false|false');

/* ---------- The worklist: no formulas, line breaks quoted ---------- */
eq('cells a spreadsheet would run are made text', `${csvCell('=HYPERLINK("x")')}|${csvCell('+1')}|${csvCell('-2')}|${csvCell('@SUM(A1)')}|${csvCell('plain')}`, `"'=HYPERLINK(""x"")"|'+1|'-2|'@SUM(A1)|plain`);
eq('CR and LF are quoted', `${csvCell('a\r\nb')}|${csvCell('a\nb')}`, '"a\r\nb"|"a\nb"');
const evil = { ...ok.review, items: { ...ok.review.items, 'Purchase:103': { ...ok.review.items['Purchase:103'], payee: '=cmd|calc', memo: 'line1\nline2' } } };
const csv = reviewCsv(reviewQueue(evil));
eq('the worklist: a formula payee neutralized, one row per purchase, splits marked', `${csv.includes("'=cmd|calc")}|${csv.split('\r\n').length}|${/split: review lines in QuickBooks/.test(csv)}|${/,515\.00,/.test(csv)}`, 'true|8|true|true');

/* ---------- Read-only by construction ---------- */
const src = readFileSync('src/model/expenseReview.ts', 'utf8');
eq('the review model imports nothing and makes no calls', `${/^import /m.test(src)}|${/fetch\(|XMLHttpRequest|qb\(/.test(src)}`, 'false|false');
eq('every QuickBooks call in this whole run was a GET', calls.length > 0 && calls.every((c) => c.method === 'GET'), true);

console.log(failed ? `${failed} of ${failed + passed} expense review checks FAILED` : `All ${passed} expense review checks passed`);
if (failed) process.exit(1);
