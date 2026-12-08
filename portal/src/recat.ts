// Controlled recategorization of POSTED QuickBooks purchases (7B). The only write it can make is an
// update of an existing Purchase (expense, check, card charge) that changes the account on chosen
// expense lines; it never creates a transaction (no duplicate expenses for bank-feed items, ever).
//
// Bound to one QuickBooks company and environment: every proposal, review, decision, audit record and
// execution carries the company id (realmId) and environment (sandbox or production) it was made for,
// and each step refuses if the connection now points elsewhere. The ledger lives in a Durable Object per
// company and environment, and every state change is one atomic compare-and-set in its transactional
// storage (no eventually-consistent reads decide anything):
//
//   propose   read the purchase, check the target account, store a before/after preview (revision 1)
//             with the SyncToken and a fingerprint of everything else. One open proposal per purchase.
//   review    the owner's page shows a review: the exact proposals and revisions displayed, saved
//             under a one-time id. Nothing is ticked by default.
//   decide    approve or reject the ticked proposals of that review, only at the revisions shown.
//   execute   claim (approved → executing, once), re-read the purchase and check it is unchanged, send
//             the update with that SyncToken and a stable requestid, then read it back separately and
//             check every field: the moved lines in their new account, every other line's account and
//             every other field as before.
//   uncertain a write whose outcome isn't known (network cut, timeout, server error) is never re-sent
//             blindly: reconcile reads the purchase and settles it as applied, safe to retry (same
//             requestid), or for the owner to look at.
//
// An AI never approves. "propose" access can propose and list; "execute" access can carry out what the
// owner approved. Writes to the real company stay off unless RECAT_WRITES is "on".

import { isGated, isRefusal, redact } from './finPolicy';

type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** The QuickBooks call for the connected company, injectable for tests. */
export type QbCall = (method: 'GET' | 'POST', path: string, body?: unknown, query?: Record<string, string>) => Promise<Raw>;
/** Which company and environment the connection points at right now. */
export interface Company { realmId: string; env: 'sandbox' | 'production' }

/** One atomic unit of work on transactional storage (a Durable Object's storage.transaction, or a mutex in tests). */
export interface Tx { get<T>(k: string): Promise<T | undefined>; put<T>(k: string, v: T): Promise<void>; list<T>(prefix: string): Promise<Map<string, T>> }
export interface Ledger { atomic<T>(fn: (tx: Tx) => Promise<T>): Promise<T> }

/** In-memory ledger with the same guarantees (one atomic unit at a time), for tests. */
export function memoryLedger(): Ledger & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  let chain: Promise<unknown> = Promise.resolve();
  const tx: Tx = {
    get: async <T>(k: string) => structuredClone(data.get(k)) as T | undefined,
    put: async <T>(k: string, v: T) => { data.set(k, structuredClone(v)); },
    list: async <T>(prefix: string) => new Map([...data.entries()].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, structuredClone(v) as T])),
  };
  return { data, atomic: <T>(fn: (t: Tx) => Promise<T>) => { const run = chain.then(() => fn(tx)); chain = run.catch(() => undefined); return run; } };
}

export interface RecatLine { lineId: string; amount: number; description: string | null; from: { id: string; name: string }; to: { id: string; name: string } }
export type RecatStatus = 'proposed' | 'approved' | 'rejected' | 'executing' | 'uncertain' | 'applied' | 'stale' | 'failed';
export interface Proposal {
  id: string;
  /** Bumped on every change: a decision is only taken at the revision the owner saw. */
  rev: number;
  company: Company;
  createdAt: number;
  by: string;
  reason: string;
  purchaseId: string;
  syncToken: string;
  fingerprint: string;
  /** Every account-based line's account at preview (moved or not), to check none else changes. */
  accountsBefore: Record<string, string>;
  txn: { date: string; payee: string | null; total: number; paidFrom: string | null; type: string | null };
  lines: RecatLine[];
  status: RecatStatus;
  approvedAt?: number; approvedBy?: string; reviewId?: string;
  executionId?: string; claimedAt?: number; attempts?: number;
  appliedAt?: number; newSyncToken?: string;
  error?: string;
}
export interface Review { id: string; company: Company; createdAt: number; items: { id: string; rev: number }[]; used?: boolean }

