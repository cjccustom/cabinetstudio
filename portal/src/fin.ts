// The financial reports connector: a separate, read-only MCP connector for asking an AI (Claude or
// ChatGPT) about the business's books in QuickBooks: profit and loss, balance sheet, cash flow,
// expenses, bills, receivables, payables, the chart of accounts, sales by customer, monthly figures
// and trends over years.
//
// Read-only by construction, not only by description: every tool goes through finGet, which allows
// GET only, to report and query paths on a fixed list, with a query that must be a single SELECT.
// The invoice and payment tools of the shop's connector aren't here and can't be reached from here.
//
// Access: each AI gets its own address, /fin/<access token>, made on the /fin page with the SHOP_KEY
// (one for Claude, one for ChatGPT). Only the token's hash is kept; it's shown once. Each can be
// revoked on its own, or all at once; every call is counted (240 an hour per address) and the last
// 200 are logged (when, which address, which tool, never the figures). The QuickBooks keys and
// tokens stay in the worker. Nothing here is public: an address without a live token is a 404.
import type { Env } from './store';
import { randomToken, sha256 } from './store';
import { getConn, qb } from './qb';
import { flattenReport, plByMonth, type FlatReport } from './qbreports';

type Raw = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface FinAccess { label: string; createdAt: number; lastUsed?: number; calls?: number }
const ACC = 'finacc:';
const LOG = 'finlog';
const PER_HOUR = 240;

/* ---------- Read-only access to QuickBooks ---------- */

const REPORTS = ['ProfitAndLoss', 'BalanceSheet', 'CashFlow', 'AgedReceivables', 'AgedPayables', 'CustomerSales', 'VendorExpenses', 'GeneralLedger'] as const;
const ENTITIES = ['Purchase', 'Bill', 'Account', 'Vendor'] as const;
/** Whether a call is one the financial connector may make: a GET of a listed report, or a single SELECT of a listed entity. */
export function finAllowed(method: string, path: string, query: Record<string, string> = {}): boolean {
  if (method !== 'GET') return false;
  if (path.startsWith('reports/')) return (REPORTS as readonly string[]).includes(path.slice(8)) && !('query' in query);
  if (path !== 'query') return false;
  const q = String(query.query ?? '').trim();
  return new RegExp(`^select \\* from (${ENTITIES.join('|')})\\b`, 'i').test(q) && !/[;]/.test(q);
}
async function finGet(env: Env, path: string, query: Record<string, string> = {}): Promise<Raw> {
  if (!finAllowed('GET', path, query)) throw new Error('Not allowed: the financial connector only reads reports.');
  return qb(env, 'GET', path, undefined, query);
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const day = (v: unknown, fallback: string) => { const s = String(v ?? ''); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : fallback; };
const by = (v: unknown, dflt = 'Month') => (['Month', 'Quarter', 'Year', 'Total'].includes(String(v)) ? String(v) : dflt);
const basis = (v: unknown) => (String(v).toLowerCase() === 'cash' ? 'Cash' : 'Accrual');
function period(a: Raw, months = 12) {
  const end = new Date();
  const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - months + 1, 1));
  const s = day(a.start_date, ymd(start)), e = day(a.end_date, ymd(end));
  if (s > e) throw new Error('start_date is after end_date.');
  return { s, e };
}
const report = async (env: Env, name: (typeof REPORTS)[number], q: Record<string, string>): Promise<FlatReport> => flattenReport(await finGet(env, `reports/${name}`, q));

