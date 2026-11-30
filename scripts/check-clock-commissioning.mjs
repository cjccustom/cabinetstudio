// Run with an isolated Miniflare installation, as documented in docs/mobile/M1F-HANDOFF.md.
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const modulePath = process.argv[2];
if (!modulePath) throw new Error('Pass an absolute path to the installed Miniflare module entry.');
const { Miniflare, Response: LocalResponse } = await import(pathToFileURL(modulePath));
const portalPath = fileURLToPath(new URL('../portal/src/worker.ts', import.meta.url));
const { outputFiles: [bundle] } = await build({
  stdin: {
    resolveDir: fileURLToPath(new URL('../portal/src/', import.meta.url)),
    contents: `
      import worker, { ShopClock } from ${JSON.stringify(portalPath)};
      export default worker;
      export class FixtureClock extends ShopClock {
        constructor(state, env) {
          const storage = new Proxy(state.storage, {
            get(target, key) {
              if (key === 'transaction') return (run) => target.transaction((tx) => run(new Proxy(tx, {
                get(transaction, prop) {
                  if (prop === 'put') return (name, value) => {
                    if (env.FAIL_RECEIPT === 'yes' && name === 'o:fiction-offline-stop') throw new Error('Synthetic interrupted receipt');
                    return transaction.put(name, value);
                  };
                  return transaction[prop].bind(transaction);
                },
              })));
              return target[key].bind(target);
            },
          });
          super({ storage }, env);
        }
      }
    `,
  },
  bundle: true, write: false, format: 'esm', platform: 'neutral', target: 'es2022',
});
const origin = 'https://fictional-shop-clock.invalid';
const shopKey = 'synthetic-commissioning-only';
const connector = createHash('sha256').update('cjc-portal-connector:' + shopKey).digest('hex').slice(0, 40);
const pushTargets = { phoneA: 'ab'.repeat(32), activityA: 'cd'.repeat(32), phoneB: 'ef'.repeat(32) };
const fakeKey = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ type: 'pkcs8', format: 'pem' });
const storagePath = await mkdtemp(join(tmpdir(), 'cabinet-m1f-'));
const pushes = [];
let pendingPush;
let local;
async function boot({ failReceipt = false, apns = false } = {}) {
  local = new Miniflare({
    modules: true, script: bundle.text, host: '127.0.0.1', port: 0,
    compatibilityDate: '2026-07-30',
    kvNamespaces: ['PORTAL'], kvPersist: join(storagePath, 'kv'),
    durableObjects: { CLOCK: { className: 'FixtureClock', useSQLite: true } },
    durableObjectsPersist: join(storagePath, 'do'),
    bindings: {
      SHOP_KEY: shopKey, FAIL_RECEIPT: failReceipt ? 'yes' : 'no',
      ...(apns ? { APNS_KEY_P8: fakeKey, APNS_KEY_ID: 'FAKEKEY', APNS_TEAM_ID: 'FAKETEAM', APNS_TOPIC: 'example.fictional.shopclock' } : {}),
    },
    outboundService: async (req) => {
      const url = new URL(req.url);
      assert.ok(['api.push.apple.com', 'api.sandbox.push.apple.com'].includes(url.hostname), 'unexpected outbound service');
      const target = Object.keys(pushTargets).find((key) => url.pathname.endsWith('/' + pushTargets[key]));
      assert.ok(target, 'unexpected APNs destination');
      const { aps } = await req.json();
      pushes.push({ target, event: aps.event, host: url.hostname });
      const gate = pendingPush;
      if (gate && target === gate.target) {
        pendingPush = undefined;
        gate.arrived();
        await gate.released;
        return new LocalResponse(null, { status: gate.status });
      }
      return new LocalResponse(null, { status: 200 });
    },
  });
  await local.ready;
}

async function dispose() {
  const previous = local;
  local = undefined;
  await previous?.dispose();
}