const P = 'p:', OPEN = 'open:', AUDIT = 'a:', REVIEW = 'r:';
const EXPENSE_TYPES = ['Expense', 'Other Expense', 'Cost of Goods Sold'];
const UNCAT = /uncategori[sz]ed|ask my accountant|suspense/i;
const sameCompany = (a: Company, b: Company) => a.realmId === b.realmId && a.env === b.env;
const companyErr = (x: { company: Company }, c: Company) => `Made for company ${x.company.realmId} (${x.company.env}); the connection is now ${c.realmId} (${c.env}). Nothing done.`;

/** Everything about a purchase except the expense lines' accounts and QuickBooks' own bookkeeping fields. */
export function fingerprint(pu: Raw): string {
  const { SyncToken: _s, MetaData: _m, ...rest } = pu;
  const o = { ...rest, Line: ((pu.Line ?? []) as Raw[]).map((l) => (l.AccountBasedExpenseLineDetail ? { ...l, AccountBasedExpenseLineDetail: { ...l.AccountBasedExpenseLineDetail, AccountRef: undefined } } : l)) };
  return JSON.stringify(o, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v));
}
const lineAccounts = (pu: Raw) => Object.fromEntries(((pu.Line ?? []) as Raw[]).filter((l) => l.AccountBasedExpenseLineDetail).map((l) => [String(l.Id), String(l.AccountBasedExpenseLineDetail.AccountRef?.value)]));

const audit = (tx: Tx, company: Company, now: number, entry: Raw) => tx.put(`${AUDIT}${String(now).padStart(15, '0')}:${Math.random().toString(36).slice(2, 8)}`, { at: now, company, ...redact(entry) });
export async function auditLog(l: Ledger): Promise<Raw[]> { return l.atomic(async (tx) => [...(await tx.list<Raw>(AUDIT)).values()]); }
export async function getProposal(l: Ledger, id: string): Promise<Proposal | undefined> { return l.atomic((tx) => tx.get<Proposal>(P + id)); }
export async function listProposals(l: Ledger, status?: RecatStatus): Promise<Proposal[]> {
  return l.atomic(async (tx) => [...(await tx.list<Proposal>(P)).values()].filter((x) => !status || x.status === status).sort((a, b) => a.createdAt - b.createdAt));
}