/** Up to 3,000 rows of one entity, in pages of 1,000. */
async function select(env: Env, entity: (typeof ENTITIES)[number], where = ''): Promise<Raw[]> {
  const out: Raw[] = [];
  for (let start = 1; start <= 2001; start += 1000) {
    const j = await finGet(env, 'query', { query: `select * from ${entity}${where ? ` where ${where}` : ''} startposition ${start} maxresults 1000` });
    const rows = (j.QueryResponse?.[entity] ?? []) as Raw[];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}
const lineAccounts = (t: Raw) => [...new Set(((t.Line ?? []) as Raw[]).map((l) => l.AccountBasedExpenseLineDetail?.AccountRef?.name ?? (l.ItemBasedExpenseLineDetail ? 'Items' : null)).filter(Boolean))];

/** Owner's distributions and draws by month: equity accounts named so, from the general ledger. */
async function distributions(env: Env, s: string, e: string): Promise<{ accounts: string[]; byMonth: Record<string, number> }> {
  const eq = (await select(env, 'Account', "AccountType = 'Equity'")).filter((a) => /distribution|draw/i.test(String(a.Name)));
  if (!eq.length) return { accounts: [], byMonth: {} };
  const gl = await report(env, 'GeneralLedger', { start_date: s, end_date: e, account: eq.map((a) => a.Id).join(','), columns: 'tx_date,subt_nat_amount' });
  const byMonth: Record<string, number> = {};
  for (const l of gl.lines) {
    if (l.total || !/^\d{4}-\d{2}-\d{2}$/.test(l.label)) continue;
    const v = l.values.find((x) => typeof x === 'number') as number | undefined;
    if (v != null) byMonth[l.label.slice(0, 7)] = (byMonth[l.label.slice(0, 7)] ?? 0) + v;
  }
  return { accounts: eq.map((a) => String(a.Name)), byMonth };
}

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const dates = { start_date: { type: 'string', description: 'YYYY-MM-DD' }, end_date: { type: 'string', description: 'YYYY-MM-DD' } };
export const FIN_TOOLS = [
  { name: 'fin_overview', description: 'Which QuickBooks company the books come from, whether it is the sandbox, and what this read-only connector can report.', inputSchema: { type: 'object', properties: {} } },
  { name: 'profit_and_loss', description: 'Profit and loss for a period (default the last 12 months), by Month, Quarter, Year or Total, on an Accrual (default) or Cash basis: each account with its section (Income, Cost of Goods Sold, Expenses, Other) and a number per column.', inputSchema: { type: 'object', properties: { ...dates, summarize_by: { type: 'string', enum: ['Month', 'Quarter', 'Year', 'Total'] }, basis: { type: 'string', enum: ['Accrual', 'Cash'] } } } },
  { name: 'balance_sheet', description: 'Balance sheet as of a date (default today): bank accounts, receivables, assets, liabilities, loans and equity.', inputSchema: { type: 'object', properties: { as_of: { type: 'string', description: 'YYYY-MM-DD' }, summarize_by: { type: 'string', enum: ['Month', 'Quarter', 'Year', 'Total'] }, start_date: { type: 'string', description: 'With summarize_by: the first column.' } } } },
  { name: 'cash_flow', description: 'Statement of cash flows (operating, investing, financing) for a period, by Month, Quarter, Year or Total.', inputSchema: { type: 'object', properties: { ...dates, summarize_by: { type: 'string', enum: ['Month', 'Quarter', 'Year', 'Total'] } } } },
  { name: 'expense_transactions', description: 'Expenses, checks and card charges (QuickBooks purchases) in a period (default 3 months): date, payee, amount, accounts, payment type, memo. Up to 3,000.', inputSchema: { type: 'object', properties: dates } },
  { name: 'vendor_bills', description: 'Vendor bills in a period (default 12 months), or only those still open: date, due date, vendor, amount, balance, accounts.', inputSchema: { type: 'object', properties: { ...dates, open_only: { type: 'boolean' } } } },
  { name: 'accounts_receivable', description: 'Aged receivables as of a date (default today): what each customer owes, by how overdue.', inputSchema: { type: 'object', properties: { as_of: { type: 'string', description: 'YYYY-MM-DD' } } } },
  { name: 'accounts_payable', description: 'Aged payables as of a date (default today): what is owed to each vendor, by how overdue.', inputSchema: { type: 'object', properties: { as_of: { type: 'string', description: 'YYYY-MM-DD' } } } },
  { name: 'chart_of_accounts', description: 'Every account: name, full name, type, detail type, active, current balance.', inputSchema: { type: 'object', properties: {} } },
  { name: 'sales_by_customer', description: 'Sales by customer for a period (default 12 months), optionally by Month, Quarter or Year.', inputSchema: { type: 'object', properties: { ...dates, summarize_by: { type: 'string', enum: ['Month', 'Quarter', 'Year', 'Total'] } } } },
  { name: 'monthly_baseline', description: 'The figures for a financial baseline, month by month (default the last 24): every profit and loss account with its section, plus the owner’s distributions and draws from equity accounts named that way. Owner wages are expense accounts; distributions are not expenses.', inputSchema: { type: 'object', properties: { ...dates, basis: { type: 'string', enum: ['Accrual', 'Cash'] } } } },
  { name: 'financial_trends', description: 'Profit and loss by year for the last few years (default 3, up to 10).', inputSchema: { type: 'object', properties: { years: { type: 'number' }, basis: { type: 'string', enum: ['Accrual', 'Cash'] } } } },
].map((t) => ({ ...t, annotations: { title: t.name.replace(/_/g, ' '), ...RO } }));

export async function finTool(name: string, a: Raw, env: Env): Promise<unknown> {
  switch (name) {
    case 'fin_overview': {
      const c = await getConn(env);
      return { connected: !!c, company: c?.companyName ?? null, sandbox: String(env.QB_ENV).toLowerCase() === 'sandbox', readOnly: true, tools: FIN_TOOLS.map((t) => t.name), note: 'QuickBooks is the accounting system of record; these are its reports, read as they stand.' };
    }
    case 'profit_and_loss': { const { s, e } = period(a); return report(env, 'ProfitAndLoss', { start_date: s, end_date: e, summarize_column_by: by(a.summarize_by), accounting_method: basis(a.basis) }); }
    case 'balance_sheet': {
      const e = day(a.as_of, ymd(new Date()));
      const q: Record<string, string> = { end_date: e };
      if (a.summarize_by && a.summarize_by !== 'Total') { q.summarize_column_by = by(a.summarize_by); q.start_date = day(a.start_date, `${e.slice(0, 4)}-01-01`); } else q.start_date = e;
      return report(env, 'BalanceSheet', q);
    }
    case 'cash_flow': { const { s, e } = period(a); return report(env, 'CashFlow', { start_date: s, end_date: e, summarize_column_by: by(a.summarize_by) }); }
    case 'expense_transactions': {
      const { s, e } = period(a, 3);
      const rows = await select(env, 'Purchase', `TxnDate >= '${s}' and TxnDate <= '${e}'`);
      return { start: s, end: e, count: rows.length, total: Math.round(rows.reduce((t, r) => t + (Number(r.TotalAmt) || 0), 0) * 100) / 100, items: rows.map((r) => ({ id: r.Id, date: r.TxnDate, payee: r.EntityRef?.name ?? null, amount: Number(r.TotalAmt) || 0, accounts: lineAccounts(r), paidFrom: r.AccountRef?.name ?? null, type: r.PaymentType ?? null, memo: r.PrivateNote ?? null })) };
    }
    case 'vendor_bills': {
      const { s, e } = period(a);
      const rows = await select(env, 'Bill', a.open_only ? 'Balance > \'0\'' : `TxnDate >= '${s}' and TxnDate <= '${e}'`);
      return { count: rows.length, open: Math.round(rows.reduce((t, r) => t + (Number(r.Balance) || 0), 0) * 100) / 100, items: rows.map((r) => ({ id: r.Id, date: r.TxnDate, due: r.DueDate ?? null, vendor: r.VendorRef?.name ?? null, amount: Number(r.TotalAmt) || 0, balance: Number(r.Balance) || 0, accounts: lineAccounts(r) })) };
    }
    case 'accounts_receivable': return report(env, 'AgedReceivables', { report_date: day(a.as_of, ymd(new Date())) });
    case 'accounts_payable': return report(env, 'AgedPayables', { report_date: day(a.as_of, ymd(new Date())) });
    case 'chart_of_accounts': return { accounts: (await select(env, 'Account')).map((x) => ({ id: x.Id, name: x.Name, fullName: x.FullyQualifiedName, type: x.AccountType, detail: x.AccountSubType, classification: x.Classification, active: x.Active !== false, balance: Number(x.CurrentBalance) || 0 })) };
    case 'sales_by_customer': { const { s, e } = period(a); return report(env, 'CustomerSales', { start_date: s, end_date: e, summarize_column_by: by(a.summarize_by, 'Total') }); }
    case 'monthly_baseline': {
      const { s, e } = period(a, 24);
      const pl = plByMonth(await report(env, 'ProfitAndLoss', { start_date: s, end_date: e, summarize_column_by: 'Month', accounting_method: basis(a.basis) }));
      return { start: s, end: e, basis: basis(a.basis), ...pl, distributions: await distributions(env, s, e) };
    }
    case 'financial_trends': {
      const years = Math.min(10, Math.max(1, Math.round(Number(a.years) || 3)));
      const now = new Date();
      return report(env, 'ProfitAndLoss', { start_date: `${now.getUTCFullYear() - years + 1}-01-01`, end_date: ymd(now), summarize_column_by: 'Year', accounting_method: basis(a.basis) });
    }
  }
  throw new Error(`Unknown tool ${name}`);
}

/* ---------- Access: addresses, revocation, counting ---------- */

const hashOf = (token: string) => sha256(`cjc-fin:${token}`);
export async function finAccessFor(env: Env, token: string): Promise<{ hash: string; acc: FinAccess } | null> {
  if (!/^[A-Za-z0-9_-]{24,64}$/.test(token)) return null;
  const hash = await hashOf(token);
  const acc = (await env.PORTAL.get(ACC + hash, 'json')) as FinAccess | null;
  return acc ? { hash, acc } : null;
}
export async function createFinAccess(env: Env, label: string): Promise<string> {
  const token = randomToken(24);
  await env.PORTAL.put(ACC + (await hashOf(token)), JSON.stringify({ label: label.slice(0, 60) || 'AI', createdAt: Date.now() } satisfies FinAccess));
  return token;
}
export async function listFinAccess(env: Env): Promise<{ id: string; acc: FinAccess }[]> {
  const { keys } = await env.PORTAL.list({ prefix: ACC });
  return (await Promise.all(keys.map(async (k) => ({ id: k.name.slice(ACC.length, ACC.length + 12), acc: (await env.PORTAL.get(k.name, 'json')) as FinAccess })))).filter((x) => x.acc);
}
/** Revoke one address (by the first 12 characters of its hash, as listed), or every one. */
export async function revokeFinAccess(env: Env, id: string | 'all'): Promise<number> {
  const { keys } = await env.PORTAL.list({ prefix: ACC });
  const gone = keys.filter((k) => id === 'all' || k.name.slice(ACC.length).startsWith(id));
  for (const k of gone) await env.PORTAL.delete(k.name);
  return gone.length;
}
async function count(env: Env, hash: string, acc: FinAccess, tool: string): Promise<boolean> {
  const hour = new Date().toISOString().slice(0, 13);
  const rk = `finrate:${hash.slice(0, 16)}:${hour}`;
  const n = Number(await env.PORTAL.get(rk, 'json')) || 0;
  if (n >= PER_HOUR) return false;
  await env.PORTAL.put(rk, JSON.stringify(n + 1), { expirationTtl: 7200 });
  await env.PORTAL.put(ACC + hash, JSON.stringify({ ...acc, lastUsed: Date.now(), calls: (acc.calls ?? 0) + 1 }));
  const log = ((await env.PORTAL.get(LOG, 'json')) as { at: number; label: string; tool: string }[] | null) ?? [];
  await env.PORTAL.put(LOG, JSON.stringify([...log.slice(-199), { at: Date.now(), label: acc.label, tool }]));
  return true;
}
export const finLog = async (env: Env) => ((await env.PORTAL.get(LOG, 'json')) as { at: number; label: string; tool: string }[] | null) ?? [];

/* ---------- The connector (MCP over HTTP: JSON-RPC posts, no event stream) ---------- */

const jsonRes = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const ok = (id: unknown, result: unknown) => ({ jsonrpc: '2.0', id, result });
const err = (id: unknown, code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } });

