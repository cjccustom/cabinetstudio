// RC2: the finance pages' owner sign-in. The SHOP_KEY is entered once and starts a short signed session; it is never
// put back into a page, and every later POST needs the session cookie and the form's token. Fictional keys, an
// in-memory KV and no QuickBooks: nothing here reaches a network.
//   npm run check:owner-session
import { finAdmin, recatReview, type OwnerAuth } from '../portal/src/fin';
import { issueOwnerSession, ownerSession, SESSION_TTL_S } from '../portal/src/ownerSession';

let passed = 0, failed = 0;
const check = (what: string, ok: boolean, detail = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail && !ok ? `: ${detail}` : ''}`); };

const KEY = 'fictional-shop-key-0123456789abcdefghij';
const NEXT = 'fictional-next-key-abcdefghij0123456789';
const auth = (keys: string[]): OwnerAuth => ({ keys, keyMatches: async (p) => !!p && keys.includes(p) });
const kv = new Map<string, string>();
const env = { QB_ENV: 'sandbox', PORTAL: {
  get: async (k: string, t?: string) => { const v = kv.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; },
  put: async (k: string, v: string) => { kv.set(k, v); }, delete: async (k: string) => { kv.delete(k); },
  list: async ({ prefix }: { prefix: string }) => ({ keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }),
} } as never;
const post = (path: string, fields: Record<string, string>, cookie = '') => new Request(`https://portal.example${path}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', ...(cookie ? { cookie } : {}) }, body: new URLSearchParams(fields) });
const get = (path: string, cookie = '') => new Request(`https://portal.example${path}`, { headers: cookie ? { cookie } : {} });
const cookieOf = (h?: [string, string][]) => (h ?? []).find(([k]) => k === 'set-cookie')?.[1] ?? '';
const pair = (setCookie: string) => setCookie.split(';')[0];
const csrfOf = (body: string) => /name="csrf" value="([^"]+)"/.exec(body)?.[1] ?? '';

for (const [path, run, scope] of [
  ['/fin', (r: Request, a = auth([KEY])) => finAdmin(r, env, new URL(r.url), a), 'fin-admin'],
  ['/fin/review', (r: Request, a = auth([KEY])) => recatReview(r, env, a), 'fin-review'],
] as const) {
  const page0 = await run(get(path));
  check(`${path}: the sign-in page asks for the key and holds nothing secret`, /name="key" type="password"/.test(page0.body) && !page0.body.includes(KEY) && !cookieOf(page0.headers));
  const wrong = await run(post(path, { key: 'not-the-key', action: 'list' }));
  check(`${path}: a wrong key starts no session`, !cookieOf(wrong.headers) && /doesn’t match/.test(wrong.title + wrong.body));
  const signed = await run(post(path, { key: KEY, action: 'list' }));
  const sc = cookieOf(signed.headers);
  check(`${path}: the right key starts a session cookie: __Host-, HttpOnly, Secure, SameSite=Strict, Path=/, ${SESSION_TTL_S / 60} minutes`,
    new RegExp(`^__Host-cjc-${scope}=`).test(sc) && /HttpOnly/.test(sc) && /Secure/.test(sc) && /SameSite=Strict/.test(sc) && /Path=\//.test(sc) && new RegExp(`Max-Age=${SESSION_TTL_S}`).test(sc), sc);
  check(`${path}: the page after signing in never contains the key (in a field or anywhere), only a form token`, !signed.body.includes(KEY) && !/name="key" value/.test(signed.body) && csrfOf(signed.body).length > 20);
  check(`${path}: the cookie doesn’t contain the key either`, !sc.includes(KEY));
  const ck = pair(sc), csrf = csrfOf(signed.body);
  const again = await run(get(path, ck));
  check(`${path}: with the session, the page opens without the key`, !/name="key" type="password"/.test(again.body) && csrfOf(again.body) === csrf);
  const noToken = await run(post(path, { action: 'list' }, ck));
  check(`${path}: a POST without the form token is refused (cross-site request protection)`, /out of date/.test(noToken.body) && /name="key" type="password"/.test(noToken.body));
  const badToken = await run(post(path, { action: 'list', csrf: csrf.slice(0, -2) + 'xx' }, ck));
  check(`${path}: a wrong form token is refused`, /out of date/.test(badToken.body));
  const ok = await run(post(path, { action: 'list', csrf }, ck));
  check(`${path}: cookie and token together are accepted`, !/name="key" type="password"/.test(ok.body) && !ok.body.includes(KEY));
  const tampered = ck.replace(/\.(\d+)\./, (_, n) => `.${Number(n) + 600}.`);
  check(`${path}: a cookie with its expiry changed is refused`, /Signed out/.test((await run(post(path, { action: 'list', csrf }, tampered))).body));
  check(`${path}: after the SHOP_KEY changes, the old session no longer works`, /Signed out/.test((await run(post(path, { action: 'list', csrf }, ck), auth([NEXT]))).body));
  check(`${path}: during rotation (old and new key both accepted), the session still works`, !/name="key" type="password"/.test((await run(post(path, { action: 'list', csrf }, ck), auth([NEXT, KEY]))).body));
  const out = await run(post(path, { action: 'signout', csrf }, ck));
  check(`${path}: signing out clears the cookie`, /Max-Age=0/.test(cookieOf(out.headers)) && /Signed out/.test(out.body));
}

// The session itself: expiry, scope, and a session for one page doesn't open the other
{
  const t0 = Date.UTC(2026, 11, 1, 12);
  const s = await issueOwnerSession(KEY, 'fin-review', t0);
  const req = (c: string) => new Request('https://portal.example/fin/review', { headers: { cookie: c.split(';')[0] } });
  check('session: valid within its 15 minutes', !!(await ownerSession(req(s.cookie), [KEY], 'fin-review', t0 + 14 * 60_000)));
  check('session: expired after 15 minutes', !(await ownerSession(req(s.cookie), [KEY], 'fin-review', t0 + 15 * 60_000 + 1)));
  check('session: one page’s session does not open the other (review vs admin)', !(await ownerSession(req(s.cookie.replace('fin-review', 'fin-admin')), [KEY], 'fin-admin', t0)));
  check('session: its form token is the one issued with it', (await ownerSession(req(s.cookie), [KEY], 'fin-review', t0))?.csrf === s.csrf);
}
// Approving needs the session: a POST carrying the key with an approval only signs in, it decides nothing
{
  const r = await recatReview(post('/fin/review', { key: KEY, action: 'approve', id: 'p1', review: 'r1' }), env, auth([KEY]));
  check('signing in with an approval in the same form signs in only: nothing is decided on that request', !/approved\./.test(r.body) && !!cookieOf(r.headers));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
