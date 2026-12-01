// Controlled recategorization of POSTED QuickBooks purchases (7B). The only write it can make is an
// update of an existing Purchase (expense, check, card charge) that changes the account on chosen
// expense lines; it never creates a transaction (no duplicate expenses for bank-feed items, ever).
//
//   propose   an AI (or the desktop review) names a purchase and the account it should be in. The
//             purchase is read, the target account checked (active, an expense-type account), and a
//             before/after preview stored with the SyncToken and a fingerprint of everything else. Read only.
//   approve   the owner, on the /fin/review page with the SHOP_KEY, approves proposals one by one or in bulk.
//   apply     an approved proposal is applied once: the purchase is read again and must be unchanged
//             (same SyncToken, same fingerprint, the lines still in the accounts the preview showed);
//             the update is sent with that SyncToken and the proposal id as QuickBooks' requestid (so a
//             retry can't apply twice); the result is read back and checked; every step is logged.
//
// Nothing here is exposed to an AI unless its address was made with "propose" access, and an AI can
// never approve. Disabled entirely unless RECAT_WRITES is "on" (or the company is the sandbox).
import type { Env } from './store';

type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** The QuickBooks call, injectable for tests. */
export type QbCall = (method: 'GET' | 'POST', path: string, body?: unknown, query?: Record<string, string>) => Promise<Raw>;

export interface RecatLine { lineId: string; amount: number; description: string | null; from: { id: string; name: string }; to: { id: string; name: string } }
export type RecatStatus = 'proposed' | 'approved' | 'rejected' | 'applied' | 'stale' | 'failed';
export interface Proposal {
  id: string;
  createdAt: number;
  /** Which connector address (or "desktop review") proposed it. */
  by: string;
  reason: string;
  purchaseId: string;
  syncToken: string;
  fingerprint: string;
  txn: { date: string; payee: string | null; total: number; paidFrom: string | null; type: string | null };
  lines: RecatLine[];
  status: RecatStatus;
  approvedAt?: number; approvedBy?: string;
  appliedAt?: number; newSyncToken?: string;
  error?: string;
}

/** Store for proposals and the audit log (KV in the portal; a Map in tests). */
export interface RecatStore { get(k: string): Promise<string | null>; put(k: string, v: string): Promise<void>; list(prefix: string): Promise<string[]> }
export const kvStore = (env: Env): RecatStore => ({
  get: async (k) => { const v = await env.PORTAL.get(k, 'json'); return v == null ? null : JSON.stringify(v); },
  put: (k, v) => env.PORTAL.put(k, v),
  list: async (prefix) => (await env.PORTAL.list({ prefix })).keys.map((k) => k.name),
});

const P = 'recat:';
const AUDIT = 'recataudit:';
const EXPENSE_TYPES = ['Expense', 'Other Expense', 'Cost of Goods Sold'];

/** Everything about a purchase except the expense lines' accounts and QuickBooks' own bookkeeping fields: any other change makes a preview stale. */
export function fingerprint(pu: Raw): string {
  const strip = (o: Raw): Raw => {
    const { SyncToken: _s, MetaData: _m, ...rest } = o;
    return { ...rest, Line: ((o.Line ?? []) as Raw[]).map((l) => (l.AccountBasedExpenseLineDetail ? { ...l, AccountBasedExpenseLineDetail: { ...l.AccountBasedExpenseLineDetail, AccountRef: undefined } } : l)) };
  };
  return JSON.stringify(strip(pu), (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v));
}

async function audit(store: RecatStore, entry: Raw) {
  await store.put(`${AUDIT}${new Date().toISOString()}:${Math.random().toString(36).slice(2, 8)}`, JSON.stringify(entry));
}
export async function auditLog(store: RecatStore): Promise<Raw[]> {
  const keys = (await store.list(AUDIT)).sort();
  return (await Promise.all(keys.map(async (k) => JSON.parse((await store.get(k)) ?? '{}')))) as Raw[];
}
export async function getProposal(store: RecatStore, id: string): Promise<Proposal | null> {
  const v = await store.get(P + id);
  return v ? (JSON.parse(v) as Proposal) : null;
}
const save = (store: RecatStore, x: Proposal) => store.put(P + x.id, JSON.stringify(x));
export async function listProposals(store: RecatStore, status?: RecatStatus): Promise<Proposal[]> {
  const all = await Promise.all((await store.list(P)).map(async (k) => JSON.parse((await store.get(k)) ?? 'null') as Proposal));
  return all.filter((x) => x && (!status || x.status === status)).sort((a, b) => a.createdAt - b.createdAt);
}