/** Read the purchase and accounts, then store the proposal atomically (one open proposal per purchase). */
export async function propose(qb: QbCall, l: Ledger, company: Company, a: { purchaseId: string; to: string; lineIds?: string[]; reason?: string }, by: string, newId: () => string, now = Date.now()): Promise<Proposal> {
  if (!/^\d{1,12}$/.test(String(a.purchaseId))) throw new Error('purchaseId must be a QuickBooks purchase id (digits).');
  if (typeof a.to !== 'string' || !a.to.trim() || a.to.length > 100 || /[\u0000-\u001f]/.test(a.to)) throw new Error('to_account must be an account id or name (up to 100 characters).');
  if (a.lineIds !== undefined && (!Array.isArray(a.lineIds) || a.lineIds.length > 50 || !a.lineIds.every((v) => /^\d{1,6}$/.test(String(v))))) throw new Error('line_ids must be up to 50 line ids (digits).');
  const pu = (await qb('GET', `purchase/${a.purchaseId}`)).Purchase as Raw | undefined;
  if (!pu) throw new Error(`No purchase ${a.purchaseId}.`);
  if (isGated(qb)) { const why = await qb.periodBlock(pu.TxnDate); if (why) throw new Error(`Not proposed: ${why}`); }
  const accounts = ((await qb('GET', 'query', undefined, { query: 'select * from Account where Active = true startposition 1 maxresults 1000' })).QueryResponse?.Account ?? []) as Raw[];
  const want = String(a.to).trim().toLowerCase();
  const target = accounts.find((x) => String(x.Id) === String(a.to)) ?? accounts.find((x) => String(x.FullyQualifiedName ?? x.Name).toLowerCase() === want) ?? accounts.find((x) => String(x.Name).toLowerCase() === want);
  if (!target) throw new Error(`No active account "${a.to}".`);
  if (!EXPENSE_TYPES.includes(String(target.AccountType))) throw new Error(`"${target.Name}" is a ${target.AccountType} account; an expense line can only be moved to an expense, other expense or cost of goods sold account.`);
  if (UNCAT.test(String(target.Name))) throw new Error('The target is itself an uncategorized account.');
  const lines = ((pu.Line ?? []) as Raw[]).filter((x) => x.DetailType === 'AccountBasedExpenseLineDetail' && (a.lineIds?.length ? a.lineIds.includes(String(x.Id)) : UNCAT.test(String(x.AccountBasedExpenseLineDetail?.AccountRef?.name ?? ''))));
  if (a.lineIds?.length && lines.length !== new Set(a.lineIds).size) throw new Error('Some of those lines aren’t expense (account) lines on this purchase.');
  if (!lines.length) throw new Error('No line to move: none is in an uncategorized account (name the lines to move another).');
  const moves = lines.filter((x) => String(x.AccountBasedExpenseLineDetail.AccountRef?.value) !== String(target.Id));
  if (!moves.length) throw new Error(`Already in ${target.Name}.`);
  const x: Proposal = {
    id: newId(), rev: 1, company, createdAt: now, by, reason: redact(String(a.reason ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 300)), purchaseId: String(pu.Id), syncToken: String(pu.SyncToken), fingerprint: fingerprint(pu), accountsBefore: lineAccounts(pu),
    txn: { date: pu.TxnDate, payee: pu.EntityRef?.name ?? null, total: Number(pu.TotalAmt) || 0, paidFrom: pu.AccountRef?.name ?? null, type: pu.PaymentType ?? null },
    lines: moves.map((m) => ({ lineId: String(m.Id), amount: Number(m.Amount) || 0, description: m.Description ?? null, from: { id: String(m.AccountBasedExpenseLineDetail.AccountRef?.value), name: String(m.AccountBasedExpenseLineDetail.AccountRef?.name ?? '') }, to: { id: String(target.Id), name: String(target.FullyQualifiedName ?? target.Name) } })),
    status: 'proposed',
  };
  return l.atomic(async (tx) => {
    const open = await tx.get<string>(OPEN + x.purchaseId);
    if (open) throw new Error(`Purchase ${x.purchaseId} already has an open proposal (${open}); decide or finish that first.`);
    await tx.put(OPEN + x.purchaseId, x.id);
    await tx.put(P + x.id, x);
    await audit(tx, company, now, { event: 'proposed', id: x.id, rev: 1, by, purchaseId: x.purchaseId, syncToken: x.syncToken, lines: x.lines.map((m) => ({ lineId: m.lineId, from: m.from.name, to: m.to.name, amount: m.amount })) });
    return x;
  });
}

/** The owner's review page: the proposals and revisions shown, saved under a one-time id. */
export async function openReview(l: Ledger, company: Company, newId: () => string, now = Date.now()): Promise<{ review: Review; proposals: Proposal[] }> {
  return l.atomic(async (tx) => {
    const proposals = [...(await tx.list<Proposal>(P)).values()].filter((x) => x.status === 'proposed' && sameCompany(x.company, company)).sort((a, b) => a.createdAt - b.createdAt);
    const review: Review = { id: newId(), company, createdAt: now, items: proposals.map((x) => ({ id: x.id, rev: x.rev })) };
    await tx.put(REVIEW + review.id, review);
    return { review, proposals };
  });
}

