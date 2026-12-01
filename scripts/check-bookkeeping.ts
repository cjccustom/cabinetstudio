// 7B: controlled recategorization of posted purchases (portal/src/recat.ts) against a stand-in QuickBooks
// that behaves like the real one where it matters (SyncToken bumps on change, a stale SyncToken is refused,
// a repeated requestid returns the first result), the connector's access gating, and the desktop
// categorization rules (src/model/categoryRules.ts). Synthetic data only; no network.
//   npm run check:bookkeeping
import { apply, auditLog, decide, getProposal, listProposals, propose, writeAllowed, type QbCall, type RecatStore } from '../portal/src/recat';
import { finConnector, createFinAccess } from '../portal/src/fin';
import { bankRuleRows, bulkApprove, classify, classifyQueue, ruleFromDecision, toProposals, type CategoryRule } from '../src/model/categoryRules';
import { newReview, type ExpenseItem } from '../src/model/expenseReview';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else passed++; };
const J = JSON.stringify;
type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/* ---------- A stand-in QuickBooks company (fictional) ---------- */
const accounts: Raw[] = [
  { Id: '1', Name: 'Uncategorized Expense', AccountType: 'Expense', Active: true },
  { Id: '2', Name: 'Job Materials', FullyQualifiedName: 'Job Materials', AccountType: 'Cost of Goods Sold', Active: true },
  { Id: '3', Name: 'Shop Supplies', AccountType: 'Expense', Active: true },
  { Id: '4', Name: 'Business Checking', AccountType: 'Bank', Active: true },
  { Id: '5', Name: 'Ask My Accountant', AccountType: 'Expense', Active: true },
];
const line = (Id: string, Amount: number, acc: Raw) => ({ Id, Amount, DetailType: 'AccountBasedExpenseLineDetail', AccountBasedExpenseLineDetail: { AccountRef: { value: acc.Id, name: acc.Name } } });
let book: Record<string, Raw>;
const reset = () => {
  book = {
    '201': { Id: '201', SyncToken: '0', TxnDate: '2026-10-02', TotalAmt: 515, EntityRef: { name: 'Example Lumber Supply' }, AccountRef: { name: 'Example Card' }, PaymentType: 'CreditCard', PrivateNote: 'plywood', Line: [line('1', 515, accounts[0])], MetaData: { LastUpdatedTime: 't0' } },
    '202': { Id: '202', SyncToken: '3', TxnDate: '2026-10-26', TotalAmt: 80, EntityRef: { name: 'Sample Hardware Co' }, AccountRef: { name: 'Example Card' }, PaymentType: 'CreditCard', Line: [line('1', 30, accounts[2]), line('2', 50, accounts[0])] },
    '203': { Id: '203', SyncToken: '1', TxnDate: '2026-10-07', TotalAmt: 71.4, EntityRef: { name: 'Demo Fuel Stop' }, AccountRef: { name: 'Example Card' }, PaymentType: 'CreditCard', Line: [line('1', 71.4, accounts[4])] },
  };
};
reset();
const writes: { path: string; query?: Record<string, string>; body: Raw }[] = [];
const seen = new Map<string, Raw>();
let tamper: ((p: Raw) => Raw) | null = null;
const qb: QbCall = async (method, path, body, query) => {
  if (method === 'GET' && path.startsWith('purchase/')) { const p = book[path.split('/')[1]]; return p ? { Purchase: structuredClone(p) } : {}; }
  if (method === 'GET' && path === 'query') return { QueryResponse: { Account: accounts.filter((a) => a.Active) } };
  if (method === 'POST' && path === 'purchase') {
    const b = body as Raw;
    writes.push({ path, query, body: structuredClone(b) });
    if (query?.requestid && seen.has(query.requestid)) return structuredClone(seen.get(query.requestid)!);
    const cur = book[b.Id];
    if (!cur) throw new Error('QuickBooks: Object Not Found');
    if (String(cur.SyncToken) !== String(b.SyncToken)) throw new Error('QuickBooks: Stale Object Error (5010)');
    let next = { ...structuredClone(b), SyncToken: String(Number(cur.SyncToken) + 1), MetaData: { LastUpdatedTime: 't1' } };
    if (tamper) next = tamper(next);
    book[b.Id] = next;
    const res = { Purchase: structuredClone(next) };
    if (query?.requestid) seen.set(query.requestid, res);
    return res;
  }
  throw new Error(`unexpected ${method} ${path}`);
};
const mem = new Map<string, string>();
const store: RecatStore = { get: async (k) => mem.get(k) ?? null, put: async (k, v) => { mem.set(k, v); }, list: async (p) => [...mem.keys()].filter((k) => k.startsWith(p)) };
let n = 0;
const id = () => `p${++n}`;
const tryErr = async (f: () => Promise<unknown>) => { try { await f(); return ''; } catch (e) { return (e as Error).message; } };