const UNCAT = /uncategori[sz]ed|ask my accountant|suspense/i;

/**
 * A proposal: which purchase, which account it should be in, and (optionally) which lines; by default
 * the lines now in an uncategorized, ask-my-accountant or suspense account. Read only.
 */
export async function propose(qb: QbCall, store: RecatStore, a: { purchaseId: string; to: string; lineIds?: string[]; reason?: string }, by: string, newId: () => string, now = Date.now()): Promise<Proposal> {
  if (!/^\d+$/.test(String(a.purchaseId))) throw new Error('purchaseId must be a QuickBooks purchase id (digits).');
  const open = (await listProposals(store)).find((x) => x.purchaseId === String(a.purchaseId) && (x.status === 'proposed' || x.status === 'approved'));
  if (open) throw new Error(`Purchase ${a.purchaseId} already has an open proposal (${open.id}); approve, reject or apply that first.`);
  const pu = (await qb('GET', `purchase/${a.purchaseId}`)).Purchase as Raw | undefined;
  if (!pu) throw new Error(`No purchase ${a.purchaseId}.`);
  const accounts = ((await qb('GET', 'query', undefined, { query: "select * from Account where Active = true startposition 1 maxresults 1000" })).QueryResponse?.Account ?? []) as Raw[];
  const want = String(a.to).trim().toLowerCase();
  const target = accounts.find((x) => String(x.Id) === String(a.to)) ?? accounts.find((x) => String(x.FullyQualifiedName ?? x.Name).toLowerCase() === want) ?? accounts.find((x) => String(x.Name).toLowerCase() === want);
  if (!target) throw new Error(`No active account "${a.to}".`);
  if (!EXPENSE_TYPES.includes(String(target.AccountType))) throw new Error(`"${target.Name}" is a ${target.AccountType} account; an expense line can only be moved to an expense, other expense or cost of goods sold account.`);
  if (UNCAT.test(String(target.Name))) throw new Error('The target is itself an uncategorized account.');
  const lines = ((pu.Line ?? []) as Raw[]).filter((l) => l.DetailType === 'AccountBasedExpenseLineDetail' && (a.lineIds?.length ? a.lineIds.includes(String(l.Id)) : UNCAT.test(String(l.AccountBasedExpenseLineDetail?.AccountRef?.name ?? ''))));
  if (a.lineIds?.length && lines.length !== a.lineIds.length) throw new Error('Some of those lines aren’t expense (account) lines on this purchase.');
  if (!lines.length) throw new Error('No line to move: none is in an uncategorized account (name the lines to move another).');
  const moves = lines.filter((l) => String(l.AccountBasedExpenseLineDetail.AccountRef?.value) !== String(target.Id));
  if (!moves.length) throw new Error(`Already in ${target.Name}.`);
  const x: Proposal = {
    id: newId(), createdAt: now, by, reason: String(a.reason ?? '').slice(0, 300), purchaseId: String(pu.Id), syncToken: String(pu.SyncToken), fingerprint: fingerprint(pu),
    txn: { date: pu.TxnDate, payee: pu.EntityRef?.name ?? null, total: Number(pu.TotalAmt) || 0, paidFrom: pu.AccountRef?.name ?? null, type: pu.PaymentType ?? null },
    lines: moves.map((l) => ({ lineId: String(l.Id), amount: Number(l.Amount) || 0, description: l.Description ?? null, from: { id: String(l.AccountBasedExpenseLineDetail.AccountRef?.value), name: String(l.AccountBasedExpenseLineDetail.AccountRef?.name ?? '') }, to: { id: String(target.Id), name: String(target.FullyQualifiedName ?? target.Name) } })),
    status: 'proposed',
  };
  await save(store, x);
  await audit(store, { at: now, event: 'proposed', id: x.id, by, purchaseId: x.purchaseId, syncToken: x.syncToken, lines: x.lines.map((l) => ({ lineId: l.lineId, from: l.from.name, to: l.to.name, amount: l.amount })) });
  return x;
}

/** The owner's decision, one or many at once. Only proposals still open can change. */
export async function decide(store: RecatStore, ids: string[], decision: 'approved' | 'rejected', who: string, now = Date.now()): Promise<Proposal[]> {
  const out: Proposal[] = [];
  for (const id of ids) {
    const x = await getProposal(store, id);
    if (!x || x.status !== 'proposed') continue;
    const y: Proposal = { ...x, status: decision, ...(decision === 'approved' ? { approvedAt: now, approvedBy: who } : {}) };
    await save(store, y);
    await audit(store, { at: now, event: decision, id, by: who, purchaseId: x.purchaseId });
    out.push(y);
  }
  return out;
}

