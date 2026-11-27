// Live Activity pushes from the portal to the owner's iPhone (Apple Push Notification service), so a
// timer started on the shop tablet shows on the Lock Screen and in the Dynamic Island even when the
// iPhone app isn't open. Optional: it runs only once the Apple key is in the worker's secrets
// (APNS_KEY_P8, APNS_KEY_ID, APNS_TEAM_ID, APNS_TOPIC = the app's bundle id). The clock itself never
// depends on it: if a push fails or iOS doesn't show the Live Activity, the labor records are the same.
//
// Tokens the app registers (kept in KV `clockapns`): a push-to-start token (iOS 17.2 and later, to start
// a Live Activity from the server), and each running Live Activity's update token.
import type { Env } from './store';

export interface ApnsToken { kind: 'start' | 'activity'; token: string; activityId?: string; sandbox: boolean; device: string; updatedAt: number }
export interface LiveState { project: string; activity: string; startedAt: number; running: boolean; pausedAt?: number; dayStart: number }

export const apnsReady = (env: Env) => !!(env.APNS_KEY_P8 && env.APNS_KEY_ID && env.APNS_TEAM_ID && env.APNS_TOPIC);

const b64url = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === 'string' ? new TextEncoder().encode(b) : b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = ''; for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/** The provider token: an ES256 JWT, good for up to an hour (kept 50 minutes). */
export async function apnsJwt(env: Env, now = Date.now()): Promise<string> {
  const cached = (await env.PORTAL.get('apnsjwt', 'json')) as { jwt: string; at: number } | null;
  if (cached && now - cached.at < 50 * 60e3) return cached.jwt;
  const pem = String(env.APNS_KEY_P8).replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64url(JSON.stringify({ alg: 'ES256', kid: env.APNS_KEY_ID }));
  const body = b64url(JSON.stringify({ iss: env.APNS_TEAM_ID, iat: Math.floor(now / 1000) }));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${head}.${body}`));
  const jwt = `${head}.${body}.${b64url(sig)}`;
  await env.PORTAL.put('apnsjwt', JSON.stringify({ jwt, at: now }));
  return jwt;
}

export const getTokens = async (env: Env) => ((await env.PORTAL.get('clockapns', 'json')) as ApnsToken[] | null) ?? [];
export async function putToken(env: Env, t: ApnsToken) {
  const list = (await getTokens(env)).filter((x) => !(x.device === t.device && x.kind === t.kind && (t.kind === 'start' || x.activityId === t.activityId)));
  await env.PORTAL.put('clockapns', JSON.stringify([...list, t].slice(-20)));
}
export async function dropTokens(env: Env, pred: (t: ApnsToken) => boolean) { await env.PORTAL.put('clockapns', JSON.stringify((await getTokens(env)).filter((t) => !pred(t)))); }

/** The Live Activity push for the clock's state now: start it, update it, or end it. */
export function livePayload(event: 'start' | 'update' | 'end', st: LiveState | null, now = Date.now()) {
  const ts = Math.floor(now / 1000);
  const content = st ?? { project: '', activity: '', startedAt: ts, running: false, dayStart: ts };
  const aps: Record<string, unknown> = { timestamp: ts, event, 'content-state': content, 'stale-date': ts + 8 * 3600 };
  if (event === 'start') { aps['attributes-type'] = 'ShopClockAttributes'; aps.attributes = { title: 'Shop Clock' }; aps.alert = { title: 'Shop Clock', body: `${content.activity}: ${content.project}` }; }
  if (event === 'end') aps['dismissal-date'] = ts;
  return { aps };
}

/** Send the clock's state to every registered Live Activity (or start one). Failures are logged, never thrown. */
export async function pushLive(env: Env, st: LiveState | null, now = Date.now()) {
  if (!apnsReady(env)) return { sent: 0, skipped: 'not set up' };
  const tokens = await getTokens(env);
  const acts = tokens.filter((t) => t.kind === 'activity');
  const jobs: { t: ApnsToken; event: 'start' | 'update' | 'end' }[] = acts.length ? acts.map((t) => ({ t, event: st ? 'update' : 'end' })) : st?.running ? tokens.filter((t) => t.kind === 'start').map((t) => ({ t, event: 'start' })) : [];
  let sent = 0;
  const jwt = await apnsJwt(env, now);
  for (const { t, event } of jobs) {
    try {
      const res = await fetch(`https://${t.sandbox ? 'api.sandbox.push.apple.com' : 'api.push.apple.com'}/3/device/${t.token}`, {
        method: 'POST',
        headers: { authorization: `bearer ${jwt}`, 'apns-push-type': 'liveactivity', 'apns-topic': `${env.APNS_TOPIC}.push-type.liveactivity`, 'apns-priority': '10', 'content-type': 'application/json' },
        body: JSON.stringify(livePayload(event, st, now)),
      });
      if (res.ok) { sent++; if (event === 'end') await dropTokens(env, (x) => x.token === t.token); }
      else if (res.status === 410 || res.status === 400) await dropTokens(env, (x) => x.token === t.token); // gone, or a bad token: forget it
      else await logApns(env, `${res.status} ${await res.text().catch(() => '')}`);
    } catch (e) { await logApns(env, String((e as Error).message || e)); }
  }
  return { sent };
}
async function logApns(env: Env, msg: string) {
  const log = ((await env.PORTAL.get('apnslog', 'json')) as { at: number; msg: string }[] | null) ?? [];
  await env.PORTAL.put('apnslog', JSON.stringify([...log.slice(-49), { at: Date.now(), msg: msg.slice(0, 300) }]));
}
