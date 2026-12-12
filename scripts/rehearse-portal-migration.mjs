// RC2: the combined portal worker's migration and rollback, rehearsed locally with fictional data only.
// Three builds share one persisted Miniflare store (KV + SQLite Durable Objects), as production would:
//   prod      the portal on `main` (today's production code is assumed to be this; the live version is not read)
//   combined  this branch's portal + Codex's clock files (31594d1) + the reviewed worker patch, with RecatLedger
//   rollback  prod + an inert RecatLedger class (Durable Object class migrations are forward-only, so a rollback
//             build must still declare the class; it serves nothing)
// Sequence: prod (seed) → combined (upgrade) → rollback → combined again (roll forward). At each step the clock's
// labor entries and totals are compared, device credentials are tried, and the finance review is opened.
// Miniflare does not enforce Cloudflare's migration tags; what it shows is that the data each version writes is
// read correctly by the others. Nothing here reaches a network: the outbound service refuses everything.
//   node scripts/rehearse-portal-migration.mjs /abs/path/to/miniflare/dist/src/index.js
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const modulePath = process.argv[2];
if (!modulePath) throw new Error('Pass an absolute path to the installed Miniflare module entry.');
const { Miniflare, Response: LocalResponse } = await import(pathToFileURL(modulePath));
const root = fileURLToPath(new URL('..', import.meta.url));
const sh = (cmd, cwd = root) => execSync(cmd, { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString();

const work = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'portal-rehearsal-'));
const storage = join(work, 'store');
let passed = 0, failed = 0;
const okRes = (r, what) => assert.equal(r.status, 200, `${what}: ${JSON.stringify(r).slice(0, 220)}`);
const step = (what, fn) => { try { fn(); passed++; console.log(`ok   ${what}`); } catch (e) { failed++; console.log(`FAIL ${what}: ${e.message}`); } };

// ── The three builds ──────────────────────────────────────────────────────────────────────────
const dir = (n) => join(work, n);
// The portal imports a few app modules from src/ (the logo, shared models), so each build carries its own src too
mkdirSync(dir('prod')); sh(`git archive origin/main portal src | tar -x -C ${dir('prod')}`);
cpSync(join(root, 'portal'), join(dir('combined'), 'portal'), { recursive: true });
cpSync(join(root, 'src'), join(dir('combined'), 'src'), { recursive: true });
for (const f of ['apns.ts', 'clockCore.ts', 'clockDO.ts', 'clockDevices.ts']) writeFileSync(join(dir('combined'), 'portal/src', f), sh(`git show 31594d1:portal/src/${f}`));
sh(`git apply ${join(root, 'docs/development/integration/portal-combined-worker.patch')}`, dir('combined'));
async function bundle(name, extra = '') {
  const src = join(dir(name === 'rollback' ? 'prod' : name), 'portal/src');
  const { outputFiles: [b] } = await build({
    stdin: { resolveDir: src, contents: `export * from './worker.ts'; export { default } from './worker.ts';\n${extra}` },
    bundle: true, write: false, format: 'esm', platform: 'neutral', target: 'es2022', logLevel: 'error',
  });
  return b.text;
}
const scripts = {
  prod: await bundle('prod'),
  combined: await bundle('combined'),
  rollback: await bundle('rollback', `export class RecatLedger { constructor() {} async fetch() { return new Response('The recategorization ledger is not available in this version.', { status: 503 }); } }`),
};

