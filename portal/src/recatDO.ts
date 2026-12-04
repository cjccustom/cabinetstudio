// The recategorization ledger's home (7B): one Durable Object per QuickBooks company and environment
// (named "<env>:<realmId>"), whose transactional storage makes every proposal, review, decision and
// execution step atomic. Every request names the company it is for; the Object checks it against the
// QuickBooks connection as it stands right now, so nothing made for one company can touch another.
import type { Env } from './store';
import { randomToken } from './store';
import { getConn, qb } from './qb';
import { gateway, isGated, type GatedCall } from './finPolicy';
import { auditLog, decide, execute, listProposals, openReview, propose, reconcile, type Company, type Ledger, type QbCall, type RecatStatus, type Tx } from './recat';

interface Txn { get<T>(k: string): Promise<T | undefined>; put<T>(k: string, v: T): Promise<void>; list<T>(o: { prefix: string }): Promise<Map<string, T>> }
interface DOStorage { transaction<T>(fn: (txn: Txn) => Promise<T>): Promise<T> }

/** The company the connection points at right now. */
export async function currentCompany(env: Env): Promise<Company | null> {
  const c = await getConn(env);
  return c ? { realmId: c.realmId, env: String(env.QB_ENV || '').toLowerCase() === 'sandbox' ? 'sandbox' : 'production' } : null;
}
export const ledgerName = (c: Company) => `${c.env}:${c.realmId}`;

export type RecatOp =
  | { op: 'propose'; args: { purchaseId: string; to: string; lineIds?: string[]; reason?: string }; by: string }
  | { op: 'list'; status?: RecatStatus }
  | { op: 'review' }
  | { op: 'decide'; reviewId: string; ids: string[]; decision: 'approved' | 'rejected'; by: string }
  | { op: 'executeApproved'; by: string }
  | { op: 'reconcile'; id: string; by: string }
  | { op: 'audit' }
  /** The owner's emergency stop for this company (from /fin with the SHOP_KEY; the global stop is the KV flag). */
  | { op: 'killSwitch'; on: boolean; by: string }
  /** Sandbox only: lose the response of the next write after QuickBooks applies it (tests uncertain outcomes). */
  | { op: 'sandboxFault'; by: string };

/** Run one operation against a ledger for a company (shared by the Durable Object and the tests). */
export async function runOp(l: Ledger, q: GatedCall, company: Company, now: Company | null, o: RecatOp): Promise<unknown> {
  if (!isGated(q)) throw new Error('Refused: the ledger runs only behind the financial safety gateway.');
  if (!now || now.realmId !== company.realmId || now.env !== company.env) throw new Error(`This ledger is for company ${company.realmId} (${company.env}); the QuickBooks connection is ${now ? `${now.realmId} (${now.env})` : 'not connected'}. Nothing done.`);
  const id = () => randomToken(10);
  switch (o.op) {
    case 'propose': return propose(q, l, company, o.args, o.by, id);
    case 'list': return listProposals(l, o.status);
    case 'review': return openReview(l, company, id);
    case 'decide': return decide(l, company, o.reviewId, o.ids, o.decision, o.by);
    case 'executeApproved': {
      const off = await q.writeBlock();
      if (off) return { executed: [], note: `Nothing written: ${off} Approved proposals wait.` };
      const out = [];
      for (const x of await listProposals(l, 'approved')) {
        try { out.push(await execute(q, l, company, x.id, o.by, id)); } catch (e) { out.push({ id: x.id, error: (e as Error).message }); }
      }
      return { executed: out };
    }
    case 'reconcile': { const off = await q.writeBlock(); if (off) throw new Error(`Nothing done: ${off}`); return reconcile(q, l, company, o.id, o.by, id); }
    case 'killSwitch': {
      await l.atomic(async (tx) => { await tx.put(KILL, o.on); await tx.put(`a:${String(Date.now()).padStart(15, '0')}:kill`, { at: Date.now(), company, event: o.on ? 'writes stopped' : 'writes allowed again', by: o.by }); });
      return { writesStopped: o.on };
    }
    case 'audit': return auditLog(l);
    case 'sandboxFault': {
      if (company.env !== 'sandbox') throw new Error('Fault injection exists only for the sandbox company.');
      await l.atomic((tx) => tx.put('fault:loseNextWrite', true));
      return { armed: 'The next write will be applied by QuickBooks and its response dropped, once.' };
    }
  }
}

const KILL = 'kill:writes';
/** The global emergency stop, in the portal's KV (owner only, from /fin). */
export const KILL_KV = 'recat:writes-off';

/** The gated QuickBooks call for one company: the policy, the kill switches and the redacted refusal audit. */
export function gatedFor(env: Env, l: Ledger, company: Company, inner: QbCall): GatedCall {
  return gateway(inner, {
    company, recatWrites: env.RECAT_WRITES, lockDate: env.RECAT_LOCK_DATE,
    killed: async () => (await env.PORTAL.get(KILL_KV, 'json')) !== null || (await l.atomic((tx) => tx.get<boolean>(KILL))) === true,
    onRefuse: (what) => l.atomic((tx) => tx.put(`a:${String(Date.now()).padStart(15, '0')}:${Math.random().toString(36).slice(2, 8)}`, { at: Date.now(), company, event: 'refused', error: what })),
  });
}

export class RecatLedger {
  constructor(private state: { storage: DOStorage }, private env: Env) {}
  private ledger(): Ledger {
    return { atomic: <T>(fn: (tx: Tx) => Promise<T>) => this.state.storage.transaction((t) => fn({ get: (k) => t.get(k), put: (k, v) => t.put(k, v), list: (p) => t.list({ prefix: p }) })) };
  }
  async fetch(request: Request): Promise<Response> {
    try {
      const { company, ...o } = (await request.json()) as RecatOp & { company: Company };
      const l = this.ledger();
      const call: QbCall = async (m, p, b, q) => {
        const res = await qb(this.env, m, p, b, q);
        if (m === 'POST' && company.env === 'sandbox' && (await l.atomic(async (tx) => { const armed = await tx.get<boolean>('fault:loseNextWrite'); if (armed) await tx.put('fault:loseNextWrite', false); return !!armed; }))) throw new Error('sandbox fault: response lost after QuickBooks applied the write');
        return res;
      };
      const out = await runOp(l, gatedFor(this.env, l, company, call), company, await currentCompany(this.env), o as RecatOp);
      return Response.json({ ok: true, out });
    } catch (e) {
      return Response.json({ ok: false, error: String((e as Error).message) }, { status: 400 });
    }
  }
}

/** From the worker: send an operation to the ledger for the company the connection points at now. */
export async function ledgerCall(env: Env, o: RecatOp): Promise<unknown> {
  if (!env.RECAT) throw new Error('The recategorization ledger isn’t set up on this portal (no RECAT Durable Object binding).');
  const company = await currentCompany(env);
  if (!company) throw new Error('QuickBooks isn’t connected.');
  const stub = env.RECAT.get(env.RECAT.idFromName(ledgerName(company)));
  const res = await stub.fetch('https://recat/op', { method: 'POST', body: JSON.stringify({ ...o, company }) });
  const j = (await res.json()) as { ok: boolean; out?: unknown; error?: string };
  if (!j.ok) throw new Error(j.error);
  return j.out;
}