async function rpc(raw: unknown, env: Env, hash: string, acc: FinAccess) {
  const { id, method, params } = (raw || {}) as { id?: unknown; method?: string; params?: Raw };
  if (id === undefined || id === null) return null;
  try {
    switch (method) {
      case 'initialize': return ok(id, { protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'cjc-financial-reports', version: '1.0.0' }, instructions: 'Read-only financial reports from the shop’s QuickBooks company. QuickBooks is the system of record; nothing here changes it.' });
      case 'ping': return ok(id, {});
      case 'tools/list': return ok(id, { tools: FIN_TOOLS });
      case 'tools/call': {
        const name = String(params?.name);
        if (!FIN_TOOLS.some((t) => t.name === name)) return ok(id, { isError: true, content: [{ type: 'text', text: `Unknown tool ${name}` }] });
        if (!(await count(env, hash, acc, name))) return ok(id, { isError: true, content: [{ type: 'text', text: 'Too many requests this hour; try again later.' }] });
        const out = await finTool(name, params?.arguments || {}, env);
        return ok(id, { content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out });
      }
      default: return err(id, -32601, `Unknown method ${method}`);
    }
  } catch (e) {
    return ok(id, { isError: true, content: [{ type: 'text', text: String((e as Error)?.message || e) }] });
  }
}

