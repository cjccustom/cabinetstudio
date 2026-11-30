// The Shop Clock's home: one Durable Object (one instance, "owner") that holds the clock and runs one
// request at a time, so two devices pressing at once can't make two timers. Reached three ways:
//   - Cabinet Studio, through the shop's connector (clock_* tools: it has the SHOP_KEY already);
//   - the shop kiosk and the iPhone app, through /clock/api/<method> with a device token: a credential
//     for the clock only (no portal, QuickBooks, customer money or files), made by pairing and revocable
//     on its own;
//   - nothing else: an unpaired request is a 401.
import type { Env } from './store';
import { Clock, ClockError, SHOP_JOB, type Op, type Settings } from './clockCore';
import { pushLive, apnsJwt, apnsReady, type LiveState } from './apns';
import { ClockDevices, deviceHash, type ClockDevice, type TransactionalStore } from './clockDevices';
import { listAppts } from './calendar';

interface DOState { storage: TransactionalStore }
type Caller = { device?: string; source?: string; tokenHash?: string };

export class ShopClock {
  private clock: Clock;
  private devices: ClockDevices;
  private chain: Promise<unknown> = Promise.resolve();
  private pushChain: Promise<unknown> = Promise.resolve();
  constructor(private state: DOState, private env?: Env, private now = Date.now) {
    this.clock = new Clock(state.storage, now);
    this.devices = new ClockDevices(state.storage, now);
  }

  async fetch(request: Request): Promise<Response> {
    let body: { method?: string; args?: Record<string, unknown> } & Caller;
    try { body = await request.json(); } catch { return Response.json({ error: 'Bad request' }, { status: 400 }); }
    const run = async () => {
      const method = String(body.method);
      const args = body.args ?? {};
      const hash = body.tokenHash;
      if (hash === undefined) {
        switch (method) {
          case '_pairCode': return this.devices.issue(String(args.label ?? 'Device'));
          case '_pair': return this.devices.pair(String(args.code ?? ''), String(args.kind ?? ''), args.label ? String(args.label) : undefined, String(args.ip ?? 'unknown'));
          case '_devices': return this.devices.list();
          case '_revoke': return this.devices.revoke(String(args.id ?? ''));
        }
        return this.handle(method, args, body.device, body.source as Op['source']);
      }
      const dev = await this.devices.authorize(hash);
      if (!DEVICE_METHODS.has(method)) throw new ClockError('Not allowed', 403);
      if (method === 'apns') {
        if (dev.kind !== 'ios') throw new ClockError('Not allowed', 403);
        await this.devices.registerPush(hash, args);
        return { result: { live: !!this.env && apnsReady(this.env) }, kind: dev.kind };
      }
      const source = dev.kind === 'ios' ? (args.source === 'widget' || args.source === 'shortcut' ? args.source : 'ios') : dev.kind === 'kiosk' ? 'kiosk' : 'manual';
      if (method === 'settings' && args.patch) {
        args.patch = Object.fromEntries(Object.entries(args.patch as Record<string, unknown>).filter(([key]) => DEVICE_SETTINGS.has(key)));
      }
      const result = await this.handle(method, args, dev.label, source, true);
      return { result, kind: dev.kind };
    };
    const p = body.tokenHash === undefined && body.method === '_push'
      ? this.enqueuePush()
      : this.serialize(run);
    try { return Response.json({ ok: true, result: await p }); }
    catch (e) {
      if (e instanceof ClockError) return Response.json({ ok: false, error: e.message, detail: e.detail }, { status: e.status });
      return Response.json({ ok: false, error: 'The Shop Clock could not complete the request. Try again.' }, { status: 500 });
    }
  }

  // Authorization, ledger operations, and revocation run in arrival order.
  private serialize<T>(run: () => Promise<T>) {
    const result = this.chain.then(run);
    this.chain = result.catch(() => undefined);
    return result;
  }

  private enqueuePush() {
    const result = this.pushChain.then(() => this.dispatchPush());
    this.pushChain = result.catch(() => undefined);
    return result;
  }