/** Approve or reject the ticked proposals of one review, only at the revisions it showed; the review is then used up. */
export async function decide(l: Ledger, company: Company, reviewId: string, ids: string[], decision: 'approved' | 'rejected', who: string, now = Date.now()): Promise<{ done: Proposal[]; skipped: { id: string; why: string }[] }> {
  return l.atomic(async (tx) => {
    const r = await tx.get<Review>(REVIEW + reviewId);
    if (!r) throw new Error('That review page isn’t known; reload it.');
    if (!sameCompany(r.company, company)) throw new Error(companyErr(r, company));
    if (r.used) throw new Error('That review page was already submitted; reload it to see where things stand.');
    if (now - r.createdAt > 60 * 60e3) throw new Error('That review page is over an hour old; reload it.');
    await tx.put(REVIEW + reviewId, { ...r, used: true });
    const done: Proposal[] = [], skipped: { id: string; why: string }[] = [];
    for (const id of [...new Set(ids)]) {
      const shown = r.items.find((i) => i.id === id);
      const x = await tx.get<Proposal>(P + id);
      if (!shown || !x) { skipped.push({ id, why: 'not on the page you reviewed' }); continue; }
      if (x.rev !== shown.rev || x.status !== 'proposed') { skipped.push({ id, why: `changed since you saw it (now ${x.status}, revision ${x.rev})` }); continue; }
      const y: Proposal = { ...x, rev: x.rev + 1, status: decision, ...(decision === 'approved' ? { approvedAt: now, approvedBy: who, reviewId } : {}) };
      await tx.put(P + id, y);
      if (decision === 'rejected') await tx.put(OPEN + x.purchaseId, '');
      await audit(tx, company, now, { event: decision, id, rev: y.rev, by: who, reviewId, purchaseId: x.purchaseId });
      done.push(y);
    }
    return { done, skipped };
  });
}

/** The only write this module makes: an update (Id and SyncToken present) of a Purchase, with a requestid. Never a create. */
export function writeAllowed(method: string, path: string, body: Raw | undefined, query: Record<string, string> = {}): boolean {
  return method === 'POST' && path === 'purchase' && !!body && typeof body.Id === 'string' && /^\d+$/.test(body.Id) && typeof body.SyncToken === 'string' && !!query.requestid && Object.keys(query).every((k) => k === 'requestid' || k === 'minorversion');
}
/**
 * The exact change an approval allows, checked on the body about to be sent: the same purchase at the same
 * SyncToken, every field but the moved lines' AccountRef identical (amounts, dates, payee, the paid-from
 * bank or card account, payment type, memo, line count and order), each moved line in its approved account
 * and every other line where it was. Anything else is refused and nothing is sent.
 */
export function changeAllowed(x: Proposal, before: Raw, body: Raw): string | null {
  if (String(body.Id) !== x.purchaseId || String(before.Id) !== x.purchaseId) return 'not the approved purchase.';
  if (String(body.SyncToken) !== String(before.SyncToken) || String(before.SyncToken) !== x.syncToken) return 'not the approved revision of the purchase.';
  // QuickBooks returns sparse: false on every record; a sparse update (true) would let fields drop out silently
  if (body.sparse === true || before.sparse === true) return 'not a plain full update.';
  if (fingerprint(body) !== fingerprint(before) || fingerprint(before) !== x.fingerprint) return 'a field besides the lines’ accounts would change.';
  const now = lineAccounts(body), moved = new Map(x.lines.map((m) => [m.lineId, m.to.id]));
  if (Object.keys(now).length !== Object.keys(x.accountsBefore).length) return 'the lines would change.';
  for (const id of moved.keys()) if (!(id in x.accountsBefore)) return `line ${id} isn’t an expense line of this purchase.`;
  for (const [line, acct] of Object.entries(x.accountsBefore)) if (now[line] !== (moved.get(line) ?? acct)) return `line ${line} would go to an account that wasn’t approved.`;
  const paidFrom = String(before.AccountRef?.value ?? '');
  if (paidFrom && [...moved.values()].includes(paidFrom)) return 'a line would move to the bank or card account it was paid from.';
  return null;
}

