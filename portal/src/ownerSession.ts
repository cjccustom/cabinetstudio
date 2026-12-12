// RC2: owner sessions for the finance pages (/fin, /fin/review). Before, once the SHOP_KEY was entered, each page
// carried it in a hidden form field so the next POST was authorized: the key itself sat in page HTML. Now entering
// the key starts a short session instead:
//   - a cookie `__Host-cjc-<scope>` holding `<scope>.<expiry>.<nonce>.<signature>`, HttpOnly, Secure,
//     SameSite=Strict, Path=/, 15 minutes; the signature is an HMAC-SHA-256 under a key derived from the SHOP_KEY
//     (never the key itself), so changing the SHOP_KEY ends every session at once;
//   - a CSRF token, also derived from the session, put in each form and required with every POST.
// Stateless (nothing kept in KV), so there is no eventual-consistency window, and nothing to clean up.

export const SESSION_TTL_S = 15 * 60;
export type OwnerScope = 'fin-review' | 'fin-admin';

const enc = new TextEncoder();
const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function hmac(secret: string, msg: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
/** Compare two strings without stopping at the first difference. */
export function sameToken(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || !a.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const cookieName = (scope: OwnerScope) => `__Host-cjc-${scope}`;
const attrs = (maxAge: number) => `Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
const sessionKey = (shopKey: string) => hmac(shopKey, 'cjc-owner-session-v1');

/** Start a session after the SHOP_KEY was entered and checked. Returns the Set-Cookie value and the form token. */
export async function issueOwnerSession(shopKey: string, scope: OwnerScope, now = Date.now()): Promise<{ cookie: string; csrf: string }> {
  const nonce = b64u(crypto.getRandomValues(new Uint8Array(16)));
  const payload = `${scope}.${Math.floor(now / 1000) + SESSION_TTL_S}.${nonce}`;
  const sk = await sessionKey(shopKey);
  return { cookie: `${cookieName(scope)}=${payload}.${await hmac(sk, payload)}; ${attrs(SESSION_TTL_S)}`, csrf: await hmac(sk, `csrf.${payload}`) };
}

/** The session the request carries for this scope, if valid under one of the current keys and not expired. */
export async function ownerSession(request: Request, keys: string[], scope: OwnerScope, now = Date.now()): Promise<{ csrf: string; expires: number } | null> {
  const raw = (request.headers.get('cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${cookieName(scope)}=`))?.slice(cookieName(scope).length + 1);
  const m = raw?.match(/^(fin-review|fin-admin)\.(\d{1,12})\.([A-Za-z0-9_-]{16,32})\.([A-Za-z0-9_-]{43})$/);
  if (!m || m[1] !== scope) return null;
  const exp = Number(m[2]);
  if (exp * 1000 <= now || exp * 1000 > now + SESSION_TTL_S * 1000 + 60_000) return null;
  const payload = `${m[1]}.${m[2]}.${m[3]}`;
  for (const k of keys.filter(Boolean)) {
    const sk = await sessionKey(k);
    if (sameToken(await hmac(sk, payload), m[4])) return { csrf: await hmac(sk, `csrf.${payload}`), expires: exp * 1000 };
  }
  return null;
}

/** Set-Cookie value that ends the session (signing out). */
export const endOwnerSession = (scope: OwnerScope) => `${cookieName(scope)}=; ${attrs(0)}`;