  private async dispatchPush() {
    const env = this.env;
    if (!env || !apnsReady(env)) return;
    if (!(await this.serialize(() => this.devices.pushTokens())).size) return;
    const jwt = await apnsJwt(env);
    const { delivery } = await this.serialize(async () => {
      const state = await this.clock.state();
      const timer = state.timer;
      const job = state.jobs.find((item) => item.id === timer?.jobId);
      const live: LiveState | null = timer ? {
        project: timer.jobId === SHOP_JOB ? 'Shop' : !job ? 'Project' : state.settings.lockScreen === 'code' ? job.code : job.name,
        activity: state.activities.find((a) => a.id === timer.activity)?.label ?? timer.activity,
        startedAt: Math.floor(timer.since / 1000),
        running: timer.state === 'running',
        ...(timer.state === 'paused' ? { pausedAt: Math.floor(timer.since / 1000) } : {}),
        dayStart: Math.floor(timer.day / 1000),
      } : null;
      const tokens = await this.devices.pushTokens();
      // Initiate delivery while the destinations are still authorized. Wait outside the clock queue.
      const delivery = pushLive(env, jwt, live, timer?.day, tokens,
        (key, token, result) => this.serialize(() => this.devices.finishPush(key, token, result)), this.now());
      return { delivery };
    });
    await delivery;
  }

  private write<T>(run: (clock: Clock) => Promise<T>) {
    const at = this.now();
    return this.state.storage.transaction((tx) => run(new Clock(tx, () => at)));
  }

  private async handle(method: string, a: Record<string, any>, device?: string, source?: Op['source'], paired = false) { // eslint-disable-line @typescript-eslint/no-explicit-any
    const c = this.clock;
    const by = { device, source };
    const identify = (op: Op) => ({ ...op, device: paired ? device : op.device ?? device, source: paired ? source : op.source ?? source });
    switch (method) {
      case 'state': return c.state();
      case 'op': return this.write((clock) => clock.apply(identify(a as Op)));
      case 'sync': {
        if (!Array.isArray(a.ops) || a.ops.some((op) => !op || typeof op !== 'object' || typeof op.opId !== 'string')) throw new ClockError('Invalid timer batch.');
        return c.sync((a.ops as Op[]).slice(0, 200).map(identify), (op) => this.write((clock) => clock.apply(op)));
      }
      case 'entries': return { entries: await c.entries(Number(a.from) || Date.now() - 7 * 864e5, Number(a.to) || Date.now() + 36e5), runs: await c.runs(Number(a.from) || Date.now() - 7 * 864e5, Number(a.to) || Date.now() + 36e5), presence: await c.presence(Number(a.from) || Date.now() - 7 * 864e5, Number(a.to) || Date.now() + 36e5) };
      case 'saveEntry': return this.write((clock) => clock.saveEntry(a.opId, a.entry, a.mode, by));
      case 'deleteEntry': return this.write((clock) => clock.deleteEntry(a.opId, String(a.id)));
      case 'assign': return this.write((clock) => clock.assign(a.opId, (a.ids ?? []) as string[], a.patch ?? {}));
      case 'provisional': return this.write((clock) => clock.provisional(a.opId, a.list ?? [], device));
      case 'machine': return this.write((clock) => clock.machineOp(a.opId, (['stop', 'add', 'delete'].includes(a.op) ? a.op : 'start') as 'start', { jobId: a.jobId, attended: a.attended, at: a.at, source, start: a.start, end: a.end, id: a.id }));
      case 'presence': return this.write((clock) => clock.presenceOp(a.opId, { kind: a.kind === 'depart' ? 'depart' : 'arrive', place: a.place === 'jobsite' ? 'jobsite' : 'shop', ...(a.jobId ? { jobId: String(a.jobId) } : {}), at: Number(a.at) || Date.now(), confirmed: !!a.confirmed, source }));
      case 'syncJobs': return c.syncJobs(a.jobs ?? []);
      case 'settings': return a.patch ? c.saveSettings(a.patch as Partial<Settings>) : c.settings();
      case 'import': return c.importEntries(a.entries ?? [], a.runs ?? []);
      case 'export': return c.exportAll();
      case 'prune': await c.prune(); return { ok: true };
    }
    throw new ClockError(`Unknown method ${method}`, 404);
  }
}

/* ---------- From the worker ---------- */

