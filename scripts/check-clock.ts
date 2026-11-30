// The Shop Clock: its one authoritative timer and labor record (clockCore.ts) in its Durable Object
// (clockDO.ts), the device API, pairing and revoking, the kiosk page, and Live Activity pushes, run
// here against an in-memory store, a controllable clock and a stand-in for Apple's push service.
// Synthetic projects only.   npm run check:clock
import worker from '../portal/src/worker';
import { Clock, SHOP_JOB, alerts, defaultSettings, startOfDay, type Entry } from '../portal/src/clockCore';
import { clockFixtureStore as mem } from './clock-fixture-store';
import { ShopClock } from '../portal/src/clockDO';
import { livePayload } from '../portal/src/apns';
import { readFileSync } from 'node:fs';
import { AutoTracker } from '../src/shop/autoTrack';
import { estimatePhaseOf, shopBackup, restorePlan, useShop } from '../src/shop/shop';
import { activityOf, timeBreakdown, defaultOwner, periodReport, periodOf } from '../src/model/ownerTime';
import { checkDay, trackingCompleteness } from '../src/model/reconcile';

let failed = 0, passed = 0;
const eq = (what: string, got: unknown, want: unknown) => { if (got !== want) { failed++; console.log(`FAIL ${what}: got ${String(got)}, want ${String(want)}`); } else passed++; };
const throwsWith = async (what: string, f: () => Promise<unknown>, re: RegExp) => { try { await f(); eq(what, 'no error', String(re)); } catch (e) { eq(what, re.test((e as Error).message) ? 'ok' : (e as Error).message, 'ok'); } };

const T0 = new Date('2026-11-30T09:00:00-05:00').getTime();
const MIN = 60e3, H = 36e5;
let NOW = T0;
const clockNow = () => NOW;
let n = 0; const id = () => `op-test-${++n}`;
const overlaps = (list: Entry[]) => { const s = [...list].sort((a, b) => a.start - b.start); for (let i = 1; i < s.length; i++) if (s[i].start < s[i - 1].end) return true; return false; };
const label = (e: Entry) => `${e.phase}@${e.jobId}:${Math.round((e.start - T0) / MIN)}-${Math.round((e.end - T0) / MIN)}`;

