// The Shop Clock's home: one Durable Object (one instance, "owner") that holds the clock and runs one
// request at a time, so two devices pressing at once can't make two timers. Reached three ways:
//   - Cabinet Studio, through the shop's connector (clock_* tools: it has the SHOP_KEY already);
//   - the shop kiosk and the iPhone app, through /clock/api/<method> with a device token: a credential
//     for the clock only (no portal, QuickBooks, customer money or files), made by pairing and revocable
//     on its own;
//   - nothing else: an unpaired request is a 401.
import type { Env } from './store';
import { randomToken, sha256 } from './store';
import { Clock, ClockError, SHOP_JOB, type Op, type Store, type Settings } from './clockCore';
import { pushLive, putToken, apnsReady, type LiveState } from './apns';
import { listAppts } from './calendar';

interface DOState { storage: Store }

export class ShopClock {
  private clock: Clock;
  private chain: Promise<unknown> = Promise.resolve();
  constructor(state: DOState, _env?: unknown, now?: () => number) { this.clock = new Clock(state.storage, now); }

  async fetch(request: Request): Promise<Response> {
    let body: { method?: string; args?: Record<string, unknown>; device?: string; source?: string };
    try { body = await request.json(); } catch { return Response.json({ error: 'Bad request' }, { status: 400 }); }
    // One at a time, in order of arrival (on top of the Durable Object's own input gate)
    const run = () => this.handle(String(body.method), body.args ?? {}, body.device, body.source as Op['source']);
    const p = this.chain.then(run, run);
    this.chain = p.catch(() => undefined);
    try { return Response.json({ ok: true, result: await p }); }
    catch (e) { const ce = e as ClockError; return Response.json({ ok: false, error: ce.message, detail: ce.detail }, { status: ce.status ?? 500 }); }
  }