/** One requestid per proposal, stable across retries, so QuickBooks applies it at most once. */
export const requestIdOf = (x: Proposal) => `recat-${x.company.realmId}-${x.id}`;

type Settle = { status: RecatStatus; error?: string; newSyncToken?: string };
async function finish(l: Ledger, x: Proposal, executionId: string, s: Settle, by: string, now: number, extra: Raw = {}): Promise<Proposal> {
  return l.atomic(async (tx) => {
    const cur = await tx.get<Proposal>(P + x.id);
    if (!cur || cur.executionId !== executionId) throw new Error('Another execution took this proposal over; nothing recorded from this one.');
    const y: Proposal = { ...cur, rev: cur.rev + 1, status: s.status, ...(s.error ? { error: redact(s.error) } : { error: undefined }), ...(s.status === 'applied' ? { appliedAt: now, newSyncToken: s.newSyncToken } : {}) };
    await tx.put(P + x.id, y);
    if (['applied', 'stale', 'failed'].includes(s.status)) await tx.put(OPEN + x.purchaseId, '');
    await audit(tx, x.company, now, { event: s.status, id: x.id, rev: y.rev, by, purchaseId: x.purchaseId, executionId, ...(s.error ? { error: s.error } : {}), ...extra });
    return y;
  });
}

/** Read the purchase back on its own and check every field against the preview, with the moved lines in their new account. */
function verify(x: Proposal, after: Raw | undefined): string | null {
  if (!after) return 'The purchase couldn’t be read back.';
  if (fingerprint(after) !== x.fingerprint) return 'Something besides the accounts differs from the preview after the update.';
  const now = lineAccounts(after), moved = new Map(x.lines.map((m) => [m.lineId, m.to.id]));
  if (Object.keys(now).length !== Object.keys(x.accountsBefore).length) return 'The number of lines changed.';
  for (const [line, acct] of Object.entries(x.accountsBefore)) {
    const want = moved.get(line) ?? acct;
    if (now[line] !== want) return `Line ${line} is in account ${now[line]}, expected ${want}.`;
  }
  return null;
}

/**
 * Execute one approved proposal: claimed once (atomically), checked against QuickBooks, written once with
 * a stable requestid, read back separately and verified. A write whose outcome is unknown becomes
 * "uncertain" and is settled only by reconcile, never re-sent blindly.
 */