(async () => {
  /* ---------- One timer, switching, pausing, stopping ---------- */
  {
    NOW = T0;
    const c = new Clock(mem(), clockNow);
    await c.syncJobs([{ id: 'jobA', name: 'Synthetic Kitchen', client: 'Test Client', status: 'active' }, { id: 'jobB', name: 'Synthetic Library', status: 'active' }]);
    await c.apply({ opId: id(), op: 'start', jobId: 'jobA', activity: 'Casework', source: 'kiosk' });
    NOW += 30 * MIN;
    await c.apply({ opId: id(), op: 'switchActivity', activity: 'face frames' });
    let t = await c.timer();
    eq('switching the activity: the project carries on (and a spoken name works)', `${t?.jobId}|${t?.activity}`, 'jobA|Face frames');
    let es = await c.entries(T0 - H, NOW + H);
    eq('…and the last activity ended where the new one began', es.map(label).join(' '), 'Casework@jobA:0-30');
    const before = (await c.state()).rev;
    const same = await c.apply({ opId: id(), op: 'switchActivity', activity: 'Face frames' });
    eq('starting what’s already running changes nothing', `${(same as { unchanged?: boolean }).unchanged}|${(await c.state()).rev === before}`, 'true|true');
    NOW += 20 * MIN;
    const op = { opId: 'op-dup-1', op: 'switchJob' as const, jobId: 'jobB' };
    await c.apply(op); await c.apply(op); await c.apply(op);
    es = await c.entries(T0 - H, NOW + H);
    eq('the same change sent three times (a retry, two devices) happens once', es.map(label).join(' '), 'Casework@jobA:0-30 Face frames@jobA:30-50');
    eq('…switching the project keeps the activity', `${(await c.timer())?.jobId}|${(await c.timer())?.activity}`, 'jobB|Face frames');
    NOW += 10 * MIN; await c.apply({ opId: id(), op: 'break' });
    eq('a break: the work so far is an entry, the clock is paused', `${(await c.timer())?.state}|${(await c.timer())?.paused}|${(await c.entries(T0, NOW + H)).length}`, 'paused|break|3');
    NOW += 15 * MIN; await c.apply({ opId: id(), op: 'resume' });
    eq('resume: the same project and activity, from now; the break isn’t labor', `${(await c.timer())?.jobId}|${(await c.timer())?.activity}|${((await c.timer())!.since - T0) / MIN}`, 'jobB|Face frames|75');
    NOW += 5 * MIN; await c.apply({ opId: id(), op: 'switchActivity', activity: 'Admin' });
    eq('a shop-only activity goes to the shop’s own time', (await c.timer())?.jobId, SHOP_JOB);
    await throwsWith('from the shop’s own time, a project activity needs a project', () => c.apply({ opId: id(), op: 'switchActivity', activity: 'Casework' }), /Pick a project/);
    NOW += 5 * MIN; await c.apply({ opId: id(), op: 'stop' });
    eq('clock out: no timer; the last project and activity are remembered', `${await c.timer()}|${(await c.state()).last?.activity}`, 'null|Admin');
    NOW += H; await c.apply({ opId: id(), op: 'resumeLast' });
    eq('“start Shop Clock”: resumes the last project and activity', `${(await c.timer())?.jobId}|${(await c.timer())?.activity}`, `${SHOP_JOB}|Admin`);
    await throwsWith('the CNC’s run time isn’t owner labor', () => c.apply({ opId: id(), op: 'switchActivity', activity: 'CNC runtime' }), /kept on its own/);
    await throwsWith('a change without an opId is refused', () => c.apply({ opId: '', op: 'stop' }), /opId/);
    await throwsWith('a change more than two weeks old is refused', () => c.apply({ opId: id(), op: 'stop', at: NOW - 15 * 864e5 }), /two weeks/);
    eq('no overlap in owner labor', overlaps(await c.entries(T0 - H, NOW + H)), false);
  }

  /* ---------- A device that was offline ---------- */
  {
    NOW = T0;
    const c = new Clock(mem(), clockNow);
    await c.syncJobs([{ id: 'jobA', name: 'A', status: 'active' }, { id: 'jobB', name: 'B', status: 'active' }]);
    await c.apply({ opId: id(), op: 'start', jobId: 'jobA', activity: 'Casework', device: 'phone' });
    NOW = T0 + 65 * MIN; await c.apply({ opId: id(), op: 'switchActivity', activity: 'Install', device: 'phone' });
    NOW = T0 + 80 * MIN;
    // The tablet had switched to face frames at 10:00 while offline; it reaches the portal at 10:20
    const r = await c.apply({ opId: id(), op: 'switchActivity', activity: 'Face frames', at: T0 + 60 * MIN, device: 'tablet' }) as { late?: boolean };
    const es = await c.entries(T0 - H, NOW + H);
    eq('a late change rewrites only up to the next change the clock knew of', es.map(label).join(' '), 'Casework@jobA:0-60 Face frames@jobA:60-65');
    eq('…the later change still stands (the timer is on Install since 10:05)', `${r.late}|${(await c.timer())?.activity}|${((await c.timer())!.since - T0) / MIN}`, 'true|Install|65');
    eq('…and the entries it changed are marked for review', es.filter((e) => e.review).length, 2);
    NOW = T0 + 90 * MIN;
    await c.apply({ opId: id(), op: 'stop', at: T0 + 30 * MIN, device: 'tablet' });
    eq('a late clock-out: the time from then to the next change comes off; nothing after it', (await c.entries(T0 - H, NOW + H)).map(label).join(' '), 'Casework@jobA:0-30 Face frames@jobA:60-65');
    eq('…the timer that was started afterwards carries on', (await c.timer())?.activity, 'Install');
    // A batch, out of order: applied by when each happened
    const c2 = new Clock(mem(), clockNow);
    await c2.syncJobs([{ id: 'jobA', name: 'A', status: 'active' }]);
    NOW = T0 + 3 * H;
    const out = await c2.sync([{ opId: id(), op: 'stop', at: T0 + 2 * H }, { opId: id(), op: 'start', jobId: 'jobA', activity: 'Casework', at: T0 }, { opId: id(), op: 'switchActivity', activity: 'Finishing', at: T0 + H }]);
    eq('offline changes synced as a batch, applied in the order they happened', `${out.results.every((x) => x.ok)}|${(await c2.entries(T0 - H, NOW)).map(label).join(' ')}|${await c2.timer()}`, 'true|Casework@jobA:0-60 Finishing@jobA:60-120|null');
    const again = await c2.sync([{ opId: out.results[0].opId, op: 'stop', at: T0 + 2 * H }]);
    eq('…and sending the batch again changes nothing', `${again.results[0].ok}|${(await c2.entries(T0 - H, NOW)).length}`, 'true|2');
    NOW = T0 + 4 * H;
    await c2.apply({ opId: id(), op: 'start', jobId: 'jobA', activity: 'Casework', at: NOW + 10 * H });
    eq('a device clock that’s ahead: the time is taken as now', (await c2.timer())!.since, NOW);
  }

  /* ---------- Corrections, provisional time, the CNC ---------- */
  {
    NOW = T0 + 8 * H;
    const c = new Clock(mem(), clockNow);
    await c.syncJobs([{ id: 'jobA', name: 'A', status: 'active' }, { id: 'jobB', name: 'B', status: 'active' }]);
    await c.saveEntry(id(), { jobId: 'jobA', phase: 'Casework', start: T0, end: T0 + 2 * H });
    await throwsWith('a correction that overlaps other labor is refused', () => c.saveEntry(id(), { jobId: 'jobB', phase: 'Finishing', start: T0 + H, end: T0 + 3 * H }), /overlaps other time/);
    await c.saveEntry(id(), { jobId: 'jobB', phase: 'Finishing', start: T0 + H, end: T0 + 3 * H }, 'fit');
    eq('…or fitted into the free time', (await c.entries(T0 - H, NOW)).map(label).join(' '), 'Casework@jobA:0-120 Finishing@jobB:120-180');
    await c.saveEntry(id(), { jobId: 'jobB', phase: 'Install', start: T0 + 30 * MIN, end: T0 + 60 * MIN }, 'trim');
    eq('…or trimming the others (one split in two)', (await c.entries(T0 - H, NOW)).map(label).join(' '), 'Casework@jobA:0-30 Install@jobB:30-60 Casework@jobA:60-120 Finishing@jobB:120-180');
    await c.provisional(id(), [{ jobId: 'jobA', phase: 'Design & layout', start: T0 - H, end: T0 + 4 * H }]);
    const es = await c.entries(T0 - 2 * H, NOW);
    eq('detected time fills only what nothing covers, and is provisional', es.filter((e) => e.status === 'provisional').map(label).join(' '), 'Design & layout@jobA:-60-0 Design & layout@jobA:180-240');
    await c.assign(id(), es.filter((e) => e.status === 'provisional').map((e) => e.id), { status: 'confirmed', jobId: 'jobB' });
    eq('confirming in bulk (and assigning the project)', (await c.entries(T0 - 2 * H, NOW)).filter((e) => e.jobId === 'jobB' && e.phase === 'Design & layout' && e.status === 'confirmed').length, 2);
    await c.apply({ opId: id(), op: 'start', jobId: 'jobA', activity: 'Casework' });
    await throwsWith('an entry over the running timer is refused', () => c.saveEntry(id(), { jobId: 'jobA', phase: 'Casework', start: NOW - 10 * MIN, end: NOW + 10 * MIN }), /timer that’s running/);
    await c.provisional(id(), [{ jobId: 'jobA', phase: 'Design & layout', start: NOW - 5 * MIN, end: NOW + H }]);
    eq('detected time never goes over the running timer', (await c.entries(NOW - 6 * MIN, NOW + 2 * H)).filter((e) => e.start >= NOW).length, 0);
    await c.machineOp(id(), 'start', { jobId: 'jobA', attended: false });
    const from = NOW;
    NOW += 2 * H;
    await c.machineOp(id(), 'stop');
    await c.apply({ opId: id(), op: 'stop' });
    const runs = await c.runs(T0, NOW + H);
    const owner = (await c.entries(from, NOW + H)).filter((e) => e.start >= from).reduce((t, e) => t + e.end - e.start, 0) / H;
    eq('the CNC ran 2 hours unattended while the owner did 2 hours of casework: each counted once, apart', `${runs.length}|${(runs[0].end - runs[0].start) / H}|${owner}`, '1|2|2');
    eq('no overlap in owner labor', overlaps(await c.entries(T0 - 3 * H, NOW + H)), false);
    await c.deleteEntry(id(), es[0].id);
    eq('an entry can be removed', (await c.entry(es[0].id)), null);
  }

  /* ---------- Forgotten timers ---------- */
  {
    const s = defaultSettings();
    const day = startOfDay(T0, s.tz);
    eq('start of the day in the shop’s time zone', new Date(day).toISOString(), '2026-11-30T05:00:00.000Z');
    eq('running 11 hours: forgotten?', alerts({ state: 'running', jobId: 'a', activity: 'Casework', since: T0, day: T0 }, s, T0 + 11 * H)[0]?.kind, 'forgotten');
    eq('running since yesterday', alerts({ state: 'running', jobId: 'a', activity: 'Casework', since: T0 - 10 * H, day: T0 }, s, T0 - H)[0]?.kind, 'overnight');
    eq('still running after the end of the day', alerts({ state: 'running', jobId: 'a', activity: 'Casework', since: T0 + 9 * H, day: T0 }, s, T0 + 10.5 * H)[0]?.kind, 'past-day-end');
    eq('paused for hours: clock out?', alerts({ state: 'paused', jobId: 'a', activity: 'Casework', since: T0, day: T0 }, s, T0 + 3 * H)[0]?.kind, 'long-pause');
    eq('a normal morning: nothing', alerts({ state: 'running', jobId: 'a', activity: 'Casework', since: T0, day: T0 }, s, T0 + 2 * H).length, 0);
    NOW = T0 + 12 * H;
    const c = new Clock(mem(), clockNow);
    await c.syncJobs([{ id: 'jobA', name: 'A', status: 'active' }]);
    await c.apply({ opId: id(), op: 'start', jobId: 'jobA', activity: 'Casework', at: T0 });
    eq('a forgotten timer is flagged, never stopped by itself', `${(await c.state()).alerts[0]?.kind}|${(await c.timer())?.state}`, 'forgotten|running');
    await c.apply({ opId: id(), op: 'stop', at: T0 + 8 * H });
    eq('…clocked out at the time the owner says', (await c.entries(T0 - H, NOW)).map(label).join(' '), 'Casework@jobA:0-480');
  }

  /* ---------- Entries from before, settings ---------- */
  {
    NOW = T0;
    const c = new Clock(mem(), clockNow);
    const old: Entry[] = [{ id: 'time-1', jobId: 'jobOld', phase: 'Casework', start: T0 - 48 * H, end: T0 - 46 * H }, { id: 'time-2', jobId: 'jobOld', phase: 'Milling', start: T0 - 47 * H, end: T0 - 45 * H, note: 'overlapped in the old clock' }];
    const r1 = await c.importEntries(old, [{ id: 'run-1', start: T0 - 48 * H, end: T0 - 47 * H, attended: false }]);
    const r2 = await c.importEntries(old);
    const got = await c.entries(T0 - 72 * H, T0);
    eq('entries from before come in exactly as they were (even ones that overlapped)', `${r1.added}|${r2.added + r2.replaced}|${got.length}|${got[1].note}|${got[0].source}`, '3|0|2|overlapped in the old clock|import');
    const s = await c.saveSettings({ activities: defaultSettings().activities.filter((a) => a.id !== 'Milling') });
    eq('an activity taken off the list is archived, so its entries keep their meaning', s.activities.find((a) => a.id === 'Milling')?.archived, true);
    const ex = await c.exportAll();
    eq('export: entries, runs, jobs, settings', `${ex.entries.length}|${ex.runs.length}|${!!ex.settings}`, '2|1|true');
  }

  /* ---------- Many devices at once, and a long random run ---------- */
  {
    NOW = T0;
    const store = mem();
    const dobj = new ShopClock({ storage: store }, undefined, clockNow);
    const call = (method: string, args: Record<string, unknown>, device = 'x') => dobj.fetch(new Request('https://clock/rpc', { method: 'POST', body: JSON.stringify({ method, args, device }) })).then((r) => r.json() as Promise<{ ok: boolean; result: any; error?: string }>); // eslint-disable-line @typescript-eslint/no-explicit-any
    await call('syncJobs', { jobs: [{ id: 'jobA', name: 'A', status: 'active' }, { id: 'jobB', name: 'B', status: 'active' }, { id: 'jobC', name: 'C', status: 'active' }] });
    const res = await Promise.all(Array.from({ length: 20 }, (_, i) => call('op', { opId: `op-many-${i}`, op: 'start', jobId: ['jobA', 'jobB', 'jobC'][i % 3], activity: ['Casework', 'Finishing'][i % 2] }, `device-${i % 4}`)));
    const st = (await call('state', {})).result;
    eq('20 starts at the same moment from 4 devices: all answered, one timer', `${res.every((r) => r.ok)}|${!!st.timer}|${[...store.m.keys()].filter((k) => k === 'timer').length}`, 'true|true|1');
    const devices = ['kiosk', 'phone', 'desk'];
    const ops = ['start', 'switchActivity', 'switchJob', 'pause', 'break', 'resume', 'resumeLast', 'stop'] as const;
    let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const pending: Record<string, unknown>[] = [];
    for (let i = 0; i < 400; i++) {
      NOW += Math.round(rnd() * 20 * MIN);
      const op = { opId: `op-fuzz-${i}`, op: ops[Math.floor(rnd() * ops.length)], jobId: ['jobA', 'jobB', 'jobC'][Math.floor(rnd() * 3)], activity: ['Casework', 'Finishing', 'Install', 'Admin', 'Face frames'][Math.floor(rnd() * 5)], at: NOW - (rnd() < 0.25 ? Math.round(rnd() * 90 * MIN) : 0) };
      // A quarter of the changes are made offline and arrive later, in batches
      if (rnd() < 0.25) pending.push(op); else await call('op', op, devices[i % 3]);
      if (pending.length > 5) { await call('sync', { ops: pending.splice(0) }, 'kiosk'); }
      if (rnd() < 0.05) await call('saveEntry', { opId: `op-fuzz-e-${i}`, entry: { jobId: 'jobB', phase: 'Rework', start: NOW - 3 * H, end: NOW - 2 * H }, mode: ['refuse', 'trim', 'fit'][i % 3] });
      if (rnd() < 0.05) await call('provisional', { opId: `op-fuzz-p-${i}`, list: [{ jobId: 'jobC', phase: 'Design & layout', start: NOW - 5 * H, end: NOW }] });
    }
    await call('sync', { ops: pending.splice(0) }, 'kiosk');
    const all = (await call('entries', { from: T0 - 24 * H, to: NOW + 24 * H })).result.entries as Entry[];
    eq(`400 random changes from 3 devices, a quarter offline and late: owner labor never overlaps (${all.length} entries)`, overlaps(all), false);
    const tm = (await call('state', {})).result.timer;
    eq('…the running timer never overlaps an entry either', tm?.state === 'running' ? all.some((e) => e.end > tm.since) : false, false);
    eq('…every entry has a start before its end and an activity', all.every((e) => e.end > e.start && e.phase), true);
  }

  /* ---------- M1e: rejected late changes and interrupted ledger transactions ---------- */
  {
    NOW = T0 + 90 * MIN;
    let failKey: string | undefined;
    let attempted: string[] = [];
    const store = mem(undefined, undefined, (key) => {
      attempted.push(key);
      if (key === failKey) throw new Error('synthetic storage interruption');
    });
    const clock = new ShopClock({ storage: store }, undefined, clockNow);
    const call = async (method: string, args: Record<string, unknown>) => {
      const r = await clock.fetch(new Request('https://clock/rpc', { method: 'POST', body: JSON.stringify({ method, args }) }));
      return { status: r.status, ...(await r.json() as Record<string, any>) };
    };
    const snapshot = () => JSON.stringify([...store.m]);
    await call('syncJobs', { jobs: [{ id: 'jobA', name: 'Fictional Kitchen', status: 'active' }] });
    await call('op', { opId: 'base-start', op: 'start', jobId: 'jobA', activity: 'Casework', at: T0 });
    await call('op', { opId: 'base-stop', op: 'stop', at: T0 + 60 * MIN });
    const original = snapshot();
    const late = { opId: 'late-good', op: 'switchActivity', activity: 'Finishing', at: T0 + 20 * MIN };
    const invalid = [
      { ...late, opId: 'late-bad-activity', activity: 'Removed fictional activity' },
      { ...late, opId: 'late-bad-project', jobId: 'missing' },
      { ...late, opId: 'late-bad-op', op: 'unknown' },
      { ...late, opId: 'late-bad-time', at: 'invalid' },
    ];
    attempted = [];
    const rejected = await call('sync', { ops: invalid });
    eq('all four invalid late events were rejected before any store write', rejected.status === 200 && rejected.result.results.length === 4 && rejected.result.results.every((r: { ok: boolean }) => !r.ok) && attempted.length === 0, true);
    eq('rejected replays leave ledger, timer, index, transitions and receipts unchanged', snapshot(), original);

    failKey = 'o:late-good';
    const interrupted = await call('op', late);
    eq('a failing receipt write rolls back earlier entry and meta writes', interrupted.status === 500 && attempted.some((k) => k.startsWith('e:')) && attempted.includes('meta') && snapshot() === original, true);
    failKey = undefined;
    eq('the same late ID can be retried after a rollback', (await call('op', late)).status, 200);
    const corrected = snapshot();
    eq('valid late correction splits the old interval without overlap', (await new Clock(store, clockNow).entries(T0, NOW)).map(label).join(' '), 'Casework@jobA:0-20 Finishing@jobA:20-60');
    eq('replaying the committed ID again returns success without writing', (await call('op', late)).status === 200 && snapshot() === corrected, true);

    const offlineStart = { opId: 'batch-start', op: 'start', activity: 'Finishing', jobId: 'jobA', at: T0 + 70 * MIN };
    const offlineStop = { opId: 'batch-stop', op: 'stop', at: T0 + 80 * MIN };
    failKey = 'o:batch-stop';
    const batch = { ops: [offlineStop, invalid[3], offlineStart] };
    const partial = await call('sync', batch);
    eq('partial batch returns retryable 500 and preserves only the committed earlier operation', partial.status === 500 && !partial.result && store.m.has('o:batch-start') && !store.m.has('o:batch-stop'), true);
    failKey = undefined;
    const recovered = await call('sync', batch);
    eq('retrying the shuffled batch acknowledges both original IDs in timestamp order', recovered.result.results.map((r: { opId: string; ok: boolean }) => r.opId + ':' + r.ok).join(' '), 'late-bad-time:false batch-start:true batch-stop:true');
    const recoveredSnapshot = snapshot();
    await call('sync', batch);
    eq('continued replay does not change the recovered ledger', snapshot(), recoveredSnapshot);
  }

  /* ---------- The worker: kiosk page, pairing, device scope, Live Activity pushes ---------- */
  {
    NOW = Date.now();
    const kv = new Map<string, string>();
    const KV = {
      async get(k: string, t?: string) { const v = kv.get(k); if (v == null) return null; return t === 'json' ? JSON.parse(v) : v; },
      async getWithMetadata(k: string) { return { value: kv.get(k) ?? null, metadata: null }; },
      async put(k: string, v: string) { kv.set(k, v); },
      async delete(k: string) { kv.delete(k); },
      async list({ prefix }: { prefix: string }) { return { keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; },
    };
    let stopPairWrite = false;
    const store = mem(undefined, undefined, (key) => {
      if (stopPairWrite && key.startsWith('device:')) throw new Error('synthetic pairing interruption');
    });
    const env: Record<string, unknown> = { PORTAL: KV, SHOP_KEY: 'clock-test-key' };
    const dobj = new ShopClock({ storage: store }, env as never, clockNow);
    const CLOCK = { idFromName: () => 'owner', get: () => ({ fetch: (u: string, init?: RequestInit) => dobj.fetch(new Request(u, init)) }) };
    env.CLOCK = CLOCK;
    // An Apple key made here (P-256), as a .p8 would hold it
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
    const p8 = `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey))))}\n-----END PRIVATE KEY-----`;
    const pushes: { url: string; headers: Record<string, string>; body: any }[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const u = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (u.includes('push.apple.com')) { pushes.push({ url: u, headers: init?.headers as Record<string, string>, body: JSON.parse(String(init?.body)) }); return new Response('', { status: 200 }); }
      throw new Error(`Unexpected request: ${u}`);
    }) as typeof fetch;
    const req = (path: string, init?: RequestInit) => worker.fetch(new Request(`https://portal.test${path}`, init), env as never);
    const api = async (m: string, token: string | null, body?: unknown, ip = '192.0.2.1') => { const r = await req(`/clock/api/${m}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'CF-Connecting-IP': ip, ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: r.status, j: await r.json() as any }; }; // eslint-disable-line @typescript-eslint/no-explicit-any
    const enc = new TextEncoder();
    const shopCode = [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode('cjc-portal-connector:clock-test-key')))].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 40);
    const tool = async (name: string, args: Record<string, unknown> = {}) => { const r = await req(`/${shopCode}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }); const j = await r.json() as any; return j.result?.structuredContent ?? { error: j.result?.content?.[0]?.text }; }; // eslint-disable-line @typescript-eslint/no-explicit-any

    const page = await req('/clock');
    eq('the kiosk page loads on its own (no Cabinet Studio), installable', `${page.status}|${/Shop Clock/.test(await page.clone().text())}|${/manifest\.webmanifest/.test(await page.text())}`, '200|true|true');
    eq('its manifest, icon and offline worker', `${(await req('/clock/manifest.webmanifest')).status}|${(await req('/clock/icon-180.png')).headers.get('content-type')}|${(await req('/clock/sw.js')).headers.get('service-worker-allowed')}`, '200|image/png|/clock');
    eq('the API without a paired device: 401', (await api('state', null)).status, 401);
    eq('the SHOP_KEY isn’t a device token', (await api('state', 'clock-test-key-clock-test-key-clock-test-key')).status, 401);
    const pairing = (await tool('clock_devices', { pair: true, label: 'Shop tablet' })).pairing as { code: string };
    eq('Cabinet Studio makes a pairing code', /^[A-Z2-9]{8}$/.test(pairing.code), true);
    eq('pairing codes are POST-only', (await api('pair', null)).status, 405);
    eq('pairing code is stored only as a digest', [...store.m].some(([k, v]) => k.includes(pairing.code) || JSON.stringify(v).includes(pairing.code)), false);
    stopPairWrite = true;
    eq('failure after code consumption rolls back the pairing transaction', (await api('pair', null, { code: pairing.code, kind: 'kiosk' })).status, 500);
    stopPairWrite = false;
    const concurrent = await Promise.all([
      api('pair', null, { code: pairing.code.toLowerCase(), kind: 'kiosk' }),
      api('pair', null, { code: pairing.code, kind: 'kiosk' }),
    ]);
    eq('a pairing code produces one token even with simultaneous requests', concurrent.map((r) => r.status).sort().join(' '), '200 401');
    const kiosk = concurrent.find((r) => r.status === 200)!.j.token as string;
    eq('a consumed code remains spent', (await api('pair', null, { code: pairing.code })).status, 401);
    const expired = (await tool('clock_devices', { pair: true })).pairing as { code: string };
    NOW += 15 * MIN;
    eq('a code expires at fifteen minutes', (await api('pair', null, { code: expired.code })).status, 401);
    for (let i = 0; i < 8; i++) await api('pair', null, { code: 'invalid' }, '192.0.2.2');
    const fresh = (await tool('clock_devices', { pair: true, label: 'Limited test' })).pairing as { code: string };
    eq('a source over the failed-attempt limit cannot consume a fresh code', (await api('pair', null, { code: fresh.code }, '192.0.2.2')).status, 429);
    eq('the device token isn’t stored, only its hash', [...kv, ...store.m].some(([k, v]) => k.includes(kiosk) || JSON.stringify(v).includes(kiosk)), false);
    await tool('clock_sync_jobs', { jobs: [{ id: 'jobA', name: 'Synthetic Kitchen', client: 'Test Client', status: 'active' }] });
    const s1 = await api('state', kiosk);
    eq('a paired kiosk reads the clock: projects without prices', `${s1.status}|${s1.j.result.jobs[0].name}|${/"(total|amount|soldTotal)"/.test(JSON.stringify(s1.j.result))}|${JSON.stringify(s1.j.result).includes('price')}`, '200|Synthetic Kitchen|false|false');
    eq('a device can’t change the jobs list, import, or export', `${(await api('syncJobs', kiosk, { jobs: [] })).status}|${(await api('import', kiosk, { entries: [] })).status}|${(await api('export', kiosk)).status}`, '403|403|403');
    const sp = await api('settings', kiosk, { patch: { lockScreen: 'code', auto: { enabled: false } } });
    eq('a device may change only its own kind of setting (Lock Screen privacy yes; detection no)', `${sp.j.result.lockScreen}|${sp.j.result.auto.enabled}`, 'code|true');
    eq('…no Live Activity push without Apple’s key set up', ((await api('op', kiosk, { opId: 'op-k-1', op: 'start', jobId: 'jobA', activity: 'Casework' })).status === 200) && pushes.length === 0, true);
    const st2 = await tool('clock_state');
    eq('Cabinet Studio sees the kiosk’s timer: one record', `${(st2.timer as { activity: string }).activity}|${(st2.timer as { source: string }).source}`, 'Casework|kiosk');
    // The iPhone pairs too, and sets up Live Activity pushes
    Object.assign(env, { APNS_KEY_P8: p8, APNS_KEY_ID: 'KEY1234567', APNS_TEAM_ID: 'TEAM123456', APNS_TOPIC: 'com.example.shopclock' });
    const phone = (await api('pair', null, { code: ((await tool('clock_devices', { pair: true, label: 'iPhone' })).pairing as { code: string }).code, kind: 'ios' })).j.token as string;
    await api('apns', phone, { kind: 'start', token: 'ab'.repeat(32), sandbox: true });
    await api('op', kiosk, { opId: 'op-k-2', op: 'switchActivity', activity: 'Finishing' });
    const start = pushes.at(-1)!;
    eq('a change on the tablet starts the iPhone’s Live Activity by push (push-to-start)', `${start.url.includes('api.sandbox.push.apple.com/3/device/abab')}|${start.headers['apns-push-type']}|${start.headers['apns-topic']}|${start.body.aps.event}|${start.body.aps['attributes-type']}`, 'true|liveactivity|com.example.shopclock.push-type.liveactivity|start|ShopClockAttributes');
    eq('…with the project’s code (the Lock Screen privacy setting) and the activity', `${start.body.aps['content-state'].project.startsWith('SYN-')}|${start.body.aps['content-state'].activity}|${start.body.aps['content-state'].running}`, 'true|Finishing|true');
    const jwt = start.headers.authorization.replace(/^bearer /, '').split('.');
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, kp.publicKey, Uint8Array.from(atob(jwt[2].replace(/-/g, '+').replace(/_/g, '/') + '=='.slice(0, (4 - jwt[2].length % 4) % 4)), (c) => c.charCodeAt(0)), enc.encode(`${jwt[0]}.${jwt[1]}`));
    eq('…signed with the Apple key (ES256)', `${ok}|${JSON.parse(atob(jwt[0])).kid}|${JSON.parse(atob(jwt[1].replace(/-/g, '+').replace(/_/g, '/'))).iss}`, 'true|KEY1234567|TEAM123456');
    await api('apns', phone, { kind: 'activity', token: 'cd'.repeat(32), activityId: 'act-1', sandbox: true });
    const secondPhone = (await api('pair', null, { code: ((await tool('clock_devices', { pair: true, label: 'Second phone' })).pairing as { code: string }).code, kind: 'ios' })).j.token as string;
    await api('apns', secondPhone, { kind: 'start', token: 'ef'.repeat(32), sandbox: false });
    let sentBefore = pushes.length;
    await api('op', kiosk, { opId: 'op-k-3', op: 'switchActivity', activity: 'Casework' });
    const twoPhones = pushes.slice(sentBefore);
    eq('one paired phone can update while another paired phone starts', twoPhones.map((p) => p.body.aps.event).sort().join(' '), 'start update');
    eq('the second phone uses its own registered APNs environment', twoPhones.some((p) => p.url.includes('api.push.apple.com/3/device/efef') && p.body.aps.event === 'start'), true);
    sentBefore = pushes.length;
    await api('op', kiosk, { opId: 'op-k-4', op: 'switchActivity', activity: 'Finishing' });
    eq('another timer change does not send the second phone a duplicate push-to-start', pushes.slice(sentBefore).map((p) => p.body.aps.event).join(' '), 'update');
    const secondId = ((await tool('clock_devices')).devices as { id: string; label: string }[]).find((d) => d.label === 'Second phone')!.id;
    await tool('clock_devices', { revoke: secondId });
    eq('a revoked phone cannot register an APNs token', (await api('apns', secondPhone, { kind: 'start', token: 'ef'.repeat(32) })).status, 401);
    eq('revocation removes the durable registration', [...store.m].some(([key]) => key.startsWith('push:' + secondId)), false);
    await api('op', phone, { opId: 'op-p-1', op: 'pause', source: 'widget' });
    eq('once the Live Activity is running, changes update it (paused)', `${pushes.at(-1)!.url.includes('cdcd')}|${pushes.at(-1)!.body.aps.event}|${pushes.at(-1)!.body.aps['content-state'].running}`, 'true|update|false');
    await api('op', phone, { opId: 'op-p-2', op: 'stop' });
    eq('clocking out ends it', pushes.at(-1)!.body.aps.event, 'end');
    eq('the payload for a stopped clock carries a dismissal date', 'dismissal-date' in livePayload('end', null).aps, true);
    // Revoking
    const devs = (await tool('clock_devices')).devices as { id: string; label: string; kind: string }[];
    eq('devices listed, with their kind', devs.map((d) => `${d.label}:${d.kind}`).sort().join(' '), 'Shop tablet:kiosk iPhone:ios');
    await tool('clock_devices', { revoke: devs.find((d) => d.kind === 'kiosk')!.id });
    eq('a revoked device is shut out at once; the other still works', `${(await api('state', kiosk)).status}|${(await api('state', phone)).status}`, '401|200');
    const legacy = 'synthetic-expired-legacy-auth-token';
    const legacyHash = await crypto.subtle.digest('SHA-256', enc.encode('cjc-clock:' + legacy));
    const legacyKey = 'clockdev:' + [...new Uint8Array(legacyHash)].map((x) => x.toString(16).padStart(2, '0')).join('');
    await KV.put(legacyKey, JSON.stringify({ label: 'Legacy synthetic device', kind: 'ios', createdAt: NOW }));
    eq('a stale legacy KV device record cannot bypass durable authorization', (await api('state', legacy)).status, 401);
    await tool('clock_devices', { revoke: 'all' });
    eq('revoke all removes credentials, tokens and outstanding codes', (await api('state', phone)).status === 401 && (await api('pair', null, { code: fresh.code })).status === 401 && (await tool('clock_devices')).devices instanceof Array && (await tool('clock_devices')).devices.length === 0 && ![...store.m.keys()].some((key) => key.startsWith('push:')), true);
    const noDo = { PORTAL: KV, SHOP_KEY: 'clock-test-key' };
    const r = await worker.fetch(new Request(`https://portal.test/${shopCode}`, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'clock_state', arguments: {} } }) }), noDo as never);
    eq('before the clock is set up on the portal: a plain answer saying so', /isn’t set up on the portal/.test(JSON.stringify(await r.json())), true);
    globalThis.fetch = realFetch;
  }

  /* ---------- The iPhone app reads what the portal sends (its Swift models against real answers) ---------- */
  {
    const swift = readFileSync('ios/ShopClock/Shared/Models.swift', 'utf8') + readFileSync('ios/ShopClock/Shared/LiveActivity.swift', 'utf8');
    const fields = (name: string) => {
      const at = swift.search(new RegExp(`struct ${name}\\b`));
      if (at < 0) return null;
      let i = swift.indexOf('{', at), depth = 0, end = i;
      for (; end < swift.length; end++) { if (swift[end] === '{') depth++; else if (swift[end] === '}' && --depth === 0) break; }
      // Only this struct's own lines (nested structs and functions skipped)
      let body = '', d = 0;
      for (const ch of swift.slice(i + 1, end)) { if (ch === '{') { if (d === 0) body += '{'; d++; } else if (ch === '}') d--; else if (d === 0) body += ch; }
      return body.split(/[\n;]/).map((l) => l.replace(/\/\/.*$/, '').trim().match(/^var (\w+): ([^={]+?)\s*$/)).filter(Boolean).map((x) => ({ name: x![1], type: x![2].trim() })).filter((f) => !f.type.endsWith('?'));
    };
    const kind = (t: string) => (/^(Double|Int)$/.test(t) ? 'number' : t === 'String' ? 'string' : t === 'Bool' ? 'boolean' : t.startsWith('[') ? 'array' : 'object');
    const fits = (name: string, obj: Record<string, unknown> | undefined) => {
      const fs = fields(name);
      if (!fs || !obj) return `${name}: ${fs ? 'no sample' : 'no struct'}`;
      const bad = fs.filter((f) => !(f.name in obj) || (kind(f.type) === 'array' ? !Array.isArray(obj[f.name]) : typeof obj[f.name] !== kind(f.type)));
      return bad.length ? `${name}: ${bad.map((b) => `${b.name} (${b.type})`).join(', ')}` : 'ok';
    };
    NOW = T0 + 11 * H;
    const c = new Clock(mem(), clockNow);
    await c.syncJobs([{ id: 'jobA', name: 'A', client: 'C', status: 'active' }]);
    await c.saveSettings({ places: [{ id: 'shop', name: 'Shop', lat: 43.1, lon: -70.9, radius: 100, kind: 'shop' }] });
    await c.apply({ opId: id(), op: 'start', jobId: 'jobA', activity: 'Casework', at: T0 });
    await c.saveEntry(id(), { jobId: 'jobA', phase: 'Finishing', start: T0 - 3 * H, end: T0 - 2 * H });
    await c.machineOp(id(), 'start', { jobId: 'jobA' });
    const st = JSON.parse(JSON.stringify(await c.state()));
    const results = [fits('ClockState', st), fits('ClockTimer', st.timer), fits('ClockJob', st.jobs[0]), fits('ClockActivity', st.activities[0]), fits('ClockEntry', st.today[0]), fits('PublicSettings', st.settings), fits('Place', st.settings.places[0]), fits('ClockAlert', st.alerts[0]), fits('LastWork', st.last), fits('MachineState', st.machine), fits('ContentState', livePayload('update', { project: 'A', activity: 'Assembly', startedAt: 1, running: true, dayStart: 1 }).aps['content-state'] as Record<string, unknown>)];
    eq('every field the iPhone app needs is in what the portal sends, with the right type', results.filter((r) => r !== 'ok').join('; '), '');
  }

  /* ---------- Noticing work in Cabinet Studio ---------- */
  {
    const auto = { enabled: true, idleMinutes: 5, minMinutes: 3 };
    const base = { visible: true, focused: true, timer: false, auto, key: 'design|jobA|', jobId: 'jobA', phase: 'Design & layout' };
    const tr = new AutoTracker();
    const out: { phase: string; start: number; end: number }[] = [];
    let t = T0;
    // 10 minutes designing, input every minute
    for (let i = 0; i <= 40; i++) { if (i % 4 === 0) tr.input(t); out.push(...tr.tick({ ...base, now: t })); t += 15e3; }
    eq('designing for 10 minutes: one stretch, still open', `${out.length}|${!!tr.seg}`, '0|true');
    // Then the quote tab for 6 minutes
    for (let i = 0; i <= 24; i++) { if (i % 4 === 0) tr.input(t); out.push(...tr.tick({ ...base, now: t, key: 'quote|jobA|', phase: 'Estimating' })); t += 15e3; }
    eq('switching tabs ends the stretch (design) and starts another (estimating)', `${out.length}|${out[0]?.phase}|${Math.round((out[0].end - out[0].start) / MIN)}|${tr.seg?.phase}`, '1|Design & layout|10|Estimating');
    // Left open, nobody touching it, for 20 minutes
    const lastInput = tr.last;
    for (let i = 0; i < 80; i++) { out.push(...tr.tick({ ...base, now: t, key: 'quote|jobA|', phase: 'Estimating' })); t += 15e3; }
    eq('left open with no input: the stretch ends a minute after the last input, not when the page is closed', `${out.length}|${out[1].end - lastInput}`, `2|${MIN}`);
    // Active but the window in the background, or the timer running: nothing
    const tr2 = new AutoTracker();
    for (let i = 0; i < 40; i++) { tr2.input(T0 + i * 15e3); tr2.tick({ ...base, now: T0 + i * 15e3, focused: false }); }
    const tr3 = new AutoTracker();
    for (let i = 0; i < 40; i++) { tr3.input(T0 + i * 15e3); tr3.tick({ ...base, now: T0 + i * 15e3, timer: true }); }
    eq('in the background, or while the timer runs: nothing noted', `${tr2.seg}|${tr3.seg}`, 'null|null');
    // A two-minute look: shorter than the minimum, dropped
    const tr4 = new AutoTracker(); const o4 = [];
    for (let i = 0; i <= 8; i++) { tr4.input(T0 + i * 15e3); o4.push(...tr4.tick({ ...base, now: T0 + i * 15e3 })); }
    o4.push(...tr4.tick({ ...base, now: T0 + 20 * MIN }));
    eq('a glance shorter than the minimum is dropped', o4.length, 0);
    const tr5 = new AutoTracker();
    for (let i = 0; i < 40; i++) { tr5.input(T0 + i * 15e3); tr5.tick({ ...base, now: T0 + i * 15e3, auto: { ...auto, enabled: false } }); }
    eq('turned off: nothing', tr5.seg, null);
  }

  /* ---------- Checking a day ---------- */
  {
    const day = startOfDay(T0, 'America/New_York');
    const e = (id: string, phase: string, s0: number, s1: number, x: Partial<Entry> = {}): Entry => ({ id, jobId: 'jobA', phase, start: T0 + s0 * MIN, end: T0 + s1 * MIN, status: 'confirmed', ...x });
    const entries = [
      e('a', 'Casework', 0, 120),
      e('b', 'Face frames', 150, 240),                                         // a 30-minute gap before it
      e('c', 'Design & layout', 240, 300, { jobId: SHOP_JOB, status: 'provisional', note: 'Synthetic Library' }), // detected, on the shop's time
      e('d', 'Finishing', 280, 320),                                           // over the one before (from an old import)
      e('e', 'Install', 330, 330 + 5 * 60, { review: 'Changed afterwards by tablet (offline): switchActivity Install' }),
    ];
    const proj = new Set(['Casework', 'Face frames', 'Design & layout', 'Finishing', 'Install']);
    const d = checkDay({ entries, timer: null, appointments: [{ kind: 'measure', start: T0 - 120 * MIN, end: T0 - 60 * MIN, who: 'Test Client' }], presence: [{ kind: 'arrive', place: 'shop', at: T0 - 150 * MIN }], runs: [{ id: 'r', start: T0, end: T0 + 90 * MIN, attended: false }], dayStart: day, dayEnd: day + 864e5, now: T0 + 14 * H, projectActivities: proj, shopJob: SHOP_JOB });
    const kinds = d.issues.map((x) => x.kind).sort().join(' ');
    eq('a day checked: missing time, an overlap, a long stretch, unassigned and unconfirmed desk time, an offline change, an appointment with nothing on the clock', kinds, 'appointment changed gap gap long overlap unassigned unconfirmed');
    eq('…the working day starts at the confirmed arrival, so the time before the first entry counts as missing', `${(d.workingFrom! - T0) / MIN}|${d.issues.filter((x) => x.kind === 'gap').map((x) => `${(x.start - T0) / MIN}-${(x.end - T0) / MIN}`).join(',')}`, '-150|-150-0,120-150');
    eq('…confirmed, provisional and the CNC kept apart', `${d.hours.provisional}|${d.hours.machine}|${d.hours.gaps}`, '1|1.5|3');
    eq('…and the share of the working day on the clock', Math.round(d.completeness * 100), Math.round((d.hours.confirmed + d.hours.provisional) / (d.hours.confirmed + d.hours.provisional + 3) * 100));
    const f = checkDay({ entries: [], timer: { jobId: 'jobA', phase: 'Casework', start: T0 - 12 * H }, appointments: [], presence: [], runs: [], dayStart: day, dayEnd: day + 864e5, now: T0 + 2 * H, projectActivities: proj, shopJob: SHOP_JOB });
    eq('a timer running since yesterday is a forgotten timer', f.issues.some((x) => x.kind === 'forgotten'), true);
    const tc = trackingCompleteness([d, f]);
    eq('tracking over several days: days with time, the share accounted for', `${tc.days}|${tc.completeness > 0 && tc.completeness < 1}`, '2|true');
  }

  /* ---------- Across operating periods ---------- */
  {
    const p = { studio: '2026-03-01', shop: '2026-09-01', cncEstablished: '2027-01-01' };
    eq('the period a day falls in', ['2026-01-15', '2026-05-01', '2026-10-01', '2027-02-01'].map((x) => periodOf(new Date(`${x}T12:00`).getTime(), p)).join(''), '0123');
    eq('…a period with no date is skipped', periodOf(new Date('2026-10-01T12:00').getTime(), { studio: '2026-03-01' }), 1);
    const at = (d: string, h: number) => new Date(`${d}T08:00`).getTime() + h * H;
    const jobs = [{ id: 'old', name: 'Old', client: '', quote: 10000, materials: 4000, estHours: 80, status: 'done' as const, createdAt: 0 }, { id: 'new', name: 'New', client: '', quote: 10000, materials: 4000, estHours: 80, status: 'done' as const, createdAt: 0 }];
    const es: Entry[] = [
      { id: '1', jobId: 'old', phase: 'Casework', start: at('2026-01-10', 0), end: at('2026-01-10', 100) },
      { id: '2', jobId: SHOP_JOB, phase: 'Admin', start: at('2026-01-20', 0), end: at('2026-01-20', 20) },
      { id: '3', jobId: 'new', phase: 'Casework', start: at('2027-02-10', 0), end: at('2027-02-10', 50) },
      { id: '4', jobId: 'new', phase: 'Material handling', start: at('2027-02-11', 0), end: at('2027-02-11', 5) },
      { id: '5', jobId: 'new', phase: 'Rework', start: at('2027-02-12', 0), end: at('2027-02-12', 5) },
    ];
    const rows = periodReport(jobs, es, [{ id: 'r', jobId: 'new', start: at('2027-02-10', 0), end: at('2027-02-10', 20), attended: false }], p);
    eq('periods with time: before, and established CNC', rows.map((r) => r.period).join(','), '0,3');
    eq('before: 120 owner hours (admin included), revenue $83 and gross profit $50 an owner hour, 125% of the estimate', `${rows[0].ownerHours}|${rows[0].revenuePerHour.toFixed(2)}|${rows[0].profitPerHour}|${rows[0].nonbillable}|${rows[0].estimateRatio}`, '120|83.33|50|20|1.25');
    eq('with the CNC: fewer hours, more an hour; material handling, rework and the CNC counted', `${rows[1].ownerHours}|${rows[1].revenuePerHour}|${rows[1].materialHandling}|${rows[1].rework}|${rows[1].machineHours}|${rows[1].hoursPerThousand}`, '60|166.66666666666666|5|5|20|6');
  }

  /* ---------- Backup with the portal's clock ---------- */
  {
    const e = { id: 'time-b1', jobId: 'jobA', phase: 'Face frames', start: T0, end: T0 + H, status: 'confirmed' as const, source: 'kiosk' };
    useShop.setState({ entries: { [e.id]: e }, runs: { r1: { id: 'r1', start: T0, end: T0 + H, attended: false } } });
    const b = shopBackup(useShop.getState(), 1, { settings: { favorites: ['Casework'] }, presence: [{ id: 'p1', kind: 'arrive', place: 'shop', at: T0, confirmed: true }] });
    eq('backup version 4: labor (with where it came from and its status), CNC runs, and the clock’s own settings and arrivals', `${b.version}|${(b.data.entries as Record<string, { source: string }>)['time-b1'].source}|${Object.keys(b.data.runs ?? {}).length}|${(b.clock?.presence ?? []).length}|${!!b.clock?.settings}`, '4|kiosk|1|1|true');
    useShop.setState({ entries: {}, runs: {} });
    eq('…and a restore brings the labor and runs back', restorePlan(b).filter((x) => x.kind === 'entries' || x.kind === 'runs').map((x) => `${x.kind}:${x.add}`).join(' '), 'entries:1 runs:1');
  }

  /* ---------- Activities against estimates and the owner's reports ---------- */
  {
    eq('new activities count under the quote’s estimate tasks', ['Engineering', 'Face frames', 'Delivery', 'Casework', 'Marketing', 'Consultation', 'Anything new'].map(estimatePhaseOf).join('|'), 'Design & layout|Casework|Install|Casework|Admin|Consult & estimate|Other');
    eq('…and as the owner’s activities', ['Material handling', 'CNC loading', 'Face frames', 'Estimating', 'Equipment maintenance'].map(activityOf).join('|'), 'materialHandling|cncLoading|faceFrames|estimating|maintenance');
    const b = timeBreakdown([{ id: 'a', jobId: 'j', phase: 'Material handling', start: T0, end: T0 + H }, { id: 'b', jobId: 'j', phase: 'Face frames', start: T0 + H, end: T0 + 3 * H }], [], T0, T0 + 4 * H, defaultOwner);
    eq('material handling is support time, face frames production', `${b.support}|${b.production}`, '1|2');
  }

  console.log(failed ? `${failed} of ${failed + passed} clock checks FAILED` : `All ${passed} clock checks passed`);
  if (failed) process.exit(1);
})();
