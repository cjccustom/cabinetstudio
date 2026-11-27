// Failure injection for the customer portal: the worker that goes to Cloudflare, run here against an
// in-memory store that can be made to fail on cue, a stand-in for QuickBooks that behaves like the real
// one for repeated requests (the same requestid gets the first answer), and a stand-in for Dropbox. Each
// case cuts an operation off partway (signing, invoicing, payments, publishing drawings, the signed
// copy to Dropbox), retries it the way the app or the client would, and checks nothing is lost and no
// invoice or payment is made twice. No real QuickBooks, Dropbox, Cloudflare or client is touched.
//
//   npm run check:failures
import worker from '../portal/src/worker';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => {
  if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else passed++;
};

/* ---------- The stand-ins ---------- */

const m = new Map<string, { value: string; metadata?: unknown }>();
/** Fail the next put whose key starts with this, once. */
let failPut: string | null = null;
const KV = {
  async get(k: string, t?: string) { const v = m.get(k); if (!v) return null; return t === 'json' ? JSON.parse(v.value) : v.value; },
  async getWithMetadata(k: string) { const v = m.get(k); return v ? { value: v.value, metadata: v.metadata } : { value: null, metadata: null }; },
  async put(k: string, value: string, o?: { metadata?: unknown }) {
    if (failPut && k.startsWith(failPut)) { failPut = null; throw new Error('KV put failed (injected)'); }
    m.set(k, { value, metadata: o?.metadata });
  },
  async delete(k: string) { m.delete(k); },
  async list({ prefix }: { prefix: string }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; },
};
const far = Date.now() + 365 * 864e5;
m.set('qb', { value: JSON.stringify({ realmId: '42', access: 'qb-access', accessExp: far, refresh: 'qb-refresh', refreshExp: far }) });
m.set('dbx', { value: JSON.stringify({ refresh: 'd', access: 'dbx-access', accessExp: far, connectedAt: 1 }) });
const env = { PORTAL: KV, SHOP_KEY: 'failure-key', QB_CLIENT_ID: 'id', QB_CLIENT_SECRET: 'secret', QB_ENV: 'sandbox' } as never;

// QuickBooks: invoices and payments, with requestid replay as Intuit documents it
const qb = { invoices: new Map<string, { Id: string; TotalAmt: number; Balance: number }>(), payments: 0, byRequest: new Map<string, unknown>(), down: 0 };
// Dropbox: uploads by path
const dbx = { uploads: [] as string[], down: 0 };
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  const body = typeof init?.body === 'string' ? init.body : '';
  const ok = (j: unknown) => new Response(JSON.stringify(j), { headers: { 'content-type': 'application/json' } });
  if (url.hostname.includes('quickbooks')) {
    if (qb.down > 0) { qb.down--; return new Response('{"Fault":{"Error":[{"Message":"Service unavailable (injected)"}]}}', { status: 503 }); }
    const path = url.pathname.replace(/^\/v3\/company\/42\//, '');
    const rid = url.searchParams.get('requestid');
    if (rid && qb.byRequest.has(rid)) return ok(qb.byRequest.get(rid));
    let out: unknown;
    if (path === 'query') out = { QueryResponse: /from Customer/.test(url.searchParams.get('query') || '') ? { Customer: [{ Id: '7', DisplayName: 'Test Customer' }] } : {} };
    else if (path === 'invoice' && init?.method === 'POST') {
      const amt = JSON.parse(body).Line[0].Amount as number;
      const inv = { Id: String(100 + qb.invoices.size), DocNumber: String(1000 + qb.invoices.size), TotalAmt: amt, Balance: amt };
      qb.invoices.set(inv.Id, inv);
      out = { Invoice: inv };
    } else if (/^invoice\/\d+\/send$/.test(path)) out = { Invoice: {} };
    else if (/^invoice\/\d+$/.test(path)) { const inv = qb.invoices.get(path.split('/')[1]); out = { Invoice: { ...inv, InvoiceLink: 'https://pay.example/x' } }; }
    else if (path === 'payment') { qb.payments++; out = { Payment: { Id: String(500 + qb.payments) } }; }
    else out = {};
    if (rid) qb.byRequest.set(rid, out);
    return ok(out);
  }
  if (url.hostname.includes('dropboxapi')) {
    if (url.pathname.endsWith('/files/get_metadata')) return ok({ '.tag': 'folder', path_display: JSON.parse(body).path.startsWith('id:') ? '/CJC/Jobs/Sold Jobs/Customer, Test' : JSON.parse(body).path });
    if (url.pathname.endsWith('/files/upload')) {
      if (dbx.down > 0) { dbx.down--; return new Response('{"error_summary":"too_many_write_operations/"}', { status: 503 }); }
      const arg = JSON.parse((init?.headers as Record<string, string>)['Dropbox-API-Arg']);
      dbx.uploads.push(arg.path);
      return ok({ path_display: arg.path, size: 10, rev: `a${dbx.uploads.length}bcdef012`, server_modified: '2026-11-27T12:00:00Z' });
    }
    return ok({});
  }
  throw new Error(`Unexpected request in the failure tests: ${url.href}`);
}) as typeof fetch;

