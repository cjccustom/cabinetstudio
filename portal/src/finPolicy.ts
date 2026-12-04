// The financial safety policy (docs/development/FINANCIAL-SAFETY.md), enforced on the server, never left
// to an AI's instructions. Every QuickBooks call the recategorization ledger makes goes through gateway():
// a default-deny allowlist of exactly the calls the current write milestone needs. Anything else (payments,
// banking, transfers, deposits, journal entries, invoices, users, tokens, other entities, other paths,
// arbitrary queries, creates, deletes) is refused BEFORE any request leaves the worker.
//
//   GET  purchase/<digits>                      read one posted purchase
//   GET  query  (one fixed accounts query)      the chart of accounts, for the target check
//   GET  preferences                            the QuickBooks closing date
//   POST purchase  (update with Id, SyncToken,  the approved recategorization, only while writes are on,
//        requestid; never a create/delete)      not killed, and outside every protected period
//
// The write gate fails closed: a kill switch it can't read counts as on; a missing or malformed owner lock
// date (RECAT_LOCK_DATE), or a closing date it can't read, refuses the write.
import { writeAllowed, writesEnabled, type Company, type QbCall } from './recat';

type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** The only query the ledger may send (the accounts list for the target check). */
export const ACCOUNTS_QUERY = 'select * from Account where Active = true startposition 1 maxresults 1000';
/** Named for the record and the tests: never allowed, even if an approval asked for it. The allowlist refuses them anyway. */
export const NEVER = ['payment', 'billpayment', 'deposit', 'transfer', 'refundreceipt', 'creditcardpayment', 'salesreceipt', 'creditmemo', 'vendorcredit', 'journalentry', 'invoice', 'bill', 'customer', 'vendor', 'employee', 'account', 'item', 'companyinfo', 'user', 'attachable', 'upload', 'batch', 'cdc', 'reconcile', 'bankfeed', 'oauth2', 'tokens', 'revoke'];

/** A refusal by the policy: nothing was sent. `keep` = leave an approved proposal approved (writes paused), else it fails. */
export class PolicyRefusal extends Error {
  readonly refused = true;
  constructor(message: string, readonly keep = false) { super(`Refused by the financial safety policy: ${message}`); }
}
export const isRefusal = (e: unknown): e is PolicyRefusal => !!e && (e as PolicyRefusal).refused === true;