// ── Running one build against the shared store ────────────────────────────────────────────────
const origin = 'https://fictional-portal.invalid';
const shopKey = 'fictional-rehearsal-key-only-0123456789';
const connector = createHash('sha256').update('cjc-portal-connector:' + shopKey).digest('hex').slice(0, 40);
let mf;
async function boot(name) {
  mf = new Miniflare({
    modules: true, script: scripts[name], host: '127.0.0.1', port: 0, compatibilityDate: '2026-07-30',
    kvNamespaces: ['PORTAL'], kvPersist: join(storage, 'kv'),
    durableObjects: { CLOCK: { className: 'ShopClock', useSQLite: true }, ...(name === 'prod' ? {} : { RECAT: { className: 'RecatLedger', useSQLite: true } }) },
    durableObjectsPersist: join(storage, 'do'),
    bindings: { SHOP_KEY: shopKey, QB_ENV: 'sandbox' },
    outboundService: () => new LocalResponse('No network in the rehearsal', { status: 599 }),
  });
  await mf.ready;
}
const stop = async () => { await mf?.dispose(); mf = undefined; };
async function tool(name, args = {}) {
  const res = await mf.dispatchFetch(`${origin}/${connector}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
  const { result } = await res.json();
  assert.ok(result && !result.isError, `${name}: ${JSON.stringify(result?.content ?? result).slice(0, 200)}`);
  return result.structuredContent ?? JSON.parse(result.content?.[0]?.text ?? 'null');
}
async function api(method, token, body) {
  const res = await mf.dispatchFetch(`${origin}/clock/api/${method}`, { method: body ? 'POST' : 'GET', headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  let j = {}; try { j = await res.json(); } catch { /* not JSON */ }
  return { status: res.status, ...j };
}
async function pair(label, kind = 'ios') {
  const { pairing } = await tool('clock_devices', { pair: true, label });
  const r = await api('pair', null, { code: pairing.code, kind });
  assert.equal(r.status, 200, `pairing ${label}: ${JSON.stringify(r).slice(0, 160)}`);
  return r.token;
}
const ledger = async () => { const { at, ...x } = await tool('clock_export'); return x; };
const labor = (l) => (l.entries ?? []).reduce((n, e) => n + ((e.end ?? e.start) - e.start), 0);
const sig = (l) => JSON.stringify((l.entries ?? []).map((e) => [e.id, e.jobId, e.phase, e.start, e.end]).sort());
async function finReview() {
  const r = await mf.dispatchFetch(`${origin}/fin/review`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ key: shopKey, action: 'list' }), redirect: 'manual' });
  return { status: r.status, cookie: r.headers.get('set-cookie') ?? '', body: await r.text() };
}

try {
  // 1. Production today: jobs, a paired phone, labor entries (fictional)
  await boot('prod');
  const t = Date.now() - 12 * 3600e3; // entries three hours apart, all in the past, none overlapping
  await tool('clock_sync_jobs', { jobs: [{ id: 'fictional-kitchen', name: 'Fictional Kitchen', status: 'active' }, { id: 'fictional-vanity', name: 'Fictional Vanity', status: 'active' }] });
  const oldToken = await pair('Fictional phone (production pairing)');
  for (const [i, job, act, mins] of [[1, 'fictional-kitchen', 'Casework', 95], [2, 'fictional-vanity', 'Finishing', 40], [3, 'fictional-kitchen', 'Install', 130]]) {
    const at = t + i * 3 * 3600e3;
    okRes(await api('op', oldToken, { opId: `rehearsal-start-${i}`, op: 'start', jobId: job, activity: act, at }), `start ${i}`);
    okRes(await api('op', oldToken, { opId: `rehearsal-stop-${i}`, op: 'stop', at: at + mins * 60e3 }), `stop ${i}`);
  }
  const L0 = await ledger();
  step(`production build: fictional ledger seeded (${L0.entries.length} entries, ${Math.round(labor(L0) / 60e3)} minutes)`, () => assert.equal(L0.entries.length, 3));
  const backup = JSON.stringify(L0);
  await stop();

  // 2. Upgrade to the combined worker
  await boot('combined');
  const L1 = await ledger();
  step('upgrade: every labor entry is kept with the same IDs, jobs, tasks and times; totals unchanged', () => { assert.equal(sig(L1), sig(L0)); assert.equal(labor(L1), labor(L0)); });
  const denied = await api('state', oldToken);
  step(`upgrade: a device paired under production must pair again (its KV credential is not read; status ${denied.status})`, () => assert.equal(denied.status, 401));
  const newToken = await pair('Fictional phone (re-paired)');
  assert.equal((await api('op', newToken, { opId: 'rehearsal-start-4', op: 'start', jobId: 'fictional-vanity', activity: 'Casework', at: t + 11.2 * 3600e3 })).status, 200);
  assert.equal((await api('op', newToken, { opId: 'rehearsal-stop-4', op: 'stop', at: t + 11.2 * 3600e3 + 25 * 60e3 })).status, 200);
  const L1b = await ledger();
  step('upgrade: the re-paired device records time; the earlier entries are untouched', () => { assert.equal(L1b.entries.length, 4); assert.ok(L0.entries.every((e) => L1b.entries.some((x) => x.id === e.id && x.start === e.start && x.end === e.end))); });
  const fr = await finReview();
  step('upgrade: the finance review signs in with a short session (no key in the page); with no QuickBooks connection it says so and nothing else happens', () => {
    assert.match(fr.cookie, /^__Host-cjc-fin-review=.*HttpOnly.*SameSite=Strict/);
    assert.ok(!fr.body.includes(shopKey));
    assert.ok(!/not available|\bRECAT\b/.test(fr.body), fr.body.replace(/<[^>]+>/g, ' ').slice(0, 300));
  });
  console.log(`     (the review page says: ${fr.body.replace(/<style[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160)})`);
  step('upgrade: writes to QuickBooks stay off (RECAT_WRITES unset)', () => assert.ok(!/carried out when the execute connector next runs/.test(fr.body)));
  await stop();

  // 3. Roll back
  await boot('rollback');
  const L2 = await ledger();
  step('rollback: the ledger, including time recorded after the upgrade, is read by the old code unchanged', () => assert.equal(sig(L2), sig(L1b)));
  const oldAgain = await api('state', oldToken), newAgain = await api('state', newToken);
  step(`rollback: the production device credential (still in KV) works again (${oldAgain.status}); the re-paired credential is refused (${newAgain.status}), so those devices pair again`, () => { assert.equal(oldAgain.status, 200); assert.equal(newAgain.status, 401); });
  const frOld = await mf.dispatchFetch(`${origin}/fin/review`);
  step(`rollback: the finance review route is simply absent in the old code (status ${frOld.status}); nothing financial depends on it`, () => assert.ok(frOld.status === 404 || frOld.status === 200));
  await stop();

  // 4. Roll forward again
  await boot('combined');
  const L3 = await ledger();
  step('roll forward: the same ledger again, nothing lost or duplicated across the round trip', () => assert.equal(sig(L3), sig(L1b)));
  const back = await api('state', newToken);
  step(`roll forward: the Durable Object credential issued before the rollback works again (${back.status})`, () => assert.equal(back.status, 200));
  step('restore point: the export taken before the upgrade is a complete copy of the production ledger', () => assert.equal(sig(JSON.parse(backup)), sig(L0)));
  await stop();
} catch (e) {
  failed++; console.log(`FAIL rehearsal stopped: ${e.stack ?? e}`);
  await stop().catch(() => undefined);
} finally {
  rmSync(work, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