  private async handle(method: string, a: Record<string, any>, device?: string, source?: Op['source']) { // eslint-disable-line @typescript-eslint/no-explicit-any
    const c = this.clock;
    const by = { device, source };
    switch (method) {
      case 'state': return c.state();
      case 'op': return c.apply({ ...(a as Op), device: a.device ?? device, source: a.source ?? source });
      case 'sync': return c.sync(((a.ops ?? []) as Op[]).slice(0, 200).map((o) => ({ ...o, device: o.device ?? device, source: o.source ?? source })));
      case 'entries': return { entries: await c.entries(Number(a.from) || Date.now() - 7 * 864e5, Number(a.to) || Date.now() + 36e5), runs: await c.runs(Number(a.from) || Date.now() - 7 * 864e5, Number(a.to) || Date.now() + 36e5), presence: await c.presence(Number(a.from) || Date.now() - 7 * 864e5, Number(a.to) || Date.now() + 36e5) };
      case 'saveEntry': return c.saveEntry(String(a.opId), a.entry, a.mode, by);
      case 'deleteEntry': return c.deleteEntry(String(a.opId), String(a.id));
      case 'assign': return c.assign(String(a.opId), (a.ids ?? []) as string[], a.patch ?? {});
      case 'provisional': return c.provisional(String(a.opId), a.list ?? [], device);
      case 'machine': return c.machineOp(String(a.opId), (['stop', 'add', 'delete'].includes(a.op) ? a.op : 'start') as 'start', { jobId: a.jobId, attended: a.attended, at: a.at, source, start: a.start, end: a.end, id: a.id });
      case 'presence': return c.presenceOp(String(a.opId), { kind: a.kind === 'depart' ? 'depart' : 'arrive', place: a.place === 'jobsite' ? 'jobsite' : 'shop', ...(a.jobId ? { jobId: String(a.jobId) } : {}), at: Number(a.at) || Date.now(), confirmed: !!a.confirmed, source });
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
const DEVICE_SETTINGS = ['favorites', 'lockScreen', 'remindAt', 'places'] as const;
const MUTATING = new Set(['op', 'sync', 'saveEntry', 'deleteEntry', 'assign', 'provisional', 'machine', 'syncJobs', 'settings', 'import']);

export async function clockCall<T = any>(env: Env, method: string, args: Record<string, unknown> = {}, who: { device?: string; source?: string } = {}, wait?: (p: Promise<unknown>) => void): Promise<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!env.CLOCK) throw new ClockError('The Shop Clock isn’t set up on the portal yet (its Durable Object binding, CLOCK, is missing).', 503);
  const stub = env.CLOCK.get(env.CLOCK.idFromName('owner'));
  const res = await stub.fetch('https://clock/rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ method, args, ...who }) });
  const j = (await res.json()) as { ok: boolean; result?: T; error?: string; detail?: unknown };
  if (!j.ok) throw new ClockError(j.error || 'The clock refused that.', res.status, j.detail);
  // Tell the iPhone's Live Activity (when it's set up): after the answer, never holding it up
  if (MUTATING.has(method) && apnsReady(env)) { const p = liveFor(env).then((st) => pushLive(env, st)).catch(() => undefined); if (wait) wait(p); else await p; }
  return j.result as T;
}

/** The clock as the Live Activity shows it, with the project's code instead of its name when the owner chose that. */
export async function liveFor(env: Env): Promise<LiveState | null> {
  const st = await clockCall<{ timer: { state: string; jobId: string; activity: string; since: number; day: number } | null; jobs: { id: string; name: string; code: string }[]; activities: { id: string; label: string }[]; settings: { lockScreen: 'name' | 'code' } }>(env, 'state');
  const t = st.timer;
  if (!t) return null;
  const j = st.jobs.find((x) => x.id === t.jobId);
  const project = t.jobId === SHOP_JOB ? 'Shop' : !j ? 'Project' : st.settings.lockScreen === 'code' ? j.code : j.name;
  return { project, activity: st.activities.find((a) => a.id === t.activity)?.label ?? t.activity, startedAt: Math.floor((t.state === 'running' ? t.since : t.since) / 1000), running: t.state === 'running', ...(t.state === 'paused' ? { pausedAt: Math.floor(t.since / 1000) } : {}), dayStart: Math.floor(t.day / 1000) };
}

/* ---------- Devices: pairing, tokens, revoking ---------- */

export interface ClockDevice { label: string; kind: 'kiosk' | 'ios' | 'other'; createdAt: number; lastSeen?: number }
const DEV = 'clockdev:';
const PAIR = 'clockpair:';
const hashOf = (t: string) => sha256(`cjc-clock:${t}`);
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** A one-time pairing code (15 minutes) to type on the kiosk or the iPhone app. */
export async function pairCode(env: Env, label: string): Promise<{ code: string; expires: number }> {
  const b = crypto.getRandomValues(new Uint8Array(8));
  const code = [...b].map((x) => CODE_CHARS[x % CODE_CHARS.length]).join('');
  await env.PORTAL.put(PAIR + code, JSON.stringify({ label: label.slice(0, 40) || 'Device', at: Date.now() }), { expirationTtl: 900 });
  return { code, expires: Date.now() + 900e3 };
}
/** Trade a pairing code for a device token (once). */
export async function pair(env: Env, code: string, kind: ClockDevice['kind'], label?: string): Promise<string | null> {
  const c = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (c.length !== 8) return null;
  const p = (await env.PORTAL.get(PAIR + c, 'json')) as { label: string; at: number } | null;
  if (!p || Date.now() - p.at > 900e3) return null;
  await env.PORTAL.delete(PAIR + c);
  const token = randomToken(32);
  await env.PORTAL.put(DEV + (await hashOf(token)), JSON.stringify({ label: (label || p.label).slice(0, 40), kind: ['kiosk', 'ios'].includes(kind) ? kind : 'other', createdAt: Date.now() } satisfies ClockDevice));
  return token;
}
export async function deviceFor(env: Env, token: string): Promise<{ id: string; dev: ClockDevice } | null> {
  if (!/^[A-Za-z0-9_-]{30,80}$/.test(token)) return null;
  const h = await hashOf(token);
  const dev = (await env.PORTAL.get(DEV + h, 'json')) as ClockDevice | null;
  return dev ? { id: h.slice(0, 12), dev } : null;
}
export async function listDevices(env: Env) {
  const { keys } = await env.PORTAL.list({ prefix: DEV });
  return (await Promise.all(keys.map(async (k) => ({ id: k.name.slice(DEV.length, DEV.length + 12), ...((await env.PORTAL.get(k.name, 'json')) as ClockDevice) })))).filter((d) => d.label);
}
export async function revokeDevice(env: Env, id: string | 'all') {
  const { keys } = await env.PORTAL.list({ prefix: DEV });
  const gone = keys.filter((k) => id === 'all' || (id.length >= 8 && k.name.slice(DEV.length).startsWith(id)));
  for (const k of gone) await env.PORTAL.delete(k.name);
  return gone.length;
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
  if (method === 'pair') {
    const token = await pair(env, String(args.code ?? ''), args.kind as ClockDevice['kind'], args.label ? String(args.label) : undefined);
    return token ? jres({ ok: true, token }) : jres({ ok: false, error: 'That code isn’t right or has expired. Make a new one in Cabinet Studio (Job & clock → Devices).' }, 401);
  }
  const auth = request.headers.get('authorization') ?? '';
  const d = await deviceFor(env, auth.replace(/^Bearer\s+/i, ''));
  if (!d) return jres({ ok: false, error: 'This device isn’t paired (or was removed). Pair it again.' }, 401);
  if (!DEVICE_METHODS.has(method)) return jres({ ok: false, error: 'Not allowed' }, 403);
  // 600 requests an hour per device
  const hour = new Date().toISOString().slice(0, 13);
  const rk = `clockrate:${d.id}:${hour}`;
  const n = Number(await env.PORTAL.get(rk, 'json')) || 0;
  if (n >= 600) return jres({ ok: false, error: 'Too many requests this hour.' }, 429);
  await env.PORTAL.put(rk, JSON.stringify(n + 1), { expirationTtl: 7200 });
  if (!d.dev.lastSeen || Date.now() - d.dev.lastSeen > 3600e3) await env.PORTAL.put(DEV + (await hashOf(auth.replace(/^Bearer\s+/i, ''))), JSON.stringify({ ...d.dev, lastSeen: Date.now() }));
  const source = d.dev.kind === 'ios' ? (args.source === 'widget' || args.source === 'shortcut' ? args.source : 'ios') : d.dev.kind === 'kiosk' ? 'kiosk' : 'manual';
  try {
    if (method === 'apns') {
      const tok = String(args.token ?? '');
      if (!/^[0-9a-f]{32,200}$/i.test(tok)) return jres({ ok: false, error: 'Bad token' }, 400);
      await putToken(env, { kind: args.kind === 'activity' ? 'activity' : 'start', token: tok, ...(args.activityId ? { activityId: String(args.activityId).slice(0, 80) } : {}), sandbox: !!args.sandbox, device: d.id, updatedAt: Date.now() });
      return jres({ ok: true, result: { live: apnsReady(env) } });
    }
    if (method === 'settings' && args.patch) {
      const patch = Object.fromEntries(Object.entries(args.patch as Record<string, unknown>).filter(([k]) => (DEVICE_SETTINGS as readonly string[]).includes(k)));
      return jres({ ok: true, result: await clockCall(env, 'settings', { patch }, { device: d.dev.label, source }, wait) });
    }
    const result = await clockCall<Record<string, unknown>>(env, method, args, { device: d.dev.label, source }, wait);
    // The phone's jobsite reminders: today's and tomorrow's appointments (kind, time, place, who); no notes or phone numbers
    if (method === 'state' && d.dev.kind === 'ios') {
      const from = new Date(Date.now() - 12 * 36e5).toISOString(), to = new Date(Date.now() + 36 * 36e5).toISOString();
      result.appointments = (await listAppts(env).catch(() => [])).filter((a) => a.start >= from && a.start <= to && !a.cancelled).map((a) => ({ id: a.id, kind: a.kind, start: a.start, ...(a.location ? { location: a.location } : {}), who: a.who }));
    }
    return jres({ ok: true, result });
  } catch (e) { const ce = e as ClockError; return jres({ ok: false, error: ce.message, detail: ce.detail }, ce.status ?? 500); }
}