/** The only write this module makes: an update (Id and SyncToken present) of a Purchase. Never a create. */
export function writeAllowed(method: string, path: string, body: Raw | undefined, query: Record<string, string> = {}): boolean {
  return method === 'POST' && path === 'purchase' && !!body && typeof body.Id === 'string' && /^\d+$/.test(body.Id) && typeof body.SyncToken === 'string' && !!query.requestid && !('operation' in query);
}

/** Apply one approved proposal: once, only if nothing changed since the preview, verified after. */
export async function apply(qb: QbCall, store: RecatStore, id: string, by: string, now = Date.now()): Promise<Proposal> {
  const x = await getProposal(store, id);
  if (!x) throw new Error(`No proposal ${id}.`);
  if (x.status === 'applied') return x; // already done: nothing is sent again
  if (x.status !== 'approved') throw new Error(`Proposal ${id} is ${x.status}; only approved proposals are applied.`);
  const fail = async (status: RecatStatus, error: string) => { const y = { ...x, status, error }; await save(store, y); await audit(store, { at: now, event: status, id, by, purchaseId: x.purchaseId, error }); return y; };
  const pu = (await qb('GET', `purchase/${x.purchaseId}`)).Purchase as Raw | undefined;
  if (!pu) return fail('stale', 'The purchase no longer exists.');
  if (String(pu.SyncToken) !== x.syncToken) return fail('stale', `Changed in QuickBooks since the preview (SyncToken ${x.syncToken} → ${pu.SyncToken}). Propose it again.`);
  if (fingerprint(pu) !== x.fingerprint) return fail('stale', 'Something besides the accounts differs from the preview. Propose it again.');
  const byId = new Map(((pu.Line ?? []) as Raw[]).map((l) => [String(l.Id), l]));
  for (const m of x.lines) if (String(byId.get(m.lineId)?.AccountBasedExpenseLineDetail?.AccountRef?.value) !== m.from.id) return fail('stale', `Line ${m.lineId} isn’t in ${m.from.name} any more.`);
  const moved = new Map(x.lines.map((m) => [m.lineId, m]));
  const body = { ...pu, Line: ((pu.Line ?? []) as Raw[]).map((l) => (moved.has(String(l.Id)) ? { ...l, AccountBasedExpenseLineDetail: { ...l.AccountBasedExpenseLineDetail, AccountRef: { value: moved.get(String(l.Id))!.to.id, name: moved.get(String(l.Id))!.to.name } } } : l)) };
  delete (body as Raw).MetaData;
  const query = { requestid: `recat-${x.id}` };
  if (!writeAllowed('POST', 'purchase', body, query)) return fail('failed', 'Refused: not an update of an existing purchase.');
  let res: Raw;
  try { res = await qb('POST', 'purchase', body, query); } catch (e) { return fail('failed', String((e as Error).message)); }
  const after = res.Purchase as Raw | undefined;
  // Verify: the moved lines in their new accounts, everything else as it was
  const okLines = !!after && x.lines.every((m) => String(((after.Line ?? []) as Raw[]).find((l) => String(l.Id) === m.lineId)?.AccountBasedExpenseLineDetail?.AccountRef?.value) === m.to.id);
  if (!after || !okLines || fingerprint(after) !== x.fingerprint) return fail('failed', 'QuickBooks accepted the update but the result doesn’t match the preview; check it there.');
  const y: Proposal = { ...x, status: 'applied', appliedAt: now, newSyncToken: String(after.SyncToken) };
  await save(store, y);
  await audit(store, { at: now, event: 'applied', id, by, purchaseId: x.purchaseId, syncTokenBefore: x.syncToken, syncTokenAfter: y.newSyncToken, requestid: query.requestid, lines: x.lines.map((l) => ({ lineId: l.lineId, from: l.from.name, to: l.to.name, amount: l.amount })) });
  return y;
}

/** Whether writes are switched on: always against the sandbox; for the real company only with RECAT_WRITES = "on" (the owner's decision, set in Cloudflare). */
export const writesEnabled = (env: Env) => String(env.QB_ENV || '').toLowerCase() === 'sandbox' || String((env as unknown as Raw).RECAT_WRITES || '') === 'on';