const ORIGIN = 'https://portal.example';
const call = (path: string, init?: RequestInit) => (worker as { fetch: (r: Request, e: never) => Promise<Response> }).fetch(new Request(ORIGIN + path, init), env);
type Status = { signed?: { deposit?: number }; invoices: { id: string; kind: string; amount: number; payments?: unknown[] }[]; signed_saved?: { path?: string; error?: string } | null; change_orders: { id: string }[]; drawings?: { version: number } | null };
let mcp: (name: string, args: unknown) => Promise<Status>;

async function main() {
  const setup = await (await call('/setup', { method: 'POST', body: new URLSearchParams({ key: 'failure-key' }) })).text();
  const addr = setup.match(/value="[^"]*\/([a-f0-9]{40})"/)?.[1];
  mcp = async (name, args) => {
    const r = await call('/' + addr, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
    const j = await r.json() as { result: { isError?: boolean; content: { text: string }[]; structuredContent: Status } };
    if (j.result?.isError) throw new Error(j.result.content[0].text);
    return j.result.structuredContent;
  };
  const tryMcp = async (name: string, args: unknown) => { try { return await mcp(name, args); } catch (e) { return (e as Error).message; } };
  await mcp('update_shop', { company: ['Test Shop'], terms: 'Terms.' });
  await mcp('qb_settings', { item_id: '1', item_name: 'Cabinetry', auto_deposit: true, email: false });

  const pub = await mcp('publish_proposal', { job_id: 'fail-test', project: 'Failure test kitchen', client: { first: 'Test', last: 'Customer', email: 'test@example.com' }, agreement_html: '<p>Test agreement</p>', total: 10000, deposit: 3000, dropbox_folder: { id: 'id:folder1', path: '/CJC/Jobs/Sold Jobs/Customer, Test' } }) as unknown as { url: string };
  const token = pub.url.split('/p/')[1];
  const sign = () => call(`/p/${token}/sign`, { method: 'POST', body: new URLSearchParams({ consent: 'on', agree: 'on', name: 'Test Customer', image: 'data:image/png;base64,iVBORw0KGgo=' }), redirect: 'manual' });

  // F1. Signing cut off after QuickBooks made the deposit invoice, before the portal recorded it; and Dropbox down for the signed copy
  failPut = 'job:';           // the first put records the signature; this fails the second (the invoice)
  let n = 0;
  const realPut = KV.put;
  KV.put = async (k, v, o) => { if (k.startsWith('job:') && ++n === 2) throw new Error('KV put failed (injected)'); return realPut.call(KV, k, v, o); };
  failPut = null;
  dbx.down = 1;
  let crashed = false;
  try { const r = await sign(); crashed = r.status >= 500; } catch { crashed = true; }
  KV.put = realPut;
  eq('F1 the signing request is cut off', crashed, true);
  eq('F1 QuickBooks made one invoice before the cut', qb.invoices.size, 1);
  let st = await mcp('job_status', { job_id: 'fail-test' });
  eq('F1 status after the cut: the signature was kept', !!st.signed, true);
  eq('F1 catch-up records the deposit invoice QuickBooks already made (no second one)', `${st.invoices.filter((i) => i.kind === 'deposit').length}|${qb.invoices.size}`, '1|1');
  eq('F1 Dropbox down: the signed copy isn’t saved, and that’s on record (not lost)', `${!st.signed_saved?.path}|${!!st.signed_saved?.error}`, 'true|true');
  st = await mcp('job_status', { job_id: 'fail-test' });
  eq('F1 checking again within the hour doesn’t hammer Dropbox', dbx.uploads.length, 0);
  st = await mcp('save_signed_agreement', { job_id: 'fail-test' });
  st = await mcp('job_status', { job_id: 'fail-test' });
  eq('F1 Save the signed copy (the app’s button) saves it once Dropbox answers', !!st.signed_saved?.path, true);
  st = await mcp('job_status', { job_id: 'fail-test' });
  eq('F1 checking again saves nothing twice', `${dbx.uploads.length}|${qb.invoices.size}`, '1|1');

  // F2. Signing again (the client double-taps): refused, nothing new
  await sign();
  eq('F2 a second signature changes nothing', `${qb.invoices.size}|${(await mcp('job_status', { job_id: 'fail-test' })).invoices.length}`, '1|1');

  // F3. The deposit invoice asked for again (a retry after a timeout): the one there comes back
  st = await mcp('create_invoice', { job_id: 'fail-test', kind: 'deposit' });
  eq('F3 a second deposit request makes no invoice', `${qb.invoices.size}|${st.invoices.length}`, '1|1');

  // F4. The final invoice: made in QuickBooks, the portal fails to record it, the app retries
  failPut = 'job:';
  const first = await tryMcp('create_invoice', { job_id: 'fail-test', kind: 'final' });
  eq('F4 the first final request fails after QuickBooks made it', typeof first === 'string' && qb.invoices.size === 2, true);
  st = await mcp('create_invoice', { job_id: 'fail-test', kind: 'final' });
  eq('F4 the retry records that same invoice (no second final)', `${qb.invoices.size}|${st.invoices.filter((i) => i.kind === 'final').length}`, '2|1');

  // F5. QuickBooks down: the invoice isn't made and nothing is recorded; the retry makes exactly one
  qb.down = 1;
  const down = await tryMcp('create_invoice', { job_id: 'fail-test', kind: 'final', amount: 250, description: 'Extra' });
  eq('F5 QuickBooks down: an error, nothing made', typeof down === 'string' && qb.invoices.size === 2, true);
  st = await mcp('create_invoice', { job_id: 'fail-test', kind: 'final', amount: 250, description: 'Extra' });
  eq('F5 retried once it answers: one invoice', qb.invoices.size, 3);

  // F6. A check recorded, the portal fails to keep it, recorded again: one payment in QuickBooks
  const dep = st.invoices.find((i) => i.kind === 'deposit')!;
  failPut = 'job:';
  await tryMcp('record_payment', { job_id: 'fail-test', invoice_id: dep.id, method: 'check', amount: 3000, ref: '1001' });
  st = await mcp('record_payment', { job_id: 'fail-test', invoice_id: dep.id, method: 'check', amount: 3000, ref: '1001' });
  eq('F6 the retried check is one payment in QuickBooks', `${qb.payments}|${st.invoices.find((i) => i.id === dep.id)!.payments?.length}`, '1|1');

  // F7. A change order approved and billed now: approving it again or retrying the invoice makes no second one
  const co = await mcp('publish_change_order', { job_id: 'fail-test', title: 'Add a shelf', lines: [{ label: 'Shelf', amount: 400 }], billing: 'now' });
  const coId = co.change_orders[co.change_orders.length - 1].id;
  await call(`/p/${token}/change/${coId}/sign`, { method: 'POST', body: new URLSearchParams({ consent: 'on', agree: 'on', name: 'Test Customer', image: 'data:image/png;base64,iVBORw0KGgo=' }), redirect: 'manual' });
  const afterCo = qb.invoices.size;
  await call(`/p/${token}/change/${coId}/sign`, { method: 'POST', body: new URLSearchParams({ consent: 'on', agree: 'on', name: 'Test Customer', image: 'data:image/png;base64,iVBORw0KGgo=' }), redirect: 'manual' });
  const again = await tryMcp('create_invoice', { job_id: 'fail-test', kind: 'change', change_order_id: coId });
  eq('F7 a billed change order isn’t invoiced twice', `${qb.invoices.size === afterCo}|${typeof again === 'string' ? 'refused' : 'made'}`, 'true|refused');

  // F8. Drawings sent in pieces, one lost on the way: the set isn't put up half done, and sending the
  // missing piece completes it
  const doc = JSON.stringify({ html: '<html><body>Drawings</body></html>', title: 'Drawings', css: '', sheets: [] });
  const pieces = [doc.slice(0, 20), doc.slice(20, 40), doc.slice(40)];
  const part = (i: number) => mcp('publish_drawings', { job_id: 'fail-test', html: `<!--CJC-PART ${i}/3 abcd1234-->${pieces[i]}` });
  await part(0);
  const missing = await tryMcp('publish_drawings', { job_id: 'fail-test', html: `<!--CJC-PART 2/3 abcd1234-->${pieces[2]}` });
  eq('F8 a missing piece: refused, nothing published', typeof missing === 'string' && /missing/.test(missing) && !(await mcp('job_status', { job_id: 'fail-test' })).drawings, true);
  await part(1);
  await part(0);
  const done = await part(2);
  eq('F8 the missing piece sent: the set goes up', !!done.drawings, true);

  // Rotating the shop key: the old address keeps working while the new one is added, and only then stops
  {
    const kv = { get: async () => null, put: async () => undefined, list: async () => ({ keys: [] }) };
    const ask = async (e: Record<string, unknown>, key: string) => {
      const setup = await (await (worker as { fetch: (r: Request, e: never) => Promise<Response> }).fetch(new Request(ORIGIN + '/setup', { method: 'POST', body: new URLSearchParams({ key }) }), { PORTAL: kv, ...e } as never)).text();
      return setup.match(/value="[^"]*\/([a-f0-9]{40})"/)?.[1];
    };
    const hit = async (e: Record<string, unknown>, code?: string) => code ? (await (worker as { fetch: (r: Request, e: never) => Promise<Response> }).fetch(new Request(`${ORIGIN}/${code}`), { PORTAL: kv, ...e } as never)).status : 0;
    const oldCode = await ask({ SHOP_KEY: 'old-key' }, 'old-key');
    const during = { SHOP_KEY: 'old-key', SHOP_KEY_NEXT: 'new-key' };
    const newCode = await ask(during, 'new-key');
    eq('auth: while rotating, the old address still works', await hit(during, oldCode), 200);
    eq('auth: while rotating, the new address works', await hit(during, newCode), 200);
    eq('auth: after rotating (the new key is SHOP_KEY), the old address stops', `${await hit({ SHOP_KEY: 'new-key' }, oldCode)}|${await hit({ SHOP_KEY: 'new-key' }, newCode)}`, '404|200');
    eq('auth: a wrong key gets no address', await ask(during, 'guess'), undefined);
  }

  console.log(failed ? `${failed} of ${failed + passed} failure checks FAILED` : `All ${passed} failure checks passed`);
  globalThis.fetch = realFetch;
  if (failed) process.exit(1);
}
void main().catch((e) => { console.error(e); process.exit(1); });