/* ---------- Propose: read only, a before/after preview ---------- */
{
  const x = await propose(qb, store, { purchaseId: '201', to: 'Job Materials', reason: '2 earlier purchases' }, 'Claude (test)', id, 1);
  eq('propose: before/after preview, nothing written', `${x.lines.length}|${x.lines[0].from.name}|${x.lines[0].to.name}|${x.syncToken}|${writes.length}|${x.status}`, '1|Uncategorized Expense|Job Materials|0|0|proposed');
  eq('propose: only expense-type accounts as the target (a bank account refused)', /expense, other expense or cost of goods sold/.test(await tryErr(() => propose(qb, store, { purchaseId: '203', to: 'Business Checking' }, 't', id))), true);
  eq('propose: an unknown account, or another uncategorized one, refused', `${/No active account/.test(await tryErr(() => propose(qb, store, { purchaseId: '203', to: 'Nope' }, 't', id)))}|${/itself an uncategorized/.test(await tryErr(() => propose(qb, store, { purchaseId: '203', to: 'Uncategorized Expense' }, 't', id)))}`, 'true|true');
  eq('propose: one open proposal per purchase (no duplicates)', /already has an open proposal/.test(await tryErr(() => propose(qb, store, { purchaseId: '201', to: 'Shop Supplies' }, 't', id))), true);
  eq('apply: not approved, nothing sent', `${/only approved proposals/.test(await tryErr(() => apply(qb, store, x.id, 't')))}|${writes.length}`, 'true|0');
  await decide(store, [x.id], 'approved', 'owner', 2);
  const y = await apply(qb, store, x.id, 'Claude (test)', 3);
  const after = book['201'];
  eq('apply: approved, one update sent with the preview’s SyncToken and the proposal id as requestid', `${writes.length}|${writes[0].body.SyncToken}|${writes[0].query?.requestid}|${y.status}|${y.newSyncToken}`, `1|0|recat-${x.id}|applied|1`);
  eq('apply: the line moved; date, payee, amount, memo and payment account untouched', `${after.Line[0].AccountBasedExpenseLineDetail.AccountRef.name}|${after.TxnDate}|${after.EntityRef.name}|${after.TotalAmt}|${after.PrivateNote}|${after.AccountRef.name}`, 'Job Materials|2026-10-02|Example Lumber Supply|515|plywood|Example Card');
  const again = await apply(qb, store, x.id, 't', 4);
  eq('apply again: already applied, nothing sent twice', `${again.status}|${writes.length}`, 'applied|1');
  const log = (await auditLog(store)).map((e) => e.event).join();
  eq('audit log: proposed, approved, applied, with the SyncTokens before and after', `${log}|${(await auditLog(store)).find((e) => e.event === 'applied')?.syncTokenAfter}`, 'proposed,approved,applied|1');
}

/* ---------- Stale-record protection ---------- */
{
  const x = await propose(qb, store, { purchaseId: '203', to: 'Shop Supplies' }, 't', id, 5);
  await decide(store, [x.id], 'approved', 'owner', 6);
  book['203'] = { ...book['203'], PrivateNote: 'edited in QuickBooks', SyncToken: '2' };
  const w0 = writes.length;
  const y = await apply(qb, store, x.id, 't', 7);
  eq('stale: changed in QuickBooks after the preview: refused, nothing sent, said why', `${y.status}|${writes.length - w0}|${/SyncToken 1 → 2/.test(y.error ?? '')}`, 'stale|0|true');
  reset();
  const z = await propose(qb, store, { purchaseId: '203', to: 'Shop Supplies' }, 't', id, 8);
  await decide(store, [z.id], 'approved', 'owner', 9);
  book['203'] = { ...book['203'], TotalAmt: 72.4 };
  eq('stale: another field changed (same SyncToken): refused too', (await apply(qb, store, z.id, 't', 10)).status, 'stale');
}