export interface WritePolicy {
  company: Company;
  /** RECAT_WRITES: "on" lets the real company be written; the sandbox is always on. */
  recatWrites?: string;
  /** RECAT_LOCK_DATE (YYYY-MM-DD): nothing dated on or before it is changed (filed years, reconciled statements). Required. */
  lockDate?: string;
  /** The owner's emergency stop. A failure to read it counts as stopped. */
  killed: () => Promise<boolean>;
  /** Told of every refused call (for the redacted audit). */
  onRefuse?: (what: string) => Promise<void> | void;
}
export type GatedCall = QbCall & {
  readonly gated: true;
  /** Why writes can't run now (kill switch, writes off), or null. */
  writeBlock(): Promise<string | null>;
  /** Why a transaction of this date can't be changed (protected period, missing or unreadable policy), or null. */
  periodBlock(txnDate: unknown): Promise<string | null>;
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const onlyKeys = (q: Record<string, string>, ok: string[]) => Object.keys(q).every((k) => ok.includes(k));

/** Whether a call is on the allowlist (the shape only; the write gate is checked separately). */
export function callAllowed(method: string, path: string, body: unknown, query: Record<string, string> = {}): boolean {
  if (typeof path !== 'string' || !/^[a-z]+(\/\d{1,12})?$/.test(path)) return false; // no "..", "?", "//", schemes, other hosts
  if (NEVER.includes(path.split('/')[0])) return false;
  if (method === 'GET') {
    if (body !== undefined) return false;
    if (/^purchase\/\d+$/.test(path)) return onlyKeys(query, ['minorversion']);
    if (path === 'query') return onlyKeys(query, ['query', 'minorversion']) && query.query === ACCOUNTS_QUERY;
    if (path === 'preferences') return onlyKeys(query, ['minorversion']);
    return false;
  }
  if (method === 'POST') return writeAllowed(method, path, body as Raw | undefined, query);
  return false;
}

/** Wrap the QuickBooks call in the policy. The ledger refuses to run with an unwrapped call. */
export function gateway(inner: QbCall, p: WritePolicy): GatedCall {
  const refuse = async (what: string, keep = false): Promise<never> => { try { await p.onRefuse?.(what); } catch { /* the refusal stands */ } throw new PolicyRefusal(what, keep); };
  const writeBlock = async () => {
    let killed = true;
    try { killed = await p.killed(); } catch { killed = true; }
    if (killed) return 'the owner has switched all QuickBooks writes off (emergency stop).';
    if (!writesEnabled(p.company, p.recatWrites)) return 'writes to this QuickBooks company are switched off (RECAT_WRITES).';
    return null;
  };
  const periodBlock = async (txnDate: unknown) => {
    if (!p.lockDate || !DAY.test(p.lockDate)) return 'no owner lock date is set (RECAT_LOCK_DATE, YYYY-MM-DD), so no period counts as open.';
    if (typeof txnDate !== 'string' || !DAY.test(txnDate)) return 'the transaction has no readable date.';
    let close = '';
    try {
      const prefs = (await inner('GET', 'preferences')) as Raw;
      if (!prefs.Preferences) return 'the QuickBooks preferences (closing date) couldn’t be read.';
      close = String(prefs.Preferences.AccountingInfoPrefs?.BookCloseDate ?? '');
      if (close && !DAY.test(close)) return 'the QuickBooks closing date couldn’t be understood.';
    } catch { return 'the QuickBooks closing date couldn’t be read.'; }
    const through = close > p.lockDate ? close : p.lockDate;
    return txnDate <= through ? `dated ${txnDate}, on or before ${through} (${through === close ? 'the QuickBooks closing date' : 'the owner’s lock date for filed, closed or reconciled periods'}); it isn’t changed.` : null;
  };
  const call = (async (method, path, body, query = {}) => {
    if (!callAllowed(method, path, body, query)) return refuse(`${String(method)} ${String(path).slice(0, 40)} isn’t an allowed QuickBooks call.`);
    if (method === 'POST') {
      const w = await writeBlock();
      if (w) return refuse(w, true);
      const d = await periodBlock((body as Raw).TxnDate);
      if (d) return refuse(d);
    }
    return inner(method, path, body, query);
  }) as GatedCall;
  return Object.assign(call, { gated: true as const, writeBlock, periodBlock });
}
export const isGated = (q: QbCall): q is GatedCall => (q as Partial<GatedCall>).gated === true;

/** Strip anything secret-looking from what goes in an audit record or an error kept in the ledger. */
export function redact<T>(v: T): T {
  if (typeof v === 'string') {
    return v
      .replace(/Bearer\s+[\w.~+/=-]+/gi, 'Bearer [redacted]')
      .replace(/\b(access_token|refresh_token|client_secret|id_token|code|password|authorization)(["':=\s]+)[^\s"',}]+/gi, '$1$2[redacted]')
      .replace(/eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/g, '[redacted]')
      .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
      .replace(/\b\d{9,17}\b(?=[^\d]*(routing|account|acct))/gi, '[number]')
      .replace(/\b[A-Za-z0-9_-]{40,}\b/g, '[redacted]') as T;
  }
  if (Array.isArray(v)) return v.map(redact) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([k]) => !/token|secret|password|authorization|cookie/i.test(k) || /^(syncToken|syncTokenBefore|syncTokenAfter|newSyncToken)$/.test(k)).map(([k, x]) => [k, redact(x)])) as T;
  return v;
}
