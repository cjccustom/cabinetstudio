// Live Activity pushes from the portal to the owner's iPhone (Apple Push Notification service), so a
// timer started on the shop tablet shows on the Lock Screen and in the Dynamic Island even when the
// iPhone app isn't open. Optional: it runs only once the Apple key is in the worker's secrets
// (APNS_KEY_P8, APNS_KEY_ID, APNS_TEAM_ID, APNS_TOPIC = the app's bundle id). The clock itself never
// depends on it: if a push fails or iOS doesn't show the Live Activity, the labor records are the same.
//
// Tokens the app registers (kept in the clock's Durable Object): a push-to-start token (iOS 17.2 and later, to start
// a Live Activity from the server), and each running Live Activity's update token.
import type { Env } from './store';

export interface ApnsToken { kind: 'start' | 'activity'; token: string; activityId?: string; sandbox: boolean; device: string; updatedAt: number; startedSession?: number }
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

/** The Live Activity push for the clock's state now: start it, update it, or end it. */
export function livePayload(event: 'start' | 'update' | 'end', st: LiveState | null, now = Date.now()) {
  const ts = Math.floor(now / 1000);
  const content = st ?? { project: '', activity: '', startedAt: ts, running: false, dayStart: ts };
  const aps: Record<string, unknown> = { timestamp: ts, event, 'content-state': content, 'stale-date': ts + 8 * 3600 };
  if (event === 'start') { aps['attributes-type'] = 'ShopClockAttributes'; aps.attributes = { title: 'Shop Clock' }; aps.alert = { title: 'Shop Clock', body: `${content.activity}: ${content.project}` }; }
  if (event === 'end') aps['dismissal-date'] = ts;
  return { aps };
}

type Delivery = { key: string; token: ApnsToken; event: 'start' | 'update' | 'end' };

export function liveDeliveries(tokens: Map<string, ApnsToken>, state: LiveState | null, session: number | undefined): Delivery[] {
  const active = new Set([...tokens.values()].filter((t) => t.kind === 'activity').map((t) => t.device));
  return [...tokens].flatMap(([key, token]): Delivery[] => {
    if (token.kind === 'activity') return [{ key, token, event: state ? 'update' : 'end' }];
    if (state?.running && session !== undefined && !active.has(token.device) && token.startedSession !== session) {
      return [{ key, token, event: 'start' }];
    }
    return [];
  });
}

/** Send registered devices the clock state. Delivery never changes the labor record. */
export async function pushLive(env: Env, state: LiveState | null, session: number | undefined, tokens: Map<string, ApnsToken>, finish: (key: string, token: ApnsToken, result: 'remove' | number) => Promise<void>, now = Date.now()) {
  const deliveries = liveDeliveries(tokens, state, session);
  if (!apnsReady(env) || !deliveries.length) return;
  const jwt = await apnsJwt(env, now);
  await Promise.all(deliveries.map(async ({ key, token, event }) => {
    try {
      const res = await fetch(`https://${token.sandbox ? 'api.sandbox.push.apple.com' : 'api.push.apple.com'}/3/device/${token.token}`, {
        method: 'POST',
        headers: { authorization: `bearer ${jwt}`, 'apns-push-type': 'liveactivity', 'apns-topic': `${env.APNS_TOPIC}.push-type.liveactivity`, 'apns-priority': '10', 'content-type': 'application/json' },
        body: JSON.stringify(livePayload(event, state, now)),
        signal: AbortSignal.timeout(3000),
      });
      if ((event === 'end' && res.ok) || res.status === 410) await finish(key, token, 'remove');
      else if (res.ok && event === 'start' && session !== undefined) await finish(key, token, session);
      else if (!res.ok) {
        const failure = await res.json().catch(() => null) as { reason?: string } | null;
        if (res.status === 400 && failure?.reason === 'BadDeviceToken') await finish(key, token, 'remove');
        else await logApns(env, `APNs rejected delivery (HTTP ${res.status})`);
      }
    } catch {
      await logApns(env, 'APNs delivery did not complete');
    }
  }));
}
async function logApns(env: Env, msg: string) {
  const log = ((await env.PORTAL.get('apnslog', 'json')) as { at: number; msg: string }[] | null) ?? [];
  await env.PORTAL.put('apnslog', JSON.stringify([...log.slice(-49), { at: Date.now(), msg: msg.slice(0, 300) }]));
}