/* ---------- Splits, verification, the write guard ---------- */
{
  reset();
  const x = await propose(qb, store, { purchaseId: '202', to: 'Shop Supplies' }, 't', id, 11);
  eq('split: by default only the uncategorized line moves', `${x.lines.map((l) => l.lineId).join()}|${x.lines[0].amount}`, '2|50');
  await decide(store, [x.id], 'approved', 'owner', 12);
  const y = await apply(qb, store, x.id, 't', 13);
  eq('split: the other line is left as it was', `${y.status}|${book['202'].Line[0].AccountBasedExpenseLineDetail.AccountRef.name}|${book['202'].Line[1].AccountBasedExpenseLineDetail.AccountRef.name}|${book['202'].Line[0].Amount}`, 'applied|Shop Supplies|Shop Supplies|30');
  reset();
  const z = await propose(qb, store, { purchaseId: '201', to: 'Shop Supplies' }, 't', id, 14);
  await decide(store, [z.id], 'approved', 'owner', 15);
  tamper = (p) => ({ ...p, TotalAmt: 999 });
  const f = await apply(qb, store, z.id, 't', 16);
  tamper = null;
  eq('verify: a result that doesn’t match the preview is flagged failed, not called applied', `${f.status}|${/doesn’t match the preview/.test(f.error ?? '')}`, 'failed|true');
  eq('the write guard: only an update (Id and SyncToken) of a purchase, with a requestid; never a create, never another entity', `${writeAllowed('POST', 'purchase', { Id: '1', SyncToken: '0' }, { requestid: 'r' })}|${writeAllowed('POST', 'purchase', { SyncToken: '0', Line: [] }, { requestid: 'r' })}|${writeAllowed('POST', 'purchase', { Id: '1', SyncToken: '0' }, {})}|${writeAllowed('POST', 'bill', { Id: '1', SyncToken: '0' }, { requestid: 'r' })}|${writeAllowed('POST', 'purchase', { Id: '1', SyncToken: '0' }, { requestid: 'r', operation: 'delete' })}`, 'true|false|false|false|false');
  eq('reject: a rejected proposal is never applied', `${(await decide(store, [(await propose(qb, store, { purchaseId: '203', to: 'Shop Supplies' }, 't', id, 17)).id], 'rejected', 'owner', 18))[0].status}|${/only approved/.test(await tryErr(() => apply(qb, store, `p${n}`, 't')))}`, 'rejected|true');
}