export async function execute(qb: QbCall, l: Ledger, company: Company, id: string, by: string, newId: () => string, now = Date.now()): Promise<Proposal> {
  const executionId = newId();
  const x = await l.atomic(async (tx) => {
    const cur = await tx.get<Proposal>(P + id);
    if (!cur) throw new Error(`No proposal ${id}.`);
    if (!sameCompany(cur.company, company)) throw new Error(companyErr(cur, company));
    if (cur.status === 'applied') return cur;
    if (cur.status !== 'approved') throw new Error(`Proposal ${id} is ${cur.status}; only approved proposals are executed${cur.status === 'uncertain' ? ' (an uncertain one is settled with reconcile)' : ''}.`);
    const y: Proposal = { ...cur, rev: cur.rev + 1, status: 'executing', executionId, claimedAt: now, attempts: (cur.attempts ?? 0) + 1 };
    await tx.put(P + id, y);
    await audit(tx, company, now, { event: 'executing', id, rev: y.rev, by, executionId, purchaseId: cur.purchaseId });
    return y;
  });
  if (x.status === 'applied') return x;
  // Unchanged since the preview?
  let pu: Raw | undefined;
  try { pu = (await qb('GET', `purchase/${x.purchaseId}`)).Purchase as Raw | undefined; } catch (e) { return finish(l, x, executionId, { status: 'approved', error: `Couldn’t read the purchase (${(e as Error).message}); nothing was sent, try again.` }, by, now); }
  if (!pu) return finish(l, x, executionId, { status: 'stale', error: 'The purchase no longer exists.' }, by, now);
  if (String(pu.SyncToken) !== x.syncToken) return finish(l, x, executionId, { status: 'stale', error: `Changed in QuickBooks since the preview (SyncToken ${x.syncToken} → ${pu.SyncToken}). Propose it again.` }, by, now);
  if (fingerprint(pu) !== x.fingerprint) return finish(l, x, executionId, { status: 'stale', error: 'Something besides the accounts differs from the preview. Propose it again.' }, by, now);
  const accs = lineAccounts(pu);
  for (const [line, acct] of Object.entries(x.accountsBefore)) if (accs[line] !== acct) return finish(l, x, executionId, { status: 'stale', error: `Line ${line} isn’t in the account it was in at preview.` }, by, now);
  const moved = new Map(x.lines.map((m) => [m.lineId, m]));
  const body: Raw = { ...pu, Line: ((pu.Line ?? []) as Raw[]).map((ln) => (moved.has(String(ln.Id)) ? { ...ln, AccountBasedExpenseLineDetail: { ...ln.AccountBasedExpenseLineDetail, AccountRef: { value: moved.get(String(ln.Id))!.to.id, name: moved.get(String(ln.Id))!.to.name } } } : ln)) };
  delete body.MetaData;
  const query = { requestid: requestIdOf(x) };
  const bad = changeAllowed(x, pu, body);
  if (bad) return finish(l, x, executionId, { status: 'failed', error: `Refused by the financial safety policy: ${bad} Nothing was sent.` }, by, now);
  if (!writeAllowed('POST', 'purchase', body, query)) return finish(l, x, executionId, { status: 'failed', error: 'Refused: not an update of an existing purchase.' }, by, now);
  try { await qb('POST', 'purchase', body, query); } catch (e) {
    const m = String((e as Error).message);
    if (isRefusal(e)) return finish(l, x, executionId, { status: e.keep ? 'approved' : 'failed', error: `${m} Nothing was sent.` }, by, now);
    // A definite refusal (stale object, validation) is settled; anything else (network, timeout, 5xx) is uncertain
    if (/stale object|5010/i.test(m)) return finish(l, x, executionId, { status: 'stale', error: `QuickBooks refused it as out of date: ${m}` }, by, now);
    if (/validation|6000|2010|\b4\d\d\b/i.test(m) && !/\b(408|429)\b/.test(m)) return finish(l, x, executionId, { status: 'failed', error: `QuickBooks refused it: ${m}` }, by, now);
    return finish(l, x, executionId, { status: 'uncertain', error: `The outcome isn’t known (${m}). Reconcile settles it; it won’t be sent again blindly.` }, by, now, { requestid: query.requestid });
  }
  return settleFromQuickBooks(qb, l, x, executionId, by, now, query.requestid);
}

/** Read the purchase on its own and settle the proposal from what QuickBooks actually holds. */
async function settleFromQuickBooks(qb: QbCall, l: Ledger, x: Proposal, executionId: string, by: string, now: number, requestid: string): Promise<Proposal> {
  let after: Raw | undefined;
  try { after = (await qb('GET', `purchase/${x.purchaseId}`)).Purchase as Raw | undefined; } catch (e) {
    return finish(l, x, executionId, { status: 'uncertain', error: `Sent, but it couldn’t be read back (${(e as Error).message}). Reconcile settles it.` }, by, now, { requestid });
  }
  const bad = verify(x, after);
  if (bad) return finish(l, x, executionId, { status: 'failed', error: `${bad} Check it in QuickBooks.` }, by, now, { requestid });
  return finish(l, x, executionId, { status: 'applied', newSyncToken: String(after!.SyncToken) }, by, now, { requestid, syncTokenBefore: x.syncToken, syncTokenAfter: String(after!.SyncToken), lines: x.lines.map((m) => ({ lineId: m.lineId, from: m.from.name, to: m.to.name, amount: m.amount })) });
}