async function api(method, { token, body } = {}) {
  const res = await local.dispatchFetch(origin + '/clock/api/' + method, {
    method: body ? 'POST' : 'GET',
    headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, ...(await res.json()) };
}
async function tool(name, args = {}) {
  const res = await local.dispatchFetch(origin + '/' + connector, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  });
  const { result } = await res.json();
  assert.equal(res.status, 200);
  assert.ok(result && !result.isError, name + ' failed');
  return result.structuredContent;
}
async function pair(label) {
  const { pairing } = await tool('clock_devices', { pair: true, label });
  const reply = await api('pair', { body: { code: pairing.code, kind: 'ios' } });
  assert.equal(reply.status, 200);
  return reply.token;
}

const ledger = async () => {
  const { at, ...snapshot } = await tool('clock_export');
  return snapshot;
};

const until = async (check, label, timeout = 1500) => {
  const end = performance.now() + timeout;
  while (!check()) {
    assert.ok(performance.now() < end, label);
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
};

try {
  await boot({ failReceipt: true });
  const now = Date.now();
  const t = now - 5 * 60e3;
  const start = { opId: 'fiction-offline-start', op: 'start', jobId: 'fictional-kitchen', activity: 'Casework', at: t };
  const stop = { opId: 'fiction-offline-stop', op: 'stop', at: t + 120000 };
  const batch = { ops: [stop, start] };
  await tool('clock_sync_jobs', { jobs: [{ id: 'fictional-kitchen', name: 'Fictional Kitchen', status: 'active' }] });
  const firstToken = await pair('Fictional phone A');
  assert.equal((await api('sync', { token: firstToken, body: batch })).status, 500);
  assert.equal((await api('state', { token: firstToken })).result.timer.since, t);
  assert.equal((await api('entries', { token: firstToken })).result.entries.length, 0);
  await dispose();
  await boot({ apns: true });
  const replay = await api('sync', { token: firstToken, body: batch });
  assert.deepEqual(replay.result.results, [{ opId: start.opId, ok: true }, { opId: stop.opId, ok: true }]);
  assert.equal(replay.result.state.timer, null);
  const initial = await ledger();
  assert.equal(initial.entries.length, 1);
  assert.deepEqual([initial.entries[0].start, initial.entries[0].end], [t, stop.at]);
  const again = await api('sync', { token: firstToken, body: batch });
  assert.equal(again.result.state.rev, replay.result.state.rev);
  assert.deepEqual(await ledger(), initial);
  console.log('PASS SQLite rollback after an interrupted receipt; restart, replay order, stable revision and no duplicate time.');

  const { devices } = await tool('clock_devices');
  await tool('clock_devices', { revoke: devices[0].id });
  const denied = await api('sync', { token: firstToken, body: batch });
  assert.equal(denied.status, 401);
  const tokenA = await pair('Fictional phone A replacement');
  const rejected = { opId: 'fiction-rejected', op: 'switchActivity', activity: 'Missing fictional activity', at: t + 60000 };
  const resumed = await api('sync', { token: tokenA, body: { ops: [stop, rejected, start] } });
  assert.equal(resumed.status, 200);
  assert.deepEqual(resumed.result.results.map(({ opId, ok }) => ({ opId, ok })), [
    { opId: start.opId, ok: true }, { opId: rejected.opId, ok: false }, { opId: stop.opId, ok: true },
  ]);
  assert.match(resumed.result.results[1].error, /No activity/);
  assert.deepEqual(await ledger(), initial);
  const fixed = await api('assign', { token: tokenA, body: { opId: 'fiction-reconciliation', ids: [initial.entries[0].id], patch: { phase: 'Finishing' } } });
  assert.equal(fixed.status, 200);
  const reconciled = await tool('clock_export');
  assert.equal(reconciled.entries.length, 1);
  assert.equal(reconciled.entries[0].phase, 'Finishing');
  assert.deepEqual([reconciled.entries[0].start, reconciled.entries[0].end], [t, stop.at]);
  console.log('PASS revoked credential denied; client-equivalent replay with new pairing preserves IDs; rejected event is reconcilable.');

  const tokenB = await pair('Fictional phone B');
  async function register(token, target, sandbox) {
    const activity = target === 'activityA';
    const reply = await api('apns', { token, body: { kind: activity ? 'activity' : 'start', token: pushTargets[target], sandbox, ...(activity ? { activityId: 'fiction-activity-a' } : {}) } });
    assert.equal(reply.status, 200);
  }
  await register(tokenA, 'phoneA', true);
  assert.equal((await api('op', { token: tokenA, body: { ...start, opId: 'fiction-live-start', at: Date.now() } })).status, 200);
  await until(() => pushes.some((p) => p.target === 'phoneA' && p.event === 'start'), 'missing push-to-start');
  await register(tokenA, 'activityA', true);
  await register(tokenB, 'phoneB', false);
  const { promise: arrived, resolve: markArrived } = Promise.withResolvers();
  const { promise: released, resolve: release } = Promise.withResolvers();
  pendingPush = { arrived: markArrived, released, target: 'activityA', status: 503 };
  const mutation = api('op', { token: tokenA, body: { opId: 'fiction-change-activity', op: 'switchActivity', activity: 'Finishing' } });
  let revoked;
  let stillResponsive;
  let clockElapsed;
  try {
    let inFlight = false;
    void arrived.then(() => { inFlight = true; });
    await until(() => inFlight, 'missing deliberately delayed push');
    await until(() => pushes.some((p) => p.target === 'phoneB' && p.event === 'start' && p.host === 'api.push.apple.com'), 'second phone did not get its own start');
    const began = performance.now();
    const readAndStop = (async () => {
      const state = await api('state', { token: tokenB });
      assert.equal(state.result.timer.activity, 'Finishing');
      const { devices } = await tool('clock_devices');
      revoked = await tool('clock_devices', { revoke: devices.find((d) => d.label.endsWith('replacement')).id });
      await tool('clock_op', { op_id: 'fiction-live-stop', op: 'stop' });
      assert.equal((await api('state', { token: tokenB })).result.timer, null);
      clockElapsed = Math.round(performance.now() - began);
      return true;
    })();
    let timeout;
    try {
      stillResponsive = await Promise.race([readAndStop, new Promise((resolve) => { timeout = setTimeout(() => resolve(false), 1200); })]);
    } finally {
      clearTimeout(timeout);
      release();
      await readAndStop;
    }
  } finally {
    release();
    await mutation;
  }
  assert.equal(stillResponsive, true, 'clock reads, revocation and desktop clock-out waited for a delayed APNs request');
  assert.equal(revoked.revoked, 1);
  assert.equal((await api('state', { token: tokenA })).status, 401);
  assert.equal((await api('apns', { token: tokenA, body: { kind: 'start', token: pushTargets.phoneA } })).status, 401);
  assert.equal(pushes.filter((p) => p.target === 'activityA').length, 1);
  assert.equal((await tool('clock_export')).entries[0].id, initial.entries[0].id);
  console.log(`PASS mocked APNs routes per device; clock read, revocation and desktop clock-out completed in ${clockElapsed} ms while HTTP 503 delivery was still blocked.`);

  const nextPush = Promise.withResolvers();
  const completePush = Promise.withResolvers();
  pendingPush = { arrived: nextPush.resolve, released: completePush.promise, target: 'phoneB', status: 200 };
  const nextStart = tool('clock_op', { op_id: 'fiction-next-session', op: 'start', job_id: 'fictional-kitchen', activity: 'Casework' });
  try {
    let sent = false;
    void nextPush.promise.then(() => { sent = true; });
    await until(() => sent, 'missing second-session push-to-start');
    const { devices } = await tool('clock_devices');
    assert.equal((await tool('clock_devices', { revoke: devices[0].id })).revoked, 1);
    assert.equal((await api('state', { token: tokenB })).status, 401);
  } finally {
    completePush.resolve();
    await nextStart;
  }
  const namespace = await local.getDurableObjectNamespace('CLOCK');
  const stub = namespace.get(namespace.idFromName('owner'));
  async function drainPush() {
    const response = await stub.fetch('http://internal.test/rpc', {
      method: 'POST', body: JSON.stringify({ method: '_push' }),
    });
    assert.equal(response.status, 200);
  }
  await drainPush();
  const sends = pushes.length;
  await tool('clock_op', { op_id: 'fiction-next-change', op: 'switchActivity', activity: 'Finishing' });
  await drainPush();
  assert.equal(pushes.length, sends, 'late successful push resurrected a revoked registration');
  console.log('PASS a push-to-start success arriving after revocation does not restore the removed route.');
} finally {
  await dispose();
  await rm(storagePath, { recursive: true, force: true });
}