/* ---------- The connector: the tools only for an address given propose access; never approve ---------- */
{
  const kv = new Map<string, string>();
  const env = { QB_ENV: 'production', PORTAL: { get: async (k: string, t?: string) => { const v = kv.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, put: async (k: string, v: string) => { kv.set(k, v); }, delete: async (k: string) => { kv.delete(k); }, list: async ({ prefix }: { prefix: string }) => ({ keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }) } } as never;
  const call = async (token: string, method: string, params: Raw = {}) => (await (await finConnector(new Request('https://x/fin/t', { method: 'POST', body: J({ jsonrpc: '2.0', id: 1, method, params }) }), env, token)).json()) as Raw;
  const ro = await createFinAccess(env, 'Read only'), pr = await createFinAccess(env, 'Bookkeeper', true);
  const names = async (t: string) => ((await call(t, 'tools/list')).result.tools as Raw[]).map((x) => x.name);
  eq('connector: a read-only address has no recategorization tools; a propose address has them, and no approve tool exists', `${(await names(ro)).includes('propose_recategorization')}|${(await names(pr)).includes('propose_recategorization')}|${(await names(pr)).some((x: string) => /approve/.test(x) && !/approved/.test(x))}`, 'false|true|false');
  eq('connector: a read-only address calling propose is refused', /Unknown tool/.test((await call(ro, 'tools/call', { name: 'propose_recategorization', arguments: { purchase_id: '1', to_account: 'x' } })).result.content[0].text), true);
  const ap = (await call(pr, 'tools/call', { name: 'apply_approved_recategorizations', arguments: {} })).result.structuredContent as Raw;
  eq('connector: on the real company with writes not switched on, apply does nothing and says so', `${ap.applied.length}|${/switched off/.test(ap.note)}`, '0|true');
}

/* ---------- Desktop rules: classification, bulk approval, proposals, bank rules ---------- */
{
  const it = (id: string, date: string, payee: string, amount: number, accounts: string[], memo: string | null = null): ExpenseItem => ({ sourceId: `Purchase:${id}`, date, payee, amount, accounts, paidFrom: 'Example Card', type: 'CreditCard', memo });
  const items = [
    it('1', '2026-09-03', 'Example Lumber Supply', 412.5, ['Job Materials']),
    it('2', '2026-10-02', 'Example Lumber Supply', 515, ['Uncategorized Expense']),
    it('3', '2026-10-03', 'Demo Fuel Stop', 45, ['Uncategorized Expense']),
    it('4', '2026-10-04', 'Online Transfer to Savings', 1000, ['Uncategorized Expense']),
    it('5', '2026-10-05', 'AMEX EPAYMENT', 2200, ['Uncategorized Expense']),
    it('6', '2026-10-06', 'Equipment Finance Co', 640, ['Uncategorized Expense'], 'loan payment'),
    it('7', '2026-10-07', 'Sample Hardware Co', 80, ['Shop Supplies', 'Uncategorized Expense']),
    it('8', '2026-10-08', 'Demo Fuel Stop', 250, ['Uncategorized Expense']),
    it('9', '2026-10-09', 'Mystery Vendor', 12, ['Uncategorized Expense']),
  ];
  const rules: CategoryRule[] = [
    { id: 'r1', payee: 'Demo Fuel', action: { kind: 'account', account: 'Vehicle: Fuel' }, approved: true, createdAt: 1 },
    { id: 'r2', payee: 'Demo Fuel', min: 200, max: 400, action: { kind: 'account', account: 'Equipment Rental' }, approved: true, createdAt: 2 },
    { id: 'r3', payee: 'Mystery', action: { kind: 'account', account: 'Shop Supplies' }, approved: false, createdAt: 3 },
  ];
  const c = (i: number) => classify(items[i], items, rules, { bank: ['Business Checking', 'Business Savings'], cards: ['Example Card'] });
  eq('rules: merchant rule; the more specific amount rule wins for its range', `${c(2).kind}:${c(2).account}|${c(7).kind}:${c(7).account}`, 'rule:Vehicle: Fuel|rule:Equipment Rental');
  eq('rules: transfers, card payments and financing are never expensed (not proposable)', `${c(3).kind}:${c(3).proposable}|${c(4).kind}:${c(4).proposable}|${c(5).kind}:${c(5).proposable}`, 'transfer:false|payment:false|financing:false');
  eq('rules: history when no rule; a rule not yet approved does nothing; splits not proposable', `${c(1).kind}:${c(1).account}|${c(8).kind}|${c(6).proposable}`, 'history:Job Materials|none|false');
  let rv = newReview('Example Co');
  rv = { ...rv, items: Object.fromEntries(items.map((x) => [x.sourceId, x])) };
  const rows = classifyQueue(rv, rules, { bank: ['Business Checking'], cards: ['Example Card'] });
  const b = bulkApprove(rv, rows);
  eq('bulk: approves rule matches only (by default), never transfers, payments, financing or splits', b.approved.join(), 'Purchase:3,Purchase:8');
  const b2 = bulkApprove(b.review, rows, ['rule', 'history']);
  eq('bulk: history matches too when asked; decisions already made are kept', `${b2.approved.join()}|${b2.review.decisions['Purchase:3'].account}`, 'Purchase:2|Vehicle: Fuel');
  const props = toProposals(b2.review);
  eq('proposals for the connector: purchase id and account, one per decided purchase', J(props.map((x) => [x.purchase_id, x.to_account])), J([['3', 'Vehicle: Fuel'], ['8', 'Equipment Rental'], ['2', 'Job Materials']]));
  const nr = ruleFromDecision(items[1], 'Job Materials', 'r9', 9);
  eq('a rule from a decision: exact payee, approved by the owner who made it', `${nr.payeeExact}|${nr.approved}|${classify(it('10', '2026-11-01', 'Example Lumber Supply', 9, ['Uncategorized Expense']), [], [nr]).account}`, 'true|true|Job Materials');
  const br = bankRuleRows(rules);
  eq('bank rules export: a header and one row per approved account rule with a payee', `${br.length}|${br[0][0]}|${br[1][9]}|${br[1][12]}`, '3|Rule Name|Vehicle: Fuel|No');
}

console.log(failed ? `${failed} of ${failed + passed} bookkeeping checks FAILED` : `All ${passed} bookkeeping checks passed`);
if (failed) process.exit(1);