/**
 * Settle an uncertain proposal from QuickBooks: already applied (verified) → applied; untouched at the
 * preview's SyncToken → sent again with the same requestid (QuickBooks applies it at most once); anything
 * else → failed, for the owner to look at in QuickBooks.
 */
export async function reconcile(qb: QbCall, l: Ledger, company: Company, id: string, by: string, newId: () => string, now = Date.now()): Promise<Proposal> {
  if (!/^[\w-]{1,64}$/.test(String(id))) throw new Error('id must be a proposal id.');
  const executionId = newId();
  const x = await l.atomic(async (tx) => {
    const cur = await tx.get<Proposal>(P + id);
    if (!cur) throw new Error(`No proposal ${id}.`);
    if (!sameCompany(cur.company, company)) throw new Error(companyErr(cur, company));
    if (cur.status !== 'uncertain') throw new Error(`Proposal ${id} is ${cur.status}; only an uncertain one is reconciled.`);
    const y: Proposal = { ...cur, rev: cur.rev + 1, status: 'executing', executionId, claimedAt: now };
    await tx.put(P + id, y);
    await audit(tx, company, now, { event: 'reconciling', id, rev: y.rev, by, executionId });
    return y;
  });
  let pu: Raw | undefined;
  try { pu = (await qb('GET', `purchase/${x.purchaseId}`)).Purchase as Raw | undefined; } catch (e) { return finish(l, x, executionId, { status: 'uncertain', error: `Still can’t read it (${(e as Error).message}).` }, by, now); }
  if (!verify(x, pu)) return finish(l, x, executionId, { status: 'applied', newSyncToken: String(pu!.SyncToken) }, by, now, { found: 'already applied' });
  const untouched = pu && String(pu.SyncToken) === x.syncToken && fingerprint(pu) === x.fingerprint && Object.entries(x.accountsBefore).every(([k, v]) => lineAccounts(pu!)[k] === v);
  if (!untouched) return finish(l, x, executionId, { status: 'failed', error: 'QuickBooks holds neither the preview nor the intended result: look at it there.' }, by, now);
  const body: Raw = { ...pu, Line: ((pu!.Line ?? []) as Raw[]).map((ln) => { const m = x.lines.find((q) => q.lineId === String(ln.Id)); return m ? { ...ln, AccountBasedExpenseLineDetail: { ...ln.AccountBasedExpenseLineDetail, AccountRef: { value: m.to.id, name: m.to.name } } } : ln; }) };
  delete body.MetaData;
  const query = { requestid: requestIdOf(x) };
  const bad = changeAllowed(x, pu!, body);
  if (bad) return finish(l, x, executionId, { status: 'failed', error: `Refused by the financial safety policy: ${bad} Nothing was sent.` }, by, now);
  try { await qb('POST', 'purchase', body, query); } catch (e) { if (isRefusal(e)) return finish(l, x, executionId, { status: e.keep ? 'uncertain' : 'failed', error: `${(e as Error).message} Nothing was sent.` }, by, now); return finish(l, x, executionId, { status: 'uncertain', error: `Retried with the same requestid; outcome still unknown (${(e as Error).message}).` }, by, now, { requestid: query.requestid }); }
  return settleFromQuickBooks(qb, l, x, executionId, by, now, query.requestid);
}

/** Whether writes are switched on: always against the sandbox; for the real company only with RECAT_WRITES = "on". */
export const writesEnabled = (company: Company, recatWrites?: string) => company.env === 'sandbox' || recatWrites === 'on';