/** What a device may do: run the clock and correct its own time; never the jobs list, imports or exports. */
const DEVICE_METHODS = new Set(['state', 'op', 'sync', 'entries', 'saveEntry', 'deleteEntry', 'assign', 'machine', 'presence', 'settings', 'apns']);
/** What a device may change in the settings. */
const DEVICE_SETTINGS = new Set(['favorites', 'lockScreen', 'remindAt', 'places']);
const MUTATING = new Set(['op', 'sync', 'saveEntry', 'deleteEntry', 'assign', 'provisional', 'machine', 'presence', 'syncJobs', 'settings', 'import']);

export async function clockCall<T = any>(env: Env, method: string, args: Record<string, unknown> = {}, who: Caller = {}, wait?: (p: Promise<unknown>) => void): Promise<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!env.CLOCK) throw new ClockError('The Shop Clock isn’t set up on the portal yet (its Durable Object binding, CLOCK, is missing).', 503);
  const stub = env.CLOCK.get(env.CLOCK.idFromName('owner'));
  const res = await stub.fetch('https://clock/rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method, args, ...who }) });
  const j = (await res.json()) as { ok: boolean; result?: T; error?: string; detail?: unknown };
  if (!j.ok) throw new ClockError(j.error || 'The clock refused that.', res.status, j.detail);
  // Tell the iPhone's Live Activity (when it's set up): after the answer, never holding it up
  if (MUTATING.has(method) && apnsReady(env)) { const p = clockCall(env, '_push').catch(() => undefined); if (wait) wait(p); else await p; }
  return j.result as T;
}

/* ---------- Owner device controls ---------- */

export function pairCode(env: Env, label: string) {
  return clockCall<{ code: string; expires: number }>(env, '_pairCode', { label });
}
export function listDevices(env: Env) {
  return clockCall<(ClockDevice & { id: string })[]>(env, '_devices');
}
export function revokeDevice(env: Env, id: string) {
  return clockCall<number>(env, '_revoke', { id });
}

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
const jres = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors } });

/** /clock/api/<method>: the kiosk's and the iPhone's way in. */
export async function clockApi(request: Request, env: Env, method: string, wait?: (p: Promise<unknown>) => void): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  let args: Record<string, unknown> = {};
  if (request.method === 'POST') { try { args = (await request.json()) as Record<string, unknown>; } catch { return jres({ ok: false, error: 'Bad request' }, 400); } }
  else if (request.method === 'GET') { const q = new URL(request.url).searchParams; q.forEach((v, k) => { args[k] = v; }); }
  else return jres({ ok: false, error: 'Method not allowed' }, 405);
  if (!args || typeof args !== 'object' || Array.isArray(args)) return jres({ ok: false, error: 'Bad request' }, 400);
  try {
    if (method === 'pair') {
      if (request.method !== 'POST') return jres({ ok: false, error: 'Method not allowed' }, 405);
      const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
      const token = await clockCall<string | null>(env, '_pair', { ...args, ip });
      return token ? jres({ ok: true, token }) : jres({ ok: false, error: 'That code isn’t right or has expired. Make a new one in Cabinet Studio (Job & clock → Devices).' }, 401);
    }
    const token = /^Bearer\s+([A-Za-z0-9_-]{30,80})$/i.exec(request.headers.get('authorization') ?? '')?.[1];
    if (!token) return jres({ ok: false, error: 'This device isn’t paired (or was removed). Pair it again.' }, 401);
    const reply = await clockCall<{ result: Record<string, unknown>; kind: ClockDevice['kind'] }>(env, method, args, { tokenHash: await deviceHash(token) }, wait);
    const { result, kind } = reply;
    // The phone's jobsite reminders: today's and tomorrow's appointments (kind, time, place, who); no notes or phone numbers
    if (method === 'state' && kind === 'ios') {
      const from = new Date(Date.now() - 12 * 36e5).toISOString(), to = new Date(Date.now() + 36 * 36e5).toISOString();
      result.appointments = (await listAppts(env).catch(() => [])).filter((a) => a.start >= from && a.start <= to && !a.cancelled).map((a) => ({ id: a.id, kind: a.kind, start: a.start, ...(a.location ? { location: a.location } : {}), who: a.who }));
    }
    return jres({ ok: true, result });
  } catch (e) {
    if (e instanceof ClockError) return jres({ ok: false, error: e.message, detail: e.detail }, e.status);
    return jres({ ok: false, error: 'The Shop Clock could not complete the request. Try again.' }, 500);
  }
}