/** /fin/<token>: the connector itself. */
export async function finConnector(request: Request, env: Env, token: string): Promise<Response> {
  const a = await finAccessFor(env, token);
  if (!a) return new Response('Not found', { status: 404 });
  if (request.method === 'GET') return new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } });
  if (request.method === 'DELETE') return new Response(null, { status: 204 });
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } });
  let msg: unknown;
  try { msg = await request.json(); } catch { return jsonRes(err(null, -32700, 'Parse error')); }
  if (Array.isArray(msg)) { const out = (await Promise.all(msg.map((x) => rpc(x, env, a.hash, a.acc)))).filter(Boolean); return out.length ? jsonRes(out) : new Response(null, { status: 202 }); }
  const res = await rpc(msg, env, a.hash, a.acc);
  return res ? jsonRes(res) : new Response(null, { status: 202 });
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** /fin: make, list and revoke addresses, with the SHOP_KEY. Returns the page body. */
export async function finAdmin(request: Request, env: Env, url: URL, keyMatches: (pasted: string) => Promise<boolean>): Promise<{ title: string; body: string }> {
  const form = (msg = '') => `${msg}<form method="post" action="/fin"><input name="key" type="password" placeholder="SHOP_KEY" autocomplete="off" required><input name="label" placeholder="Which AI (Claude, ChatGPT)" maxlength="60"><p><button name="action" value="create">Make an address</button> <button name="action" value="list" style="background:#47525e">Show addresses</button> <button name="action" value="revoke_all" style="background:#8a2a1e">Revoke all</button></p></form>`;
  const intro = '<p>A separate, <b>read-only</b> connector for asking Claude or ChatGPT about the books in QuickBooks: profit and loss, balance sheet, cash flow, expenses, bills, receivables, payables, accounts and sales by customer. It can’t make invoices or record payments. Make one address per AI and revoke it here any time.</p>';
  if (request.method !== 'POST') return { title: 'Financial reports connector', body: intro + form() };
  const f = await request.formData();
  if (!(await keyMatches(String(f.get('key') || '').trim()))) return { title: 'That key doesn’t match', body: '<p>Paste the same SHOP_KEY you saved in Cloudflare.</p>' + form() };
  const action = String(f.get('action') || '');
  if (action === 'create') {
    const token = await createFinAccess(env, String(f.get('label') || '').trim());
    return { title: 'Address made', body: `<p>Copy it now; it isn’t shown again. Add it as a custom connector (no authentication) in ${esc(String(f.get('label') || 'the AI'))}:</p><input readonly value="${url.origin}/fin/${token}" onclick="this.select()"><p class="note">Anyone with this address can read the reports, so keep it private like a password. Revoke it here if it’s ever shared.</p>` };
  }
  if (action === 'revoke_all') return { title: 'Revoked', body: `<p>${await revokeFinAccess(env, 'all')} address(es) no longer work.</p>` + form() };
  if (action.startsWith('revoke:')) return { title: 'Revoked', body: `<p>${await revokeFinAccess(env, action.slice(7).replace(/[^a-f0-9]/g, '').slice(0, 12) || 'none')} address(es) no longer work.</p>` + form() };
  const list = await listFinAccess(env);
  const log = (await finLog(env)).slice(-20).reverse();
  const d = (t?: number) => (t ? new Date(t).toLocaleString('en-US', { timeZone: 'America/New_York' }) : 'never');
  return { title: 'Financial reports connector', body: `${list.length ? `<form method="post" action="/fin"><input type="hidden" name="key" value="${esc(String(f.get('key') || ''))}"><ul>${list.map((x) => `<li><b>${esc(x.acc.label)}</b>: made ${d(x.acc.createdAt)}, last used ${d(x.acc.lastUsed)}, ${x.acc.calls ?? 0} calls <button name="action" value="revoke:${x.id}" style="background:#8a2a1e;padding:3px 10px">Revoke</button></li>`).join('')}</ul></form>` : '<p>No addresses.</p>'}${log.length ? `<p class="note">Recent: ${log.map((l) => `${d(l.at)} ${esc(l.label)} ${esc(l.tool)}`).join('; ')}</p>` : ''}` + form() };
}
